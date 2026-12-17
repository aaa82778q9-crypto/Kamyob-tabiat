// Kamyob Tabiat — ko'rinishlar (localize), filtr/saralash, universal qidiruv, statistika.
const { normalize, squash, fold, levenshtein, tr } = require("./lib");
const { imageUrl } = require("./dataset");

const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s || "");
const L = (o, lang) => tr(o, lang);

function rbView(ds, code, lang) {
  const r = code == null ? null : ds.rbBy.get(code);
  return r ? { code: r.code, name: L(r.name, lang), color: r.color, icon: r.icon, desc: L(r.desc, lang) } : null;
}
function iucnView(ds, code, lang) {
  const r = code ? ds.iucnBy.get(code) : null;
  return r ? { code: r.code, name: L(r.name, lang), color: r.color } : null;
}
function regionView(ds, slug, lang) { const r = slug ? ds.regBy.get(slug) : null; return r ? { slug: r.slug, name: L(r.name, lang) } : null; }
function catView(ds, slug, lang) { const c = ds.catBy.get(slug); return { slug, name: c ? L(c.name, lang) : slug }; }

function cardView(sp, ds, lang) {
  return {
    id: sp.id, slug: sp.slug, url: `/species/${sp.slug}`, category: sp.category, category_name: catView(ds, sp.category, lang).name,
    name: L(sp.names, lang), name_en: sp.names.en, scientific_name: sp.scientific_name,
    red_book: rbView(ds, sp.red_book_code, lang), iucn: iucnView(ds, sp.iucn_code, lang),
    status_text: L(sp.status_text, lang), status: L(sp.status_text, lang) || (sp.iucn_code && ds.iucnBy.get(sp.iucn_code) ? L(ds.iucnBy.get(sp.iucn_code).name, lang) : ""), is_uzbekistan: sp.is_uzbekistan,
    region: regionView(ds, sp.region, lang), province: sp.province, country: sp.country,
    lat: sp.lat, lng: sp.lng, location: sp.lat == null ? null : { lat: sp.lat, lng: sp.lng }, image: sp.image, video: sp.video, image_url: imageUrl(sp.image), is_featured: sp.is_featured,
    description: trunc(L(sp.text.description, lang), 200)
  };
}

function fullView(sp, ds, lang) {
  const v = cardView(sp, ds, lang);
  const t = {};
  for (const k of Object.keys(sp.text)) t[k] = L(sp.text[k], lang);
  const sources = sp.source_ids.map((id) => ds.srcBy.get(id)).filter(Boolean);
  const areas = ds.areas.filter((a) => a.species_ids.includes(sp.id)).map((a) => ({ id: a.id, slug: a.slug, name: L(a.names, lang), type: a.type, url: `/protected-areas/${a.slug}` }));
  const similar = ds.species.filter((s) => s.id !== sp.id && (s.category === sp.category)).map((s) => ({ s, score: (s.is_uzbekistan === sp.is_uzbekistan ? 1 : 0) + (s.red_book_code != null && s.red_book_code === sp.red_book_code ? 2 : 0) + (s.iucn_code && s.iucn_code === sp.iucn_code ? 2 : 0) + (s.region && s.region === sp.region ? 2 : 0) }))
    .sort((a, b) => b.score - a.score || a.s.id - b.s.id).slice(0, 4).map((x) => cardView(x.s, ds, lang));
  return {
    ...v, description: t.description, names: sp.names, synonyms: sp.synonyms, subcategory: sp.subcategory,
    population: sp.population, population_trend: sp.population_trend, altitude: sp.altitude, size: sp.size, weight: sp.weight, lifespan: sp.lifespan,
    habitat: t.habitat, distribution: t.distribution, diet: t.diet, reproduction: t.reproduction, threats: t.threats, conservation: t.conservation,
    ecological_role: t.ecological_role, red_book_ref: sp.red_book_ref, international_protection: sp.international_protection,
    gallery: sp.gallery.map(imageUrl), video: sp.video, audio: sp.audio, last_observed: sp.last_observed, updated_at: sp.updated_at,
    sources: sources.map((s) => ({ id: s.id, title: s.title, organization: s.organization, url: s.url, year: s.year, type: s.type })),
    protected_areas: areas, similar
  };
}

