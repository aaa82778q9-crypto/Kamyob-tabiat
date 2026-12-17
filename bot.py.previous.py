"""Yo'qolib borayotgan hayvonlarni topib, admin tasdig'iga yuboruvchi Telegram boti."""
from __future__ import annotations

import asyncio
import html
import json
import logging
import os
import re
import sqlite3
from datetime import datetime, timedelta, timezone
from datetime import time as clock_time
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Any
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

import requests
from dotenv import load_dotenv
from google import genai
from google.genai import types
from telegram import InlineKeyboardButton, InlineKeyboardMarkup, Update
from telegram.constants import ParseMode
from telegram.ext import Application, CallbackQueryHandler, CommandHandler, ContextTypes

# True: avtomatik qo'shadi; False: admin tasdig'ini kutadi.
AVTO_REJIM = False

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env")
TZ = ZoneInfo("Asia/Tashkent")
DB_PATH = ROOT / "animals.db"
LOG_PATH = ROOT / "bot.log"
MODEL = "gemini-2.5-flash"
IUCN_CODES = {"VU", "EN", "CR"}
FIELDS = ("nomi_uz", "nomi_lotin", "holati", "tavsif", "yashash_joyi", "soni_taxminan", "rasm_url", "manba_url")

# Faylga aylanma log yozadi, xatolar diskni to'ldirib yubormaydi.
logger = logging.getLogger("animal_bot")
logger.setLevel(logging.INFO)
_handler = RotatingFileHandler(LOG_PATH, maxBytes=2_000_000, backupCount=4, encoding="utf-8")
_handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
logger.addHandler(_handler)


def required_env(name: str) -> str:
    """Majburiy .env sozlamasini oladi va yo'q bo'lsa aniq xato beradi."""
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

AUTH_SCHEME = os.getenv("SITE_API_AUTH_SCHEME", "Bearer").strip()

# Gemini mijozini bir marta yaratadi; sayt kaliti Gemini'ga uzatilmaydi.
gemini_client = genai.Client(api_key=GEMINI_API_KEY)
_run_lock = asyncio.Lock()


def db_connect() -> sqlite3.Connection:
    """SQLite ulanishini foreign key bilan sozlaydi."""
    connection = sqlite3.connect(DB_PATH, timeout=20)
    connection.row_factory = sqlite3.Row
    return connection


def init_db() -> None:
    """Takliflar jadvalini yaratadi; bot qayta ishga tushganda ma'lumot saqlanadi."""
    with db_connect() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS animals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            scientific_name TEXT NOT NULL UNIQUE,
            payload_json TEXT NOT NULL,
            status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','added')),
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )""")
        db.execute("CREATE INDEX IF NOT EXISTS idx_animals_created ON animals(created_at)")


def normalize_name(value: str) -> str:
    """Lotincha ilmiy nomni katta-kichik harf va bo'shliqlardan mustaqil solishtiradi."""
    return re.sub(r"\s+", " ", value.strip()).casefold()


def db_has_species(scientific_name: str) -> bool:
    """Mahalliy bazadagi barcha holatlarni, jumladan rad etilganlarni tekshiradi."""
    key = normalize_name(scientific_name)
    with db_connect() as db:
        rows = db.execute("SELECT scientific_name FROM animals").fetchall()
    return any(normalize_name(row["scientific_name"]) == key for row in rows)


def db_species_names() -> list[str]:
    """Taklif qilingan va rad etilgan nomlarni Gemini promptiga kiritadi."""
    with db_connect() as db:
        rows = db.execute("SELECT scientific_name FROM animals").fetchall()
    return [row["scientific_name"] for row in rows]


def save_species(animal: dict[str, Any], status: str = "pending") -> int:
    """Yangi hayvonni mahalliy bazaga holati bilan saqlaydi."""
    with db_connect() as db:
        cursor = db.execute(
            "INSERT INTO animals(scientific_name,payload_json,status) VALUES(?,?,?)",
            (animal["nomi_lotin"].strip(), json.dumps(animal, ensure_ascii=False), status),
        )
        return int(cursor.lastrowid)


