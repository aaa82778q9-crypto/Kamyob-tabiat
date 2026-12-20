const fs = require("fs");
const express = require("express");
const path = require("path");
const crypto = require("crypto");
const { execFile } = require("child_process");
const multer = require("multer");
const { parse: parseCSV } = require("csv-parse/sync");
const PDFDocument = require("pdfkit");
const { Pool } = require("pg");
const { createAuthorizationUrl, verifyGoogleIdToken } = require("./platform/google-auth");

const PROJECT_ROOT = path.resolve(__dirname, "..");
const FRONTEND_ROOT = path.join(PROJECT_ROOT, "frontend");

function loadDotEnv(file = path.join(PROJECT_ROOT, ".env")) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (key === 'GEMINI_API_KEY' || process.env[key] === undefined) process.env[key] = value;
  }
}
loadDotEnv();

const app = express();
const PORT = Number(process.env.PORT || 3000);
const NODE_ENV = process.env.NODE_ENV || "development";
const SITE_PASSWORD = process.env.SITE_PASSWORD === "CHANGE_THIS_PASSWORD" ? "" : (process.env.SITE_PASSWORD || "");
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENAI_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.1-flash-lite";
const AI_PROVIDER = (process.env.AI_PROVIDER || "gemini").toLowerCase(); // "gemini" (bepul, tavsiya etiladi) | "ollama" (bepul, mahalliy) | "openai"
const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "qwen2.5:7b";
const GOOGLE_CLIENT_ID = process.env.GOOGLE_CLIENT_ID || "";
const GOOGLE_CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET || "";
const GOOGLE_REDIRECT_URI = process.env.GOOGLE_REDIRECT_URI || "";

function validGoogleRedirectUri(value) {
  try {
    const url = new URL(value);
    const localHttp = NODE_ENV !== "production" && url.protocol === "http:" && ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
    return (url.protocol === "https:" || localHttp) && url.pathname === "/auth/google/callback" && !url.search && !url.hash && !url.username && !url.password;
  } catch (_) {
    return false;
  }
}

function googleOAuthEnabled() {
  return Boolean(GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET && validGoogleRedirectUri(GOOGLE_REDIRECT_URI));
}

app.disable("x-powered-by");
const { sendHtml, securityHeaders } = require("./platform/security");
app.use(securityHeaders);
// PostgreSQL ulangan bo'lsa sessiyalar nusxalar orasida umumiy: kesh bo'sh yoki eskirgan bo'lsa bazadan qayta tekshiramiz
app.use((req, res, next) => {
  if (!pool || !dbReady) return next();
  const cookie = req.headers.cookie || "";
  const m = /(?:^|;\s*)kt_google_session=([^;]+)/.exec(cookie);
  if (!m) return next();
  const key = accounts.sha(decodeURIComponent(m[1])), cached = sessions.get(key);
  if (cached && Date.now() - (cached.checked || 0) < 60_000) return next();
  accounts.lookupSession(key).then((rec) => {
    if (rec) sessions.set(key, { ...rec, checked: Date.now() }); else sessions.delete(key);
    next();
  }).catch(() => next());
});
const PUBLIC_SITE = /^(1|true|yes)$/i.test(process.env.PUBLIC_SITE || "");
// AI yordamchi rasm (base64) qabul qiladi, shuning uchun faqat shu yo'l uchun kattaroq limit; qolgan hamma yo'llarda 32 KB.
app.use("/api/assistant/ask", express.json({ limit: "2mb" }));
app.use(express.json({ limit: "32kb" }));
app.use(express.urlencoded({ extended: false, limit: "32kb" }));

// ---- Sessiyalar va login himoyasi ----
const sessions = new Map(); // kalit: token SHA-256 xeshi (xom token faqat cookie'da)
const googleOAuthStates = new Map();
const accounts = require("./platform/accounts").createAccounts({ pool: () => pool, dbReady: () => dbReady, dataDir: path.join(PROJECT_ROOT, "data") });