function areaCard(a, ds, lang) {
  return { id: a.id, slug: a.slug, url: `/protected-areas/${a.slug}`, name: L(a.names, lang), type: a.type, region: regionView(ds, a.region, lang), province: a.province,
    area_ha: a.area_ha, established_year: a.established_year, lat: a.lat, lng: a.lng, image: a.image, image_url: imageUrl(a.image),
    description: trunc(L(a.description, lang), 200), species_count: a.species_ids.length };
}
function areaFull(a, ds, lang) {
  const sp = a.species_ids.map((id) => ds.byId.get(id)).filter(Boolean).map((s) => cardView(s, ds, lang));
  return { ...areaCard(a, ds, lang), description: L(a.description, lang), flora: L(a.flora, lang), fauna: L(a.fauna, lang), protection_level: a.protection_level,
    address: a.address, visiting_hours: a.visiting_hours, gallery: a.gallery.map(imageUrl), species: sp,
    sources: a.source_ids.map((id) => ds.srcBy.get(id)).filter(Boolean) };
}
function articleCard(a, ds, lang) {
  const c = ds.articleCategories.find((x) => x.slug === a.category);
  return { id: a.id, slug: a.slug, url: `/articles/${a.slug}`, title: L(a.title, lang), excerpt: L(a.excerpt, lang), image_url: imageUrl(a.image),
    author: a.author, category: c ? { slug: c.slug, name: L(c.name, lang) } : null, tags: a.tags, publication_date: a.publication_date };
}
function articleFull(a, ds, lang) {
  const src = a.source_id ? ds.srcBy.get(a.source_id) : null;
  return { ...articleCard(a, ds, lang), content: L(a.content, lang), source: src || null, is_published: a.is_published };
}

// ---------------- filtr + saralash ----------------
function filterSpecies(ds, p, lang) {
  let rows = ds.species;
  if (p.mode === "uzbekistan") rows = rows.filter((s) => s.is_uzbekistan);
  if (p.category) { const set = new Set(String(p.category).split(",")); rows = rows.filter((s) => set.has(s.category)); }
  if (p.status !== undefined && p.status !== "") {
    if (p.status === "none") rows = rows.filter((s) => s.red_book_code == null);
    else { const set = new Set(String(p.status).split(",").map(Number)); rows = rows.filter((s) => set.has(s.red_book_code)); }
  }
  if (p.iucn) { const set = new Set(String(p.iucn).toUpperCase().split(",")); rows = rows.filter((s) => set.has(s.iucn_code)); }
  if (p.region) rows = rows.filter((s) => s.region === p.region);
  if (p.country) rows = rows.filter((s) => normalize(s.country) === normalize(p.country));
  if (p.ids) { const set = new Set(String(p.ids).split(",").map(Number)); rows = rows.filter((s) => set.has(s.id)); }
  if (p.featured === "1" || p.featured === "true") rows = rows.filter((s) => s.is_featured);
  if (p.hasCoords === "1") rows = rows.filter((s) => s.lat != null && s.lng != null);
  if (p.q) { const hits = searchSpecies(ds, p.q, 1000); const order = new Map(hits.map((h, i) => [h.sp.id, i])); rows = rows.filter((s) => order.has(s.id)); if (!p.sort) rows = rows.slice().sort((a, b) => order.get(a.id) - order.get(b.id)); }
  const collator = new Intl.Collator(lang === "ru" ? "ru" : lang === "en" ? "en" : "uz");
  const nm = (s) => L(s.names, lang);
  const sort = p.sort || "";
  if (sort === "name") rows = rows.slice().sort((a, b) => collator.compare(nm(a), nm(b)));
  else if (sort === "-name") rows = rows.slice().sort((a, b) => collator.compare(nm(b), nm(a)));
  else if (sort === "status") rows = rows.slice().sort((a, b) => (a.red_book_code ?? 99) - (b.red_book_code ?? 99) || collator.compare(nm(a), nm(b)));
  else if (sort === "newest") rows = rows.slice().sort((a, b) => b.id - a.id);
  else if (sort === "category") rows = rows.slice().sort((a, b) => a.category.localeCompare(b.category) || collator.compare(nm(a), nm(b)));
  return rows;
}