def get_species(species_id: int) -> sqlite3.Row | None:
    """Tugma bosilganda tegishli taklif yozuvini topadi."""
    with db_connect() as db:
        return db.execute("SELECT * FROM animals WHERE id=?", (species_id,)).fetchone()


def update_status(species_id: int, status: str) -> None:
    """Taklif holatini va oxirgi yangilanish vaqtini saqlaydi."""
    with db_connect() as db:
        db.execute("UPDATE animals SET status=?, updated_at=datetime('now') WHERE id=?", (status, species_id))


def daily_new_count() -> int:
    """Toshkent mahalliy sanasida yaratilgan barcha takliflarni sanaydi."""
    today = datetime.now(TZ).date()
    start = datetime.combine(today, clock_time.min, TZ).astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    end = datetime.combine(today + timedelta(days=1), clock_time.min, TZ).astimezone(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    with db_connect() as db:
        row = db.execute("SELECT COUNT(*) AS n FROM animals WHERE created_at>=? AND created_at<?", (start, end)).fetchone()
    return int(row["n"])


def auth_headers() -> dict[str, str]:
    """Sayt API'si uchun Authorization headerini tayyorlaydi."""
    value = f"{AUTH_SCHEME} {SITE_API_KEY}".strip() if AUTH_SCHEME else SITE_API_KEY
    return {"Authorization": value, "Accept": "application/json", "Content-Type": "application/json"}


def _get_site_species_sync() -> list[dict[str, Any]]:
    """Saytdagi hayvonlarni GET API orqali oladi (sinxron HTTP yordamchisi)."""
    response = requests.get(SITE_API_URL, headers=auth_headers(), timeout=(8, 25))
    response.raise_for_status()
    data = response.json()
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for key in ("results", "items", "animals", "data"):
            value = data.get(key)
            if isinstance(value, list):
                return value
            if isinstance(value, dict):
                nested = value.get("results") or value.get("items")
                if isinstance(nested, list):
                    return nested
    raise ValueError("Sayt API javobida hayvonlar ro'yxati topilmadi")


async def get_site_species() -> list[dict[str, Any]]:
    """Sayt API so'rovini asyncio event loop'ini bloklamasdan bajaradi."""
    return await asyncio.to_thread(_get_site_species_sync)


def _post_site_species_sync(animal: dict[str, Any]) -> None:
    """Tasdiqlangan ma'lumotni saytga POST qiladi; Gemini bu funksiyani bevosita chaqirmaydi."""
    response = requests.post(SITE_API_URL, headers=auth_headers(), json=animal, timeout=(8, 30))
    response.raise_for_status()


async def post_site_species(animal: dict[str, Any]) -> None:
    """Saytga yozish HTTP so'rovini alohida threadda bajaradi."""
    animal = validate_animal(animal)
    await asyncio.to_thread(_post_site_species_sync, animal)


def is_trusted_url(value: str, kind: str) -> bool:
    """Rasm va manba URL'larini HTTPS hamda ruxsat etilgan domenlarga cheklaydi."""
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
    """AI qaytargan JSON'ning majburiy maydonlari va URL/statuslarini tekshiradi."""
    if not isinstance(value, dict) or any(not isinstance(value.get(key), str) or not value[key].strip() for key in FIELDS):
        raise ValueError("JSON maydoni yo'q yoki bo'sh")
    animal = {key: value[key].strip() for key in FIELDS}
    if animal["holati"] not in IUCN_CODES:
        raise ValueError("IUCN holati VU/EN/CR bo'lishi kerak")
    if not re.fullmatch(r"[A-Z][a-z]+(?:\s+[a-z][a-z-]+)+", animal["nomi_lotin"]):
        raise ValueError("Lotincha ilmiy nom kutilgan formatda emas")
    sentences = [s for s in re.split(r"(?<=[.!?])\s+", animal["tavsif"]) if s.strip()]
    if not 3 <= len(sentences) <= 5:
        raise ValueError("Tavsif 3-5 gapdan iborat bo'lishi kerak")
    if not is_trusted_url(animal["rasm_url"], "image"):
        raise ValueError("Rasm manzili Wikimedia Commons domenida emas")
    if not is_trusted_url(animal["manba_url"], "source"):
        raise ValueError("Manba IUCN, WWF yoki Wikipedia domenida emas")
    return animal


def extract_json(text: str) -> Any:
    """Gemini javobidan JSON obyektni, markdown panjarasi bo'lsa ham, ajratadi."""
    raw = text.strip()
    raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.IGNORECASE)
    start, end = raw.find("{"), raw.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("Gemini JSON obyekt qaytarmadi")
    return json.loads(raw[start : end + 1])


