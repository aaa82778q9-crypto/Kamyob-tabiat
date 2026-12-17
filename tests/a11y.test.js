// Qulaylik (accessibility) tekshiruvi: nom/label, alt, h1, lang, kontrast (WCAG AA), klaviatura fokusi — qora va yorug' temada.
const { chromium } = require("playwright");
const { spawn } = require("child_process"); const fs = require("fs"), path = require("path"), os = require("os");
const ROOT = path.resolve(__dirname, ".."), TMP = fs.mkdtempSync(path.join(os.tmpdir(), "kta-")), APP = path.join(TMP, "app");
fs.cpSync(ROOT, APP, { recursive: true, filter: (source) => source !== path.join(ROOT, "node_modules") });
for (const file of ["data/content.json", "data/users.json", "data/sessions.json", ".env"]) fs.rmSync(path.join(APP, file), { recursive: true, force: true });
const PORT = 3700 + Math.floor(Math.random() * 90), B = `http://127.0.0.1:${PORT}`; const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0, n = 0; const ok = (c, m, x) => { n++; if (!c) { bad++; console.log("  ✗", m, x || ""); } };
(async () => {
  const srv = spawn("node", ["server.js"], { cwd: APP, env: { ...process.env, PORT: String(PORT), NODE_PATH: path.join(APP, "tests/stubs/node_modules"), DATABASE_URL: "", AI_PROVIDER: "gemini", GEMINI_API_KEY: "", OPENAI_API_KEY: "", OLLAMA_URL: "http://127.0.0.1:1", PUBLIC_SITE: "1", RATE_LIMIT_API: "100000", GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", GOOGLE_REDIRECT_URI: "" } });
  for (let i = 0; i < 40; i++) { try { await fetch(B + "/index.html"); break; } catch (_) { await sleep(150); } }
  const browser = await chromium.launch(); const ctx = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 900 } });
  await ctx.route(/unpkg\.com/, (r) => r.abort()); await ctx.route(/googleapis|gstatic|googletagmanager|yandex|openstreetmap/, (r) => r.abort());
  const page = await ctx.newPage();
  const pages = ["/home.html", "/species", "/species/snow-leopard", "/map", "/protected-areas", "/articles", "/statistics", "/education", "/compare?ids=5,6", "/favorites", "/search?q=panda", "/animals.html"];
  for (const theme of ["dark", "light"]) {
    for (const p of pages) {
      await page.goto(B + p); await page.evaluate((t) => { localStorage.setItem("kt_theme", t); document.body.classList.toggle("light-mode", t === "light"); }, theme); await page.waitForTimeout(1300);
      const r = await page.evaluate(() => {
        const out = { noName: [], noAlt: [], h1: document.querySelectorAll("h1").length, lang: document.documentElement.lang, low: [] };
        const name = (e) => (e.getAttribute("aria-label") || e.getAttribute("aria-labelledby") || e.title || (e.id && document.querySelector(`label[for="${e.id}"]`)) || e.closest("label") || (e.textContent || "").trim() || e.value);
        document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea").forEach((e) => { const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || e.closest("[hidden]")) return; if (!name(e) && !(e.tagName === "A" && e.querySelector("img[alt]:not([alt=''])"))) out.noName.push(e.outerHTML.slice(0, 90)); });
        document.querySelectorAll("img").forEach((i) => { if (!i.hasAttribute("alt")) out.noAlt.push(i.src.slice(-40)); });
        const lum = (c) => { const a = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2]; };
        const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const v = m[1].split(",").map((x) => parseFloat(x)); return { c: v.slice(0, 3), a: v.length > 3 ? v[3] : 1 }; };
        const bgOf = (el) => { const layers = []; let e = el, base = [255, 255, 255]; while (e) { const cs = getComputedStyle(e); if (cs.backgroundImage !== "none") return null; const b = parse(cs.backgroundColor); if (b && b.a > 0) { layers.push(b); if (b.a > 0.95) { base = b.c; layers.pop(); break; } } e = e.parentElement; } let c = base; for (let i = layers.length - 1; i >= 0; i--) c = layers[i].c.map((v, k) => v * layers[i].a + c[k] * (1 - layers[i].a)); return c; };
        const seen = new Set();
        document.querySelectorAll("p,span,a,h1,h2,h3,h4,li,label,small,strong,button,td,th,div,em,b").forEach((el) => {
          const own = [...el.childNodes].filter((c) => c.nodeType === 3 && c.textContent.trim().length > 1); if (!own.length) return;
          const cs = getComputedStyle(el); if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity) < 0.5) return; const rect = el.getBoundingClientRect(); if (rect.width < 2 || rect.height < 2 || rect.bottom < 0 || rect.right <= 0 || rect.left >= innerWidth) return;
          if (el.closest(".sp-hero-bg,.hero,.hero-media,.cube-wrap,.leaflet-container,[aria-hidden=true],.sp-media")) return;
          const fg = parse(cs.color); if (!fg) return; const bg = bgOf(el); if (!bg) return;
          const f = fg.c.map((v, i) => v * fg.a + bg[i] * (1 - fg.a)); const L1 = lum(f), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
          const size = parseFloat(cs.fontSize), bold = parseInt(cs.fontWeight, 10) >= 700; const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5;
          const key = el.className + cs.color + cs.fontSize; if (ratio < need && !seen.has(key)) { seen.add(key); out.low.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 30)} "${own[0].textContent.trim().slice(0, 25)}" ${ratio.toFixed(2)}<${need}`); }
        });
        return out;
      });
      const tag = `[${theme}] ${p}`;
      ok(!r.noName.length, `${tag}: nomsiz boshqaruv elementlari`, r.noName.slice(0, 3).join(" | ")); ok(!r.noAlt.length, `${tag}: alt yo'q`, r.noAlt.join()); ok(r.h1 === 1, `${tag}: aynan bitta h1`, r.h1); ok(!!r.lang, `${tag}: html lang`);
      ok(r.low.length === 0, `${tag}: past kontrast`, r.low.slice(0, 4).join(" | "));
    }
  }
  // klaviatura: skip-link va tab tartibi
  await page.goto(B + "/species"); await page.waitForSelector(".sp-card"); await page.keyboard.press("Tab"); ok(await page.evaluate(() => document.activeElement.classList.contains("skip-link")), "birinchi Tab — 'asosiy kontentga o'tish'");
  await page.keyboard.press("Enter"); ok(await page.evaluate(() => location.hash === "#main"), "skip-link #main ga o'tadi");
  const fo = await page.evaluate(() => { const b = document.querySelector(".sp-card h3 a"); b.focus(); const cs = getComputedStyle(b); return cs.outlineStyle + " " + cs.outlineWidth; }); ok(!/^none/.test(fo), "fokus ko'rinadi (outline)", fo);
  await page.keyboard.press("Escape");
  console.log(`\nA11Y: ${n - bad} o'tdi, ${bad} xato`); await browser.close(); srv.kill(); process.exit(bad ? 1 : 0);
})();
