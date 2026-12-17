// Kamyob Tabiat — Admin CMS API (turlar, hududlar, maqolalar, manbalar, kategoriyalar, media, audit, CSV).
const fs = require("fs");
const path = require("path");
const { wrap, ApiError, escapeHtml } = require("./lib");
const Q = require("./query");
const { TEXT_KEYS } = require("./dataset");

const NEW_FIELDS = ["names", "text", "scientific_name", "synonyms", "red_book_code", "iucn_code", "population", "is_uzbekistan", "region", "status_text", "source_ids", "gallery", "slug", "subcategory"];

// normallashtirilgan turni tahrirlash/yangilash uchun kirish shakliga qaytaradi
function rawToInput(sp) {
  const text = {}; for (const k of TEXT_KEYS) text[k] = { ...sp.text[k] };
  return { id: sp.id, slug: sp.slug, category: sp.category, subcategory: sp.subcategory, names: { ...sp.names }, scientific_name: sp.scientific_name, synonyms: [...sp.synonyms],
    aliases: sp.aliases, status_text: { ...sp.status_text }, text, red_book_code: sp.red_book_code, red_book_ref: sp.red_book_ref, iucn_code: sp.iucn_code, population: sp.population,
    population_trend: sp.population_trend, is_uzbekistan: sp.is_uzbekistan, country: sp.country, region: sp.region, province: sp.province, lat: sp.lat, lng: sp.lng,
    altitude: sp.altitude, size: sp.size, weight: sp.weight, lifespan: sp.lifespan, image: sp.image, gallery: [...sp.gallery], video: sp.video, audio: sp.audio,
    last_observed: sp.last_observed, international_protection: sp.international_protection, is_featured: sp.is_featured, source_ids: [...sp.source_ids], updated_at: sp.updated_at || null };
}

const CSV_TEXT = TEXT_KEYS.filter((k) => k !== "description");
const CSV_COLUMNS = ["id", "category", "slug", "scientific_name", "synonyms", "subcategory", "name_uz", "name_ru", "name_en", "aliases", "status_uz", "status_ru", "status_en",
  "description_uz", "description_ru", "description_en", ...CSV_TEXT.flatMap((k) => ["uz", "ru", "en"].map((l) => `${k}_${l}`)),
  "red_book_code", "red_book_ref", "iucn_code", "population", "population_trend", "is_uzbekistan", "country", "region", "province", "lat", "lng", "altitude", "size", "weight", "lifespan",
  "image", "video", "audio", "last_observed", "international_protection", "is_featured", "source_ids"];

function csvRowToPatch(row) {
  const has = (k) => row[k] !== undefined && String(row[k]).trim() !== "";
  const p = { names: {}, status_text: {}, text: {} };
  for (const k of ["category", "slug", "scientific_name", "synonyms", "subcategory", "aliases", "red_book_code", "red_book_ref", "iucn_code", "population", "population_trend", "is_uzbekistan", "country", "region", "province", "lat", "lng", "altitude", "size", "weight", "lifespan", "image", "video", "audio", "last_observed", "international_protection", "is_featured", "source_ids"])
    if (has(k)) p[k] = row[k];
  for (const l of ["uz", "ru", "en"]) {
    if (has("name_" + l)) p.names[l] = row["name_" + l];
    if (has("status_" + l)) p.status_text[l] = row["status_" + l];
    for (const k of TEXT_KEYS) if (has(`${k}_${l}`)) (p.text[k] = p.text[k] || {})[l] = row[`${k}_${l}`];
  }
  return p;
}
function mergePatch(base, p) {
  const o = JSON.parse(JSON.stringify(base));
  for (const [k, v] of Object.entries(p)) {
    if (k === "names" || k === "status_text") o[k] = { ...(o[k] || {}), ...v };
    else if (k === "text") for (const [tk, tv] of Object.entries(v)) o.text[tk] = { ...(o.text[tk] || {}), ...tv };
    else o[k] = v;
  }
  return o;
}