def _generate_sync(excluded: list[str]) -> dict[str, str]:
    """Google Search grounding bilan bitta yangi tur haqidagi faktlarni izlaydi."""
    prompt = f"""Google Search orqali tekshir. IUCN Red List holati VU, EN yoki CR bo'lgan, quyidagi ro'yxatda YO'Q bitta hayvon turini tanla: {', '.join(excluded) if excluded else 'hech biri'}.
Faqat quyidagi kalitlardan iborat bitta JSON obyekt qaytar, boshqa matn yozma:
{{"nomi_uz":"...","nomi_lotin":"...","holati":"VU|EN|CR","tavsif":"O'zbek tilida aniq 3-5 gap","yashash_joyi":"...","soni_taxminan":"taxmin va yil yoki noma'lumligi","rasm_url":"HTTPS to'g'ridan-to'g'ri upload.wikimedia.org rasm manzili","manba_url":"HTTPS IUCN, WWF yoki Wikipedia maqolasi"}}
IUCN holati va manbani qidiruv natijalari bilan tekshir. Rasm fayli Wikimedia Commons'da ochiq litsenziyada ekanini tekshir; ishonchsiz bo'lsa boshqa tur tanla. Populyatsiya taxmini eskirgan bo'lishi mumkinligini ko'rsat."""
    result = gemini_client.models.generate_content(
        model=MODEL,
        contents=prompt,
        config=types.GenerateContentConfig(
            tools=[types.Tool(google_search=types.GoogleSearch())],
            temperature=0.3,
        ),
    )
    if not result.text:
        raise ValueError("Gemini bo'sh javob qaytardi")
    return validate_animal(extract_json(result.text))


async def generate_animal(excluded: list[str]) -> dict[str, str]:
    """429 limitida 60 soniya kutib, Gemini so'rovini uch martagacha takrorlaydi."""
    for attempt in range(3):
        try:
            return await asyncio.to_thread(_generate_sync, excluded)
        except Exception as exc:
            status = getattr(exc, "status_code", None) or getattr(exc, "code", None)
            limited = status == 429 or "429" in str(exc) or "RESOURCE_EXHAUSTED" in str(exc).upper()
            if not limited or attempt == 2:
                raise
            logger.warning("Gemini 429, 60 soniya kutish (%s/3)", attempt + 1)
            await asyncio.sleep(60)
    raise RuntimeError("Gemini qayta urinishlari tugadi")


def site_has_species(species: list[dict[str, Any]], scientific_name: str) -> bool:
    """Sayt ro'yxatida nomi turli maydonlarda kelgan bo'lsa ham dublikatni topadi."""
    target = normalize_name(scientific_name)
    return any(
        normalize_name(str(item.get("nomi_lotin") or item.get("scientific_name") or item.get("latin_name") or "")) == target
        for item in species
        if isinstance(item, dict)
    )


async def notify_admin(context: ContextTypes.DEFAULT_TYPE, message: str) -> None:
    """Admin chatiga qisqa xabar yuboradi; yetkazish xatosini ham logga yozadi."""
    try:
        await context.bot.send_message(chat_id=ADMIN_CHAT_ID, text=message)
    except Exception:
        logger.exception("Admin xabari yuborilmadi")


async def alert_failure(context: ContextTypes.DEFAULT_TYPE, message: str, exc: Exception) -> None:
    """Xatoni to'liq loglab, admin uchun qisqa ogohlantirish yuboradi."""
    logger.exception("%s: %s", message, exc)
    await notify_admin(context, f"⚠️ {message}. Tafsilot bot.log faylida.")


