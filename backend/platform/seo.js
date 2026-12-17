// Kamyob Tabiat — dinamik SEO: title/description/canonical/OG/Twitter/JSON-LD va sitemap.
const { escapeHtml, tr } = require("./lib");
const { imageUrl } = require("./dataset");

const SITE = "Kamyob Tabiat";
const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s || "");
const j = (o) => JSON.stringify(o).replace(/</g, "\\u003c");

function baseUrl(req) {
  if (process.env.SITE_URL) return process.env.SITE_URL.replace(/\/+$/, "");
  return `${req.protocol}://${req.get("host")}`;
}

function abs(base, u) { return !u ? "" : /^https?:\/\//.test(u) ? u : base + u; }

function headBlock(m, lang) {
  const robots = m.noindex ? `<meta name="robots" content="noindex, nofollow">` : `<meta name="robots" content="index, follow, max-image-preview:large">`;
  const alt = m.path ? ["uz", "ru", "en"].map((l) => `<link rel="alternate" hreflang="${l}" href="${escapeHtml(m.base + m.path + (m.path.includes("?") ? "&" : "?") + "lang=" + l)}">`).join("\n") : "";
  return `<title>${escapeHtml(m.title)}</title>
<meta name="description" content="${escapeHtml(m.description)}">
${robots}
<link rel="canonical" href="${escapeHtml(m.canonical)}">
${alt}
<meta property="og:type" content="${m.ogType || "website"}">
<meta property="og:site_name" content="${SITE}">
<meta property="og:title" content="${escapeHtml(m.title)}">
<meta property="og:description" content="${escapeHtml(m.description)}">
<meta property="og:url" content="${escapeHtml(m.canonical)}">
<meta property="og:locale" content="${lang === "ru" ? "ru_RU" : lang === "en" ? "en_US" : "uz_UZ"}">
${m.image ? `<meta property="og:image" content="${escapeHtml(m.image)}">\n<meta name="twitter:image" content="${escapeHtml(m.image)}">` : ""}
<meta name="twitter:card" content="${m.image ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${escapeHtml(m.title)}">
<meta name="twitter:description" content="${escapeHtml(m.description)}">
${(m.jsonld || []).map((o) => `<script type="application/ld+json">${j(o)}</script>`).join("\n")}`;
}

function speciesMeta(sp, ds, lang, base, noindex) {
  const name = tr(sp.names, lang);
  const desc = trunc(tr(sp.text.description, lang), 300) || `${name}${sp.scientific_name ? " (" + sp.scientific_name + ")" : ""} — ${SITE}`;
  const url = `${base}/species/${sp.slug}`;
  const img = abs(base, imageUrl(sp.image));
  const cat = ds.catBy.get(sp.category);
  const jsonld = [
    { "@context": "https://schema.org", "@type": "Taxon", name: sp.scientific_name || name, alternateName: [name, ...Object.values(sp.names), ...sp.synonyms].filter((v, i, a) => v && a.indexOf(v) === i),
      description: desc, url, ...(img ? { image: img } : {}), taxonRank: "species", ...(cat ? { additionalType: tr(cat.name, "en") } : {}),
      ...(sp.iucn_code ? { additionalProperty: { "@type": "PropertyValue", name: "IUCN Red List category", value: sp.iucn_code } } : {}) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: SITE, item: base + "/" },
      { "@type": "ListItem", position: 2, name: cat ? tr(cat.name, lang) : "Species", item: `${base}/${sp.category}` },
      { "@type": "ListItem", position: 3, name, item: url }] }
  ];
  return { title: `${name}${sp.scientific_name ? " (" + sp.scientific_name + ")" : ""} — ${SITE}`, description: desc, canonical: url, path: `/species/${sp.slug}`, base, image: img, jsonld, noindex, ogType: "article" };
}

function areaMeta(a, ds, lang, base, noindex) {
  const name = tr(a.names, lang), desc = trunc(tr(a.description, lang), 300) || `${name} — ${SITE}`;
  const url = `${base}/protected-areas/${a.slug}`, img = abs(base, imageUrl(a.image));
  const place = { "@context": "https://schema.org", "@type": "Place", name, description: desc, url, ...(img ? { image: img } : {}) };
  if (a.lat != null && a.lng != null) place.geo = { "@type": "GeoCoordinates", latitude: a.lat, longitude: a.lng };
  return { title: `${name} — ${SITE}`, description: desc, canonical: url, path: `/protected-areas/${a.slug}`, base, image: img, jsonld: [place], noindex };
}

function articleMeta(a, ds, lang, base, noindex) {
  const title = tr(a.title, lang), desc = trunc(tr(a.excerpt, lang) || tr(a.content, lang), 300), url = `${base}/articles/${a.slug}`, img = abs(base, imageUrl(a.image));
  return { title: `${title} — ${SITE}`, description: desc, canonical: url, path: `/articles/${a.slug}`, base, image: img, ogType: "article", noindex,
    jsonld: [{ "@context": "https://schema.org", "@type": "Article", headline: title, description: desc, ...(img ? { image: img } : {}), author: { "@type": "Person", name: a.author || SITE },
      datePublished: a.publication_date || undefined, mainEntityOfPage: url, publisher: { "@type": "Organization", name: SITE } }] };
}

function sitemap(ds, base) {
  const urls = [];
  const add = (loc, pri, freq, lastmod) => urls.push(`  <url><loc>${escapeHtml(base + loc)}</loc>${lastmod ? `<lastmod>${String(lastmod).slice(0, 10)}</lastmod>` : ""}<changefreq>${freq}</changefreq><priority>${pri}</priority></url>`);
  add("/", "1.0", "weekly");
  ["/species", "/map", "/protected-areas", "/articles", "/statistics", "/education", "/compare", "/contact.html"].forEach((p) => add(p, "0.7", "weekly"));
  ds.categories.forEach((c) => add("/" + c.slug, "0.8", "weekly"));
  ds.species.forEach((s) => add("/species/" + s.slug, "0.9", "monthly", s.updated_at));
  ds.areas.forEach((a) => add("/protected-areas/" + a.slug, "0.7", "monthly"));
  ds.articles.filter((a) => a.is_published).forEach((a) => add("/articles/" + a.slug, "0.6", "monthly", a.publication_date));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}

module.exports = { baseUrl, headBlock, speciesMeta, areaMeta, articleMeta, sitemap, abs };
