const assert = require("assert");
const { normalizeScientificName, normalizeCandidate, normalizeArticleDraft, trustedUrl, parseJson, classifyAdminCommand } = require("../backend/platform/researcher");

(async () => {
  assert.strictEqual(normalizeScientificName("  Panthera   uncia "), "panthera uncia");
  assert.strictEqual(normalizeScientificName("Panthera-uncia"), "panthera uncia");
  assert.strictEqual(trustedUrl("https://www.iucnredlist.org/species/123"), "https://www.iucnredlist.org/species/123");
  assert.strictEqual(trustedUrl("http://www.iucnredlist.org/species/123"), null);
  assert.strictEqual(trustedUrl("https://example.invalid/species/123"), null);
  assert.strictEqual(trustedUrl("https://user:pass@gbif.org/"), null);

  const groundedSources = [
    { url: "https://www.iucnredlist.org/species/123", title: "IUCN assessment", organization: "www.iucnredlist.org" },
    { url: "https://www.gbif.org/species/456", title: "GBIF record", organization: "www.gbif.org" }
  ];
  const valid = normalizeCandidate({
    common_name: "Qor qoplon", common_name_en: "Snow leopard", scientific_name: "Panthera uncia", category: "animals",
    synonyms: ["Uncia uncia"], identifiers: { gbif_taxon_id: "12345", iucn_id: "22732" },
    source_urls: ["https://www.iucnredlist.org/species/123", "https://example.invalid/fake"],
    image_references: ["https://www.gbif.org/species/456", "javascript:alert(1)"],
    verification_summary: "Evidence checked"
  }, groundedSources, "global");
  assert.ok(valid);
  assert.strictEqual(valid.source_urls.length, 1);
  assert.strictEqual(valid.source_urls[0], groundedSources[0].url);
  assert.deepStrictEqual(valid.synonyms, ["Uncia uncia"]);
  assert.strictEqual(valid.identifiers.gbif_taxon_id, "12345");
  assert.strictEqual(valid.image_references.length, 1);
  assert.strictEqual(valid.verification_details.grounded, true);
  assert.strictEqual(normalizeCandidate({ scientific_name: "Panthera", category: "animals", source_urls: groundedSources.map((x) => x.url) }, groundedSources, "global"), null);
  assert.strictEqual(normalizeCandidate({ scientific_name: "Panthera leo", category: "animals", source_urls: ["https://example.invalid"] }, groundedSources, "global"), null);

  const article = normalizeArticleDraft({
    title: { uz: "Yangi ilmiy xabar", en: "New science report", ru: "Новая научная новость" },
    excerpt: { uz: "Qisqa xulosa", en: "Short summary", ru: "Краткое резюме" },
    content: { uz: "Tasdiqlangan faktlar.", en: "Verified facts.", ru: "Проверенные факты." },
    category: "science", tags: ["bioxilma-xillik"], event_date: "2026-12-05",
    source_urls: [groundedSources[0].url, "https://example.invalid/fake"], verification_summary: "Primary source checked"
  }, groundedSources);
  assert.ok(article);
  assert.strictEqual(article.source_urls.length, 1);
  assert.strictEqual(article.source_urls[0], groundedSources[0].url);
  assert.strictEqual(article.verification.grounded, true);
  assert.strictEqual(normalizeArticleDraft({ title: { uz: "Sarlavha", en: "Title" }, content: { uz: "Matn", en: "Text" }, category: "news", source_urls: ["https://example.invalid"] }, groundedSources), null);

  assert.deepStrictEqual(parseJson('```json\n{"candidates":[]}\n```'), { candidates: [] });
  assert.deepStrictEqual(await classifyAdminCommand({}, "Tasdiq kutayotgan turlarni ko'rsat"), { intent: "candidates", scope: "global" });
  assert.deepStrictEqual(await classifyAdminCommand({}, "O'zbekiston bo'yicha yangi turlarni izla"), { intent: "research", scope: "uzbekistan" });
  assert.deepStrictEqual(await classifyAdminCommand({}, "Bugungi hisobotni tayyorla"), { intent: "report", scope: "global" });
  assert.deepStrictEqual(await classifyAdminCommand({}, "Global noyob turlarni tahlil qil"), { intent: "research", scope: "global" });
  assert.deepStrictEqual(await classifyAdminCommand({}, "Yangi ilmiy yangilik izla"), { intent: "article_research", scope: "both" });
  console.log("AI RESEARCH: evidence filtering, deduplication normalization and safe command intents passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