function parseCookies(req) {
  const header = req.headers.cookie;
  const out = {};
  if (!header) return out;
  header.split(";").forEach(pair => {
    const idx = pair.indexOf("=");
    if (idx < 0) return;
    out[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
  });
  return out;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
function getSession(req) {
  const token = parseCookies(req).kt_google_session;
  const key = token && accounts.sha(token);
  const session = key && sessions.get(key);
  if (!session) return null;
  if (Date.now() - session.created > SESSION_TTL_MS) { sessions.delete(key); accounts.deleteSession(key).catch(() => {}); accounts.persistSessions(sessions, SESSION_TTL_MS); return null; }
  return session;
}
function isAuthenticated(req) { return !!getSession(req); }

function currentEmail(req) {
  const session = getSession(req);
  return session ? session.email : null;
}

// Bir yoki bir nechta admin hisobini o'qiydi. Ikkala formatni ham qo'llab-quvvatlaydi:
//  - ADMIN_EMAIL / ADMIN_PASSWORD (eski, bitta hisob)
//  - ADMIN_ACCOUNTS=email1:parol1,email2:parol2 (yangi, bir nechta hisob)
function getAdminAccounts() {
  const accounts = [];
  const single = (process.env.ADMIN_EMAIL || "").trim();
  const singlePass = process.env.ADMIN_PASSWORD || "";
  if (single && singlePass && singlePass !== "CHANGE_THIS_PASSWORD") {
    accounts.push({ email: single.toLowerCase(), password: singlePass });
  }
  const multi = (process.env.ADMIN_ACCOUNTS || "").trim();
  if (multi) {
    for (const pair of multi.split(",")) {
      const idx = pair.indexOf(":");
      if (idx < 1) continue;
      const email = pair.slice(0, idx).trim().toLowerCase();
      const password = pair.slice(idx + 1).trim();
      if (email && password && password !== "CHANGE_THIS_PASSWORD") accounts.push({ email, password });
    }
  }
  return accounts;
}

function productionConfigurationErrors() {
  const errors = [];
  let databaseUrl = null;
  try {
    databaseUrl = new URL(process.env.DATABASE_URL || "");
  } catch (_) {
    errors.push("DATABASE_URL must be a valid PostgreSQL connection URL.");
  }
  if (databaseUrl && !["postgres:", "postgresql:"].includes(databaseUrl.protocol)) {
    errors.push("DATABASE_URL must use the postgres:// or postgresql:// scheme.");
  }
  if (databaseUrl && !databaseUrl.hostname) {
    errors.push("DATABASE_URL must include a database host.");
  }

  const adminAccounts = getAdminAccounts();
  const adminEmails = [process.env.ADMIN_EMAIL || "", ...(process.env.ADMIN_EMAILS || "").split(",")].map((value) => value.trim()).filter(Boolean);
  if (!adminAccounts.length && !adminEmails.length) {
    errors.push("Configure an administrator using ADMIN_EMAIL/ADMIN_EMAILS or ADMIN_ACCOUNTS.");
  } else {
    if (adminAccounts.some((account) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(account.email))) {
      errors.push("Every configured administrator must have a valid email address.");
    }
    if (adminAccounts.some((account) => account.password.length < 16)) {
      errors.push("Every configured administrator password must contain at least 16 characters.");
    }
    if (adminEmails.some((email) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      errors.push("Every ADMIN_EMAILS entry must be a valid email address.");
    }
  }

  if ((process.env.SESSION_SECRET || "").length < 32) {
    errors.push("SESSION_SECRET must contain at least 32 characters in production.");
  }

  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI || !validGoogleRedirectUri(GOOGLE_REDIRECT_URI)) {
    errors.push("Configure GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET and an HTTPS GOOGLE_REDIRECT_URI ending in /auth/google/callback.");
  }

  let siteUrl = null;
  try {
    siteUrl = new URL(process.env.SITE_URL || "");
  } catch (_) {
    errors.push("SITE_URL must be the public HTTPS address of this site.");
  }
  if (siteUrl && (siteUrl.protocol !== "https:" || !siteUrl.hostname || siteUrl.username || siteUrl.password)) {
    errors.push("SITE_URL must be a valid public HTTPS address without embedded credentials.");
  }
  return errors;
}

function isAdmin(req) {
  const email = currentEmail(req);
  if (!email) return false;
  const allowedEmails = [process.env.ADMIN_EMAIL || "", ...(process.env.ADMIN_EMAILS || "").split(",")].map((value) => value.trim().toLowerCase()).filter(Boolean);
  return allowedEmails.includes(email) || getAdminAccounts().some(a => a.email === email);
}

function requireAdmin(req, res, next) {
  if (!isAdmin(req)) return res.status(403).json({ error: "Bu amal uchun administrator huquqi kerak." });
  next();
}

function isApprovalOwner(req) {
  const email = currentEmail(req);
  const owner = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  return !!email && !!owner && email.toLowerCase() === owner;
}

function requireApprovalOwner(req, res, next) {
  if (!isApprovalOwner(req)) return res.status(403).json({ error: "Faqat asosiy admin email egasi tasdiqlashi yoki rad etishi mumkin.", code: "approval_owner_required" });
  next();
}

// Faqat kerakli static papka/fayllarni ochamiz — server.js, database.sql,
// package.json, README.md kabi manba fayllar hech qachon browserga uzatilmaydi.
app.use("/css", express.static(path.join(FRONTEND_ROOT, "css")));
app.use("/js", express.static(path.join(FRONTEND_ROOT, "js")));
app.use("/img", express.static(path.join(FRONTEND_ROOT, "img")));
app.use("/vidyo", express.static(path.join(FRONTEND_ROOT, "vidyo")));
app.use("/react-login", express.static(path.join(PROJECT_ROOT, "frontend-react", "dist")));

// PWA va SEO fayllari — root darajasida bo'lishi shart (sw.js to'liq saytni
// nazorat qilishi uchun, robots.txt/sitemap.xml esa qidiruv tizimlari
// standarti bo'yicha aynan shu manzillarda kutiladi).
app.get("/manifest.json", (req, res) => res.sendFile(path.join(FRONTEND_ROOT, "manifest.json")));
app.get("/sw.js", (req, res) => res.sendFile(path.join(FRONTEND_ROOT, "sw.js")));

app.get("/", (req, res) => res.redirect(isAuthenticated(req) || PUBLIC_SITE ? "/home.html" : "/index.html"));
function renderLoginGate(res, mode = "active") {
  const disabled = mode === "disabled";
  const buttonHtml = disabled ? "" : `
      <a href="/auth/google" id="googleLogin" class="btn-gold google-login" data-tr-uz="Google orqali kirish" data-tr-ru="Войти через Google" data-tr-en="Continue with Google">
        <svg class="google-icon" aria-hidden="true" viewBox="0 0 48 48" focusable="false">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/>
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.14-3.08-.4-4.55H24v9.02h12.87c-.56 2.96-2.24 5.48-4.76 7.18l7.73 6C44.36 37.97 46.98 31.84 46.98 24.55Z"/>
          <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.95 23.95 0 0 0 0 21.56l7.98-6.19Z"/>
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.9-5.8l-7.73-6c-2.15 1.45-4.9 2.3-8.17 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/>
        </svg>
        <span data-tr-uz="Google orqali kirish" data-tr-ru="Войти через Google" data-tr-en="Continue with Google">Google orqali kirish</span>
      </a>`;
  const message = disabled ? 'Google orqali kirish vaqtincha o\'chirilgan.' : 'Google orqali kirish vaqtincha o\'chirilgan.';
  const html = `<!DOCTYPE html>
<html lang="uz">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Kirish — Kamyob Tabiat</title>
<meta name="description" content="Kamyob Tabiat saytiga Google akkauntingiz orqali xavfsiz kiring.">
<link rel="icon" href="./img/logo.png">
<link rel="manifest" href="/manifest.json">
<meta name="theme-color" content="#0b120c">
<link rel="apple-touch-icon" href="./img/logo.png">
<link rel="canonical" href="https://kamyobtabiat.uz/">
<meta name="robots" content="index, follow">
<meta property="og:type" content="website">
<meta property="og:title" content="Kirish — Kamyob Tabiat">
<meta property="og:description" content="Kamyob Tabiat saytiga Google akkauntingiz orqali xavfsiz kiring.">
<meta property="og:url" content="https://kamyobtabiat.uz/">
<meta property="og:image" content="https://kamyobtabiat.uz/img/logo.png">
<meta property="og:locale" content="uz_UZ">
<meta name="twitter:card" content="summary">
<link rel="stylesheet" href="./css/style.css">
<script src="/js/csrf.js"></script>
</head>
<body>
  <div class="gate-screen">
    <div class="bg"></div>
    <div class="gate-card">
      <img src="./img/logo.png" alt="Kamyob Tabiat logotipi">
      <h1>Kamyob Tabiat</h1>
      <p class="sub" data-tr-uz="Kirish xizmati hozircha vaqtincha o'chirilgan." data-tr-ru="Вход временно отключён." data-tr-en="Sign-in is temporarily disabled.">Kirish xizmati hozircha vaqtincha o'chirilgan.</p>
      ${buttonHtml}
      <p class="gate-message setup-notice" id="gateMessage" role="status" aria-live="polite" data-tr-uz="Google orqali kirish vaqtincha o'chirilgan." data-tr-ru="Вход через Google временно отключён." data-tr-en="Google sign-in is temporarily disabled.">${message}</p>
    </div>
  </div>
  <script src="./js/gate.js"></script>
</body>
</html>`;
  res.status(200).setHeader("Content-Type", "text/html; charset=utf-8").send(html);
}

app.get("/index.html", (req, res) => {
  if (isAuthenticated(req) || (PUBLIC_SITE && req.query.login !== "1")) return res.redirect("/home.html");
  if (PUBLIC_SITE && req.query.login === "1") return renderLoginGate(res, "disabled");
  sendHtml(req, res, path.join(FRONTEND_ROOT, "index.html"));
});
app.get("/contact.html", (req, res) => sendHtml(req, res, path.join(FRONTEND_ROOT, "contact.html")));
app.get("/image-credits.html", (req, res) => sendHtml(req, res, path.join(FRONTEND_ROOT, "image-credits.html")));
// AI yordamchi (Qizil kitob + sayt yordami) — ochiq sahifa, contact.html kabi
app.get(["/assistant.html", "/assistant"], (req, res) => sendHtml(req, res, path.join(FRONTEND_ROOT, "assistant.html")));

// Parol bilan kiritilgandan keyingina ochiladigan sahifalar
const PROTECTED_PAGES = ["home.html", "nature.html", "animals.html", "birds.html", "underwater.html"];
app.get(PROTECTED_PAGES.map(p => "/" + p), (req, res) => {
  if (!isAuthenticated(req) && !PUBLIC_SITE) return res.redirect("/index.html");
  sendHtml(req, res, path.join(FRONTEND_ROOT, req.path.slice(1)));
});

// Faqat ADMIN_EMAIL bilan kirgan foydalanuvchi uchun boshqaruv paneli
app.get("/admin.html", (req, res) => {
  if (!isAuthenticated(req)) return res.redirect("/index.html");
  if (!isAdmin(req)) return res.redirect("/home.html");
  sendHtml(req, res, path.join(FRONTEND_ROOT, "admin.html"));
});

// Har bir limiter o'z hisoblagichiga ega (avval hammasi bitta umumiy hisoblagichni bo'lishardi:
// ko'p API so'rovdan keyin login ham bloklanib qolardi).
function rateLimit(windowMs, max) {
  const buckets = new Map();
  setInterval(() => { const t = Date.now(); for (const [k, v] of buckets) if (t - v.start > windowMs) buckets.delete(k); }, Math.max(windowMs, 60_000)).unref();
  return (req, res, next) => {
    const key = req.ip || "unknown";
    const now = Date.now();
    const bucket = buckets.get(key) || { start: now, count: 0 };
    if (now - bucket.start > windowMs) { bucket.start = now; bucket.count = 0; }
    bucket.count++;
    buckets.set(key, bucket);
    if (bucket.count > max) return res.status(429).json({ error: "Juda ko'p so'rov. Birozdan keyin urinib ko'ring.", code: "rate_limited", status: 429 });
    next();
  };
}
const apiLimiter = rateLimit(60_000, Number(process.env.RATE_LIMIT_API) || 300); // yangi platforma sahifalari ko'proq so'rov yuboradi (suggest, sahifalash)
const authLimiter = rateLimit(15 * 60_000, 20);
// Click to'lov webhooklari rate limiterdan chetda qoladi: ular bitta IP'dan
// ketma-ket keladi va 429 bilan bloklansa, pul yechilgan bo'lsa-da to'lov
// tasdiqlanmay qolishi mumkin (Click qayta urinib, oxiri "osilib" qoladi).
app.use("/api", (req, res, next) => {
  if (req.path === "/click/prepare" || req.path === "/click/complete") return next();
  return apiLimiter(req, res, next);
});

let pool = null;
if (process.env.DATABASE_URL) {
  try {
    const databaseUrl = new URL(process.env.DATABASE_URL);
    if (!["postgres:", "postgresql:"].includes(databaseUrl.protocol) || !databaseUrl.hostname) throw new Error("PostgreSQL URL kutilgan formatda emas.");
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: ["localhost", "127.0.0.1", "[::1]"].includes(databaseUrl.hostname.toLowerCase()) ? false : { rejectUnauthorized: true },
      max: 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
      query_timeout: 30_000,
      allowExitOnIdle: false
    });
  } catch (err) {
    console.error("DATABASE_URL noto'g'ri:", err.message);
  }
}

let poolClosingPromise = null;
async function closeDatabasePool() {
  if (poolClosingPromise) return poolClosingPromise;
  const closingPool = pool;
  pool = null;
  dbReady = false;
  if (!closingPool) return;
  poolClosingPromise = closingPool.end().catch((err) => {
    if (!/Cannot use a pool after calling end/i.test(err.message || "")) {
      console.error("Database pool yopishda xato:", err.message);
    }
  }).finally(() => { poolClosingPromise = null; });
  return poolClosingPromise;
}

// MUHIM: agar bo'sh turgan ulanishlardan biri tarmoq uzilishi yoki bazaning
// vaqtinchalik o'chishi tufayli xato bersa va bu yerda tutilmasa, Node.js
// butun serverni yiqitib qo'yadi. Shu handler orqali bunday xatolar shunchaki
// logga yoziladi, sayt esa ishlashda davom etadi.
if (pool) {
  pool.on("error", (err) => {
    console.error("Ma'lumotlar bazasi ulanishida kutilmagan xato:", err.message);
  });
}

let dbReady = false;

// Boshlang'ich (seed) turlar endi kodda emas — db/seed-species.json faylida. Baza bo'sh bo'lsa shu yerdan to'ldiriladi;
// baza yo'q bo'lsa lokal rejimda xotiraga yuklanadi. Haqiqiy ma'lumot manbai — PostgreSQL / admin panel.
let SPECIES = JSON.parse(fs.readFileSync(path.join(__dirname, "db", "seed-species.json"), "utf8"));

let nextId = 132;



let platform = null; // platform/index.js (pastda ulanadi)

