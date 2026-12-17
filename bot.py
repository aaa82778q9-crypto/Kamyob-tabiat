"""Yo'qolib borayotgan hayvonlar uchun Telegram qidiruv va tasdiqlash boti."""
from __future__ import annotations

import asyncio
import html
import json
import logging
import re
import sqlite3
import time
from datetime import datetime, timedelta, timezone
from datetime import time as clock_time
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import httpx
from dotenv import load_dotenv
from google import genai
from google.genai import types
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.constants import ParseMode
from telegram.error import Conflict, NetworkError, TimedOut
from telegram.ext import Application, CallbackQueryHandler, CommandHandler, ContextTypes
from telegram.request import HTTPXRequest

# False — admin tasdig'i, True — saytga avtomatik qo'shish.
AVTO_REJIM = False

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")
TZ = ZoneInfo("Asia/Tashkent")
DB_PATH = ROOT / "animals.db"
LOG_PATH = ROOT / "bot.log"
MODEL = "gemini-2.5-flash"
IUCN_CODES = {"VU", "EN", "CR"}
FIELDS = ("nomi_uz", "nomi_lotin", "holati", "tavsif", "yashash_joyi", "soni_taxminan", "rasm_url", "manba_url")

# Log fayli 2 MB chegaradan oshsa eski nusxalar bilan aylantiriladi.
logger = logging.getLogger("animal_bot")
logger.setLevel(logging.INFO)
_handler = RotatingFileHandler(LOG_PATH, maxBytes=2_000_000, backupCount=4, encoding="utf-8")
_handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
logger.addHandler(_handler)


def required_env(name: str) -> str:
    """.env'dagi majburiy qiymatni o'qiydi."""
    import os

    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f".env faylida {name} sozlanmagan")
    return value


try:
    BOT_TOKEN = required_env("BOT_TOKEN")
    GEMINI_API_KEY = required_env("GEMINI_API_KEY")
    SITE_API_URL = required_env("SITE_API_URL").rstrip("/")
    SITE_API_KEY = required_env("SITE_API_KEY")
    ADMIN_CHAT_ID = int(required_env("ADMIN_CHAT_ID"))
except (RuntimeError, ValueError) as exc:
    logger.critical("Bot sozlamasi noto'g'ri: %s", exc)
    raise SystemExit(str(exc)) from exc

import os
AUTH_SCHEME = os.getenv("SITE_API_AUTH_SCHEME", "Bearer").strip()

# Bir dona Gemini va bir dona sayt HTTP mijozidan barcha so'rovlar foydalanadi.
gemini_client = genai.Client(api_key=GEMINI_API_KEY)
http_client = httpx.AsyncClient(
    timeout=httpx.Timeout(15.0, connect=10.0),
    follow_redirects=True,
    limits=httpx.Limits(max_connections=20, max_keepalive_connections=10),
)

_run_lock = asyncio.Lock()
_db_lock = asyncio.Lock()
_db_connection = sqlite3.connect(DB_PATH, timeout=20, check_same_thread=False)
_db_connection.row_factory = sqlite3.Row
_db_connection.execute("PRAGMA journal_mode=WAL")
_db_connection.execute("PRAGMA synchronous=NORMAL")
_db_connection.execute("PRAGMA busy_timeout=5000")

_site_cache: list[dict[str, Any]] | None = None
_site_cache_at = 0.0
_site_cache_lock = asyncio.Lock()
_alert_sent_at: dict[str, float] = {}


def init_db() -> None:
    """SQLite jadvalini va lotin nomi indeksini yaratadi."""
    with _db_connection:
        _db_connection.execute("""CREATE TABLE IF NOT EXISTS animals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            scientific_name TEXT NOT NULL UNIQUE,
            payload_json TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','added')),
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )""")
        _db_connection.execute("CREATE INDEX IF NOT EXISTS idx_animals_scientific_name ON animals(scientific_name)")
        _db_connection.execute("CREATE INDEX IF NOT EXISTS idx_animals_created ON animals(created_at)")


def normalize_name(value: str) -> str:
    """Lotincha nomni solishtirish uchun normal holatga keltiradi."""
    return re.sub(r"\s+", " ", value.strip()).casefold()


