// Kamyob Tabiat — ochiq REST API (/api/species, /api/search/*, /api/map/*, /api/statistics va h.k.)
const { wrap, ApiError, pickLang, paginate, normalize, tr } = require("./lib");
const Q = require("./query");
const { csrfToken, sniffImage } = require("./security");
const ai = require("./ai");
const assistant = require("./assistant");

function mountApi(app, ctx) {
  const { dataset, writes } = ctx;
  const cacheCtl = `${ctx.isPublic ? "public" : "private"}, max-age=60, stale-while-revalidate=300`;
  const L = (req) => pickLang(normalize(req.query.lang));
  const mode = (req) => (normalize(req.query.mode || req.query.region) === "uzbekistan" ? "uzbekistan" : "global");
  const cached = (res) => res.setHeader("Cache-Control", cacheCtl);
  const needUser = (req) => { const e = ctx.currentEmail(req); if (!e) throw new ApiError(401, "Avval tizimga kiring.", "unauthorized"); return e; };
  const parseIds = (v) => [...new Set(String(v || "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  const findSpecies = (ds, key) => /^\d+$/.test(key) ? ds.byId.get(Number(key)) : ds.bySlug.get(key);

  app.get("/api/csrf", (req, res) => {
    const s = ctx.parseCookies(req).kt_google_session;
    res.setHeader("Cache-Control", "no-store");
    res.json({ token: s ? csrfToken(s) : "", authenticated: !!ctx.currentEmail(req) });
  });

  // ---- turlar ----
  app.get("/api/species", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req);
    const p = { ...req.query, mode: mode(req) };
    const rows = Q.filterSpecies(ds, p, lang);
    const { items, meta } = paginate(rows, req.query, { defLimit: req.query.page || req.query.limit ? 20 : 1000, maxLimit: 1000 });
    cached(res);
    res.json({ count: meta.total, results: items.map((s) => Q.cardView(s, ds, lang)), meta });
  }));

  app.get("/api/species/search", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req);
    const q = String(req.query.q || "").slice(0, 120);
    if (!q.trim()) throw new ApiError(400, "Qidiruv so'zini kiriting.", "validation_error");
    const hits = Q.searchSpecies(ds, q, 500).filter((h) => mode(req) !== "uzbekistan" || h.sp.is_uzbekistan);
    const { items, meta } = paginate(hits, req.query, { defLimit: 20, maxLimit: 100 });
    res.json({ query: q, count: meta.total, results: items.map((h) => ({ ...Q.cardView(h.sp, ds, lang), score: Math.round(h.score) })), meta });
  }));

  app.get("/api/species/:id", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req);
    const sp = findSpecies(ds, req.params.id);
    if (!sp) throw new ApiError(404, "Tur topilmadi.", "not_found");
    cached(res);
    res.json(Q.fullView(sp, ds, lang));
  }));

  // ---- lug'atlar ----
  app.get("/api/categories", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req), m = mode(req);
    const pool = m === "uzbekistan" ? ds.species.filter((s) => s.is_uzbekistan) : ds.species;
    cached(res);
    res.json({ results: ds.categories.map((c) => ({ slug: c.slug, name: tr(c.name, lang), url: "/" + c.slug, count: pool.filter((s) => s.category === c.slug).length })) });
  }));

  app.get("/api/red-book", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req), st = Q.statistics(ds, lang);
    cached(res);
    res.json({ statuses: st.red_book, iucn: st.iucn, unassigned: st.red_book_unassigned,
      note: lang === "ru" ? "Статус Красной книги и категория МСОП — разные системы и не смешиваются." : lang === "en" ? "Red Book status and IUCN category are separate systems and are never mixed." : "Qizil Kitob holati va IUCN kategoriyasi alohida tizimlar bo'lib, aralashtirilmaydi." });
  }));

  app.get("/api/regions", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req);
    cached(res);
    res.json({ results: ds.regions.map((r) => ({ slug: r.slug, name: tr(r.name, lang), lat: r.lat, lng: r.lng })) });
  }));

  app.get("/api/sources", wrap(async (req, res) => {
    const ds = await dataset.get(); cached(res);
    res.json({ results: ds.sources });
  }));

  // ---- muhofaza hududlari ----
  app.get("/api/protected-areas", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req);
    let rows = ds.areas;
    if (req.query.type) rows = rows.filter((a) => a.type === req.query.type);
    if (req.query.region) rows = rows.filter((a) => a.region === req.query.region);
    if (req.query.q) { const q = normalize(req.query.q); rows = rows.filter((a) => Object.values(a.names).some((n) => normalize(n).includes(q))); }
    const { items, meta } = paginate(rows, req.query, { defLimit: 24, maxLimit: 100 });
    cached(res);
    res.json({ count: meta.total, results: items.map((a) => Q.areaCard(a, ds, lang)), meta });
  }));
  app.get("/api/protected-areas/:id", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req), k = req.params.id;
    const a = /^\d+$/.test(k) ? ds.areaBy.get(Number(k)) : ds.areaBySlug.get(k);
    if (!a) throw new ApiError(404, "Hudud topilmadi.", "not_found");
    cached(res); res.json(Q.areaFull(a, ds, lang));
  }));

  // ---- maqolalar ----
  const published = (ds) => ds.articles.filter((a) => a.is_published);
  app.get("/api/articles", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req);
    let rows = published(ds);
    if (req.query.category) rows = rows.filter((a) => a.category === req.query.category);
    if (req.query.tag) rows = rows.filter((a) => a.tags.map(normalize).includes(normalize(req.query.tag)));
    if (req.query.q) { const q = normalize(req.query.q); rows = rows.filter((a) => normalize(tr(a.title, lang) + " " + tr(a.excerpt, lang)).includes(q)); }
    rows = rows.slice().sort((a, b) => String(b.publication_date || "").localeCompare(String(a.publication_date || "")) || b.id - a.id);
    const { items, meta } = paginate(rows, req.query, { defLimit: 9, maxLimit: 50 });
    cached(res);
    res.json({ count: meta.total, results: items.map((a) => Q.articleCard(a, ds, lang)), categories: ds.articleCategories.map((c) => ({ slug: c.slug, name: tr(c.name, lang) })), meta });
  }));
  app.get("/api/articles/:slug", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req);
    const a = ds.artBySlug.get(req.params.slug);
    if (!a || !a.is_published) throw new ApiError(404, "Maqola topilmadi.", "not_found");
    cached(res); res.json(Q.articleFull(a, ds, lang));
  }));

  // ---- statistika ----
  app.get("/api/statistics", wrap(async (req, res) => {
    const ds = await dataset.get(); cached(res);
    res.json({ ...Q.statistics(ds, L(req), mode(req)), mode: mode(req) });
  }));

  // ---- xarita ----
  app.get("/api/map/species", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req);
    const rows = Q.filterSpecies(ds, { ...req.query, mode: mode(req), hasCoords: "1" }, lang).slice(0, 3000);
    cached(res);
    res.json({ count: rows.length, results: rows.map((s) => { const c = Q.cardView(s, ds, lang);
      return { id: c.id, slug: c.slug, url: c.url, name: c.name, scientific_name: c.scientific_name, category: c.category, category_name: c.category_name, lat: c.lat, lng: c.lng, red_book: c.red_book, iucn: c.iucn, image_url: c.image_url, region: c.region }; }) });
  }));
  app.get("/api/map/areas", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req);
    let rows = ds.areas.filter((a) => a.lat != null && a.lng != null);
    if (req.query.type) { const set = new Set(String(req.query.type).split(",")); rows = rows.filter((a) => set.has(a.type)); }
    if (req.query.region) rows = rows.filter((a) => a.region === req.query.region);
    cached(res);
    res.json({ count: rows.length, results: rows.map((a) => Q.areaCard(a, ds, lang)) });
  }));

  // ---- universal qidiruv ----
  app.get("/api/search/all", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req), q = String(req.query.q || "").slice(0, 120);
    if (!q.trim()) throw new ApiError(400, "Qidiruv so'zini kiriting.", "validation_error");
    res.json({ query: q, ...Q.universalSearch(ds, q, lang, { mode: mode(req), limit: Math.min(Number(req.query.limit) || 20, 50) }) });
  }));
  app.get("/api/search/suggest", wrap(async (req, res) => {
    const ds = await dataset.get(), q = String(req.query.q || "").slice(0, 80);
    res.json({ query: q, results: q.trim().length < 2 ? [] : Q.suggest(ds, q, L(req), mode(req)) });
  }));

  // ---- AI (faqat baza doirasida) ----
  app.post("/api/ai/ask", ctx.aiLimiter, wrap(async (req, res) => {
    const ds = await dataset.get(), b = req.body || {};
    const q = String(b.q || "").trim().slice(0, 300);
    if (q.length < 2) throw new ApiError(400, "Savolni kiriting.", "validation_error");
    res.json(await ai.ask(ctx.env, ds, q, pickLang(normalize(b.lang)), b.mode === "uzbekistan" ? "uzbekistan" : "global"));
  }));

  // ---- AI yordamchi sahifasi (faqat Qizil kitob + sayt yordami; mavzudan tashqari savollarga LLM chaqirilmaydi) ----
  app.post("/api/assistant/ask", ctx.aiLimiter, wrap(async (req, res) => {
    const ds = await dataset.get(), b = req.body || {};
    const hist = Array.isArray(b.history) ? b.history.slice(-4).map((h) => ({ role: h && h.role === "assistant" ? "assistant" : "user", text: String((h && h.text) || "").slice(0, 300) })) : [];
    // Ixtiyoriy rasm: { mime, data(base64) }. Turi faylning haqiqiy baytlari bo'yicha tekshiriladi (mime'ga ishonilmaydi).
    let image = null;
    if (b.image != null) {
      const data = b.image && typeof b.image.data === "string" ? b.image.data : "";
      if (!data || data.length > 1_600_000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new ApiError(400, "Rasm yaroqsiz yoki juda katta.", "validation_error");
      const buf = Buffer.from(data, "base64"), mime = sniffImage(buf);
      if (!mime || mime === "image/gif") throw new ApiError(400, "Faqat JPG, PNG yoki WebP rasm yuboring.", "validation_error");
      image = { mime, data };
    }
    res.setHeader("Cache-Control", "no-store");
    res.json(await assistant.ask(ctx.env, ds, String(b.q || ""), pickLang(normalize(b.lang)), hist, image));
  }));

  // ---- taqqoslash ----
  app.get("/api/compare", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req), ids = parseIds(req.query.ids);
    if (ids.length < 2 || ids.length > 4) throw new ApiError(400, "2 dan 4 tagacha tur tanlang.", "validation_error");
    const rows = ids.map((id) => ds.byId.get(id)).filter(Boolean);
    if (rows.length < 2) throw new ApiError(404, "Turlar topilmadi.", "not_found");
    const email = ctx.currentEmail(req); if (email) writes.saveComparison(email, rows.map((r) => r.id)).catch(() => {});
    res.json({ results: rows.map((s) => Q.fullView(s, ds, lang)) });
  }));

  // ---- sevimlilar ----
  app.get("/api/favorites", wrap(async (req, res) => {
    const email = needUser(req), ds = await dataset.get(), lang = L(req);
    const ids = await writes.getFavorites(email);
    res.setHeader("Cache-Control", "no-store");
    res.json({ ids, results: ids.map((i) => ds.byId.get(i)).filter(Boolean).map((s) => Q.cardView(s, ds, lang)) });
  }));
  app.post("/api/favorites/merge", wrap(async (req, res) => {
    const email = needUser(req);
    res.json({ ids: await writes.mergeFavorites(email, parseIds((req.body || {}).ids)) });
  }));
  app.post("/api/favorites/:id", wrap(async (req, res) => { await writes.setFavorite(needUser(req), Number(req.params.id), true); res.json({ ok: true }); }));
  app.delete("/api/favorites/:id", wrap(async (req, res) => { await writes.setFavorite(needUser(req), Number(req.params.id), false); res.json({ ok: true }); }));

  // ---- ta'lim: baza ma'lumotlaridan tuzilgan savollar va faktlar ----
  const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  app.get("/api/education/quiz", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req), n = Math.min(Math.max(Number(req.query.n) || 8, 3), 20);
    const T = { uz: { sci: (x) => `"${x}" turining ilmiy (lotincha) nomi qaysi?`, cat: (x) => `"${x}" qaysi turkumga kiradi?`, iucn: (x) => `"${x}"ning IUCN kategoriyasi qaysi?`, rb: (x) => `"${x}"ning Qizil Kitob holati qaysi?`,
        ex: { sci: (x, s) => `${x} — ilmiy nomi ${s}.`, cat: (x, c) => `${x} "${c}" turkumiga kiradi.`, iucn: (x, c) => `${x} uchun IUCN kategoriyasi: ${c}.`, rb: (x, c) => `${x} Qizil Kitobda "${c}" holatida.` } },
      ru: { sci: (x) => `Какое научное (латинское) название у вида «${x}»?`, cat: (x) => `К какой группе относится «${x}»?`, iucn: (x) => `Какая категория МСОП у вида «${x}»?`, rb: (x) => `Какой статус Красной книги у вида «${x}»?`,
        ex: { sci: (x, s) => `${x} — научное название ${s}.`, cat: (x, c) => `${x} относится к группе «${c}».`, iucn: (x, c) => `Категория МСОП для вида ${x}: ${c}.`, rb: (x, c) => `${x} в Красной книге: «${c}».` } },
      en: { sci: (x) => `What is the scientific (Latin) name of "${x}"?`, cat: (x) => `Which group does "${x}" belong to?`, iucn: (x) => `What is the IUCN category of "${x}"?`, rb: (x) => `What is the Red Book status of "${x}"?`,
        ex: { sci: (x, s) => `${x} is ${s}.`, cat: (x, c) => `${x} belongs to "${c}".`, iucn: (x, c) => `IUCN category for ${x}: ${c}.`, rb: (x, c) => `${x} is listed in the Red Book as "${c}".` } } }[lang];
    const pool = [];
    const sci = ds.species.filter((s) => s.scientific_name);
    sci.forEach((s) => pool.push({ type: "sci", s }));
    ds.species.forEach((s) => pool.push({ type: "cat", s }));
    ds.species.filter((s) => s.iucn_code).forEach((s) => pool.push({ type: "iucn", s }));
    ds.species.filter((s) => s.red_book_code != null).forEach((s) => pool.push({ type: "rb", s }));
    const out = [];
    for (const it of shuffle(pool)) {
      if (out.length >= n) break;
      if (out.some((q) => q.species_id === it.s.id)) continue;
      const nm = tr(it.s.names, lang); let correct, distract;
      if (it.type === "sci") { correct = it.s.scientific_name; distract = sci.filter((x) => x.id !== it.s.id).map((x) => x.scientific_name); }
      else if (it.type === "cat") { correct = tr(ds.catBy.get(it.s.category).name, lang); distract = ds.categories.filter((c) => c.slug !== it.s.category).map((c) => tr(c.name, lang)); }
      else if (it.type === "iucn") { correct = tr(ds.iucnBy.get(it.s.iucn_code).name, lang); distract = ds.iucn.filter((c) => c.code !== it.s.iucn_code).map((c) => tr(c.name, lang)); }
      else { correct = tr(ds.rbBy.get(it.s.red_book_code).name, lang); distract = ds.redBook.filter((c) => c.code !== it.s.red_book_code).map((c) => tr(c.name, lang)); }
      distract = [...new Set(distract)].filter((d) => d && d !== correct);
      if (distract.length < 2) continue;
      const options = shuffle([correct, ...shuffle(distract).slice(0, 3)]);
      out.push({ id: `${it.type}-${it.s.id}`, species_id: it.s.id, type: it.type, question: T[it.type](nm), options, answer: options.indexOf(correct), explanation: T.ex[it.type](nm, correct), url: `/species/${it.s.slug}` });
    }
    res.setHeader("Cache-Control", "no-store");
    res.json({ count: out.length, results: out });
  }));

  app.get("/api/education/facts", wrap(async (req, res) => {
    const ds = await dataset.get(), lang = L(req), st = Q.statistics(ds, lang);
    const items = shuffle(ds.species.filter((s) => tr(s.text.description, lang))).slice(0, 8).map((s) => ({ title: tr(s.names, lang), text: tr(s.text.description, lang).slice(0, 260), url: `/species/${s.slug}`, image_url: require("./dataset").imageUrl(s.image) }));
    res.setHeader("Cache-Control", "no-store");
    res.json({ stats: st.totals, facts: items });
  }));
}

module.exports = { mountApi };