async function initDatabase() {
  if (!pool) return;
  const initializingPool = pool;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS species (
      id INTEGER PRIMARY KEY,
      category TEXT NOT NULL CHECK (category IN ('plants','animals','underwater','birds')),
      image TEXT DEFAULT '',
      video TEXT DEFAULT '',
      aliases TEXT DEFAULT '',
      lat DOUBLE PRECISION,
      lng DOUBLE PRECISION,
      name_uz TEXT NOT NULL,
      name_ru TEXT DEFAULT '',
      name_en TEXT DEFAULT '',
      status_uz TEXT DEFAULT '',
      status_ru TEXT DEFAULT '',
      status_en TEXT DEFAULT '',
      description_uz TEXT DEFAULT '',
      description_ru TEXT DEFAULT '',
      description_en TEXT DEFAULT ''
    )
  `);
  // v7: yangi kategoriyalar (fish, reptiles, amphibians) uchun eski CHECK cheklovi seeddan OLDIN olib tashlanadi
  await pool.query(`ALTER TABLE species DROP CONSTRAINT IF EXISTS species_category_check`);
  // Eski (lat/lng ustunlaridan oldin yaratilgan) bazalarga moslashish uchun
  await pool.query(`ALTER TABLE species ADD COLUMN IF NOT EXISTS lat DOUBLE PRECISION`);
  await pool.query(`ALTER TABLE species ADD COLUMN IF NOT EXISTS lng DOUBLE PRECISION`);
  const count = Number((await pool.query("SELECT COUNT(*)::int AS count FROM species")).rows[0].count);
  if (count === 0) {
    for (const s of SPECIES) {
      await pool.query(`
        INSERT INTO species
        (id,category,image,video,aliases,lat,lng,name_uz,name_ru,name_en,status_uz,status_ru,status_en,description_uz,description_ru,description_en)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        ON CONFLICT (id) DO NOTHING
      `, [s.id,s.category,s.image,s.video,s.aliases,s.location&&s.location.lat,s.location&&s.location.lng,s.name.uz,s.name.ru,s.name.en,s.status.uz,s.status.ru,s.status.en,s.description.uz,s.description.ru,s.description.en]);
    }
  }
  // v7: seed faylidagi yangi turlar (id 62+) mavjud bazaga ham QO'SHILADI (faqat yo'q bo'lganlari; mavjud yozuvlarga tegilmaydi)
  if (count > 0) {
    for (const s of SPECIES) {
      if (s.id < 62) continue;
      await pool.query(`
        INSERT INTO species
        (id,category,image,video,aliases,lat,lng,name_uz,name_ru,name_en,status_uz,status_ru,status_en,description_uz,description_ru,description_en)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
        ON CONFLICT (id) DO NOTHING
      `, [s.id,s.category,s.image,s.video,s.aliases,s.location&&s.location.lat,s.location&&s.location.lng,s.name.uz,s.name.ru,s.name.en,s.status.uz,s.status.ru,s.status.en,s.description.uz,s.description.ru,s.description.en]);
    }
  }
  for (const s of SPECIES) {
    if (!s.image) continue;
    await pool.query(
      "UPDATE species SET image = $2 WHERE id = $1 AND COALESCE(image, '') = ''",
      [s.id, s.image]
    );
  }
  // 1-bosqich: relyatsion arxitektura (additive). Xato bo'lsa eski funksiyalar ishlashda davom etadi.
  try {
    await require("./db/migrate").runMigration(pool);
    console.log("DB migratsiyasi: relyatsion tuzilma tayyor.");
  } catch (err) {
    console.error("DB migratsiyasi bajarilmadi (eski tuzilma ishlashda davom etadi):", err.message);
    if (NODE_ENV === "production") throw err;
  }
  if (pool !== initializingPool) return;
  dbReady = true;
}

function dbToSpecies(row) {
  return {
    id: row.id, category: row.category, image: row.image || "", video: row.video || "", aliases: row.aliases || "", is_uzbekistan: row.is_uzbekistan === true,
    location: (row.lat != null && row.lng != null) ? { lat: Number(row.lat), lng: Number(row.lng) } : null,
    name: { uz: row.name_uz, ru: row.name_ru || "", en: row.name_en || "" },
    status: { uz: row.status_uz || "", ru: row.status_ru || "", en: row.status_en || "" },
    description: { uz: row.description_uz || "", ru: row.description_ru || "", en: row.description_en || "" }
  };
}

async function getSpeciesList() {
  if (!pool || !dbReady) return SPECIES;
  const { rows } = await pool.query("SELECT * FROM species WHERE is_public=TRUE ORDER BY id");
  return rows.map(dbToSpecies);
}

async function saveSpecies(s) {
  if (!pool || !dbReady) return;
  await pool.query(`
    INSERT INTO species
    (id,category,image,video,aliases,lat,lng,name_uz,name_ru,name_en,status_uz,status_ru,status_en,description_uz,description_ru,description_en)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)
    ON CONFLICT (id) DO UPDATE SET
      category=EXCLUDED.category, image=EXCLUDED.image, video=EXCLUDED.video, aliases=EXCLUDED.aliases,
      lat=EXCLUDED.lat, lng=EXCLUDED.lng,
      name_uz=EXCLUDED.name_uz, name_ru=EXCLUDED.name_ru, name_en=EXCLUDED.name_en,
      status_uz=EXCLUDED.status_uz, status_ru=EXCLUDED.status_ru, status_en=EXCLUDED.status_en,
      description_uz=EXCLUDED.description_uz, description_ru=EXCLUDED.description_ru, description_en=EXCLUDED.description_en
  `, [s.id,s.category,s.image,s.video,s.aliases,s.location&&s.location.lat,s.location&&s.location.lng,s.name.uz,s.name.ru,s.name.en,s.status.uz,s.status.ru,s.status.en,s.description.uz,s.description.ru,s.description.en]);
  // Yangi relyatsion tuzilma bilan sinxronlash (tarjimalar, kategoriya, slug) — eski admin paneldan tahrirlansa ham ma'lumot mos qoladi
  try {
    for (const lang of ["uz", "ru", "en"]) {
      await pool.query(`INSERT INTO species_translations(species_id,lang,common_name,description,status_text) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT (species_id,lang) DO UPDATE SET common_name=EXCLUDED.common_name, description=EXCLUDED.description, status_text=EXCLUDED.status_text`,
        [s.id, lang, s.name[lang] || "", s.description[lang] || "", s.status[lang] || ""]);
    }
    await pool.query(`UPDATE species SET category_id=(SELECT id FROM categories WHERE slug=$2),
      slug=COALESCE(slug, regexp_replace(lower(COALESCE(NULLIF($3,''),'species-'||id)),'[^a-z0-9]+','-','g')) WHERE id=$1`, [s.id, s.category, s.name.en || ""]);
  } catch (e) { console.error("Relyatsion sinxronlash xatosi:", e.message); }
}

// Admin panel uchun: xotiradagi ro'yxat va bazani birga yangilaydi (baza
// ulanmagan/vaqtincha uzilgan bo'lsa ham sayt xotiradan ishlashda davom etadi).
async function upsertSpecies(s) {
  const idx = SPECIES.findIndex(x => x.id === s.id);
  if (idx !== -1) SPECIES[idx] = s; else SPECIES.push(s);
  await saveSpecies(s);
  if (platform) platform.invalidate();
}

async function deleteSpeciesById(id) {
  const idx = SPECIES.findIndex(x => x.id === id);
  if (idx !== -1) SPECIES.splice(idx, 1);
  if (pool && dbReady) {
    await pool.query("DELETE FROM species WHERE id = $1", [id]);
  }
  if (platform) platform.invalidate();
}

const ALLOWED_CATEGORIES = ["animals", "birds", "plants", "underwater", "fish", "reptiles", "amphibians", "insects", "fungi"];
const UZBEKISTAN_IDS = new Set([5, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, ...require("./db/enrichment").UZ_IDS]);
const isUzSpecies = (s) => s.is_uzbekistan === true || UZBEKISTAN_IDS.has(s.id);

function normalize(str) {
  return (str || "").toLowerCase().replace(/['`ʻʼ‘’]/g, "'").trim();
}

// AI javobi bema'ni/sifatsiz bo'lsa (masalan kichik model "tur nomi" degan
// literal so'zni haqiqiy nom o'rniga qaytarib yuborsa, yoki bir so'zni
// bir necha marta takrorlasa), buni saytga chiqarmasdan rad etamiz.
const AI_PLACEHOLDER_WORDS = new Set(["tur nomi", "nomi", "noma'lum", "name", "unknown", "n/a", "-", "javob", "matn"]);
function isPlausibleAIResult(aiResult) {
  const name = normalize(aiResult.name_uz);
  if (!name || AI_PLACEHOLDER_WORDS.has(name)) return false;
  const desc = String(aiResult.description_uz || "").trim();
  if (desc.length < 15) return false;
  const words = desc.toLowerCase().split(/[\s,.]+/).filter(w => w.length > 3);
  if (words.length >= 4) {
    const counts = {};
    for (const w of words) counts[w] = (counts[w] || 0) + 1;
    const maxCount = Math.max(...Object.values(counts));
    if (maxCount / words.length > 0.4) return false; // bir so'z matnning 40%+ini tashkil qilsa - takrorlanish
  }
  return true;
}

function localize(s, lang = "uz") {
  return {
    id: s.id,
    category: s.category,
    image: s.image,
    video: s.video,
    location: s.location || null,
    name: s.name[lang] || s.name.uz,
    name_en: lang !== "en" ? (s.name.en || "") : "",
    status: s.status[lang] || s.status.uz,
    description: s.description[lang] || s.description.uz,
  };
}

function getLang(req) {
  const lang = normalize(req.query.lang);
  return ["uz", "ru", "en"].includes(lang) ? lang : "uz";
}

// Async route handlerlarda DB so'rovi vaqtincha xato bersa ham server
// yiqilib qolmasligi yoki so'rov "osilib qolmasligi" uchun umumiy wrapper.
function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      console.error(`${req.method} ${req.path} xatosi:`, err.message);
      if (!res.headersSent) res.status(500).json({ error: "Serverda vaqtinchalik xatolik yuz berdi." });
    });
  };
}

