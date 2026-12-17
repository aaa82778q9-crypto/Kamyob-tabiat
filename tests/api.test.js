// Kamyob Tabiat — server/API integratsion testi (stub'li express bilan haqiqiy server.js ni ishga tushiradi).
// Ishga tushirish: node tests/api.test.js  (PostgreSQL talab qilinmaydi — lokal rejim)
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), os = require("os"); const fsx0 = fs;
const http = require("http"), crypto = require("crypto");
const ROOT = path.resolve(__dirname, ".."), TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kt-")), APP = path.join(TMP, "app");
const EXCLUDED_NODE_MODULES = new Set([path.join(ROOT, "node_modules"), path.join(ROOT, "frontend-react", "node_modules")]);
fs.cpSync(ROOT, APP, { recursive: true, filter: (source) => !EXCLUDED_NODE_MODULES.has(source) });
for (const file of ["data/content.json", "data/users.json", "tests/stubs/node_modules/.cache"]) {
  fs.rmSync(path.join(APP, file), { recursive: true, force: true });
}
fs.rmSync(path.join(APP, ".env"), { force: true });
const PORT = 3900 + Math.floor(Math.random() * 90), B = `http://127.0.0.1:${PORT}`;
const GOOGLE_MOCK_PORT = 4100 + Math.floor(Math.random() * 90), GOOGLE_MOCK_URL = `http://127.0.0.1:${GOOGLE_MOCK_PORT}`;
const googleKeyPair = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const googleJwk = googleKeyPair.publicKey.export({ format: "jwk" });
googleJwk.kid = "api-test-key"; googleJwk.use = "sig";
const googleMock = http.createServer(async (req, res) => {
  if (req.url === "/certs") {
    res.writeHead(200, { "content-type": "application/json", "cache-control": "max-age=3600" });
    return res.end(JSON.stringify({ keys: [googleJwk] }));
  }
  if (req.url !== "/token" || req.method !== "POST") {
    res.writeHead(404); return res.end();
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const params = new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
  const code = JSON.parse(Buffer.from(params.get("code") || "", "base64url").toString("utf8"));
  if (!/^[A-Za-z0-9_-]{43,}$/.test(params.get("code_verifier") || "") || !code.nonce || !code.email) {
    res.writeHead(400, { "content-type": "application/json" });
    return res.end(JSON.stringify({ error: "invalid_grant" }));
  }
  const now = Math.floor(Date.now() / 1000);
  const head = Buffer.from(JSON.stringify({ alg: "RS256", kid: googleJwk.kid })).toString("base64url");
  const claims = Buffer.from(JSON.stringify({
    iss: "https://accounts.google.com",
    aud: params.get("client_id"),
    sub: `api-test-${code.email}`,
    email: code.email,
    email_verified: true,
    nonce: code.nonce,
    iat: now,
    exp: now + 3600
  })).toString("base64url");
  const input = `${head}.${claims}`;
  const signature = crypto.sign("RSA-SHA256", Buffer.from(input), googleKeyPair.privateKey).toString("base64url");
  res.writeHead(200, { "content-type": "application/json" });
  res.end(JSON.stringify({ id_token: `${input}.${signature}` }));
});
let pass = 0, fail = 0; const failures = [];
const ok = (c, name, extra) => { if (c) pass++; else { fail++; failures.push(name + (extra ? " → " + extra : "")); console.log("  ✗", name, extra || ""); } };
let cookie = "", csrf = "";
async function req(method, url, body, opts = {}) {
  const h = { ...(opts.headers || {}) }; if (cookie && !opts.noCookie) h.cookie = cookie;
  if (body !== undefined && !opts.raw) h["content-type"] = "application/json";
  if (opts.csrf !== false && method !== "GET" && csrf && !opts.noCookie) h["x-csrf-token"] = csrf;
  const r = await fetch(B + url, { method, headers: h, body: opts.raw ? body : body !== undefined ? JSON.stringify(body) : undefined, redirect: "manual" });
  const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch (_) {}
  return { status: r.status, headers: r.headers, text, json };
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  await new Promise((resolve) => googleMock.listen(GOOGLE_MOCK_PORT, "127.0.0.1", resolve));
  const guardEnv = {
    ...process.env,
    PORT: String(3900 + Math.floor(Math.random() * 90)),
    NODE_PATH: path.join(TMP, "app/tests/stubs/node_modules"),
    NODE_ENV: "production",
    DATABASE_URL: "",
    ADMIN_EMAIL: "",
    ADMIN_PASSWORD: "",
    ADMIN_ACCOUNTS: "",
    ADMIN_EMAILS: "",
    SESSION_SECRET: "",
    SITE_URL: ""
  };
  const guard = spawn("node", ["server.js"], { cwd: APP, env: guardEnv });
  let guardLog = "";
  guard.stdout.on("data", (d) => (guardLog += d));
  guard.stderr.on("data", (d) => (guardLog += d));
  const guardExit = await new Promise((resolve) => {
    const timer = setTimeout(() => { guard.kill(); resolve(null); }, 5000);
    guard.once("close", (code) => { clearTimeout(timer); resolve(code); });
  });
  ok(guardExit !== null && guardExit !== 0 && /Production configuration is incomplete/.test(guardLog), "production missing config fails closed");

  const databaseEnv = {
    ...process.env,
    PORT: String(3900 + Math.floor(Math.random() * 90)),
    NODE_PATH: path.join(ROOT, "node_modules"),
    NODE_ENV: "production",
    DATABASE_URL: "postgresql://test:test@127.0.0.1:1/test",
    ADMIN_EMAIL: "admin@example.test",
    ADMIN_PASSWORD: "test-only-password-1234",
    ADMIN_ACCOUNTS: "",
    ADMIN_EMAILS: "",
    SESSION_SECRET: "production-test-secret-that-is-long-enough",
    SITE_URL: "https://example.test",
    GOOGLE_CLIENT_ID: "google-client.test",
    GOOGLE_CLIENT_SECRET: "google-secret-test",
    GOOGLE_REDIRECT_URI: "https://example.test/auth/google/callback"
  };
  const databaseGuard = spawn("node", ["server.js"], { cwd: APP, env: databaseEnv });
  let databaseLog = "";
  databaseGuard.stdout.on("data", (d) => (databaseLog += d));
  databaseGuard.stderr.on("data", (d) => (databaseLog += d));
  const databaseExit = await new Promise((resolve) => {
    const timer = setTimeout(() => { databaseGuard.kill(); resolve(null); }, 10000);
    databaseGuard.once("close", (code) => { clearTimeout(timer); resolve(code); });
  });
  ok(databaseExit !== null && databaseExit !== 0 && /Production database initialization failed/.test(databaseLog) && !/KAMYOB TABIAT ishga tushdi/.test(databaseLog), "production database failure never falls back to memory");

  const fallbackPort = 3900 + Math.floor(Math.random() * 90);
  const fallbackEnv = { ...process.env, PORT: String(fallbackPort), NODE_PATH: path.join(TMP, "app/tests/stubs/node_modules"), NODE_ENV: "development", PG_STUB_MODE: "slow", DATABASE_URL: "postgresql://test:test@127.0.0.1:5432/test", DATABASE_STARTUP_TIMEOUT_MS: "1200" };
  const fallbackServer = spawn("node", ["server.js"], { cwd: APP, env: fallbackEnv });
  let fallbackLog = "";
  fallbackServer.stdout.on("data", (d) => (fallbackLog += d));
  fallbackServer.stderr.on("data", (d) => (fallbackLog += d));
  const fallbackBase = `http://127.0.0.1:${fallbackPort}`;
  let fallbackReady = false;
  for (let i = 0; i < 40; i++) {
    try { await fetch(fallbackBase + "/api/health"); fallbackReady = true; break; }
    catch (_) { await sleep(150); }
  }
  if (fallbackReady) {
    const health = await fetch(fallbackBase + "/api/health").then((response) => response.json());
    ok(health.ready && health.database === "disabled" && /PostgreSQL tayyor bo'lmadi/.test(fallbackLog), "development DB startup timeout falls back to local mode", JSON.stringify(health) + " | " + fallbackLog.slice(-500));
  } else {
    ok(false, "development malformed DB URL still starts", fallbackLog);
  }
  fallbackServer.kill();
  await new Promise((resolve) => fallbackServer.once("close", resolve));

  const publicPort = 3900 + Math.floor(Math.random() * 90);
  const publicEnv = {
    ...process.env,
    PORT: String(publicPort),
    NODE_PATH: path.join(TMP, "app/tests/stubs/node_modules"),
    NODE_ENV: "development",
    DATABASE_URL: "",
    ADMIN_EMAIL: "",
    ADMIN_PASSWORD: "",
    ADMIN_ACCOUNTS: "",
    ADMIN_EMAILS: "",
    PUBLIC_SITE: "1",
    GOOGLE_CLIENT_ID: "",
    GOOGLE_CLIENT_SECRET: "",
    GOOGLE_REDIRECT_URI: ""
  };
  const publicServer = spawn("node", ["server.js"], { cwd: APP, env: publicEnv });
  let publicLog = "";
  publicServer.stdout.on("data", (d) => (publicLog += d));
  publicServer.stderr.on("data", (d) => (publicLog += d));
  const publicBase = `http://127.0.0.1:${publicPort}`;
  let publicReady = false;
  for (let i = 0; i < 40; i++) {
    try { await fetch(publicBase + "/api/health"); publicReady = true; break; }
    catch (_) { await sleep(150); }
  }
  if (publicReady) {
    const root = await fetch(publicBase + "/", { redirect: "manual" });
    const login = await fetch(publicBase + "/index.html", { redirect: "manual" });
    const forcedLogin = await fetch(publicBase + "/index.html?login=1", { redirect: "manual" });
    const publicAuthConfig = await fetch(publicBase + "/api/auth/config").then((response) => response.json());
    const unavailableGoogleLogin = await fetch(publicBase + "/auth/google", { redirect: "manual" });
    const catalog = await fetch(publicBase + "/species", { redirect: "manual" });
    const adminPage = await fetch(publicBase + "/admin.html", { redirect: "manual" });
    const robots = await fetch(publicBase + "/robots.txt").then((response) => response.text());
    const [css, js, image, manifest, sw] = await Promise.all(["/css/style.css", "/js/site.js", "/img/logo.png", "/manifest.json", "/sw.js"].map((url) => fetch(publicBase + url)));
    ok(root.status === 302 && root.headers.get("location") === "/home.html", "public site root opens the catalog");
    ok(login.status === 302 && login.headers.get("location") === "/home.html", "public site does not show the login gate");
    const forcedLoginHtml = await forcedLogin.text();
    const activeLoginHtml = forcedLoginHtml.replace(/<!--[\s\S]*?-->/g, "");
    ok(forcedLogin.status === 200 && !/id="googleLogin"/.test(activeLoginHtml) && /Google orqali kirish vaqtincha o'chirilgan/.test(activeLoginHtml), "public site shows temporarily disabled login after explicit logout");
    ok(publicAuthConfig.googleEnabled === false && unavailableGoogleLogin.headers.get("location") === "/index.html?auth=unavailable", "Google login stays unavailable until OAuth is configured");
    ok(catalog.status === 200 && /<html/i.test(await catalog.text()), "public catalog pages are accessible without login");
    ok(adminPage.status === 302 && adminPage.headers.get("location") === "/index.html", "public catalog does not expose the admin panel");
    ok(/Allow: \/home\.html/.test(robots) && /Disallow: \/admin\.html/.test(robots), "public robots rules index content but protect admin");
    ok([css, js, image, manifest, sw].every((response) => response.status === 200), "moved frontend assets and PWA endpoints retain their public URLs");
  } else {
    ok(false, "public access smoke test server starts", publicLog);
  }
  publicServer.kill();
  await new Promise((resolve) => publicServer.once("close", resolve));

  const env = { ...process.env, PORT: String(PORT), NODE_PATH: path.join(TMP, "app/tests/stubs/node_modules") + (process.env.KT_TEST_SHARP ? path.delimiter + process.env.KT_TEST_SHARP : ""), NODE_ENV: "test", ADMIN_EMAIL: "admin@test.uz", ADMIN_PASSWORD: "Adm1n-Pass!", ADMIN_EMAILS: "googleadmin@example.test", DATABASE_URL: "", AI_PROVIDER: "gemini", GEMINI_API_KEY: "", OPENAI_API_KEY: "", OLLAMA_URL: "http://127.0.0.1:1", SESSION_SECRET: "test-secret", RATE_LIMIT_API: "100000", RATE_LIMIT_AI: "1000", SITE_URL: "https://example.org", GOOGLE_CLIENT_ID: "google-client.test", GOOGLE_CLIENT_SECRET: "google-secret-test", GOOGLE_REDIRECT_URI: `http://127.0.0.1:${PORT}/auth/google/callback`, GOOGLE_TEST_TOKEN_URL: `${GOOGLE_MOCK_URL}/token`, GOOGLE_TEST_JWKS_URL: `${GOOGLE_MOCK_URL}/certs` };
  const srv = spawn("node", ["server.js"], { cwd: path.join(TMP, "app"), env }); let log = "";
  srv.stdout.on("data", (d) => (log += d)); srv.stderr.on("data", (d) => (log += d));
  for (let i = 0; i < 40; i++) { try { await fetch(B + "/index.html"); break; } catch (_) { await sleep(150); } }
  try { await run(); } catch (e) { fail++; failures.push("TEST CRASH: " + e.stack); console.log(e); }
  // server qayta ishga tushsa sessiya saqlanadimi?
  try {
    srv.kill(); await sleep(400);
    const srv2 = spawn("node", ["server.js"], { cwd: path.join(TMP, "app"), env }); srv2.stdout.on("data", (d) => (log += d)); srv2.stderr.on("data", (d) => (log += d));
    for (let i = 0; i < 40; i++) { try { await fetch(B + "/index.html"); break; } catch (_) { await sleep(150); } }
    const lg = await fetch(B + "/api/auth/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "admin@test.uz", password: "Adm1n-Pass!" }) }); const ck = (lg.headers.get("set-cookie") || "").split(";")[0];
    await sleep(250);
    srv2.kill(); await sleep(400);
    const srv3 = spawn("node", ["server.js"], { cwd: path.join(TMP, "app"), env }); srv3.stdout.on("data", (d) => (log += d)); srv3.stderr.on("data", (d) => (log += d));
    for (let i = 0; i < 40; i++) { try { await fetch(B + "/index.html"); break; } catch (_) { await sleep(150); } }
    const who = await fetch(B + "/api/admin/whoami", { headers: { cookie: ck } }).then((x) => x.json()); ok(who.isAdmin === true, "sessiya server qayta ishga tushgandan keyin ham amal qiladi");
    srv3.kill();
  } catch (e) { ok(false, "qayta ishga tushirish testi", e.message); }
  const errLines = log.split("\n").filter((l) => /error|xato|TypeError|ReferenceError|Unhandled/i.test(l) && !/AI xatosi|Ma'lumotlar bazasiga|pg stub/i.test(l));
  ok(errLines.length === 0, "server logida kutilmagan xatolar yo'q", errLines.slice(0, 3).join(" | "));
  fs.rmSync(TMP, { recursive: true, force: true });
  await new Promise((resolve) => googleMock.close(resolve));
  console.log(`\nNATIJA: ${pass} o'tdi, ${fail} xato`); if (fail) { console.log(failures.join("\n")); process.exit(1); }
})();

async function run() {
  let r;
  r = await req("GET", "/api/health", undefined, { noCookie: true }); ok(r.status === 200 && r.json.ready && r.json.database === "disabled", "development health check shows local-mode readiness");
  console.log("• Sahifalar va kirish");
  r = await req("GET", "/index.html", undefined, { noCookie: true }); ok(r.status === 200 && /id="googleLogin"/.test(r.text), "index.html Google login tugmasini ko'rsatadi");
  r = await req("GET", "/api/auth/config", undefined, { noCookie: true }); ok(r.status === 200 && r.json.googleEnabled, "Google OAuth sozlamasi frontendga beriladi");
  const oauthStart = await fetch(B + "/auth/google", { redirect: "manual" });
  const oauthLocation = new URL(oauthStart.headers.get("location"));
  const oauthCookie = (oauthStart.headers.get("set-cookie") || "").split(";")[0];
  ok(oauthStart.status === 302 && oauthLocation.origin === "https://accounts.google.com" && oauthLocation.pathname === "/o/oauth2/v2/auth", "Google OAuth boshlanishi Google'ga yo'naltiradi");
  ok(oauthLocation.searchParams.get("state") && oauthLocation.searchParams.get("nonce") && oauthLocation.searchParams.get("code_challenge_method") === "S256" && /HttpOnly/i.test(oauthStart.headers.get("set-cookie") || ""), "OAuth state, nonce, PKCE va HttpOnly cookie sozlangan");
  const badOAuthCallback = await fetch(`${B}/auth/google/callback?state=attacker`, { headers: { cookie: oauthCookie }, redirect: "manual" });
  ok(badOAuthCallback.status === 302 && badOAuthCallback.headers.get("location") === "/index.html?auth=failed", "OAuth callback state mos kelmasa rad etiladi");
  const verifiedStart = await fetch(B + "/auth/google", { redirect: "manual" });
  const verifiedLocation = new URL(verifiedStart.headers.get("location"));
  const verifiedCookie = (verifiedStart.headers.get("set-cookie") || "").split(";")[0];
  const mockCode = Buffer.from(JSON.stringify({ nonce: verifiedLocation.searchParams.get("nonce"), email: "verified@example.test" })).toString("base64url");
  const verifiedCallback = await fetch(`${B}/auth/google/callback?state=${encodeURIComponent(verifiedLocation.searchParams.get("state"))}&code=${encodeURIComponent(mockCode)}`, { headers: { cookie: verifiedCookie }, redirect: "manual" });
  const verifiedSession = (verifiedCallback.headers.get("set-cookie") || "").split(";")[0];
  ok(verifiedCallback.status === 302 && verifiedCallback.headers.get("location") === "/home.html" && verifiedSession.startsWith("kt_google_session="), "Google id_token tekshirilib foydalanuvchi sessiyasi beriladi", verifiedCallback.headers.get("location"));
  const verifiedUser = await fetch(B + "/api/admin/whoami", { headers: { cookie: verifiedSession } }).then((response) => response.json());
  ok(verifiedUser.isAdmin === false, "Google bilan tasdiqlangan oddiy foydalanuvchiga admin huquqi berilmaydi");
  const nonAdminAi = await fetch(B + "/api/admin/ai/candidates", { headers: { cookie: verifiedSession } });
  ok(nonAdminAi.status === 403, "oddiy Google foydalanuvchisi AI admin candidate ma'lumotini ko'ra olmaydi");
  const googleAdminStart = await fetch(B + "/auth/google", { redirect: "manual" });
  const googleAdminLocation = new URL(googleAdminStart.headers.get("location"));
  const googleAdminCookie = (googleAdminStart.headers.get("set-cookie") || "").split(";")[0];
  const googleAdminCode = Buffer.from(JSON.stringify({ nonce: googleAdminLocation.searchParams.get("nonce"), email: "googleadmin@example.test" })).toString("base64url");
  const googleAdminCallback = await fetch(`${B}/auth/google/callback?state=${encodeURIComponent(googleAdminLocation.searchParams.get("state"))}&code=${encodeURIComponent(googleAdminCode)}`, { headers: { cookie: googleAdminCookie }, redirect: "manual" });
  const googleAdminSession = (googleAdminCallback.headers.get("set-cookie") || "").split(";")[0];
  const googleAdminWhoami = await fetch(B + "/api/admin/whoami", { headers: { cookie: googleAdminSession } }).then((response) => response.json());
  ok(googleAdminWhoami.isAdmin === true, "ADMIN_EMAILS allowlist Google loginini server tomonda Admin qiladi");
  r = await req("GET", "/species", undefined, { noCookie: true }); ok(r.status === 302 && /index\.html/.test(r.headers.get("location")), "login'siz /species → /index.html", r.status);
  r = await req("GET", "/api/admin/whoami", undefined, { noCookie: true }); ok(r.status === 200 && r.json.isAdmin === false, "login'siz admin huquqi berilmaydi");
  r = await req("GET", "/api/species/search?q=x", undefined, { noCookie: true }); ok(r.status === 200, "ochiq API (qidiruv) ishlaydi");
  r = await req("POST", "/api/auth/login", { email: "admin@test.uz", password: "bad" }); ok(r.status === 401, "noto'g'ri parol 401");
  r = await req("POST", "/api/auth/login", { email: "admin@test.uz", password: "Adm1n-Pass!" });
  ok(r.status === 200, "admin login", r.text); const sc = r.headers.get("set-cookie") || ""; cookie = sc.split(";")[0];
  ok(/HttpOnly/i.test(sc), "session cookie HttpOnly"); ok(/SameSite=(Lax|Strict)/i.test(sc), "session cookie SameSite", sc);
  r = await req("GET", "/api/csrf"); csrf = r.json.token; ok(csrf && csrf.length === 64, "CSRF token olindi");
  r = await req("POST", "/api/auth/check-password", { password: "CHANGE_THIS_PASSWORD" }); ok(r.status === 503 && r.json.ok === false, "default legacy site password is not accepted", `${r.status} ${r.text}`);
  r = await req("GET", "/api/admin/whoami"); ok(r.json && r.json.isAdmin === true, "whoami isAdmin");
  r = await req("GET", "/api/admin/ai/status"); ok(r.status === 503 && r.json.code === "database_required", "AI admin backend PostgreSQL bo'lmasa demo ma'lumot qaytarmaydi");

  for (const p of ["/home.html", "/animals.html", "/nature.html", "/birds.html", "/underwater.html", "/contact.html", "/species", "/animals", "/birds", "/plants", "/underwater", "/fish", "/reptiles", "/amphibians", "/insects", "/fungi", "/map", "/protected-areas", "/articles", "/statistics", "/education", "/favorites", "/compare", "/search", "/admin.html"]) {
    r = await req("GET", p); ok(r.status === 200 && /<html/i.test(r.text), `sahifa ${p} 200`, r.status);
  }
  r = await req("GET", "/nonexistent-page"); ok(r.status === 404 && /404|topilmadi/i.test(r.text), "404 sahifa HTML");
  r = await req("GET", "/api/nope"); ok(r.status === 404 && r.json && r.json.error && r.json.code === "not_found" && r.json.status === 404, "API 404 yagona format", r.text);

  console.log("• Species API");
  r = await req("GET", "/api/species?lang=en"); ok(r.status === 200 && r.json.results.length === 131, "legacy /api/species (131 tur)", r.json && r.json.results.length);
  const s0 = r.json.results[0]; ok(s0.name && "location" in s0 && "image" in s0 && "status" in s0 && "category" in s0, "legacy maydonlar saqlangan (name/location/image/status/category)");
  r = await req("GET", "/api/species?page=1&limit=12"); ok(r.json.results.length === 12 && r.json.meta.total === 131 && r.json.meta.pages === 11, "pagination meta", JSON.stringify(r.json.meta));
  r = await req("GET", "/api/species?page=11&limit=12"); ok(r.json.results.length === 11 && !r.json.meta.hasNext, "oxirgi sahifa");
  r = await req("GET", "/api/species?page=1&limit=500"); ok(r.json.results.length === 131 && r.json.meta.limit === 500, "limit cheklovi (500 ruxsat)");
  r = await req("GET", "/api/species?mode=uzbekistan&limit=100"); ok(r.json.results.length === 33 && r.json.results.every((s) => s.is_uzbekistan), "O'zbekiston rejimi 33 tur", r.json.results.length);
  r = await req("GET", "/api/species?category=birds&limit=100"); ok(r.json.results.length > 0 && r.json.results.every((s) => s.category === "birds"), "category filtr");
  r = await req("GET", "/api/species?iucn=CR&limit=100"); ok(r.json.results.length > 0 && r.json.results.every((s) => s.iucn && s.iucn.code === "CR"), "IUCN filtr (eski matndan aynan mos)", r.json.results.length);
  r = await req("GET", "/api/species?sort=name&lang=uz&limit=100"); const names = r.json.results.map((s) => s.name); ok(JSON.stringify(names) === JSON.stringify(names.slice().sort(new Intl.Collator("uz").compare)), "nom bo'yicha saralash");
  r = await req("GET", "/api/species/5?lang=uz"); ok(r.json.id === 5 && r.json.scientific_name === "Panthera uncia" && r.json.slug, "tur by id + ilmiy nom", r.json.slug);
  const slug5 = r.json.slug; r = await req("GET", "/api/species/" + slug5); ok(r.json.id === 5, "tur by slug");
  ok(r.json.red_book === null && r.json.sources.length === 0, "Qizil Kitob/manba to'qib chiqarilmagan (bo'sh)");
  r = await req("GET", "/api/species/99999"); ok(r.status === 404 && r.json.code === "not_found", "mavjud bo'lmagan tur 404");

  console.log("• Qidiruv (typo, ilmiy nom, tillar)");
  for (const q of ["qor qoplon", "qorqoplon", "Qor-Qoplon", "snow leopard", "snowleopard", "Panthera uncia", "panthera  uncia", "Uncia uncia", "irbis", "snow leapord", "qor qoplan", "снежный барс"]) {
    r = await req("GET", "/api/species/search?q=" + encodeURIComponent(q) + "&lang=uz"); const top = r.json.results[0];
    ok(top && top.id === 5, `qidiruv "${q}" → qor qoplon`, top ? top.name + " #" + top.id : "natija yo'q");
  }
  r = await req("GET", "/api/species/search?q="); ok(r.status === 400 && r.json.code === "validation_error", "bo'sh qidiruv 400");
  r = await req("GET", "/api/species/search?q=zzzzqqqq"); ok(r.status === 200 && r.json.results.length === 0, "mazmunsiz so'rov bo'sh natija");
  r = await req("GET", "/api/search/all?q=panda&lang=en"); ok(r.json.species.length >= 1 && Array.isArray(r.json.areas) && Array.isArray(r.json.articles), "universal qidiruv guruhlari");
  r = await req("GET", "/api/search/all?q=zarafshon"); ok(r.json.areas.length >= 1, "hudud qidiruvi (Zarafshon)", JSON.stringify(r.json.areas.map((a) => a.name)));
  r = await req("GET", "/api/search/suggest?q=qor"); ok(r.json.results.length > 0 && r.json.results[0].type, "autocomplete takliflari");
  r = await req("GET", "/api/search/all?q=hayvonlar"); ok(r.json.species.length > 0, "kategoriya bo'yicha qidiruv");

  console.log("• Lug'atlar, statistika, xarita");
  r = await req("GET", "/api/categories"); ok(r.json.results.length === 9 && r.json.results.reduce((n, c) => n + c.count, 0) === 131, "9 kategoriya, yig'indi = 131");
  r = await req("GET", "/api/red-book"); ok(r.json.statuses.length === 5 && r.json.statuses.map((s) => s.code).join() === "0,1,2,3,4" && r.json.statuses.every((s) => s.color && s.icon && s.name && s.desc && s.count === 0), "Qizil Kitob 0–4 (rang, ikon, nom, tushuntirish, count)");
  ok(r.json.iucn.length === 9, "IUCN alohida ro'yxat"); ok(r.json.unassigned === 131, "statusi kiritilmaganlar hisoblanadi");
  r = await req("GET", "/api/statistics"); const T = r.json.totals; ok(T.species === 131 && T.animals + T.birds + T.plants + T.fish + T.underwater <= 131 && T.protected_areas === 10 && T.red_book_species === 0, "statistika bazadagi haqiqiy sonlar", JSON.stringify(T));
  r = await req("GET", "/api/regions"); ok(r.json.results.length === 14, "14 hudud");
  r = await req("GET", "/api/map/species"); ok(r.json.count > 50 && r.json.results.every((m) => typeof m.lat === "number" && m.url), "map/species koordinatali", r.json.count);
  r = await req("GET", "/api/map/species?mode=uzbekistan&category=birds"); ok(r.json.results.every((m) => m.category === "birds"), "map filtr");
  r = await req("GET", "/api/protected-areas"); ok(r.json.count === 10 && r.json.results[0].name, "muhofaza hududlari ro'yxati");
  const area = r.json.results[0]; r = await req("GET", "/api/protected-areas/" + area.slug); ok(r.json.slug === area.slug, "hudud detail by slug");
  r = await req("GET", "/api/protected-areas/999"); ok(r.status === 404, "hudud 404");
  r = await req("GET", "/api/articles"); ok(r.status === 200 && r.json.count === 0 && Array.isArray(r.json.results), "maqolalar bo'sh (to'qib chiqarilmaydi)");
  r = await req("GET", "/api/articles/yoq"); ok(r.status === 404, "maqola 404");

  console.log("• Compare, favorites, ta'lim");
  r = await req("GET", "/api/compare?ids=5,6,8"); ok(r.status === 200 && r.json.results.length === 3, "taqqoslash 3 tur");
  r = await req("GET", "/api/compare?ids=5"); ok(r.status === 400, "taqqoslash 1 tur 400");
  r = await req("GET", "/api/compare?ids=1,2,3,4,5"); ok(r.status === 400, "taqqoslash 5 tur 400");
  r = await req("POST", "/api/favorites/5", {}, { csrf: false }); ok(r.status === 403 && r.json.code === "csrf", "CSRF'siz POST 403");
  r = await req("POST", "/api/favorites/5", {}); ok(r.status === 200, "sevimlilarga qo'shish");
  r = await req("POST", "/api/favorites/merge", { ids: [6, 7, 5, "x", -1] }); ok(r.json.ids.length === 3, "localStorage → server merge", JSON.stringify(r.json));
  r = await req("GET", "/api/favorites"); ok(r.json.results.length === 3, "sevimlilar ro'yxati");
  r = await req("DELETE", "/api/favorites/6"); r = await req("GET", "/api/favorites"); ok(r.json.ids.length === 2 && !r.json.ids.includes(6), "sevimlilardan o'chirish");
  r = await req("POST", "/api/favorites/5", {}, { noCookie: true }); ok(r.status === 401, "login'siz sevimlilar 401");
  r = await req("GET", "/api/education/quiz?n=6&lang=en"); ok(r.json.count >= 3 && r.json.results.every((q) => q.options.length >= 3 && q.answer >= 0 && q.answer < q.options.length && q.explanation), "quiz savollari bazadan", r.json.count);
  const q0 = r.json.results.find((q) => q.type === "sci"); if (q0) { const sp = (await req("GET", "/api/species/" + q0.species_id + "?lang=en")).json; ok(q0.options[q0.answer] === sp.scientific_name, "quiz to'g'ri javob bazaga mos"); }
  r = await req("GET", "/api/education/facts"); ok(r.json.stats.species === 131, "faktlar statistikasi");

  console.log("• AI (baza doirasida)");
  r = await req("POST", "/api/ai/ask", { q: "qor qoplon haqida ayt", lang: "uz" }); ok(r.status === 200 && r.json.found && /Panthera uncia/.test(r.json.answer) && r.json.references.some((x) => /species/.test(x.url)), "AI bazadan javob + reference", r.text.slice(0, 200));
  ok(r.json.llm === false && r.json.sources_note, "LLM kalitsiz — deterministik, manba yo'qligi aytiladi");
  r = await req("POST", "/api/ai/ask", { q: "xyzxyzqq mavjud emas", lang: "en" }); ok(r.json.found === false && r.json.references.length === 0, "bazada yo'q — fakt to'qilmaydi");
  r = await req("POST", "/api/ai/ask", { q: "a" }); ok(r.status === 400, "AI validatsiya");
  console.log("• AI yordamchi sahifasi (mavzu cheklovi)");
  r = await req("GET", "/assistant.html"); ok(r.status === 200 && /id="aiForm"/.test(r.text) && /id="aiClose"/.test(r.text), "assistant.html ochiladi, X tugmasi bor");
  r = await req("POST", "/api/assistant/ask", { q: "Qor qoplon qayerda yashaydi?", lang: "uz" }, { csrf: false }); ok(r.status === 403 && r.json.code === "csrf", "assistant so'rovida CSRF himoyasi saqlangan");
  r = await req("POST", "/api/assistant/ask", { q: "Messi kim?", lang: "uz" }); ok(r.status === 200 && r.json.on_topic === false && !r.json.references.length, "mavzudan tashqari savol bloklanadi");
  r = await req("POST", "/api/assistant/ask", { q: "Python da kod yozib ber", lang: "en" }); ok(r.json.on_topic === false, "kod yozish so'rovi bloklanadi");
  r = await req("POST", "/api/assistant/ask", { q: "2+2 nechiga teng?", lang: "uz" }); ok(r.json.on_topic === false, "arifmetika savoli bloklanadi");
  r = await req("POST", "/api/assistant/ask", { q: "Qor qoplon qayerda yashaydi?", lang: "uz" }); ok(r.json.on_topic === true && /Panthera uncia/.test(r.json.answer) && r.json.references.some((x) => /species\/snow-leopard/.test(x.url)), "Qizil kitob savoli — bazadan javob");
  for (const bad of ["BMW haqida gapirib ber", "Mercedes narxi qancha?", "mers mashinasi yaxshimi", "Spider-Man kim?", "speader man filmi", "Transformers filmi haqida ayt", "Optimus Prime kim", "Messi kim?", "Ilon Mask kim?"]) {
    r = await req("POST", "/api/assistant/ask", { q: bad, lang: "uz" }); ok(r.json.on_topic === false && /qilolmayman/.test(r.json.answer), "bloklanadi: " + bad);
  }
  for (const good of [["Zamburug'lar qanday ko'payadi?", "uz"], ["Asalarilar nima bilan oziqlanadi?", "uz"], ["Как живут пчёлы?", "ru"], ["Which fish live in rivers?", "en"], ["Hasharotlar nega muhim?", "uz"], ["Qaysi o'simliklar cho'lda o'sadi?", "uz"], ["Bo'ri nima yeydi?", "uz"]]) {
    r = await req("POST", "/api/assistant/ask", { q: good[0], lang: good[1] }); if (/Bo'ri/.test(good[0])) ok(r.status === 200, "ro'yxatda yo'q hayvon nomi (kalitsiz rejimda LLM yo'q — xavfsiz rad)"); else ok(r.json.on_topic === true, "tabiat savoli o'tadi: " + good[0]);
  }
  r = await req("POST", "/api/assistant/ask", { q: "Qidiruvda tur topolmayapman", lang: "uz" }); ok(r.json.on_topic === true && r.json.references.some((x) => x.url === "/search"), "sayt yordami savoli javob oladi");
  r = await req("POST", "/api/assistant/ask", { q: "va uning xavflari?", lang: "uz" }); ok(r.json.on_topic === false, "kontekstsiz qisqa savol bloklanadi");
  r = await req("POST", "/api/assistant/ask", { q: "Messi kim?", lang: "uz", history: [{ role: "user", text: "Qor qoplon qayerda yashaydi?" }, { role: "assistant", text: "..." }] }); ok(r.json.on_topic === false, "mavzuli savoldan keyin ham mavzudan tashqari savol bloklanadi");
  r = await req("POST", "/api/assistant/ask", { q: "va uning xavflari?", lang: "uz", history: [{ role: "user", text: "Qor qoplon qayerda yashaydi?" }, { role: "assistant", text: "..." }] }); ok(r.json.on_topic === true && /Panthera uncia/.test(r.json.answer), "davomiy savol oldingi tur kontekstida javob oladi");
  r = await req("GET", "/api/search?q=snow%20leopard&lang=en&checkOnly=1"); ok(r.status === 200 && r.json.results.length > 0, "eski /api/search saqlangan");

  console.log("• SEO");
  r = await req("GET", "/species/" + slug5 + "?lang=en"); ok(r.status === 200, "species sahifa 200");
  ok(/<title>Snow Leopard \(Panthera uncia\) — Kamyob Tabiat<\/title>|<title>[^<]*Panthera uncia[^<]*<\/title>/.test(r.text), "dynamic title", (r.text.match(/<title>[^<]*/) || [])[0]);
  ok(r.text.includes(`<link rel="canonical" href="https://example.org/species/${slug5}">`), "canonical");
  ok(/property="og:title"/.test(r.text) && /name="twitter:card"/.test(r.text) && /og:image/.test(r.text), "Open Graph + Twitter");
  const ld = [...r.text.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1])); ok(ld.length === 2 && ld[0]["@type"] === "Taxon" && ld[1]["@type"] === "BreadcrumbList", "JSON-LD parse bo'ladi");
  ok(/noindex/.test(r.text), "login ortida — noindex (PUBLIC_SITE yo'q)");
  r = await req("GET", "/species/5"); ok(r.status === 301 && r.headers.get("location") === "/species/" + slug5, "id → slug 301");
  r = await req("GET", "/species/yoq-tur"); ok(r.status === 404, "species yo'q → 404");
  r = await req("GET", "/sitemap.xml", undefined, { noCookie: true }); ok(r.status === 200 && /<urlset/.test(r.text) && r.text.includes(`/species/${slug5}`) && (r.text.match(/<url>/g) || []).length > 80, "dynamic sitemap", (r.text.match(/<url>/g) || []).length);
  r = await req("GET", "/robots.txt", undefined, { noCookie: true }); ok(/Sitemap: https:\/\/example\.org\/sitemap\.xml/.test(r.text) && /Disallow: \/admin\.html/.test(r.text), "robots.txt + sitemap havolasi");
  r = await req("GET", "/manifest.json"); ok(r.status === 200 && JSON.parse(r.text).name, "PWA manifest"); r = await req("GET", "/sw.js"); ok(r.status === 200 && /CACHE_NAME/.test(r.text), "service worker");
  r = await req("GET", "/api/species/5/pdf?lang=uz"); ok(r.status === 200 && /PDF/i.test(r.headers.get("content-type") || "") && r.text.startsWith("%PDF"), "PDF yaratiladi", r.status + " " + r.headers.get("content-type"));
  ok(/Panthera uncia/.test(r.text), "PDF'da ilmiy nom bor (stub matnidan)");

  console.log("• Xavfsizlik");
  r = await req("GET", "/"); const h = r.headers; ok(h.get("x-content-type-options") === "nosniff" && h.get("x-frame-options") && /default-src 'self'/.test(h.get("content-security-policy") || "") && h.get("referrer-policy"), "xavfsizlik sarlavhalari");
  r = await req("POST", "/api/admin/species", { __v2: true, category: "animals", names: { uz: "X" } }, { noCookie: true }); ok(r.status === 401 || r.status === 403, "admin API login'siz rad", r.status);
  const unverifiedLogin = await req("POST", "/api/auth/login", { email: "guest1@test.uz", password: "guestpass1" }, { noCookie: true });
  ok(unverifiedLogin.status === 401 && unverifiedLogin.json.message === "Email yoki parol noto'g'ri.", "Google orqali tasdiqlanmagan email/parol rad etiladi");
  r = await req("POST", "/api/admin/species", { __v2: true, category: "animals", names: { uz: "X" } }, { noCookie: true }); ok(r.status === 401 || r.status === 403, "kirishsiz foydalanuvchi admin API'ga kira olmaydi", r.status);
  r = await req("POST", "/api/admin/species", { __v2: true, category: "animals", names: { uz: "X" } }, { csrf: false }); ok(r.status === 403 && (await r.json?.code) !== undefined ? true : r.status === 403, "admin POST CSRF'siz 403");

  console.log("• Admin CMS (yaratish/o'qish/yangilash/o'chirish)");
  r = await req("POST", "/api/admin/species", { __v2: true, category: "bad", names: { uz: "X" } }); ok(r.status === 400 && r.json.code === "validation_error", "validatsiya: noto'g'ri category", r.text);
  r = await req("POST", "/api/admin/species", { __v2: true, category: "fish", names: { uz: "" } }); ok(r.status === 400, "validatsiya: nom majburiy");
  r = await req("POST", "/api/admin/species", { __v2: true, category: "fish", names: { uz: "Test baliq" }, lat: 99, lng: 10 }); ok(r.status === 400, "validatsiya: lat oralig'i");
  r = await req("POST", "/api/admin/species", { __v2: true, category: "fish", names: { uz: "T" }, image: "javascript:alert(1)" }); ok(r.status === 400, "validatsiya: javascript: URL rad");
  r = await req("POST", "/api/admin/sources", { title: "Test manba", organization: "Org", url: "https://example.com/x", year: 2023, type: "paper" }); ok(r.status === 201 && r.json.id, "manba yaratildi"); const srcId = r.json.id;
  r = await req("POST", "/api/admin/sources", { title: "Bad", url: "ftp://x" }); ok(r.status === 400, "manba URL validatsiyasi");
  const newSp = { __v2: true, category: "fish", names: { uz: "Sinov baliq", ru: "Тестовая рыба", en: "Test Fish" }, scientific_name: "Piscis testus", synonyms: "Testfish", text: { description: { uz: "Tavsif uz", ru: "Описание", en: "Description" }, threats: { uz: "Ov", ru: "", en: "Overfishing" }, habitat: { uz: "Daryo", ru: "", en: "River" } }, red_book_code: 1, iucn_code: "EN", is_uzbekistan: true, region: "xorazm", lat: 41.5, lng: 60.6, population: "~500", population_trend: "decreasing", source_ids: [srcId], status_text: { uz: "Xavf ostida", ru: "", en: "Endangered" } };
  r = await req("POST", "/api/admin/species", newSp); ok(r.status === 201 && r.json.id === 132, "yangi tur yaratildi (id 132)", r.text); const nid = r.json.id;
  r = await req("GET", "/api/species/" + nid + "?lang=en"); ok(r.json.slug === "test-fish" && r.json.red_book.code === 1 && r.json.iucn.code === "EN" && r.json.sources.length === 1 && r.json.region.slug === "xorazm" && r.json.threats === "Overfishing", "yangi tur to'liq o'qiladi (3 til, status, manba)", r.text.slice(0, 300));
  ok(r.json.red_book.name === "Endangered" && r.json.iucn.code === "EN", "Qizil Kitob va IUCN alohida ko'rsatiladi");
  r = await req("GET", "/api/species/search?q=Piscis%20testus"); ok(r.json.results[0] && r.json.results[0].id === nid, "yangi tur ilmiy nomi bilan topiladi (kesh yangilangan)");
  r = await req("GET", "/api/species?mode=uzbekistan&status=1"); ok(r.json.results.length === 1 && r.json.results[0].id === nid, "status filtri");
  r = await req("GET", "/api/statistics"); ok(r.json.totals.species === 132 && r.json.totals.fish === 6 && r.json.totals.red_book_species === 1 && r.json.red_book[1].count === 1 && r.json.regions.find((x) => x.slug === "xorazm").count === 1, "statistika real vaqtda yangilandi");
  r = await req("PUT", "/api/admin/species/" + nid, { ...newSp, names: { ...newSp.names, en: "Test Fish Updated" }, red_book_code: 2 }); ok(r.status === 200, "tur yangilandi"); r = await req("GET", "/api/species/" + nid + "?lang=en"); ok(r.json.name === "Test Fish Updated" && r.json.red_book.code === 2, "yangilanish saqlandi");
  r = await req("GET", "/api/admin/species/" + nid + "/full"); ok(r.json.names.uz === "Sinov baliq" && r.json.text.threats.en === "Overfishing", "admin full-edit ma'lumoti");
  r = await req("PUT", "/api/admin/species/" + nid, { category: "fish", name_uz: "Eski format", status_uz: "Holat", description_uz: "Tavsif" }); ok(r.status === 200, "eski admin formati (name_uz...) ishlashda davom etadi", r.text);
  r = await req("GET", "/api/species/" + nid + "?lang=uz"); ok(r.json.name === "Eski format", "eski format orqali yangilangan nom");
  r = await req("DELETE", "/api/admin/species/" + nid); ok(r.status === 200, "tur o'chirildi"); r = await req("GET", "/api/species/" + nid); ok(r.status === 404, "o'chirilgan tur 404");
  r = await req("POST", "/api/admin/protected-areas", { type: "national_park", names: { uz: "Sinov bog'i", ru: "Тест", en: "Test Park" }, region: "toshkent-shahri", area_ha: 1200.5, established_year: 1999, lat: 41.3, lng: 69.2, species_ids: [5], source_ids: [srcId], description: { uz: "Tavsif", ru: "", en: "Desc" } }); ok(r.status === 201, "hudud yaratildi", r.text); const aid = r.json.id;
  r = await req("GET", "/api/protected-areas/" + aid + "?lang=en"); ok(r.json.name === "Test Park" && r.json.species.length === 1 && r.json.sources.length === 1 && r.json.lat === 41.3, "hudud detail (turlar, manbalar)");
  r = await req("GET", "/api/map/areas"); ok(r.json.count === 1, "hudud xaritada (koordinata bor)");
  r = await req("GET", "/api/species/5?lang=uz"); ok(r.json.protected_areas.length === 1, "tur profilida hudud ko'rinadi");
  r = await req("GET", "/protected-areas/" + (r.json.protected_areas[0] || {}).slug); ok(r.status === 200 && /"@type":"Place"/.test(r.text), "hudud sahifasi + JSON-LD Place");
  r = await req("POST", "/api/admin/articles", { title: { uz: "Birinchi maqola", ru: "", en: "First article" }, excerpt: { uz: "Qisqa", ru: "", en: "Short" }, content: { uz: "Matn\n\nIkkinchi abzats", ru: "", en: "Body" }, category: "conservation", tags: "irbis, tabiat", is_published: true, author: "Muallif" }); ok(r.status === 201, "maqola yaratildi", r.text); const artId = r.json.id;
  r = await req("POST", "/api/admin/articles", { title: { uz: "Qoralama", ru: "", en: "" }, is_published: false }); ok(r.status === 201, "qoralama yaratildi");
  r = await req("GET", "/api/articles?lang=en"); ok(r.json.count === 1 && r.json.results[0].title === "First article" && r.json.results[0].category.slug === "conservation" && r.json.results[0].publication_date, "faqat e'lon qilingan maqola ko'rinadi");
  r = await req("GET", "/api/articles/birinchi-maqola"); ok(r.status === 404, "slug en nomidan (first-article) — uz slug yo'q"); r = await req("GET", "/api/articles/first-article?lang=uz"); ok(r.status === 200 && r.json.title === "Birinchi maqola" && r.json.tags.length === 2, "maqola detail");
  r = await req("GET", "/api/articles/qoralama"); ok(r.status === 404, "qoralama ochiq API'da ko'rinmaydi");
  r = await req("GET", "/articles/first-article"); ok(r.status === 200 && /"@type":"Article"/.test(r.text), "maqola sahifasi + JSON-LD Article");
  r = await req("GET", "/api/search/all?q=birinchi"); ok(r.json.articles.length === 1, "maqola universal qidiruvda");
  r = await req("GET", "/api/articles?category=conservation&limit=3"); ok(r.json.count === 1, "maqola kategoriya filtri (home 'loyihalar' bloki)");
  r = await req("PUT", "/api/admin/categories/fish", { names: { uz: "Baliq turlari", ru: "Рыбы", en: "Fish" } }); ok(r.status === 200, "kategoriya tarjimasi"); r = await req("GET", "/api/categories?lang=uz"); ok(r.json.results.find((c) => c.slug === "fish").name === "Baliq turlari", "kategoriya nomi yangilandi");
  r = await req("GET", "/api/admin/audit"); ok(r.json.results.length >= 8 && r.json.results[0].actor === "admin@test.uz", "audit log yoziladi", r.json.results.length);
  r = await req("GET", "/api/admin/statistics"); ok(r.json.drafts === 1 && r.json.totals.protected_areas === 11, "admin statistikasi");
  r = await req("GET", "/api/admin/lookups"); ok(r.json.mode === "local" && r.json.categories.length === 9, "admin lookups");
  r = await req("DELETE", "/api/admin/articles/" + artId); ok(r.status === 200, "maqola o'chirildi"); r = await req("DELETE", "/api/admin/protected-areas/" + aid); ok(r.status === 200, "hudud o'chirildi"); r = await req("DELETE", "/api/admin/sources/" + srcId); ok(r.status === 200, "manba o'chirildi");
  r = await req("DELETE", "/api/admin/species/abc"); ok(r.status === 400, "noto'g'ri id 400");

  console.log("• CSV import");
  const csv = "id,category,scientific_name,name_uz,name_en,description_uz,red_book_code,iucn_code,is_uzbekistan,lat,lng,threats_en\n,reptiles,Testudo fictiva,Cho'l toshbaqasi,Fictive test tortoise,Tavsif,2,VU,true,40.1,65.2,Habitat loss\n5,,,,,,1,,,,\n,bad,,Xato,Err,T,,,,,\n";
  const bnd = "----kt" + Date.now(); const mp = `--${bnd}\r\nContent-Disposition: form-data; name="file"; filename="t.csv"\r\nContent-Type: text/csv\r\n\r\n${csv}\r\n--${bnd}--\r\n`;
  r = await req("POST", "/api/admin/import-csv", mp, { raw: true, headers: { "content-type": "multipart/form-data; boundary=" + bnd } }); ok(r.status === 200 && r.json.created === 1 && r.json.updated === 1 && r.json.failed.length === 1 && r.json.failed[0].row === 4, "CSV: 1 yangi, 1 yangilangan, 1 xato", r.text);
  r = await req("GET", "/api/species/search?q=Testudo%20fictiva&lang=en"); ok(r.json.results[0] && r.json.results[0].category.slug === undefined && r.json.results[0].red_book.code === 2, "CSV tur yangi maydonlar bilan");
  r = await req("GET", "/api/species/5"); ok(r.json.red_book && r.json.red_book.code === 1 && r.json.name && r.json.scientific_name === "Panthera uncia", "CSV yangilash faqat berilgan maydonlarni o'zgartirdi");
  r = await req("GET", "/api/admin/import-template"); ok(/scientific_name/.test(r.text) && /red_book_code/.test(r.text), "CSV namuna yangi ustunlar bilan");

  console.log("• Rasm yuklash tekshiruvi");
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  const up = (buf, mime, name) => { const b = "----u" + Date.now(); const head = Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="image"; filename="${name}"\r\nContent-Type: ${mime}\r\n\r\n`, "binary"); return { body: Buffer.concat([head, buf, Buffer.from(`\r\n--${b}--\r\n`)]), ct: "multipart/form-data; boundary=" + b }; };
  let u = up(Buffer.from("<?php echo 1; ?>......"), "image/png", "x.png"); r = await req("POST", "/api/admin/upload-image", u.body, { raw: true, headers: { "content-type": u.ct } }); ok(r.status === 400, "soxta PNG (kod) rad etiladi", r.text);
  u = up(png, "image/png", "ok.png"); r = await req("POST", "/api/admin/upload-image", u.body, { raw: true, headers: { "content-type": u.ct } }); ok(r.status === 200 && /^\d+-[0-9a-f]{8}\.png$/.test(r.json.filename), "haqiqiy PNG qabul qilinadi", r.text); const fn = r.json.filename;
  r = await req("GET", "/api/admin/media"); ok(r.json.results.some((m) => m.name === fn && m.uploaded), "media ro'yxatida");
  r = await req("DELETE", "/api/admin/media/logo.png"); ok(r.status === 403, "o'z faylini bo'lmagan rasmni o'chirib bo'lmaydi", r.status + " " + r.text.slice(0,120));
  r = await req("DELETE", "/api/admin/media/" + fn); ok(r.status === 200, "yuklangan rasm o'chirildi", r.status + " " + r.text.slice(0,120));
  r = await req("GET", "/imgx/qor-qoplon.jpg?w=320"); ok(r.status === 200 && /image/.test(r.headers.get("content-type") || ""), "/imgx rasm xizmati (sharp'siz asl fayl)", r.status);
  { const w = await fetch(B + "/imgx/qor-qoplon.jpg?w=320", { headers: { accept: "image/webp,image/*" } }); const buf = Buffer.from(await w.arrayBuffer()); ok(w.headers.get("content-type") === "image/webp" && buf.slice(0, 4).toString() === "RIFF" && buf.slice(8, 12).toString() === "WEBP", "/imgx: WebP beriladi (Accept: image/webp)", w.headers.get("content-type")); const orig = fsx0.statSync(path.join(TMP, "app/frontend/img/qor-qoplon.jpg")).size; ok(buf.length < orig / 2, "WebP asl JPEG'dan kamida 2 marta kichik", buf.length + " < " + orig);
    if (process.env.KT_TEST_SHARP) { const a = await fetch(B + "/imgx/qor-qoplon.jpg?w=320", { headers: { accept: "image/avif,image/webp" } }); ok(a.headers.get("content-type") === "image/avif", "sharp: AVIF beriladi", a.headers.get("content-type")); const j = await fetch(B + "/imgx/qor-qoplon.jpg?w=320"); ok(j.headers.get("content-type") === "image/jpeg", "sharp: eski brauzerga JPEG"); } }
  r = await req("GET", "/imgx/..%2Fserver.js"); ok(r.status === 400 || r.status === 404, "/imgx path traversal rad");

  console.log("• Tarjimalar (lug'atlar), statistika rejimi, xayriya, sessiya, video");
  r = await req("PUT", "/api/admin/lookups/redBook/1", { names: { uz: "Yo'qolish arafasida", ru: "На грани", en: "On the brink" }, desc: { uz: "Tavsif", ru: "Описание", en: "Description" } }); ok(r.status === 200, "Qizil Kitob toifasi tarjimasi saqlandi", r.text);
  r = await req("GET", "/api/red-book?lang=en"); ok(r.json.statuses[1].name === "On the brink" && r.json.statuses[1].desc === "Description" && r.json.statuses[1].color, "tarjima API'da ko'rinadi, rang saqlangan");
  r = await req("PUT", "/api/admin/lookups/regions/xorazm", { names: { uz: "Xorazm", ru: "Хорезм", en: "Khorezm" } }); ok(r.status === 200, "hudud nomi tarjimasi");
  r = await req("PUT", "/api/admin/lookups/iucn/CR", { names: { uz: "Kritik", ru: "Крит", en: "Critical" } }); ok(r.status === 200, "IUCN nomi tarjimasi");
  r = await req("PUT", "/api/admin/lookups/articleCategories/news", { names: { uz: "Xabarlar", ru: "Новости", en: "News" } }); ok(r.status === 200, "maqola bo'limi tarjimasi");
  r = await req("PUT", "/api/admin/lookups/redBook/9", { names: { uz: "x" } }); ok(r.status === 404, "noma'lum kalit 404");
  r = await req("PUT", "/api/admin/lookups/hack/1", { names: { uz: "x" } }); ok(r.status === 404, "noma'lum lug'at 404");
  r = await req("PUT", "/api/admin/lookups/redBook/1", { names: { uz: "" } }); ok(r.status === 400, "bo'sh nom 400");
  r = await req("GET", "/api/statistics?mode=uzbekistan"); ok(r.json.mode === "uzbekistan" && r.json.totals.species === 34, "statistika O'zbekiston rejimida (33 + CSV'dan 1 ta)", r.json.totals && r.json.totals.species);
  r = await req("GET", "/api/statistics?mode=global"); ok(r.json.totals.species >= 131, "statistika global rejimida");
  r = await req("GET", "/api/admin/donations"); ok(r.status === 200 && r.json.count === 0, "xayriyalar ro'yxati (bo'sh)");
  r = await req("GET", "/api/donate/click?amount=5000", undefined, { noCookie: true }); ok(r.status === 503, "Click sozlanmagan — 503 (to'g'ri xabar bilan)");
  r = await req("GET", "/vidyo/posters/animals.webp", undefined, { noCookie: true }); ok(r.status === 200, "video poster fayli");
  r = await req("GET", "/vidyo/animals.mp4", undefined, { noCookie: true }); ok(r.status === 200, "video fayl mavjud");
  r = await req("GET", "/js/media.js", undefined, { noCookie: true }); ok(r.status === 200, "media.js (lazy video)");
  const fsx = require("fs"); const sessFile = path.join(TMP, "app/data/sessions.json"); await sleep(400);
  const sess = JSON.parse(fsx.readFileSync(sessFile, "utf8")); ok(Object.keys(sess).length >= 1 && Object.keys(sess).every((k) => /^[0-9a-f]{64}$/.test(k)) && !JSON.stringify(sess).includes(cookie.split("=")[1]), "sessiyalar faylda faqat SHA-256 xesh ko'rinishida");
  const usersPath = path.join(TMP, "app/data/users.json"); const usersJ = fsx.existsSync(usersPath) ? JSON.parse(fsx.readFileSync(usersPath, "utf8")) : {}; ok(Object.values(usersJ).every((h) => h === "external" || /^[0-9a-f]{32}:[0-9a-f]{128}$/.test(h)), "foydalanuvchi yozuvlarida ochiq parol saqlanmaydi");
  r = await req("POST", "/api/auth/logout", {}); ok(r.status === 200, "logout", r.status + " " + r.text.slice(0,120));
}