async def db_fetchall(query: str, params: tuple[Any, ...] = ()) -> list[sqlite3.Row]:
    """SQLite o'qishlarini event loopni to'xtatmasdan bitta ulanishda bajaradi."""
    async with _db_lock:
        return await asyncio.to_thread(lambda: _db_connection.execute(query, params).fetchall())


async def db_execute(query: str, params: tuple[Any, ...] = ()) -> int:
    """SQLite yozishlarini event loopni bloklamasdan bajaradi."""
    async with _db_lock:
        def write() -> int:
            with _db_connection:
                cursor = _db_connection.execute(query, params)
                return int(cursor.lastrowid or cursor.rowcount)
        return await asyncio.to_thread(write)


async def db_has_species(scientific_name: str) -> bool:
    """Nomni pending/approved/rejected/added barcha holatlarida tekshiradi."""
    key = normalize_name(scientific_name)
    rows = await db_fetchall("SELECT scientific_name FROM animals")
    return any(normalize_name(row["scientific_name"]) == key for row in rows)


async def db_species_names() -> list[str]:
    """Barcha oldin taklif qilingan lotin nomlarini promptga qo'shish uchun oladi."""
    rows = await db_fetchall("SELECT scientific_name FROM animals")
    return [row["scientific_name"] for row in rows]


async def save_species(animal: dict[str, Any], status: str = "pending") -> int:
    """Taklifni SQLite'da holati bilan saqlaydi."""
    return await db_execute(
        "INSERT INTO animals(scientific_name,payload_json,status) VALUES(?,?,?)",
        (animal["nomi_lotin"].strip(), json.dumps(animal, ensure_ascii=False), status),
    )


async def get_species(species_id: int) -> sqlite3.Row | None:
    """Inline tugma uchun bitta taklif yozuvini oladi."""
    rows = await db_fetchall("SELECT * FROM animals WHERE id=?", (species_id,))
    return rows[0] if rows else None


async def update_status(species_id: int, status: str) -> None:
    """Taklif holatini yangilaydi."""
    await db_execute(
        "UPDATE animals SET status=?, updated_at=datetime('now') WHERE id=?",
        (status, species_id),
    )


async def daily_new_count() -> int:
    """Asia/Tashkent sanasi bo'yicha kunlik takliflar sonini hisoblaydi."""
    today = datetime.now(TZ).date()
    start = datetime.combine(today, clock_time.min, TZ).astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    end = datetime.combine(today + timedelta(days=1), clock_time.min, TZ).astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    rows = await db_fetchall(
        "SELECT COUNT(*) AS n FROM animals WHERE created_at>=? AND created_at<?",
        (start, end),
    )
    return int(rows[0]["n"])


def auth_headers() -> dict[str, str]:
    """Sayt API so'rovining Authorization headerini tayyorlaydi."""
    value = f"{AUTH_SCHEME} {SITE_API_KEY}".strip() if AUTH_SCHEME else SITE_API_KEY
    return {"Authorization": value, "Accept": "application/json", "Content-Type": "application/json"}


async def get_site_species(force_refresh: bool = False) -> list[dict[str, Any]]:
    """Sayt hayvonlarini 10 daqiqalik keshdan yoki API'dan oladi."""
    global _site_cache, _site_cache_at
    async with _site_cache_lock:
        now = time.monotonic()
        if not force_refresh and _site_cache is not None and now - _site_cache_at < 600:
            return _site_cache
        response = await http_client.get(SITE_API_URL, headers=auth_headers())
        response.raise_for_status()
        data = response.json()
        if isinstance(data, list):
            species = data
        elif isinstance(data, dict):
            species = []
            for key in ("results", "items", "animals", "data"):
                value = data.get(key)
                if isinstance(value, list):
                    species = value
                    break
                if isinstance(value, dict):
                    nested = value.get("results") or value.get("items")
                    if isinstance(nested, list):
                        species = nested
                        break
            if not species:
                raise ValueError("Sayt API javobida hayvonlar ro'yxati topilmadi")
        else:
            raise ValueError("Sayt API javobi noto'g'ri formatda")
        _site_cache = species
        _site_cache_at = now
        return species


