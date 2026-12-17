// Kamyob Tabiat — 1-bosqich migratsiyasi.
// Additive va idempotent: har safar server ishga tushganda xavfsiz ishlaydi.
const fs = require("fs");
const path = require("path");
const enrichment = require("./enrichment");
const { TAXONOMY, UZ_LEGACY_IDS, legacyIucn, BASE_SOURCES, BASE_AREAS } = require("./taxonomy");

const CATEGORIES = [
  ["animals", "Hayvonlar", "Животные", "Animals", 1],
  ["birds", "Qushlar", "Птицы", "Birds", 2],
  ["plants", "O'simliklar", "Растения", "Plants", 3],
  ["underwater", "Suv osti dunyosi", "Подводный мир", "Underwater", 4],
  ["fish", "Baliqlar", "Рыбы", "Fish", 5],
  ["reptiles", "Sudralib yuruvchilar", "Пресмыкающиеся", "Reptiles", 6],
  ["amphibians", "Amfibiyalar", "Земноводные", "Amphibians", 7],
  ["insects", "Hasharotlar", "Насекомые", "Insects", 8],
  ["fungi", "Zamburug'lar", "Грибы", "Fungi", 9]
];

// Qizil Kitob (O'zbekiston) darajalari — IUCN'dan alohida tizim
const RED_BOOK = [
  [0, "#6b7280", "✝", "Yo'q bo'lib ketgan", "Исчезнувший", "Extinct",
    "Tabiatda oxirgi marta uchragan va endi topilmaydi.", "Не встречается в природе.", "No longer found in nature."],
  [1, "#dc2626", "!", "Yo'qolib ketayotgan", "Находящийся под угрозой исчезновения", "Endangered",
    "Yo'qolib ketish xavfi bevosita mavjud.", "Существует непосредственная угроза исчезновения.", "Faces an immediate risk of extinction."],
  [2, "#f97316", "▼", "Zaif", "Уязвимый", "Vulnerable",
    "Soni kamayib bormoqda, kelajakda xavf ostida qolishi mumkin.", "Численность сокращается.", "Numbers are declining and may become endangered."],
  [3, "#eab308", "◐", "Tahdidga yaqin", "Близкий к угрожаемому", "Near threatened",
    "Hozircha xavf ostida emas, lekin unga yaqin.", "Пока не находится под угрозой, но близок к ней.", "Not yet threatened but close to qualifying."],
  [4, "#3b82f6", "?", "Ma'lumotlar tanqis", "Недостаточно данных", "Data deficient",
    "Baholash uchun ma'lumot yetarli emas.", "Данных для оценки недостаточно.", "Not enough data for an assessment."]
];

const IUCN = [
  ["EX", "#000000", 1, "Butunlay yo'q bo'lgan", "Исчезнувший", "Extinct"],
  ["EW", "#542344", 2, "Tabiatda yo'q bo'lgan", "Исчезнувший в дикой природе", "Extinct in the Wild"],
  ["CR", "#d81e05", 3, "Kritik xavf ostida", "На грани исчезновения", "Critically Endangered"],
  ["EN", "#fc7f3f", 4, "Xavf ostida", "Вымирающий", "Endangered"],
  ["VU", "#f9e814", 5, "Zaif", "Уязвимый", "Vulnerable"],
  ["NT", "#cce226", 6, "Tahdidga yaqin", "Близкий к угрожаемому", "Near Threatened"],
  ["LC", "#60c659", 7, "Xavotir tug'dirmaydi", "Наименьшая озабоченность", "Least Concern"],
  ["DD", "#d1d1c6", 8, "Ma'lumotlar yetarli emas", "Недостаточно данных", "Data Deficient"],
  ["NE", "#ffffff", 9, "Baholanmagan", "Не оценивался", "Not Evaluated"]
];

// O'zbekiston ma'muriy hududlari (koordinatalar — taxminiy markaz, xaritada tanlash uchun)
const REGIONS = [
  ["qoraqalpogiston", "Qoraqalpog'iston Respublikasi", "Республика Каракалпакстан", "Republic of Karakalpakstan", 43.8, 59.0],
  ["andijon", "Andijon viloyati", "Андижанская область", "Andijan Region", 40.78, 72.34],
  ["buxoro", "Buxoro viloyati", "Бухарская область", "Bukhara Region", 39.77, 64.42],
  ["fargona", "Farg'ona viloyati", "Ферганская область", "Fergana Region", 40.38, 71.79],
  ["jizzax", "Jizzax viloyati", "Джизакская область", "Jizzakh Region", 40.12, 67.84],
  ["xorazm", "Xorazm viloyati", "Хорезмская область", "Khorezm Region", 41.55, 60.63],
  ["namangan", "Namangan viloyati", "Наманганская область", "Namangan Region", 41.0, 71.67],
  ["navoiy", "Navoiy viloyati", "Навоийская область", "Navoi Region", 40.08, 65.38],
  ["qashqadaryo", "Qashqadaryo viloyati", "Кашкадарьинская область", "Kashkadarya Region", 38.86, 65.79],
  ["samarqand", "Samarqand viloyati", "Самаркандская область", "Samarkand Region", 39.65, 66.96],
  ["sirdaryo", "Sirdaryo viloyati", "Сырдарьинская область", "Syrdarya Region", 40.84, 68.66],
  ["surxondaryo", "Surxondaryo viloyati", "Сурхандарьинская область", "Surkhandarya Region", 37.94, 67.57],
  ["toshkent-viloyati", "Toshkent viloyati", "Ташкентская область", "Tashkent Region", 41.0, 69.6],
  ["toshkent-shahri", "Toshkent shahri", "город Ташкент", "Tashkent City", 41.31, 69.24]
];

