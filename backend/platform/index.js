// Kamyob Tabiat platformasi — server.js bilan integratsiya nuqtasi.
const path = require("path");
const { createDataset } = require("./dataset");
const { createWrites } = require("./writes");
const { mountApi } = require("./api");
const { mountAdmin } = require("./admin");
const { mountBotApi } = require("./bot-api");
const { mountPages } = require("./pages");
const { csrfProtection, simpleRateLimit } = require("./security");

const PAGE_TITLES = {
  catalog: { uz: "Turlar katalogi", ru: "Каталог видов", en: "Species catalog" }, areas: { uz: "Muhofaza etiladigan hududlar", ru: "Охраняемые территории", en: "Protected areas" },
  articles: { uz: "Maqolalar", ru: "Статьи", en: "Articles" }, map: { uz: "Biodiversity xaritasi", ru: "Карта биоразнообразия", en: "Biodiversity map" },
  statistics: { uz: "Statistika", ru: "Статистика", en: "Statistics" }, education: { uz: "Ta'lim", ru: "Образование", en: "Education" },
  favorites: { uz: "Sevimlilar", ru: "Избранное", en: "Favorites" }, compare: { uz: "Turlarni taqqoslash", ru: "Сравнение видов", en: "Compare species" }, search: { uz: "Qidiruv", ru: "Поиск", en: "Search" }
};
const PAGE_DESC = {
  catalog: { uz: "Noyob va yo'qolib borayotgan turlar katalogi: Qizil Kitob va IUCN holati, hudud va kategoriya bo'yicha filtr.", ru: "Каталог редких и исчезающих видов: статус Красной книги и МСОП, фильтры по региону и группе.", en: "Catalog of rare and endangered species with Red Book and IUCN status, region and group filters." },
  areas: { uz: "O'zbekistonning qo'riqxonalari, milliy bog'lari va biosfera rezervatlari.", ru: "Заповедники, национальные парки и биосферные резерваты Узбекистана.", en: "Reserves, national parks and biosphere reserves of Uzbekistan." },
  articles: { uz: "Tabiatni muhofaza qilish haqida maqolalar va yangiliklar.", ru: "Статьи и новости об охране природы.", en: "Articles and news about nature conservation." },
  map: { uz: "Turlar va muhofaza hududlarining interaktiv xaritasi.", ru: "Интерактивная карта видов и охраняемых территорий.", en: "Interactive map of species and protected areas." },
  statistics: { uz: "Bazadagi turlar, Qizil Kitob holatlari va hududlar statistikasi.", ru: "Статистика видов, статусов Красной книги и территорий.", en: "Statistics of species, Red Book statuses and areas." },
  education: { uz: "Ekologik viktorinalar va biodiversity faktlari.", ru: "Экологические викторины и факты о биоразнообразии.", en: "Ecology quizzes and biodiversity facts." }
};

// deps: { app, root, pool, dbReady, getLegacyList, upsertLegacy, deleteLegacy, isAuthenticated, currentEmail, isAdmin, requireAdmin, parseCookies, multer, csvUpload, parseCSV, env }
function mountPlatform(deps) {
  const { app } = deps;
  const ctx = {
    ...deps, dataDir: deps.dataDir || path.join(deps.root, "data"), isPublic: /^(1|true|yes)$/i.test(process.env.PUBLIC_SITE || ""),
    pageTitles: PAGE_TITLES, pageDesc: PAGE_DESC, aiLimiter: simpleRateLimit(60_000, Number(process.env.RATE_LIMIT_AI) || 20, "AI so'rovlari limiti oshdi. Birozdan keyin urinib ko'ring.")
  };
  ctx.dataset = createDataset(ctx);
  ctx.writes = createWrites(ctx, ctx.dataset);
  app.use("/api", csrfProtection(deps.parseCookies, ["/auth/", "/click/", "/bot/"]));
  mountApi(app, ctx);
  mountBotApi(app, ctx);
  mountAdmin(app, ctx);
  const pages = mountPages(app, ctx);
  return { ctx, fallbacks: pages.fallbacks, invalidate: () => ctx.dataset.invalidate() };
}

module.exports = { mountPlatform };