async def post_site_species(animal: dict[str, Any]) -> None:
    """AI huquqsiz, faqat kod HTTPX orqali saytga tasdiqlangan JSON yuboradi."""
    animal = validate_animal(animal)
    response = await http_client.post(SITE_API_URL, headers=auth_headers(), json=animal)
    response.raise_for_status()


def is_trusted_url(value: str, kind: str) -> bool:
    """Rasmni faqat Wikimedia upload domeni, manbani esa ishonchli domenlarga cheklaydi."""
    try:
        parsed = urlparse(value)
        host = (parsed.hostname or "").lower().rstrip(".")
        if parsed.scheme != "https" or not host:
            return False
        if kind == "image":
            return host == "upload.wikimedia.org"
        allowed = ("iucnredlist.org", "wwf.org", "wikipedia.org")
        return any(host == domain or host.endswith("." + domain) for domain in allowed)
    except (TypeError, ValueError):
        return False


def validate_animal(value: Any) -> dict[str, str]:
    """Gemini JSON maydonlari, IUCN holati, tavsif va URLlarini tekshiradi."""
    if not isinstance(value, dict) or any(not isinstance(value.get(key), str) or not value[key].strip() for key in FIELDS):
        raise ValueError("JSON maydoni yo'q yoki bo'sh")
    animal = {key: value[key].strip() for key in FIELDS}
    if animal["holati"] not in IUCN_CODES:
        raise ValueError("IUCN holati VU/EN/CR bo'lishi kerak")
    if not re.fullmatch(r"[A-Z][a-z]+(?:\s+[a-z][a-z-]+)+", animal["nomi_lotin"]):
        raise ValueError("Lotincha ilmiy nom kutilgan formatda emas")
    if not 3 <= len([s for s in re.split(r"(?<=[.!?])\s+", animal["tavsif"]) if s.strip()]) <= 5:
        raise ValueError("Tavsif 3-5 gapdan iborat bo'lishi kerak")
    if not is_trusted_url(animal["rasm_url"], "image"):
        raise ValueError("Rasm manzili Wikimedia Commons domenida emas")
    if not is_trusted_url(animal["manba_url"], "source"):
        raise ValueError("Manba IUCN, WWF yoki Wikipedia domenida emas")
    return animal


def extract_json(text: str) -> Any:
    """Markdown qo'shilgan bo'lsa ham Gemini qaytargan JSON obyektini ajratadi."""
    raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", text.strip(), flags=re.IGNORECASE)
    start, end = raw.find("{"), raw.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("Gemini JSON obyekt qaytarmadi")
    return json.loads(raw[start:end + 1])


async def generate_animal(excluded: list[str]) -> dict[str, str]:
    """Google Search bilan qisqa JSON so'raydi; 429 uchun 3 ta exponential qayta urinish qiladi."""
    prompt = (
        "Google Search yordamida IUCN VU, EN yoki CR hayvonini tanla. "
        f"Quyidagilarni qaytarma: {', '.join(excluded[-100:])}. "
        "Faqat bitta JSON obyekt qaytar: "
        '{"nomi_uz":"...","nomi_lotin":"...","holati":"VU","tavsif":"3-5 gap","yashash_joyi":"...",'
        '"soni_taxminan":"...","rasm_url":"https://upload.wikimedia.org/...",'
        '"manba_url":"https://..."}. FAQAT JSON.'
    )
    for attempt in range(3):
        try:
            result = await gemini_client.aio.models.generate_content(
                model=MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    tools=[types.Tool(google_search=types.GoogleSearch())],
                    temperature=0.2,
                    max_output_tokens=700,
                    http_options=types.HttpOptions(timeout=60000),
                ),
            )
            if not result.text:
                raise ValueError("Gemini bo'sh javob qaytardi")
            return validate_animal(extract_json(result.text))
        except Exception as exc:
            text = str(exc).upper()
            status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
            limited = status == 429 or "429" in text or "RESOURCE_EXHAUSTED" in text
            if not limited:
                raise
            if attempt == 2:
                raise
            delay = 2 ** attempt
            logger.warning("Gemini 429 xatosi; %s soniyadan keyin qayta uriniladi (%s/3)", delay, attempt + 1)
            await asyncio.sleep(delay)
    raise RuntimeError("Gemini qayta urinishlari tugadi")


