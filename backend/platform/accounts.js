// Kamyob Tabiat — foydalanuvchilar, xayriyalar va sessiyalar saqlash qatlami.
// PostgreSQL ulangan bo'lsa: users / donations / sessions jadvallari. Aks holda: data/*.json fayllari.
// Sessiya tokenlari bazada/faylda faqat SHA-256 xesh ko'rinishida saqlanadi.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const sha = (t) => crypto.createHash("sha256").update(String(t)).digest("hex");

function createAccounts({ pool, dbReady, dataDir }) {
  const pg = () => (pool() && dbReady() ? pool() : null);
  const file = (n) => path.join(dataDir, n);
  const readJson = (n, def) => { try { return fs.existsSync(file(n)) ? JSON.parse(fs.readFileSync(file(n), "utf8")) : def; } catch { return def; } };
  const writeJson = (n, v) => { try { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(file(n), JSON.stringify(v, null, 2), { mode: 0o600 }); } catch (e) { console.error(n + " saqlanmadi:", e.message); } };

  /* ---------- foydalanuvchilar ---------- */
  async function getUserHash(email) {
    if (pg()) { const r = await pg().query(`SELECT password_hash FROM users WHERE email=$1`, [email]); return r.rows[0] ? r.rows[0].password_hash : null; }
    return readJson("users.json", {})[email] || null;
  }
  async function createUser(email, hash) {
    if (pg()) { await pg().query(`INSERT INTO users(email,password_hash,role,last_login_at) VALUES($1,$2,'user',now()) ON CONFLICT (email) DO UPDATE SET password_hash=CASE WHEN users.password_hash='external' THEN EXCLUDED.password_hash ELSE users.password_hash END`, [email, hash]); return; }
    const u = readJson("users.json", {}); u[email] = hash; writeJson("users.json", u);
  }
  async function touchLogin(email) { if (pg()) await pg().query(`UPDATE users SET last_login_at=now() WHERE email=$1`, [email]).catch(() => {}); }

  /* ---------- xayriyalar (order id = merchant_trans_id) ---------- */
  const rowToDon = (r) => ({ id: r.merchant_trans_id, amount: Number(r.amount), status: r.status, created: new Date(r.created_at).toISOString(), click_trans_id: r.click_trans_id, prepare_id: r.payload && r.payload.prepare_id || null, paid_at: r.completed_at ? new Date(r.completed_at).toISOString() : null });
  async function getDonation(id) {
    if (pg()) { const r = await pg().query(`SELECT * FROM donations WHERE merchant_trans_id=$1`, [id]); return r.rows[0] ? rowToDon(r.rows[0]) : null; }
    return readJson("donations.json", {})[id] || null;
  }
  async function putDonation(id, d) {
    if (pg()) {
      await pg().query(`INSERT INTO donations(merchant_trans_id,amount,status,click_trans_id,payload,created_at,completed_at) VALUES($1,$2,$3,$4,$5::jsonb,COALESCE($6::timestamptz,now()),$7)
        ON CONFLICT (merchant_trans_id) DO UPDATE SET status=EXCLUDED.status, click_trans_id=EXCLUDED.click_trans_id, payload=EXCLUDED.payload, completed_at=EXCLUDED.completed_at`,
        [id, d.amount, d.status, d.click_trans_id ? String(d.click_trans_id) : null, JSON.stringify({ prepare_id: d.prepare_id || null }), d.created || null, d.paid_at || null]);
      return;
    }
    const all = readJson("donations.json", {}); all[id] = d; writeJson("donations.json", all);
  }
  async function listDonations() {
    if (pg()) return (await pg().query(`SELECT * FROM donations ORDER BY created_at DESC`)).rows.map(rowToDon);
    return Object.entries(readJson("donations.json", {})).map(([id, d]) => ({ id, ...d }));
  }

  /* ---------- sessiyalar: xotira keshi + doimiy saqlash (server qayta ishga tushsa ham chiqib ketmaydi) ---------- */
  async function loadSessions(ttlMs) {
    const out = new Map(), now = Date.now();
    if (pg()) {
      await pg().query(`DELETE FROM sessions WHERE expires_at < now()`).catch(() => {});
      (await pg().query(`SELECT token_hash,email,created_at FROM sessions`)).rows.forEach((r) => out.set(r.token_hash, { email: r.email, created: new Date(r.created_at).getTime() }));
    } else {
      const all = readJson("sessions.json", {});
      for (const [h, s] of Object.entries(all)) if (now - s.created < ttlMs) out.set(h, s);
    }
    return out;
  }
  const sessQueue = { pending: null };
  function persistSessions(map, ttlMs) {
    if (pg()) return; // PG rejimida har bir amal alohida yoziladi (saveSession/deleteSession)
    clearTimeout(sessQueue.pending);
    sessQueue.pending = setTimeout(() => { const now = Date.now(), o = {}; for (const [h, s] of map) if (now - s.created < ttlMs) o[h] = s; writeJson("sessions.json", o); }, 200);
  }
  function flushSessions(map, ttlMs) { clearTimeout(sessQueue.pending); if (pg()) return; const now = Date.now(), o = {}; for (const [h, s] of map) if (now - s.created < ttlMs) o[h] = s; writeJson("sessions.json", o); }
  async function saveSession(hash, s, ttlMs) { if (pg()) await pg().query(`INSERT INTO sessions(token_hash,email,created_at,expires_at) VALUES($1,$2,to_timestamp($3/1000.0),to_timestamp($4/1000.0)) ON CONFLICT (token_hash) DO NOTHING`, [hash, s.email, s.created, s.created + ttlMs]); }
  // Boshqa server nusxasi yaratgan/o'chirgan sessiyani ko'rish: kesh bo'sh yoki 60 soniyadan eski bo'lsa bazadan tekshiriladi
  async function lookupSession(hash) {
    if (!pg()) return undefined;
    const r = await pg().query(`SELECT email, created_at FROM sessions WHERE token_hash=$1 AND expires_at > now()`, [hash]);
    return r.rows[0] ? { email: r.rows[0].email, created: new Date(r.rows[0].created_at).getTime() } : null;
  }
  async function deleteSession(hash) { if (pg()) await pg().query(`DELETE FROM sessions WHERE token_hash=$1`, [hash]); }

  /* ---------- eski JSON fayllarni PostgreSQL'ga bir martalik ko'chirish ---------- */
  async function migrateFiles() {
    if (!pg()) return;
    const users = readJson("users.json", {});
    for (const [email, hash] of Object.entries(users)) await pg().query(`INSERT INTO users(email,password_hash,role) VALUES($1,$2,'user') ON CONFLICT (email) DO UPDATE SET password_hash=CASE WHEN users.password_hash='external' THEN EXCLUDED.password_hash ELSE users.password_hash END`, [email, hash]);
    const dons = readJson("donations.json", {});
    for (const [id, d] of Object.entries(dons)) await putDonation(id, d);
    if (Object.keys(users).length || Object.keys(dons).length) console.log(`JSON → PostgreSQL ko'chirildi: ${Object.keys(users).length} foydalanuvchi, ${Object.keys(dons).length} xayriya.`);
  }

  return { sha, getUserHash, createUser, touchLogin, getDonation, putDonation, listDonations, loadSessions, persistSessions, flushSessions, lookupSession, saveSession, deleteSession, migrateFiles };
}

module.exports = { createAccounts, sha };
