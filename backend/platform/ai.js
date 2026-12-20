// Kamyob Tabiat — bazaga asoslangan (grounded) AI yordamchi.
// AI faqat bazadan topilgan yozuvlar kontekstida javob beradi; manbalar har doim bazadan qaytariladi.
const { universalSearch } = require("./query");
const { tr } = require("./lib");

const T = {
  uz: { none: "Kamyob Tabiat bazasida bu so'rov bo'yicha ma'lumot topilmadi. Boshqacharoq nom yoki lotincha nom bilan qidirib ko'ring.", cat: "Turkum", rb: "Qizil Kitob holati", iucn: "IUCN holati", pop: "Populyatsiya", hab: "Yashash muhiti", thr: "Tahdidlar", also: "Yaqin natijalar", src: "Manba yo'q", noinfo: "Bu tur uchun batafsil ma'lumot hali kiritilmagan." },
  ru: { none: "В базе «Kamyob Tabiat» по этому запросу ничего не найдено. Попробуйте другое или латинское название.", cat: "Группа", rb: "Статус Красной книги", iucn: "Статус МСОП", pop: "Численность", hab: "Среда обитания", thr: "Угрозы", also: "Похожие результаты", src: "Источник не указан", noinfo: "Подробные сведения об этом виде ещё не внесены." },
  en: { none: "Nothing matching this query was found in the Kamyob Tabiat database. Try another or the Latin name.", cat: "Group", rb: "Red Book status", iucn: "IUCN status", pop: "Population", hab: "Habitat", thr: "Threats", also: "Related results", src: "No source listed", noinfo: "Detailed information for this species has not been added yet." }
};

// opts.image = { mime, data(base64) } — rasm bilan savol (vision); opts.temperature — ijodkorlik darajasi (standart 0.1).
async function callLLM(env, system, user, opts = {}) {
  const provider = (env.AI_PROVIDER || "gemini").toLowerCase();
  const img = opts.image && opts.image.data ? opts.image : null, temp = typeof opts.temperature === "number" ? opts.temperature : 0.1;
  const ctrl = new AbortController(); const timer = setTimeout(() => ctrl.abort(), img ? 35000 : 20000);
  try {
    if (provider === "gemini") {
      if (!env.GEMINI_API_KEY) return null;
      const parts = [{ text: user }]; if (img) parts.push({ inline_data: { mime_type: img.mime, data: img.data } });
      const base = process.env.GEMINI_API_BASE || "https://generativelanguage.googleapis.com"; // GEMINI_API_BASE — faqat sinov uchun
      const send = () => fetch(`${base}/v1beta/models/${env.GEMINI_MODEL}:generateContent`, {
        method: "POST", signal: ctrl.signal, headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts }], generationConfig: { temperature: temp } })
      });
      let r = await send();
      // Vaqtinchalik xato (band server / kvota): bir marta qisqa kutib qayta urinamiz
      if ([429, 500, 502, 503, 504].includes(r.status)) { await new Promise((ok) => setTimeout(ok, 1500)); r = await send(); }
      if (!r.ok) {
        let detail = ""; try { detail = (await r.text()).replace(/\s+/g, " ").slice(0, 220); } catch (e) { /* matn o'qilmadi */ }
        throw new Error(`gemini ${r.status} (model: ${env.GEMINI_MODEL}) ${detail}`); // sabab Render Logs da ko'rinadi (kalit chiqmaydi)
      }
      const d = await r.json(); return (d.candidates && d.candidates[0] && d.candidates[0].content.parts.map((p) => p.text).join("")) || null;
    }
    if (provider === "openai") {
      if (!env.OPENAI_API_KEY) return null;
      const r = await fetch("https://api.openai.com/v1/chat/completions", { method: "POST", signal: ctrl.signal, headers: { "Content-Type": "application/json", Authorization: "Bearer " + env.OPENAI_API_KEY },
        body: JSON.stringify({ model: env.OPENAI_MODEL, temperature: temp, messages: [{ role: "system", content: system }, { role: "user", content: img ? [{ type: "text", text: user }, { type: "image_url", image_url: { url: `data:${img.mime};base64,${img.data}` } }] : user }] }) });
      if (!r.ok) throw new Error("openai " + r.status);
      const d = await r.json(); return d.choices && d.choices[0].message.content;
    }
    const r = await fetch(`${env.OLLAMA_URL}/api/chat`, { method: "POST", signal: ctrl.signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: env.OLLAMA_MODEL, stream: false, options: { temperature: temp }, messages: [{ role: "system", content: system }, img ? { role: "user", content: user, images: [img.data] } : { role: "user", content: user }] }) });
    if (!r.ok) throw new Error("ollama " + r.status);
    const d = await r.json(); return d.message && d.message.content;
  } finally { clearTimeout(timer); }
}

const clip = (s, n) => (s || "").slice(0, n);