def site_has_species(species: list[dict[str, Any]], scientific_name: str) -> bool:
    """Lotin nom bo'yicha sayt ro'yxatidagi dublikatni aniqlaydi."""
    target = normalize_name(scientific_name)
    for item in species:
        if not isinstance(item, dict):
            continue
        candidates = (
            item.get("nomi_lotin"), item.get("scientific_name"), item.get("latin_name"),
            item.get("aliases"),
        )
        names = item.get("names")
        if isinstance(names, dict):
            candidates += (names.get("latin"), names.get("la"), names.get("en"))
        if any(normalize_name(str(candidate)) == target for candidate in candidates if candidate):
            return True
    return False


async def notify_admin(context: ContextTypes.DEFAULT_TYPE, message: str) -> None:
    """Adminga xabar yuboradi, Telegram xatosini logda saqlaydi."""
    try:
        await context.bot.send_message(chat_id=ADMIN_CHAT_ID, text=message)
    except Exception:
        logger.exception("Adminga ogohlantirish yuborilmadi")


async def alert_throttled(context: ContextTypes.DEFAULT_TYPE, key: str, message: str) -> None:
    """Bir xil jiddiy xabarning 10 daqiqada bir martadan ko'p yuborilishiga yo'l qo'ymaydi."""
    now = time.monotonic()
    last_sent = _alert_sent_at.get(key)
    if last_sent is not None and now - last_sent < 600:
        return
    _alert_sent_at[key] = now
    await notify_admin(context, f"⚠️ {message}. Tafsilot bot.log faylida.")


async def alert_failure(context: ContextTypes.DEFAULT_TYPE, message: str, exc: Exception) -> None:
    """Jiddiy xatoni logga yozadi va cheklangan tezlikda adminga yuboradi."""
    logger.exception("%s: %s", message, exc)
    await alert_throttled(context, message, message)


def animal_caption(animal: dict[str, str]) -> str:
    """Taklifni Telegram uchun HTML formatda tayyorlaydi."""
    return (
        f"<b>{html.escape(animal['nomi_uz'])}</b> (<i>{html.escape(animal['nomi_lotin'])}</i>)\n"
        f"IUCN: <b>{html.escape(animal['holati'])}</b>\n\n"
        f"{html.escape(animal['tavsif'])}\n\n"
        f"Yashash joyi: {html.escape(animal['yashash_joyi'])}\n"
        f"Taxminiy soni: {html.escape(animal['soni_taxminan'])}\n"
        f"Manba: {html.escape(animal['manba_url'])}"
    )


async def send_proposal(context: ContextTypes.DEFAULT_TYPE, species_id: int, animal: dict[str, str]) -> None:
    """Adminga rasm va tasdiqlash/rad etish tugmalarini yuboradi."""
    keyboard = InlineKeyboardMarkup([[
        InlineKeyboardButton("✅ Qo'shish", callback_data=f"approve:{species_id}"),
        InlineKeyboardButton("❌ Rad etish", callback_data=f"reject:{species_id}"),
    ]])
    caption = animal_caption(animal)
    try:
        await context.bot.send_photo(
            chat_id=ADMIN_CHAT_ID, photo=animal["rasm_url"], caption=caption,
            parse_mode=ParseMode.HTML, reply_markup=keyboard,
        )
    except Exception:
        logger.exception("Taklif rasmi yuborilmadi; matnli taklif yuborilmoqda")
        await context.bot.send_message(
            chat_id=ADMIN_CHAT_ID, text=caption,
            parse_mode=ParseMode.HTML, reply_markup=keyboard,
        )


