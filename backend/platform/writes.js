// Kamyob Tabiat — yozish (CRUD) qatlami: validatsiya + PostgreSQL / lokal rejim.
const { CATEGORIES, IUCN } = require("../db/migrate");
const { slugify, ApiError, clampStr } = require("./lib");
const { TEXT_KEYS, SCALARS, AREA_TYPES, SOURCE_TYPES, TRENDS, L3 } = require("./dataset");

const CAT_SLUGS = CATEGORIES.map((c) => c[0]);
const IUCN_CODES = IUCN.map((c) => c[0]);
const LANGS = ["uz", "ru", "en"];

// ---------- validatsiya yordamchilari ----------
function str(v, max, field, errs, { required = false } = {}) {
  const s = clampStr(v, max + 1).trim();
  if (s.length > max) errs.push(`${field}: ${max} belgidan oshmasligi kerak.`);
  if (required && !s) errs.push(`${field} majburiy.`);
  return s.slice(0, max);
}
function l3(v, max, field, errs, opts = {}) {
  const o = (v && typeof v === "object") ? v : {};
  const out = {};
  for (const l of LANGS) out[l] = str(o[l], max, `${field}.${l}`, errs, l === "uz" ? opts : {});
  return out;
}
function url(v, field, errs) {
  const s = str(v, 500, field, errs);
  if (!s) return "";
  if (/^\s*(javascript|data|vbscript):/i.test(s)) { errs.push(`${field}: noto'g'ri manzil.`); return ""; }
  if (/\.\.[\\/]/.test(s) || /[<>"']/.test(s)) { errs.push(`${field}: noto'g'ri belgilar.`); return ""; }
  return s;
}
function num(v, min, max, field, errs) {
  if (v === "" || v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) { errs.push(`${field}: ${min}..${max} oralig'ida bo'lishi kerak.`); return null; }
  return n;
}
function date(v, field, errs) {
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(v)) || isNaN(Date.parse(v))) { errs.push(`${field}: YYYY-MM-DD formatida bo'lishi kerak.`); return null; }
  return String(v);
}
function ids(v, field, errs) {
  const arr = Array.isArray(v) ? v : String(v || "").split(",").filter((x) => x !== "");
  const out = [...new Set(arr.map(Number))];
  if (out.some((n) => !Number.isInteger(n) || n < 1) || out.length > 200) { errs.push(`${field}: noto'g'ri identifikatorlar.`); return []; }
  return out;
}
function fail(errs) { if (errs.length) throw new ApiError(400, errs[0], "validation_error", errs); }

