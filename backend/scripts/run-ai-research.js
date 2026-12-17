// One-shot Render Cron entry point. The hosting scheduler starts this process daily;
// no continuously running Node timer is required.
const fs = require("fs");
const path = require("path");

function loadDotEnv(file = path.join(__dirname, "..", "..", ".env")) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

async function main() {
  loadDotEnv();
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required for scheduled research");
  const { Pool } = require("pg");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: ["localhost", "127.0.0.1", "[::1]"].includes(new URL(process.env.DATABASE_URL).hostname.toLowerCase()) ? false : { rejectUnauthorized: true },
    max: 2,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 10000
  });
  try {
    const schema = await pool.query("SELECT to_regclass('public.ai_research_config') AS research_config,to_regclass('public.ai_article_candidates') AS article_candidates");
    if (!schema.rows[0] || !schema.rows[0].research_config || !schema.rows[0].article_candidates)
      throw new Error("AI admin/article migration is not applied; start the web service once before enabling the Cron Job");
    const configuredScope = process.env.AI_RESEARCH_SCOPE || "both";
    const scopes = configuredScope === "both" ? ["uzbekistan", "global"] : [configuredScope === "uzbekistan" ? "uzbekistan" : "global"];
    const results = [];
    for (const scope of scopes) {
      try { results.push({ scope, ...(await require("../platform/researcher").runResearch(pool, process.env, { trigger: "cron", scope })) }); }
      catch (error) { results.push({ scope, error: error.message }); process.exitCode = 1; }
    }
    try {
      const articleScope = process.env.AI_ARTICLE_RESEARCH_SCOPE || "both";
      results.push({ type: "articles", ...(await require("../platform/researcher").runArticleResearch(pool, process.env, { trigger: "cron", scope: articleScope })) });
    } catch (error) {
      results.push({ type: "articles", error: error.message });
      process.exitCode = 1;
    }
    console.log(JSON.stringify({ at: new Date().toISOString(), results }));
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error("Scheduled AI research failed:", error.message);
  process.exitCode = 1;
});