def animal_caption(animal: dict[str, str]) -> str:
    """Telegram caption'ni HTML escaping bilan xavfsiz tayyorlaydi."""
    return (
        f"<b>{html.escape(animal['nomi_uz'])}</b> (<i>{html.escape(animal['nomi_lotin'])}</i>)\n"
        f"IUCN: <b>{html.escape(animal['holati'])}</b>\n\n"
        f"{html.escape(animal['tavsif'])}\n\n"
        f"Yashash joyi: {html.escape(animal['yashash_joyi'])}\n"
        f"Taxminiy soni: {html.escape(animal['soni_taxminan'])}\n"
        f"Manba: {html.escape(animal['manba_url'])}"
    )


async def send_proposal(context: ContextTypes.DEFAULT_TYPE, species_id: int, animal: dict[str, str]) -> None:
    """Admin uchun rasm, manba va qo'shish/rad etish tugmalarini yuboradi."""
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
        logger.exception("Rasm yuborilmadi; matnli taklif yuboriladi")
        await context.bot.send_message(chat_id=ADMIN_CHAT_ID, text=caption, parse_mode=ParseMode.HTML, reply_markup=keyboard)


async def discover_one(context: ContextTypes.DEFAULT_TYPE) -> bool:
    """Sayt va SQLite dublikatlarini tekshirib, faqat yangi tur uchun taklif yaratadi."""
    if daily_new_count() >= 5:
        logger.info("Kunlik 5 ta taklif chegarasiga yetildi")
        return False
    existing = await get_site_species()
    excluded = [str(item.get("scientific_name") or item.get("nomi_lotin") or "") for item in existing if isinstance(item, dict)]
    excluded = [name for name in excluded if name] + db_species_names()
    for _ in range(5):
        animal = await generate_animal(excluded)
        name = animal["nomi_lotin"]
        if site_has_species(existing, name) or db_has_species(name):
            logger.info("Dublikat topildi, Gemini'dan boshqasi so'raladi: %s", name)
            excluded.append(name)
            continue
        # Qidiruv davomida saytga boshqa jarayon yozib qo'ygan bo'lishi mumkin.
        existing = await get_site_species()
        if site_has_species(existing, name):
            logger.info("Saqlashdan oldin sayt dublikati topildi: %s", name)
            excluded.append(name)
            continue
        species_id = save_species(animal, "pending")
        if AVTO_REJIM:
            update_status(species_id, "approved")
            await post_site_species(animal)
            update_status(species_id, "added")
            await notify_admin(context, f"✅ Saytga qo'shildi: {animal['nomi_uz']}")
        else:
            await send_proposal(context, species_id, animal)
        return True
    logger.info("5 urinishda ham yangi hayvon topilmadi")
    return False


async def run_search(context: ContextTypes.DEFAULT_TYPE, *, scheduled: bool = False) -> None:
    """Qidiruvni bitta vaqtda bajaradi, kunlik chegarani ushlab, xatolarni boshqaradi."""
    if _run_lock.locked():
        logger.info("Oldingi qidiruv hali davom etmoqda; takroriy qidiruv o'tkazib yuborildi")
        return
    async with _run_lock:
        try:
            await discover_one(context)
        except requests.RequestException as exc:
            await alert_failure(context, "Saytga ulanib bo'lmadi", exc)
        except Exception as exc:
            label = "Gemini limiti tugadi" if "429" in str(exc) or "RESOURCE_EXHAUSTED" in str(exc).upper() else "Hayvon qidirishda xatolik"
            await alert_failure(context, label, exc)


async def search_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Faqat admin uchun /qidir buyrug'ini bajaradi."""
    if not update.effective_user or update.effective_user.id != ADMIN_CHAT_ID:
        return
    await run_search(context)


async def edit_proposal_message(query: Any, text: str, *, reply_markup: InlineKeyboardMarkup | None = None) -> None:
    """Taklif fotosurat yoki matn sifatida yuborilganiga qarab tegishli usulda tahrirlaydi."""
    if query.message and query.message.photo:
        await query.edit_message_caption(caption=text, parse_mode=ParseMode.HTML, reply_markup=reply_markup)
    else:
        await query.edit_message_text(text=text, parse_mode=ParseMode.HTML, reply_markup=reply_markup)


