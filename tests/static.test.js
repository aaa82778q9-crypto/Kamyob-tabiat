// Statik tekshiruv: takroriy ID, buzilgan ichki havolalar/rasm/skript, JS sintaksisi, 3 til to'liqligi.
const fs = require("fs"), path = require("path"), { execSync } = require("child_process");
const ROOT = path.resolve(__dirname, ".."), FRONTEND = path.join(ROOT, "frontend"), BACKEND = path.join(ROOT, "backend"); let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log("  ✗", m); } };
const routes = new Set(["/", "/home.html", "/species", "/map", "/protected-areas", "/articles", "/statistics", "/education", "/favorites", "/compare", "/search", "/contact.html", "/image-credits.html", "/index.html", "/auth/google", "/animals", "/birds", "/plants", "/underwater", "/fish", "/reptiles", "/amphibians", "/insects", "/fungi", "/nature.html", "/animals.html", "/birds.html", "/underwater.html", "/admin.html", "/manifest.json", "/sw.js", "/robots.txt", "/sitemap.xml"]);
const files = [...fs.readdirSync(FRONTEND).filter((f) => f.endsWith(".html")), ...fs.readdirSync(path.join(FRONTEND, "pages")).map((f) => "pages/" + f)];
let header = fs.readFileSync(path.join(FRONTEND, "pages/_header.html"), "utf8"), footer = fs.readFileSync(path.join(FRONTEND, "pages/_footer.html"), "utf8");
for (const f of files) {
  if (f.endsWith("_header.html") || f.endsWith("_footer.html")) continue;
  let html = fs.readFileSync(path.join(FRONTEND, f), "utf8").replace("{{HEADER}}", header).replace("{{FOOTER}}", footer);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]); const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  ok(!dup.length, `${f}: takroriy ID yo'q ${dup.join(",")}`);
  for (const m of html.matchAll(/(?:href|src)="([^"#?{][^"]*)"/g)) {
    let u = m[1]; if (/^(https?:|mailto:|tel:|data:|javascript:)/.test(u) || u.includes("${")) continue;
    const p = u.split("?")[0].split("#")[0]; const abs = p.startsWith("/") ? p : "/" + p.replace(/^\.\//, "");
    if (/^\/api\//.test(abs)) continue;
    if (/^\/species\/|^\/protected-areas\/|^\/articles\//.test(abs)) continue;
    const exists = routes.has(abs) || fs.existsSync(path.join(FRONTEND, abs.slice(1))) || fs.existsSync(path.join(ROOT, abs.slice(1)));
    ok(exists, `${f}: havola/fayl topilmadi → ${u}`);
  }
  ok(/<meta name="viewport"/.test(html), `${f}: viewport meta`);
  for (const m of html.matchAll(/<img\b[^>]*>/g)) if (!/\salt=/.test(m[0])) ok(false, `${f}: <img> alt yo'q: ${m[0].slice(0, 60)}`);
  for (const m of html.matchAll(/data-tr-uz="[^"]*"([^>]*)>/g)) { ok(/data-tr-ru=/.test(m[0]) && /data-tr-en=/.test(m[0]), `${f}: data-tr-ru/en yo'q → ${m[0].slice(0, 70)}`); }
}
const speciesSeed = JSON.parse(fs.readFileSync(path.join(BACKEND, "db/seed-species.json"), "utf8"));
const imageCredits = JSON.parse(fs.readFileSync(path.join(FRONTEND, "img/animal-image-credits.json"), "utf8"));
const creditedIds = new Set();
ok(speciesSeed.length === 131 && speciesSeed.every((item) => !!item.image && fs.existsSync(path.join(FRONTEND, "img", item.image))), "131 ta katalog turining har biriga mavjud rasm biriktirilgan");
for (const credit of imageCredits.images) {
  const species = speciesSeed.find((item) => item.id === credit.speciesId);
  ok(!!species && species.image === credit.image, `rasm seed yozuvi bilan mos: ${credit.speciesId}`);
  ok(fs.existsSync(path.join(FRONTEND, "img", credit.image)), `katalog rasmi fayli mavjud: ${credit.image}`);
  ok(credit.sourceUrl.startsWith("https://commons.wikimedia.org/wiki/File:") && !!credit.author && !!credit.license && !!credit.licenseUrl, `rasm litsenziyasi va muallifi bor: ${credit.speciesId}`);
  creditedIds.add(credit.speciesId);
}
ok(speciesSeed.every((item) => item.image), "rasmsiz katalog turi qolmagan");
ok(imageCredits.unavailable.length === 0, "rasmi yetishmaydigan turlar qolmagan");
ok(imageCredits.images.length === 81 && creditedIds.size === imageCredits.images.length, "81 ta Commons rasmining manbasi va litsenziyasi qayd etilgan");
for (const f of fs.readdirSync(path.join(FRONTEND, "js"))) { try { execSync(`node --check "${path.join(FRONTEND, "js", f)}"`, { stdio: "pipe" }); ok(true); } catch (e) { ok(false, `frontend/js/${f} sintaksis xatosi`); } }
for (const d of ["platform", "db", "scripts"]) for (const f of fs.readdirSync(path.join(BACKEND, d))) if (f.endsWith(".js")) { try { execSync(`node --check "${path.join(BACKEND, d, f)}"`, { stdio: "pipe" }); ok(true); } catch (e) { ok(false, `backend/${d}/${f} sintaksis xatosi`); } }
try { execSync(`node --check "${path.join(BACKEND, "server.js")}"`, { stdio: "pipe" }); ok(true, "backend/server.js sintaksisi"); } catch (e) { ok(false, "backend/server.js sintaksis xatosi"); }
// platform.js tarjimalari: uz/ru/en kalit to'plami bir xil
const src = fs.readFileSync(path.join(FRONTEND, "js/platform.js"), "utf8"); const block = src.slice(src.indexOf("var P = {"), src.indexOf("var t = function"));
const P = eval("(" + block.slice(block.indexOf("{"), block.lastIndexOf("}") + 1) + ")"); const keys = (o) => Object.keys(o).sort().join(",");
ok(keys(P.uz) === keys(P.ru) && keys(P.uz) === keys(P.en), "platform.js: UZ/RU/EN kalitlari bir xil " + ["uz", "ru", "en"].map((l) => Object.keys(P.uz).filter((k) => !(k in P[l])).join("|")).join(";"));
for (const l of ["ru", "en"]) { const empty = Object.keys(P[l]).filter((k) => P[l][k] === "" && P.uz[k] !== ""); ok(!empty.length, `${l}: bo'sh tarjima ${empty}`); }
// DB sxema: har bir CREATE TABLE, FK va indekslar mavjudligi
const sql = fs.readFileSync(path.join(BACKEND, "db/schema.sql"), "utf8");
for (const t of ["users", "species", "species_translations", "species_images", "species_sources", "categories", "red_book_statuses", "iucn_statuses", "protected_areas", "protected_area_species", "articles", "article_categories", "sources", "regions", "favorites", "comparisons", "donations", "audit_logs"]) ok(new RegExp(`(CREATE TABLE IF NOT EXISTS ${t}\\b|ALTER TABLE ${t}\\b)`).test(sql), `schema.sql: ${t} jadvali`);
ok((sql.match(/CREATE (UNIQUE )?INDEX/g) || []).length >= 15, "schema.sql: indekslar");
ok((sql.match(/REFERENCES/g) || []).length >= 20, "schema.sql: foreign key'lar");
// qavslar muvozanati (SQL sintaksisi uchun sodda tekshiruv)
ok((sql.match(/\(/g) || []).length === (sql.match(/\)/g) || []).length, "schema.sql: qavslar muvozanati");
const aiSql = fs.readFileSync(path.join(BACKEND, "db/migrations/002_ai_admin.sql"), "utf8");
for (const t of ["species_candidates", "ai_research_runs", "ai_research_sources", "admin_approvals", "notifications", "activity_logs", "ai_research_config", "schema_migrations"])
  ok(new RegExp(`CREATE TABLE IF NOT EXISTS ${t}\\b`).test(aiSql), `002_ai_admin.sql: ${t} jadvali`);
ok(/UNIQUE \(scientific_name_norm\)/.test(aiSql), "AI migration: normalized scientific name deduplication");
ok(/identifiers JSONB/.test(aiSql) && /synonyms JSONB/.test(aiSql) && /species_candidates_gbif_id_uq/.test(aiSql), "AI migration: taxonomic identifiers and synonym indexes");
ok(/ADD COLUMN IF NOT EXISTS is_public BOOLEAN NOT NULL DEFAULT TRUE/.test(aiSql), "AI migration: existing public species remain public by default");
ok(/status TEXT NOT NULL DEFAULT 'pending' CHECK \(status IN \('pending','approved','rejected','archived'\)\)/.test(aiSql), "AI migration: candidate review states");
console.log(`\nSTATIK: ${n - bad} o'tdi, ${bad} xato`); process.exit(bad ? 1 : 0);