// ---------------- universal qidiruv ----------------
function forms(s) { const n = normalize(s); return { n, sq: squash(s), fo: fold(s), words: n.split(/[\s\-_,;]+/).filter(Boolean) }; }

function scoreField(q, f) {
  if (!f.sq) return 0;
  if (f.sq === q.sq) return 100;
  if (f.fo === q.fo) return 94;
  if (q.sq.length >= 2 && f.sq.startsWith(q.sq)) return 82;
  if (q.words.length > 1 && q.words.every((w) => f.words.some((fw) => fw.startsWith(w)))) return 78;
  if (q.words.length === 1 && q.sq.length >= 3 && f.words.some((w) => w.startsWith(q.sq))) return 74;
  if (q.sq.length >= 3 && f.sq.includes(q.sq)) return 62;
  if (q.fo.length >= 4 && f.fo.includes(q.fo)) return 58;
  if (q.fo.length >= 4) {
    const th = q.fo.length <= 5 ? 1 : q.fo.length <= 9 ? 2 : 3;
    let best = levenshtein(q.fo, f.fo);
    for (const w of f.words) best = Math.min(best, levenshtein(q.fo, fold(w)));
    if (best <= th) return 54 - best * 8;
  }
  return 0;
}

function idxOf(ds) {
  if (ds._idx) return ds._idx;
  const mk = (arr) => arr.filter(Boolean).map(forms);
  const sp = ds.species.map((s) => {
    const cat = ds.catBy.get(s.category);
    return { sp: s,
      primary: mk([s.names.uz, s.names.ru, s.names.en, s.scientific_name, ...s.synonyms, ...String(s.aliases || "").split(",").map((x) => x.trim())]),
      secondary: mk([cat && cat.name.uz, cat && cat.name.ru, cat && cat.name.en, s.subcategory, s.country, s.province,
        s.region && ds.regBy.get(s.region) && ds.regBy.get(s.region).name.uz, s.region && ds.regBy.get(s.region) && ds.regBy.get(s.region).name.en,
        ...["uz", "ru", "en"].map((l) => s.text.habitat[l]), ...["uz", "ru", "en"].map((l) => s.status_text[l]),
        s.red_book_code != null && ds.rbBy.get(s.red_book_code) && ds.rbBy.get(s.red_book_code).name.uz, s.red_book_code != null && ds.rbBy.get(s.red_book_code) && ds.rbBy.get(s.red_book_code).name.en,
        s.iucn_code && ds.iucnBy.get(s.iucn_code) && ds.iucnBy.get(s.iucn_code).name.en]) };
  });
  const ar = ds.areas.map((a) => ({ a, primary: mk([a.names.uz, a.names.ru, a.names.en]), secondary: mk([a.province, a.region && ds.regBy.get(a.region) && ds.regBy.get(a.region).name.uz]) }));
  const art = ds.articles.filter((x) => x.is_published).map((x) => ({ a: x, primary: mk([x.title.uz, x.title.ru, x.title.en]), secondary: mk([...x.tags, x.excerpt.uz, x.excerpt.en]) }));
  ds._idx = { sp, ar, art };
  return ds._idx;
}

function rank(entries, q) {
  const out = [];
  for (const e of entries) {
    let best = 0;
    for (const f of e.primary) best = Math.max(best, scoreField(q, f));
    if (best < 60) for (const f of e.secondary) { const sc = scoreField(q, f); best = Math.max(best, Math.min(sc, 40) * 0.6); }
    if (best >= 20) out.push({ e, score: best });
  }
  return out.sort((a, b) => b.score - a.score);
}

function searchSpecies(ds, query, limit = 50) {
  const q = forms(query); if (!q.sq) return [];
  return rank(idxOf(ds).sp, q).slice(0, limit).map((r) => ({ sp: r.e.sp, score: r.score }));
}

