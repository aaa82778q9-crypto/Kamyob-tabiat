// Admin-only AI research, candidate approval, notifications, reports and activity history.
const { wrap, ApiError } = require("./lib");
const { runResearch, classifyAdminCommand } = require("./researcher");
const Q = require("./query");

const MAX_SOURCES = 30;
const clip = (value, max) => String(value == null ? "" : value).trim().slice(0, max);
function requireDatabase(ctx) {
  const pool = ctx.pool && ctx.pool();
  if (!pool || !ctx.dbReady()) throw new ApiError(503, "AI administrator uchun PostgreSQL talab qilinadi.", "database_required");
  return pool;
}
function snapshot(row) {
  if (!row) return null;
  return {
    id: row.id, status: row.status, common_name: row.common_name, scientific_name: row.scientific_name,
    scientific_name_norm: row.scientific_name_norm, synonyms: row.synonyms || [], identifiers: row.identifiers || {}, category: row.category, description: row.description, habitat: row.habitat,
    geographic_location: row.geographic_location, conservation_status: row.conservation_status,
    image_references: row.image_references, source_urls: row.source_urls, discovery_date: row.discovery_date,
    verification_details: row.verification_details, public_species_id: row.public_species_id,
    version: row.updated_at ? new Date(row.updated_at).toISOString() : null
  };
}
function cleanCandidateDetails(raw, current) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new ApiError(400, "details JSON obyekt bo'lishi kerak.", "validation_error");
  const details = {
    common_name: clip(raw.common_name, 240), common_name_en: clip(raw.common_name_en, 240),
    scientific_name: clip(raw.scientific_name, 200), category: clip(raw.category, 40).toLowerCase(),
    synonyms: Array.isArray(raw.synonyms) ? [...new Set(raw.synonyms.map((x) => clip(x, 200)).filter(Boolean))].slice(0, 30) : [],
    identifiers: raw.identifiers && typeof raw.identifiers === "object" && !Array.isArray(raw.identifiers) ? {
      gbif_taxon_id: clip(raw.identifiers.gbif_taxon_id, 100), iucn_id: clip(raw.identifiers.iucn_id, 100), powo_id: clip(raw.identifiers.powo_id, 100)
    } : {},
    description: clip(raw.description, 5000), habitat: clip(raw.habitat, 3000),
    geographic_location: raw.geographic_location && typeof raw.geographic_location === "object" && !Array.isArray(raw.geographic_location) ? raw.geographic_location : {},
    conservation_status: clip(raw.conservation_status, 300),
    image_references: Array.isArray(raw.image_references) ? raw.image_references.map((x) => clip(x, 500)).filter(Boolean).slice(0, 10) : [],
    source_urls: Array.isArray(raw.source_urls) ? [...new Set(raw.source_urls.map((x) => clip(x, 500)).filter(Boolean))].slice(0, MAX_SOURCES) : [],
    discovery_date: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.discovery_date || "")) ? raw.discovery_date : current.discovery_date,
    verification_details: raw.verification_details && typeof raw.verification_details === "object" && !Array.isArray(raw.verification_details) ? raw.verification_details : current.verification_details || {}
  };
  const invalidSource = details.source_urls.some((value) => {
    try { const url = new URL(value); return url.protocol !== "https:" || !url.hostname || !!url.username || !!url.password; }
    catch (_) { return true; }
  });
  if (!details.scientific_name || !details.category || invalidSource)
    throw new ApiError(400, "Ilmiy nom, turkum va faqat HTTPS manbalar talab qilinadi.", "validation_error");
  return details;
}
function rowDetails(row) {
  return {
    common_name: row.common_name, common_name_en: "", scientific_name: row.scientific_name, category: row.category,
    synonyms: row.synonyms || [], identifiers: row.identifiers || {},
    description: row.description, habitat: row.habitat, geographic_location: row.geographic_location || {},
    conservation_status: row.conservation_status, image_references: row.image_references || [], source_urls: row.source_urls || [],
    discovery_date: row.discovery_date && new Date(row.discovery_date).toISOString ? new Date(row.discovery_date).toISOString().slice(0, 10) : row.discovery_date,
    verification_details: row.verification_details || {}
  };
}
function statusCode(value, ds) {
  const text = String(value || "").toUpperCase();
  const codes = new Set(ds.iucn.map((item) => item.code));
  const match = /\b(EX|EW|CR|EN|VU|NT|LC|DD|NE)\b/.exec(text);
  return match && codes.has(match[1]) ? match[1] : null;
}
function canonical(value) {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  return value;
}
function sameSnapshot(a, b) { return JSON.stringify(canonical(a)) === JSON.stringify(canonical(b)); }