const ARTICLE_CATEGORIES = [
  ["news", "Yangiliklar", "Новости", "News"],
  ["conservation", "Muhofaza", "Охрана", "Conservation"],
  ["science", "Ilm-fan", "Наука", "Science"],
  ["education", "Ta'lim", "Образование", "Education"]
];

// Eski `category` (matn) -> yangi categories.slug bir xil, shuning uchun to'g'ridan-to'g'ri bog'lanadi.
function slugify(str) {
  return String(str || "").toLowerCase()
    .replace(/['`ʻʼ‘’]/g, "")
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, "-").replace(/^-+|-+$/g, "");
}

async function runMigration(pool) {
  const sql = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");

  // Tartib muhim: lug'at jadvallar species'dagi FOREIGN KEY'lardan oldin yaratilishi kerak.
  // schema.sql ichida ALTER TABLE species jadvallardan keyin turadi, shuning uchun bitta so'rov yetadi.
  await pool.query("BEGIN");
  try {
    await pool.query(sql);

    for (const [slug, uz, ru, en, order] of CATEGORIES)
      await pool.query(`INSERT INTO categories(slug,name_uz,name_ru,name_en,sort_order) VALUES($1,$2,$3,$4,$5)
        ON CONFLICT (slug) DO NOTHING`, [slug, uz, ru, en, order]);

    for (const r of RED_BOOK)
      await pool.query(`INSERT INTO red_book_statuses(code,color,icon,name_uz,name_ru,name_en,desc_uz,desc_ru,desc_en)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (code) DO NOTHING`, r);

    for (const r of IUCN)
      await pool.query(`INSERT INTO iucn_statuses(code,color,sort_order,name_uz,name_ru,name_en)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT (code) DO NOTHING`, r);

    for (const [slug, uz, ru, en, lat, lng] of REGIONS)
      await pool.query(`INSERT INTO regions(slug,country_code,name_uz,name_ru,name_en,latitude,longitude)
        VALUES($1,'UZ',$2,$3,$4,$5,$6) ON CONFLICT (slug) DO NOTHING`, [slug, uz, ru, en, lat, lng]);

    for (const [slug, uz, ru, en] of ARTICLE_CATEGORIES)
      await pool.query(`INSERT INTO article_categories(slug,name_uz,name_ru,name_en) VALUES($1,$2,$3,$4)
        ON CONFLICT (slug) DO NOTHING`, [slug, uz, ru, en]);

    // Eski turlarni yangi tuzilmaga bog'lash: kategoriya + slug + tarjimalar.
    // MUHIM: Qizil Kitob/IUCN statuslari bu yerda TO'QIB QO'YILMAYDI — ular admin tomonidan
    // manba bilan kiritiladi (aks holda soxta ilmiy ma'lumot bo'lib qoladi).
    await pool.query(`UPDATE species s SET category_id = c.id FROM categories c
      WHERE s.category_id IS NULL AND c.slug = s.category`);

    const { rows } = await pool.query(`SELECT id, name_en, name_uz FROM species WHERE slug IS NULL ORDER BY id`);
    const used = new Set((await pool.query(`SELECT slug FROM species WHERE slug IS NOT NULL`)).rows.map(r => r.slug));
    for (const r of rows) {
      let base = slugify(r.name_en) || slugify(r.name_uz) || `species-${r.id}`;
      let slug = base, n = 2;
      while (used.has(slug)) slug = `${base}-${n++}`;
      used.add(slug);
      await pool.query(`UPDATE species SET slug=$1 WHERE id=$2`, [slug, r.id]);
    }

    for (const lang of ["uz", "ru", "en"]) {
      await pool.query(`INSERT INTO species_translations(species_id,lang,common_name,description,status_text)
        SELECT id, $1::text, name_${lang}, description_${lang}, status_${lang} FROM species
        ON CONFLICT (species_id, lang) DO NOTHING`, [lang]);
    }

    // Ilmiy nomlar (faqat bo'sh bo'lsa) va eski matnli statusdan aynan mos IUCN kodi
    const sp = (await pool.query(`SELECT id, status_en, scientific_name, synonyms, iucn_code FROM species`)).rows;
    for (const r of sp) {
      const t = TAXONOMY[r.id];
      if (t && !r.scientific_name) {
        await pool.query(`UPDATE species SET scientific_name=$1, synonyms=$2 WHERE id=$3`, [t[0], (t[1] || []).join(", "), r.id]);
      }
      const code = !r.iucn_code && legacyIucn(r.id, r.status_en);
      if (code) await pool.query(`UPDATE species SET iucn_code=$1 WHERE id=$2`, [code, r.id]);
    }

    // Asosiy manbalar katalogi va muhofaza hududlari (faqat bo'sh bo'lsa)
    if (!(await pool.query(`SELECT 1 FROM sources LIMIT 1`)).rowCount) {
      for (const b of BASE_SOURCES)
        await pool.query(`INSERT INTO sources(title,organization,url,year,type) VALUES($1,$2,$3,$4,$5)`, [b.title, b.organization, b.url, b.year, b.type]);
    }
    if (!(await pool.query(`SELECT 1 FROM protected_areas LIMIT 1`)).rowCount) {
      for (const a of BASE_AREAS) {
        const reg = a.region ? (await pool.query(`SELECT id FROM regions WHERE slug=$1`, [a.region])).rows[0] : null;
        const ins = await pool.query(`INSERT INTO protected_areas(slug,type,region_id) VALUES($1,$2,$3) RETURNING id`, [a.slug, a.type, reg ? reg.id : null]);
        for (const lang of ["uz", "ru", "en"])
          await pool.query(`INSERT INTO protected_area_translations(protected_area_id,lang,name) VALUES($1,$2,$3)`, [ins.rows[0].id, lang, a[lang]]);
      }
    }

    // Eski O'zbekiston ID ro'yxati (server.js: UZBEKISTAN_IDS) endi bazadagi flagga aylantiriladi
    await pool.query(`UPDATE species SET is_uzbekistan = TRUE WHERE id = ANY($1::int[]) AND is_uzbekistan = FALSE`,
      [UZ_LEGACY_IDS]);

    // v7: yangi turlar uchun boyitilgan ma'lumot. FAQAT bo'sh maydonlar to'ldiriladi (admin qiymatlari saqlanadi).
    const { ENRICH, allSources, sourcesFor, RB_BASE_TITLE } = enrichment;
    for (const s of allSources()) {
      const ex = await pool.query(`SELECT id FROM sources WHERE url=$1 LIMIT 1`, [s.url]);
      if (!ex.rowCount) await pool.query(`INSERT INTO sources(title,organization,url,year,type) VALUES($1,$2,$3,$4,$5)`, [s.title, s.organization, s.url, s.year, s.type]);
    }
    for (const [idStr, r] of Object.entries(ENRICH)) {
      const id = Number(idStr);
      if (!(await pool.query(`SELECT 1 FROM species WHERE id=$1`, [id])).rowCount) continue;
      await pool.query(`UPDATE species SET
          scientific_name = CASE WHEN COALESCE(scientific_name,'')='' THEN $2 ELSE scientific_name END,
          synonyms = CASE WHEN COALESCE(synonyms,'')='' THEN $3 ELSE synonyms END,
          subcategory = CASE WHEN COALESCE(subcategory,'')='' THEN $4 ELSE subcategory END,
          iucn_code = COALESCE(iucn_code, $5),
          country = CASE WHEN COALESCE(country,'')='' THEN $6 ELSE country END,
          red_book_ref = CASE WHEN COALESCE(red_book_ref,'')='' THEN $7 ELSE red_book_ref END,
          red_book_code = COALESCE(red_book_code, $8::int),
          is_uzbekistan = (is_uzbekistan OR $9::boolean)
        WHERE id=$1`, [id, r.scientific_name, (r.synonyms || []).join(", "), r.subcategory, r.iucn_code, r.country, r.red_book_ref || "", r.red_book_code == null ? null : r.red_book_code, !!r.is_uzbekistan]);
      for (const s of sourcesFor(id)) {
        const q = s.rbBase ? await pool.query(`SELECT id FROM sources WHERE title=$1 LIMIT 1`, [RB_BASE_TITLE]) : await pool.query(`SELECT id FROM sources WHERE url=$1 LIMIT 1`, [s.url]);
        if (q.rowCount) await pool.query(`INSERT INTO species_sources(species_id,source_id) VALUES($1,$2) ON CONFLICT DO NOTHING`, [id, q.rows[0].id]);
      }
    }

    await pool.query("COMMIT");
  } catch (err) {
    await pool.query("ROLLBACK");
    throw err;
  }
  // v2 AI/admin workflow is additive and idempotent; never replaces existing species data.
  const aiAdminSql = fs.readFileSync(path.join(__dirname, "migrations", "002_ai_admin.sql"), "utf8");
  await pool.query(aiAdminSql);

  const articleAiSql = fs.readFileSync(path.join(__dirname, "migrations", "003_ai_article_research.sql"), "utf8");
  await pool.query(articleAiSql);
}

module.exports = { runMigration, slugify, CATEGORIES, RED_BOOK, IUCN, REGIONS, ARTICLE_CATEGORIES };