async function recordAdminSpeciesActivity(req, action, id, previousValue, newValue) {
  if (!pool || !dbReady) return;
  await pool.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,previous_value,new_value,result,details)
    VALUES('admin',$1,$2,'species',$3,$4::jsonb,$5::jsonb,'success','{}'::jsonb)`, [currentEmail(req) || "admin", action, String(id || ""),
    previousValue == null ? null : JSON.stringify(previousValue), newValue == null ? null : JSON.stringify(newValue)]);
}

platform = require("./platform").mountPlatform({
  app, root: FRONTEND_ROOT, dataDir: path.join(PROJECT_ROOT, "data"), env: { AI_PROVIDER, GEMINI_API_KEY, GEMINI_MODEL, GEMINI_RESEARCH_MODEL: process.env.GEMINI_RESEARCH_MODEL || "", OPENAI_API_KEY, OPENAI_MODEL, OLLAMA_URL, OLLAMA_MODEL,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || "", TELEGRAM_CHAT_ID: process.env.TELEGRAM_CHAT_ID || "",
    RESEND_API_KEY: process.env.RESEND_API_KEY || "", RESEND_FROM_EMAIL: process.env.RESEND_FROM_EMAIL || "",
    ADMIN_NOTIFICATION_EMAIL: process.env.ADMIN_NOTIFICATION_EMAIL || process.env.ADMIN_EMAIL || "",
    ESKIZ_EMAIL: process.env.ESKIZ_EMAIL || "", ESKIZ_PASSWORD: process.env.ESKIZ_PASSWORD || "",
    ESKIZ_FROM: process.env.ESKIZ_FROM || "4546", ADMIN_PHONE_NUMBER: process.env.ADMIN_PHONE_NUMBER || ""
  },
  pool: () => pool, dbReady: () => dbReady, getLegacyList: () => getSpeciesList(), upsertLegacy: (s) => upsertSpecies(s), deleteLegacy: (id) => deleteSpeciesById(id),
  isAuthenticated, currentEmail, isAdmin, requireAdmin, isApprovalOwner, requireApprovalOwner, parseCookies, multer, parseCSV,
  csvUpload: null
});
// CSV yuklash (2 MB gacha, faqat .csv)
platform.ctx.csvUpload = multer({
  storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (/\.csv$/i.test(file.originalname) || file.mimetype === "text/csv" || file.mimetype === "application/vnd.ms-excel") ? cb(null, true) : cb(new Error("Faqat .csv fayl qabul qilinadi."))
});

app.get("/api/species", asyncHandler(async (req, res) => {
  const lang = getLang(req);
  const category = normalize(req.query.category);
  const all = await getSpeciesList();
  const rows = (category ? all.filter(s => s.category === category) : all).map(s => localize(s, lang));
  res.json({ count: rows.length, results: rows });
}));

app.get("/api/species/:id", asyncHandler(async (req, res) => {
  const lang = getLang(req);
  const all = await getSpeciesList();
  const row = all.find(s => s.id === Number(req.params.id));
  if (!row) return res.status(404).json({ error: "Tur topilmadi" });
  res.json(localize(row, lang));
}));

// ---- PDF fakt-varag'i ----
const DEJAVU_REGULAR = path.join(PROJECT_ROOT, "node_modules", "dejavu-fonts-ttf", "ttf", "DejaVuSans.ttf");
const DEJAVU_BOLD = path.join(PROJECT_ROOT, "node_modules", "dejavu-fonts-ttf", "ttf", "DejaVuSans-Bold.ttf");
const PDF_LABELS = {
  uz: { title: "Tur haqida ma'lumot varag'i", category: "Turkum", status: "Holati", description: "Tavsif", generated: "Yaratilgan sana", source: "Manba", sci: "Ilmiy nom", rb: "Qizil Kitob holati", iucn: "IUCN holati", pop: "Populyatsiya", hab: "Yashash muhiti", thr: "Tahdidlar", con: "Muhofaza", srcs: "Manbalar" },
  ru: { title: "Информационный лист о виде", category: "Категория", status: "Статус", description: "Описание", generated: "Дата создания", source: "Источник", sci: "Научное название", rb: "Статус Красной книги", iucn: "Статус МСОП", pop: "Численность", hab: "Среда обитания", thr: "Угрозы", con: "Охрана", srcs: "Источники" },
  en: { title: "Species fact sheet", category: "Category", status: "Status", description: "Description", generated: "Generated on", source: "Source", sci: "Scientific name", rb: "Red Book status", iucn: "IUCN status", pop: "Population", hab: "Habitat", thr: "Threats", con: "Conservation", srcs: "Sources" }
};
const CATEGORY_LABELS = {
  uz: { plants: "O'simliklar", animals: "Hayvonlar", underwater: "Suv osti", birds: "Qushlar" },
  ru: { plants: "Растения", animals: "Животные", underwater: "Подводный мир", birds: "Птицы" },
  en: { plants: "Plants", animals: "Animals", underwater: "Underwater", birds: "Birds" }
};

app.get("/api/species/:id/pdf", asyncHandler(async (req, res) => {
  const lang = getLang(req);
  const all = await getSpeciesList();
  const row = all.find(s => s.id === Number(req.params.id));
  if (!row) return res.status(404).json({ error: "Tur topilmadi" });
  const s = localize(row, lang);
  const labels = PDF_LABELS[lang] || PDF_LABELS.uz;
  const categoryLabel = (CATEGORY_LABELS[lang] || CATEGORY_LABELS.uz)[s.category] || s.category;

  const doc = new PDFDocument({ size: "A4", margin: 50 });
  doc.registerFont("body", DEJAVU_REGULAR);
  doc.registerFont("bold", DEJAVU_BOLD);

  const asciiFallbackName = `species-${s.id}`;
  const unicodeFileName = String(s.name).replace(/[^\p{L}\p{N}\- ]+/gu, "").trim().slice(0, 60) || asciiFallbackName;
  res.setHeader("Content-Type", "application/pdf");
  // RFC 5987: ASCII fallback nomi (eski brauzerlar uchun) + UTF-8 kodlangan
  // haqiqiy nom (masalan ruscha/o'zbekcha nom) birga yuboriladi. Xom Kirill
  // harflarini to'g'ridan-to'g'ri header'ga qo'yib bo'lmaydi — Node buni xato
  // deb rad etadi (HTTP header faqat ASCII/Latin-1 bo'lishi shart).
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${asciiFallbackName}.pdf"; filename*=UTF-8''${encodeURIComponent(unicodeFileName)}.pdf`
  );
  doc.pipe(res);

  doc.font("bold").fontSize(10).fillColor("#7a8a6f").text("KAMYOB TABIAT", { align: "left" });
  doc.moveDown(0.3);
  doc.font("bold").fontSize(22).fillColor("#1a1f16").text(s.name);
  if (s.name_en && s.name_en !== s.name) {
    doc.font("body").fontSize(12).fillColor("#666").text(s.name_en);
  }
  doc.moveDown(1);

  const imgPath = s.image ? path.join(FRONTEND_ROOT, "img", s.image) : null;
  if (imgPath && fs.existsSync(imgPath)) {
    try {
      doc.image(imgPath, { width: 495, height: 260, fit: [495, 260], align: "center" });
      doc.moveDown(1);
    } catch { /* rasm o'qib bo'lmasa, PDF matnsiz davom etadi */ }
  }

  function field(label, value) {
    doc.font("bold").fontSize(11).fillColor("#1a1f16").text(label + ":", { continued: false });
    doc.font("body").fontSize(12).fillColor("#333").text(value || "—");
    doc.moveDown(0.8);
  }

  // Kengaytirilgan (relyatsion) ma'lumot bo'lsa — uni ham qo'shamiz; bo'sh maydonlar chiqarilmaydi
  let ext = null;
  try {
    const ds = await platform.ctx.dataset.get();
    const sp = ds.byId.get(row.id);
    if (sp) ext = require("./platform/query").fullView(sp, ds, lang);
  } catch (_) { /* eski rejim */ }

  field(labels.category, ext ? ext.category.name : categoryLabel);
  if (ext && ext.scientific_name) field(labels.sci, ext.scientific_name);
  if (ext && ext.red_book) field(labels.rb, ext.red_book.name);
  if (ext && ext.iucn) field(labels.iucn, ext.iucn.code + " — " + ext.iucn.name);
  field(labels.status, s.status);
  doc.font("bold").fontSize(11).fillColor("#1a1f16").text(labels.description + ":");
  doc.font("body").fontSize(12).fillColor("#333").text(s.description || "—", { align: "justify" });
  if (ext) {
    doc.moveDown(0.8);
    for (const [label, val] of [[labels.pop, ext.population], [labels.hab, ext.habitat], [labels.thr, ext.threats], [labels.con, ext.conservation]]) if (val) field(label, val);
    if (ext.sources.length) field(labels.srcs, ext.sources.map((x) => `${x.title}${x.organization ? " — " + x.organization : ""}${x.year ? " (" + x.year + ")" : ""}${x.url ? " " + x.url : ""}`).join("\n"));
  }

  doc.moveDown(2);
  const now = new Date();
  doc.font("body").fontSize(9).fillColor("#999")
    .text(`${labels.generated}: ${now.toLocaleDateString(lang === "uz" ? "uz-UZ" : lang)}`, { align: "left" });
  doc.font("body").fontSize(9).fillColor("#999").text(`${labels.source}: Kamyob Tabiat`, { align: "left" });

  doc.end();
}));

app.get("/api/home/animals", asyncHandler(async (req, res) => {
  const lang = getLang(req);
  const region = normalize(req.query.region) || "global";
  const all = await getSpeciesList();
  const rows = region === "uzbekistan"
    ? all.filter(isUzSpecies)
    : all.filter(s => ALLOWED_CATEGORIES.includes(s.category));
  res.json({ region, count: rows.length, results: rows.map(s => localize(s, lang)) });
}));

// ---- OpenAI'siz ishlaydigan "aqlli qidiruv" (imlo xatolari, yaqin so'zlar) ----
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[n];
}

// So'zning uzunligiga qarab necha harflik xatoga yo'l qo'yish mumkinligini
// belgilaydi: qisqa so'zlarda kamroq, uzun so'zlarda ko'proq xatoga ruxsat.
function fuzzyThreshold(len) {
  if (len <= 3) return 1;
  if (len <= 7) return 2;
  return 3;
}