function mountAdminAi(app, ctx) {
  const A = ctx.requireAdmin;
  const actor = (req) => ctx.currentEmail(req) || "admin";
  const activity = async (pool, req, action, entity, entityId, before, after, details = {}) => {
    await pool.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,previous_value,new_value,result,details)
      VALUES('admin',$1,$2,$3,$4,$5::jsonb,$6::jsonb,'success',$7::jsonb)`, [actor(req), action, entity, String(entityId || ""),
      before == null ? null : JSON.stringify(before), after == null ? null : JSON.stringify(after), JSON.stringify(details)]);
  };
  const candidateId = (req) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(400, "Noto'g'ri candidate ID.", "validation_error");
    return id;
  };
  const analytics = async (pool) => {
    const ds = await ctx.dataset.get();
    const recent = await pool.query(`SELECT COUNT(*) FILTER (WHERE created_at::date=CURRENT_DATE)::int AS today,
      COUNT(*) FILTER (WHERE created_at >= now()-interval '30 days')::int AS last_30_days FROM species WHERE is_public=TRUE`);
    const latest = (await pool.query(`SELECT id,name_uz,scientific_name,category,created_at FROM species WHERE is_public=TRUE ORDER BY created_at DESC,id DESC LIMIT 10`)).rows;
    return {
      global: Q.statistics(ds, "uz", "global"),
      uzbekistan: Q.statistics(ds, "uz", "uzbekistan"),
      new_species: { today: recent.rows[0].today, last_30_days: recent.rows[0].last_30_days, latest },
      generated_at: new Date().toISOString()
    };
  };

  app.get("/api/admin/ai/status", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx);
    const [config, active, lastRun, pending, unread, pendingArticles] = await Promise.all([
      pool.query("SELECT enabled,updated_by,updated_at FROM ai_research_config WHERE id=1"),
      pool.query("SELECT id,trigger,scope,started_at FROM ai_research_runs WHERE status='running' ORDER BY started_at DESC LIMIT 1"),
      pool.query("SELECT id,status,trigger,scope,started_at,completed_at,candidates_found,candidates_added,candidates_updated,error,report FROM ai_research_runs ORDER BY started_at DESC LIMIT 1"),
      pool.query("SELECT COUNT(*)::int AS count FROM species_candidates WHERE status='pending'"),
      pool.query("SELECT COUNT(*)::int AS count FROM notifications WHERE is_read=false"),
      pool.query("SELECT COUNT(*)::int AS count FROM ai_article_candidates WHERE status='pending'")
    ]);
    res.setHeader("Cache-Control", "no-store");
    res.json({ enabled: !!(config.rows[0] && config.rows[0].enabled), updated_by: config.rows[0] && config.rows[0].updated_by,
        active: active.rows[0] || null, last_run: lastRun.rows[0] || null, pending_count: pending.rows[0].count,
        pending_article_count: pendingArticles.rows[0].count, unread_notifications: unread.rows[0].count });
  }));

  app.get("/api/admin/ai/analytics", A, wrap(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.json(await analytics(requireDatabase(ctx)));
  }));

  app.get("/api/admin/ai/candidates", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx);
    const status = String(req.query.status || "pending");
    if (!["pending", "approved", "rejected", "archived", "all"].includes(status)) throw new ApiError(400, "Noto'g'ri status.", "validation_error");
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 300);
    const params = [];
    let where = "";
    if (status !== "all") { params.push(status); where = "WHERE c.status=$1"; }
    if (req.query.category) { params.push(String(req.query.category)); where += (where ? " AND" : "WHERE") + ` c.category=$${params.length}`; }
    const { rows } = await pool.query(`SELECT c.*,COALESCE((SELECT jsonb_agg(jsonb_build_object('id',s.id,'title',s.title,'url',s.url,'organization',s.organization,'retrieved_at',s.retrieved_at) ORDER BY s.retrieved_at DESC)
      FROM ai_research_sources s WHERE s.candidate_id=c.id),'[]'::jsonb) AS sources FROM species_candidates c ${where} ORDER BY c.discovery_date DESC,c.id DESC LIMIT $${params.length + 1}`, [...params, limit]);
    res.setHeader("Cache-Control", "no-store");
    res.json({ results: rows.map((row) => ({ ...row, details: rowDetails(row) })) });
  }));

  app.get("/api/admin/ai/articles", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), status = String(req.query.status || "pending");
    if (!["pending", "approved", "rejected", "archived", "all"].includes(status)) throw new ApiError(400, "Maqola taklifi statusi noto'g'ri.", "validation_error");
    const params = [];
    const where = status === "all" ? "" : (params.push(status), "WHERE c.status=$1");
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 300);
    const { rows } = await pool.query(`SELECT c.*,r.status AS research_status,r.scope AS research_scope
      FROM ai_article_candidates c LEFT JOIN ai_article_research_runs r ON r.id=c.research_run_id
      ${where} ORDER BY c.created_at DESC,c.id DESC LIMIT $${params.length + 1}`, [...params, limit]);
    res.setHeader("Cache-Control", "no-store");
    res.json({ results: rows });
  }));

  app.get("/api/admin/ai/article-runs", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
    const { rows } = await pool.query("SELECT * FROM ai_article_research_runs ORDER BY started_at DESC LIMIT $1", [limit]);
    res.json({ results: rows });
  }));

  app.put("/api/admin/ai/candidates/:id", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), id = candidateId(req);
    const found = await pool.query("SELECT * FROM species_candidates WHERE id=$1", [id]);
    if (!found.rowCount) throw new ApiError(404, "AI topilma topilmadi.", "not_found");
    const current = found.rows[0], before = snapshot(current);
    if (current.status !== "pending") throw new ApiError(409, "Faqat pending topilmalarni tahrirlash mumkin.", "invalid_state");
    const details = cleanCandidateDetails(req.body && req.body.details, rowDetails(current));
    const saved = await pool.query(`UPDATE species_candidates SET common_name=$1,scientific_name=$2,scientific_name_norm=$3,synonyms=$4::jsonb,identifiers=$5::jsonb,
      category=$6,description=$7,habitat=$8,geographic_location=$9::jsonb,conservation_status=$10,image_references=$11::jsonb,source_urls=$12::jsonb,
      discovery_date=$13,verification_details=$14::jsonb,updated_at=now() WHERE id=$15 AND status='pending'`, [details.common_name || details.common_name_en, details.scientific_name,
      require("./researcher").normalizeScientificName(details.scientific_name), JSON.stringify(details.synonyms), JSON.stringify(details.identifiers), details.category,
      details.description, details.habitat, JSON.stringify(details.geographic_location), details.conservation_status, JSON.stringify(details.image_references), JSON.stringify(details.source_urls),
      details.discovery_date, JSON.stringify(details.verification_details), id]);
    if (!saved.rowCount) throw new ApiError(409, "Topilma tahrir vaqtida ko'rib chiqildi.", "invalid_state");
    const updated = (await pool.query("SELECT * FROM species_candidates WHERE id=$1", [id])).rows[0];
    await activity(pool, req, "candidate_edited", "species_candidate", id, before, snapshot(updated));
    res.json({ ok: true, candidate: { ...updated, details: rowDetails(updated) } });
  }));

  app.post("/api/admin/ai/articles/:id/action", A, ctx.requireApprovalOwner, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), id = Number(req.params.id), action = String((req.body || {}).action || ""), notes = clip((req.body || {}).notes, 2000);
    if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(400, "Noto'g'ri maqola taklifi ID.", "validation_error");
    if (!["approve", "reject", "archive"].includes(action)) throw new ApiError(400, "Maqola uchun amal noto'g'ri.", "validation_error");
    const client = await pool.connect();
    let publicArticleId = null;
    try {
      await client.query("BEGIN");
      const locked = await client.query("SELECT * FROM ai_article_candidates WHERE id=$1 FOR UPDATE", [id]);
      if (!locked.rowCount) throw new ApiError(404, "AI maqola taklifi topilmadi.", "not_found");
      const row = locked.rows[0];
      if (row.status !== "pending") throw new ApiError(409, "Faqat ko'rib chiqilayotgan taklif uchun amal bajarish mumkin.", "invalid_state");

      if (action === "approve") {
        const title = row.title || {}, excerpt = row.excerpt || {}, content = row.content || {};
        const urls = Array.isArray(row.source_urls) ? row.source_urls : [];
        if (!title.uz || !title.en || !content.uz || !content.en || !urls.length)
          throw new ApiError(400, "Tasdiqlash uchun o'zbekcha/inglizcha sarlavha va matn hamda manba kerak.", "incomplete_article");
        const category = await client.query("SELECT id FROM article_categories WHERE slug=$1", [row.category]);
        if (!category.rowCount) throw new ApiError(409, "Maqola bo'limi bazada topilmadi.", "invalid_category");
        let sourceId = null;
        const firstUrl = urls[0];
        const existingSource = await client.query("SELECT id FROM sources WHERE url=$1 ORDER BY id LIMIT 1", [firstUrl]);
        if (existingSource.rowCount) sourceId = existingSource.rows[0].id;
        else {
          const parsed = new URL(firstUrl);
          sourceId = (await client.query("INSERT INTO sources(title,organization,url,type) VALUES($1,$2,$3,'website') RETURNING id",
            [row.source_titles && row.source_titles[firstUrl] || parsed.hostname, parsed.hostname, firstUrl])).rows[0].id;
        }
        const { slugify } = require("./lib");
        const baseSlug = slugify(title.en || title.uz) || `ai-news-${id}`;
        let slug = baseSlug, suffix = 2;
        while ((await client.query("SELECT 1 FROM articles WHERE slug=$1 LIMIT 1", [slug])).rowCount) slug = `${baseSlug}-${suffix++}`;
        const tags = Array.isArray(row.tags) ? row.tags : [];
        publicArticleId = (await client.query(`INSERT INTO articles(slug,category_id,author,tags,source_id,is_published,publication_date)
          VALUES($1,$2,'Kamyob Tabiat tahririyati',$3,$4,TRUE,COALESCE($5::date,CURRENT_DATE)) RETURNING id`,
        [slug, category.rows[0].id, tags, sourceId, row.event_date])).rows[0].id;
        for (const lang of ["uz", "ru", "en"]) {
          await client.query(`INSERT INTO article_translations(article_id,lang,title,excerpt,content) VALUES($1,$2,$3,$4,$5)`,
            [publicArticleId, lang, clip(title[lang], 240) || clip(title.en, 240), clip(excerpt[lang], 700), clip(content[lang], 20000) || clip(content.en, 20000)]);
        }
      }

      const nextStatus = action === "approve" ? "approved" : action === "reject" ? "rejected" : "archived";
      await client.query("UPDATE ai_article_candidates SET status=$1,reviewed_by=$2,reviewed_at=now(),public_article_id=$3,updated_at=now() WHERE id=$4",
        [nextStatus, actor(req), publicArticleId, id]);
      await client.query("INSERT INTO ai_article_approvals(candidate_id,action,admin_email,notes,public_article_id) VALUES($1,$2,$3,$4,$5)",
        [id, action, actor(req), notes, publicArticleId]);
      await client.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,previous_value,new_value,result,details)
        VALUES('admin',$1,$2,'ai_article_candidate',$3,$4::jsonb,$5::jsonb,'success',$6::jsonb)`,
      [actor(req), `article_${action}`, String(id), JSON.stringify({ status: row.status }), JSON.stringify({ status: nextStatus, public_article_id: publicArticleId }), JSON.stringify({ notes })]);
      await client.query("COMMIT");
    } catch (error) { try { await client.query("ROLLBACK"); } catch (_) {} throw error; }
    finally { client.release(); }
    ctx.dataset.invalidate();
    res.json({ ok: true, action, status: action === "approve" ? "approved" : action === "reject" ? "rejected" : "archived", public_article_id: publicArticleId });
  }));

  app.post("/api/admin/ai/candidates/:id/action", A, ctx.requireApprovalOwner, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), id = candidateId(req), action = String((req.body || {}).action || ""), notes = clip((req.body || {}).notes, 2000);
    if (!["approve", "reject", "request_review", "archive"].includes(action)) throw new ApiError(400, "Noto'g'ri admin amali.", "validation_error");
    const client = await pool.connect();
    let publicSpeciesId = null;
    let nextStatus = "pending";
    try {
      await client.query("BEGIN");
      const locked = await client.query("SELECT * FROM species_candidates WHERE id=$1 FOR UPDATE", [id]);
      if (!locked.rowCount) throw new ApiError(404, "AI topilma topilmadi.", "not_found");
      const row = locked.rows[0], old = snapshot(row);
      if (row.status !== "pending") throw new ApiError(409, "Faqat pending topilma uchun amal bajarish mumkin.", "invalid_state");
      if (action === "approve") {
        const details = rowDetails(row);
        if (!(details.common_name || details.common_name_en) || !details.description || !details.source_urls.length)
          throw new ApiError(400, "Tasdiqlashdan oldin umumiy nom, tavsif va kamida bitta ilmiy manbani kiriting.", "incomplete_candidate");
        const ds = await ctx.dataset.get();
        const normalizeName = require("./researcher").normalizeScientificName;
        const candidateNames = new Set([details.scientific_name, ...details.synonyms].map(normalizeName));
        if (ds.species.some((species) => [species.scientific_name, ...(Array.isArray(species.synonyms) ? species.synonyms : String(species.synonyms || "").split(","))]
          .some((name) => candidateNames.has(normalizeName(name)))))
          throw new ApiError(409, "Bu ilmiy nom public katalogda allaqachon mavjud.", "duplicate_species");
        const sourceIds = [];
        for (const sourceUrl of details.source_urls) {
          let source = ds.sources.find((item) => item.url === sourceUrl);
          if (!source) {
            const parsed = new URL(sourceUrl);
            const sourceId = await ctx.writes.saveSource({ title: details.verification_details.source_titles && details.verification_details.source_titles[0] || parsed.hostname,
              organization: parsed.hostname, url: sourceUrl, type: /iucnredlist|iucn\.org/i.test(parsed.hostname) ? "iucn" : /doi\.org|springer|nature\.com|sciencedirect/i.test(parsed.hostname) ? "paper" : "database" });
            source = { id: sourceId };
            ds.sources.push(source);
          }
          sourceIds.push(source.id);
        }
        const location = details.geographic_location || {};
        const countries = Array.isArray(location.countries) ? location.countries.join(", ") : String(location.country || "");
        const isUzbekistan = /uzbekistan|o['’`ʻ]?zbekiston/i.test(countries + " " + JSON.stringify(location));
        const common = details.common_name || details.common_name_en;
        const iucnCode = statusCode(details.conservation_status, ds);
        const directImages = details.image_references.filter((url) => /\.(?:jpe?g|png|webp|avif)(?:$|[?#])/i.test(url));
        const publicInput = {
          category: details.category, names: { uz: common, ru: "", en: details.common_name_en || (details.common_name ? "" : common) },
          scientific_name: details.scientific_name, aliases: "", synonyms: details.synonyms,
          status_text: { uz: details.conservation_status, ru: "", en: details.conservation_status },
          text: { description: { uz: details.description, ru: "", en: details.description }, habitat: { uz: details.habitat, ru: "", en: details.habitat },
            distribution: { uz: countries || JSON.stringify(location), ru: "", en: countries || JSON.stringify(location) } },
          iucn_code: iucnCode, red_book_code: null, is_uzbekistan: isUzbekistan, country: countries,
          image: directImages[0] || "", gallery: directImages.slice(1), source_ids: sourceIds
        };
        publicSpeciesId = await ctx.writes.saveSpecies(publicInput, row.public_species_id || undefined, client, true);
      }
      nextStatus = action === "approve" ? "approved" : action === "reject" ? "rejected" : action === "archive" ? "archived" : "pending";
      await client.query(`UPDATE species_candidates SET status=$1,reviewed_by=$2,reviewed_at=now(),public_species_id=COALESCE($3,public_species_id),updated_at=now(),
        verification_details=CASE WHEN $4='request_review' THEN verification_details || '{"review_requested":true}'::jsonb ELSE verification_details END WHERE id=$5`,
      [nextStatus, actor(req), publicSpeciesId, action, id]);
      await client.query(`INSERT INTO admin_approvals(candidate_id,action,admin_email,notes,previous_status,new_status) VALUES($1,$2,$3,$4,$5,$6)`,
        [id, action, actor(req), notes, old.status, nextStatus]);
      const updated = (await client.query("SELECT * FROM species_candidates WHERE id=$1", [id])).rows[0];
      await client.query("UPDATE notifications SET is_read=true WHERE candidate_id=$1", [id]);
      await client.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,previous_value,new_value,result,details)
        VALUES('admin',$1,$2,'species_candidate',$3,$4::jsonb,$5::jsonb,'success',$6::jsonb)`,
      [actor(req), action, String(id), JSON.stringify(old), JSON.stringify(snapshot(updated)), JSON.stringify({ notes, public_species_id: publicSpeciesId })]);
      await client.query("COMMIT");
    } catch (error) { try { await client.query("ROLLBACK"); } catch (_) {} throw error; }
    finally { client.release(); }
    ctx.dataset.invalidate();
    res.json({ ok: true, action, status: nextStatus, public_species_id: publicSpeciesId });
  }));

  // Telegram bot: faqat X-Bot-Key bilan, pending hayvonni tasdiqlab e'lon qiladi.
  app.post("/api/bot/candidates/:id/approve", require("./bot-api").botRequestLog, require("./bot-api").botAuth, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), id = candidateId(req), notes = "Telegram botda admin tasdiqladi";
    const botActor = "telegram-bot (admin)";
    const client = await pool.connect();
    let publicSpeciesId = null;
    try {
      await client.query("BEGIN");
      const locked = await client.query("SELECT * FROM species_candidates WHERE id=$1 FOR UPDATE", [id]);
      if (!locked.rowCount) throw new ApiError(404, "AI topilma topilmadi.", "not_found");
      const row = locked.rows[0], old = snapshot(row);
      if (row.status !== "pending") throw new ApiError(409, "Faqat pending topilma uchun amal bajarish mumkin.", "invalid_state");
      const details = rowDetails(row);
      if (!(details.common_name || details.common_name_en) || !details.description || !details.source_urls.length)
        throw new ApiError(400, "Tasdiqlashdan oldin umumiy nom, tavsif va kamida bitta manba kerak.", "incomplete_candidate");
      const ds = await ctx.dataset.get();
      const normalizeName = require("./researcher").normalizeScientificName;
      const candidateNames = new Set([details.scientific_name, ...details.synonyms].map(normalizeName));
      if (ds.species.some((species) => [species.scientific_name, ...(Array.isArray(species.synonyms) ? species.synonyms : String(species.synonyms || "").split(","))]
        .some((name) => candidateNames.has(normalizeName(name)))))
        throw new ApiError(409, "Bu ilmiy nom public katalogda allaqachon mavjud.", "duplicate_species");
      const sourceIds = [];
      for (const sourceUrl of details.source_urls) {
        let source = ds.sources.find((item) => item.url === sourceUrl);
        if (!source) {
          const parsed = new URL(sourceUrl);
          const sourceId = await ctx.writes.saveSource({ title: parsed.hostname, organization: parsed.hostname, url: sourceUrl,
            type: /iucnredlist|iucn\.org/i.test(parsed.hostname) ? "iucn" : "database" });
          source = { id: sourceId };
          ds.sources.push(source);
        }
        sourceIds.push(source.id);
      }
      const location = details.geographic_location || {};
      const countries = Array.isArray(location.countries) ? location.countries.join(", ") : String(location.country || "");
      const common = details.common_name || details.common_name_en;
      const iucnCode = statusCode(details.conservation_status, ds);
      const directImages = details.image_references.filter((url) => /\.(?:jpe?g|png|webp|avif)(?:$|[?#])/i.test(url));
      const publicInput = {
        category: details.category, names: { uz: common, ru: "", en: details.common_name_en || common },
        scientific_name: details.scientific_name, aliases: "", synonyms: details.synonyms,
        status_text: { uz: details.conservation_status, ru: "", en: details.conservation_status },
        text: { description: { uz: details.description, ru: "", en: details.description }, habitat: { uz: details.habitat, ru: "", en: details.habitat },
          distribution: { uz: countries, ru: "", en: countries } },
        iucn_code: iucnCode, red_book_code: null, is_uzbekistan: false, country: countries,
        image: directImages[0] || "", gallery: directImages.slice(1), source_ids: sourceIds
      };
      publicSpeciesId = await ctx.writes.saveSpecies(publicInput, row.public_species_id || undefined, client, true);
      await client.query("UPDATE species_candidates SET status='approved',reviewed_by=$1,reviewed_at=now(),public_species_id=$2,updated_at=now() WHERE id=$3",
        [botActor, publicSpeciesId, id]);
      await client.query("INSERT INTO admin_approvals(candidate_id,action,admin_email,notes,previous_status,new_status) VALUES($1,'approve',$2,$3,$4,'approved')",
        [id, botActor, notes, old.status]);
      const updated = (await client.query("SELECT * FROM species_candidates WHERE id=$1", [id])).rows[0];
      await client.query("UPDATE notifications SET is_read=true WHERE candidate_id=$1", [id]);
      await client.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,previous_value,new_value,result,details)
        VALUES('admin',$1,'approve','species_candidate',$2,$3::jsonb,$4::jsonb,'success',$5::jsonb)`,
      [botActor, String(id), JSON.stringify(old), JSON.stringify(snapshot(updated)), JSON.stringify({ notes, public_species_id: publicSpeciesId })]);
      await client.query("COMMIT");
    } catch (error) { try { await client.query("ROLLBACK"); } catch (_) {} throw error; }
    finally { client.release(); }
    ctx.dataset.invalidate();
    res.json({ ok: true, status: "approved", public_species_id: publicSpeciesId });
  }));

  app.get("/api/admin/ai/notifications", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx);
    const rows = await pool.query(`SELECT n.*,c.scientific_name,c.common_name,c.conservation_status,c.status AS candidate_status FROM notifications n LEFT JOIN species_candidates c ON c.id=n.candidate_id
      ORDER BY n.created_at DESC LIMIT 200`);
    res.json({ results: rows.rows });
  }));
  app.post("/api/admin/ai/notifications/:id/read", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) throw new ApiError(400, "Noto'g'ri notification ID.", "validation_error");
    const updated = await pool.query("UPDATE notifications SET is_read=true WHERE id=$1", [id]);
    if (!updated.rowCount) throw new ApiError(404, "Bildirishnoma topilmadi.", "not_found");
    res.json({ ok: true });
  }));
  app.get("/api/admin/ai/runs", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx);
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    const rows = await pool.query("SELECT * FROM ai_research_runs ORDER BY started_at DESC LIMIT $1", [limit]);
    res.json({ results: rows.rows });
  }));
  app.get("/api/admin/ai/activity", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx);
    const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 300);
    const rows = await pool.query("SELECT * FROM activity_logs ORDER BY created_at DESC LIMIT $1", [limit]);
    res.json({ results: rows.rows });
  }));
  app.post("/api/admin/ai/activity/:id/restore", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), logId = Number(req.params.id);
    if (!Number.isSafeInteger(logId) || logId < 1) throw new ApiError(400, "Noto'g'ri activity ID.", "validation_error");
    const entry = await pool.query("SELECT * FROM activity_logs WHERE id=$1", [logId]);
    if (!entry.rowCount || !entry.rows[0].previous_value)
      throw new ApiError(404, "Tiklash uchun oldingi qiymat topilmadi.", "not_found");
    const log = entry.rows[0], previous = log.previous_value;
    if (log.entity === "species" && log.action === "update" && previous.names && previous.text && log.new_value) {
      const id = Number(log.entity_id), client = await pool.connect();
      try {
        await client.query("BEGIN");
        const locked = await client.query("SELECT id FROM species WHERE id=$1 FOR UPDATE", [id]);
        if (!locked.rowCount) throw new ApiError(404, "Public tur topilmadi.", "not_found");
        ctx.dataset.invalidate();
        const currentSpecies = (await ctx.dataset.get()).byId.get(id);
        const { rawToInput } = require("./admin");
        const current = currentSpecies && rawToInput(currentSpecies);
        if (!current || !sameSnapshot(current, log.new_value)) throw new ApiError(409, "Tur keyinroq o'zgargan; eskirgan snapshotni tiklash rad etildi.", "stale_restore");
        const restoreTime = (await client.query("SELECT now() AS at")).rows[0].at;
        await ctx.writes.saveSpecies(previous, id, client);
        await client.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,previous_value,new_value,result,details)
          VALUES('admin',$1,'species_restored','species',$2,$3::jsonb,$4::jsonb,'success',$5::jsonb)`,
        [actor(req), String(id), JSON.stringify(current), JSON.stringify({ ...previous, updated_at: restoreTime }), JSON.stringify({ restored_from_activity_id: logId })]);
        await client.query("COMMIT");
      } catch (error) { try { await client.query("ROLLBACK"); } catch (_) {} throw error; }
      finally { client.release(); }
      ctx.dataset.invalidate();
      return res.json({ ok: true, species_id: id, restored_from_activity_id: logId });
    }
    if (log.entity !== "species_candidate") throw new ApiError(409, "Bu obyekt turi uchun avtomatik tiklash qo'llab-quvvatlanmaydi.", "restore_not_supported");
    if (log.action === "approve" && log.new_value && log.new_value.status === "approved" && log.new_value.public_species_id) {
      const id = Number(log.entity_id), speciesId = Number(log.new_value.public_species_id), client = await pool.connect();
      try {
        await client.query("BEGIN");
        const lockedCandidate = await client.query("SELECT * FROM species_candidates WHERE id=$1 FOR UPDATE", [id]);
        if (!lockedCandidate.rowCount || !sameSnapshot(snapshot(lockedCandidate.rows[0]), log.new_value))
          throw new ApiError(409, "Topilma tasdiqdan keyin o'zgargan; eskirgan snapshotni tiklash rad etildi.", "stale_restore");
        const lockedSpecies = await client.query("SELECT id,is_public FROM species WHERE id=$1 FOR UPDATE", [speciesId]);
        if (!lockedSpecies.rowCount || !lockedSpecies.rows[0].is_public) throw new ApiError(409, "Public tur allaqachon yashirilgan yoki o'chirilgan.", "stale_restore");
        await client.query("UPDATE species SET is_public=FALSE,updated_at=now() WHERE id=$1", [speciesId]);
        const restored = await client.query(`UPDATE species_candidates SET status='pending',common_name=$1,scientific_name=$2,scientific_name_norm=$3,synonyms=$4::jsonb,identifiers=$5::jsonb,
          category=$6,description=$7,habitat=$8,geographic_location=$9::jsonb,conservation_status=$10,image_references=$11::jsonb,source_urls=$12::jsonb,
          discovery_date=$13,verification_details=$14::jsonb,public_species_id=$15,reviewed_by=NULL,reviewed_at=NULL,updated_at=now() WHERE id=$16 RETURNING *`,
        [previous.common_name, previous.scientific_name, previous.scientific_name_norm, JSON.stringify(previous.synonyms || []), JSON.stringify(previous.identifiers || {}),
          previous.category, previous.description, previous.habitat, JSON.stringify(previous.geographic_location || {}), previous.conservation_status,
          JSON.stringify(previous.image_references || []), JSON.stringify(previous.source_urls || []), previous.discovery_date,
          JSON.stringify(previous.verification_details || {}), speciesId, id]);
        await client.query("UPDATE notifications SET is_read=false WHERE candidate_id=$1", [id]);
        await client.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,previous_value,new_value,result,details)
          VALUES('admin',$1,'approval_rolled_back','species_candidate',$2,$3::jsonb,$4::jsonb,'success',$5::jsonb)`,
        [actor(req), String(id), JSON.stringify(snapshot(lockedCandidate.rows[0])), JSON.stringify(snapshot(restored.rows[0])), JSON.stringify({ public_species_id: speciesId, restored_from_activity_id: logId })]);
        await client.query("COMMIT");
      } catch (error) { try { await client.query("ROLLBACK"); } catch (_) {} throw error; }
      finally { client.release(); }
      ctx.dataset.invalidate();
      return res.json({ ok: true, candidate_id: id, status: "pending", public_species_id: speciesId });
    }
    if (previous.status === "approved" || previous.public_species_id)
      throw new ApiError(409, "Faqat approval amali yaratilgan public turni tiklash mumkin.", "restore_not_supported");
    const id = Number(log.entity_id), currentResult = await pool.query("SELECT * FROM species_candidates WHERE id=$1", [id]);
    if (!currentResult.rowCount) throw new ApiError(404, "AI topilma topilmadi.", "not_found");
    const current = currentResult.rows[0];
    if (log.new_value && (current.status !== log.new_value.status || (log.new_value.version && snapshot(current).version !== log.new_value.version)))
      throw new ApiError(409, "Topilma keyinroq o'zgargan; eskirgan snapshotni tiklash rad etildi.", "stale_restore");
    const before = snapshot(current);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const restored = await client.query(`UPDATE species_candidates SET status=$1,common_name=$2,scientific_name=$3,scientific_name_norm=$4,synonyms=$5::jsonb,identifiers=$6::jsonb,
        category=$7,description=$8,habitat=$9,geographic_location=$10::jsonb,conservation_status=$11,image_references=$12::jsonb,source_urls=$13::jsonb,
        discovery_date=$14,verification_details=$15::jsonb,public_species_id=$16,reviewed_by=NULL,reviewed_at=NULL,updated_at=now()
        WHERE id=$17 AND date_trunc('milliseconds',updated_at)=date_trunc('milliseconds',$18::timestamptz) AND status=$19 RETURNING *`, [previous.status, previous.common_name, previous.scientific_name, previous.scientific_name_norm,
        JSON.stringify(previous.synonyms || []), JSON.stringify(previous.identifiers || {}), previous.category, previous.description, previous.habitat,
        JSON.stringify(previous.geographic_location || {}), previous.conservation_status, JSON.stringify(previous.image_references || []), JSON.stringify(previous.source_urls || []),
        previous.discovery_date, JSON.stringify(previous.verification_details || {}), previous.public_species_id || null, id, current.updated_at, current.status]);
      if (!restored.rowCount) throw new ApiError(409, "Tiklash vaqtida topilma holati o'zgardi.", "stale_restore");
      await client.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,previous_value,new_value,result,details)
        VALUES('admin',$1,'candidate_restored','species_candidate',$2,$3::jsonb,$4::jsonb,'success',$5::jsonb)`,
      [actor(req), String(id), JSON.stringify(before), JSON.stringify(snapshot(restored.rows[0])), JSON.stringify({ restored_from_activity_id: logId })]);
      await client.query("COMMIT");
    } catch (error) { try { await client.query("ROLLBACK"); } catch (_) {} throw error; }
    finally { client.release(); }
    res.json({ ok: true, candidate_id: id, status: previous.status });
  }));
  app.post("/api/admin/ai/research", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), scope = req.body && req.body.scope === "uzbekistan" ? "uzbekistan" : "global";
    const { rows } = await pool.query("SELECT enabled FROM ai_research_config WHERE id=1");
    if (!rows[0]) throw new ApiError(503, "Research konfiguratsiyasi migratsiyada mavjud emas.", "migration_required");
    const task = runResearch(pool, ctx.env, { trigger: "admin", scope, force: true });
    task.catch((error) => console.error("Admin AI research failed:", error.message));
    res.status(202).json({ accepted: true, scope, enabled: rows[0].enabled, message: "Tadqiqot navbatga olindi; natijani Research runs bo'limida kuzating." });
  }));
  app.post("/api/admin/ai/articles/research", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx);
    const allowedScopes = new Set(["both", "uzbekistan", "global"]);
    const scope = allowedScopes.has(String(req.body && req.body.scope)) ? String(req.body.scope) : "both";
    const task = require("./researcher").runArticleResearch(pool, ctx.env, { trigger: "admin", scope, force: true });
    task.catch((error) => console.error("Admin AI article research failed:", error.message));
    res.status(202).json({ accepted: true, scope, message: "Yangilik va ilmiy maqola qidiruvi boshlandi. Natijalar AI Researcher bo'limida draft sifatida ko'rinadi." });
  }));
  app.post("/api/admin/ai/control", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), enabled = (req.body || {}).enabled;
    if (typeof enabled !== "boolean") throw new ApiError(400, "enabled boolean bo'lishi kerak.", "validation_error");
    const previous = await pool.query("SELECT enabled,updated_by,updated_at FROM ai_research_config WHERE id=1");
    const updated = await pool.query(`UPDATE ai_research_config SET enabled=$1,updated_by=$2,updated_at=now() WHERE id=1 RETURNING *`, [enabled, actor(req)]);
    if (!updated.rowCount) throw new ApiError(503, "Research konfiguratsiyasi topilmadi.", "migration_required");
    await activity(pool, req, enabled ? "research_resumed" : "research_paused", "ai_research_config", 1, previous.rows[0], updated.rows[0]);
    res.json({ ok: true, enabled: updated.rows[0].enabled });
  }));

  app.post("/api/admin/ai/chat", A, wrap(async (req, res) => {
    const pool = requireDatabase(ctx), text = clip(req.body && req.body.message, 500);
    if (text.length < 2) throw new ApiError(400, "Buyruqni kiriting.", "validation_error");
    const command = await classifyAdminCommand(ctx.env, text);
    if (command.intent === "article_research") {
      const task = require("./researcher").runArticleResearch(pool, ctx.env, { trigger: "admin_chat", scope: command.scope, force: true });
      task.catch((error) => console.error("Admin chat article research failed:", error.message));
      return res.status(202).json({ intent: command.intent, answer: "Ilmiy yangiliklar qidiruvi boshlandi. Takliflar saytga avtomatik chiqmaydi; avval admin tasdig'idan o'tadi." });
    }
    if (command.intent === "research") {
      const task = runResearch(pool, ctx.env, { trigger: "admin_chat", scope: command.scope, force: true });
      task.catch((error) => console.error("Admin chat research failed:", error.message));
      return res.status(202).json({ intent: command.intent, answer: "Tadqiqot boshlandi. Natija va xatolarni AI faoliyati bo'limida ko'rishingiz mumkin." });
    }
    if (command.intent === "statistics") {
      const report = await analytics(pool), stats = report.global;
      return res.json({ intent: command.intent, answer: `Ochiq katalog: ${stats.totals.species} tur; hayvonlar ${stats.totals.animals}, qushlar ${stats.totals.birds}, o'simliklar ${stats.totals.plants}, baliqlar ${stats.totals.fish}; O'zbekiston ${report.uzbekistan.totals.species}. Bugun ${report.new_species.today}, oxirgi 30 kunda ${report.new_species.last_30_days} ta tur qo'shilgan. Pending va rejected turlar kiritilmagan.`, data: report });
    }
    if (command.intent === "candidates") {
      const params = [command.scope === "uzbekistan" ? "%uzbekistan%" : "%", 100];
      const categoryClause = command.category ? " AND category=$3" : "";
      if (command.category) params.push(command.category);
      const { rows } = await pool.query(`SELECT id,common_name,scientific_name,category,conservation_status,source_urls,discovery_date,verification_details
        FROM species_candidates WHERE status='pending' AND ($1='%' OR lower(geographic_location::text) LIKE $1)${categoryClause} ORDER BY discovery_date DESC,id DESC LIMIT $2`, params);
      const list = rows.map((row) => ({ id: row.id, name: row.common_name || row.scientific_name, scientific_name: row.scientific_name, category: row.category,
        conservation_status: row.conservation_status, discovery_date: row.discovery_date, source: (row.source_urls || [])[0], review_url: `/admin.html#ai-candidate-${row.id}` }));
      return res.json({ intent: command.intent, answer: list.length ? `Tasdiq kutayotgan ${list.length} ta mos topilma topildi.` : "Mos pending topilmalar topilmadi.", candidates: list });
    }
    if (command.intent === "report") {
      const runs = await pool.query("SELECT id,status,scope,started_at,completed_at,candidates_found,candidates_added,candidates_updated,error FROM ai_research_runs ORDER BY started_at DESC LIMIT 5");
      const pending = await pool.query("SELECT COUNT(*)::int AS count FROM species_candidates WHERE status='pending'");
      const report = await analytics(pool);
      return res.json({ intent: command.intent, answer: `So'nggi 5 tadqiqot holati va katalog analitikasi tayyor. Tasdiq kutayotgan topilmalar: ${pending.rows[0].count}.`, pending_count: pending.rows[0].count, runs: runs.rows, analytics: report });
    }
    return res.json({ intent: "unknown", answer: "Buyruq tushunilmadi. Pending topilmalar, bugungi hisobot, statistika yoki O'zbekiston/global tadqiqotini so'rang. Chat orqali tasdiqlash yoki rad etish mumkin emas." });
  }));
}

module.exports = { mountAdminAi, rowDetails, cleanCandidateDetails, statusCode };