function mountAdmin(app, ctx) {
  const { dataset, writes } = ctx;
  const A = ctx.requireAdmin;
  const who = (req) => ctx.currentEmail(req);
  const log = async (req, action, entity, id, details) => {
    details = details || {};
    const { previous_value: previousValue, new_value: newValue, ...metadata } = details;
    await writes.audit(who(req), action, entity, id, metadata, req.ip);
    const pool = ctx.pool && ctx.pool();
    if (pool && ctx.dbReady()) await pool.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,previous_value,new_value,result,details)
      VALUES('admin',$1,$2,$3,$4,$5::jsonb,$6::jsonb,'success',$7::jsonb)`, [who(req) || "admin", action, entity, String(id || ""),
      previousValue == null ? null : JSON.stringify(previousValue), newValue == null ? null : JSON.stringify(newValue), JSON.stringify(metadata)]);
  };
  const idOf = (req) => { const n = Number(req.params.id); if (!Number.isInteger(n) || n < 1) throw new ApiError(400, "Noto'g'ri identifikator.", "validation_error"); return n; };

  require("./admin-ai").mountAdminAi(app, ctx);

  app.get("/api/admin/lookups", A, wrap(async (req, res) => {
    const ds = await dataset.get();
    res.json({ categories: ds.categories, redBook: ds.redBook, iucn: ds.iucn, regions: ds.regions, articleCategories: ds.articleCategories, sources: ds.sources,
      species: ds.species.map((s) => ({ id: s.id, slug: s.slug, name: s.names.uz })), areaTypes: dataset.AREA_TYPES, sourceTypes: dataset.SOURCE_TYPES, trends: dataset.TRENDS, mode: ctx.pool() && ctx.dbReady() ? "postgresql" : "local" });
  }));
  app.get("/api/admin/statistics", A, wrap(async (req, res) => {
    const ds = await dataset.get(); const st = Q.statistics(ds, "uz");
    res.json({ ...st, drafts: ds.articles.filter((a) => !a.is_published).length, species_without_sources: ds.species.filter((s) => !s.source_ids.length).length, species_without_scientific_name: ds.species.filter((s) => !s.scientific_name).length });
  }));

  // ---- turlar (yangi tuzilma). Eski {name_uz,...} formati ham ishlaydi: yangi maydon bo'lmasa eski handlerga o'tkaziladi ----
  const isNewShape = (b) => b && typeof b === "object" && (NEW_FIELDS.some((k) => b[k] !== undefined) || b.__v2);
  app.get("/api/admin/species/:id/full", A, wrap(async (req, res) => {
    const ds = await dataset.get(); const sp = ds.byId.get(idOf(req));
    if (!sp) throw new ApiError(404, "Tur topilmadi.", "not_found");
    res.json(rawToInput(sp));
  }));
  app.post("/api/admin/species", A, (req, res, next) => isNewShape(req.body) ? wrap(async () => {
    const id = await writes.saveSpecies(req.body); const saved = (await dataset.get()).byId.get(id);
    await log(req, "create", "species", id, { previous_value: null, new_value: saved ? rawToInput(saved) : req.body }); res.status(201).json({ ok: true, id });
  })(req, res, next) : next());
  app.put("/api/admin/species/:id", A, (req, res, next) => isNewShape(req.body) ? wrap(async () => {
    const id = idOf(req), before = (await dataset.get()).byId.get(id);
    if (!before) throw new ApiError(404, "Tur topilmadi.", "not_found");
    const previous = rawToInput(before); await writes.saveSpecies(req.body, id); const saved = (await dataset.get()).byId.get(id);
    await log(req, "update", "species", id, { previous_value: previous, new_value: saved ? rawToInput(saved) : req.body }); res.json({ ok: true, id });
  })(req, res, next) : next());
  // DELETE: eski handler ham ishlaydi, lekin audit va to'liq tozalash uchun bu yerda
  app.delete("/api/admin/species/:id", A, wrap(async (req, res) => {
    const id = idOf(req); await writes.deleteSpecies(id); await log(req, "delete", "species", id); res.json({ ok: true });
  }));

  // ---- CSV (kengaytirilgan ustunlar, mavjud qatorlarni to'ldirib yangilaydi) ----
  app.get("/api/admin/import-template", A, (req, res) => {
    const sample = { category: "animals", slug: "", scientific_name: "Panthera uncia", name_uz: "Namuna hayvon", name_en: "Example animal", description_uz: "O'zbekcha tavsif (majburiy).", red_book_code: "", iucn_code: "", is_uzbekistan: "false", lat: "41.0", lng: "69.3" };
    const q = (v) => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`;
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", "attachment; filename=turlar-namuna.csv");
    res.send("\uFEFF" + CSV_COLUMNS.join(",") + "\n" + CSV_COLUMNS.map((c) => q(sample[c] || "")).join(",") + "\n");
  });
  app.post("/api/admin/import-csv", A, (req, res) => {
    ctx.csvUpload.single("file")(req, res, async (err) => {
      try {
        if (err) throw new ApiError(400, err.message || "Faylni o'qishda xatolik.", "upload_error");
        if (!req.file) throw new ApiError(400, "Fayl tanlanmadi.", "validation_error");
        let rows;
        try { rows = ctx.parseCSV(req.file.buffer.toString("utf8").replace(/^\uFEFF/, ""), { columns: true, skip_empty_lines: true, trim: true, relax_column_count_less: true }); }
        catch (e) { throw new ApiError(400, "CSV faylni o'qib bo'lmadi: " + e.message, "csv_parse_error"); }
        if (!rows.length) throw new ApiError(400, "Faylda hech qanday qator topilmadi.", "validation_error");
        if (rows.length > 500) throw new ApiError(400, "Bir martada 500 tadan ortiq qator yuklab bo'lmaydi.", "validation_error");
        const out = { ok: true, created: 0, updated: 0, failed: [] };
        for (let i = 0; i < rows.length; i++) {
          try {
            const ds = await dataset.get(); const patch = csvRowToPatch(rows[i]);
            const id = Number(rows[i].id); const existing = Number.isInteger(id) && id > 0 ? ds.byId.get(id) : null;
            const base = existing ? rawToInput(existing) : { names: {}, status_text: {}, text: {}, source_ids: [] };
            await writes.saveSpecies(mergePatch(base, patch), existing ? existing.id : undefined);
            existing ? out.updated++ : out.created++;
          } catch (e) { out.failed.push({ row: i + 2, error: e.message }); }
        }
        await log(req, "import_csv", "species", "", { created: out.created, updated: out.updated, failed: out.failed.length });
        res.json(out);
      } catch (e) { const s = e.status || 500; res.status(s).json({ error: e.message, code: e.code || "error", status: s }); }
    });
  });

  // ---- umumiy CRUD: manbalar, hududlar, maqolalar ----
  const crud = (name, base, ent, listFn, saveFn, delFn) => {
    app.get(base, A, wrap(async (req, res) => { res.json({ results: await listFn(await dataset.get()) }); }));
    app.post(base, A, wrap(async (req, res) => { const id = await saveFn(req.body); const after = listFn(await dataset.get()).find((item) => Number(item.id) === Number(id)); await log(req, "create", ent, id, { previous_value: null, new_value: after || req.body }); res.status(201).json({ ok: true, id }); }));
    app.put(base + "/:id", A, wrap(async (req, res) => { const id = idOf(req), before = listFn(await dataset.get()).find((item) => Number(item.id) === id); await saveFn(req.body, id); const after = listFn(await dataset.get()).find((item) => Number(item.id) === id); await log(req, "update", ent, id, { previous_value: before || null, new_value: after || req.body }); res.json({ ok: true, id }); }));
    app.delete(base + "/:id", A, wrap(async (req, res) => { const id = idOf(req), before = listFn(await dataset.get()).find((item) => Number(item.id) === id); await delFn(id); await log(req, "delete", ent, id, { previous_value: before || null, new_value: null }); res.json({ ok: true }); }));
  };
  crud("sources", "/api/admin/sources", "source", (ds) => ds.sources, writes.saveSource, writes.deleteSource);
  crud("areas", "/api/admin/protected-areas", "protected_area", (ds) => ds.areas, writes.saveArea, writes.deleteArea);
  crud("articles", "/api/admin/articles", "article", (ds) => ds.articles, writes.saveArticle, writes.deleteArticle);

  app.put("/api/admin/categories/:slug", A, wrap(async (req, res) => {
    await writes.saveCategory(String(req.params.slug), (req.body || {}).names); await log(req, "update", "category", req.params.slug); res.json({ ok: true });
  }));
  app.put("/api/admin/lookups/:kind/:key", A, wrap(async (req, res) => {
    await writes.saveLookup(String(req.params.kind), req.params.key, req.body); await log(req, "update", "lookup:" + req.params.kind, req.params.key); res.json({ ok: true });
  }));
  app.get("/api/admin/audit", A, wrap(async (req, res) => { res.json({ results: await writes.listAudit(Math.min(Number(req.query.limit) || 100, 300)) }); }));

  // ---- media (faqat admin yuklagan fayllar; boshqa fayllar o'chirilmaydi) ----
  const imgDir = path.join(ctx.root, "img");
  const OWN = /^\d{10,}-[0-9a-f]{8}\.(jpg|png|webp|gif)$/;
  app.get("/api/admin/media", A, wrap(async (req, res) => {
    const files = fs.readdirSync(imgDir).filter((f) => /\.(jpe?g|png|webp|gif|avif|svg)$/i.test(f)).map((f) => { const st = fs.statSync(path.join(imgDir, f)); return { name: f, url: "/img/" + encodeURIComponent(f), size: st.size, uploaded: OWN.test(f), modified: st.mtime }; });
    res.json({ results: files.sort((a, b) => b.modified - a.modified) });
  }));
  app.delete("/api/admin/media/:name", A, wrap(async (req, res) => {
    const name = String(req.params.name);
    if (!OWN.test(name)) throw new ApiError(403, "Faqat admin yuklagan fayllarni o'chirish mumkin.", "forbidden");
    const ds = await dataset.get();
    if (ds.species.some((s) => s.image === name || s.gallery.some((g) => g.endsWith(name))) || ds.areas.some((a) => a.image === name))
      throw new ApiError(409, "Bu rasm biror yozuvda ishlatilmoqda.", "in_use");
    fs.unlink(path.join(imgDir, name), (e) => { if (e && e.code !== "ENOENT") return res.status(500).json({ error: "O'chirib bo'lmadi.", code: "server_error", status: 500 }); log(req, "delete", "media", name); res.json({ ok: true }); });
  }));
}

module.exports = { mountAdmin, rawToInput, csvRowToPatch, mergePatch, CSV_COLUMNS };
