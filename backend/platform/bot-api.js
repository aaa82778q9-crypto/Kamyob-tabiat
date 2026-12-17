// Telegram bot uchun: topilmalarni species_candidates ga 'pending' qilib qo'shadi.
const crypto = require("crypto");
const { normalizeScientificName } = require("./researcher");

const CATEGORIES = ["animals", "birds", "plants", "underwater", "fish", "reptiles", "amphibians", "insects", "fungi"];

// Kalit shu yerda emas: saytning .env faylidagi BOT_API_KEY dan o'qiladi.
function keyOk(provided) {
  const expected = process.env.BOT_API_KEY || "";
  if (expected.length < 24 || typeof provided !== "string") return false;
  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}
function botAuth(req, res, next) {
  if (!keyOk(req.get("x-bot-key"))) return res.status(401).json({ error: "Kalit noto'g'ri" });
  next();
}
function botRequestLog(req, res, next) {
  const startedAt = Date.now();
  res.on("finish", () => {
    console.log(`[bot-api] ${req.method} ${req.path} status=${res.statusCode} duration_ms=${Date.now() - startedAt}`);
  });
  next();
}
const clip = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
const httpsList = (v) => (Array.isArray(v) ? v : []).map(String).filter((u) => /^https:\/\//i.test(u)).slice(0, 10);

function mountBotApi(app, ctx) {
  // Pool ishga tushish paytida tayyor bo'lmasligi mumkin, shuning uchun har so'rovda aniqlaymiz.
  async function getPool() {
    const candidates = [ctx.pool, ctx.getPool, ctx.db];
    for (let c of candidates) {
      if (!c) continue;
      if (typeof c === "function" && typeof c.query !== "function") c = c();
      if (c && typeof c.then === "function") c = await c;
      if (c && typeof c.query === "function") return c;
    }
    throw new Error("Baza pool topilmadi (ctx.pool turi: " + typeof ctx.pool + ")");
  }

  // Bot dublikat tekshirishi uchun: saytdagi va candidate'lardagi ilmiy nomlar.
  app.get("/api/bot/known", botRequestLog, botAuth, async (req, res) => {
    try {
      const pool = await getPool();
      const a = await pool.query("SELECT scientific_name FROM species WHERE scientific_name IS NOT NULL");
      const b = await pool.query("SELECT scientific_name FROM species_candidates");
      res.json({ names: [...a.rows, ...b.rows].map((r) => r.scientific_name) });
    } catch (error) {
      console.error("bot/known xatosi:", error.message);
      res.status(500).json({ error: "Server xatosi" });
    }
  });

  // Botdan kelgan topilmani 'pending' candidate sifatida saqlaydi.
  app.post("/api/bot/candidates", botRequestLog, botAuth, async (req, res) => {
    try {
      const pool = await getPool();
      const b = req.body || {};
      const scientific = clip(b.scientific_name, 200);
      const norm = normalizeScientificName(scientific);
      if (!scientific || !norm) return res.status(400).json({ error: "scientific_name kerak" });
      const category = CATEGORIES.includes(b.category) ? b.category : "animals";
      const sources = httpsList(b.source_urls);
      if (!sources.length) return res.status(400).json({ error: "kamida bitta https manba kerak" });

      const inSpecies = await pool.query("SELECT 1 FROM species WHERE lower(scientific_name)=lower($1) LIMIT 1", [scientific]);
      if (inSpecies.rowCount) return res.status(200).json({ ok: true, status: "duplicate", where: "species" });

      const images = httpsList(b.image_references).map((url) => ({ url }));
      const inserted = await pool.query(
        `INSERT INTO species_candidates
          (common_name,scientific_name,scientific_name_norm,synonyms,identifiers,category,description,habitat,
           geographic_location,conservation_status,image_references,source_urls,verification_details,last_evidence_at)
         VALUES($1,$2,$3,'[]'::jsonb,$4::jsonb,$5,$6,$7,'{}'::jsonb,$8,$9::jsonb,$10::jsonb,$11::jsonb,now())
         ON CONFLICT (scientific_name_norm) DO NOTHING RETURNING id`,
        [clip(b.common_name, 200), scientific, norm, JSON.stringify({ source: "wikidata" }), category,
          clip(b.description, 2000), clip(b.habitat, 500), clip(b.conservation_status, 20),
          JSON.stringify(images), JSON.stringify(sources),
          JSON.stringify({ summary: "Telegram bot orqali Wikidata/Wikipedia'dan olindi, admin Telegramda tasdiqladi", via: "telegram-bot" })]
      );
      if (!inserted.rowCount) {
        const existing = await pool.query(
          "SELECT id,status,public_species_id FROM species_candidates WHERE scientific_name_norm=$1 LIMIT 1",
          [norm]
        );
        const candidate = existing.rows[0];
        return res.status(200).json({ ok: true, status: "duplicate", where: "candidates",
          id: candidate && candidate.id, candidate_status: candidate && candidate.status,
          public_species_id: candidate && candidate.public_species_id });
      }

      const id = inserted.rows[0].id;
      try {
        await pool.query("INSERT INTO notifications(type,title,body,candidate_id,source_url) VALUES('species_candidate',$1,$2,$3,$4)",
          [`Botdan yangi topilma: ${clip(b.common_name, 100) || scientific}`, `${scientific} · ${clip(b.conservation_status, 20)}`, id, sources[0]]);
      } catch (error) { console.error("bot notification xatosi:", error.message); }
      res.status(201).json({ ok: true, status: "created", id });
    } catch (error) {
      console.error("bot/candidates xatosi:", error.message);
      res.status(500).json({ error: "Server xatosi" });
    }
  });

  // Bot yangilik/maqola qoralamasini 'pending' qilib qo'shadi.
  app.post("/api/bot/articles", botRequestLog, botAuth, async (req, res) => {
    try {
      const pool = await getPool();
      const b = req.body || {};
      const titleEn = clip(b.title, 240);
      const contentEn = clip(b.content, 20000);
      const excerptEn = clip(b.excerpt, 700);
      const sources = httpsList(b.source_urls);
      if (!titleEn || !contentEn) return res.status(400).json({ error: "title va content kerak" });
      if (!sources.length) return res.status(400).json({ error: "kamida bitta https manba kerak" });

      const cats = await pool.query("SELECT slug FROM article_categories");
      const allowed = cats.rows.map((r) => r.slug);
      const category = allowed.includes(b.category) ? b.category : (allowed.includes("news") ? "news" : allowed[0]);
      if (!category) return res.status(409).json({ error: "article_categories bo'sh" });

      const fingerprint = crypto.createHash("sha256").update(sources[0] + "|" + titleEn.toLowerCase()).digest("hex");
      const tr = (v) => ({ en: v, uz: v, ru: v });
      const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(b.event_date || "")) ? b.event_date : null;

      const inserted = await pool.query(
        `INSERT INTO ai_article_candidates
          (fingerprint,category,title,excerpt,content,tags,geographic_location,source_urls,source_titles,event_date,verification)
         VALUES($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6::jsonb,'{}'::jsonb,$7::jsonb,$8::jsonb,$9,$10::jsonb)
         ON CONFLICT(fingerprint) DO NOTHING RETURNING id`,
        [fingerprint, category, JSON.stringify(tr(titleEn)), JSON.stringify(tr(excerptEn)), JSON.stringify(tr(contentEn)),
          JSON.stringify(["telegram-bot"]), JSON.stringify(sources), JSON.stringify({ [sources[0]]: clip(b.source_title, 200) || new URL(sources[0]).hostname }),
          eventDate, JSON.stringify({ summary: "Telegram bot orqali RSS'dan olindi, admin Telegramda tasdiqladi. Matn inglizcha, o'zbekchaga tahrirlang.", via: "telegram-bot" })]
      );
      if (!inserted.rowCount) return res.status(200).json({ ok: true, status: "duplicate" });
      const id = inserted.rows[0].id;
      try {
        await pool.query("INSERT INTO notifications(type,title,body,source_url) VALUES('article_candidate',$1,$2,$3)",
          [`Botdan yangi maqola taklifi: ${titleEn.slice(0, 100)}`, category, sources[0]]);
      } catch (error) { console.error("bot article notification xatosi:", error.message); }
      res.status(201).json({ ok: true, status: "created", id });
    } catch (error) {
      console.error("bot/articles xatosi:", error.message);
      res.status(500).json({ error: "Server xatosi" });
    }
  });
}

module.exports = { mountBotApi, botAuth, botRequestLog };