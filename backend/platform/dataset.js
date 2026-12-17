// Kamyob Tabiat — ma'lumot qatlami.
// PostgreSQL ulangan bo'lsa: barcha ma'lumot bazadan o'qiladi/yoziladi (30 soniyalik kesh, yozilganda tozalanadi).
// Baza yo'q bo'lsa: eski xotiradagi turlar + data/content.json (faqat shu loyiha uchun lokal rejim).
const fs = require("fs");
const path = require("path");
const { CATEGORIES, RED_BOOK, IUCN, REGIONS, ARTICLE_CATEGORIES } = require("../db/migrate");
const { TAXONOMY, UZ_LEGACY_IDS, legacyIucn, BASE_SOURCES, BASE_AREAS } = require("../db/taxonomy");
const { slugify, ApiError } = require("./lib");
const enrichment = require("../db/enrichment");

const L3 = (uz, ru, en) => ({ uz: uz || "", ru: ru || "", en: en || "" });
const TEXT_KEYS = ["description", "habitat", "distribution", "diet", "reproduction", "threats", "conservation", "ecological_role"];
const SCALARS = ["subcategory", "red_book_ref", "population", "population_trend", "country", "province", "altitude", "size", "weight", "lifespan", "audio", "last_observed", "international_protection"];
const AREA_TYPES = ["state_reserve", "national_park", "biosphere_reserve", "zakaznik", "natural_monument", "other"];
const SOURCE_TYPES = ["red_book", "iucn", "paper", "book", "database", "government", "website", "other"];
const TRENDS = ["", "increasing", "stable", "decreasing", "unknown"];