function universalSearch(ds, query, lang, { mode = "global", limit = 20 } = {}) {
  const q = forms(query);
  if (!q.sq) return { species: [], areas: [], articles: [], total: 0 };
  const ix = idxOf(ds);
  let spR = rank(ix.sp, q);
  if (mode === "uzbekistan") spR = spR.filter((r) => r.e.sp.is_uzbekistan);
  const species = spR.slice(0, limit).map((r) => ({ ...cardView(r.e.sp, ds, lang), score: Math.round(r.score) }));
  const areas = rank(ix.ar, q).slice(0, limit).map((r) => areaCard(r.e.a, ds, lang));
  const articles = rank(ix.art, q).slice(0, limit).map((r) => articleCard(r.e.a, ds, lang));
  return { species, areas, articles, total: species.length + areas.length + articles.length };
}

function suggest(ds, query, lang, mode) {
  const q = forms(query); if (!q.sq) return [];
  const ix = idxOf(ds);
  const out = [];
  let spR = rank(ix.sp, q); if (mode === "uzbekistan") spR = spR.filter((r) => r.e.sp.is_uzbekistan);
  spR.slice(0, 6).forEach((r) => out.push({ type: "species", label: L(r.e.sp.names, lang), sub: r.e.sp.scientific_name, url: `/species/${r.e.sp.slug}`, score: r.score }));
  rank(ix.ar, q).slice(0, 3).forEach((r) => out.push({ type: "area", label: L(r.e.a.names, lang), sub: "", url: `/protected-areas/${r.e.a.slug}`, score: r.score }));
  rank(ix.art, q).slice(0, 3).forEach((r) => out.push({ type: "article", label: L(r.e.a.title, lang), sub: "", url: `/articles/${r.e.a.slug}`, score: r.score }));
  return out;
}

// ---------------- statistika (bazadagi haqiqiy ma'lumotdan) ----------------
function statistics(ds, lang, mode) {
  const uzOnly = mode === "uzbekistan";
  const sp = uzOnly ? ds.species.filter((s) => s.is_uzbekistan) : ds.species;
  const byCat = ds.categories.map((c) => ({ slug: c.slug, name: L(c.name, lang), count: sp.filter((s) => s.category === c.slug).length }));
  const uz = sp.filter((s) => s.is_uzbekistan);
  const rb = ds.redBook.map((r) => ({ code: r.code, name: L(r.name, lang), color: r.color, icon: r.icon, desc: L(r.desc, lang), count: sp.filter((s) => s.red_book_code === r.code).length, uz_count: uz.filter((s) => s.red_book_code === r.code).length }));
  const assigned = rb.reduce((n, r) => n + r.count, 0);
  const iu = ds.iucn.map((r) => ({ code: r.code, name: L(r.name, lang), color: r.color, count: sp.filter((s) => s.iucn_code === r.code).length }));
  const regions = ds.regions.map((r) => ({ slug: r.slug, name: L(r.name, lang), count: sp.filter((s) => s.region === r.slug).length, areas: ds.areas.filter((a) => a.region === r.slug).length }));
  const areaTypes = ["state_reserve", "national_park", "biosphere_reserve", "zakaznik", "natural_monument", "other"].map((t) => ({ type: t, count: ds.areas.filter((a) => a.type === t).length }));
  return {
    totals: { species: sp.length, uzbekistan_species: uz.length, protected_areas: ds.areas.length, red_book_species: assigned, articles: ds.articles.filter((a) => a.is_published).length, sources: ds.sources.length,
      animals: byCat.find((c) => c.slug === "animals").count, birds: byCat.find((c) => c.slug === "birds").count, plants: byCat.find((c) => c.slug === "plants").count,
      fish: byCat.find((c) => c.slug === "fish").count, underwater: byCat.find((c) => c.slug === "underwater").count },
    categories: byCat, red_book: rb, red_book_unassigned: sp.length - assigned, iucn: iu, iucn_unassigned: sp.length - iu.reduce((n, r) => n + r.count, 0),
    regions, regions_unassigned: uz.filter((s) => !s.region).length, protected_area_types: areaTypes, generated_at: new Date().toISOString()
  };
}

module.exports = { cardView, fullView, areaCard, areaFull, articleCard, articleFull, filterSpecies, searchSpecies, universalSearch, suggest, statistics, rbView, iucnView, regionView, catView };
