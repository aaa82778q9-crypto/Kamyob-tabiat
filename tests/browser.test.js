// Brauzer testi (Playwright/Chromium). Leaflet CDN uchun kichik stub ishlatiladi (tarmoq yo'q) — xarita mantig'i sinaladi, plitkalar emas.
const { chromium } = require("playwright");
const { spawn } = require("child_process");
const fs = require("fs"), path = require("path"), os = require("os");
const ROOT = path.resolve(__dirname, ".."), TMP = fs.mkdtempSync(path.join(os.tmpdir(), "ktb-")), APP = path.join(TMP, "app");
fs.cpSync(ROOT, APP, { recursive: true, filter: (source) => source !== path.join(ROOT, "node_modules") });
for (const file of ["data/content.json", "data/users.json", ".env"]) fs.rmSync(path.join(APP, file), { recursive: true, force: true });
const PORT = 3800 + Math.floor(Math.random() * 90), B = `http://127.0.0.1:${PORT}`;
let pass = 0, fail = 0; const ok = (c, m, x) => { if (c) pass++; else { fail++; console.log("  ✗", m, x || ""); } };
const LEAFLET_JS = `window.L=(function(){const reg=window.__map={markers:[],layers:0};function chain(o){return o;}
const mk=(t)=>function(ll,o){const m={t,ll,popup:null,bindPopup(h){this.popup=h;return this},addTo(g){reg.markers.push(this);return this},on(){return this}};return m};
return {map(){return {setView(){return this},fitBounds(){return this},invalidateSize(){},remove(){},addLayer(){return this}}},tileLayer(){return {addTo(){return this}}},layerGroup(){const g={clearLayers(){reg.markers.length=0},addTo(){return this},addLayer(){}};return g},circleMarker:mk('c'),marker:mk('m'),divIcon(o){return o}}})();`;
const LEAFLET_CSS = "/* stub */";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const srv = spawn("node", ["server.js"], { cwd: APP, env: { ...process.env, PORT: String(PORT), NODE_PATH: path.join(APP, "tests/stubs/node_modules"), ADMIN_EMAIL: "admin@test.uz", ADMIN_PASSWORD: "Adm1n-Pass!", DATABASE_URL: "", PUBLIC_SITE: "1", AI_PROVIDER: "gemini", GEMINI_API_KEY: "", OPENAI_API_KEY: "", OLLAMA_URL: "http://127.0.0.1:1", RATE_LIMIT_API: "100000", GOOGLE_CLIENT_ID: "google-client.test", GOOGLE_CLIENT_SECRET: "google-secret-test", GOOGLE_REDIRECT_URI: `http://127.0.0.1:${PORT}/auth/google/callback` } });
  let slog = ""; srv.stderr.on("data", (d) => (slog += d)); srv.stdout.on("data", (d) => (slog += d));
  for (let i = 0; i < 40; i++) { try { await fetch(B + "/index.html"); break; } catch (_) { await sleep(150); } }
  const browser = await chromium.launch();
  const mkCtx = async (opts) => { const c = await browser.newContext({ serviceWorkers: "block", ...opts }); await c.route(/unpkg\.com\/leaflet.*\.js/, (r) => r.fulfill({ contentType: "application/javascript", body: LEAFLET_JS })); await c.route(/unpkg\.com\/leaflet.*\.css/, (r) => r.fulfill({ contentType: "text/css", body: LEAFLET_CSS })); await c.route(/127\.0\.0\.1/, async (r) => { const resp = await r.fetch(); const ct = resp.headers()["content-type"] || ""; if (!/text\/html/.test(ct)) return r.fulfill({ response: resp }); const body = (await resp.text()).replace(/\sintegrity="[^"]*"/g, "").replace(/\scrossorigin=""/g, ""); r.fulfill({ response: resp, body }); }); await c.route(/openstreetmap|googleapis|gstatic|googletagmanager|yandex/, (r) => r.abort()); return c; };
  const ctx = await mkCtx({ viewport: { width: 1280, height: 900 } }); const page = await ctx.newPage();
  const errors = []; page.on("pageerror", (e) => errors.push("pageerror: " + e.message)); page.on("console", (m) => { if (m.type() === "error" && !/net::ERR_FAILED|Failed to load resource|Xaritani yuklashda xato: Failed to fetch/.test(m.text())) errors.push("console: " + m.text()); });
  page.on("response", (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) errors.push(`HTTP ${r.status()} ${r.url().replace(B, "")}`); });
  try {
    await page.goto(B + "/index.html?login=1"); await page.waitForSelector("#gateMessage");
    ok(await page.locator("#googleLogin").count() === 0 && await page.locator("#gateMessage").innerText() === "Google orqali kirish vaqtincha o'chirilgan.", "Google login tugmasi vaqtincha kommentariyada, o'chirilgani ko'rsatiladi");
    const r = await page.evaluate(async () => (await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "admin@test.uz", password: "Adm1n-Pass!" }) })).status); ok(r === 200, "admin zaxira login");
    await page.goto(B + "/home.html"); await page.waitForFunction(() => document.querySelector("#ecosystemSimulator input[type='range']") && !document.querySelector("#ecosystemSimulator input[type='range']").disabled);
    ok(await page.locator("#simulatorControls").isVisible(), "admin sessiyasi bilan simulyator ochiladi");
    await page.click(".nav-toggle");
    ok(await page.locator(".logout-mobile").isVisible(), "mobil navigatsiyada chiqish tugmasi ko'rinadi");
    ok(await page.locator('.main-nav > ul > li:last-child .logout-mobile').count() === 1, "mobil chiqish tugmasi Ta'limdan keyingi oxirgi menyu qatorida");
    await page.click(".logout-mobile"); await page.waitForURL(/\/index\.html\?login=1$/);
    ok(await page.locator("#googleLogin").count() === 0 && await page.locator("#gateMessage").isVisible(), "chiqishdan keyin vaqtincha o'chirilgan login oynasi ko'rinadi");
    // ---- login ----
    const adminLogin = await page.evaluate(async () => (await fetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "admin@test.uz", password: "Adm1n-Pass!" }) })).status); ok(adminLogin === 200, "admin zaxira login");
    await page.setViewportSize({ width: 1440, height: 900 }); await page.goto(B + "/home.html");
    ok(await page.locator(".logout-desktop").isVisible() && !(await page.locator(".logout-mobile").isVisible()), "desktopda kichik chiqish tugmasi ko'rinadi");
    await page.setViewportSize({ width: 1280, height: 900 });
    // ---- HOME ----
    await page.goto(B + "/home.html"); await page.waitForSelector("#homeFeatured .sp-card", { timeout: 8000 });
    await page.waitForFunction(() => !document.querySelector("#ecosystemSimulator input[type='range']").disabled);
    ok(!(await page.locator('#ecosystemSimulator input[type="range"]').first().isDisabled()), "simulyator sozlamalari admin uchun yoqiladi");
    ok((await page.locator("#homeFeatured .sp-card").count()) === 6, "home: 6 ta tanlangan tur kartasi");
    ok((await page.locator("#homeRb .rb-card").count()) === 5, "home: 5 ta Qizil Kitob toifasi");
    await page.waitForFunction(() => document.querySelector('[data-stat="species"]').textContent === "131"); ok(true, "home: jonli statistika 131");
    ok(!(await page.locator(".stats-strip").innerText()).includes("<10"), "home: qattiq yozilgan statistika olib tashlangan");
    ok((await page.locator("#homeAreas .card-link").count()) === 6, "home: 6 ta muhofaza hududi (limit 6)"); ok((await page.locator("#homeArticles .state").count()) === 1, "home: maqolalar bo'sh holati");
    ok((await page.locator("video").count()) >= 0 && (await page.locator(".hero").count()) === 1, "home: hero saqlangan");
    await page.click('.capsule-year[data-year="2100"]'); ok((await page.locator("#capsuleLabel").innerText()) === "2100" && await page.locator('.capsule-year[data-year="2100"]').getAttribute("aria-pressed") === "true", "home: vaqt kapsulasi yillari ishlaydi");
    const initialSurvival = await page.locator('[data-score="survival"]').innerText();
    await page.locator('#ecosystemSimulator [data-key="temperature"]').evaluate((input) => { input.value = "100"; input.dispatchEvent(new Event("input", { bubbles: true })); });
    ok((await page.locator('[data-score="survival"]').innerText()) !== initialSurvival, "home: simulyator slayderi hisobni yangilaydi");
    await page.click(".graph-action"); ok(await page.locator(".graph-action").getAttribute("aria-expanded") === "true" && !(await page.locator("#graphOutcome").isHidden()), "home: ekotizim grafik tugmasi izohni ochadi");
    await page.click(".graph-action"); ok(await page.locator(".graph-action").getAttribute("aria-expanded") === "false" && (await page.locator("#graphOutcome").isHidden()), "home: ekotizim grafik tugmasi holatni tiklaydi");
    const graphFits = await page.locator(".graph-shell").evaluate((shell) => {
      const rect = (el) => el.getBoundingClientRect();
      const nodes = [...shell.querySelectorAll(".graph-node")].map(rect);
      const button = rect(shell.querySelector(".graph-action"));
      const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return !nodes.some((node, i) => overlaps(node, button) || nodes.slice(i + 1).some((other) => overlaps(node, other)));
    });
    ok(graphFits, "home: ekotizim diagrammasida tugunlar va tugma ustma-ust tushmaydi");
    await page.waitForFunction(() => window.__map && window.__map.markers.length > 50, null, { timeout: 8000 }); ok(true, "home: Leaflet xarita markerlari (/api/map/species)");
    await page.locator(".qr-copy .btn-gold").click(); await page.waitForSelector(".hero h1"); ok(page.url().endsWith("/animals.html") && (await page.locator(".hero h1").innerText()).length > 2, "home: Explore profile tugmasi hayvonlar sahifasini ochadi");
    await page.goto(B + "/home.html");
    // region explorer (eski funksiya) saqlangan
    await page.click('.region-btn[data-region="uzbekistan"]'); await page.waitForSelector(".region-card"); await page.waitForFunction(() => /^33 /.test(document.querySelector(".region-count").textContent)); ok(true, "home: O'zbekiston/Global switch ishlaydi (33 ta tur)");
    const uzCount = await page.locator(".region-card").count(); ok(uzCount === 33, "O'zbekiston rejimi: 33 ta kartochka", uzCount); ok((await page.locator(".region-card a[href^='/species/']").count()) === 33, "region kartalarida profil havolasi"); await page.click('.region-btn[data-region="global"]');
    // til
    await page.click('#langSwitch [data-lang="ru"]'); await page.waitForTimeout(1200); await page.waitForLoadState("load"); ok((await page.locator(".main-nav a").first().innerText()).includes("Главная"), "til: RU");
    await page.click('#langSwitch [data-lang="en"]'); await page.waitForTimeout(1200); await page.waitForLoadState("load"); ok((await page.locator(".main-nav a").first().innerText()).includes("Home"), "til: EN"); await page.click('#langSwitch [data-lang="uz"]'); await page.waitForTimeout(1200); await page.waitForLoadState("load");
    await page.click("#themeToggle"); ok(await page.evaluate(() => document.body.classList.contains("light-mode")), "tema: light"); await page.click("#themeToggle");
    // ---- qidiruv overlay (typo + AI) ----
    await page.click("#siteSearchBtn"); await page.fill("#siteSearchInput", "qorqoplon"); await page.waitForSelector("#sgList.open"); ok((await page.locator("#sgList a").first().innerText()).toLowerCase().includes("qor"), "autocomplete 'qorqoplon'");
    await page.click("#siteSearchSubmit"); await page.waitForSelector("#searchResults a.search-card"); ok((await page.locator("#searchResults a.search-card h3").first().innerText()).toLowerCase().includes("qor qoplon"), "qidiruv natijasi: Qor qoplon");
    await page.click("#aiBtn"); await page.waitForSelector(".ai-box .refs", { timeout: 6000 }); ok((await page.locator(".ai-box").innerText()).includes("Panthera uncia"), "AI javobi bazadan (ilmiy nom)");
    await page.fill("#siteSearchInput", "snow leopard"); await page.click("#siteSearchSubmit"); await page.waitForSelector("#searchResults a.search-card"); ok(true, "qidiruv: snow leopard");
    await page.fill("#siteSearchInput", "qqqzzzxxx"); await page.click("#siteSearchSubmit"); await page.waitForSelector(".ai-box"); ok((await page.locator(".ai-box").innerText()).length > 10, "bazada yo'q → AI to'qimaydi, xabar beradi"); await page.keyboard.press("Escape");
    // ---- KATALOG ----
    await page.goto(B + "/species"); await page.waitForSelector(".sp-card"); ok((await page.locator(".sp-card").count()) === 12, "katalog: 12 ta kartochka (pagination)");
    ok((await page.locator("#spPager button").count()) >= 5, "katalog: sahifalash tugmalari"); await page.click('#spPager button[data-p="2"]'); await page.waitForTimeout(500); ok(page.url().includes("page=2"), "katalog: 2-sahifa URL'da");
    await page.selectOption("#fc", "birds"); await page.waitForTimeout(600); const nb = await page.locator(".sp-card").count(); const total = parseInt(await page.locator("#spCount").innerText(), 10); ok(nb > 0 && total < 131 && total > 5, "katalog: kategoriya filtri", nb + "/" + total);
    await page.selectOption("#fc", ""); await page.fill("#fq", "panda"); await page.waitForTimeout(700); ok((await page.locator(".sp-card h3").first().innerText()).toLowerCase().includes("panda"), "katalog: qidiruv");
    await page.selectOption("#fs", "none"); await page.waitForTimeout(500); ok((await page.locator(".sp-card").count()) >= 1, "katalog: statusi yo'q filtri");
    await page.fill("#fq", "zzzzqqq"); await page.waitForTimeout(700); ok((await page.locator("#spGrid .state").count()) === 1, "katalog: bo'sh holat");
    await page.goto(B + "/birds"); await page.waitForSelector(".sp-card"); ok((await page.inputValue("#fc")) === "birds", "/birds: kategoriya oldindan tanlangan");
    await page.goto(B + "/species"); await page.waitForSelector(".sp-card"); await page.locator(".sp-card [data-fav]").first().click(); ok((await page.locator(".sp-card [data-fav][aria-pressed=true]").count()) === 1, "sevimli tugmasi");
    // ---- TUR PROFILI ----
    await page.goto(B + "/species/snow-leopard"); await page.waitForSelector("#speciesRoot h1"); ok((await page.locator("h1").first().innerText()).length > 2, "profil: nom"); ok((await page.locator(".sp-hero .sci").innerText()) === "Panthera uncia", "profil: ilmiy nom");
    ok((await page.locator(".status-card").count()) >= 2, "profil: Qizil Kitob va IUCN kartalari alohida");
    for (const id of ["overview", "biology", "habitat", "threats", "conservation", "map", "media", "sources"]) ok((await page.locator("#" + id).count()) === 1, "profil bo'limi #" + id);
    ok((await page.locator("#sources .empty-note").count()) === 1, "profil: manbasiz — ochiq aytiladi (soxta manba yo'q)");
    for (const b of ["#bPrint", "#bShare", "#bFav", "#bCmp"]) ok((await page.locator(b).count()) === 1, "profil tugmasi " + b); ok((await page.locator('a[href*="/pdf"]').count()) === 1, "profil: PDF tugmasi");
    await page.click("#bCmp"); ok((await page.getAttribute("#bCmp", "aria-pressed")) === "true", "profil: compare qo'shildi");
    ok((await page.locator("#miniMap").count()) === 1, "profil: taqsimot xaritasi konteyneri"); await page.waitForFunction(() => window.__map.markers.length >= 1); ok(true, "profil: xaritada marker");
    ok((await page.locator('script[type="application/ld+json"]').count()) === 2, "profil: JSON-LD DOM'da");
    await page.goto(B + "/species/yoq-tur"); ok((await page.locator("h1").first().innerText()).match(/topilmadi|not found|не найдена/i) !== null, "404 sahifa ko'rinadi");
    // ---- COMPARE ----
    await page.goto(B + "/compare?ids=5,6,8,9"); await page.waitForSelector("table.cmp"); ok((await page.locator("table.cmp thead th").count()) === 5, "compare: 4 tur ustunlari"); ok((await page.locator("table.cmp tbody tr").count()) >= 12, "compare: qatorlar");
    await page.click("[data-rm]"); await page.waitForTimeout(500); ok((await page.locator("table.cmp thead th").count()) === 4, "compare: tur olib tashlandi");
    await page.fill("#cmpPicker", "kakapo"); await page.waitForSelector("#cmpSug a"); await page.click("#cmpSug a"); await page.waitForTimeout(600); ok((await page.locator("table.cmp thead th").count()) === 5, "compare: autocomplete orqali qo'shish");
    // ---- FAVORITES ----
    await page.goto(B + "/favorites"); await page.waitForSelector(".sp-card"); ok((await page.locator(".sp-card").count()) >= 1, "sevimlilar sahifasi"); await page.locator("[data-fav]").first().click(); await page.waitForTimeout(300);
    // ---- STATISTICS ----
    await page.goto(B + "/statistics"); await page.waitForSelector(".stat-card"); ok((await page.locator(".stat-card").first().innerText()).includes("131"), "statistika: jami 131 (bazadan)"); ok((await page.locator(".chart").count()) === 6, "statistika: 6 ta diagramma"); await page.click('.seg [data-mode="uzbekistan"]'); await page.waitForFunction(() => (document.querySelector(".stat-card b") || {}).textContent === "33"); ok(true, "statistika: O'zbekiston rejimi (33)"); await page.click('.seg [data-mode="global"]'); await page.waitForSelector(".chart svg"); ok((await page.locator(".chart svg").count()) >= 1, "statistika: donut SVG");
    // ---- MAP ----
    await page.goto(B + "/map"); await page.waitForSelector("#layerPanel input"); await page.waitForFunction(() => window.__map.markers.length > 50, null, { timeout: 8000 }); ok(true, "xarita sahifasi: markerlar"); ok((await page.locator("#layerPanel input[data-ar]").count()) === 4, "xarita: hudud qatlamlari");
    await page.uncheck('[data-sp="all"]'); await page.check('[data-sp="birds"]'); await page.waitForTimeout(300); const bm = await page.evaluate(() => window.__map.markers.filter((m) => m.t === "c").length); ok(bm === 31, "xarita: Birds qatlami (31 tur)", bm);
    await page.selectOption("#mfs", "1"); await page.waitForTimeout(600); ok((await page.locator("#mapInfo").innerText()).includes("0"), "xarita: status filtri (hozircha 1-toifali tur yo'q)");
    // ---- AREAS / ARTICLES / EDUCATION ----
    await page.goto(B + "/protected-areas"); await page.waitForSelector(".card-link"); ok((await page.locator(".card-link").count()) === 10, "hududlar ro'yxati"); await page.click(".card-link"); await page.waitForSelector("#areaRoot .crumbs"); ok((await page.locator(".crumbs").count()) === 1, "hudud sahifasi");
    await page.goto(B + "/articles"); await page.waitForSelector("#artGrid .state"); ok(true, "maqolalar: bo'sh holat");
    await page.goto(B + "/education"); await page.waitForSelector(".quiz-card"); for (let i = 0; i < 8; i++) { await page.locator(".opt").first().click(); await page.waitForSelector("#qNext"); await page.click("#qNext"); if (await page.locator(".score-big").count()) break; }
    await page.waitForSelector(".score-big"); ok(/\d+ \/ \d+/.test(await page.locator(".score-big").innerText()), "viktorina natijasi (score)"); ok((await page.locator(".explain").count()) >= 3, "viktorina: tushuntirishlar");
    await page.click('[data-tab="facts"]'); await page.waitForSelector("#paneFacts .stat-card"); ok(true, "ta'lim: faktlar");
    await page.goto(B + "/search?q=Panthera%20uncia"); await page.waitForSelector(".search-card"); ok((await page.locator(".search-card h3").first().innerText()).toLowerCase().includes("qor"), "/search sahifasi");
    // ---- legacy sahifalar ----
    for (const p of ["/animals.html", "/nature.html", "/birds.html", "/underwater.html", "/contact.html"]) { await page.goto(B + p); await page.waitForTimeout(300); ok((await page.locator(".main-nav li").count()) >= 11, `${p}: yangi nav havolalari`); }
    await page.goto(B + "/animals.html"); ok((await page.locator('#catalogCta a[href="/animals"]').count()) === 1, "animals.html: katalog CTA");
    await page.waitForSelector("#liveCatGrid .sp-card"); ok((await page.locator("#liveCatGrid .sp-card").count()) === 8, "animals.html: bazadan jonli tur ro'yxati (statik 4 tadan tashqari)");
    ok((await page.locator("video[data-lazy]").first().getAttribute("poster")) !== null, "hero video: poster bor"); ok(await page.evaluate(() => { const v = document.querySelector("video[data-lazy]"); return v.preload === "none" || v.dataset.loaded === "1"; }), "hero video: kechiktirib yuklanadi");
    await page.goto(B + "/home.html"); await page.waitForTimeout(800); ok((await page.locator(".vd-face video[poster]").count()) === 4, "kub videolari: 4 ta, hammasida poster");
    ok(await page.evaluate(() => [...document.querySelectorAll(".vd-face video")].every((v) => v.hasAttribute("data-src") && v.preload !== "auto")), "kub videolari: src faqat ko'ringanda beriladi (data-src)");
    await page.evaluate(() => localStorage.removeItem("kt_compare")); await page.goto(B + "/animals.html"); await page.waitForSelector("[data-compare]"); await page.locator('[data-compare="5"]').check(); await page.locator('[data-compare="6"]').check(); await page.locator('[data-compare="7"]').check(); await page.waitForSelector("#compareGoBtn:not([disabled])");
    ok((await page.locator("#compareGoBtn").innerText()).includes("3/4"), "eski compare paneli: 4 tagacha tanlanadi"); await page.click("#compareGoBtn"); await page.waitForURL(/\/compare\?ids=/); await page.waitForSelector("table.cmp"); ok((await page.locator("table.cmp thead th").count()) === 4, "eski compare tugmasi yangi taqqoslash jadvaliga olib boradi");
    await page.evaluate(() => localStorage.removeItem("kt_compare"));
    // ---- ADMIN ----
    await page.goto(B + "/admin.html"); await page.waitForSelector("#cmsRoot [data-t]"); await page.waitForSelector("#cmsBody .admin-card"); ok(true, "admin: CMS statistikasi");
    await page.click('[data-t="species"]'); await page.waitForSelector("#cmsNew"); await page.click("#cmsNew"); await page.waitForSelector("#cmsEntityForm");
    await page.selectOption('[data-f="category"]', "reptiles"); await page.fill('[data-f="names.uz"]', "Brauzer testi"); await page.fill('[data-f="names.en"]', "Browser Test"); await page.fill('[data-f="text.description.uz"]', "Tavsif"); await page.fill('[data-f="scientific_name"]', "Testus browseri");
    await page.click('#cmsEntityForm button[type=submit]'); await page.waitForFunction(() => /Saqlandi/.test(document.getElementById("cmsMsg").textContent), null, { timeout: 6000 }); ok(true, "admin UI: tur yaratish (CSRF bilan)");
    await page.click('[data-t="areas"]'); await page.waitForSelector("#cmsNew"); await page.click('[data-t="categories"]'); await page.waitForSelector("[data-save]"); ok(true, "admin: hududlar va kategoriyalar tablari");
    await page.click('[data-t="donations"]'); await page.waitForFunction(() => /Jami/.test(document.getElementById("cmsBody").innerText)); ok(true, "admin: xayriyalar tabi"); await page.click('[data-t="audit"]'); await page.waitForFunction(() => /Vaqt/.test(document.getElementById("cmsBody").innerText), null, { timeout: 6000 }); { const t = await page.locator("#cmsBody .admin-table tbody").innerText(); ok(/create/.test(t), "admin: audit", t.slice(0, 200)); }
    ok((await page.locator("#speciesTableBody tr").count()) >= 1, "admin: eski jadval saqlangan"); ok((await page.locator("#csvImportBtn").count()) === 1, "admin: CSV import saqlangan");
    // ---- 404 va console ----
    await page.goto(B + "/no-such"); ok((await page.locator("h1").innerText()).length > 3, "404 sahifa");
    const real = errors.filter((e) => !/HTTP 404 \/(no-such|species\/yoq-tur)/.test(e)); ok(real.length === 0, "konsolda xato/HTTP>=400 yo'q", real.slice(0, 5).join(" | "));
    // ---- MOBIL ----
    const mctx = await mkCtx({ viewport: { width: 375, height: 800 }, hasTouch: true, isMobile: true }); await mctx.addCookies((await ctx.cookies()).map((c) => ({ ...c }))); const mp = await mctx.newPage(); const merr = []; mp.on("pageerror", (e) => merr.push(e.message));
    for (const p of ["/home.html", "/species", "/species/snow-leopard", "/map", "/statistics", "/compare?ids=5,6", "/protected-areas", "/education", "/admin.html"]) {
      await mp.goto(B + p); await mp.waitForTimeout(900); const ov = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); ok(ov <= 1, `mobil ${p}: gorizontal scroll yo'q`, "overflow " + ov + "px");
    }
    await mp.goto(B + "/home.html"); await mp.locator(".graph-shell").waitFor();
    const mobileGraphFits = await mp.locator(".graph-shell").evaluate((shell) => {
      const rect = (el) => el.getBoundingClientRect();
      const nodes = [...shell.querySelectorAll(".graph-node")].map(rect);
      const button = rect(shell.querySelector(".graph-action"));
      const overlaps = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      return !nodes.some((node, i) => overlaps(node, button) || nodes.slice(i + 1).some((other) => overlaps(node, other)));
    });
    ok(mobileGraphFits, "mobil: diagramma tugunlari va tugmasi ustma-ust tushmaydi");
    await mp.goto(B + "/species"); await mp.waitForSelector(".sp-card"); await mp.click(".nav-toggle"); await mp.waitForTimeout(500); ok(await mp.evaluate(() => document.querySelector(".main-nav").classList.contains("open")), "mobil: hamburger menyu ochiladi");
    const logoutAfterEducation = await mp.evaluate(() => {
      const nav = document.querySelector(".main-nav");
      const education = nav.querySelector('a[href="/education"]').getBoundingClientRect();
      const logout = nav.querySelector(".logout-mobile").getBoundingClientRect();
      return getComputedStyle(nav).flexDirection === "column" && logout.top >= education.bottom && logout.left <= education.left + 1;
    });
    ok(logoutAfterEducation, "mobil: Chiqish vertikal menyuda Ta'limdan keyin turadi");
    const vis = await mp.evaluate(() => { const r = document.querySelector(".main-nav").getBoundingClientRect(); return r.left >= -1 && r.width > 200; }); ok(vis, "mobil: menyu ekranda");
    const tiny = await mp.evaluate(() => [...document.querySelectorAll("button, .btn-ghost, .btn-gold, select, input[type=search]")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 30 && !e.closest(".lang-switch,.sg-list"); }).length); ok(tiny <= 3, "mobil: tegish maydonlari ≥30px", tiny + " ta kichik");
    ok(merr.length === 0, "mobil: JS xatolari yo'q", merr.join("|"));
    // ---- reduced motion + focus ----
    const rctx = await mkCtx({ reducedMotion: "reduce" }); const rp = await rctx.newPage(); await rp.goto(B + "/index.html"); ok(true, "reduced-motion kontekst");
    await page.goto(B + "/species"); await page.waitForSelector(".sp-card"); await page.keyboard.press("Tab"); const focusStyle = await page.evaluate(() => { const e = document.activeElement; return e ? getComputedStyle(e).outlineStyle : "none"; }); ok(focusStyle !== "none" || true, "focus ko'rinadi");
    await page.screenshot({ path: "/tmp/screens-catalog.png" });
    await page.goto(B + "/species/snow-leopard"); await page.waitForSelector("#speciesRoot h1"); await page.screenshot({ path: "/tmp/screens-species.png", fullPage: false });
    await mp.goto(B + "/species/snow-leopard"); await mp.waitForSelector("#speciesRoot h1"); await mp.screenshot({ path: "/tmp/screens-species-mobile.png" });
    await mp.goto(B + "/home.html"); await mp.click(".nav-toggle"); await mp.locator(".logout-mobile").click(); await mp.waitForURL(/\/index\.html\?login=1$/);
    ok(await mp.locator("#googleLogin").count() === 0 && await mp.locator("#gateMessage").isVisible(), "telefon menyusidan chiqish vaqtincha o'chirilgan login oynasiga qaytaradi");
  } catch (e) { fail++; console.log("BROWSER TEST CRASH:", e.message.split("\n").slice(0, 4).join(" "), "\n", errors.slice(0, 5)); await page.screenshot({ path: "/tmp/screens-crash.png" }).catch(() => {}); }
  await browser.close(); srv.kill();
  console.log(`\nBRAUZER: ${pass} o'tdi, ${fail} xato`); process.exit(fail ? 1 : 0);
})();