function fuzzySearch(poolRows, query, limit) {
  const scored = [];
  for (const s of poolRows) {
    const candidates = [s.name.uz, s.name.ru, s.name.en, ...String(s.aliases || "").split(",")]
      .map(normalize)
      .filter(Boolean);
    let best = Infinity;
    for (const candidate of candidates) {
      // Butun nomga qarshi va nomdagi har bir so'zga qarshi alohida tekshiramiz
      // (masalan "amur yolbarsi" so'rovi "yolbars" so'ziga ham mos kelishi kerak).
      const tokens = [candidate, ...candidate.split(" ")];
      for (const t of tokens) {
        if (!t) continue;
        const dist = levenshtein(query, t);
        if (dist < best) best = dist;
      }
    }
    if (best <= fuzzyThreshold(query.length)) scored.push({ s, best });
  }
  scored.sort((a, b) => a.best - b.best);
  return scored.slice(0, limit).map(x => x.s);
}

app.get("/api/search", asyncHandler(async (req, res) => {
  const lang = getLang(req);
  const q = normalize(req.query.q);
  const region = normalize(req.query.region) || "global";
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 50);
  if (!q || q.length > 120) return res.status(400).json({ error: "Qidiruv so'zini to'g'ri kiriting." });

  let poolRows = await getSpeciesList();
  if (region === "uzbekistan") poolRows = poolRows.filter(isUzSpecies);

  let rows = (q === "all" || q === "*")
    ? poolRows
    : poolRows.filter(s =>
        normalize(s.name.uz).includes(q) ||
        normalize(s.name.ru).includes(q) ||
        normalize(s.name.en).includes(q) ||
        normalize(s.aliases).includes(q)
      );

  rows = rows.slice(0, limit);
  if (rows.length) return res.json({ source: "database", count: rows.length, results: rows.map(s => localize(s, lang)) });

  // Aniq mos kelmadi — imlo xatosi yoki yaqin so'z bo'lishi mumkin, mahalliy
  // "aqlli qidiruv" bilan sinab ko'ramiz (hech qanday tashqi xizmat kerak emas).
  if (q !== "all" && q !== "*") {
    const fuzzyRows = fuzzySearch(poolRows, q, limit);
    if (fuzzyRows.length) {
      return res.json({ source: "fuzzy", count: fuzzyRows.length, results: fuzzyRows.map(s => localize(s, lang)) });
    }
  }

  // checkOnly=1: frontend avval shu bilan bazada/fuzzy'da bor-yo'qligini tekshiradi,
  // hech narsa topilmasa "AI orqali qidirilmoqda..." xabarini ko'rsatib, keyin
  // AI'li to'liq so'rovni (checkOnly'siz) yuboradi.
  if (normalize(req.query.checkOnly) === "1") {
    return res.status(404).json({ source: "none", error: "Bazada topilmadi." });
  }

  if (AI_PROVIDER !== "ollama" && !OPENAI_API_KEY && !GEMINI_API_KEY) {
    return res.status(404).json({
      source: "none",
      error: region === "uzbekistan"
        ? "O'zbekiston rejimida bu tur bazadan topilmadi."
        : "Hech narsa topilmadi."
    });
  }

  try {
    const aiResult = await askAI(req.query.q, lang);
    if (!ALLOWED_CATEGORIES.includes(aiResult.category)) {
      return res.status(404).json({ source: "ai-rejected", error: "Bu sayt faqat noyob o'simlik, hayvon, qush va suv osti turlari haqida ma'lumot beradi." });
    }
    if (!isPlausibleAIResult(aiResult)) {
      return res.status(502).json({ source: "ai-invalid", error: "AI tushunarsiz javob qaytardi. Boshqacharoq nom bilan qayta urinib ko'ring." });
    }
    const newItem = {
      id: 0, category: aiResult.category, image: "", video: "", aliases: normalize(req.query.q),
      name: { uz: aiResult.name_uz || req.query.q, ru: aiResult.name_ru || "", en: aiResult.name_en || "" },
      status: { uz: aiResult.status_uz || "", ru: aiResult.status_ru || "", en: aiResult.status_en || "" },
      description: { uz: aiResult.description_uz || "", ru: aiResult.description_ru || "", en: aiResult.description_en || "" }
    };
    // AI javobi tasdiqlanmagan ma'lumot: bazaga avtomatik yozilmaydi (admin ko'rib chiqib qo'shishi mumkin)
    res.json({ source: "ai", unverified: true, count: 1, results: [{ ...localize(newItem, lang), unverified: true }] });
  } catch (err) {
    console.error("AI qidiruv xatosi:", err.message);
    res.status(502).json({ error: "AI xizmatidan javob olishda xatolik yuz berdi." });
  }
}));

function validateSpeciesInput(body) {
  const errors = [];
  if (!ALLOWED_CATEGORIES.includes(body.category)) errors.push("Turkum noto'g'ri tanlangan.");
  if (!body.name_uz || !String(body.name_uz).trim()) errors.push("O'zbekcha nomi kiritilishi shart.");
  if (!body.status_uz || !String(body.status_uz).trim()) errors.push("O'zbekcha holati kiritilishi shart.");
  if (!body.description_uz || !String(body.description_uz).trim()) errors.push("O'zbekcha tavsifi kiritilishi shart.");
  return errors;
}

function buildSpeciesObject(id, body) {
  const t = v => String(v || "").trim();
  const lat = Number(body.lat), lng = Number(body.lng);
  const hasLocation = body.lat !== undefined && body.lat !== "" && body.lng !== undefined && body.lng !== "" &&
    !Number.isNaN(lat) && !Number.isNaN(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
  return {
    id,
    category: body.category,
    image: t(body.image),
    video: t(body.video),
    aliases: t(body.aliases),
    location: hasLocation ? { lat, lng } : null,
    name: { uz: t(body.name_uz), ru: t(body.name_ru), en: t(body.name_en) },
    status: { uz: t(body.status_uz), ru: t(body.status_ru), en: t(body.status_en) },
    description: { uz: t(body.description_uz), ru: t(body.description_ru), en: t(body.description_en) }
  };
}

// ---- Admin panel API (faqat ADMIN_EMAIL bilan kirgan foydalanuvchi) ----

// Rasm yuklash: admin kompyuteridan to'g'ridan-to'g'ri img/ papkasiga yuklaydi.
// Xavfsizlik: faqat rasm turlari, hajmi cheklangan, fayl nomi ataylab
// tasodifiy generatsiya qilinadi (path traversal yoki mavjud faylni
// tasodifan ustidan yozib yuborishning oldini olishning).
const ALLOWED_IMAGE_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif" };
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_IMAGE_TYPES[file.mimetype]) return cb(new Error("Faqat JPG, PNG, WEBP yoki GIF rasm qabul qilinadi."));
    cb(null, true);
  }
});

app.post("/api/admin/upload-image", requireAdmin, (req, res) => {
  upload.single("image")(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || "Rasm yuklashda xatolik." });
    if (!req.file) return res.status(400).json({ error: "Rasm tanlanmadi." });
    // Fayl nomi/MIME aldashi mumkin — haqiqiy baytlar (magic bytes) bo'yicha tekshiramiz
    const sniffed = require("./platform/security").sniffImage(req.file.buffer);
    if (!sniffed || sniffed !== req.file.mimetype) return res.status(400).json({ error: "Fayl haqiqiy rasm emas yoki turi mos kelmaydi.", code: "invalid_image", status: 400 });
    const ext = ALLOWED_IMAGE_TYPES[req.file.mimetype];
    const filename = `${Date.now()}-${crypto.randomBytes(4).toString("hex")}${ext}`;
    fs.writeFile(path.join(FRONTEND_ROOT, "img", filename), req.file.buffer, (writeErr) => {
      if (writeErr) return res.status(500).json({ error: "Faylni saqlashda xatolik yuz berdi." });
      res.json({ ok: true, filename });
    });
  });
});

app.get("/api/admin/species", requireAdmin, asyncHandler(async (req, res) => {
  const all = await getSpeciesList();
  res.json({ count: all.length, results: all.sort((a, b) => a.id - b.id) });
}));

app.post("/api/admin/species", requireAdmin, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const errors = validateSpeciesInput(body);
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });
  const all = await getSpeciesList();
  const newId = all.length ? Math.max(...all.map(s => s.id)) + 1 : 1;
  const species = buildSpeciesObject(newId, body);
  await upsertSpecies(species);
  await recordAdminSpeciesActivity(req, "create", newId, null, species);
  res.json({ ok: true, id: newId });
}));

app.put("/api/admin/species/:id", requireAdmin, asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  const all = await getSpeciesList();
  const previous = all.find((s) => s.id === id);
  if (!previous) return res.status(404).json({ error: "Tur topilmadi." });
  const body = req.body || {};
  const errors = validateSpeciesInput(body);
  if (errors.length) return res.status(400).json({ error: errors.join(" ") });
  const species = buildSpeciesObject(id, body);
  await upsertSpecies(species);
  await recordAdminSpeciesActivity(req, "update", id, previous, species);
  res.json({ ok: true });
}));

app.delete("/api/admin/species/:id", requireAdmin, asyncHandler(async (req, res) => {
  const id = Number(req.params.id), previous = (await getSpeciesList()).find((species) => species.id === id);
  await deleteSpeciesById(id);
  await recordAdminSpeciesActivity(req, "delete", id, previous || null, null);
  res.json({ ok: true });
}));

// ---- Ommaviy import (CSV) ----
const CSV_COLUMNS = ["id", "category", "image", "video", "aliases", "lat", "lng", "name_uz", "name_ru", "name_en", "status_uz", "status_ru", "status_en", "description_uz", "description_ru", "description_en"];

app.get("/api/admin/import-template", requireAdmin, (req, res) => {
  const sampleRow = ["", "animals", "", "", "masalan, misol", "41.0", "69.3", "Namuna hayvon", "Пример животного", "Example animal", "Xavf ostida", "Под угрозой", "Endangered", "Bu yerga o'zbekcha tavsif yoziladi (majburiy).", "Здесь описание на русском (необязательно).", "Description in English (optional)."];
  const csv = [CSV_COLUMNS.join(","), sampleRow.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")].join("\n");
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", "attachment; filename=turlar-namuna.csv");
  res.send("\uFEFF" + csv); // BOM — Excel'da o'zbek/rus harflarini to'g'ri ko'rsatish uchun
});

const csvUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!/\.csv$/i.test(file.originalname) && file.mimetype !== "text/csv" && file.mimetype !== "application/vnd.ms-excel") {
      return cb(new Error("Faqat .csv fayl qabul qilinadi."));
    }
    cb(null, true);
  }
});

