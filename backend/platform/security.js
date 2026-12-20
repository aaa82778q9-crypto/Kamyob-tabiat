// Kamyob Tabiat — xavfsizlik: sarlavhalar (CSP), CSRF, rasm turini tekshirish, kirish tekshiruvlari.
const crypto = require("crypto");

const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");

// Har bir so'rov uchun yangi nonce: faqat server shu nonce'ni <script> teglariga qo'yadi, shuning uchun
// script-src'da 'unsafe-inline' YO'Q — begona (injeksiya qilingan) inline skriptlar bajarilmaydi.
function securityHeaders(req, res, next) {
  const nonce = crypto.randomBytes(16).toString("base64");
  req.cspNonce = nonce;
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("X-Frame-Options", "SAMEORIGIN");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
  if (process.env.NODE_ENV === "production") res.setHeader("Strict-Transport-Security", "max-age=15552000; includeSubDomains");
  res.setHeader("Content-Security-Policy", [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' https://unpkg.com https://www.googletagmanager.com https://mc.yandex.ru`,
    "script-src-attr 'none'",
    "style-src 'self' https://unpkg.com https://fonts.googleapis.com",
    "style-src-attr 'unsafe-inline'",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: https:",
    "connect-src 'self' https://unpkg.com https://www.google-analytics.com https://mc.yandex.ru",
    "frame-src 'self' https://www.youtube.com https://player.vimeo.com",
    "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'self'"
  ].join("; "));
  next();
}

// HTML faylni o'qib, inline <script> teglariga nonce qo'yib yuboradi
const htmlCache = new Map();
function sendHtml(req, res, file) {
  const fs = require("fs");
  let html = process.env.NODE_ENV === "production" && htmlCache.has(file) ? htmlCache.get(file) : fs.readFileSync(file, "utf8");
  if (process.env.NODE_ENV === "production") htmlCache.set(file, html);
  html = html.replace(/<script(?![^>]*\bsrc=)(?![^>]*type="application\/ld\+json")([^>]*)>/g, (m, a) => `<script nonce="${req.cspNonce}"${a}>`);
  res.status(200).setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache");
  res.send(html);
}

// CSRF: sessiya tokeniga HMAC bilan bog'langan token. Frontend uni GET /api/csrf orqali oladi va X-CSRF-Token sarlavhasida yuboradi.
function csrfToken(sessionToken) { return crypto.createHmac("sha256", SECRET).update(String(sessionToken)).digest("hex"); }

function csrfProtection(parseCookies, exempt = []) {
  return (req, res, next) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
    if (exempt.some((p) => req.path === p || req.path.startsWith(p))) return next();
    const sess = parseCookies(req).kt_google_session;
    if (!sess) return next(); // sessiyasiz so'rovlar admin/foydalanuvchi amallariga yetmaydi (requireAdmin/requireUser rad etadi)
    const given = String(req.headers["x-csrf-token"] || "");
    const expected = csrfToken(sess);
    const a = Buffer.from(given), b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(403).json({ error: "CSRF tokeni noto'g'ri yoki yo'q. Sahifani yangilang.", code: "csrf", status: 403 });
    }
    next();
  };
}

// Fayl nomiga emas, haqiqiy baytlarga qarab rasm turini aniqlaydi
function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.slice(0, 4).toString("ascii") === "GIF8") return "image/gif";
  if (buf.slice(0, 4).toString("ascii") === "RIFF" && buf.slice(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

function simpleRateLimit(windowMs, max, message) {
  const buckets = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of buckets) if (now - v.start > windowMs) buckets.delete(k); }, windowMs).unref();
  return (req, res, next) => {
    const key = req.ip || "unknown", now = Date.now();
    const b = buckets.get(key) || { start: now, count: 0 };
    if (now - b.start > windowMs) { b.start = now; b.count = 0; }
    b.count++; buckets.set(key, b);
    if (b.count > max) return res.status(429).json({ error: message || "Juda ko'p so'rov.", code: "rate_limited", status: 429 });
    next();
  };
}

module.exports = { sendHtml, securityHeaders, csrfToken, csrfProtection, sniffImage, simpleRateLimit };
