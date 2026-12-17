// PostgreSQL yo'li uchun "spy" testi. Haqiqiy PostgreSQL yo'q, shuning uchun soxta Pool:
//  • har bir so'rovda $N joylashtirgichlari va params soni mos kelishini,
//  • INSERT'da ustunlar soni = qiymatlar soniga tengligini,
//  • SELECT'lardagi jadval/ustun nomlari db/schema.sql da borligini tekshiradi,
//  • buildPg() ni schema bo'yicha tuzilgan qatorlar bilan ishlatib, dataset to'g'ri yig'ilishini tekshiradi.
// Bu SQL semantikasini (JOIN, ON CONFLICT...) isbotlamaydi — faqat JS↔SQL moslik xatolarini ushlaydi.
const fs = require("fs"), path = require("path");
const ROOT = path.resolve(__dirname, ".."), DB_ROOT = path.join(ROOT, "backend", "db"); let bad = 0, n = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log("  ✗", m, x || ""); } };
const schema = fs.readFileSync(path.join(DB_ROOT, "schema.sql"), "utf8");

// schema'dan jadval -> ustunlar (CREATE TABLE + ALTER TABLE ... ADD COLUMN)
const TABLES = {};
function splitTop0(str) { const out = []; let d = 0, cur = ""; for (const ch of str) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { out.push(cur); cur = ""; } else cur += ch; } if (cur.trim()) out.push(cur); return out.map((x) => x.trim()); }
for (const m of schema.matchAll(/CREATE TABLE IF NOT EXISTS (\w+) \(([\s\S]*?)\n\);/g)) {
  const body = m[2].split("\n").map((l) => l.replace(/--.*$/, "")).join("\n"); const cols = [];
  for (const part of splitTop0(body)) { const c = /^(\w+)\s+\S/.exec(part); if (c && !/^(PRIMARY|UNIQUE|CHECK|FOREIGN|CONSTRAINT)$/i.test(c[1])) cols.push(c[1]); }
  TABLES[m[1]] = new Set(cols);
}
TABLES.species = new Set(["id", "category", "image", "video", "aliases", "lat", "lng", "name_uz", "name_ru", "name_en", "status_uz", "status_ru", "status_en", "description_uz", "description_ru", "description_en"]); // eski jadval (server.js)
for (const m of schema.matchAll(/ALTER TABLE species\s+([\s\S]*?);/g)) for (const c of m[1].matchAll(/ADD COLUMN IF NOT EXISTS (\w+)/g)) TABLES.species.add(c[1]);
const aiMigration = fs.readFileSync(path.join(DB_ROOT, "migrations/002_ai_admin.sql"), "utf8");
for (const c of aiMigration.matchAll(/ALTER TABLE species\s+ADD COLUMN IF NOT EXISTS (\w+)/g)) TABLES.species.add(c[1]);
ok(Object.keys(TABLES).length >= 20, "schema jadvallari o'qildi", Object.keys(TABLES).length);

const calls = [];
function checkSql(sql, params) {
  const maxN = Math.max(0, ...[...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
  const used = new Set([...sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1])));
  const problems = [];
  if (maxN !== (params || []).length) problems.push(`$${maxN} ishlatilgan, params=${(params || []).length}`);
  for (let i = 1; i <= maxN; i++) if (!used.has(i)) problems.push(`$${i} ishlatilmagan`);
  const ins = /INSERT INTO (\w+)\s*\(([^)]*)\)\s*VALUES\s*\(([\s\S]*?)\)(?:\s*ON CONFLICT|\s*RETURNING|\s*$)/i.exec(sql);
  if (ins) {
    const cols = ins[2].split(",").map((x) => x.trim()).filter(Boolean), vals = splitTop(ins[3]);
    if (cols.length !== vals.length) problems.push(`INSERT ${ins[1]}: ${cols.length} ustun, ${vals.length} qiymat`);
    if (TABLES[ins[1]]) for (const c of cols) if (!TABLES[ins[1]].has(c)) problems.push(`INSERT ${ins[1]}: '${c}' ustuni sxemada yo'q`);
  }
  const upd = /UPDATE (\w+) SET ([\s\S]*?) WHERE/i.exec(sql);
  if (upd && TABLES[upd[1]]) for (const part of splitTop(upd[2])) { const c = /^\s*(\w+)\s*=/.exec(part); if (c && !TABLES[upd[1]].has(c[1])) problems.push(`UPDATE ${upd[1]}: '${c[1]}' ustuni sxemada yo'q`); }
  const frm = /(?:FROM|INTO|UPDATE)\s+(\w+)/i.exec(sql); if (frm && !TABLES[frm[1]] && !/^(information_schema|pg_)/.test(frm[1]) && !["generate_series"].includes(frm[1])) problems.push(`noma'lum jadval: ${frm[1]}`);
  return problems;
}
function splitTop(str) { const out = []; let d = 0, cur = ""; for (const ch of str) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && d === 0) { out.push(cur); cur = ""; } else cur += ch; } if (cur.trim()) out.push(cur); return out.map((x) => x.trim()); }

