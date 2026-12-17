// Kamyob Tabiat — umumiy yordamchi funksiyalar (qidiruv normalizatsiyasi, slug, sahifalash, xatolar).
const LANGS = ["uz", "ru", "en"];

function normalize(str) {
  return String(str == null ? "" : str).toLowerCase().replace(/['`ʻʼ‘’´]/g, "'").replace(/\s+/g, " ").trim();
}

// "qor qoplon", "qor-qoplon", "qorqoplon", "Qor Qoplon" -> "qorqoplon"
function squash(str) {
  return normalize(str).replace(/['\s\-_.,;:()\/\\]+/g, "");
}

// o'/g' va oddiy o/g, kirill-lotin yaqin harflar — typo bardoshliligini oshiradi
function fold(str) {
  return squash(str)
    .replace(/ё/g, "е").replace(/й/g, "и")
    .replace(/x/g, "h").replace(/q/g, "k")
    .replace(/ph/g, "f").replace(/(.)\1+/g, "$1");
}

function slugify(str) {
  return normalize(str).replace(/'/g, "").replace(/[^a-z0-9\u0400-\u04ff]+/g, "-").replace(/^-+|-+$/g, "");
}

function levenshtein(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

function pickLang(v) { return LANGS.includes(v) ? v : "uz"; }
function tr(obj, lang) { return (obj && (obj[lang] || obj.uz || obj.en || obj.ru)) || ""; }

function paginate(rows, query, { defLimit = 20, maxLimit = 100 } = {}) {
  const limit = Math.min(Math.max(parseInt(query.limit, 10) || defLimit, 1), maxLimit);
  const total = rows.length;
  const pages = Math.max(Math.ceil(total / limit), 1);
  const page = Math.min(Math.max(parseInt(query.page, 10) || 1, 1), pages);
  return { items: rows.slice((page - 1) * limit, page * limit), meta: { page, limit, total, pages, hasNext: page < pages, hasPrev: page > 1 } };
}

class ApiError extends Error {
  constructor(status, message, code, details) { super(message); this.status = status; this.code = code || "error"; this.details = details; }
}

// Yagona xato formati: { error: "...", code: "...", status: 400, details? }
function sendError(res, status, message, code, details) {
  if (res.headersSent) return;
  const body = { error: message, code: code || "error", status };
  if (details) body.details = details;
  res.status(status).json(body);
}

function wrap(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch((err) => {
    if (err instanceof ApiError) return sendError(res, err.status, err.message, err.code, err.details);
    console.error(`${req.method} ${req.path} xatosi:`, err.message);
    sendError(res, 500, "Serverda vaqtinchalik xatolik yuz berdi.", "server_error");
  });
}

function escapeHtml(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function clampStr(v, max) { return String(v == null ? "" : v).slice(0, max); }

module.exports = { LANGS, normalize, squash, fold, slugify, levenshtein, pickLang, tr, paginate, ApiError, sendError, wrap, escapeHtml, clampStr };