async def discover_one(context: ContextTypes.DEFAULT_TYPE) -> bool:
    """Sayt va SQLite dublikatlarini tekshiradi, 5 urinish ichida bitta yangi tur topadi."""
    if await daily_new_count() >= 5:
        logger.info("Kunlik 5 ta taklif chegarasiga yetildi")
        return False

    existing = await get_site_species()
    excluded = [
        str(item.get("scientific_name") or item.get("nomi_lotin") or "")
        for item in existing if isinstance(item, dict)
    ]
    excluded = [name for name in excluded if name] + await db_species_names()

    for _ in range(5):
        animal = await generate_animal(excluded)
        name = animal["nomi_lotin"]
        if await db_has_species(name) or site_has_species(existing, name):
            logger.info("Dublikat topildi; boshqa hayvon qidirilmoqda: %s", name)
            excluded.append(name)
            continue

        fresh = await get_site_species(force_refresh=True)
        if site_has_species(fresh, name):
            logger.info("Saqlashdan oldin sayt dublikati topildi: %s", name)
            excluded.append(name)
            continue

        species_id = await save_species(animal, "pending")
        if AVTO_REJIM:
            await update_status(species_id, "approved")
            await post_site_species(animal)
            await update_status(species_id, "added")
            await notify_admin(context, f"✅ Saytga qo'shildi: {animal['nomi_uz']}")
        else:
            await send_proposal(context, species_id, animal)
        return True

    logger.info("5 urinishda ham yangi hayvon topilmadi")
    return False


async def run_search(context: ContextTypes.DEFAULT_TYPE) -> None:
    """Qidiruvni faqat bitta lock bilan bajaradi va jiddiy xatolarni boshqaradi."""
    if _run_lock.locked():
        logger.info("Takroriy qidiruv o'tkazib yuborildi; oldingi qidiruv ishlamoqda")
        return
    async with _run_lock:
        try:
            await discover_one(context)
        except httpx.TimeoutException as exc:
            await alert_failure(context, "Saytga ulanib bo'lmayapti (timeout)", exc)
        except httpx.HTTPError as exc:
            await alert_failure(context, "Sayt API xatosi", exc)
        except Exception as exc:
            text = str(exc).upper()
            label = "Gemini limiti tugadi" if "429" in text or "RESOURCE_EXHAUSTED" in text else "Hayvon qidirishda xatolik"
            await alert_failure(context, label, exc)


async def search_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Faqat adminning /qidir buyrug'ini darhol javob berib ishga tushiradi."""
    if not update.effective_user or update.effective_user.id != ADMIN_CHAT_ID:
        return
    if _run_lock.locked():
        await update.effective_message.reply_text("Qidiruv allaqachon davom etyapti.")
        return
    await update.effective_message.reply_text("🔎 Qidiryapman...")
    context.application.create_task(run_search(context), update=update)


async def edit_proposal_message(query: Any, text: str, reply_markup: InlineKeyboardMarkup | None = None) -> None:
    """Taklif rasm yoki matn bo'lsa, mos Telegram xabarini yangilaydi."""
    if query.message and query.message.photo:
        await query.edit_message_caption(caption=text, parse_mode=ParseMode.HTML, reply_markup=reply_markup)
    else:
        await query.edit_message_text(text=text, parse_mode=ParseMode.HTML, reply_markup=reply_markup)


async def decision_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Inline tugmani avval javoblab, keyin faqat admin uchun qo'shish/rad etishni bajaradi."""
    query = update.callback_query
    if not query:
        return
    if (
        not query.from_user
        or query.from_user.id != ADMIN_CHAT_ID
        or not query.message
        or query.message.chat.id != ADMIN_CHAT_ID
    ):
        await query.answer("Bu tugmalar faqat admin uchun.", show_alert=True)
        return

    await query.answer("Qabul qilindi", cache_time=0)
    species_id: int | None = None
    try:
        action, raw_id = (query.data or "").split(":", 1)
        species_id = int(raw_id)
        row = await get_species(species_id)
        if not row:
            await query.edit_message_reply_markup(reply_markup=None)
            return

        animal = json.loads(row["payload_json"])
        if action == "reject":
            if row["status"] != "pending":
                await edit_proposal_message(query, "Bu taklif avval ko'rib chiqilgan.")
                return
            await update_status(species_id, "rejected")
            await edit_proposal_message(query, f"❌ Rad etildi: {html.escape(animal['nomi_uz'])}")
            return

        if action != "approve" or row["status"] not in {"pending", "approved"}:
            await edit_proposal_message(query, "Bu taklif avval ko'rib chiqilgan.")
            return

        await update_status(species_id, "approved")
        fresh = await get_site_species(force_refresh=True)
        if site_has_species(fresh, animal["nomi_lotin"]):
            await update_status(species_id, "added")
            await edit_proposal_message(query, "Saytda allaqachon mavjud; takroriy yozuv yuborilmadi.")
            return

        await post_site_species(animal)
        await update_status(species_id, "added")
        await edit_proposal_message(query, f"✅ Saytga qo'shildi: {html.escape(animal['nomi_uz'])}")
    except Exception as exc:
        logger.exception("Admin tugmasi amali bajarilmadi")
        await alert_throttled(context, "callback-post", "Saytga ulanib bo'lmayapti yoki POST xatosi yuz berdi")
        if species_id is not None:
            current = await get_species(species_id)
            if current and current["status"] in {"pending", "approved"}:
                retry_keyboard = InlineKeyboardMarkup([[
                    InlineKeyboardButton("✅ Qayta qo'shish", callback_data=f"approve:{species_id}"),
                    InlineKeyboardButton("❌ Rad etish", callback_data=f"reject:{species_id}"),
                ]])
                try:
                    await query.edit_message_reply_markup(reply_markup=retry_keyboard)
                except Exception:
                    logger.exception("Tugmalarni tiklab bo'lmadi")


