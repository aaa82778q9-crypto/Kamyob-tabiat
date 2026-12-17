// Kamyob Tabiat — yangi sahifalar (server tomonda SEO meta + umumiy header/footer), rasm optimizatori, sitemap/robots, 404.
const fs = require("fs");
const path = require("path");
const { wrap, escapeHtml, pickLang, normalize, tr } = require("./lib");
const seo = require("./seo");

function mountPages(app, ctx) {
  const { dataset } = ctx;
  const dir = path.join(ctx.root, "pages");
  const tplCache = new Map();
  const read = (f) => {
    if (process.env.NODE_ENV !== "production") return fs.readFileSync(path.join(dir, f), "utf8");
    if (!tplCache.has(f)) tplCache.set(f, fs.readFileSync(path.join(dir, f), "utf8"));
    return tplCache.get(f);
  };
  const guard = (req, res, next) => {
    if (ctx.isPublic || ctx.isAuthenticated(req)) return next();
    res.redirect("/index.html");
  };
  const langOf = (req) => pickLang(normalize(req.query.lang));

  function render(res, req, file, { meta, attrs = {}, ssr = "", status = 200 }) {
    const lang = langOf(req), base = seo.baseUrl(req);
    const m = { title: "Kamyob Tabiat", description: "", canonical: base + req.path, base, noindex: !ctx.isPublic, jsonld: [], ...meta };
    const attrStr = Object.entries({ page: file.replace(".html", ""), ...attrs }).map(([k, v]) => `data-${k}="${escapeHtml(v)}"`).join(" ");
    const html = read(file)
      .replace("{{HEAD}}", () => seo.headBlock(m, lang))
      .replace("{{HEADER}}", () => read("_header.html")).replace("{{FOOTER}}", () => read("_footer.html"))
      .replace("{{BODY_ATTRS}}", () => attrStr).replace("{{SSR}}", () => ssr).replace(/\{\{LANG\}\}/g, lang);
    res.status(status).setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache");
    res.send(html);
  }

  const simple = (route, file, titleKey, desc) => app.get(route, guard, wrap(async (req, res) => {
    const lang = langOf(req); const t = (ctx.pageTitles[titleKey] || {})[lang] || "Kamyob Tabiat";
    render(res, req, file, { meta: { title: `${t} — Kamyob Tabiat`, description: (desc && desc[lang]) || t } });
  }));

  // ---- turlar ----
  app.get("/species/:slug", guard, wrap(async (req, res) => {
    const ds = await dataset.get(), lang = langOf(req);
    let sp = /^\d+$/.test(req.params.slug) ? ds.byId.get(Number(req.params.slug)) : ds.bySlug.get(req.params.slug);
    if (!sp) return render(res, req, "404.html", { status: 404, meta: { title: "404 — Kamyob Tabiat", noindex: true } });
    if (req.params.slug !== sp.slug) return res.redirect(301, `/species/${sp.slug}`);
    const ssr = `<article class="ssr"><h1>${escapeHtml(tr(sp.names, lang))}</h1>${sp.scientific_name ? `<p><em>${escapeHtml(sp.scientific_name)}</em></p>` : ""}<p>${escapeHtml(tr(sp.text.description, lang))}</p></article>`;
    render(res, req, "species.html", { meta: seo.speciesMeta(sp, ds, lang, seo.baseUrl(req), !ctx.isPublic), attrs: { slug: sp.slug, id: sp.id }, ssr });
  }));
  app.get("/species", guard, wrap(async (req, res) => {
    const lang = langOf(req);
    render(res, req, "catalog.html", { meta: { title: `${ctx.pageTitles.catalog[lang]} — Kamyob Tabiat`, description: ctx.pageDesc.catalog[lang] }, attrs: { category: "" } });
  }));
  const CATS = ["animals", "birds", "plants", "underwater", "fish", "reptiles", "amphibians", "insects", "fungi"];
  app.get(CATS.map((c) => "/" + c), guard, wrap(async (req, res) => {
    const ds = await dataset.get(), lang = langOf(req), slug = req.path.slice(1), c = ds.catBy.get(slug);
    render(res, req, "catalog.html", { meta: { title: `${tr(c.name, lang)} — Kamyob Tabiat`, description: ctx.pageDesc.catalog[lang] }, attrs: { category: slug } });
  }));

  // ---- hududlar ----
  simple("/protected-areas", "protected-areas.html", "areas", ctx.pageDesc.areas);
  app.get("/protected-areas/:slug", guard, wrap(async (req, res) => {
    const ds = await dataset.get(), lang = langOf(req);
    const a = /^\d+$/.test(req.params.slug) ? ds.areaBy.get(Number(req.params.slug)) : ds.areaBySlug.get(req.params.slug);
    if (!a) return render(res, req, "404.html", { status: 404, meta: { title: "404 — Kamyob Tabiat", noindex: true } });
    render(res, req, "protected-area.html", { meta: seo.areaMeta(a, ds, lang, seo.baseUrl(req), !ctx.isPublic), attrs: { slug: a.slug }, ssr: `<article class="ssr"><h1>${escapeHtml(tr(a.names, lang))}</h1><p>${escapeHtml(tr(a.description, lang))}</p></article>` });
  }));

  // ---- maqolalar ----
  simple("/articles", "articles.html", "articles", ctx.pageDesc.articles);
  app.get("/articles/:slug", guard, wrap(async (req, res) => {
    const ds = await dataset.get(), lang = langOf(req), a = ds.artBySlug.get(req.params.slug);
    if (!a || !a.is_published) return render(res, req, "404.html", { status: 404, meta: { title: "404 — Kamyob Tabiat", noindex: true } });
    render(res, req, "article.html", { meta: seo.articleMeta(a, ds, lang, seo.baseUrl(req), !ctx.isPublic), attrs: { slug: a.slug }, ssr: `<article class="ssr"><h1>${escapeHtml(tr(a.title, lang))}</h1><p>${escapeHtml(tr(a.excerpt, lang))}</p></article>` });
  }));

  simple("/map", "map.html", "map", ctx.pageDesc.map);
  simple("/statistics", "statistics.html", "statistics", ctx.pageDesc.statistics);
  simple("/education", "education.html", "education", ctx.pageDesc.education);
  simple("/favorites", "favorites.html", "favorites");
  simple("/compare", "compare.html", "compare");
  simple("/search", "search.html", "search");

  // ---- dinamik sitemap.xml va robots.txt ----
  app.get("/sitemap.xml", wrap(async (req, res) => {
    const ds = await dataset.get();
    res.type("application/xml").setHeader("Cache-Control", "public, max-age=3600");
    res.send(seo.sitemap(ds, seo.baseUrl(req)));
  }));
  app.get("/robots.txt", (req, res) => {
    const base = seo.baseUrl(req);
    let txt = "";
    try { txt = fs.readFileSync(path.join(ctx.root, "robots.txt"), "utf8"); } catch (_) { txt = "User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin.html\n"; }
    txt = txt.replace(/^Sitemap:.*$/gim, "").trimEnd();
    const pub = ["/home.html", "/nature.html", "/animals.html", "/birds.html", "/underwater.html", "/species", "/map", "/protected-areas", "/articles", "/statistics", "/education", "/animals", "/birds", "/plants", "/underwater", "/fish", "/reptiles", "/amphibians", "/insects", "/fungi"];
    txt += "\n" + pub.map((p) => `${ctx.isPublic ? "Allow" : "Disallow"}: ${p}`).join("\n") + "\nDisallow: /favorites\nDisallow: /admin.html\n\nSitemap: " + base + "/sitemap.xml\n";
    res.type("text/plain").send(txt);
  });

  // ---- rasm optimizatori: /imgx/<fayl>?w=640 (WebP/AVIF, kesh). sharp bo'lmasa asl fayl beriladi ----
  let sharp = null; try { sharp = require("sharp"); } catch (_) { /* ixtiyoriy */ }
  const cacheDir = path.join(ctx.dataDir, "imgcache"), imgDir = path.join(ctx.root, "img");
  const WIDTHS = [160, 320, 480, 640, 800, 1024, 1600];
  app.get("/imgx/:file", wrap(async (req, res) => {
    const file = req.params.file;
    if (!/^[\w.\-]+$/.test(file) || !/\.(jpe?g|png|webp|gif)$/i.test(file)) return res.status(400).json({ error: "Noto'g'ri fayl.", code: "validation_error", status: 400 });
    const src = path.join(imgDir, file);
    if (!fs.existsSync(src)) return res.status(404).json({ error: "Rasm topilmadi.", code: "not_found", status: 404 });
    res.setHeader("Vary", "Accept");
    const want = Number(req.query.w) || 640, w = WIDTHS.find((x) => x >= want) || WIDTHS[WIDTHS.length - 1];
    const accept = String(req.headers.accept || "");
    if (!sharp) {
      // sharp yo'q: tools/optimize_images.py yaratgan tayyor WebP variantlar (img/opt) bo'lsa — shuni beramiz
      const pre = path.join(imgDir, "opt", `${file}-${[320, 640, 1024].find((x) => x >= want) || 1024}.webp`);
      if (/image\/webp/.test(accept) && fs.existsSync(pre)) { res.setHeader("Cache-Control", "public, max-age=2592000"); return res.type("image/webp").sendFile(pre); }
      return res.sendFile(src);
    }
    const fmt = /image\/avif/.test(accept) ? "avif" : /image\/webp/.test(accept) ? "webp" : "jpeg";
    const out = path.join(cacheDir, `${file}-${w}.${fmt === "jpeg" ? "jpg" : fmt}`);
    try {
      if (!fs.existsSync(out)) { fs.mkdirSync(cacheDir, { recursive: true }); await sharp(src).rotate().resize({ width: w, withoutEnlargement: true })[fmt]({ quality: 72 }).toFile(out); }
      res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
      res.type(fmt === "jpeg" ? "image/jpeg" : "image/" + fmt).sendFile(out);
    } catch (e) { res.sendFile(src); }
  }));

  // ---- 404 va xatolar (server.js oxirida chaqiriladi) ----
  return {
    fallbacks() {
      app.use("/api", (req, res) => res.status(404).json({ error: "API manzili topilmadi.", code: "not_found", status: 404 }));
      app.use((req, res) => {
        if (req.method !== "GET" && req.method !== "HEAD") return res.status(404).json({ error: "Topilmadi.", code: "not_found", status: 404 });
        render(res, req, "404.html", { status: 404, meta: { title: "404 — Kamyob Tabiat", noindex: true } });
      });
      // eslint-disable-next-line no-unused-vars
      app.use((err, req, res, next) => {
        if (res.headersSent) return;
        const status = err.status || err.statusCode || 500;
        if (req.path.startsWith("/api/")) return res.status(status).json({ error: status === 400 ? "So'rov noto'g'ri." : status === 413 ? "So'rov hajmi katta." : "Serverda xatolik yuz berdi.", code: status === 500 ? "server_error" : "bad_request", status });
        if (status >= 500) console.error("Sahifa xatosi:", err.message);
        res.status(status).send("Xatolik");
      });
    }
  };
}

module.exports = { mountPages };