app.post("/api/admin/import-csv", requireAdmin, (req, res) => {
  csvUpload.single("file")(req, res, async (err) => {
    if (err) return res.status(400).json({ error: err.message || "Faylni o'qishda xatolik." });
    if (!req.file) return res.status(400).json({ error: "Fayl tanlanmadi." });

    let rows;
    try {
      const text = req.file.buffer.toString("utf8").replace(/^\uFEFF/, "");
      rows = parseCSV(text, { columns: true, skip_empty_lines: true, trim: true });
    } catch (parseErr) {
      return res.status(400).json({ error: "CSV faylni o'qib bo'lmadi: " + parseErr.message });
    }
    if (!rows.length) return res.status(400).json({ error: "Faylda hech qanday qator topilmadi." });
    if (rows.length > 500) return res.status(400).json({ error: "Bir martada 500 tadan ortiq qator yuklab bo'lmaydi." });

    const all = await getSpeciesList();
    let nextAutoId = all.length ? Math.max(...all.map(s => s.id)) + 1 : 1;
    const results = { created: 0, updated: 0, failed: [] };

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const rowNum = i + 2; // 1-qator sarlavha, ma'lumot 2-qatordan boshlanadi
      const errors = validateSpeciesInput(row);
      if (errors.length) {
        results.failed.push({ row: rowNum, error: errors.join(" ") });
        continue;
      }
      let id = Number(row.id);
      const isUpdate = Number.isInteger(id) && id > 0 && all.some(s => s.id === id);
      if (!isUpdate) id = nextAutoId++;
      try {
        await upsertSpecies(buildSpeciesObject(id, row));
        if (isUpdate) results.updated++; else results.created++;
      } catch (e) {
        results.failed.push({ row: rowNum, error: "Saqlashda xatolik: " + e.message });
      }
    }

    res.json({ ok: true, ...results });
  });
});

app.get("/api/admin/whoami", (req, res) => {
  res.json({ isAdmin: isAdmin(req), email: currentEmail(req) });
});

// Frontend uchun ochiq sozlamalar (maxfiy kalitlar emas — faqat GA/Metrica
// hisob raqamlari va to'lov tugmasi yoqilgan-yoqilmaganligi).
app.get("/api/config/public", (req, res) => {
  res.json({
    gaId: process.env.GA_MEASUREMENT_ID || "",
    yandexId: process.env.YANDEX_METRICA_ID || "",
    donationEnabled: !!(process.env.CLICK_MERCHANT_ID && process.env.CLICK_SERVICE_ID && process.env.CLICK_SECRET_KEY)
  });
});

// ---- Click.uz to'lov integratsiyasi (Shop API: Prepare + Complete) ----
// Rasmiy hujjat: https://docs.click.uz/en/click-api-request/
const CLICK_MERCHANT_ID = process.env.CLICK_MERCHANT_ID || "";
const CLICK_SERVICE_ID = process.env.CLICK_SERVICE_ID || "";
const CLICK_SECRET_KEY = process.env.CLICK_SECRET_KEY || "";
const clickConfigured = !!(CLICK_MERCHANT_ID && CLICK_SERVICE_ID && CLICK_SECRET_KEY);

// Click javob kodlari (rasmiy jadval)
const CLICK_OK = 0;
const CLICK_ERR_SIGN = -1;
const CLICK_ERR_AMOUNT = -2;
const CLICK_ERR_ACTION = -3;
const CLICK_ERR_ALREADY_PAID = -4;
const CLICK_ERR_NOT_FOUND = -5;
const CLICK_ERR_TRANSACTION_NOT_FOUND = -6;
const CLICK_ERR_CANCELLED = -9;

function clickSignPrepare(p) {
  return crypto.createHash("md5")
    .update(`${p.click_trans_id}${p.service_id}${CLICK_SECRET_KEY}${p.merchant_trans_id}${p.amount}${p.action}${p.sign_time}`)
    .digest("hex");
}

function clickSignComplete(p) {
  return crypto.createHash("md5")
    .update(`${p.click_trans_id}${p.service_id}${CLICK_SECRET_KEY}${p.merchant_trans_id}${p.merchant_prepare_id}${p.amount}${p.action}${p.sign_time}`)
    .digest("hex");
}

// Imzolarni vaqt hujumiga chidamli taqqoslash
function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// Foydalanuvchini Click to'lov sahifasiga yo'naltiradi
app.get("/api/donate/click", asyncHandler(async (req, res) => {
  const amount = Math.max(1000, Math.min(Number(req.query.amount) || 10000, 10_000_000));
  if (!clickConfigured) {
    return res.status(503).json({ error: "To'lov tizimi hali sozlanmagan. Iltimos, keyinroq urinib ko'ring." });
  }

  // Har bir urinish uchun alohida buyurtma yaratamiz va uni "kutilmoqda"
  // holatida saqlaymiz — Prepare so'rovi aynan shu yozuvni tekshiradi.
  const orderId = `donate-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  await accounts.putDonation(orderId, {
    amount,
    status: "pending",
    created: new Date().toISOString(),
    click_trans_id: null,
    prepare_id: null,
    paid_at: null
  });

  const returnUrl = `${req.protocol}://${req.get("host")}/contact.html`;
  const payUrl = `https://my.click.uz/services/pay?service_id=${encodeURIComponent(CLICK_SERVICE_ID)}` +
    `&merchant_id=${encodeURIComponent(CLICK_MERCHANT_ID)}` +
    `&amount=${amount}` +
    `&transaction_param=${encodeURIComponent(orderId)}` +
    `&return_url=${encodeURIComponent(returnUrl)}`;
  res.redirect(payUrl);
}));

// 1-bosqich: Click to'lovni tekshiradi (action = 0)
app.post("/api/click/prepare", asyncHandler(async (req, res) => {
  if (!clickConfigured) return res.json({ error: CLICK_ERR_ACTION, error_note: "Service is not configured" });

  const p = req.body || {};
  const clickTransId = p.click_trans_id;
  const merchantTransId = String(p.merchant_trans_id || "");

  if (!safeEqual(clickSignPrepare(p), p.sign_string)) {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_SIGN, error_note: "SIGN CHECK FAILED!" });
  }
  if (String(p.action) !== "0") {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_ACTION, error_note: "Action not found" });
  }

  const order = await accounts.getDonation(merchantTransId);
  if (!order) {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_NOT_FOUND, error_note: "Order does not exist" });
  }
  if (order.status === "paid") {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_ALREADY_PAID, error_note: "Already paid" });
  }
  // Summani solishtiramiz — kimdir summani o'zgartirib yubormaganiga ishonch hosil qilamiz
  if (Math.abs(Number(p.amount) - Number(order.amount)) > 0.01) {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_AMOUNT, error_note: "Incorrect parameter amount" });
  }

  const prepareId = Date.now();
  order.status = "prepared";
  order.click_trans_id = clickTransId;
  order.prepare_id = prepareId;
  await accounts.putDonation(merchantTransId, order);

  res.json({
    click_trans_id: clickTransId,
    merchant_trans_id: merchantTransId,
    merchant_prepare_id: prepareId,
    error: CLICK_OK,
    error_note: "Success"
  });
}));

// 2-bosqich: pul yechilgach Click tasdiqlaydi (action = 1)
app.post("/api/click/complete", asyncHandler(async (req, res) => {
  if (!clickConfigured) return res.json({ error: CLICK_ERR_ACTION, error_note: "Service is not configured" });

  const p = req.body || {};
  const clickTransId = p.click_trans_id;
  const merchantTransId = String(p.merchant_trans_id || "");

  if (!safeEqual(clickSignComplete(p), p.sign_string)) {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_SIGN, error_note: "SIGN CHECK FAILED!" });
  }
  if (String(p.action) !== "1") {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_ACTION, error_note: "Action not found" });
  }

  const order = await accounts.getDonation(merchantTransId);
  if (!order) {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_NOT_FOUND, error_note: "Order does not exist" });
  }
  if (String(order.prepare_id) !== String(p.merchant_prepare_id)) {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_TRANSACTION_NOT_FOUND, error_note: "Transaction does not exist" });
  }
  if (order.status === "paid") {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_ALREADY_PAID, error_note: "Already paid" });
  }
  if (order.status === "cancelled") {
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_CANCELLED, error_note: "Transaction cancelled" });
  }

  // error < 0 bo'lsa Click to'lovni bekor qilgan (karta xatosi va h.k.)
  if (Number(p.error) < 0) {
    order.status = "cancelled";
    await accounts.putDonation(merchantTransId, order);
    return res.json({ click_trans_id: clickTransId, merchant_trans_id: merchantTransId, error: CLICK_ERR_CANCELLED, error_note: "Transaction cancelled" });
  }

  order.status = "paid";
  order.paid_at = new Date().toISOString();
  await accounts.putDonation(merchantTransId, order);

  res.json({
    click_trans_id: clickTransId,
    merchant_trans_id: merchantTransId,
    merchant_confirm_id: order.prepare_id,
    error: CLICK_OK,
    error_note: "Success"
  });
}));

// Admin uchun: kelib tushgan xayriyalar ro'yxati
app.get("/api/admin/donations", requireAdmin, asyncHandler(async (req, res) => {
  const rows = await accounts.listDonations();
  const paid = rows.filter(r => r.status === "paid");
  res.json({
    count: rows.length,
    paidCount: paid.length,
    totalPaid: paid.reduce((sum, r) => sum + Number(r.amount || 0), 0),
    results: rows.sort((a, b) => String(b.created).localeCompare(String(a.created)))
  });
}));