async def on_error(update: object, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Telegram tarmoq uzilishlarini yozadi; NetworkError/TimedOut adminga yubormaydi."""
    exc = context.error or RuntimeError("Noma'lum Telegram bot xatosi")

    if isinstance(exc, Conflict):
        logger.error("getUpdates conflict: boshqa bot nusxasi ishlamoqda yoki boshqa getUpdates so'rovi mavjud")
        return
    if isinstance(exc, (NetworkError, TimedOut, httpx.ReadError)):
        logger.warning("Vaqtinchalik Telegram tarmoq uzilishi: %s", exc)
        return

    logger.error("Kutilmagan Telegram xatosi", exc_info=(type(exc), exc, exc.__traceback__))
    await alert_throttled(context, "telegram-serious", "Botda jiddiy Telegram xatosi yuz berdi")


async def post_shutdown(application: Application) -> None:
    """Bot to'xtaganda umumiy HTTP va SQLite resurslarini yopadi."""
    await http_client.aclose()
    with _db_connection:
        _db_connection.close()


def main() -> None:
    """Botni uzoq timeout, mustahkam polling va kunlik ishlar bilan ishga tushiradi."""
    init_db()

    request = HTTPXRequest(
        connection_pool_size=16,
        connect_timeout=30.0,
        read_timeout=30.0,
        write_timeout=30.0,
        pool_timeout=30.0,
    )
    get_updates_request = HTTPXRequest(
        connection_pool_size=20,
        connect_timeout=30.0,
        read_timeout=42.0,
        write_timeout=30.0,
        pool_timeout=30.0,
    )

    app = (
        Application.builder()
        .token(BOT_TOKEN)
        .connect_timeout(30.0)
        .read_timeout(30.0)
        .write_timeout(30.0)
        .pool_timeout(30.0)
        .get_updates_read_timeout(42.0)
        .request(request)
        .get_updates_request(get_updates_request)
        .post_shutdown(post_shutdown)
        .build()
    )
    app.add_handler(CommandHandler("qidir", search_command))
    app.add_handler(CallbackQueryHandler(decision_callback, pattern=r"^(approve|reject):\d+$"))
    app.add_error_handler(on_error)

    if app.job_queue is None:
        raise RuntimeError("JobQueue topilmadi: python-telegram-bot[job-queue] o'rnatilishi kerak")

    app.job_queue.run_daily(run_search, time=clock_time(hour=9, minute=0, tzinfo=TZ), name="animal-search-09")
    app.job_queue.run_daily(run_search, time=clock_time(hour=18, minute=0, tzinfo=TZ), name="animal-search-18")

    logger.info("Bot ishga tushmoqda; AVTO_REJIM=%s", AVTO_REJIM)
    app.run_polling(
        allowed_updates=Update.ALL_TYPES,
        drop_pending_updates=True,
        bootstrap_retries=-1,
        poll_interval=1.0,
        timeout=30,
    )


if __name__ == "__main__":
    main()
