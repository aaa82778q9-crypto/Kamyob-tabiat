// Grounded Gemini research worker. Candidates remain private until a human approval.
const crypto = require("crypto");
const LOCK_CLASS = 741902;
const LOCK_OBJECT = 22007;
const ARTICLE_LOCK_CLASS = 741903;
const ARTICLE_LOCK_OBJECT = 22008;
const CATEGORIES = new Set(["animals", "birds", "plants", "underwater", "fish", "reptiles", "amphibians", "insects", "fungi"]);
const ARTICLE_CATEGORIES = new Set(["news", "conservation", "science", "education"]);
const TRUSTED_HOSTS = [
  "iucnredlist.org", "gbif.org", "catalogueoflife.org", "eol.org", "powo.science.kew.org", "kew.org",
  "birdlife.org", "ebird.org", "fishbase.se", "fao.org", "cites.org", "iucn.org", "gov.uz", "eco.gov.uz",
  "lex.uz", "doi.org", "sciencedirect.com", "springer.com",
  "onlinelibrary.wiley.com", "nature.com", "academic.oup.com", "biodiversitylibrary.org",
  "apnews.com", "reuters.com", "bbc.com", "bbc.co.uk", "mongabay.com", "news.mongabay.com",
  "nationalgeographic.com", "phys.org", "sciencenews.org", "science.org", "noaa.gov", "nasa.gov",
  "unesco.org", "unep.org", "worldwildlife.org", "wwf.org", "conservation.org", "nature.org"
];
const clip = (value, max) => String(value == null ? "" : value).trim().slice(0, max);
function normalizeScientificName(value) {
  return String(value || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim().replace(/\s+/g, " ");
}
function trustedUrl(value) {
  try {
    const u = new URL(String(value));
    const host = u.hostname.toLowerCase();
    if (u.protocol !== "https:" || u.username || u.password || !TRUSTED_HOSTS.some((domain) => host === domain || host.endsWith("." + domain))) return null;
    u.hash = "";
    return u.toString();
  } catch (_) { return null; }
}
function parseJson(text) {
  const cleaned = String(text || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  try { return JSON.parse(cleaned); } catch (_) {
    const start = cleaned.indexOf("{"); const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error("Gemini research response was not valid JSON");
  }
}
function getGroundingSources(response) {
  const candidate = response && response.candidates && response.candidates[0];
  const chunks = candidate && candidate.groundingMetadata && candidate.groundingMetadata.groundingChunks || [];
  const out = new Map();
  for (const chunk of chunks) {
    const web = chunk && chunk.web;
    const url = web && trustedUrl(web.uri);
    if (url) out.set(url, { url, title: clip(web.title || "", 300), organization: new URL(url).hostname });
  }
  return [...out.values()];
}
function normalizeCandidate(item, groundedSources, scope) {
  if (!item || typeof item !== "object") return null;
  const scientificName = clip(item.scientific_name, 200);
  const scientificNameNorm = normalizeScientificName(scientificName);
  const category = String(item.category || "").toLowerCase();
  if (!scientificName || scientificNameNorm.split(" ").length < 2 || !CATEGORIES.has(category)) return null;
  const groundedByUrl = new Map(groundedSources.map((source) => [source.url, source]));
  const supplied = Array.isArray(item.source_urls) ? item.source_urls : [];
  const sourceUrls = [...new Set(supplied.map(trustedUrl).filter((url) => url && groundedByUrl.has(url)))];
  if (!sourceUrls.length) return null;
  const synonyms = Array.isArray(item.synonyms) ? [...new Set(item.synonyms.map((value) => clip(value, 200)).filter(Boolean))].slice(0, 30) : [];
  const identifiers = {};
  for (const key of ["gbif_taxon_id", "iucn_id", "powo_id"]) {
    const value = item.identifiers && item.identifiers[key];
    if (typeof value === "string" || typeof value === "number") identifiers[key] = clip(value, 100);
  }
  const details = {
    common_name: clip(item.common_name, 240),
    common_name_en: clip(item.common_name_en, 240),
    scientific_name: scientificName,
    category,
    synonyms,
    identifiers,
    description: clip(item.description, 5000),
    habitat: clip(item.habitat, 3000),
    geographic_location: item.geographic_location && typeof item.geographic_location === "object" ? item.geographic_location : { scope },
    conservation_status: clip(item.conservation_status, 300),
    image_references: Array.isArray(item.image_references) ? item.image_references.map(trustedUrl).filter(Boolean).slice(0, 10) : [],
    source_urls: sourceUrls,
    discovery_date: /^\d{4}-\d{2}-\d{2}$/.test(String(item.discovery_date || "")) ? item.discovery_date : new Date().toISOString().slice(0, 10),
    verification_details: {
      grounded: true,
      summary: clip(item.verification_summary, 2000),
      model_assessment: clip(item.verification_details, 2000),
      source_titles: sourceUrls.map((url) => groundedByUrl.get(url).title),
      researched_at: new Date().toISOString()
    }
  };
  return { ...details, scientific_name_norm: scientificNameNorm, trustedSources: sourceUrls.map((url) => groundedByUrl.get(url)) };
}
async function geminiResearch(env, scope) {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured");
  const model = env.GEMINI_RESEARCH_MODEL || env.GEMINI_MODEL || "gemini-3.1-flash-lite";
  const topic = scope === "uzbekistan" ? "Uzbekistan and Central Asia, prioritizing Uzbek endemic and regionally threatened taxa" : "global biodiversity, with focus on threatened animals, birds, fish and plants";
  const prompt = `Research ${topic}. Find up to 10 real, currently threatened or rare species with reliable scientific/conservation evidence. Use Google Search grounding. Never invent species, taxonomic names, conservation categories, locations, identifiers or citations. Return ONLY JSON: {"candidates":[{"common_name":"Uzbek common name if reliably known, else empty","common_name_en":"English common name","scientific_name":"binomial Latin name","synonyms":["verified taxonomic synonyms"],"identifiers":{"gbif_taxon_id":"verified GBIF taxon ID or empty","iucn_id":"verified IUCN species ID or empty","powo_id":"verified POWO ID or empty"},"category":"animals|birds|plants|underwater|fish|reptiles|amphibians|insects|fungi","description":"short evidence-based description","habitat":"habitat","geographic_location":{"countries":[],"regions":[]},"conservation_status":"exact status and assessment authority, or empty","image_references":[],"source_urls":["exact HTTPS URLs present in grounding sources"],"discovery_date":"YYYY-MM-DD","verification_summary":"brief evidence summary","verification_details":"taxonomic/status cross-check notes"}]}. Cite only sources you actually used. Do not output speculative or newly discovered organisms without strong sources.`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", signal: AbortSignal.timeout(Number(env.AI_RESEARCH_TIMEOUT_MS) || 90000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0.1, maxOutputTokens: 8192 }
    })
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Gemini research failed (${response.status}): ${clip(body, 500)}`);
  }
  const data = await response.json();
  const candidate = data.candidates && data.candidates[0];
  const text = candidate && candidate.content && candidate.content.parts && candidate.content.parts.map((part) => part.text || "").join("");
  const parsed = parseJson(text);
  if (!Array.isArray(parsed.candidates)) throw new Error("Gemini response has no candidates list");
  return { candidates: parsed.candidates, sources: getGroundingSources(data), model };
}
async function writeActivity(db, actorType, actor, action, entity, entityId, previousValue, newValue, result, details = {}) {
  await db.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,previous_value,new_value,result,details)
    VALUES($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9::jsonb)`, [actorType, actor, action, entity, String(entityId || ""),
    previousValue == null ? null : JSON.stringify(previousValue), newValue == null ? null : JSON.stringify(newValue), result, JSON.stringify(details)]);
}
async function upsertCandidate(pool, runId, item, scope, env) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const incomingNames = [...new Set([item.scientific_name, ...item.synonyms].map(normalizeScientificName).filter(Boolean))];
    const existing = (await client.query(`SELECT * FROM species_candidates c WHERE c.scientific_name_norm=ANY($4::text[])
      OR EXISTS (SELECT 1 FROM jsonb_array_elements_text(c.synonyms) AS synonym(value) WHERE lower(regexp_replace(synonym.value,'[^a-z0-9]+',' ','g'))=ANY($4::text[]))
      OR ($1<>'' AND c.identifiers->>'gbif_taxon_id'=$1) OR ($2<>'' AND c.identifiers->>'iucn_id'=$2) OR ($3<>'' AND c.identifiers->>'powo_id'=$3)
      FOR UPDATE`, [item.identifiers.gbif_taxon_id || "", item.identifiers.iucn_id || "", item.identifiers.powo_id || "", incomingNames])).rows[0];
    let candidateId; let outcome = "added";
    if (!existing) {
      const inserted = await client.query(`INSERT INTO species_candidates
        (common_name,scientific_name,scientific_name_norm,synonyms,identifiers,category,description,habitat,geographic_location,conservation_status,image_references,source_urls,discovery_date,verification_details,last_evidence_at)
        VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6,$7,$8,$9::jsonb,$10,$11::jsonb,$12::jsonb,$13,$14::jsonb,now()) RETURNING id`,
      [item.common_name || item.common_name_en, item.scientific_name, item.scientific_name_norm, JSON.stringify(item.synonyms), JSON.stringify(item.identifiers), item.category,
        item.description, item.habitat, JSON.stringify(item.geographic_location), item.conservation_status, JSON.stringify(item.image_references), JSON.stringify(item.source_urls), item.discovery_date, JSON.stringify(item.verification_details)]);
      candidateId = inserted.rows[0].id;
      await client.query("INSERT INTO notifications(type,title,body,candidate_id,source_url) VALUES('species_candidate',$1,$2,$3,$4)",
        [`Yangi AI topilma: ${item.common_name || item.common_name_en || item.scientific_name}`, `${item.scientific_name} · ${item.conservation_status || "maqom tekshirilishi kerak"} · ${item.verification_details.summary}`, candidateId, item.source_urls[0]]);
      require("./notifications").notifyAdmin(env, { id: candidateId, ...item }).catch((error) => console.error("Admin notification failed:", error.message));
    } else {
      candidateId = existing.id;
      const priorUrls = Array.isArray(existing.source_urls) ? existing.source_urls : [];
      const newUrls = item.source_urls.filter((url) => !priorUrls.includes(url));
      if (existing.status === "rejected" && newUrls.length === 0) {
        await client.query("COMMIT");
        return "ignored_rejected";
      }
      if (existing.status === "approved" || existing.status === "archived") {
        await client.query("COMMIT");
        return "ignored_existing";
      }
      const nextStatus = existing.status === "rejected" && newUrls.length ? "pending" : existing.status;
      const mergedUrls = [...new Set([...priorUrls, ...item.source_urls])];
      const mergedSynonyms = [...new Set([...(Array.isArray(existing.synonyms) ? existing.synonyms : []), ...item.synonyms,
        normalizeScientificName(existing.scientific_name) === item.scientific_name_norm ? "" : item.scientific_name].filter(Boolean))];
      const updatedCandidate = await client.query(`UPDATE species_candidates SET status=$1,common_name=COALESCE(NULLIF(common_name,''),NULLIF($2,''),common_name),
        synonyms=$3::jsonb,identifiers=$4::jsonb,description=COALESCE(NULLIF(description,''),NULLIF($5,''),description),
        habitat=COALESCE(NULLIF(habitat,''),NULLIF($6,''),habitat),geographic_location=CASE WHEN geographic_location='{}'::jsonb THEN $7::jsonb ELSE geographic_location || $7::jsonb END,
        conservation_status=COALESCE(NULLIF(conservation_status,''),NULLIF($8,''),conservation_status),
        image_references=CASE WHEN jsonb_array_length(image_references)>0 THEN image_references ELSE $9::jsonb END,
        source_urls=$10::jsonb,verification_details=verification_details || $11::jsonb,last_evidence_at=now(),updated_at=now(),
        reviewed_by=CASE WHEN $1='pending' AND status='rejected' THEN NULL ELSE reviewed_by END,
        reviewed_at=CASE WHEN $1='pending' AND status='rejected' THEN NULL ELSE reviewed_at END WHERE id=$12 RETURNING *`,
      [nextStatus, item.common_name || item.common_name_en, JSON.stringify(mergedSynonyms),
        JSON.stringify({ ...(existing.identifiers || {}), ...item.identifiers }), item.description, item.habitat, JSON.stringify(item.geographic_location), item.conservation_status,
        JSON.stringify(item.image_references), JSON.stringify(mergedUrls), JSON.stringify(item.verification_details), candidateId]);
      for (const source of item.trustedSources) await client.query(`INSERT INTO ai_research_sources(run_id,candidate_id,title,url,organization) VALUES($1,$2,$3,$4,$5) ON CONFLICT(candidate_id,url) DO NOTHING`,
        [runId, candidateId, source.title, source.url, source.organization]);
      if (nextStatus === "pending" && existing.status === "rejected") {
        await client.query(`INSERT INTO notifications(type,title,body,candidate_id,source_url) VALUES('species_candidate',$1,$2,$3,$4)`,
          [`Yangi dalil: ${item.common_name || item.scientific_name}`, `Rad etilgan tur bo'yicha yangi ilmiy manba topildi: ${newUrls.join(", ")}`, candidateId, newUrls[0]]);
      }
      await writeActivity(client, "ai", "Gemini Researcher", existing.status === "rejected" ? "candidate_reopened_new_evidence" : "candidate_evidence_updated", "species_candidate", candidateId,
        existing, updatedCandidate.rows[0], "success", { run_id: runId });
      outcome = existing.status === "rejected" ? "reopened" : "updated";
    }
    if (!existing) for (const source of item.trustedSources) await client.query(`INSERT INTO ai_research_sources(run_id,candidate_id,title,url,organization) VALUES($1,$2,$3,$4,$5) ON CONFLICT(candidate_id,url) DO NOTHING`,
      [runId, candidateId, source.title, source.url, source.organization]);
    await client.query("COMMIT");
    return outcome;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    throw error;
  } finally { client.release(); }
}
async function geminiArticleResearch(env, scope = "both") {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not configured");
  const model = env.GEMINI_RESEARCH_MODEL || env.GEMINI_MODEL || "gemini-3.1-flash-lite";
  const today = new Date().toISOString().slice(0, 10);
  const region = scope === "uzbekistan" ? "Uzbekistan and Central Asia" : scope === "global" ? "global biodiversity" : "Uzbekistan/Central Asia and global biodiversity";
  const prompt = `Today is ${today}. Use Google Search grounding to research up to 3 genuinely new biodiversity, endangered-species, conservation, ecological or scientific news reports published or materially updated in the last 7 days, focusing on ${region}. Prefer primary sources and established scientific/conservation organizations. Do not copy article text: write original concise summaries with clear factual sourcing. Never invent dates, places, findings, quotes, people or citations. Return ONLY JSON: {"articles":[{"title":{"uz":"Uzbek title","ru":"Russian title","en":"English title"},"excerpt":{"uz":"short Uzbek summary","ru":"short Russian summary","en":"short English summary"},"content":{"uz":"original factual Uzbek article, 2-4 short paragraphs separated by blank lines","ru":"Russian translation","en":"English translation"},"category":"news|science|conservation|education","tags":["..."],"geographic_location":{"countries":[],"regions":[]},"event_date":"YYYY-MM-DD or empty","source_urls":["exact HTTPS source URLs included in your grounding results"],"verification_summary":"what is verified and why it matters"}]}. Cite only the exact grounded URLs. If there is no well-supported recent story, return {"articles":[]}.`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST", signal: AbortSignal.timeout(Number(env.AI_RESEARCH_TIMEOUT_MS) || 90000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.1, maxOutputTokens: 8192 } })
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`Gemini article research failed (${response.status}): ${clip(body, 500)}`);
  }
  const data = await response.json();
  const candidate = data.candidates && data.candidates[0];
  const text = candidate && candidate.content && candidate.content.parts && candidate.content.parts.map((part) => part.text || "").join("");
  const parsed = parseJson(text);
  if (!Array.isArray(parsed.articles)) throw new Error("Gemini response has no articles list");
  return { articles: parsed.articles, sources: getGroundingSources(data), model };
}
function normalizeArticleDraft(raw, groundedSources) {
  if (!raw || typeof raw !== "object") return null;
  const translations = (value, limit) => Object.fromEntries(["uz", "ru", "en"].map((lang) => [lang, clip(value && value[lang], limit)]));
  const title = translations(raw.title, 240);
  const excerpt = translations(raw.excerpt, 700);
  const content = translations(raw.content, 20000);
  const category = String(raw.category || "").toLowerCase();
  const groundedByUrl = new Map(groundedSources.map((source) => [source.url, source]));
  const sourceUrls = [...new Set((Array.isArray(raw.source_urls) ? raw.source_urls : []).map(trustedUrl).filter((url) => url && groundedByUrl.has(url)))].slice(0, 10);
  if (!title.uz || !title.en || !content.uz || !content.en || !ARTICLE_CATEGORIES.has(category) || !sourceUrls.length) return null;
  const tags = [...new Set((Array.isArray(raw.tags) ? raw.tags : []).map((tag) => clip(tag, 40)).filter(Boolean))].slice(0, 12);
  const location = raw.geographic_location && typeof raw.geographic_location === "object" && !Array.isArray(raw.geographic_location) ? raw.geographic_location : {};
  const eventDate = /^\d{4}-\d{2}-\d{2}$/.test(String(raw.event_date || "")) && !Number.isNaN(Date.parse(raw.event_date)) ? raw.event_date : null;
  const normalizedTitle = normalizeScientificName(title.en || title.uz);
  const fingerprint = crypto.createHash("sha256").update(`${normalizedTitle}|${sourceUrls.slice().sort().join("|")}`).digest("hex");
  return { fingerprint, title, excerpt, content, category, tags, geographic_location: location, source_urls: sourceUrls,
    source_titles: Object.fromEntries(sourceUrls.map((url) => [url, groundedByUrl.get(url).title])), event_date: eventDate,
    verification: { grounded: true, summary: clip(raw.verification_summary, 2000), researched_at: new Date().toISOString() } };
}
async function runArticleResearch(pool, env, { trigger = "cron", scope = "both", force = false } = {}) {
  if (!pool) throw new Error("PostgreSQL is required for AI article research");
  const client = await pool.connect();
  let locked = false, runId = null;
  try {
    const lock = await client.query("SELECT pg_try_advisory_lock($1,$2) AS locked", [ARTICLE_LOCK_CLASS, ARTICLE_LOCK_OBJECT]);
    locked = !!(lock.rows[0] && lock.rows[0].locked);
    if (!locked) { client.release(); return { started: false, reason: "already_running" }; }
    const config = await client.query("SELECT enabled FROM ai_research_config WHERE id=1");
    if (!force && !(config.rows[0] && config.rows[0].enabled)) {
      await client.query("SELECT pg_advisory_unlock($1,$2)", [ARTICLE_LOCK_CLASS, ARTICLE_LOCK_OBJECT]);
      client.release();
      return { started: false, reason: "paused" };
    }
    await client.query("UPDATE ai_article_research_runs SET status='failed',completed_at=now(),error='Worker ended before completion' WHERE status='running'");
    runId = (await client.query("INSERT INTO ai_article_research_runs(status,trigger,scope) VALUES('running',$1,$2) RETURNING id", [trigger, scope])).rows[0].id;
    await writeActivity(client, "ai", "Gemini Article Researcher", "article_research_started", "ai_article_research_run", runId, null, { scope }, "success");
  } catch (error) {
    if (locked) await client.query("SELECT pg_advisory_unlock($1,$2)", [ARTICLE_LOCK_CLASS, ARTICLE_LOCK_OBJECT]).catch(() => {});
    client.release();
    throw error;
  }
  try {
    const research = await geminiArticleResearch(env, scope);
    const unique = new Map();
    for (const raw of research.articles) {
      const draft = normalizeArticleDraft(raw, research.sources);
      if (draft && !unique.has(draft.fingerprint)) unique.set(draft.fingerprint, draft);
    }
    let added = 0, skipped = research.articles.length - unique.size;
    for (const draft of unique.values()) {
      const inserted = await client.query(`INSERT INTO ai_article_candidates
        (fingerprint,category,title,excerpt,content,tags,geographic_location,source_urls,source_titles,event_date,verification,research_run_id)
        VALUES($1,$2,$3::jsonb,$4::jsonb,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11::jsonb,$12)
        ON CONFLICT(fingerprint) DO NOTHING RETURNING id`,
      [draft.fingerprint, draft.category, JSON.stringify(draft.title), JSON.stringify(draft.excerpt), JSON.stringify(draft.content), JSON.stringify(draft.tags),
        JSON.stringify(draft.geographic_location), JSON.stringify(draft.source_urls), JSON.stringify(draft.source_titles), draft.event_date, JSON.stringify(draft.verification), runId]);
      if (!inserted.rowCount) { skipped++; continue; }
      const id = inserted.rows[0].id;
      const title = draft.title.uz || draft.title.en;
      const body = `${draft.category} · ${draft.verification.summary || "Yaqinda e'lon qilingan ilmiy/manba xabari"}`;
      await client.query("INSERT INTO notifications(type,title,body,source_url) VALUES('article_candidate',$1,$2,$3)", [`Yangi AI maqola taklifi: ${title}`, body, draft.source_urls[0]]);
      await writeActivity(client, "ai", "Gemini Article Researcher", "article_candidate_discovered", "ai_article_candidate", id, null, draft, "success", { run_id: runId, scope });
      require("./notifications").notifyArticleAdmin(env, { id, ...draft }).catch((error) => console.error("Admin article notification failed:", error.message));
      added++;
    }
    const report = { found: research.articles.length, valid: unique.size, added, skipped, model: research.model, source_count: research.sources.length };
    await client.query("UPDATE ai_article_research_runs SET status='completed',completed_at=now(),articles_found=$1,articles_added=$2,articles_skipped=$3,report=$4::jsonb WHERE id=$5",
      [research.articles.length, added, skipped, JSON.stringify(report), runId]);
    await writeActivity(client, "ai", "Gemini Article Researcher", "article_research_completed", "ai_article_research_run", runId, null, report, "success", { scope });
    return { started: true, runId, ...report };
  } catch (error) {
    await client.query("UPDATE ai_article_research_runs SET status='failed',completed_at=now(),error=$1 WHERE id=$2", [clip(error.message, 1500), runId]).catch(() => {});
    await writeActivity(client, "ai", "Gemini Article Researcher", "article_research_failed", "ai_article_research_run", runId, null, null, "failure", { error: clip(error.message, 1500), scope }).catch(() => {});
    throw error;
  } finally {
    if (locked) await client.query("SELECT pg_advisory_unlock($1,$2)", [ARTICLE_LOCK_CLASS, ARTICLE_LOCK_OBJECT]).catch(() => {});
    client.release();
  }
}
async function runResearch(pool, env, { trigger = "cron", scope = "global", force = false } = {}) {
  if (!pool) throw new Error("PostgreSQL is required for AI research");
  const client = await pool.connect();
  let runId = null;
  let locked = false;
  try {
    const lock = await client.query("SELECT pg_try_advisory_lock($1,$2) AS locked", [LOCK_CLASS, LOCK_OBJECT]);
    locked = lock.rows[0] && lock.rows[0].locked === true;
    if (!locked) { client.release(); return { started: false, reason: "already_running" }; }
    const config = await client.query("SELECT enabled FROM ai_research_config WHERE id=1");
    if (!force && !(config.rows[0] && config.rows[0].enabled)) {
      await client.query("SELECT pg_advisory_unlock($1,$2)", [LOCK_CLASS, LOCK_OBJECT]);
      client.release();
      return { started: false, reason: "paused" };
    }
    await client.query(`UPDATE ai_research_runs SET status='failed',completed_at=now(),error='Worker process ended before reporting completion' WHERE status='running'`);
    const started = await client.query("INSERT INTO ai_research_runs(status,trigger,scope) VALUES('running',$1,$2) RETURNING id", [trigger, scope]);
    runId = started.rows[0].id;
    await writeActivity(client, trigger === "admin" ? "admin" : "ai", trigger, "research_started", "ai_research_run", runId, null, { scope }, "success");
  } catch (error) {
    if (locked) await client.query("SELECT pg_advisory_unlock($1,$2)", [LOCK_CLASS, LOCK_OBJECT]).catch(() => {});
    client.release();
    throw error;
  }
  try {
    const research = await geminiResearch(env, scope);
    const normalized = new Map();
    for (const raw of research.candidates) {
      const item = normalizeCandidate(raw, research.sources, scope);
      if (item && !normalized.has(item.scientific_name_norm)) normalized.set(item.scientific_name_norm, item);
    }
    const publicRows = (await pool.query("SELECT scientific_name,synonyms FROM species WHERE is_public=TRUE")).rows;
    const publicNames = new Set();
    for (const row of publicRows) {
      for (const name of [row.scientific_name, ...String(row.synonyms || "").split(",")]) {
        const normalizedName = normalizeScientificName(name);
        if (normalizedName) publicNames.add(normalizedName);
      }
    }
    const totals = { found: research.candidates.length, grounded: normalized.size, added: 0, updated: 0, reopened: 0, skippedDuplicate: 0, skippedInvalid: research.candidates.length - normalized.size };
    for (const item of normalized.values()) {
      if ([item.scientific_name, ...item.synonyms].some((name) => publicNames.has(normalizeScientificName(name)))) { totals.skippedDuplicate++; continue; }
      const result = await upsertCandidate(pool, runId, item, scope, env);
      if (result === "added") totals.added++;
      else if (result === "updated") totals.updated++;
      else if (result === "reopened") totals.reopened++;
    }
    await pool.query(`UPDATE ai_research_runs SET status='completed',completed_at=now(),candidates_found=$1,candidates_added=$2,candidates_updated=$3,report=$4::jsonb WHERE id=$5`,
      [totals.grounded, totals.added + totals.reopened, totals.updated, JSON.stringify({ ...totals, model: research.model, source_count: research.sources.length }), runId]);
    await pool.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,new_value,result,details)
      VALUES($1,$2,'research_completed','ai_research_run',$3,$4::jsonb,'success',$5::jsonb)`,
    [trigger === "admin" ? "admin" : "ai", trigger, String(runId), JSON.stringify(totals), JSON.stringify({ scope, model: research.model })]);
    return { started: true, runId, ...totals };
  } catch (error) {
    if (runId != null) {
      await pool.query("UPDATE ai_research_runs SET status='failed',completed_at=now(),error=$1 WHERE id=$2", [clip(error.message, 1500), runId]).catch(() => {});
      await pool.query(`INSERT INTO activity_logs(actor_type,actor,action,entity,entity_id,result,details)
        VALUES($1,$2,'research_failed','ai_research_run',$3,'failure',$4::jsonb)`,
      [trigger === "admin" ? "admin" : "ai", trigger, String(runId), JSON.stringify({ error: clip(error.message, 1500), scope })]).catch(() => {});
    }
    throw error;
  } finally {
    if (locked) await client.query("SELECT pg_advisory_unlock($1,$2)", [LOCK_CLASS, LOCK_OBJECT]).catch(() => {});
    client.release();
  }
}

async function classifyAdminCommand(env, text) {
  const q = clip(text, 500).toLowerCase();
  if (/maqola|yangilik|ilmiy xabar|news|article/.test(q) && /izla|tadqiq|boshl|qidir|research|tayyorla/.test(q))
    return { intent: "article_research", scope: /o['’`ʻ]?zbekiston|uzbekistan|mahalliy/.test(q) ? "uzbekistan" : "both" };
  if (/hisobot|report|bugungi/.test(q)) return { intent: "report", scope: "global" };
  if (/statistik|diagram|sonini|soni|analytics/.test(q)) return { intent: "statistics", scope: "global" };
  if (/o['’`ʻ]?zbekiston|uzbekistan|mahalliy|markaziy osiyo/.test(q)) {
    if (/izla|tadqiq|boshl|qidir|research/.test(q)) return { intent: "research", scope: "uzbekistan" };
    return { intent: "candidates", scope: "uzbekistan" };
  }
  if (/global|dunyo|butun dunyo/.test(q)) {
    if (/izla|tadqiq|boshl|qidir|research|tahlil/.test(q)) return { intent: "research", scope: "global" };
    return { intent: "candidates", scope: "global" };
  }
  if (/izla|tadqiq|boshl|qidir|research/.test(q)) return { intent: "research", scope: "global" };
  return { intent: "candidates", scope: "global" };
}

module.exports = { runResearch, geminiResearch, normalizeScientificName, normalizeCandidate, trustedUrl, parseJson,
  classifyAdminCommand, writeActivity, runArticleResearch, geminiArticleResearch, normalizeArticleDraft };