async def decision_callback(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    """Inline tugmalarni faqat ADMIN_CHAT_ID egasidan qabul qilib, qarorni bajaradi."""
    query = update.callback_query
    if not query:
        return
    if not query.from_user or query.from_user.id != ADMIN_CHAT_ID or not query.message or query.message.chat.id != ADMIN_CHAT_ID:
        await query.answer("Bu tugmalar faqat admin uchun.", show_alert=True)
        return
    await query.answer()
    species_id: int | None = None
    try:
        action, raw_id = (query.data or "").split(":", 1)
        species_id = int(raw_id)
        row = get_species(species_id)
        if not row:
            await query.edit_message_reply_markup(reply_markup=None)
            return
        animal = json.loads(row["payload_json"])
        if action == "reject":
            if row["status"] != "pending":
                await edit_proposal_message(query, "Bu taklif avval ko'rib chiqilgan.")
                return
            update_status(species_id, "rejected")
            await edit_proposal_message(query, f"❌ Rad etildi: {html.escape(animal['nomi_uz'])}")
            return
        if action != "approve" or row["status"] not in {"pending", "approved"}:
            await edit_proposal_message(query, "Bu taklif avval ko'rib chiqilgan.")
            return
        # Tasdiqlangan holat POST oldidan saqlanadi; xatoda taklifni qayta bosish mumkin.
        update_status(species_id, "approved")
        if site_has_species(await get_site_species(), animal["nomi_lotin"]):
            update_status(species_id, "added")
            await edit_proposal_message(query, "Saytda allaqachon mavjud; takroriy yozuv yuborilmadi.")
            return
        await post_site_species(animal)
        update_status(species_id, "added")
        await edit_proposal_message(query, f"✅ Saytga qo'shildi: {html.escape(animal['nomi_uz'])}")
    except Exception as exc:
        logger.exception("Admin tugmasi amali bajarilmadi")
        await notify_admin(context, "⚠️ Saytga ulanib bo'lmadi; taklif holati saqlandi. bot.log faylini tekshiring.")
        current = get_species(species_id) if species_id is not None else None
        if current and current["status"] in {"pending", "approved"}:
            try:
                await query.edit_message_reply_markup(reply_markup=InlineKeyboardMarkup([[
                    InlineKeyboardButton("✅ Qayta qo'shish", callback_data=f"approve:{species_id}"),
                    InlineKeyboardButton("❌ Rad etish", callback_data=f"reject:{species_id}"),
                ]]))
            except Exception:
                logger.exception("Tugmalarni tiklab bo'lmadi")


async def on_error(update: object, context: ContextTypes.DEFAULT_TYPE) -> None:
    """PTB handlerlaridan tashqarida qolgan xatolarni loglaydi va adminni ogohlantiradi."""
    exc = context.error or RuntimeError("Noma'lum Telegram bot xatosi")
    logger.error("Kutilmagan Telegram xatosi", exc_info=(type(exc), exc, exc.__traceback__))
    await notify_admin(context, "⚠️ Botda kutilmagan xatolik yuz berdi. Tafsilot bot.log faylida.")


def main() -> None:
    """Bazani tayyorlab, buyruq va Toshkent vaqtidagi kunlik ishlarni ishga tushiradi."""
    init_db()
    app = Application.builder().token(BOT_TOKEN).build()
    app.add_handler(CommandHandler("qidir", search_command))
    app.add_handler(CallbackQueryHandler(decision_callback, pattern=r"^(approve|reject):\d+$"))
    app.add_error_handler(on_error)
    if app.job_queue is None:
        raise RuntimeError("JobQueue topilmadi. python-telegram-bot[job-queue] o'rnatilganini tekshiring")
    app.job_queue.run_daily(run_search, time=clock_time(hour=9, minute=0, tzinfo=TZ), name="animal-search-09")
    app.job_queue.run_daily(run_search, time=clock_time(hour=18, minute=0, tzinfo=TZ), name="animal-search-18")
    logger.info("Bot ishga tushmoqda; AVTO_REJIM=%s", AVTO_REJIM)
    app.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