app.get("/api/health", async (req, res) => {
  let database = "disabled";
  if (pool) {
    try { await pool.query("SELECT 1"); database = "connected"; }
    catch (_) { database = "error"; }
  }
  let ai = "not-configured";
  if (AI_PROVIDER === "gemini") ai = GEMINI_API_KEY ? "gemini-configured" : "gemini-not-configured";
  else if (AI_PROVIDER === "openai") ai = OPENAI_API_KEY ? "openai-configured" : "openai-not-configured";
  else {
    try {
      const r = await fetch(`${OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(2000) });
      ai = r.ok ? `ollama-running (${OLLAMA_MODEL})` : "ollama-not-responding";
    } catch (_) { ai = "ollama-not-running"; }
  }
 




  const ready = NODE_ENV !== "production" || database === "connected";
  res.status(ready ? 200 : 503).json({ ok: ready, ready, database, ai, environment: NODE_ENV });
});

function issueSessionCookie(res, email, clearOAuthCookie = false) {
  const token = crypto.randomBytes(24).toString("hex");
  const rec = { email, created: Date.now() };
  sessions.set(accounts.sha(token), rec);
  accounts.saveSession(accounts.sha(token), rec, SESSION_TTL_MS).catch((e) => console.error("Sessiyani saqlashda xato:", e.message));
  accounts.persistSessions(sessions, SESSION_TTL_MS);
  const secureFlag = NODE_ENV === "production" ? "; Secure" : "";
  const cookies = [`kt_google_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secureFlag}`];
  if (clearOAuthCookie) cookies.push(`kt_oauth_state=; Path=/auth/google/callback; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`);
  res.setHeader("Set-Cookie", cookies.length === 1 ? cookies[0] : cookies);
}

function grantSession(res, email) {
  issueSessionCookie(res, email);
  res.json({ ok: true });
}

app.get("/api/auth/config", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ googleEnabled: googleOAuthEnabled() });
});

app.get("/auth/google", authLimiter, (req, res) => {
  if (!googleOAuthEnabled()) return res.redirect("/index.html?auth=unavailable");

  const now = Date.now();
  for (const [state, record] of googleOAuthStates) if (now - record.created > 10 * 60_000) googleOAuthStates.delete(state);
  if (googleOAuthStates.size >= 500) return res.status(503).send("Kirish xizmati vaqtincha band. Keyinroq qayta urinib ko'ring.");

  const state = crypto.randomBytes(32).toString("base64url");
  const nonce = crypto.randomBytes(32).toString("base64url");
  const verifier = crypto.randomBytes(32).toString("base64url");
  const codeChallenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  googleOAuthStates.set(state, { nonce, verifier, created: now });

  const cookieSecure = NODE_ENV === "production" ? "; Secure" : "";
  const callbackPath = new URL(GOOGLE_REDIRECT_URI).pathname;
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Set-Cookie", `kt_oauth_state=${state}; Path=${callbackPath}; HttpOnly; SameSite=Lax; Max-Age=600${cookieSecure}`);
  res.redirect(createAuthorizationUrl({
    clientId: GOOGLE_CLIENT_ID,
    redirectUri: GOOGLE_REDIRECT_URI,
    state,
    nonce,
    codeChallenge
  }));
});

app.get("/auth/google/callback", authLimiter, asyncHandler(async (req, res) => {
  const stateCookie = parseCookies(req).kt_oauth_state || "";
  const stateQuery = typeof req.query.state === "string" ? req.query.state : "";
  const pending = googleOAuthStates.get(stateCookie);
  if (stateCookie) googleOAuthStates.delete(stateCookie);

  const cookieBytes = Buffer.from(stateCookie);
  const queryBytes = Buffer.from(stateQuery);
  if (!pending || Date.now() - pending.created > 10 * 60_000 || !stateQuery || cookieBytes.length !== queryBytes.length || !crypto.timingSafeEqual(cookieBytes, queryBytes)) {
    res.setHeader("Set-Cookie", `kt_oauth_state=; Path=/auth/google/callback; HttpOnly; SameSite=Lax; Max-Age=0${NODE_ENV === "production" ? "; Secure" : ""}`);
    return res.redirect("/index.html?auth=failed");
  }
  if (req.query.error) {
    res.setHeader("Set-Cookie", `kt_oauth_state=; Path=/auth/google/callback; HttpOnly; SameSite=Lax; Max-Age=0${NODE_ENV === "production" ? "; Secure" : ""}`);
    return res.redirect("/index.html?auth=cancelled");
  }

  const code = typeof req.query.code === "string" ? req.query.code : "";
  if (!code) {
    res.setHeader("Set-Cookie", `kt_oauth_state=; Path=/auth/google/callback; HttpOnly; SameSite=Lax; Max-Age=0${NODE_ENV === "production" ? "; Secure" : ""}`);
    return res.redirect("/index.html?auth=failed");
  }

  try {
    const tokenEndpoint = NODE_ENV === "test" ? process.env.GOOGLE_TEST_TOKEN_URL || "https://oauth2.googleapis.com/token" : "https://oauth2.googleapis.com/token";
    const tokenResponse = await fetch(tokenEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: GOOGLE_REDIRECT_URI,
        grant_type: "authorization_code",
        code_verifier: pending.verifier
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!tokenResponse.ok) throw new Error(`Google token exchange failed (${tokenResponse.status})`);
    const tokens = await tokenResponse.json();
    const identity = await verifyGoogleIdToken(tokens.id_token, { clientId: GOOGLE_CLIENT_ID, nonce: pending.nonce });

    await accounts.createUser(identity.email, "external");
    await accounts.touchLogin(identity.email);
    issueSessionCookie(res, identity.email, true);
    return res.redirect("/home.html");
  } catch (error) {
    console.error("Google OAuth callback failed:", error.message);
    res.setHeader("Set-Cookie", `kt_oauth_state=; Path=/auth/google/callback; HttpOnly; SameSite=Lax; Max-Age=0${NODE_ENV === "production" ? "; Secure" : ""}`);
    return res.redirect("/index.html?auth=failed");
  }
}));

app.post("/api/auth/login", authLimiter, asyncHandler(async (req, res) => {
  const { email, password } = req.body || {};
  const validEmail = typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  if (!validEmail || !password) {
    return res.status(401).json({ ok: false, message: "Email yoki parol noto'g'ri." });
  }
  const normalizedEmail = email.trim().toLowerCase();

  // Faqat admin uchun eski zaxira kirishi; oddiy foydalanuvchilar Google orqali tasdiqlanadi.
  const fixedAccounts = getAdminAccounts().filter((account) => account.email && account.password);
  const fixedMatch = fixedAccounts.find(a => a.email === normalizedEmail);
  if (!fixedMatch || fixedMatch.password !== password) {
    return res.status(401).json({ ok: false, message: "Email yoki parol noto'g'ri." });
  }
  return grantSession(res, normalizedEmail);
}));

app.post("/api/auth/logout", (req, res) => {
  const token = parseCookies(req).kt_google_session;
  if (token) { const key = accounts.sha(token); sessions.delete(key); accounts.deleteSession(key).catch(() => {}); accounts.persistSessions(sessions, SESSION_TTL_MS); }
  res.setHeader("Set-Cookie", "kt_google_session=; Path=/; HttpOnly; Max-Age=0");
  res.json({ ok: true });
});

app.post("/api/auth/check-password", (req, res) => {
  const { password } = req.body || {};
  if (!SITE_PASSWORD) return res.status(503).json({ ok: false, message: "Sayt paroli sozlanmagan." });
  res.json({ ok: password === SITE_PASSWORD, message: password === SITE_PASSWORD ? "OK" : "Parol noto'g'ri" });
});

app.get("/api/contact", (req, res) => {
  res.json({
    phone: "+998 93-234-23-73",
    address: "Toshkent shahar / Tashkent",
    email: "info@kamyobtabiat.uz"
  });
});

async function askOpenAI(query, lang) {
  const systemPrompt = `You are the AI assistant for Kamyob Tabiat. Answer ONLY about endangered, threatened, rare, or disappearing plants, animals, birds, and fish/underwater animals. Reject unrelated topics. Return valid JSON only with keys: category, name_uz, name_ru, name_en, status_uz, status_ru, status_en, description_uz, description_ru, description_en. category must be plants, animals, underwater, birds, or off_topic. Keep descriptions factual and concise.`;
  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/json", "Authorization": `Bearer ${OPENAI_API_KEY}` },
    body: JSON.stringify({ model: OPENAI_MODEL, input: [{ role: "system", content: systemPrompt }, { role: "user", content: query }] })
  });
  if (!response.ok) throw new Error(`OpenAI API ${response.status}`);
  const data = await response.json();
  const text = data.output_text || (data.output || []).flatMap(x => x.content || []).map(x => x.text || "").join("");
  return JSON.parse(String(text).replace(/```json|```/g, "").trim());
}

// Bepul muqobil: Google Gemini (google.dev'da kredit karta talab qilinmaydigan
// bepul kalit olish mumkin). OPENAI_API_KEY sozlanmagan bo'lsa shu ishlatiladi.
async function askGemini(query, lang) {
  const systemPrompt = `You are the AI assistant for Kamyob Tabiat, a website about endangered species. Answer ONLY about endangered, threatened, rare, or disappearing plants, animals, birds, and fish/underwater animals. If the query is about anything else, set category to "off_topic". Respond with ONLY valid JSON (no markdown, no code fences) with exactly these keys: category, name_uz, name_ru, name_en, status_uz, status_ru, status_en, description_uz, description_ru, description_en. category must be one of: plants, animals, underwater, birds, off_topic. Keep descriptions factual and concise (2-3 sentences).`;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;
  const response = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(20_000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${systemPrompt}\n\nSavol/so'rov: ${query}` }] }],
      generationConfig: { responseMimeType: "application/json" }
    })
  });
  if (!response.ok) {
    let detail = "";
    try { detail = JSON.stringify((await response.json()).error || {}); } catch { /* javob JSON emas */ }
    throw new Error(`Gemini API ${response.status} ${detail}`);
  }
  const data = await response.json();
  const text = (data.candidates || [])
    .flatMap(c => (c.content && c.content.parts) || [])
    .map(p => p.text || "")
    .join("");
  if (!text) throw new Error("Gemini bo'sh javob qaytardi");
  return JSON.parse(String(text).replace(/```json|```/g, "").trim());
}