// ---- fixtures: sxemaga mos qatorlar ----
const iso = new Date().toISOString();
const DB = {
  species: [{ id: 1, category: "animals", image: "a.jpg", video: "", aliases: "irbis", lat: 41.1, lng: 69.2, name_uz: "Qor qoplon", name_ru: "Снежный барс", name_en: "Snow Leopard", status_uz: "Zaif", status_ru: "", status_en: "Vulnerable", description_uz: "Tavsif", description_ru: "", description_en: "Desc",
    slug: "snow-leopard", scientific_name: "Panthera uncia", synonyms: "Uncia uncia, irbis", category_id: 1, subcategory: "", red_book_code: 2, red_book_ref: "", iucn_code: "VU", population: "~4000", population_trend: "decreasing", is_uzbekistan: true, country: "UZ", region_id: 13, province: "", altitude: "", size: "", weight: "", lifespan: "", audio: "", last_observed: "2024-05-01", is_featured: true, international_protection: "CITES I", created_at: iso, updated_at: iso },
  { id: 2, category: "birds", image: "", video: "", aliases: "", lat: null, lng: null, name_uz: "Qush", name_ru: "", name_en: "Bird", status_uz: "", status_ru: "", status_en: "", description_uz: "", description_ru: "", description_en: "", slug: null, scientific_name: "", synonyms: "", category_id: 2, subcategory: "", red_book_code: null, red_book_ref: "", iucn_code: null, population: "", population_trend: "", is_uzbekistan: false, country: "", region_id: null, province: "", altitude: "", size: "", weight: "", lifespan: "", audio: "", last_observed: null, is_featured: false, international_protection: "", created_at: iso, updated_at: iso }],
  species_translations: [{ species_id: 1, lang: "en", common_name: "Snow leopard", description: "Big cat", habitat: "Mountains", distribution: "", diet: "", reproduction: "", threats: "Poaching", conservation: "", ecological_role: "", status_text: "VU" }],
  species_images: [{ species_id: 1, url: "/img/x.jpg" }], species_sources: [{ species_id: 1, source_id: 1 }], regions: [{ id: 13, slug: "toshkent-viloyati", name_uz: "Toshkent", name_ru: "", name_en: "" }],
  categories: [{ id: 1, slug: "animals", name_uz: "Hayvonlar", name_ru: "Животные", name_en: "Animals" }, { id: 2, slug: "birds", name_uz: "Qushlar", name_ru: "Птицы", name_en: "Birds" }],
  sources: [{ id: 1, title: "IUCN", organization: "IUCN", url: "https://iucnredlist.org", year: 2024, type: "iucn" }],
  protected_areas: [{ id: 1, slug: "zarafshan", type: "state_reserve", region_id: 13, province: "", area_ha: 100, established_year: 1975, protection_level: "", latitude: 39.6, longitude: 66.9, address: "", visiting_hours: "", image: "", gallery: [] }],
  protected_area_translations: [{ protected_area_id: 1, lang: "uz", name: "Zarafshon", description: "", flora: "", fauna: "" }], protected_area_species: [{ protected_area_id: 1, species_id: 1 }], protected_area_sources: [{ protected_area_id: 1, source_id: 1 }],
  articles: [{ id: 1, slug: "a", category_slug: "news", image: "", author: "A", tags: ["x"], source_id: null, is_published: true, publication_date: "2025-01-02" }], article_translations: [{ article_id: 1, lang: "uz", title: "Sarlavha", excerpt: "", content: "" }],
  article_categories: [{ id: 1, slug: "news", name_uz: "Yangiliklar", name_ru: "", name_en: "" }], red_book_statuses: [{ code: 1, name_uz: "Yo'qolayotgan", name_ru: "", name_en: "Endangered", desc_uz: "", desc_ru: "", desc_en: "" }], iucn_statuses: [{ code: "VU", name_uz: "Zaif", name_ru: "", name_en: "Vulnerable" }]
};
function fakeQuery(sql, params = []) {
  calls.push({ sql, params }); const problems = checkSql(sql, params);
  if (problems.length) ok(false, "SQL tekshiruvi: " + sql.replace(/\s+/g, " ").slice(0, 90), problems.join("; "));
  else ok(true, "SQL: " + sql.replace(/\s+/g, " ").slice(0, 70));
  const t = /SELECT[\s\S]*?FROM\s+(\w+)/i.exec(sql);
  if (/^\s*(BEGIN|COMMIT|ROLLBACK)/i.test(sql)) return Promise.resolve({ rows: [], rowCount: 0 });
  if (/COALESCE\(MAX\(id\),0\)\+1/i.test(sql)) return Promise.resolve({ rows: [{ n: 3 }] });
  if (/FROM articles a LEFT JOIN/i.test(sql)) return Promise.resolve({ rows: DB.articles });
  if (/SELECT id FROM (categories|regions|article_categories)/i.test(sql)) return Promise.resolve({ rows: [{ id: 1 }] });
  if (/RETURNING id/i.test(sql)) return Promise.resolve({ rows: [{ id: 9 }] });
  if (t && DB[t[1]]) return Promise.resolve({ rows: DB[t[1]], rowCount: DB[t[1]].length });
  return Promise.resolve({ rows: [], rowCount: 1 });
}
const pool = { query: fakeQuery, connect: async () => ({ query: fakeQuery, release() {} }) };