function cleanSpecies(b, ds) {
  const errs = [];
  b = b || {};
  const o = {};
  o.category = String(b.category || "");
  if (!CAT_SLUGS.includes(o.category)) errs.push("category noto'g'ri.");
  o.names = l3(b.names || { uz: b.name_uz, ru: b.name_ru, en: b.name_en }, 200, "names", errs, { required: true });
  o.scientific_name = str(b.scientific_name, 200, "scientific_name", errs);
  const syn = Array.isArray(b.synonyms) ? b.synonyms : String(b.synonyms || "").split(",");
  o.synonyms = syn.map((x) => clampStr(x, 120).trim()).filter(Boolean).slice(0, 20);
  o.aliases = str(b.aliases, 400, "aliases", errs);
  for (const k of SCALARS) if (k !== "last_observed" && k !== "population_trend") o[k] = str(b[k], k === "audio" ? 500 : 300, k, errs);
  o.audio = url(b.audio, "audio", errs);
  o.population_trend = String(b.population_trend || "");
  if (!TRENDS.includes(o.population_trend)) errs.push("population_trend noto'g'ri.");
  o.last_observed = date(b.last_observed, "last_observed", errs);
  o.red_book_code = (b.red_book_code === "" || b.red_book_code == null) ? null : Number(b.red_book_code);
  if (o.red_book_code !== null && !(Number.isInteger(o.red_book_code) && o.red_book_code >= 0 && o.red_book_code <= 4)) errs.push("red_book_code 0–4 bo'lishi kerak.");
  o.iucn_code = b.iucn_code ? String(b.iucn_code).toUpperCase() : null;
  if (o.iucn_code && !IUCN_CODES.includes(o.iucn_code)) errs.push("iucn_code noto'g'ri.");
  o.is_uzbekistan = b.is_uzbekistan === true || b.is_uzbekistan === "true" || b.is_uzbekistan === "1" || b.is_uzbekistan === 1;
  o.is_featured = b.is_featured === true || b.is_featured === "true" || b.is_featured === "1" || b.is_featured === 1;
  o.region = b.region ? String(b.region) : null;
  if (o.region && !ds.regBy.has(o.region)) errs.push("region noto'g'ri.");
  o.lat = num(b.lat, -90, 90, "lat", errs); o.lng = num(b.lng, -180, 180, "lng", errs);
  if ((o.lat === null) !== (o.lng === null)) errs.push("lat va lng birga kiritilishi kerak.");
  o.image = url(b.image, "image", errs); o.video = url(b.video, "video", errs);
  o.gallery = (Array.isArray(b.gallery) ? b.gallery : []).slice(0, 20).map((g) => url(g, "gallery", errs)).filter(Boolean);
  o.status_text = l3(b.status_text || { uz: b.status_uz, ru: b.status_ru, en: b.status_en }, 300, "status_text", errs);
  const t = b.text || {};
  o.text = {};
  for (const k of TEXT_KEYS) o.text[k] = l3(k === "description" && !t.description ? { uz: b.description_uz, ru: b.description_ru, en: b.description_en } : t[k], 8000, k, errs);
  o.source_ids = ids(b.source_ids, "source_ids", errs).filter((i) => ds.srcBy.has(i));
  o.slug = slugify(b.slug || o.names.en || o.names.uz);
  fail(errs);
  return o;
}