function facts(ds, sp, lang) {
  const cat = ds.catBy.get(sp.category), rb = sp.red_book_code != null ? ds.rbBy.get(sp.red_book_code) : null, iu = sp.iucn_code ? ds.iucnBy.get(sp.iucn_code) : null;
  const o = { name: tr(sp.names, lang), names: sp.names, scientific_name: sp.scientific_name, category: cat ? tr(cat.name, lang) : sp.category,
    red_book: rb ? tr(rb.name, lang) : null, iucn: iu ? tr(iu.name, lang) : null, status_note: tr(sp.status_text, lang) };
  for (const k of ["description", "habitat", "distribution", "threats", "conservation", "diet"]) { const v = tr(sp.text[k], lang); if (v) o[k] = clip(v, 600); }
  if (sp.population) o.population = sp.population;
  o.sources = sp.source_ids.map((id) => ds.srcBy.get(id)).filter(Boolean).map((s) => s.title);
  return o;
}

function deterministic(ds, top, lang) {
  const t = T[lang], sp = top;
  const f = facts(ds, sp, lang), lines = [`${f.name}${f.scientific_name ? " (" + f.scientific_name + ")" : ""}`];
  lines.push(`${t.cat}: ${f.category}`);
  if (f.red_book) lines.push(`${t.rb}: ${f.red_book}`);
  if (f.iucn) lines.push(`${t.iucn}: ${f.iucn}`);
  if (f.population) lines.push(`${t.pop}: ${f.population}`);
  if (f.description) lines.push(f.description);
  if (f.habitat) lines.push(`${t.hab}: ${f.habitat}`);
  if (f.threats) lines.push(`${t.thr}: ${f.threats}`);
  if (!f.description && !f.habitat && !f.threats) lines.push(t.noinfo);
  return lines.join("\n");
}

async function ask(env, ds, question, lang, mode) {
  const t = T[lang] || T.uz;
  const res = universalSearch(ds, question, lang, { mode, limit: 4 });
  // Savol ko'p so'zli bo'lsa, so'zlar bo'yicha ham qidiramiz (masalan: "qor qoplon qayerda yashaydi?")
  if (!res.species.length && !res.areas.length && !res.articles.length) {
    const words = String(question).split(/[\s,?.!]+/).filter((w) => w.length >= 4);
    for (const w of words) {
      const r = universalSearch(ds, w, lang, { mode, limit: 3 });
      res.species.push(...r.species.filter((x) => !res.species.some((y) => y.id === x.id))); res.areas.push(...r.areas); res.articles.push(...r.articles);
      if (res.species.length >= 3) break;
    }
  }
  const hits = { species: res.species.slice(0, 3), areas: res.areas.slice(0, 2), articles: res.articles.slice(0, 2) };
  const refs = [
    ...hits.species.map((s) => ({ type: "species", title: s.name, url: s.url })),
    ...hits.areas.map((a) => ({ type: "area", title: a.name, url: a.url })),
    ...hits.articles.map((a) => ({ type: "article", title: a.title, url: a.url }))
  ];
  if (!refs.length) return { grounded: true, found: false, answer: t.none, references: [], sources: [], related: [], llm: false };

  const topSp = hits.species[0] ? ds.byId.get(hits.species[0].id) : null;
  const ctxData = {
    species: hits.species.map((h) => facts(ds, ds.byId.get(h.id), lang)),
    protected_areas: hits.areas.map((a) => { const r = ds.areaBy.get(a.id); return { name: tr(r.names, lang), type: r.type, description: clip(tr(r.description, lang), 500), species_count: r.species_ids.length }; }),
    articles: hits.articles.map((a) => { const r = ds.artBySlug.get(a.slug); return { title: tr(r.title, lang), excerpt: clip(tr(r.excerpt, lang) || tr(r.content, lang), 500) }; })
  };
  const sources = topSp ? topSp.source_ids.map((id) => ds.srcBy.get(id)).filter(Boolean) : [];
  const system = `You are the assistant of the Kamyob Tabiat biodiversity database. Answer ONLY from the JSON CONTEXT. Never add facts that are not in the context; if the context lacks the answer, say that the database has no such information. Do not invent numbers, statuses or sources. Reply in language code "${lang}" in at most 5 sentences. Do not use markdown.`;
  let answer = null, llm = false;
  try { answer = await callLLM(env, system, `CONTEXT:\n${JSON.stringify(ctxData)}\n\nQUESTION: ${question}`); llm = !!answer; } catch (e) { console.error("AI xatosi:", e.message); }
  if (!answer) answer = topSp ? deterministic(ds, topSp, lang) : (hits.areas[0] ? hits.areas[0].name + (hits.areas[0].description ? ": " + hits.areas[0].description : "") : hits.articles[0].title + ": " + hits.articles[0].excerpt);
  return { grounded: true, found: true, answer: String(answer).trim(), llm, references: refs,
    sources: sources.map((s) => ({ title: s.title, organization: s.organization, url: s.url, year: s.year })),
    sources_note: sources.length ? "" : t.src, related: hits.species.slice(1) };
}

module.exports = { ask, callLLM, T };