(async () => {
  const { createDataset } = require("../backend/platform/dataset"); const { createWrites } = require("../backend/platform/writes"); const Q = require("../backend/platform/query");
  const ctx = { dataDir: path.join(require("os").tmpdir(), "kt-spy"), pool: () => pool, dbReady: () => true, getLegacyList: async () => [], upsertLegacy: async () => {}, deleteLegacy: async () => {}, refreshLegacy() {} };
  const ds = createDataset(ctx), writes = createWrites(ctx, ds);
  // 1) o'qish: buildPg
  const d = await ds.get();
  ok(d.species.length === 2 && d.byId.get(1).slug === "snow-leopard" && d.byId.get(2).slug === "bird", "buildPg: turlar, slug (bo'sh bo'lsa nomdan)", d.species.map((s) => s.slug).join());
  const s1 = d.byId.get(1); ok(s1.scientific_name === "Panthera uncia" && s1.red_book_code === 2 && s1.iucn_code === "VU" && s1.region === "toshkent-viloyati" && s1.source_ids[0] === 1 && s1.gallery[0] === "/img/x.jpg" && s1.international_protection === "CITES I" && s1.synonyms.length === 2 && s1.text.threats.en === "Poaching" && s1.last_observed === "2024-05-01", "buildPg: ustunlar to'g'ri xaritalandi");
  ok(d.areas.length === 1 && d.areas[0].species_ids[0] === 1 && d.areas[0].region === "toshkent-viloyati" && d.areas[0].names.uz === "Zarafshon", "buildPg: muhofaza hududi");
  ok(d.articles.length === 1 && d.articles[0].title.uz === "Sarlavha" && d.articles[0].category === "news", "buildPg: maqola");
  ok(d.rbBy.get(1).name.en === "Endangered" && d.iucnBy.get("VU").name.en === "Vulnerable" && d.catBy.get("animals").name.uz === "Hayvonlar", "buildPg: lug'at tarjimalari (bazadan)");
  const st = Q.statistics(d, "uz"); ok(st.totals.species === 2 && st.totals.red_book_species === 1, "statistika buildPg ma'lumotida");
  // 2) yozish: har bir yozuv yo'li
  const base = { category: "animals", names: { uz: "Yangi", ru: "", en: "New" }, scientific_name: "Nova species", text: { description: { uz: "T", ru: "", en: "" } }, region: "toshkent-viloyati", lat: 41, lng: 69, source_ids: [1], gallery: ["/img/y.jpg"], is_uzbekistan: true, international_protection: "CITES II" };
  await writes.saveSpecies(base); await writes.saveSpecies(base, 1);
  await writes.deleteSpecies(1);
  await writes.saveSource({ title: "X", type: "paper" }); await writes.saveSource({ title: "Y", type: "paper" }, 1); await writes.deleteSource(1);
  await writes.saveArea({ type: "national_park", names: { uz: "Park" }, region: "toshkent-viloyati", species_ids: [1], source_ids: [1], lat: 1, lng: 2, gallery: [] }); await writes.saveArea({ type: "national_park", names: { uz: "Park" } }, 1); await writes.deleteArea(1);
  await writes.saveArticle({ title: { uz: "T" }, content: { uz: "C" }, category: "news", tags: "a,b", is_published: true }); await writes.saveArticle({ title: { uz: "T" } }, 1); await writes.deleteArticle(1);
  await writes.saveLookup("redBook", 1, { names: { uz: "a" }, desc: { uz: "b" } }); await writes.saveLookup("iucn", "VU", { names: { uz: "a" } }); await writes.saveLookup("regions", "toshkent-viloyati", { names: { uz: "a" } }); await writes.saveLookup("articleCategories", "news", { names: { uz: "a" } }); await writes.saveCategory("animals", { uz: "a" });
  await writes.audit("a@b.uz", "create", "species", 1, {}, "127.0.0.1"); await writes.listAudit(10);
  const acc = require("../backend/platform/accounts").createAccounts({ pool: () => pool, dbReady: () => true, dataDir: ctx.dataDir });
  await acc.getUserHash("a@b.uz"); await acc.createUser("a@b.uz", "h"); await acc.touchLogin("a@b.uz"); await acc.putDonation("o1", { amount: 5000, status: "pending", created: iso }); await acc.getDonation("o1"); await acc.listDonations();
  await acc.saveSession("hash", { email: "a@b.uz", created: Date.now() }, 86400000); await acc.deleteSession("hash"); await acc.lookupSession("hash"); await acc.loadSessions(86400000); await acc.migrateFiles();
  ok(calls.length > 60, "ko'p SQL yo'llari bajarildi", calls.length);
  ok(calls.some((c) => /INSERT INTO species \(/.test(c.sql) && c.params.length === 38), "species INSERT: 38 parametr");
  console.log(`\nPG-SPY: ${n - bad} o'tdi, ${bad} xato`); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log("CRASH:", e.stack); process.exit(1); });
