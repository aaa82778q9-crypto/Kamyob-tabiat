/* =========================================================
   KAMYOB TABIAT — platform front-end (katalog, tur profili, xarita, hududlar, maqolalar,
   statistika, ta'lim, sevimlilar, taqqoslash, universal qidiruv, bosh sahifa bloklari)
   Mavjud site.js ustiga qo'shiladi: til/mavzu/nav/compare uchun site.js ishlatiladi.
   ========================================================= */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var lang = function () { return (typeof ktLang === "function" ? ktLang() : localStorage.getItem("kt_lang")) || "uz"; };
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var mode = function () { return localStorage.getItem("kt_region") === "uzbekistan" ? "uzbekistan" : "global"; };

  /* ---------- tarjimalar (UZ asosiy) ---------- */
  var P = {
    uz: { intl: "Xalqaro muhofaza", regionsT: "Viloyatlar bo'yicha", loading: "Yuklanmoqda…", retry: "Qayta urinish", err: "Ma'lumotni yuklab bo'lmadi.", empty: "Hech narsa topilmadi.", noData: "Ma'lumot hali kiritilmagan", viewProfile: "Profilni ko'rish", compare: "Taqqoslash", fav: "Sevimlilarga qo'shish", unfav: "Sevimlilardan olib tashlash",
      all: "Hammasi", search: "Qidirish", category: "Kategoriya", status: "Qizil Kitob holati", iucn: "IUCN holati", region: "Hudud", sort: "Saralash", sortRel: "Moslik", sortName: "Nom (A–Z)", sortStatus: "Xavf darajasi", sortNew: "Yangilari",
      rb: "Qizil Kitob (O'zbekiston)", iucnL: "IUCN", none: "Statusi kiritilmagan", found: "ta natija", page: "Sahifa", prev: "Oldingi", next: "Keyingi", uz: "O'zbekiston", gl: "Global",
      overview: "Umumiy ma'lumot", biology: "Biologiya", habitat: "Yashash muhiti", threats: "Tahdidlar", conservation: "Muhofaza", map: "Xarita", media: "Media", sources: "Manbalar", areas: "Muhofaza hududlari", similar: "O'xshash turlar",
      population: "Populyatsiya", trend: "Tendensiya", distribution: "Tarqalishi", size: "O'lchami", weight: "Vazni", lifespan: "Umr uzunligi", diet: "Oziqlanishi", reproduction: "Ko'payishi", altitude: "Balandlik", ecoRole: "Ekologik roli", lastObs: "Oxirgi kuzatuv", scientific: "Ilmiy nom", synonyms: "Sinonimlar",
      science: "Ma'lumotlar to'liqligi", dataConfidence: "Maydonlar to'ldirilishi", highConf: "Batafsil", mediumConf: "Qisman", lowConf: "Ma'lumot kam", completeness: "maydonlar kiritilgan", completenessNote: "Taxminiy maydonlar to'liqligi; mustaqil ilmiy tekshiruv bahosi emas.", sourceCenter: "Manbalar", dataVersion: "Ma'lumotlar holati", reviewed: "Mustaqil ilmiy tekshiruv qayd etilmagan.", lastVerified: "Yozuv yangilangan",
      pdf: "PDF", print: "Chop etish", share: "Ulashish", copied: "Havola nusxalandi", increasing: "O'smoqda", stable: "Barqaror", decreasing: "Kamaymoqda", unknown: "Noma'lum",
      noCoords: "Bu tur uchun koordinata hali kiritilmagan.", noSources: "Bu yozuv uchun manba hali kiritilmagan.", srcBy: "Manba", year: "Yil", video: "Video", audio: "Audio",
      suggest: "Takliflar", sp: "Turlar", ar: "Hududlar", art: "Maqolalar", aiAsk: "AI dan tushuntirish so'rash", aiThink: "AI baza ma'lumotlarini o'qiyapti…", aiRefs: "Bazadagi manbalar", aiNoSrc: "Bazada manba ko'rsatilmagan",
      layers: "Qatlamlar", filters: "Filtrlar", all3: "Barcha turlar", reserves: "Qo'riqxonalar", parks: "Milliy bog'lar", biosphere: "Biosfera rezervatlari", otherAreas: "Boshqa hududlar", drawn: "xaritada",
      areaType: "Turi", area: "Maydoni", est: "Tashkil etilgan", level: "Muhofaza darajasi", hours: "Ish vaqti", address: "Manzil", flora: "Flora", fauna: "Fauna", endSp: "Xavf ostidagi turlar", ha: "ga",
      state_reserve: "Davlat qo'riqxonasi", national_park: "Milliy tabiat bog'i", biosphere_reserve: "Biosfera rezervati", zakaznik: "Buyurtma qo'riqxonasi", natural_monument: "Tabiat yodgorligi", other: "Boshqa muhofaza hududi",
      readMore: "Batafsil", by: "Muallif", tag: "Teg", allCats: "Barcha bo'limlar", draftNote: "",
      totalSp: "Jami turlar", uzSp: "O'zbekiston turlari", animals: "Hayvonlar", birds: "Qushlar", plants: "O'simliklar", fish: "Baliqlar", underwater: "Suv osti", pa: "Muhofaza hududlari", rbSp: "Qizil Kitob turlari",
      catDist: "Kategoriyalar bo'yicha", rbDist: "Qizil Kitob holatlari", iucnDist: "IUCN kategoriyalari", regDist: "O'zbekiston hududlari bo'yicha turlar", paDist: "Muhofaza hududlari turlari", spCount: "Kategoriya bo'yicha turlar soni",
      unassigned: "Statusi hali kiritilmagan turlar", regNote: "Faqat hududi kiritilgan O'zbekiston turlari hisoblanadi.", liveNote: "Ma'lumotlar bazadan real vaqtda hisoblanadi.",
      quiz: "Viktorina", facts: "Faktlar", eduArt: "Maqolalar va yangiliklar", start: "Boshlash", question: "Savol", score: "Natija", correct: "To'g'ri javoblar", again: "Qayta o'ynash", explain: "Tushuntirish", nextQ: "Keyingi savol", finish: "Yakunlash", review: "Javoblar tahlili", quizNone: "Viktorina uchun bazada yetarli ma'lumot yo'q.",
      cmpMin: "Taqqoslash uchun kamida 2 ta tur tanlang (eng ko'pi 4 ta).", cmpAdd: "Tur qo'shish", remove: "Olib tashlash", cmpMax: "Eng ko'pi bilan 4 ta tur taqqoslanadi.", favEmpty: "Hali sevimli turlar yo'q.", favNote: "Tizimga kirgan bo'lsangiz sevimlilar bazada saqlanadi.",
      notFound: "Sahifa topilmadi", home: "Bosh sahifaga qaytish", featured: "Tanlangan xavf ostidagi turlar", rbCats: "Qizil Kitob toifalari", latest: "Oxirgi maqolalar", projects: "Muhofaza loyihalari", viewAll: "Barchasini ko'rish", cta: "Katalogni oching",
      eduTitle: "Ta'lim bo'limi", eduText: "Bazadagi haqiqiy ma'lumotlardan tuzilgan viktorina va faktlar.", openMap: "Xaritani ochish", mapPrev: "Biodiversity xaritasi", total: "Jami" },
    ru: { intl: "Международная охрана", regionsT: "По регионам", loading: "Загрузка…", retry: "Повторить", err: "Не удалось загрузить данные.", empty: "Ничего не найдено.", noData: "Данные ещё не внесены", viewProfile: "Открыть профиль", compare: "Сравнить", fav: "В избранное", unfav: "Убрать из избранного",
      all: "Все", search: "Поиск", category: "Категория", status: "Статус Красной книги", iucn: "Статус МСОП", region: "Регион", sort: "Сортировка", sortRel: "Релевантность", sortName: "Название (А–Я)", sortStatus: "Степень угрозы", sortNew: "Новые",
      rb: "Красная книга (Узбекистан)", iucnL: "МСОП", none: "Статус не указан", found: "результатов", page: "Страница", prev: "Назад", next: "Далее", uz: "Узбекистан", gl: "Глобально",
      overview: "Обзор", biology: "Биология", habitat: "Среда обитания", threats: "Угрозы", conservation: "Охрана", map: "Карта", media: "Медиа", sources: "Источники", areas: "Охраняемые территории", similar: "Похожие виды",
      population: "Численность", trend: "Тенденция", distribution: "Распространение", size: "Размер", weight: "Вес", lifespan: "Продолжительность жизни", diet: "Питание", reproduction: "Размножение", altitude: "Высота", ecoRole: "Экологическая роль", lastObs: "Последнее наблюдение", scientific: "Научное название", synonyms: "Синонимы",
      science: "Полнота данных", dataConfidence: "Заполненность полей", highConf: "Подробно", mediumConf: "Частично", lowConf: "Мало данных", completeness: "полей заполнено", completenessNote: "Примерная полнота полей, а не оценка независимой научной проверки.", sourceCenter: "Источники", dataVersion: "Состояние данных", reviewed: "Независимая научная проверка не указана.", lastVerified: "Запись обновлена",
      pdf: "PDF", print: "Печать", share: "Поделиться", copied: "Ссылка скопирована", increasing: "Растёт", stable: "Стабильна", decreasing: "Сокращается", unknown: "Неизвестно",
      noCoords: "Координаты для этого вида пока не внесены.", noSources: "Источники для этой записи пока не указаны.", srcBy: "Источник", year: "Год", video: "Видео", audio: "Аудио",
      suggest: "Подсказки", sp: "Виды", ar: "Территории", art: "Статьи", aiAsk: "Попросить AI пояснить", aiThink: "AI читает данные базы…", aiRefs: "Записи в базе", aiNoSrc: "Источник в базе не указан",
      layers: "Слои", filters: "Фильтры", all3: "Все виды", reserves: "Заповедники", parks: "Национальные парки", biosphere: "Биосферные резерваты", otherAreas: "Другие территории", drawn: "на карте",
      areaType: "Тип", area: "Площадь", est: "Основан", level: "Уровень охраны", hours: "Часы работы", address: "Адрес", flora: "Флора", fauna: "Фауна", endSp: "Виды под угрозой", ha: "га",
      state_reserve: "Государственный заповедник", national_park: "Национальный природный парк", biosphere_reserve: "Биосферный резерват", zakaznik: "Заказник", natural_monument: "Памятник природы", other: "Другая охраняемая территория",
      readMore: "Подробнее", by: "Автор", tag: "Тег", allCats: "Все разделы", draftNote: "",
      totalSp: "Всего видов", uzSp: "Виды Узбекистана", animals: "Животные", birds: "Птицы", plants: "Растения", fish: "Рыбы", underwater: "Подводный мир", pa: "Охраняемые территории", rbSp: "Виды Красной книги",
      catDist: "По категориям", rbDist: "Статусы Красной книги", iucnDist: "Категории МСОП", regDist: "Виды по регионам Узбекистана", paDist: "Типы охраняемых территорий", spCount: "Количество видов по категориям",
      unassigned: "Виды без указанного статуса", regNote: "Учитываются только виды Узбекистана с указанным регионом.", liveNote: "Данные считаются из базы в реальном времени.",
      quiz: "Викторина", facts: "Факты", eduArt: "Статьи и новости", start: "Начать", question: "Вопрос", score: "Результат", correct: "Правильные ответы", again: "Играть снова", explain: "Пояснение", nextQ: "Следующий вопрос", finish: "Завершить", review: "Разбор ответов", quizNone: "В базе недостаточно данных для викторины.",
      cmpMin: "Выберите минимум 2 вида для сравнения (максимум 4).", cmpAdd: "Добавить вид", remove: "Убрать", cmpMax: "Можно сравнивать не более 4 видов.", favEmpty: "Избранных видов пока нет.", favNote: "После входа избранное сохраняется в базе.",
      notFound: "Страница не найдена", home: "На главную", featured: "Избранные виды под угрозой", rbCats: "Категории Красной книги", latest: "Последние статьи", projects: "Природоохранные проекты", viewAll: "Смотреть все", cta: "Открыть каталог",
      eduTitle: "Образование", eduText: "Викторины и факты, составленные из реальных данных базы.", openMap: "Открыть карту", mapPrev: "Карта биоразнообразия", total: "Всего" },
    en: { intl: "International protection", regionsT: "By region", loading: "Loading…", retry: "Retry", err: "Could not load the data.", empty: "Nothing found.", noData: "No data entered yet", viewProfile: "View profile", compare: "Compare", fav: "Add to favorites", unfav: "Remove from favorites",
      all: "All", search: "Search", category: "Category", status: "Red Book status", iucn: "IUCN status", region: "Region", sort: "Sort", sortRel: "Relevance", sortName: "Name (A–Z)", sortStatus: "Threat level", sortNew: "Newest",
      rb: "Red Book (Uzbekistan)", iucnL: "IUCN", none: "No status entered", found: "results", page: "Page", prev: "Previous", next: "Next", uz: "Uzbekistan", gl: "Global",
      overview: "Overview", biology: "Biology", habitat: "Habitat", threats: "Threats", conservation: "Conservation", map: "Map", media: "Media", sources: "Sources", areas: "Protected areas", similar: "Similar species",
      population: "Population", trend: "Trend", distribution: "Distribution", size: "Size", weight: "Weight", lifespan: "Lifespan", diet: "Diet", reproduction: "Reproduction", altitude: "Altitude", ecoRole: "Ecological role", lastObs: "Last observed", scientific: "Scientific name", synonyms: "Synonyms",
      science: "Data completeness", dataConfidence: "Fields completed", highConf: "Detailed", mediumConf: "Partial", lowConf: "Limited data", completeness: "fields completed", completenessNote: "Approximate field completeness, not a measure of independent scientific review.", sourceCenter: "Sources", dataVersion: "Data status", reviewed: "Independent scientific verification is not recorded.", lastVerified: "Record updated",
      pdf: "PDF", print: "Print", share: "Share", copied: "Link copied", increasing: "Increasing", stable: "Stable", decreasing: "Decreasing", unknown: "Unknown",
      noCoords: "No coordinates have been entered for this species yet.", noSources: "No sources have been listed for this record yet.", srcBy: "Source", year: "Year", video: "Video", audio: "Audio",
      suggest: "Suggestions", sp: "Species", ar: "Areas", art: "Articles", aiAsk: "Ask AI to explain", aiThink: "AI is reading the database…", aiRefs: "Database records", aiNoSrc: "No source listed in the database",
      layers: "Layers", filters: "Filters", all3: "All species", reserves: "Reserves", parks: "National parks", biosphere: "Biosphere reserves", otherAreas: "Other areas", drawn: "on the map",
      areaType: "Type", area: "Area", est: "Established", level: "Protection level", hours: "Visiting hours", address: "Address", flora: "Flora", fauna: "Fauna", endSp: "Endangered species", ha: "ha",
      state_reserve: "State reserve", national_park: "National nature park", biosphere_reserve: "Biosphere reserve", zakaznik: "Wildlife sanctuary", natural_monument: "Natural monument", other: "Other protected area",
      readMore: "Read more", by: "By", tag: "Tag", allCats: "All sections", draftNote: "",
      totalSp: "Total species", uzSp: "Uzbekistan species", animals: "Animals", birds: "Birds", plants: "Plants", fish: "Fish", underwater: "Underwater", pa: "Protected areas", rbSp: "Red Book species",
      catDist: "By category", rbDist: "Red Book statuses", iucnDist: "IUCN categories", regDist: "Species by Uzbekistan region", paDist: "Protected area types", spCount: "Species count by category",
      unassigned: "Species with no status entered yet", regNote: "Only Uzbekistan species with a region assigned are counted.", liveNote: "Figures are computed from the database in real time.",
      quiz: "Quiz", facts: "Facts", eduArt: "Articles and news", start: "Start", question: "Question", score: "Score", correct: "Correct answers", again: "Play again", explain: "Explanation", nextQ: "Next question", finish: "Finish", review: "Answer review", quizNone: "Not enough data in the database for a quiz.",
      cmpMin: "Select at least 2 species to compare (up to 4).", cmpAdd: "Add species", remove: "Remove", cmpMax: "You can compare up to 4 species.", favEmpty: "No favorite species yet.", favNote: "When signed in, favorites are stored in the database.",
      notFound: "Page not found", home: "Back to home", featured: "Featured endangered species", rbCats: "Red Book categories", latest: "Latest articles", projects: "Conservation projects", viewAll: "View all", cta: "Open the catalog",
      eduTitle: "Education", eduText: "Quizzes and facts built from real database records.", openMap: "Open the map", mapPrev: "Biodiversity map", total: "Total" }
  };
  var t = function (k) { return (P[lang()] || P.uz)[k] || P.uz[k] || k; };
  window.ktP = t;

  /* ---------- tarmoq ---------- */
  function api(path, opts) {
    var sep = path.indexOf("?") === -1 ? "?" : "&";
    var url = path.indexOf("lang=") === -1 ? path + sep + "lang=" + lang() : path;
    return fetch(url, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error(d.error || t("err")); e.status = r.status; throw e; } return d; });
    });
  }
  function qs(o) { return Object.keys(o).filter(function (k) { return o[k] !== "" && o[k] != null; }).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]); }).join("&"); }
  function stateHTML(kind, msg, retry) {
    if (kind === "loading") return '<div class="state" role="status"><div class="spinner"></div>' + esc(t("loading")) + "</div>";
    if (kind === "error") return '<div class="state" role="alert"><p>' + esc(msg || t("err")) + '</p><button type="button" class="btn-gold" data-retry>' + esc(t("retry")) + "</button></div>";
    return '<div class="state"><p>' + esc(msg || t("empty")) + "</p></div>";
  }
  function bindRetry(box, fn) { var b = $("[data-retry]", box); if (b) b.addEventListener("click", fn); }

  /* ---------- rasmlar: lazy + responsive (WebP/AVIF /imgx orqali) ---------- */
  function img(url, alt, sizes, eager) {
    if (!url) return '<div class="sp-ph" aria-hidden="true">KAMYOB TABIAT</div>';
    var m = /^\/img\/([^/?#]+)$/.exec(url), attrs = ' alt="' + esc(alt || "") + '" decoding="async"' + (eager ? ' fetchpriority="high"' : ' loading="lazy"');
    if (m) {
      var f = m[1];
      if (/^[\w.\-]+$/.test(f) && /\.(jpe?g|png|webp)$/i.test(f)) {
        var set = [320, 640, 1024].map(function (w) { return "/imgx/" + f + "?w=" + w + " " + w + "w"; }).join(", ");
        return '<img src="/imgx/' + f + '?w=640" srcset="' + set + '" sizes="' + (sizes || "(max-width:600px) 100vw, 320px") + '"' + attrs + ' data-fb="' + esc(url) + '">';
      }
    }
    return '<img src="' + esc(url) + '"' + attrs + ">";
  }

  // imgx ishlamasa asl rasmga qaytish (inline onerror o'rniga — CSP uchun)
  document.addEventListener("error", function (e) { var i = e.target; if (i && i.tagName === "IMG" && i.dataset && i.dataset.fb && !i.dataset.fbDone) { i.dataset.fbDone = "1"; i.removeAttribute("srcset"); i.src = i.dataset.fb; } }, true);
  document.addEventListener("submit", function (e) { if (e.target.matches && e.target.matches("form.filters")) e.preventDefault(); });

  /* ---------- badge'lar: Qizil Kitob va IUCN aralashtirilmaydi ---------- */
  function rbBadge(rb) { return rb ? '<span class="badge" style="--c:' + esc(rb.color) + '" title="' + esc(t("rb")) + ": " + esc(rb.name) + '"><i aria-hidden="true">' + esc(rb.icon) + "</i>" + esc(t("rb").split(" ")[0]) + ": " + esc(rb.name) + "</span>" : ""; }
  function textOn(hex) { var h = String(hex).replace("#", ""); if (h.length !== 6) return "#000"; var c = [0, 2, 4].map(function (k) { var v = parseInt(h.substr(k, 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); var L = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return L > 0.35 ? "#000" : "#fff"; }
  function iucnBadge(i) { return i ? '<span class="badge iucn" style="--c:' + esc(i.color) + ';--t:' + textOn(i.color) + '" title="IUCN: ' + esc(i.name) + '"><b>' + esc(i.code) + "</b>IUCN · " + esc(i.name) + "</span>" : ""; }
  function legacyBadge(s) { return !s.red_book && !s.iucn && s.status_text ? '<span class="badge legacy">' + esc(s.status_text) + "</span>" : ""; }

  /* ---------- sevimlilar ---------- */
  var Fav = (function () {
    var set = new Set(JSON.parse(localStorage.getItem("kt_fav") || "[]")), logged = false, ready = null;
    function saveLocal() { localStorage.setItem("kt_fav", JSON.stringify(Array.from(set))); }
    function sync() {
      if (ready) return ready;
      ready = fetch("/api/csrf", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (a) {
        if (!a.authenticated) throw new Error("guest");
        return fetch("/api/favorites", { credentials: "same-origin" });
      }).then(function (r) {
        if (!r.ok) throw new Error("guest");
        logged = true;
        var local = Array.from(set);
        return (local.length ? fetch("/api/favorites/merge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: local }) }).then(function (m) { return m.json(); }) : r.json());
      }).then(function (d) { set = new Set(d.ids || []); saveLocal(); }).catch(function () { logged = false; });
      return ready;
    }
    function toggle(id) {
      id = Number(id); var on = !set.has(id);
      on ? set.add(id) : set.delete(id); saveLocal(); updateBadge();
      if (logged) fetch("/api/favorites/" + id, { method: on ? "POST" : "DELETE" }).catch(function () {});
      return on;
    }
    function updateBadge() { var l = $("#favLink"); if (l) l.setAttribute("data-count", set.size ? String(set.size) : ""); }
    return { sync: sync, toggle: toggle, has: function (id) { return set.has(Number(id)); }, ids: function () { return Array.from(set); }, isLogged: function () { return logged; }, updateBadge: updateBadge };
  })();

  /* ---------- taqqoslash (kt_compare, 2–4 ta) ---------- */
  function cmpList() { try { return JSON.parse(localStorage.getItem("kt_compare") || "[]"); } catch (e) { return []; } }
  function cmpSave(l) { localStorage.setItem("kt_compare", JSON.stringify(l)); if (typeof renderCompareBar === "function") renderCompareBar(); }
  function cmpToggle(id, name) {
    var l = cmpList(), i = l.findIndex(function (x) { return String(x.id) === String(id); });
    if (i >= 0) { l.splice(i, 1); cmpSave(l); return true; }
    if (l.length >= 4) { alert(t("cmpMax")); return false; }
    l.push({ id: String(id), name: name }); cmpSave(l); return true;
  }

  /* ---------- tur kartasi ---------- */
  function card(s) {
    var loc = [s.region && s.region.name, s.province, s.country].filter(Boolean).join(", ");
    var inCmp = cmpList().some(function (x) { return String(x.id) === String(s.id); });
    return '<article class="sp-card"><div class="sp-media">' + img(s.image_url, s.name) +
      '<div class="sp-tools"><button type="button" class="icon-btn" data-fav="' + s.id + '" aria-pressed="' + Fav.has(s.id) + '" aria-label="' + esc(Fav.has(s.id) ? t("unfav") : t("fav")) + '">' + (Fav.has(s.id) ? "♥" : "♡") + "</button></div></div>" +
      '<div class="sp-body"><span class="chip">' + esc(s.category_name) + "</span><h3><a href=\"" + esc(s.url) + '">' + esc(s.name) + "</a></h3>" +
      (s.scientific_name ? '<span class="sci">' + esc(s.scientific_name) + "</span>" : "") +
      '<div class="sp-badges">' + rbBadge(s.red_book) + iucnBadge(s.iucn) + legacyBadge(s) + "</div>" +
      (loc ? '<div class="sp-loc">📍 ' + esc(loc) + "</div>" : "") +
      (s.description ? '<p class="sp-desc">' + esc(s.description) + "</p>" : "") +
      '<div class="sp-foot"><a class="btn-ghost" href="' + esc(s.url) + '">' + esc(t("viewProfile")) + '</a><label class="cmp-lbl"><input type="checkbox" data-cmp="' + s.id + '" data-name="' + esc(s.name) + '"' + (inCmp ? " checked" : "") + "> " + esc(t("compare")) + "</label></div></div></article>";
  }
  function bindCards(root) {
    $$("[data-fav]", root).forEach(function (b) {
      b.addEventListener("click", function (e) {
        e.preventDefault(); var on = Fav.toggle(b.dataset.fav);
        b.setAttribute("aria-pressed", on); b.textContent = on ? "♥" : "♡"; b.setAttribute("aria-label", on ? t("unfav") : t("fav"));
        document.dispatchEvent(new CustomEvent("kt:fav", { detail: { id: b.dataset.fav, on: on } }));
      });
    });
    $$("[data-cmp]", root).forEach(function (c) { c.addEventListener("change", function () { if (!cmpToggle(c.dataset.cmp, c.dataset.name)) c.checked = false; }); });
  }
  function pager(box, meta, go) {
    if (!meta || meta.pages <= 1) { box.innerHTML = ""; return; }
    var pgs = [], from = Math.max(1, meta.page - 2), to = Math.min(meta.pages, meta.page + 2);
    for (var i = from; i <= to; i++) pgs.push(i);
    box.innerHTML = '<button type="button" data-p="' + (meta.page - 1) + '"' + (meta.hasPrev ? "" : " disabled") + ' aria-label="' + esc(t("prev")) + '">‹</button>' +
      (from > 1 ? '<button type="button" data-p="1">1</button>' + (from > 2 ? "<span>…</span>" : "") : "") +
      pgs.map(function (p) { return '<button type="button" data-p="' + p + '"' + (p === meta.page ? ' class="cur" aria-current="page"' : "") + ">" + p + "</button>"; }).join("") +
      (to < meta.pages ? (to < meta.pages - 1 ? "<span>…</span>" : "") + '<button type="button" data-p="' + meta.pages + '">' + meta.pages + "</button>" : "") +
      '<button type="button" data-p="' + (meta.page + 1) + '"' + (meta.hasNext ? "" : " disabled") + ' aria-label="' + esc(t("next")) + '">›</button>';
    $$("[data-p]", box).forEach(function (b) { b.addEventListener("click", function () { go(Number(b.dataset.p)); }); });
  }
  function opt(v, label, sel) { return '<option value="' + esc(v) + '"' + (sel ? " selected" : "") + ">" + esc(label) + "</option>"; }
  function debounce(fn, ms) { var h; return function () { var a = arguments; clearTimeout(h); h = setTimeout(function () { fn.apply(null, a); }, ms); }; }
  var urlParams = function () { return new URLSearchParams(location.search); };
  function replaceUrl(o) { var q = qs(o); history.replaceState(null, "", location.pathname + (q ? "?" + q : "")); }

  /* ================= KATALOG ================= */
  function initCatalog() {
    var fixed = document.body.dataset.category || "";
    var up = urlParams(), st = { q: up.get("q") || "", category: fixed || up.get("category") || "", status: up.get("status") || "", iucn: up.get("iucn") || "", region: up.get("region") || "", sort: up.get("sort") || "", page: Number(up.get("page")) || 1 };
    var form = $("#catFilters"), grid = $("#spGrid"), pg = $("#spPager"), count = $("#spCount");
    Promise.all([api("/api/categories"), api("/api/red-book"), api("/api/regions")]).then(function (r) {
      var cats = r[0].results, rb = r[1], regs = r[2].results;
      form.innerHTML =
        '<div class="f-field q"><label for="fq">' + esc(t("search")) + '</label><input id="fq" type="search" value="' + esc(st.q) + '" autocomplete="off"></div>' +
        '<div class="f-field"><label for="fc">' + esc(t("category")) + '</label><select id="fc">' + opt("", t("all")) + cats.map(function (c) { return opt(c.slug, c.name, c.slug === st.category); }).join("") + "</select></div>" +
        '<div class="f-field"><label for="fs">' + esc(t("status")) + '</label><select id="fs">' + opt("", t("all")) + rb.statuses.map(function (s) { return opt(String(s.code), s.name, String(s.code) === st.status); }).join("") + opt("none", t("none"), st.status === "none") + "</select></div>" +
        '<div class="f-field"><label for="fi">' + esc(t("iucn")) + '</label><select id="fi">' + opt("", t("all")) + rb.iucn.map(function (s) { return opt(s.code, s.code + " — " + s.name, s.code === st.iucn); }).join("") + "</select></div>" +
        '<div class="f-field"><label for="fr">' + esc(t("region")) + '</label><select id="fr">' + opt("", t("all")) + regs.map(function (s) { return opt(s.slug, s.name, s.slug === st.region); }).join("") + "</select></div>" +
        '<div class="f-field"><label for="fo">' + esc(t("sort")) + '</label><select id="fo">' + opt("", t("sortRel"), !st.sort) + opt("name", t("sortName"), st.sort === "name") + opt("status", t("sortStatus"), st.sort === "status") + opt("newest", t("sortNew"), st.sort === "newest") + "</select></div>";
      if (fixed) { $("#fc").value = fixed; }
      $$("select", form).forEach(function (s) { s.addEventListener("change", function () { read(); st.page = 1; load(); }); });
      $("#fq").addEventListener("input", debounce(function () { read(); st.page = 1; load(); }, 300));
    }).catch(function () {});
    function read() { st.q = $("#fq").value.trim(); st.category = $("#fc").value; st.status = $("#fs").value; st.iucn = $("#fi").value; st.region = $("#fr").value; st.sort = $("#fo").value; }
    $$(".seg [data-mode]").forEach(function (b) {
      b.classList.toggle("active", b.dataset.mode === mode());
      b.addEventListener("click", function () { localStorage.setItem("kt_region", b.dataset.mode); $$(".seg [data-mode]").forEach(function (x) { x.classList.toggle("active", x === b); }); st.page = 1; load(); });
    });
    function load() {
      grid.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
      var q = { q: st.q, category: st.category, status: st.status, iucn: st.iucn, region: st.region, sort: st.sort, page: st.page, limit: 12, mode: mode() };
      replaceUrl({ q: st.q, category: fixed ? "" : st.category, status: st.status, iucn: st.iucn, region: st.region, sort: st.sort, page: st.page > 1 ? st.page : "" });
      api("/api/species?" + qs(q)).then(function (d) {
        count.textContent = d.meta.total + " " + t("found");
        if (!d.results.length) { grid.innerHTML = stateHTML("empty"); pg.innerHTML = ""; return; }
        grid.innerHTML = d.results.map(card).join(""); bindCards(grid);
        pager(pg, d.meta, function (p) { st.page = p; load(); window.scrollTo({ top: grid.offsetTop - 120, behavior: "smooth" }); });
      }).catch(function (e) { grid.innerHTML = stateHTML("error", e.message); bindRetry(grid, load); pg.innerHTML = ""; });
    }
    Fav.sync().then(load);
    document.addEventListener("kt:lang", function () { initCatalog.rerender && initCatalog.rerender(); });
  }

  /* ================= TUR PROFILI ================= */
  var LEAFLET_TILES = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", LEAFLET_ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
  function row(label, val) { return val ? "<div><small>" + esc(label) + "</small><strong>" + esc(val) + "</strong></div>" : ""; }
  function para(text) { return text ? "<p>" + esc(text) + "</p>" : '<p class="empty-note">' + esc(t("noData")) + "</p>"; }
  function mediaHTML(s) {
    var out = "";
    if (s.gallery && s.gallery.length) out += '<div class="gallery">' + s.gallery.map(function (g, i) { return img(g, s.name + " — " + (i + 1), "(max-width:600px) 50vw, 220px"); }).join("") + "</div>";
    if (s.video) out += /\.(mp4|webm)$/i.test(s.video) ? '<video controls preload="none" playsinline style="width:100%;border-radius:12px;margin-top:14px"' + (s.image_url ? ' poster="' + esc(s.image_url) + '"' : "") + '><source src="' + esc(s.video) + '"></video>' : '<p style="margin-top:14px"><a class="btn-ghost" href="' + esc(s.video) + '" target="_blank" rel="noopener noreferrer">▶ ' + esc(t("video")) + "</a></p>";
    if (s.audio) out += '<p style="margin-top:14px"><audio controls preload="none" src="' + esc(s.audio) + '" aria-label="' + esc(t("audio")) + '"></audio></p>';
    return out || '<p class="empty-note">' + esc(t("noData")) + "</p>";
  }
  function initSpecies() {
    var root = $("#speciesRoot"), key = document.body.dataset.slug;
    function load() {
      root.innerHTML = '<div class="container p-main">' + stateHTML("loading") + "</div>";
      api("/api/species/" + encodeURIComponent(key)).then(function (s) { render(s); document.title = s.name + (s.scientific_name ? " (" + s.scientific_name + ")" : "") + " — Kamyob Tabiat"; })
        .catch(function (e) { root.innerHTML = '<div class="container p-main">' + stateHTML("error", e.message) + "</div>"; bindRetry(root, load); });
    }
    function render(s) {
      var trend = s.population_trend ? t(s.population_trend) : "";
      var rbCard = s.red_book ? '<div class="status-card" style="--c:' + esc(s.red_book.color) + '"><small>' + esc(t("rb")) + "</small><strong>" + esc(s.red_book.icon + " " + s.red_book.name) + "</strong><p>" + esc(s.red_book.desc) + "</p></div>" : '<div class="status-card" style="--c:#6b7280"><small>' + esc(t("rb")) + "</small><strong>" + esc(t("none")) + "</strong></div>";
      var iuCard = s.iucn ? '<div class="status-card" style="--c:' + esc(s.iucn.color) + '"><small>' + esc(t("iucnL")) + "</small><strong>" + esc(s.iucn.code + " — " + s.iucn.name) + "</strong></div>" : '<div class="status-card" style="--c:#6b7280"><small>' + esc(t("iucnL")) + "</small><strong>" + esc(t("none")) + "</strong></div>";
      var loc = [s.region && s.region.name, s.province, s.country].filter(Boolean).join(", ");
      var sourcesCount = Array.isArray(s.sources) ? s.sources.length : 0;
      var completeness = Math.min(100, Math.round((sourcesCount * 18) + (s.lat != null ? 18 : 0) + (s.image_url ? 10 : 0) + (s.description ? 16 : 0) + (s.population ? 10 : 0) + (s.habitat ? 8 : 0) + (s.conservation ? 8 : 0) + (s.threats ? 8 : 0)));
      var completenessLabel = completeness >= 80 ? t("highConf") : completeness >= 60 ? t("mediumConf") : t("lowConf");
      var completenessTone = completeness >= 80 ? "confidence-high" : completeness >= 60 ? "confidence-medium" : "confidence-low";
      var updatedAt = s.updated_at || t("noData");
      root.innerHTML =
        '<section class="sp-hero"><div class="sp-hero-bg" style="background-image:url(\'' + esc(s.image_url || "") + '\')"></div><div class="container sp-hero-grid"><div>' +
        '<nav class="crumbs" aria-label="breadcrumb"><span><a href="/home.html">Kamyob Tabiat</a></span><span><a href="/' + esc(s.category) + '">' + esc(s.category_name) + "</a></span><span>" + esc(s.name) + "</span></nav>" +
        '<span class="chip">' + esc(s.category_name) + (s.subcategory ? " · " + esc(s.subcategory) : "") + "</span><h1>" + esc(s.name) + "</h1>" + (s.scientific_name ? '<div class="sci">' + esc(s.scientific_name) + "</div>" : "") +
        '<div class="status-row">' + rbCard + iuCard + (!s.red_book && !s.iucn && s.status_text ? '<div class="status-card" style="--c:#8a8a7a"><small>' + esc(t("status")) + '</small><strong>' + esc(s.status_text) + "</strong></div>" : "") + "</div>" +
        '<div class="actions-row"><a class="btn-gold" href="/api/species/' + s.id + "/pdf?lang=" + lang() + '" download>⇩ ' + esc(t("pdf")) + '</a><button type="button" class="btn-ghost" id="bPrint">⎙ ' + esc(t("print")) + '</button><button type="button" class="btn-ghost" id="bShare">⤴ ' + esc(t("share")) + '</button>' +
        '<button type="button" class="btn-ghost" id="bFav" aria-pressed="' + Fav.has(s.id) + '">' + (Fav.has(s.id) ? "♥ " + esc(t("unfav")) : "♡ " + esc(t("fav"))) + '</button><button type="button" class="btn-ghost" id="bCmp" aria-pressed="' + cmpList().some(function (x) { return String(x.id) === String(s.id); }) + '">⇄ ' + esc(t("compare")) + "</button></div></div>" +
        '<div class="sp-hero-img">' + img(s.image_url, s.name, "(max-width:820px) 100vw, 50vw", true) + "</div></div></section>" +
        '<div class="container sp-layout"><nav class="toc" aria-label="' + esc(t("overview")) + '">' + [["overview", "overview"], ["science", "science"], ["biology", "biology"], ["habitat", "habitat"], ["threats", "threats"], ["conservation", "conservation"], ["map", "map"], ["media", "media"], ["sources", "sources"]].map(function (x) { return '<a href="#' + x[0] + '">' + esc(t(x[1])) + "</a>"; }).join("") + "</nav><div>" +
        '<section class="sec" id="overview"><h2>' + esc(t("overview")) + "</h2>" + para(s.description) + '<div class="kv" style="margin-top:16px">' + row(t("population"), s.population) + row(t("trend"), trend) + row(t("distribution"), loc) + row(t("lastObs"), s.last_observed) + row(t("intl"), s.international_protection) + row(t("synonyms"), (s.synonyms || []).join(", ")) + "</div>" + (s.distribution ? "<p>" + esc(s.distribution) + "</p>" : "") + (s.ecological_role ? "<h3 style='margin:18px 0 8px'>" + esc(t("ecoRole")) + "</h3><p>" + esc(s.ecological_role) + "</p>" : "") + "</section>" +
        '<section class="sec" id="science"><h2>' + esc(t("science")) + '</h2><div class="confidence-grid"><div class="confidence-card"><span>' + esc(t("dataConfidence")) + '</span><strong class="' + completenessTone + '">' + esc(completenessLabel) + '</strong><div class="confidence-meter"><i style="width:' + completeness + '%"></i></div><small>' + completeness + '% ' + esc(t("completeness")) + '. ' + esc(t("completenessNote")) + '</small></div><div class="confidence-card"><span>' + esc(t("sourceCenter")) + '</span><strong>' + sourcesCount + ' ' + esc(t("sources")) + '</strong><small>' + esc(t("lastVerified")) + ': ' + esc(updatedAt) + '</small></div><div class="confidence-card"><span>' + esc(t("dataVersion")) + '</span><strong>v1.0.0</strong><small>' + esc(t("reviewed")) + '</small></div></div></section>' +
        '<section class="sec" id="biology"><h2>' + esc(t("biology")) + '</h2><div class="kv">' + row(t("size"), s.size) + row(t("weight"), s.weight) + row(t("lifespan"), s.lifespan) + "</div>" + (s.diet ? "<h3 style='margin:12px 0 6px'>" + esc(t("diet")) + "</h3><p>" + esc(s.diet) + "</p>" : "") + (s.reproduction ? "<h3 style='margin:12px 0 6px'>" + esc(t("reproduction")) + "</h3><p>" + esc(s.reproduction) + "</p>" : "") + (!s.size && !s.weight && !s.lifespan && !s.diet && !s.reproduction ? '<p class="empty-note">' + esc(t("noData")) + "</p>" : "") + "</section>" +
        '<section class="sec" id="habitat"><h2>' + esc(t("habitat")) + '</h2><div class="kv">' + row(t("altitude"), s.altitude) + "</div>" + para(s.habitat) + "</section>" +
        '<section class="sec" id="threats"><h2>' + esc(t("threats")) + "</h2>" + para(s.threats) + "</section>" +
        '<section class="sec" id="conservation"><h2>' + esc(t("conservation")) + "</h2>" + para(s.conservation) + (s.protected_areas.length ? "<h3 style='margin:16px 0 8px'>" + esc(t("areas")) + '</h3><div class="pill-row">' + s.protected_areas.map(function (a) { return '<a class="btn-ghost" href="' + esc(a.url) + '">' + esc(a.name) + "</a>"; }).join("") + "</div>" : "") + "</section>" +
        '<section class="sec" id="map"><h2>' + esc(t("map")) + "</h2>" + (s.lat != null ? '<div class="mini-map" id="miniMap" role="img" aria-label="' + esc(t("map") + ": " + s.name) + '"></div>' : '<p class="empty-note">' + esc(t("noCoords")) + "</p>") + "</section>" +
        '<section class="sec" id="media"><h2>' + esc(t("media")) + "</h2>" + mediaHTML(s) + "</section>" +
        '<section class="sec" id="sources"><h2>' + esc(t("sources")) + "</h2>" + (s.sources.length ? '<ol class="src-list">' + s.sources.map(function (x) { return "<li><div><strong>" + esc(x.title) + "</strong><br><small>" + esc([x.organization, x.year].filter(Boolean).join(" · ")) + "</small>" + (x.url ? '<br><a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + esc(x.url) + "</a>" : "") + "</div></li>"; }).join("") + "</ol>" : '<p class="empty-note">' + esc(t("noSources")) + "</p>") + "</section>" +
        (s.similar.length ? '<section class="sec" id="similar"><h2>' + esc(t("similar")) + '</h2><div class="sp-grid">' + s.similar.map(card).join("") + "</div></section>" : "") + "</div></div>";
      $("#bPrint").addEventListener("click", function () { window.print(); });
      $("#bShare").addEventListener("click", function () {
        var data = { title: s.name, text: s.description.slice(0, 120), url: location.href.split("#")[0] };
        if (navigator.share) navigator.share(data).catch(function () {}); else if (navigator.clipboard) navigator.clipboard.writeText(data.url).then(function () { toast(t("copied")); });
      });
      $("#bFav").addEventListener("click", function () { var on = Fav.toggle(s.id); this.setAttribute("aria-pressed", on); this.textContent = on ? "♥ " + t("unfav") : "♡ " + t("fav"); });
      $("#bCmp").addEventListener("click", function () { cmpToggle(s.id, s.name); this.setAttribute("aria-pressed", cmpList().some(function (x) { return String(x.id) === String(s.id); })); });
      bindCards(root);
      if (s.lat != null && window.L) {
        var m = L.map("miniMap", { scrollWheelZoom: false }).setView([s.lat, s.lng], 5);
        L.tileLayer(LEAFLET_TILES, { attribution: LEAFLET_ATTR, maxZoom: 18 }).addTo(m);
        L.marker([s.lat, s.lng]).addTo(m).bindPopup("<strong>" + esc(s.name) + "</strong>");
      }
    }
    load();
  }
  function toast(msg) { var d = document.createElement("div"); d.setAttribute("role", "status"); d.textContent = msg; d.style.cssText = "position:fixed;left:50%;bottom:90px;transform:translateX(-50%);background:var(--gold-bright);color:#1b1306;padding:10px 18px;border-radius:999px;z-index:10001;font-weight:600"; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 2200); }

  /* ================= XARITA ================= */
  var CAT_COLOR = { animals: "#c98a3d", birds: "#b5503d", plants: "#7a9b57", underwater: "#3d86c9", fish: "#3db0c9", reptiles: "#8a9b3d", amphibians: "#4fa87a", insects: "#c9b13d", fungi: "#a06bb5" };
  var AREA_COLOR = { state_reserve: "#d9b45a", national_park: "#5cae6a", biosphere_reserve: "#4aa3c9", zakaznik: "#c98a3d", natural_monument: "#a06bb5", other: "#999" };
  function popupSpecies(s) { return '<div class="popup">' + (s.image_url ? '<img src="' + esc(s.image_url) + '" alt="' + esc(s.name) + '" loading="lazy">' : "") + "<strong>" + esc(s.name) + "</strong>" + (s.scientific_name ? "<em>" + esc(s.scientific_name) + "</em><br>" : "") + (s.red_book ? "<small>" + esc(s.red_book.name) + "</small><br>" : "") + '<a href="' + esc(s.url) + '">' + esc(t("viewProfile")) + " →</a></div>"; }
  function initMapPage() {
    if (!window.L) { $("#mapBox").innerHTML = stateHTML("error"); return; }
    var map = L.map("mapBox", { scrollWheelZoom: true }).setView([41.3, 64.5], 5);
    L.tileLayer(LEAFLET_TILES, { attribution: LEAFLET_ATTR, maxZoom: 18 }).addTo(map);
    var groups = {}, up = urlParams(), f = { status: up.get("status") || "", region: up.get("region") || "" }, cluster = L.layerGroup().addTo(map);
    var layerDefs = [["all", t("all3"), "#cea052"]].concat(Object.keys(CAT_COLOR).map(function (c) { return [c, t(c) || c, CAT_COLOR[c]]; }));
    var areaDefs = [["state_reserve", t("reserves"), AREA_COLOR.state_reserve], ["national_park", t("parks"), AREA_COLOR.national_park], ["biosphere_reserve", t("biosphere"), AREA_COLOR.biosphere_reserve], ["other", t("otherAreas"), AREA_COLOR.other]];
    var panel = $("#layerPanel"), info = $("#mapInfo");
    Promise.all([api("/api/red-book"), api("/api/regions"), api("/api/categories")]).then(function (r) {
      var cats = r[2].results, nameBy = {}; cats.forEach(function (c) { nameBy[c.slug] = c.name; });
      layerDefs = [["all", t("all3"), "#cea052"]].concat(cats.map(function (c) { return [c.slug, c.name, CAT_COLOR[c.slug] || "#cea052"]; }));
      panel.innerHTML = "<h2>" + esc(t("layers")) + "</h2>" +
        '<label class="chk"><input type="checkbox" data-sp="all" checked> <span class="dot" style="background:#cea052"></span>' + esc(t("all3")) + "</label>" +
        cats.map(function (c) { return '<label class="chk"><input type="checkbox" data-sp="' + c.slug + '" disabled> <span class="dot" style="background:' + (CAT_COLOR[c.slug] || "#cea052") + '"></span>' + esc(c.name) + "</label>"; }).join("") + "<hr style='border:0;border-top:1px solid var(--line)'>" +
        areaDefs.map(function (a) { return '<label class="chk"><input type="checkbox" data-ar="' + a[0] + '" checked> <span class="dot" style="background:' + a[2] + '"></span>' + esc(a[1]) + "</label>"; }).join("") +
        "<h2>" + esc(t("filters")) + '</h2><div class="f-field"><label for="mfs">' + esc(t("status")) + '</label><select id="mfs">' + opt("", t("all")) + r[0].statuses.map(function (s) { return opt(String(s.code), s.name, String(s.code) === f.status); }).join("") + '</select></div><div class="f-field"><label for="mfr">' + esc(t("region")) + '</label><select id="mfr">' + opt("", t("all")) + r[1].results.map(function (s) { return opt(s.slug, s.name, s.slug === f.region); }).join("") + "</select></div>";
      $$("input", panel).forEach(function (i) { i.addEventListener("change", function () { if (i.dataset.sp === "all") $$("[data-sp]:not([data-sp=all])", panel).forEach(function (x) { x.disabled = i.checked; if (i.checked) x.checked = false; }); draw(); }); });
      $$("select", panel).forEach(function (s) { s.addEventListener("change", function () { f.status = $("#mfs").value; f.region = $("#mfr").value; load(); }); });
      load();
    }).catch(function (e) { panel.innerHTML = stateHTML("error", e.message); bindRetry(panel, initMapPage); });
    var data = { sp: [], ar: [] };
    function load() {
      info.textContent = t("loading");
      Promise.all([api("/api/map/species?" + qs({ mode: mode(), status: f.status, region: f.region })), api("/api/map/areas?" + qs({ region: f.region }))]).then(function (r) { data.sp = r[0].results; data.ar = r[1].results; draw(true); })
        .catch(function (e) { info.innerHTML = esc(e.message) + ' <button type="button" class="btn-ghost" id="mapRetry">' + esc(t("retry")) + "</button>"; $("#mapRetry").addEventListener("click", load); });
    }
    function draw(fit) {
      cluster.clearLayers();
      var all = $("[data-sp=all]", panel).checked, on = {}; $$("[data-sp]:not([data-sp=all])", panel).forEach(function (x) { on[x.dataset.sp] = x.checked; });
      var pts = [], nSp = 0, nAr = 0;
      data.sp.forEach(function (s) {
        if (!all && !on[s.category]) return;
        var c = (s.red_book && s.red_book.color) || CAT_COLOR[s.category] || "#cea052";
        L.circleMarker([s.lat, s.lng], { radius: 8, color: "#111", weight: 1.5, fillColor: c, fillOpacity: .9 }).bindPopup(popupSpecies(s)).addTo(cluster); pts.push([s.lat, s.lng]); nSp++;
      });
      var typeOn = {}; $$("[data-ar]", panel).forEach(function (x) { typeOn[x.dataset.ar] = x.checked; });
      data.ar.forEach(function (a) {
        var key = ["state_reserve", "national_park", "biosphere_reserve"].indexOf(a.type) >= 0 ? a.type : "other"; if (!typeOn[key]) return;
        L.marker([a.lat, a.lng], { icon: L.divIcon({ className: "", html: '<div style="width:18px;height:18px;border-radius:4px;background:' + (AREA_COLOR[a.type] || "#999") + ';border:2px solid #111;transform:rotate(45deg)"></div>', iconSize: [18, 18] }) })
          .bindPopup('<div class="popup">' + (a.image_url ? '<img src="' + esc(a.image_url) + '" alt="" loading="lazy">' : "") + "<strong>" + esc(a.name) + "</strong><small>" + esc(t(a.type)) + '</small><br><a href="' + esc(a.url) + '">' + esc(t("viewProfile")) + " →</a></div>").addTo(cluster); pts.push([a.lat, a.lng]); nAr++;
      });
      info.textContent = nSp + " " + t("sp").toLowerCase() + " · " + nAr + " " + t("ar").toLowerCase() + " " + t("drawn");
      if (!pts.length) info.textContent += " — " + t("noCoords");
      if (fit && pts.length) map.fitBounds(pts, { padding: [40, 40], maxZoom: 8 });
    }
    setTimeout(function () { map.invalidateSize(); }, 300);
  }

  /* ================= MUHOFAZA HUDUDLARI ================= */
  function areaCard(a) {
    return '<a class="card-link" href="' + esc(a.url) + '"><div class="sp-media">' + img(a.image_url, a.name, "(max-width:600px) 100vw, 330px") + '</div><div class="sp-body"><span class="chip">' + esc(t(a.type)) + "</span><h3>" + esc(a.name) + "</h3>" +
      '<div class="sp-loc">' + esc([a.region && a.region.name, a.area_ha ? Number(a.area_ha).toLocaleString(lang()) + " " + t("ha") : "", a.established_year ? a.established_year : ""].filter(Boolean).join(" · ")) + "</div>" + (a.description ? '<p class="sp-desc">' + esc(a.description) + "</p>" : "") + "</div></a>";
  }
  function initAreas() {
    var form = $("#areaFilters"), grid = $("#areaGrid"), pg = $("#areaPager"), st = { type: "", region: "", q: "", page: 1 };
    api("/api/regions").then(function (r) {
      var types = ["state_reserve", "national_park", "biosphere_reserve", "zakaznik", "natural_monument", "other"];
      form.innerHTML = '<div class="f-field q"><label for="aq">' + esc(t("search")) + '</label><input id="aq" type="search" autocomplete="off"></div><div class="f-field"><label for="at">' + esc(t("areaType")) + '</label><select id="at">' + opt("", t("all")) + types.map(function (x) { return opt(x, t(x)); }).join("") + '</select></div><div class="f-field"><label for="ar">' + esc(t("region")) + '</label><select id="ar">' + opt("", t("all")) + r.results.map(function (x) { return opt(x.slug, x.name); }).join("") + "</select></div>";
      form.style.gridTemplateColumns = "2fr 1fr 1fr";
      $("#aq").addEventListener("input", debounce(function () { st.q = $("#aq").value.trim(); st.page = 1; load(); }, 300));
      $("#at").addEventListener("change", function () { st.type = this.value; st.page = 1; load(); }); $("#ar").addEventListener("change", function () { st.region = this.value; st.page = 1; load(); });
    }).catch(function () {});
    function load() {
      grid.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
      api("/api/protected-areas?" + qs({ type: st.type, region: st.region, q: st.q, page: st.page, limit: 12 })).then(function (d) {
        if (!d.results.length) { grid.innerHTML = stateHTML("empty"); pg.innerHTML = ""; return; }
        grid.innerHTML = d.results.map(areaCard).join(""); pager(pg, d.meta, function (p) { st.page = p; load(); });
      }).catch(function (e) { grid.innerHTML = stateHTML("error", e.message); bindRetry(grid, load); });
    }
    load();
  }
  function initAreaDetail() {
    var root = $("#areaRoot"), key = document.body.dataset.slug;
    function load() {
      root.innerHTML = stateHTML("loading");
      api("/api/protected-areas/" + encodeURIComponent(key)).then(function (a) {
        document.title = a.name + " — Kamyob Tabiat";
        root.innerHTML = '<nav class="crumbs"><span><a href="/home.html">Kamyob Tabiat</a></span><span><a href="/protected-areas">' + esc(t("areas")) + "</a></span><span>" + esc(a.name) + '</span></nav><div class="p-head"><span class="kicker">' + esc(t(a.type)) + "</span><h1>" + esc(a.name) + "</h1></div>" +
          (a.image_url ? '<div class="sp-hero-img" style="margin-bottom:30px;max-height:460px">' + img(a.image_url, a.name, "100vw", true) + "</div>" : "") +
          '<div class="kv">' + row(t("region"), a.region && a.region.name) + row(t("area"), a.area_ha ? Number(a.area_ha).toLocaleString(lang()) + " " + t("ha") : "") + row(t("est"), a.established_year) + row(t("level"), a.protection_level) + row(t("hours"), a.visiting_hours) + row(t("address"), a.address) + "</div>" +
          '<section class="sec"><h2>' + esc(t("overview")) + "</h2>" + para(a.description) + "</section>" +
          '<section class="sec"><h2>' + esc(t("flora")) + "</h2>" + para(a.flora) + "<h2 style='margin-top:30px'>" + esc(t("fauna")) + "</h2>" + para(a.fauna) + "</section>" +
          '<section class="sec"><h2>' + esc(t("endSp")) + "</h2>" + (a.species.length ? '<div class="sp-grid">' + a.species.map(card).join("") + "</div>" : '<p class="empty-note">' + esc(t("noData")) + "</p>") + "</section>" +
          '<section class="sec"><h2>' + esc(t("map")) + "</h2>" + (a.lat != null ? '<div class="mini-map" id="areaMap"></div>' : '<p class="empty-note">' + esc(t("noCoords")) + "</p>") + "</section>" +
          '<section class="sec"><h2>' + esc(t("sources")) + "</h2>" + (a.sources.length ? '<ol class="src-list">' + a.sources.map(function (x) { return "<li><div><strong>" + esc(x.title) + "</strong>" + (x.url ? '<br><a href="' + esc(x.url) + '" target="_blank" rel="noopener noreferrer">' + esc(x.url) + "</a>" : "") + "</div></li>"; }).join("") + "</ol>" : '<p class="empty-note">' + esc(t("noSources")) + "</p>") + "</section>";
        bindCards(root);
        if (a.lat != null && window.L) { var m = L.map("areaMap", { scrollWheelZoom: false }).setView([a.lat, a.lng], 8); L.tileLayer(LEAFLET_TILES, { attribution: LEAFLET_ATTR, maxZoom: 18 }).addTo(m); L.marker([a.lat, a.lng]).addTo(m).bindPopup(esc(a.name)); }
      }).catch(function (e) { root.innerHTML = stateHTML("error", e.message); bindRetry(root, load); });
    }
    Fav.sync().then(load);
  }

  /* ================= MAQOLALAR ================= */
  function artCard(a) {
    return '<a class="card-link" href="' + esc(a.url) + '"><div class="sp-media">' + img(a.image_url, a.title, "(max-width:600px) 100vw, 330px") + '</div><div class="sp-body"><span class="chip">' + esc((a.category && a.category.name) || "") + (a.publication_date ? " · " + esc(a.publication_date) : "") + "</span><h3>" + esc(a.title) + "</h3>" + (a.excerpt ? '<p class="sp-desc">' + esc(a.excerpt) + "</p>" : "") + "</div></a>";
  }
  function initArticles() {
    var grid = $("#artGrid"), pg = $("#artPager"), cats = $("#artCats"), up = urlParams(), st = { category: up.get("category") || "", tag: up.get("tag") || "", page: 1 };
    function load() {
      grid.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
      api("/api/articles?" + qs({ category: st.category, tag: st.tag, page: st.page, limit: 9 })).then(function (d) {
        cats.innerHTML = '<button type="button" data-c="" class="' + (!st.category ? "active" : "") + '">' + esc(t("allCats")) + "</button>" + d.categories.map(function (c) { return '<button type="button" data-c="' + esc(c.slug) + '" class="' + (st.category === c.slug ? "active" : "") + '">' + esc(c.name) + "</button>"; }).join("");
        $$("button", cats).forEach(function (b) { b.addEventListener("click", function () { st.category = b.dataset.c; st.page = 1; load(); }); });
        if (!d.results.length) { grid.innerHTML = stateHTML("empty"); pg.innerHTML = ""; return; }
        grid.innerHTML = d.results.map(artCard).join(""); pager(pg, d.meta, function (p) { st.page = p; load(); });
      }).catch(function (e) { grid.innerHTML = stateHTML("error", e.message); bindRetry(grid, load); });
    }
    load();
  }
  function initArticle() {
    var root = $("#articleRoot"), key = document.body.dataset.slug;
    function load() {
      root.innerHTML = stateHTML("loading");
      api("/api/articles/" + encodeURIComponent(key)).then(function (a) {
        document.title = a.title + " — Kamyob Tabiat";
        root.innerHTML = '<nav class="crumbs"><span><a href="/home.html">Kamyob Tabiat</a></span><span><a href="/articles">' + esc(t("art")) + "</a></span><span>" + esc(a.title) + '</span></nav><div class="article-body"><span class="chip">' + esc((a.category && a.category.name) || "") + "</span><h1 style='font-size:clamp(30px,4.4vw,52px);margin:8px 0 12px'>" + esc(a.title) + "</h1><div class='sp-loc'>" + esc([a.author && t("by") + ": " + a.author, a.publication_date].filter(Boolean).join(" · ")) + "</div>" +
          (a.image_url ? '<div class="article-cover-wrap">' + img(a.image_url, a.title, "(max-width:820px) 100vw, 760px", true).replace("<img ", '<img class="article-cover" ') + "</div>" : "") +
          a.content.split(/\n{2,}/).map(function (p) { return "<p>" + esc(p) + "</p>"; }).join("") +
          (a.tags.length ? '<div class="tags" style="margin-top:20px">' + a.tags.map(function (x) { return '<a href="/articles?tag=' + encodeURIComponent(x) + '">#' + esc(x) + "</a>"; }).join("") + "</div>" : "") +
          (a.source ? '<section class="sec" style="margin-top:30px"><h2>' + esc(t("sources")) + "</h2><p>" + esc(a.source.title) + (a.source.url ? ' — <a href="' + esc(a.source.url) + '" target="_blank" rel="noopener noreferrer">' + esc(a.source.url) + "</a>" : "") + "</p></section>" : "") + "</div>";
      }).catch(function (e) { root.innerHTML = stateHTML("error", e.message); bindRetry(root, load); });
    }
    load();
  }

  /* ================= STATISTIKA ================= */
  function bars(items, colorFn, nameFn) {
    var max = Math.max.apply(null, items.map(function (i) { return i.count; }).concat([1]));
    return items.map(function (i) { return '<div class="bar-row"><span>' + esc(nameFn ? nameFn(i) : i.name) + '</span><div class="track" role="img" aria-label="' + esc(i.name + ": " + i.count) + '"><div class="fill" style="width:' + (i.count / max * 100) + "%;--c:" + esc(colorFn(i)) + '"></div></div><b>' + i.count + "</b></div>"; }).join("");
  }
  function donut(items, colorFn) {
    var total = items.reduce(function (n, i) { return n + i.count; }, 0), a = 0, R = 60, C = 2 * Math.PI * R;
    var segs = total ? items.filter(function (i) { return i.count; }).map(function (i) { var len = i.count / total * C, s = '<circle r="' + R + '" cx="80" cy="80" fill="none" stroke="' + esc(colorFn(i)) + '" stroke-width="26" stroke-dasharray="' + len + " " + (C - len) + '" stroke-dashoffset="' + (-a) + '" transform="rotate(-90 80 80)"/>'; a += len; return s; }).join("") : "";
    return '<div class="donut"><svg viewBox="0 0 160 160" role="img" aria-label="' + esc(items.map(function (i) { return i.name + " " + i.count; }).join(", ")) + '"><circle r="' + R + '" cx="80" cy="80" fill="none" stroke="var(--line)" stroke-width="26"/>' + segs + '<text x="80" y="86" text-anchor="middle" fill="currentColor" font-size="26" font-family="serif">' + total + '</text></svg><div class="legend">' + items.map(function (i) { return '<span><i class="dot" style="background:' + esc(colorFn(i)) + '"></i>' + esc(i.name) + " — " + i.count + "</span>"; }).join("") + "</div></div>";
  }
  function initStatistics() {
    var root = $("#statsRoot");
    $$(".seg [data-mode]").forEach(function (b) { b.classList.toggle("active", b.dataset.mode === mode()); b.addEventListener("click", function () { localStorage.setItem("kt_region", b.dataset.mode); $$(".seg [data-mode]").forEach(function (x) { x.classList.toggle("active", x === b); }); load(); }); });
    function load() {
      root.innerHTML = stateHTML("loading");
      api("/api/statistics?mode=" + mode()).then(function (s) {
        var T = s.totals, cards = [["totalSp", T.species], ["uzSp", T.uzbekistan_species], ["animals", T.animals], ["birds", T.birds], ["plants", T.plants], ["fish", T.fish], ["underwater", T.underwater], ["pa", T.protected_areas], ["rbSp", T.red_book_species]];
        var regs = s.regions.filter(function (r) { return r.count > 0 || r.areas > 0; });
        root.innerHTML = '<div class="stat-cards">' + cards.map(function (c) { return '<div class="stat-card"><b>' + c[1] + "</b><span>" + esc(t(c[0])) + "</span></div>"; }).join("") + '</div><p class="note-box">' + esc(t("liveNote")) + '</p><div class="charts">' +
          '<section class="chart"><h2>' + esc(t("catDist")) + "</h2>" + donut(s.categories.filter(function (c) { return c.count; }), function (c) { return CAT_COLOR[c.slug] || "#cea052"; }) + "</section>" +
          '<section class="chart"><h2>' + esc(t("rbDist")) + "</h2>" + bars(s.red_book, function (r) { return r.color; }) + '<p class="note">' + esc(t("unassigned")) + ": " + s.red_book_unassigned + "</p></section>" +
          '<section class="chart"><h2>' + esc(t("iucnDist")) + "</h2>" + bars(s.iucn.filter(function (r) { return r.count; }), function (r) { return r.color; }, function (r) { return r.code + " · " + r.name; }) + '<p class="note">' + esc(t("unassigned")) + ": " + s.iucn_unassigned + "</p></section>" +
          '<section class="chart"><h2>' + esc(t("regDist")) + "</h2>" + (regs.length ? bars(regs, function () { return "#cea052"; }) : '<p class="empty-note">' + esc(t("noData")) + "</p>") + '<p class="note">' + esc(t("regNote")) + (s.regions_unassigned ? " (" + s.regions_unassigned + " — " + esc(t("none")) + ")" : "") + "</p></section>" +
          '<section class="chart"><h2>' + esc(t("spCount")) + "</h2>" + bars(s.categories, function (c) { return CAT_COLOR[c.slug] || "#cea052"; }) + "</section>" +
          '<section class="chart"><h2>' + esc(t("paDist")) + "</h2>" + bars(s.protected_area_types, function (x) { return AREA_COLOR[x.type]; }, function (x) { return t(x.type); }).replace(/aria-label="[^"]*"/g, "") + "</section></div>";
      }).catch(function (e) { root.innerHTML = stateHTML("error", e.message); bindRetry(root, load); });
    }
    load();
  }

  /* ================= TA'LIM ================= */
  function initEducation() {
    var root = $("#eduRoot"), tabs = $$("[data-tab]"), panes = { quiz: $("#paneQuiz"), facts: $("#paneFacts"), art: $("#paneArt") };
    tabs.forEach(function (b) { b.addEventListener("click", function () { tabs.forEach(function (x) { x.classList.toggle("active", x === b); x.setAttribute("aria-selected", x === b); }); Object.keys(panes).forEach(function (k) { panes[k].hidden = k !== b.dataset.tab; }); if (b.dataset.tab === "facts" && !panes.facts.dataset.done) loadFacts(); if (b.dataset.tab === "art" && !panes.art.dataset.done) loadArt(); }); });
    var quiz = null;
    function startQuiz() {
      panes.quiz.innerHTML = stateHTML("loading");
      api("/api/education/quiz?n=8").then(function (d) {
        if (d.results.length < 3) { panes.quiz.innerHTML = stateHTML("empty", t("quizNone")); return; }
        quiz = { q: d.results, i: 0, score: 0, log: [] }; showQ();
      }).catch(function (e) { panes.quiz.innerHTML = stateHTML("error", e.message); bindRetry(panes.quiz, startQuiz); });
    }
    function showQ() {
      var q = quiz.q[quiz.i];
      panes.quiz.innerHTML = '<div class="quiz-card"><div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="' + quiz.q.length + '" aria-valuenow="' + quiz.i + '"><i style="width:' + (quiz.i / quiz.q.length * 100) + '%"></i></div><p class="sp-loc" style="margin-top:12px">' + esc(t("question")) + " " + (quiz.i + 1) + " / " + quiz.q.length + '</p><h2 class="quiz-q">' + esc(q.question) + '</h2><div class="opts" role="group">' + q.options.map(function (o, i) { return '<button type="button" class="opt" data-i="' + i + '">' + esc(o) + "</button>"; }).join("") + '</div><div id="qExp" aria-live="polite"></div></div>';
      $$(".opt", panes.quiz).forEach(function (b) {
        b.addEventListener("click", function () {
          var pick = Number(b.dataset.i), ok = pick === q.answer; if (ok) quiz.score++;
          quiz.log.push({ q: q, pick: pick, ok: ok });
          $$(".opt", panes.quiz).forEach(function (x, i) { x.disabled = true; if (i === q.answer) x.classList.add("ok"); else if (i === pick) x.classList.add("bad"); });
          $("#qExp").innerHTML = '<div class="explain"><strong>' + esc(t("explain")) + ":</strong> " + esc(q.explanation) + ' <a href="' + esc(q.url) + '">' + esc(t("viewProfile")) + '</a></div><p style="margin-top:14px"><button type="button" class="btn-gold" id="qNext">' + esc(quiz.i + 1 < quiz.q.length ? t("nextQ") : t("finish")) + "</button></p>";
          $("#qNext").focus(); $("#qNext").addEventListener("click", function () { quiz.i++; quiz.i < quiz.q.length ? showQ() : showResult(); });
        });
      });
    }
    function showResult() {
      panes.quiz.innerHTML = '<div class="quiz-card"><p class="chip">' + esc(t("score")) + '</p><div class="score-big">' + quiz.score + " / " + quiz.q.length + "</div><p>" + esc(t("correct")) + ": " + quiz.score + "</p><h3 style='margin:22px 0 10px'>" + esc(t("review")) + "</h3>" +
        quiz.log.map(function (l) { return '<div class="explain" style="border-color:' + (l.ok ? "#5cae6a" : "#d06050") + '">' + (l.ok ? "✓ " : "✗ ") + "<strong>" + esc(l.q.question) + "</strong><br>" + esc(l.q.options[l.q.answer]) + " — " + esc(l.q.explanation) + "</div>"; }).join("") + '<p style="margin-top:18px"><button type="button" class="btn-gold" id="qAgain">' + esc(t("again")) + "</button></p></div>";
      $("#qAgain").addEventListener("click", startQuiz);
    }
    function loadFacts() {
      panes.facts.innerHTML = stateHTML("loading");
      api("/api/education/facts").then(function (d) {
        panes.facts.dataset.done = "1"; var T = d.stats;
        panes.facts.innerHTML = '<div class="stat-cards">' + [["totalSp", T.species], ["uzSp", T.uzbekistan_species], ["pa", T.protected_areas], ["rbSp", T.red_book_species]].map(function (c) { return '<div class="stat-card"><b>' + c[1] + "</b><span>" + esc(t(c[0])) + "</span></div>"; }).join("") + "</div>" +
          (d.facts.length ? '<div class="art-grid">' + d.facts.map(function (f) { return '<a class="card-link" href="' + esc(f.url) + '"><div class="sp-media">' + img(f.image_url, f.title) + '</div><div class="sp-body"><h3>' + esc(f.title) + '</h3><p class="sp-desc">' + esc(f.text) + "</p></div></a>"; }).join("") + "</div>" : stateHTML("empty"));
      }).catch(function (e) { panes.facts.innerHTML = stateHTML("error", e.message); bindRetry(panes.facts, loadFacts); });
    }
    function loadArt() {
      panes.art.innerHTML = stateHTML("loading");
      api("/api/articles?limit=9").then(function (d) { panes.art.dataset.done = "1"; panes.art.innerHTML = d.results.length ? '<div class="art-grid">' + d.results.map(artCard).join("") + "</div>" : stateHTML("empty"); })
        .catch(function (e) { panes.art.innerHTML = stateHTML("error", e.message); bindRetry(panes.art, loadArt); });
    }
    startQuiz();
  }

  /* ================= SEVIMLILAR ================= */
  function initFavorites() {
    var grid = $("#favGrid");
    function load() {
      grid.innerHTML = stateHTML("loading");
      Fav.sync().then(function () {
        var ids = Fav.ids(); if (!ids.length) { grid.innerHTML = stateHTML("empty", t("favEmpty")); return; }
        return api("/api/species?" + qs({ ids: ids.join(","), limit: 100, page: 1 })).then(function (d) { grid.innerHTML = d.results.length ? d.results.map(card).join("") : stateHTML("empty", t("favEmpty")); bindCards(grid); });
      }).catch(function (e) { grid.innerHTML = stateHTML("error", e.message); bindRetry(grid, load); });
    }
    document.addEventListener("kt:fav", function (e) { if (!e.detail.on) { var b = $('[data-fav="' + e.detail.id + '"]'); if (b) { var a = b.closest("article"); if (a) a.remove(); } if (!$("#favGrid article")) grid.innerHTML = stateHTML("empty", t("favEmpty")); } });
    load();
  }

  /* ================= TAQQOSLASH ================= */
  function initCompare() {
    var box = $("#cmpBox"), up = urlParams(), ids = (up.get("ids") ? up.get("ids").split(",") : cmpList().map(function (x) { return x.id; })).filter(Boolean).slice(0, 4);
    var picker = $("#cmpPicker"), list = $("#cmpSug");
    function setIds(n) { ids = n.slice(0, 4); localStorage.setItem("kt_compare", JSON.stringify(ids.map(function (i) { return { id: String(i), name: String(i) }; }))); replaceUrl({ ids: ids.join(",") }); load(); }
    picker.addEventListener("input", debounce(function () {
      var q = picker.value.trim(); if (q.length < 2) { list.classList.remove("open"); return; }
      api("/api/search/suggest?q=" + encodeURIComponent(q)).then(function (d) {
        var sp = d.results.filter(function (r) { return r.type === "species"; }); list.innerHTML = sp.map(function (r) { return '<li><a href="#" data-u="' + esc(r.url.split("/").pop()) + '">' + esc(r.label) + "<small>" + esc(r.sub) + "</small></a></li>"; }).join(""); list.classList.toggle("open", !!sp.length);
        $$("a", list).forEach(function (a) { a.addEventListener("click", function (e) { e.preventDefault(); api("/api/species/" + a.dataset.u).then(function (s) { if (ids.length >= 4) { alert(t("cmpMax")); return; } if (ids.indexOf(String(s.id)) < 0) setIds(ids.concat(String(s.id))); picker.value = ""; list.classList.remove("open"); }); }); });
      }).catch(function () {});
    }, 250));
    function load() {
      if (ids.length < 2) { box.innerHTML = stateHTML("empty", t("cmpMin")); return; }
      box.innerHTML = stateHTML("loading");
      api("/api/compare?ids=" + ids.join(",")).then(function (d) {
        var S = d.results, cell = function (v) { return v ? esc(v) : '<span class="empty-note">—</span>'; };
        var rows = [[t("scientific"), function (s) { return s.scientific_name; }], [t("category"), function (s) { return s.category_name; }], [t("rb"), function (s) { return s.red_book ? s.red_book.name : t("none"); }], [t("iucnL"), function (s) { return s.iucn ? s.iucn.code + " — " + s.iucn.name : t("none"); }],
          [t("population"), function (s) { return s.population; }], [t("trend"), function (s) { return s.population_trend ? t(s.population_trend) : ""; }], [t("habitat"), function (s) { return s.habitat; }], [t("size"), function (s) { return s.size; }], [t("weight"), function (s) { return s.weight; }], [t("threats"), function (s) { return s.threats; }],
          [t("distribution"), function (s) { return s.distribution || [s.region && s.region.name, s.province, s.country].filter(Boolean).join(", "); }], [t("conservation"), function (s) { return s.conservation; }], [t("sources"), function (s) { return s.sources.map(function (x) { return x.title; }).join("; "); }]];
        box.innerHTML = '<div class="table-wrap"><table class="cmp"><caption class="visually-hidden">' + esc(t("compare")) + '</caption><thead><tr><th scope="col"></th>' + S.map(function (s) { return '<th scope="col">' + img(s.image_url, s.name, "180px") + '<br><a href="' + esc(s.url) + '">' + esc(s.name) + '</a><br><button type="button" class="btn-ghost" data-rm="' + s.id + '" style="padding:4px 12px;font-size:12px;margin-top:6px">' + esc(t("remove")) + "</button></th>"; }).join("") + "</tr></thead><tbody>" +
          rows.map(function (r) { return '<tr><th scope="row">' + esc(r[0]) + "</th>" + S.map(function (s) { return "<td>" + cell(r[1](s)) + "</td>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>";
        $$("[data-rm]", box).forEach(function (b) { b.addEventListener("click", function () { setIds(ids.filter(function (i) { return String(i) !== b.dataset.rm; })); }); });
      }).catch(function (e) { box.innerHTML = stateHTML("error", e.message); bindRetry(box, load); });
    }
    load();
  }

  /* ================= UNIVERSAL QIDIRUV (overlay + /search) ================= */
  function resultsHTML(d) {
    var out = "";
    if (d.species.length) out += '<div class="sr-group">' + esc(t("sp")) + " (" + d.species.length + ")</div>" + d.species.map(function (s) { return '<a class="search-card" href="' + esc(s.url) + '"><div>' + (s.image_url ? img(s.image_url, s.name, "105px") : "") + '</div><div><span class="latin">' + esc(s.scientific_name || s.category_name) + "</span><h3>" + esc(s.name) + '</h3><div class="sp-badges">' + rbBadge(s.red_book) + iucnBadge(s.iucn) + "</div><p>" + esc(s.description) + "</p></div></a>"; }).join("");
    if (d.areas.length) out += '<div class="sr-group">' + esc(t("ar")) + " (" + d.areas.length + ")</div>" + d.areas.map(function (a) { return '<a class="search-card" href="' + esc(a.url) + '"><div>' + (a.image_url ? img(a.image_url, a.name, "105px") : "") + '</div><div><span class="latin">' + esc(t(a.type)) + "</span><h3>" + esc(a.name) + "</h3><p>" + esc(a.description) + "</p></div></a>"; }).join("");
    if (d.articles.length) out += '<div class="sr-group">' + esc(t("art")) + " (" + d.articles.length + ")</div>" + d.articles.map(function (a) { return '<a class="search-card" href="' + esc(a.url) + '"><div>' + (a.image_url ? img(a.image_url, a.title, "105px") : "") + '</div><div><span class="latin">' + esc((a.category && a.category.name) || "") + "</span><h3>" + esc(a.title) + "</h3><p>" + esc(a.excerpt) + "</p></div></a>"; }).join("");
    return out;
  }
  function aiBox(container, q) {
    container.innerHTML = '<div class="ai-box"><span class="ai-badge">AI</span> ' + esc(t("aiThink")) + "</div>";
    return fetch("/api/ai/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q: q, lang: lang(), mode: mode() }) }).then(function (r) { return r.json(); }).then(function (d) {
      if (d.error) throw new Error(d.error);
      container.innerHTML = '<div class="ai-box"><span class="ai-badge">AI</span> ' + esc(d.answer) + (d.references && d.references.length ? '<span class="refs">' + esc(t("aiRefs")) + ": " + d.references.map(function (r) { return '<a href="' + esc(r.url) + '">' + esc(r.title) + "</a>"; }).join(", ") + "</span>" : "") +
        '<span class="refs">' + esc(t("sources")) + ": " + (d.sources && d.sources.length ? d.sources.map(function (s) { return s.url ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + esc(s.title) + "</a>" : esc(s.title); }).join(", ") : esc(d.sources_note || t("aiNoSrc"))) + "</span></div>";
    }).catch(function (e) { container.innerHTML = '<div class="ai-box">' + esc(e.message || t("err")) + "</div>"; });
  }
  function installSearch() {
    window.runFinalSearch = function () {
      var input = $("#siteSearchInput"), results = $("#searchResults"), meta = $("#searchMeta"); if (!input || !results) return;
      var q = input.value.trim(); if (!q) { results.innerHTML = ""; return; }
      var sg = $("#sgList"); if (sg) sg.classList.remove("open");
      results.innerHTML = stateHTML("loading");
      api("/api/search/all?" + qs({ q: q, mode: "global", limit: 12 })).then(function (d) {
        if (meta) meta.textContent = d.total + " " + t("found");
        if (!d.total) { results.innerHTML = '<div id="aiSlot" style="grid-column:1/-1"></div>'; aiBox($("#aiSlot"), q); return; }
        results.innerHTML = '<div id="aiSlot" style="grid-column:1/-1"><button type="button" class="btn-ghost" id="aiBtn">✦ ' + esc(t("aiAsk")) + "</button></div>" + resultsHTML(d);
        $("#aiBtn").addEventListener("click", function () { aiBox($("#aiSlot"), q); });
      }).catch(function (e) { results.innerHTML = stateHTML("error", e.message); bindRetry(results, window.runFinalSearch); });
    };
    document.addEventListener("DOMContentLoaded", function () {
      var input = $("#siteSearchInput"); if (!input) return;
      if (!$("#sgList")) { input.closest("form, .search-form, div").insertAdjacentHTML("afterend", '<ul class="sg-list" id="sgList" role="listbox" aria-label="' + esc(t("suggest")) + '"></ul>'); }
      input.setAttribute("autocomplete", "off"); input.setAttribute("aria-label", t("search"));
      var list = $("#sgList");
      input.addEventListener("input", debounce(function () {
        var q = input.value.trim(); if (q.length < 2) { list.classList.remove("open"); return; }
        api("/api/search/suggest?q=" + encodeURIComponent(q)).then(function (d) {
          list.innerHTML = d.results.map(function (r) { return '<li role="option"><a href="' + esc(r.url) + '"><span>' + esc(r.label) + (r.sub ? " <small>" + esc(r.sub) + "</small>" : "") + '</span><span class="sg-type">' + esc(t(r.type === "species" ? "sp" : r.type === "area" ? "ar" : "art")) + "</span></a></li>"; }).join(""); list.classList.toggle("open", d.results.length > 0);
        }).catch(function () {});
      }, 200));
      input.addEventListener("keydown", function (e) { if (e.key === "ArrowDown") { var a = $("a", list); if (a) { e.preventDefault(); a.focus(); } } });
      list.addEventListener("keydown", function (e) { var a = document.activeElement; if (e.key === "ArrowDown" && a.closest("li").nextElementSibling) { e.preventDefault(); $("a", a.closest("li").nextElementSibling).focus(); } if (e.key === "ArrowUp") { e.preventDefault(); var p = a.closest("li").previousElementSibling; p ? $("a", p).focus() : input.focus(); } });
    });
  }
  function initSearchPage() {
    var form = $("#sForm"), input = $("#sInput"), out = $("#sOut");
    input.value = urlParams().get("q") || "";
    function run() {
      var q = input.value.trim(); if (!q) { out.innerHTML = ""; return; }
      replaceUrl({ q: q }); out.innerHTML = stateHTML("loading");
      api("/api/search/all?" + qs({ q: q, mode: mode(), limit: 24 })).then(function (d) {
        out.innerHTML = d.total ? '<div class="search-results" style="max-height:none;grid-template-columns:repeat(auto-fill,minmax(320px,1fr))">' + resultsHTML(d) + "</div>" : '<div id="aiSlot"></div>'; if (!d.total) aiBox($("#aiSlot"), q);
      }).catch(function (e) { out.innerHTML = stateHTML("error", e.message); bindRetry(out, run); });
    }
    form.addEventListener("submit", function (e) { e.preventDefault(); run(); }); run();
  }

  /* ================= BOSH SAHIFA: jonli bloklar ================= */
  function initHome() {
    var fillStats = function (s) { $$("[data-stat]").forEach(function (el) { var k = el.dataset.stat, v = k === "rb" ? s.totals.red_book_species : k === "pa" ? s.totals.protected_areas : s.totals[k]; if (v != null) el.textContent = v; }); };
    api("/api/statistics?mode=" + mode()).then(fillStats).catch(function () { $$("[data-stat]").forEach(function (el) { el.textContent = "—"; }); });
    // O'zbekiston rejimida viloyatlar bloki (har bir viloyat — katalogga filtr bilan havola)
    var rs = $("#regions-sec");
    if (rs) {
      var fillRegions = function () {
        rs.hidden = mode() !== "uzbekistan";
        if (rs.hidden || $("#homeRegions").children.length) return;
        api("/api/statistics?mode=uzbekistan").then(function (d) { $("#homeRegions").innerHTML = d.regions.map(function (r) { return '<a class="btn-ghost" href="/species?region=' + encodeURIComponent(r.slug) + '">' + esc(r.name) + " · " + r.count + "</a>"; }).join(""); }).catch(function () {});
      };
      fillRegions();
      $$(".region-btn").forEach(function (b) { b.addEventListener("click", function () { setTimeout(fillRegions, 30); }); });
    }
    function block(id, fn) { var el = $(id); if (!el) return; var run = function () { el.innerHTML = stateHTML("loading"); fn(el).catch(function (e) { el.innerHTML = stateHTML("error", e.message); bindRetry(el, run); }); }; run(); }
    Fav.sync().then(function () {
      block("#homeFeatured", function (el) {
        return api("/api/species?" + qs({ featured: 1, limit: 6, mode: mode() })).then(function (d) { return d.results.length ? d : api("/api/species?" + qs({ sort: "status", limit: 6, mode: mode() })); }).then(function (d) { el.innerHTML = d.results.length ? d.results.map(card).join("") : stateHTML("empty"); bindCards(el); });
      });
      block("#homeAreas", function (el) { return api("/api/protected-areas?limit=6").then(function (d) { el.innerHTML = d.results.length ? d.results.map(areaCard).join("") : stateHTML("empty"); }); });
    });
    block("#homeRb", function (el) { return api("/api/red-book").then(function (d) { el.innerHTML = d.statuses.map(function (s) { return '<a class="rb-card" style="--c:' + esc(s.color) + '" href="/species?status=' + s.code + '"><div class="n">' + s.count + "</div><h3>" + esc(s.icon + " " + s.name) + "</h3><p>" + esc(s.desc) + "</p></a>"; }).join(""); }); });
    block("#homeArticles", function (el) { return api("/api/articles?limit=3").then(function (d) { el.innerHTML = d.results.length ? d.results.map(artCard).join("") : stateHTML("empty"); }); });
    block("#homeProjects", function (el) { return api("/api/articles?category=conservation&limit=3").then(function (d) { el.innerHTML = d.results.length ? d.results.map(artCard).join("") : stateHTML("empty"); }); });
  }

  /* ---------- eski kategoriya sahifalari: bazadagi barcha turlardan jonli ro'yxat (4 ta statik kartadan tashqari) ---------- */
  function initLegacyCategory() {
    var box = $("#liveCatGrid"); if (!box) return;
    function load() {
      box.innerHTML = '<div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div><div class="skeleton"></div>';
      Fav.sync().then(function () { return api("/api/species?" + qs({ category: box.dataset.category, limit: 8, sort: "name", mode: mode() })); }).then(function (d) {
        box.innerHTML = d.results.length ? d.results.map(card).join("") : stateHTML("empty"); bindCards(box);
      }).catch(function (e) { box.innerHTML = stateHTML("error", e.message); bindRetry(box, load); });
    }
    load();
  }

  /* ---------- nav: faol havola, sevimlilar soni ---------- */
  function markNav() {
    var path = location.pathname;
    $$(".main-nav a").forEach(function (a) { var h = a.getAttribute("href"); if (h && h.charAt(0) === "/" && h !== "/home.html" && (path === h || path.indexOf(h + "/") === 0)) a.classList.add("active"); });
    var nt = $(".nav-toggle"), nav = $(".main-nav"); if (nt && nav) { nt.addEventListener("click", function () { nt.setAttribute("aria-expanded", String(nav.classList.contains("open"))); }); }
  }

  /* ---------- sahifa yo'naltiruvchi ---------- */
  var pages = { catalog: initCatalog, species: initSpecies, map: initMapPage, "protected-areas": initAreas, "protected-area": initAreaDetail, articles: initArticles, article: initArticle, statistics: initStatistics, education: initEducation, favorites: initFavorites, compare: initCompare, search: initSearchPage };
  installSearch();
  document.addEventListener("DOMContentLoaded", function () {
    markNav(); Fav.updateBadge();
    var page = document.body.dataset.page, fn = pages[page];
    if (fn) { if (page === "species" || page === "favorites" || page === "protected-area") { fn(); } else fn(); }
    if ($("#homeFeatured") || $("[data-stat]")) initHome();
    initLegacyCategory();
    Fav.sync().then(Fav.updateBadge);
    // til almashganda sahifani qayta chizish (kontent API'dan tilga mos keladi)
    $$("#langSwitch [data-lang]").forEach(function (b) { b.addEventListener("click", function () { setTimeout(function () { if (fn) { var r = $("#speciesRoot,#areaRoot,#articleRoot"); if (page === "species" || page === "protected-area" || page === "article" || page === "statistics" || page === "map" || page === "education" || page === "catalog" || page === "protected-areas" || page === "articles" || page === "favorites" || page === "compare") location.reload(); } else if ($("#homeFeatured")) location.reload(); }, 60); }); });
  });
})();

// AI yordamchi tugmasi: barcha sahifalarda (assistant, kirish va admin sahifalaridan tashqari) pastki o'ng burchakda bitta tugma.
(function () {
  "use strict";
  var p = location.pathname;
  if (/^\/(assistant|index\.html|admin)/.test(p) || document.querySelector(".ai-fab")) return;
  var TXT = { uz: ["AI yordamchi", "AI yordamchi sahifasini ochish"], ru: ["AI-помощник", "Открыть страницу AI-помощника"], en: ["AI assistant", "Open the AI assistant page"] };
  function mount() {
    var l = "uz"; try { l = localStorage.getItem("kt_lang") || document.documentElement.lang || "uz"; } catch (e) {}
    var tx = TXT[l] || TXT.uz, a = document.createElement("a");
    a.className = "ai-fab"; a.href = "/assistant.html"; a.setAttribute("aria-label", tx[1]); a.title = tx[1];
    a.innerHTML = '<span class="ai-fab-ico" aria-hidden="true">✦</span><span class="ai-fab-txt"></span>';
    a.querySelector(".ai-fab-txt").textContent = tx[0];
    document.body.appendChild(a);
  }
  if (document.body) mount(); else document.addEventListener("DOMContentLoaded", mount);
})();