function imageUrl(v) {
  if (!v) return null;
  if (/^(https?:)?\/\//.test(v) || v.startsWith("/")) return v;
  return "/img/" + encodeURIComponent(v);
}

function createDataset(ctx) {
  const contentFile = path.join(ctx.dataDir, "content.json");
  let cache = null, cacheAt = 0, building = null;
  let content = null; // faqat lokal rejim

  // ---------------- lokal (bazasiz) kontent ----------------
  function loadContent() {
    if (content) return content;
    try { content = JSON.parse(fs.readFileSync(contentFile, "utf8")); } catch { content = null; }
    if (!content) {
      content = { ext: {}, sources: [], areas: [], articles: [], favorites: {}, comparisons: [], audit: [], categories: {}, seq: { source: 1, area: 1, article: 1 } };
      BASE_SOURCES.forEach((b) => content.sources.push({ id: content.seq.source++, ...b }));
      BASE_AREAS.forEach((a) => content.areas.push({
        id: content.seq.area++, slug: a.slug, type: a.type, region: a.region, area_ha: null, established_year: null, protection_level: "",
        lat: null, lng: null, address: "", visiting_hours: "", image: "", gallery: [], names: L3(a.uz, a.ru, a.en),
        description: L3(), flora: L3(), fauna: L3(), species_ids: [], source_ids: []
      }));
      saveContent();
    }
    syncEnrichment(content);
    return content;
  }
  // v7: yangi turlarning manbalari katalogga qo'shiladi va turga bog'lanadi (faqat yetishmaganlari; idempotent)
  function syncEnrichment(c) {
    if (c._enrichV7) return;
    let changed = false;
    const idByUrl = new Map(c.sources.map((s) => [s.url, s.id]));
    const rbBase = c.sources.find((s) => s.title === enrichment.RB_BASE_TITLE);
    for (const s of enrichment.allSources()) if (!idByUrl.has(s.url)) { const id = c.seq.source++; c.sources.push({ id, ...s }); idByUrl.set(s.url, id); changed = true; }
    for (const idStr of Object.keys(enrichment.ENRICH)) {
      const id = Number(idStr);
      const e = c.ext[id] = c.ext[id] || {};
      if (e.source_ids === undefined) {
        e.source_ids = enrichment.sourcesFor(id).map((s) => (s.rbBase ? rbBase && rbBase.id : idByUrl.get(s.url))).filter((x) => x != null);
        changed = true;
      }
    }
    c._enrichV7 = true;
    if (changed) saveContent();
  }
  let saveTimer = null;
  function saveContent() {
    if (!content || ctx.pool()) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { fs.mkdirSync(ctx.dataDir, { recursive: true }); fs.writeFileSync(contentFile, JSON.stringify(content, null, 1)); }
      catch (e) { console.error("content.json saqlanmadi:", e.message); }
    }, 150);
  }
  function flushNow() { clearTimeout(saveTimer); if (content && !ctx.pool()) { try { fs.mkdirSync(ctx.dataDir, { recursive: true }); fs.writeFileSync(contentFile, JSON.stringify(content, null, 1)); } catch (_) {} } }

  // ---------------- lug'atlar ----------------
  // ov: { categories:{slug:L3}, redBook:{code:{name,desc}}, iucn:{code:L3}, regions:{slug:L3}, articleCategories:{slug:L3} } — admin tarjimalari
  function baseLookups(ov = {}) {
    const cat = ov.categories || {}, rb = ov.redBook || {}, iu = ov.iucn || {}, rg = ov.regions || {}, ac = ov.articleCategories || {};
    const categories = CATEGORIES.map(([slug, uz, ru, en, order]) => ({ slug, name: cat[slug] || L3(uz, ru, en), order }));
    const redBook = RED_BOOK.map(([code, color, icon, uz, ru, en, du, dr, de]) => ({ code, color, icon, name: (rb[code] && rb[code].name) || L3(uz, ru, en), desc: (rb[code] && rb[code].desc) || L3(du, dr, de) }));
    const iucn = IUCN.map(([code, color, order, uz, ru, en]) => ({ code, color, order, name: iu[code] || L3(uz, ru, en) }));
    const regions = REGIONS.map(([slug, uz, ru, en, lat, lng], i) => ({ id: i + 1, slug, country: "UZ", name: rg[slug] || L3(uz, ru, en), lat, lng }));
    const articleCategories = ARTICLE_CATEGORIES.map(([slug, uz, ru, en]) => ({ slug, name: ac[slug] || L3(uz, ru, en) }));
    return { categories, redBook, iucn, regions, articleCategories };
  }

  // ---------------- turlarni normallashtirish ----------------
  function normSpecies(raw) {
    const names = raw.names, text = raw.text || {};
    const sp = {
      id: raw.id, slug: raw.slug, category: raw.category, subcategory: raw.subcategory || "",
      names, scientific_name: raw.scientific_name || "", synonyms: raw.synonyms || [], aliases: raw.aliases || "",
      status_text: raw.status_text || L3(), text: {},
      red_book_code: raw.red_book_code == null ? null : Number(raw.red_book_code), red_book_ref: raw.red_book_ref || "",
      iucn_code: raw.iucn_code || null, population: raw.population || "", population_trend: raw.population_trend || "",
      is_uzbekistan: !!raw.is_uzbekistan, country: raw.country || "", region: raw.region || null, province: raw.province || "",
      lat: raw.lat == null ? null : Number(raw.lat), lng: raw.lng == null ? null : Number(raw.lng),
      international_protection: raw.international_protection || "", altitude: raw.altitude || "", size: raw.size || "", weight: raw.weight || "", lifespan: raw.lifespan || "",
      image: raw.image || "", gallery: raw.gallery || [], video: raw.video || "", audio: raw.audio || "",
      last_observed: raw.last_observed || null, is_featured: !!raw.is_featured, source_ids: raw.source_ids || [],
      created_at: raw.created_at || null, updated_at: raw.updated_at || null
    };
    for (const k of TEXT_KEYS) sp.text[k] = text[k] || L3();
    return sp;
  }

  // ---------------- lokal rejimda yig'ish ----------------
  async function buildLocal() {
    const c = loadContent();
    const legacy = await ctx.getLegacyList();
    const species = legacy.map((s) => {
      const e = { ...enrichment.extDefaults(s.id), ...(c.ext[s.id] || {}) };
      const tax = TAXONOMY[s.id];
      return normSpecies({
        id: s.id, slug: e.slug || slugify(s.name.en) || `species-${s.id}`, category: s.category,
        subcategory: e.subcategory, names: s.name, aliases: s.aliases, status_text: s.status,
        scientific_name: e.scientific_name || (tax ? tax[0] : ""),
        synonyms: e.synonyms || (tax && tax[1]) || [],
        text: { ...(e.text || {}), description: s.description },
        red_book_code: e.red_book_code, red_book_ref: e.red_book_ref,
        iucn_code: e.iucn_code !== undefined ? e.iucn_code : legacyIucn(s.id, s.status && s.status.en),
        population: e.population, population_trend: e.population_trend,
        is_uzbekistan: e.is_uzbekistan !== undefined ? e.is_uzbekistan : UZ_LEGACY_IDS.includes(s.id) || s.is_uzbekistan,
        country: e.country, region: e.region, province: e.province,
        lat: s.location && s.location.lat, lng: s.location && s.location.lng,
        international_protection: e.international_protection, altitude: e.altitude, size: e.size, weight: e.weight, lifespan: e.lifespan,
        image: s.image, gallery: e.gallery, video: s.video, audio: e.audio,
        last_observed: e.last_observed, is_featured: e.is_featured, source_ids: e.source_ids,
        created_at: e.created_at, updated_at: e.updated_at
      });
    });
    return { species, sources: c.sources.map((x) => ({ ...x })), areas: c.areas.map((a) => ({ ...a })), articles: c.articles.map((a) => ({ ...a })), lookupOv: { categories: c.categories || {}, ...(c.lookups || {}) } };
  }

  // ---------------- PostgreSQL'dan yig'ish ----------------
  async function buildPg() {
    const pool = ctx.pool();
    const q = async (sql) => (await pool.query(sql)).rows;
    const [sp, trs, imgs, ssrc, regs, cats, srcs, areas, atr, asp, asrc, arts, artr, acats, rbRows, iuRows, rgRows] = await Promise.all([
      q(`SELECT * FROM species WHERE is_public=TRUE ORDER BY id`), q(`SELECT * FROM species_translations`),
      q(`SELECT species_id, url FROM species_images ORDER BY species_id, sort_order, id`),
      q(`SELECT species_id, source_id FROM species_sources`), q(`SELECT id, slug FROM regions`), q(`SELECT id, slug, name_uz, name_ru, name_en FROM categories`),
      q(`SELECT * FROM sources ORDER BY id`), q(`SELECT * FROM protected_areas ORDER BY id`),
      q(`SELECT * FROM protected_area_translations`), q(`SELECT * FROM protected_area_species`), q(`SELECT * FROM protected_area_sources`),
      q(`SELECT a.*, c.slug AS category_slug FROM articles a LEFT JOIN article_categories c ON c.id=a.category_id ORDER BY a.publication_date DESC NULLS LAST, a.id DESC`),
      q(`SELECT * FROM article_translations`), q(`SELECT * FROM article_categories`),
      q(`SELECT * FROM red_book_statuses`), q(`SELECT * FROM iucn_statuses`), q(`SELECT slug, name_uz, name_ru, name_en FROM regions`)
    ]);
    const regSlug = new Map(regs.map((r) => [r.id, r.slug]));
    const catSlug = new Map(cats.map((r) => [r.id, r.slug]));
    const group = (rows, key) => { const m = new Map(); for (const r of rows) { if (!m.has(r[key])) m.set(r[key], []); m.get(r[key]).push(r); } return m; };
    const trBy = group(trs, "species_id"), imBy = group(imgs, "species_id"), ssBy = group(ssrc, "species_id");
    const species = sp.map((r) => {
      const t = {}; (trBy.get(r.id) || []).forEach((x) => { t[x.lang] = x; });
      const l3 = (f, legacy) => L3(...["uz", "ru", "en"].map((l) => (t[l] && t[l][f]) || (legacy ? r[`${legacy}_${l}`] : "") || ""));
      const text = {};
      for (const k of TEXT_KEYS) text[k] = l3(k, k === "description" ? "description" : null);
      return normSpecies({
        id: r.id, slug: r.slug || slugify(r.name_en) || `species-${r.id}`, category: (r.category_id && catSlug.get(r.category_id)) || r.category,
        subcategory: r.subcategory, names: l3("common_name", "name"), aliases: r.aliases, status_text: l3("status_text", "status"),
        scientific_name: r.scientific_name, synonyms: String(r.synonyms || "").split(",").map((x) => x.trim()).filter(Boolean), text,
        red_book_code: r.red_book_code, red_book_ref: r.red_book_ref, iucn_code: r.iucn_code,
        population: r.population, population_trend: r.population_trend, is_uzbekistan: r.is_uzbekistan, country: r.country,
        region: r.region_id ? regSlug.get(r.region_id) : null, province: r.province, lat: r.lat, lng: r.lng,
        international_protection: r.international_protection, altitude: r.altitude, size: r.size, weight: r.weight, lifespan: r.lifespan,
        image: r.image, gallery: (imBy.get(r.id) || []).map((x) => x.url), video: r.video, audio: r.audio,
        last_observed: r.last_observed ? new Date(r.last_observed).toISOString().slice(0, 10) : null, is_featured: r.is_featured,
        source_ids: (ssBy.get(r.id) || []).map((x) => x.source_id), created_at: r.created_at, updated_at: r.updated_at
      });
    });
    const atrBy = group(atr, "protected_area_id"), aspBy = group(asp, "protected_area_id"), asrcBy = group(asrc, "protected_area_id");
    const areasOut = areas.map((r) => {
      const t = {}; (atrBy.get(r.id) || []).forEach((x) => { t[x.lang] = x; });
      const l3 = (f) => L3(t.uz && t.uz[f], t.ru && t.ru[f], t.en && t.en[f]);
      return { id: r.id, slug: r.slug, type: r.type, region: r.region_id ? regSlug.get(r.region_id) : null, province: r.province, area_ha: r.area_ha, established_year: r.established_year,
        protection_level: r.protection_level, lat: r.latitude, lng: r.longitude, address: r.address, visiting_hours: r.visiting_hours, image: r.image,
        gallery: r.gallery || [], names: l3("name"), description: l3("description"), flora: l3("flora"), fauna: l3("fauna"),
        species_ids: (aspBy.get(r.id) || []).map((x) => x.species_id), source_ids: (asrcBy.get(r.id) || []).map((x) => x.source_id) };
    });
    const artrBy = group(artr, "article_id");
    const articles = arts.map((r) => {
      const t = {}; (artrBy.get(r.id) || []).forEach((x) => { t[x.lang] = x; });
      const l3 = (f) => L3(t.uz && t.uz[f], t.ru && t.ru[f], t.en && t.en[f]);
      return { id: r.id, slug: r.slug, category: r.category_slug, image: r.image, author: r.author, tags: r.tags || [], source_id: r.source_id,
        is_published: r.is_published, publication_date: r.publication_date ? new Date(r.publication_date).toISOString().slice(0, 10) : null,
        title: l3("title"), excerpt: l3("excerpt"), content: l3("content") };
    });
    return { species, sources: srcs.map((s) => ({ id: s.id, title: s.title, organization: s.organization, url: s.url, year: s.year, type: s.type })), areas: areasOut, articles, lookupOv: {
      categories: Object.fromEntries(cats.map((c) => [c.slug, L3(c.name_uz, c.name_ru, c.name_en)])),
      redBook: Object.fromEntries(rbRows.map((r) => [r.code, { name: L3(r.name_uz, r.name_ru, r.name_en), desc: L3(r.desc_uz, r.desc_ru, r.desc_en) }])),
      iucn: Object.fromEntries(iuRows.map((r) => [r.code, L3(r.name_uz, r.name_ru, r.name_en)])),
      regions: Object.fromEntries(rgRows.map((r) => [r.slug, L3(r.name_uz, r.name_ru, r.name_en)])),
      articleCategories: Object.fromEntries(acats.map((r) => [r.slug, L3(r.name_uz, r.name_ru, r.name_en)]))
    } };
  }

  // ---------------- yig'ish va indekslash ----------------
  async function build() {
    const raw = ctx.pool() && ctx.dbReady() ? await buildPg() : await buildLocal();
    const lk = baseLookups(raw.lookupOv);
    const ds = { ...lk, species: raw.species, sources: raw.sources, areas: raw.areas, articles: raw.articles, builtAt: Date.now() };
    ds.byId = new Map(ds.species.map((s) => [s.id, s]));
    ds.bySlug = new Map(ds.species.map((s) => [s.slug, s]));
    ds.catBy = new Map(ds.categories.map((c) => [c.slug, c]));
    ds.rbBy = new Map(ds.redBook.map((r) => [r.code, r]));
    ds.iucnBy = new Map(ds.iucn.map((r) => [r.code, r]));
    ds.regBy = new Map(ds.regions.map((r) => [r.slug, r]));
    ds.srcBy = new Map(ds.sources.map((r) => [r.id, r]));
    ds.areaBy = new Map(ds.areas.map((a) => [a.id, a]));
    ds.areaBySlug = new Map(ds.areas.map((a) => [a.slug, a]));
    ds.artBySlug = new Map(ds.articles.map((a) => [a.slug, a]));
    return ds;
  }

  async function get() {
    const ttl = ctx.pool() ? 30_000 : 5_000;
    if (cache && Date.now() - cacheAt < ttl) return cache;
    if (!building) building = build().then((d) => { cache = d; cacheAt = Date.now(); return d; }).finally(() => { building = null; });
    return building;
  }
  function invalidate() { cache = null; cacheAt = 0; }

  return { get, invalidate, loadContent, saveContent, flushNow, TEXT_KEYS, SCALARS, AREA_TYPES, SOURCE_TYPES, TRENDS, L3, imageUrl, baseLookups };
}

module.exports = { createDataset, TEXT_KEYS, SCALARS, AREA_TYPES, SOURCE_TYPES, TRENDS, L3, imageUrl };