// Bepul mahalliy AI: Ollama orqali kompyuterda ishlaydi, hech qanday
// API kalit yoki internet to'lovi kerak emas. AI_PROVIDER=ollama qilinsa
// shu ishlatiladi (real hostingda ishlashi uchun Ollama o'sha serverda
// alohida o'rnatilgan va doim ishlab turgan bo'lishi kerak).
async function askLocalAI(query, lang) {
  const systemPrompt = `You are the AI assistant for Kamyob Tabiat, a website about endangered species. Answer ONLY about endangered, threatened, rare, or disappearing plants, animals, birds, and fish/underwater animals. If the query is about anything else, set category to "off_topic". You MUST fill every field with real, specific, factual content about the actual species named in the query — never write generic placeholder text such as "tur nomi", "name", or repeat the same word many times. If you are not fully confident, still give your best factual answer rather than a placeholder. Respond with ONLY valid JSON (no markdown, no code fences) with exactly these keys: category, name_uz, name_ru, name_en, status_uz, status_ru, status_en, description_uz, description_ru, description_en. category must be one of: plants, animals, underwater, birds, off_topic. Each description must be a real, natural, non-repetitive sentence (2-3 sentences) in the correct language.`;
  const response = await fetch(`${OLLAMA_URL}/api/generate`, {
    method: "POST",
    signal: AbortSignal.timeout(90_000), // mahalliy modellar sekinroq ishlaydi
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: OLLAMA_MODEL,
      system: systemPrompt,
      prompt: `Tur nomi yoki so'rov: ${query}`,
      stream: false,
      format: "json"
    })
  });
  if (!response.ok) {
    if (response.status === 404) throw new Error(`Model "${OLLAMA_MODEL}" topilmagan. Terminalda: ollama pull ${OLLAMA_MODEL}`);
    throw new Error(`Ollama xatosi: ${response.status}`);
  }
  const data = await response.json();
  if (!data.response) throw new Error("Ollama bo'sh javob qaytardi");
  return JSON.parse(String(data.response).replace(/```json|```/g, "").trim());
}

// Qaysi provayder ishlatilishi AI_PROVIDER o'zgaruvchisi bilan boshqariladi.
// Standart: "gemini" (bepul, internet orqali — real hostingda ishlaydi).
// Kerak bo'lsa .env'da AI_PROVIDER=ollama (o'zingizning kompyuteringizda
// ishlaydigan bepul lokal AI) yoki AI_PROVIDER=openai (pullik) qilish mumkin.
async function askAI(query, lang) {
  if (AI_PROVIDER === "gemini") {
    if (!GEMINI_API_KEY) throw new Error("GEMINI_API_KEY sozlanmagan");
    return askGemini(query, lang);
  }
  if (AI_PROVIDER === "openai") {
    if (!OPENAI_API_KEY) throw new Error("OPENAI_API_KEY sozlanmagan");
    return askOpenAI(query, lang);
  }
  return askLocalAI(query, lang);
}

platform.fallbacks();

// To'xtatilganda (SIGTERM/SIGINT) kutilayotgan yozuvlarni (sessiyalar, lokal kontent) diskka yozib chiqamiz
let activeServer = null;
let shutdownStarted = false;
async function gracefulShutdown(signal) {
  if (shutdownStarted) return;
  shutdownStarted = true;
  try { accounts.flushSessions(sessions, SESSION_TTL_MS); platform && platform.ctx && platform.ctx.dataset.flushNow(); } catch (_) {}
  if (activeServer) {
    await new Promise((resolve) => activeServer.close(() => resolve()));
  }
  await closeDatabasePool();
  console.log(`Server ${signal} signali bilan xavfsiz to'xtatildi.`);
}
for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => { gracefulShutdown(sig).finally(() => process.exit(0)); });
}

async function start() {
  if (NODE_ENV === "production") {
    const errors = productionConfigurationErrors();
    if (errors.length) {
      console.error("Production configuration is incomplete:\n- " + errors.join("\n- "));
      closeDatabasePool();
      process.exitCode = 1;
      return;
    }
  }
  if (pool) {
    const startupTimeoutMs = Math.max(1000, Math.min(Number(process.env.DATABASE_STARTUP_TIMEOUT_MS) || 120000, 120000));
    const retryAttempts = Math.max(1, Math.min(Number(process.env.DATABASE_CONNECT_RETRIES) || 3, 10));
    const retryDelayMs = Math.max(250, Math.min(Number(process.env.DATABASE_RETRY_DELAY_MS) || 1500, 30000));
    const deadline = Date.now() + startupTimeoutMs;
    let lastError = null;
    console.log(`PostgreSQL va migratsiyalar tayyorlanmoqda (limit ${startupTimeoutMs} ms, ${retryAttempts} urinish)...`);

    for (let attempt = 1; attempt <= retryAttempts; attempt++) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;
      let probeTimer;
      try {
        await Promise.race([
          pool.query("SELECT 1"),
          new Promise((_, reject) => {
            probeTimer = setTimeout(() => reject(new Error(`PostgreSQL connection check exceeded ${startupTimeoutMs}ms`)), remainingMs);
          })
        ]);
        lastError = null;
        break;
      } catch (err) {
        lastError = err;
        console.error(`PostgreSQL ulanishi ${attempt}/${retryAttempts} urinishda xato: ${err.message}`);
        if (attempt < retryAttempts && Date.now() + retryDelayMs < deadline) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
        }
      } finally {
        clearTimeout(probeTimer);
      }
    }

    if (!lastError) {
      for (let attempt = 1; attempt <= retryAttempts; attempt++) {
        try {
          await initDatabase();
          lastError = null;
          break;
        } catch (err) {
          lastError = err;
          console.error(`PostgreSQL migratsiyasi ${attempt}/${retryAttempts} urinishda xato: ${err.message}`);
          if (attempt < retryAttempts && Date.now() + retryDelayMs < deadline) {
            await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
          }
        }
      }
    }

    if (lastError || !dbReady) {
      if (NODE_ENV === "production") {
        console.error("Production database initialization failed:", (lastError && lastError.message) || "PostgreSQL tayyor emas.");
        await closeDatabasePool();
        process.exitCode = 1;
        return;
      }
      console.error("PostgreSQL tayyor bo'lmadi, lokal xotira rejimida davom etilmoqda:", (lastError && lastError.message) || "PostgreSQL tayyor emas.");
      await closeDatabasePool();
      dbReady = false;
    }
  }
  try {
    await accounts.migrateFiles();
    (await accounts.loadSessions(SESSION_TTL_MS)).forEach((v, k) => sessions.set(k, v));
  } catch (err) {
    console.error("Sessiyalar/akkauntlar yuklanmadi:", err.message);
    if (NODE_ENV === "production") {
      closeDatabasePool();
      process.exitCode = 1;
      return;
    }
  }
  let serverPort = PORT;
  let server = null;
  const listen = () => {
    server = app.listen(serverPort, () => {
      activeServer = server;
      console.log(`\n🌿 KAMYOB TABIAT ishga tushdi: http://localhost:${serverPort}`);
      console.log(`Database: ${pool ? (dbReady ? "connected" : "error") : "disabled"}`);
      console.log(`Google OAuth: ${googleOAuthEnabled() ? `configured (${GOOGLE_REDIRECT_URI})` : "NOT configured - .env ga GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET va GOOGLE_REDIRECT_URI kiriting"}`);
      if (AI_PROVIDER === "gemini") console.log(`AI: Gemini (${GEMINI_API_KEY ? "configured" : "NOT configured - .env ga GEMINI_API_KEY qo'ying"})\n`);
      else if (AI_PROVIDER === "openai") console.log(`AI: OpenAI (${OPENAI_API_KEY ? "configured" : "NOT configured - .env ga OPENAI_API_KEY qo'ying"})\n`);
      else console.log(`AI: Ollama - mahalliy, bepul. Model: ${OLLAMA_MODEL} (${OLLAMA_URL})\n   Ishlamasa: "ollama serve" va "ollama pull ${OLLAMA_MODEL}" ni tekshiring.\n`);
    });

    server.on("error", (err) => {
      console.error(`Server ${serverPort}-portni ocholmadi:`, err.message);
      if (err.code === "EADDRINUSE" && NODE_ENV !== "production" && serverPort < PORT + 10) {
        serverPort += 1;
        console.error(`Development rejimi: ${serverPort}-portni sinayman. Eski jarayon o'chirilmaydi.`);
        setImmediate(listen);
        return;
      }

      if (err.code === "EADDRINUSE" && process.platform === "win32") {
        execFile("netstat", ["-ano", "-p", "tcp"], (netErr, stdout) => {
          if (netErr) return;
          const pidSet = new Set();
          for (const line of stdout.split(/\r?\n/)) {
            if (!line.includes(`:${serverPort}`)) continue;
            const parts = line.trim().split(/\s+/);
            const pid = Number(parts.at(-1));
            if (Number.isSafeInteger(pid) && pid > 0) pidSet.add(pid);
          }
          if (!pidSet.size) {
            console.error(`Port ${serverPort} egasi aniqlanmadi; PowerShellda 'Get-NetTCPConnection -LocalPort ${serverPort}' buyrug'ini ishga tushiring.`);
            return;
          }
          for (const pid of pidSet) {
            execFile("tasklist", ["/FI", `PID eq ${pid}`, "/FO", "CSV", "/NH"], (taskErr, taskOut) => {
              if (!taskErr) console.error(`Port ${serverPort} band: PID ${pid} — ${taskOut.trim() || "jarayon topildi"}`);
            });
          }
        });
      }
      closeDatabasePool();
      process.exitCode = 1;
    });
  };
  listen();
}
start().catch(async (err) => {
  console.error("Server startup failed:", err.message);
  await closeDatabasePool();
  process.exitCode = 1;
});