function cleanSource(b) {
  const errs = []; b = b || {};
  const o = { title: str(b.title, 400, "title", errs, { required: true }), organization: str(b.organization, 300, "organization", errs), url: url(b.url, "url", errs),
    year: b.year === "" || b.year == null ? null : num(b.year, 1500, 2100, "year", errs), type: String(b.type || "other") };
  if (!SOURCE_TYPES.includes(o.type)) errs.push("type noto'g'ri.");
  if (o.url && !/^https?:\/\//i.test(o.url)) errs.push("url http(s):// bilan boshlanishi kerak.");
  fail(errs); return o;
}

function cleanArea(b, ds) {
  const errs = []; b = b || {};
  const o = { type: String(b.type || ""), names: l3(b.names, 200, "names", errs, { required: true }), description: l3(b.description, 8000, "description", errs),
    flora: l3(b.flora, 4000, "flora", errs), fauna: l3(b.fauna, 4000, "fauna", errs), region: b.region ? String(b.region) : null,
    province: str(b.province, 200, "province", errs), area_ha: num(b.area_ha, 0, 1e9, "area_ha", errs),
    established_year: b.established_year === "" || b.established_year == null ? null : num(b.established_year, 1500, 2100, "established_year", errs),
    protection_level: str(b.protection_level, 200, "protection_level", errs), address: str(b.address, 300, "address", errs),
    visiting_hours: str(b.visiting_hours, 300, "visiting_hours", errs), lat: num(b.lat, -90, 90, "lat", errs), lng: num(b.lng, -180, 180, "lng", errs),
    image: url(b.image, "image", errs), gallery: (Array.isArray(b.gallery) ? b.gallery : []).slice(0, 20).map((g) => url(g, "gallery", errs)).filter(Boolean),
    species_ids: ids(b.species_ids, "species_ids", errs).filter((i) => ds.byId.has(i)), source_ids: ids(b.source_ids, "source_ids", errs).filter((i) => ds.srcBy.has(i)) };
  if (!AREA_TYPES.includes(o.type)) errs.push("type noto'g'ri.");
  if (o.region && !ds.regBy.has(o.region)) errs.push("region noto'g'ri.");
  if ((o.lat === null) !== (o.lng === null)) errs.push("lat va lng birga kiritilishi kerak.");
  o.slug = slugify(b.slug || o.names.en || o.names.uz);
  fail(errs); return o;
}

function cleanArticle(b, ds) {
  const errs = []; b = b || {};
  const o = { title: l3(b.title, 300, "title", errs, { required: true }), excerpt: l3(b.excerpt, 600, "excerpt", errs), content: l3(b.content, 60000, "content", errs),
    image: url(b.image, "image", errs), author: str(b.author, 200, "author", errs), category: b.category ? String(b.category) : null,
    tags: (Array.isArray(b.tags) ? b.tags : String(b.tags || "").split(",")).map((x) => clampStr(x, 40).trim()).filter(Boolean).slice(0, 15),
    source_id: b.source_id ? Number(b.source_id) : null, is_published: b.is_published === true || b.is_published === "true" || b.is_published === 1,
    publication_date: date(b.publication_date, "publication_date", errs) };
  if (o.category && !ds.articleCategories.some((c) => c.slug === o.category)) errs.push("category noto'g'ri.");
  if (o.source_id && !ds.srcBy.has(o.source_id)) o.source_id = null;
  o.slug = slugify(b.slug || o.title.en || o.title.uz);
  fail(errs); return o;
}

function uniqueSlug(base, taken, selfSlug) {
  let slug = base || "item", n = 2;
  while (taken.has(slug) && slug !== selfSlug) slug = `${base}-${n++}`;
  return slug;
}

function createWrites(ctx, dataset) {
  const pool = () => (ctx.pool() && ctx.dbReady() ? ctx.pool() : null);

  async function tx(fn, connection) {
    if (connection) return fn(connection);
    const c = await ctx.pool().connect();
    try { await c.query("BEGIN"); const r = await fn(c); await c.query("COMMIT"); return r; }
    catch (e) { try { await c.query("ROLLBACK"); } catch (_) {} throw e; }
    finally { c.release(); }
  }

  // ---------------- TURLAR ----------------
  async function saveSpecies(input, id, connection, allowHidden = false) {
    const ds = await dataset.get();
    const o = cleanSpecies(input, ds);
    const existing = id ? ds.byId.get(id) : null;
    if (id && !existing) {
      if (!allowHidden || !pool()) throw new ApiError(404, "Tur topilmadi.", "not_found");
      const lookup = await (connection || ctx.pool()).query("SELECT id FROM species WHERE id=$1", [id]);
      if (!lookup.rowCount) throw new ApiError(404, "Tur topilmadi.", "not_found");
    }
    const taken = new Set(ds.species.filter((s) => s.id !== id).map((s) => s.slug));
    if (pool()) {
      const slugRows = await (connection || ctx.pool()).query("SELECT slug FROM species WHERE slug IS NOT NULL AND ($1::int IS NULL OR id<>$1)", [id || null]);
      slugRows.rows.forEach((row) => taken.add(row.slug));
    }
    o.slug = uniqueSlug(o.slug || `species-${Date.now()}`, taken);
    const nowIso = new Date().toISOString();
    if (!pool()) {
      const legacy = await ctx.getLegacyList();
      const newId = existing ? existing.id : (legacy.length ? Math.max(...legacy.map((s) => s.id)) + 1 : 1);
      await ctx.upsertLegacy({
        id: newId, category: o.category, image: o.image, video: o.video, aliases: o.aliases,
        location: o.lat === null ? null : { lat: o.lat, lng: o.lng }, name: o.names, status: o.status_text, description: o.text.description
      });
      const c = dataset.loadContent();
      const { names, status_text, aliases, image, video, lat, lng, category, ...rest } = o;
      const text = { ...o.text }; delete text.description;
      c.ext[newId] = { ...rest, text, created_at: (c.ext[newId] && c.ext[newId].created_at) || nowIso, updated_at: nowIso };
      dataset.saveContent(); dataset.invalidate();
      return newId;
    }
    const newId = await tx(async (c) => {
      if (allowHidden && id) await c.query("UPDATE species SET is_public=TRUE WHERE id=$1", [id]);
      const catId = (await c.query(`SELECT id FROM categories WHERE slug=$1`, [o.category])).rows[0];
      const regId = o.region ? (await c.query(`SELECT id FROM regions WHERE slug=$1`, [o.region])).rows[0] : null;
      const sid = existing ? existing.id : id || Number((await c.query(`SELECT COALESCE(MAX(id),0)+1 AS n FROM species`)).rows[0].n);
      const d = o.text.description;
      await c.query(`INSERT INTO species (id,category,image,video,aliases,lat,lng,name_uz,name_ru,name_en,status_uz,status_ru,status_en,description_uz,description_ru,description_en,
          slug,scientific_name,synonyms,category_id,subcategory,red_book_code,red_book_ref,iucn_code,population,population_trend,is_uzbekistan,country,region_id,province,
          altitude,size,weight,lifespan,audio,last_observed,is_featured,international_protection,updated_at)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,now())
        ON CONFLICT (id) DO UPDATE SET category=EXCLUDED.category,image=EXCLUDED.image,video=EXCLUDED.video,aliases=EXCLUDED.aliases,lat=EXCLUDED.lat,lng=EXCLUDED.lng,
          name_uz=EXCLUDED.name_uz,name_ru=EXCLUDED.name_ru,name_en=EXCLUDED.name_en,status_uz=EXCLUDED.status_uz,status_ru=EXCLUDED.status_ru,status_en=EXCLUDED.status_en,
          description_uz=EXCLUDED.description_uz,description_ru=EXCLUDED.description_ru,description_en=EXCLUDED.description_en,slug=EXCLUDED.slug,
          scientific_name=EXCLUDED.scientific_name,synonyms=EXCLUDED.synonyms,category_id=EXCLUDED.category_id,subcategory=EXCLUDED.subcategory,
          red_book_code=EXCLUDED.red_book_code,red_book_ref=EXCLUDED.red_book_ref,iucn_code=EXCLUDED.iucn_code,population=EXCLUDED.population,
          population_trend=EXCLUDED.population_trend,is_uzbekistan=EXCLUDED.is_uzbekistan,country=EXCLUDED.country,region_id=EXCLUDED.region_id,province=EXCLUDED.province,
          altitude=EXCLUDED.altitude,size=EXCLUDED.size,weight=EXCLUDED.weight,lifespan=EXCLUDED.lifespan,audio=EXCLUDED.audio,last_observed=EXCLUDED.last_observed,
          is_featured=EXCLUDED.is_featured,international_protection=EXCLUDED.international_protection,updated_at=now()`,
        [sid, o.category, o.image, o.video, o.aliases, o.lat, o.lng, o.names.uz, o.names.ru, o.names.en, o.status_text.uz, o.status_text.ru, o.status_text.en,
          d.uz, d.ru, d.en, o.slug, o.scientific_name, o.synonyms.join(", "), catId ? catId.id : null, o.subcategory, o.red_book_code, o.red_book_ref, o.iucn_code,
          o.population, o.population_trend, o.is_uzbekistan, o.country, regId ? regId.id : null, o.province, o.altitude, o.size, o.weight, o.lifespan, o.audio,
          o.last_observed, o.is_featured, o.international_protection]);
      for (const l of LANGS) {
        const vals = TEXT_KEYS.map((k) => o.text[k][l]);
        await c.query(`INSERT INTO species_translations (species_id,lang,common_name,status_text,${TEXT_KEYS.join(",")}) VALUES ($1,$2,$3,$4,${TEXT_KEYS.map((_, i) => `$${i + 5}`).join(",")})
          ON CONFLICT (species_id,lang) DO UPDATE SET common_name=EXCLUDED.common_name,status_text=EXCLUDED.status_text,${TEXT_KEYS.map((k) => `${k}=EXCLUDED.${k}`).join(",")}`,
          [sid, l, o.names[l], o.status_text[l], ...vals]);
      }
      await c.query(`DELETE FROM species_images WHERE species_id=$1`, [sid]);
      for (let i = 0; i < o.gallery.length; i++) await c.query(`INSERT INTO species_images(species_id,url,sort_order) VALUES($1,$2,$3)`, [sid, o.gallery[i], i]);
      await c.query(`DELETE FROM species_sources WHERE species_id=$1`, [sid]);
      for (const src of o.source_ids) await c.query(`INSERT INTO species_sources(species_id,source_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [sid, src]);
      return sid;
    }, connection);
    ctx.refreshLegacy && ctx.refreshLegacy();
    dataset.invalidate();
    return newId;
  }

  async function deleteSpecies(id) {
    const ds = await dataset.get();
    if (!ds.byId.has(id)) throw new ApiError(404, "Tur topilmadi.", "not_found");
    await ctx.deleteLegacy(id);
    if (!pool()) {
      const c = dataset.loadContent(); delete c.ext[id];
      c.areas.forEach((a) => { a.species_ids = a.species_ids.filter((x) => x !== id); });
      Object.keys(c.favorites).forEach((e) => { c.favorites[e] = c.favorites[e].filter((x) => x !== id); });
      dataset.saveContent();
    }
    dataset.invalidate();
  }

  // ---------------- UMUMIY CRUD: manbalar / hududlar / maqolalar ----------------
  async function saveSource(input, id) {
    const o = cleanSource(input);
    if (!pool()) {
      const c = dataset.loadContent();
      if (id) { const i = c.sources.findIndex((x) => x.id === id); if (i < 0) throw new ApiError(404, "Manba topilmadi.", "not_found"); c.sources[i] = { id, ...o }; }
      else { id = c.seq.source++; c.sources.push({ id, ...o }); }
      dataset.saveContent();
    } else if (id) {
      const r = await ctx.pool().query(`UPDATE sources SET title=$1,organization=$2,url=$3,year=$4,type=$5 WHERE id=$6`, [o.title, o.organization, o.url, o.year, o.type, id]);
      if (!r.rowCount) throw new ApiError(404, "Manba topilmadi.", "not_found");
    } else {
      id = (await ctx.pool().query(`INSERT INTO sources(title,organization,url,year,type) VALUES($1,$2,$3,$4,$5) RETURNING id`, [o.title, o.organization, o.url, o.year, o.type])).rows[0].id;
    }
    dataset.invalidate(); return id;
  }
  async function deleteSource(id) {
    if (!pool()) {
      const c = dataset.loadContent(); const n = c.sources.length; c.sources = c.sources.filter((x) => x.id !== id);
      if (n === c.sources.length) throw new ApiError(404, "Manba topilmadi.", "not_found");
      Object.values(c.ext).forEach((e) => { if (e.source_ids) e.source_ids = e.source_ids.filter((x) => x !== id); });
      c.areas.forEach((a) => { a.source_ids = a.source_ids.filter((x) => x !== id); });
      dataset.saveContent();
    } else {
      const r = await ctx.pool().query(`DELETE FROM sources WHERE id=$1`, [id]);
      if (!r.rowCount) throw new ApiError(404, "Manba topilmadi.", "not_found");
    }
    dataset.invalidate();
  }

  async function saveArea(input, id) {
    const ds = await dataset.get();
    const o = cleanArea(input, ds);
    const existing = id ? ds.areaBy.get(id) : null;
    if (id && !existing) throw new ApiError(404, "Hudud topilmadi.", "not_found");
    o.slug = uniqueSlug(o.slug, new Set(ds.areas.filter((a) => !existing || a.id !== existing.id).map((a) => a.slug)));
    if (!pool()) {
      const c = dataset.loadContent();
      if (existing) { const i = c.areas.findIndex((x) => x.id === id); c.areas[i] = { id, ...o }; } else { id = c.seq.area++; c.areas.push({ id, ...o }); }
      dataset.saveContent();
    } else {
      id = await tx(async (c) => {
        const reg = o.region ? (await c.query(`SELECT id FROM regions WHERE slug=$1`, [o.region])).rows[0] : null;
        const vals = [o.slug, o.type, reg ? reg.id : null, o.province, o.area_ha, o.established_year, o.protection_level, o.lat, o.lng, o.address, o.visiting_hours, o.image, JSON.stringify(o.gallery)];
        let aid = id;
        if (aid) await c.query(`UPDATE protected_areas SET slug=$1,type=$2,region_id=$3,province=$4,area_ha=$5,established_year=$6,protection_level=$7,latitude=$8,longitude=$9,address=$10,visiting_hours=$11,image=$12,gallery=$13::jsonb,updated_at=now() WHERE id=$14`, [...vals, aid]);
        else aid = (await c.query(`INSERT INTO protected_areas(slug,type,region_id,province,area_ha,established_year,protection_level,latitude,longitude,address,visiting_hours,image,gallery) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::jsonb) RETURNING id`, vals)).rows[0].id;
        for (const l of LANGS) await c.query(`INSERT INTO protected_area_translations(protected_area_id,lang,name,description,flora,fauna) VALUES($1,$2,$3,$4,$5,$6)
          ON CONFLICT (protected_area_id,lang) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,flora=EXCLUDED.flora,fauna=EXCLUDED.fauna`, [aid, l, o.names[l], o.description[l], o.flora[l], o.fauna[l]]);
        await c.query(`DELETE FROM protected_area_species WHERE protected_area_id=$1`, [aid]);
        for (const s of o.species_ids) await c.query(`INSERT INTO protected_area_species VALUES($1,$2) ON CONFLICT DO NOTHING`, [aid, s]);
        await c.query(`DELETE FROM protected_area_sources WHERE protected_area_id=$1`, [aid]);
        for (const s of o.source_ids) await c.query(`INSERT INTO protected_area_sources VALUES($1,$2) ON CONFLICT DO NOTHING`, [aid, s]);
        return aid;
      });
    }
    dataset.invalidate(); return id;
  }
  async function deleteArea(id) {
    if (!pool()) {
      const c = dataset.loadContent(); const n = c.areas.length; c.areas = c.areas.filter((x) => x.id !== id);
      if (n === c.areas.length) throw new ApiError(404, "Hudud topilmadi.", "not_found"); dataset.saveContent();
    } else if (!(await ctx.pool().query(`DELETE FROM protected_areas WHERE id=$1`, [id])).rowCount) throw new ApiError(404, "Hudud topilmadi.", "not_found");
    dataset.invalidate();
  }

  async function saveArticle(input, id) {
    const ds = await dataset.get();
    const o = cleanArticle(input, ds);
    const existing = id ? ds.articles.find((a) => a.id === id) : null;
    if (id && !existing) throw new ApiError(404, "Maqola topilmadi.", "not_found");
    o.slug = uniqueSlug(o.slug, new Set(ds.articles.filter((a) => !existing || a.id !== existing.id).map((a) => a.slug)));
    if (o.is_published && !o.publication_date) o.publication_date = new Date().toISOString().slice(0, 10);
    if (!pool()) {
      const c = dataset.loadContent();
      if (existing) { const i = c.articles.findIndex((x) => x.id === id); c.articles[i] = { id, ...o }; } else { id = c.seq.article++; c.articles.push({ id, ...o }); }
      dataset.saveContent();
    } else {
      id = await tx(async (c) => {
        const cat = o.category ? (await c.query(`SELECT id FROM article_categories WHERE slug=$1`, [o.category])).rows[0] : null;
        const vals = [o.slug, cat ? cat.id : null, o.image, o.author, o.tags, o.source_id, o.is_published, o.publication_date];
        let aid = id;
        if (aid) await c.query(`UPDATE articles SET slug=$1,category_id=$2,image=$3,author=$4,tags=$5,source_id=$6,is_published=$7,publication_date=$8,updated_at=now() WHERE id=$9`, [...vals, aid]);
        else aid = (await c.query(`INSERT INTO articles(slug,category_id,image,author,tags,source_id,is_published,publication_date) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, vals)).rows[0].id;
        for (const l of LANGS) await c.query(`INSERT INTO article_translations(article_id,lang,title,excerpt,content) VALUES($1,$2,$3,$4,$5)
          ON CONFLICT (article_id,lang) DO UPDATE SET title=EXCLUDED.title,excerpt=EXCLUDED.excerpt,content=EXCLUDED.content`, [aid, l, o.title[l], o.excerpt[l], o.content[l]]);
        return aid;
      });
    }
    dataset.invalidate(); return id;
  }
  async function deleteArticle(id) {
    if (!pool()) {
      const c = dataset.loadContent(); const n = c.articles.length; c.articles = c.articles.filter((x) => x.id !== id);
      if (n === c.articles.length) throw new ApiError(404, "Maqola topilmadi.", "not_found"); dataset.saveContent();
    } else if (!(await ctx.pool().query(`DELETE FROM articles WHERE id=$1`, [id])).rowCount) throw new ApiError(404, "Maqola topilmadi.", "not_found");
    dataset.invalidate();
  }

  // Tarjima qilinadigan lug'atlar: kategoriyalar, Qizil Kitob toifalari (nom + tushuntirish), IUCN, hududlar, maqola bo'limlari
  const LOOKUPS = {
    categories: { keys: CAT_SLUGS, table: "categories", pk: "slug" },
    redBook: { keys: [0, 1, 2, 3, 4], table: "red_book_statuses", pk: "code", desc: true },
    iucn: { keys: IUCN_CODES, table: "iucn_statuses", pk: "code" },
    regions: { keys: null, table: "regions", pk: "slug" },
    articleCategories: { keys: null, table: "article_categories", pk: "slug" }
  };
  async function saveLookup(kind, key, input) {
    const def = LOOKUPS[kind]; if (!def) throw new ApiError(404, "Lug'at topilmadi.", "not_found");
    const ds = await dataset.get();
    const known = def.keys ? def.keys.map(String).includes(String(key)) : (kind === "regions" ? ds.regBy.has(String(key)) : ds.articleCategories.some((c) => c.slug === String(key)));
    if (!known) throw new ApiError(404, "Yozuv topilmadi.", "not_found");
    const errs = [];
    const names = l3(input && input.names, 160, "names", errs, { required: true });
    const desc = def.desc ? l3(input && input.desc, 600, "desc", errs) : null;
    fail(errs);
    if (!pool()) {
      const c = dataset.loadContent(); c.lookups = c.lookups || {}; c.lookups[kind] = c.lookups[kind] || {};
      c.lookups[kind][key] = def.desc ? { name: names, desc } : names;
      if (kind === "categories") c.categories[key] = names;
      dataset.saveContent();
    } else if (def.desc) {
      await ctx.pool().query(`UPDATE ${def.table} SET name_uz=$1,name_ru=$2,name_en=$3,desc_uz=$4,desc_ru=$5,desc_en=$6 WHERE ${def.pk}=$7`, [names.uz, names.ru, names.en, desc.uz, desc.ru, desc.en, key]);
    } else {
      await ctx.pool().query(`UPDATE ${def.table} SET name_uz=$1,name_ru=$2,name_en=$3 WHERE ${def.pk}=$4`, [names.uz, names.ru, names.en, key]);
    }
    dataset.invalidate();
  }
  const saveCategory = (slug, names) => saveLookup("categories", slug, { names });

  // ---------------- SEVIMLILAR / TAQQOSLASH ----------------
  async function userId(email) {
    return (await ctx.pool().query(`INSERT INTO users(email,password_hash,role) VALUES($1,'external','user') ON CONFLICT (email) DO UPDATE SET email=EXCLUDED.email RETURNING id`, [email])).rows[0].id;
  }
  async function getFavorites(email) {
    if (!pool()) return (dataset.loadContent().favorites[email] || []).slice();
    return (await ctx.pool().query(`SELECT species_id FROM favorites WHERE user_id=$1 ORDER BY created_at DESC`, [await userId(email)])).rows.map((r) => r.species_id);
  }
  async function setFavorite(email, speciesId, on) {
    const ds = await dataset.get();
    if (!ds.byId.has(speciesId)) throw new ApiError(404, "Tur topilmadi.", "not_found");
    if (!pool()) {
      const c = dataset.loadContent(); const cur = new Set(c.favorites[email] || []);
      on ? cur.add(speciesId) : cur.delete(speciesId); c.favorites[email] = [...cur]; dataset.saveContent(); return;
    }
    const uid = await userId(email);
    if (on) await ctx.pool().query(`INSERT INTO favorites(user_id,species_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [uid, speciesId]);
    else await ctx.pool().query(`DELETE FROM favorites WHERE user_id=$1 AND species_id=$2`, [uid, speciesId]);
  }
  async function mergeFavorites(email, list) {
    for (const id of list.slice(0, 200)) { try { await setFavorite(email, id, true); } catch (_) {} }
    return getFavorites(email);
  }
  async function saveComparison(email, speciesIds) {
    if (!pool()) { const c = dataset.loadContent(); c.comparisons.push({ email, species_ids: speciesIds, at: new Date().toISOString() }); c.comparisons = c.comparisons.slice(-500); dataset.saveContent(); return; }
    await ctx.pool().query(`INSERT INTO comparisons(user_id,species_ids) VALUES($1,$2)`, [email ? await userId(email) : null, speciesIds]);
  }

  // ---------------- AUDIT ----------------
  async function audit(email, action, entity, entityId, details, ip) {
    try {
      if (!pool()) { const c = dataset.loadContent(); c.audit.push({ at: new Date().toISOString(), actor: email, action, entity, entity_id: String(entityId || ""), details: details || {}, ip: ip || "" }); c.audit = c.audit.slice(-500); dataset.saveContent(); }
      else await ctx.pool().query(`INSERT INTO audit_logs(actor,action,entity,entity_id,details,ip) VALUES($1,$2,$3,$4,$5::jsonb,$6)`, [email || "", action, entity, String(entityId || ""), JSON.stringify(details || {}), ip || ""]);
    } catch (e) { console.error("audit xatosi:", e.message); }
  }
  async function listAudit(limit = 100) {
    if (!pool()) return dataset.loadContent().audit.slice(-limit).reverse();
    return (await ctx.pool().query(`SELECT created_at AS at, actor, action, entity, entity_id, details, ip FROM audit_logs ORDER BY id DESC LIMIT $1`, [limit])).rows;
  }

  return { saveSpecies, deleteSpecies, saveSource, deleteSource, saveArea, deleteArea, saveArticle, deleteArticle, saveCategory, saveLookup,
    getFavorites, setFavorite, mergeFavorites, saveComparison, audit, listAudit, cleanSpecies };
}

module.exports = { createWrites, cleanSpecies, cleanSource, cleanArea, cleanArticle };
