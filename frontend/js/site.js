/* =========================================================
   KAMYOB TABIAT — shared site interactions
   ========================================================= */

/* ---------- mobile nav ---------- */
function initNav(){
  const toggle = document.querySelector(".nav-toggle");
  const nav = document.querySelector(".main-nav");
  if (!toggle || !nav) return;
  toggle.addEventListener("click", function(){
    nav.classList.toggle("open");
    toggle.setAttribute("aria-expanded", nav.classList.contains("open"));
  });
  nav.querySelectorAll("a").forEach(a => a.addEventListener("click", () => nav.classList.remove("open")));
}

function initLogout(){
  document.querySelectorAll("[data-logout]").forEach(button => {
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        const csrfResponse = await fetch("/api/csrf", { credentials: "same-origin" });
        if (!csrfResponse.ok) throw new Error(`Could not get CSRF token (${csrfResponse.status})`);
        const csrfData = await csrfResponse.json();
        if (typeof csrfData.token !== "string" || !csrfData.token) throw new Error("CSRF token is missing");
        const response = await fetch("/api/auth/logout", {
          method: "POST",
          credentials: "same-origin",
          headers: { "X-CSRF-Token": csrfData.token }
        });
        if (!response.ok) throw new Error(`Logout failed with status ${response.status}`);
        window.location.assign("/index.html?login=1");
      } catch (error) {
        console.error("Saytdan chiqishda xato:", error);
        const lang = ktLang();
        const message = {
          uz: "Saytdan chiqib bo'lmadi. Iltimos, qayta urinib ko'ring.",
          ru: "Не удалось выйти из сайта. Попробуйте ещё раз.",
          en: "Could not log out. Please try again."
        }[lang] || "Saytdan chiqib bo'lmadi. Iltimos, qayta urinib ko'ring.";
        alert(message);
      } finally {
        button.disabled = false;
      }
    });
  });
}

/* ---------- hero parallax (single orchestrated 3D moment) ---------- */
function initHeroParallax(){
  const visual = document.querySelector(".hero-visual img");
  const hero = document.querySelector(".hero");
  if (!visual || !hero) return;

  hero.addEventListener("mousemove", (e) => {
    const rect = hero.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width - 0.5;
    const py = (e.clientY - rect.top) / rect.height - 0.5;
    visual.style.transform = `rotateX(${(-py * 10 + 4).toFixed(2)}deg) rotateY(${(px * 16 - 6).toFixed(2)}deg)`;
  });
  hero.addEventListener("mouseleave", () => {
    visual.style.transform = "rotateX(6deg) rotateY(-8deg)";
  });
}

/* ---------- 3D tilt on specimen / feature cards ---------- */
function initTiltCards(){
  const cards = document.querySelectorAll(".specimen-card");
  cards.forEach(card => {
    const wrap = card.closest(".tilt-wrap") || card;
    wrap.addEventListener("mousemove", (e) => {
      const rect = card.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      const rx = (0.5 - y) * 10;
      const ry = (x - 0.5) * 12;
      card.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-4px)`;
      card.style.setProperty("--gx", (x * 100).toFixed(1) + "%");
      card.style.setProperty("--gy", (y * 100).toFixed(1) + "%");
    });
    wrap.addEventListener("mouseleave", () => {
      card.style.transform = "rotateX(0) rotateY(0) translateY(0)";
    });
  });
}

/* ---------- scroll reveal: one orchestrated entrance for grids ---------- */
function initReveal(){
  const items = document.querySelectorAll(".reveal");
  if (!items.length) return;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry, i) => {
      if (entry.isIntersecting){
        setTimeout(() => entry.target.classList.add("in"), i * 60);
        io.unobserve(entry.target);
      }
    });
  }, { threshold: 0.15 });
  items.forEach(el => io.observe(el));
}

/* ---------- field notes side panel, populated from SPECIMENS data ---------- */
function initFieldNotes(){
  const overlay = document.getElementById("fnOverlay");
  if (!overlay) return;

  const panelMedia = overlay.querySelector(".fn-media img");
  const latin = overlay.querySelector(".fn-latin");
  const title = overlay.querySelector(".fn-title");
  const pill = overlay.querySelector(".fn-pill");
  const body = overlay.querySelector(".fn-text");
  const video = overlay.querySelector(".fn-video");
  const pdfLink = overlay.querySelector(".fn-pdf");
  const closeBtn = overlay.querySelector(".fn-close");

  // "Batafsil" endi /api/species orqali serverdan (UZ/RU/EN uchdaladan)
  // ma'lumot oladi — shu tufayli til almashtirilganda va admin panelda
  // tur tahrirlanganda bu panel ham to'g'ri, yangilangan matnni ko'rsatadi.
  document.querySelectorAll("[data-specimen]").forEach(btn => {
    btn.addEventListener("click", async () => {
      const id = btn.getAttribute("data-specimen");
      const card = btn.closest(".specimen-card") || btn.closest("article");
      const pillEl = card ? card.querySelector(".status-pill") : null;
      const statusClass = pillEl
        ? [...pillEl.classList].find(c => c.startsWith("status-") && c !== "status-pill")
        : "status-endangered";
      const cardImg = card ? card.querySelector("img") : null;

      body.textContent = ktText('loading');
      overlay.classList.add("open");
      document.body.style.overflow = "hidden";

      try {
        const r = await fetch(`/api/species/${encodeURIComponent(id)}?lang=${ktLang()}`);
        if (!r.ok) throw new Error("not found");
        const s = await r.json();
        panelMedia.src = cardImg ? cardImg.src : (s.image ? `./img/${encodeURIComponent(s.image)}` : "");
        panelMedia.alt = s.name;
        latin.textContent = s.name_en || s.name;
        title.textContent = s.name;
        pill.textContent = s.status;
        pill.className = "status-pill fn-pill " + (statusClass || "status-endangered");
        body.textContent = s.description;
        if (s.video) { video.href = s.video; video.style.display = ""; } else { video.style.display = "none"; }
        if (pdfLink) pdfLink.href = `/api/species/${encodeURIComponent(id)}/pdf?lang=${ktLang()}`;
      } catch (err) {
        body.textContent = ktText('connectionError');
      }
    });
  });

  function closePanel(){
    overlay.classList.remove("open");
    document.body.style.overflow = "";
  }
  closeBtn.addEventListener("click", closePanel);
  overlay.addEventListener("click", (e) => { if (e.target === overlay) closePanel(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") closePanel(); });
}

/* ---------- Turlarni solishtirish (compare) ---------- */
function ktCompareList(){
  try { return JSON.parse(localStorage.getItem("kt_compare") || "[]"); } catch { return []; }
}
function ktSaveCompareList(list){ localStorage.setItem("kt_compare", JSON.stringify(list)); }

function renderCompareBar(){
  let bar = document.getElementById("compareBar");
  const list = ktCompareList();
  if (!list.length){ if (bar) bar.remove(); return; }
  if (!bar){
    bar = document.createElement("div");
    bar.id = "compareBar";
    bar.className = "compare-bar";
    document.body.appendChild(bar);
  }
  bar.innerHTML = list.map(item => `
    <span class="compare-chip">${escapeHtml(item.name)} <button type="button" data-remove-compare="${item.id}" aria-label="${ktText('close')}">&times;</button></span>
  `).join("") + `<button type="button" id="compareGoBtn" class="btn-gold compare-go" ${list.length>=2?"":"disabled"}>${ktText('compareNow')} (${list.length}/4)</button>`;

  bar.querySelectorAll("[data-remove-compare]").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.getAttribute("data-remove-compare");
      ktSaveCompareList(ktCompareList().filter(x => String(x.id) !== id));
      syncCompareCheckboxes();
      renderCompareBar();
    });
  });
  const goBtn = document.getElementById("compareGoBtn");
  if (goBtn) goBtn.addEventListener("click", () => { const l = ktCompareList(); if (l.length >= 2) location.href = "/compare?ids=" + l.map(x => encodeURIComponent(x.id)).join(","); });
}

function syncCompareCheckboxes(){
  const ids = ktCompareList().map(x => String(x.id));
  document.querySelectorAll("[data-compare]").forEach(cb => {
    cb.checked = ids.includes(cb.getAttribute("data-compare"));
  });
}

function initCompare(){
  if (!document.querySelector("[data-compare]")) return;
  syncCompareCheckboxes();
  renderCompareBar();

  document.querySelectorAll("[data-compare]").forEach(cb => {
    cb.addEventListener("change", () => {
      const id = cb.getAttribute("data-compare");
      let list = ktCompareList();
      if (cb.checked){
        if (list.length >= 4){
          cb.checked = false;
          alert(ktText('compareMax'));
          return;
        }
        const card = cb.closest(".specimen-card");
        const name = card ? (card.querySelector("h3") || {}).textContent : id;
        list.push({ id, name: name || id });
      } else {
        list = list.filter(x => String(x.id) !== id);
      }
      ktSaveCompareList(list);
      renderCompareBar();
    });
  });
}

async function openCompareOverlay(){
  const list = ktCompareList();
  if (list.length !== 2) return;
  let overlay = document.getElementById("compareOverlay");
  if (!overlay){
    overlay = document.createElement("div");
    overlay.id = "compareOverlay";
    overlay.className = "fn-overlay";
    overlay.innerHTML = `
      <div class="compare-panel">
        <button class="fn-close" aria-label="${ktText('close')}">&times;</button>
        <div class="compare-grid" id="compareGrid"><div class="search-empty">${ktText('loading')}</div></div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector(".fn-close").addEventListener("click", () => {
      overlay.classList.remove("open");
      document.body.style.overflow = "";
    });
    overlay.addEventListener("click", (e) => { if (e.target === overlay){ overlay.classList.remove("open"); document.body.style.overflow = ""; } });
  }
  overlay.classList.add("open");
  document.body.style.overflow = "hidden";
  const grid = document.getElementById("compareGrid");
  grid.innerHTML = `<div class="search-empty">${ktText('loading')}</div>`;

  try {
    const lang = ktLang();
    const [a, b] = await Promise.all(list.map(item =>
      fetch(`/api/species/${encodeURIComponent(item.id)}?lang=${lang}`).then(r => r.json())
    ));
    grid.innerHTML = [a, b].map(s => `
      <div class="compare-col">
        ${s.image ? `<img src="./img/${encodeURIComponent(s.image)}" alt="${escapeHtml(s.name)}">` : `<div class="region-placeholder">KAMYOB TABIAT</div>`}
        <span class="latin">${escapeHtml(s.name_en || s.name)}</span>
        <h3>${escapeHtml(s.name)}</h3>
        <span class="status-pill">${escapeHtml(s.status)}</span>
        <p>${escapeHtml(s.description)}</p>
      </div>
    `).join("");
  } catch (err) {
    grid.innerHTML = `<div class="search-empty">${ktText('connectionError')}</div>`;
  }
}

/* ---------- active nav link ---------- */
function markActiveNav(){
  const path = window.location.pathname.split("/").pop() || "home.html";
  document.querySelectorAll(".main-nav a").forEach(a => {
    const href = a.getAttribute("href");
    if (href === path) a.classList.add("active");
  });
}

document.addEventListener("DOMContentLoaded", function(){
  initNav();
  initLogout();
  initHeroParallax();
  initTiltCards();
  initReveal();
  initFieldNotes();
  initCompare();
  initTimeCapsule();
  initEcosystemSimulator();
  markActiveNav();
});


/* ---------- Home: O'zbekiston / Global hayvonlar ---------- */
function initRegionExplorer(){
  const root = document.querySelector(".region-explorer");
  if (!root) return;

  const buttons = root.querySelectorAll("[data-region]");
  const title = root.querySelector(".region-title");
  const subtitle = root.querySelector(".region-subtitle");
  const grid = root.querySelector(".region-grid");
  const count = root.querySelector(".region-count");

  const copy = {
    uz: {
      uzbekistan: { title: "O'zbekiston", subtitle: "O'zbekistonda uchraydigan yoki mintaqada muhofazaga muhtoj hayvonlar, qushlar, baliqlar va o'simliklar." },
      global: { title: "Global", subtitle: "Butun dunyodagi yo'qolib borayotgan hayvonlar, qushlar, baliqlar va o'simliklar." }
    },
    ru: {
      uzbekistan: { title: "Узбекистан", subtitle: "Животные, птицы, рыбы и растения, встречающиеся в Узбекистане или нуждающиеся в охране в регионе." },
      global: { title: "Глобальный", subtitle: "Исчезающие животные, птицы, рыбы и растения со всего мира." }
    },
    en: {
      uzbekistan: { title: "Uzbekistan", subtitle: "Animals, birds, fish and plants found in Uzbekistan or in need of protection in the region." },
      global: { title: "Global", subtitle: "Endangered animals, birds, fish and plants from around the world." }
    }
  };

  let current = localStorage.getItem("kt_region") || "global";

  async function load(region){
    current = region;
    localStorage.setItem("kt_region", region);
    const lang = ktLang();
    buttons.forEach(btn => {
      btn.classList.toggle("active", btn.dataset.region === region);
      btn.setAttribute("aria-selected", btn.dataset.region === region ? "true" : "false");
    });
    const c = copy[lang] || copy.uz;
    title.textContent = c[region].title;
    subtitle.textContent = c[region].subtitle;
    grid.innerHTML = `<div class="region-loading">${ktText('loading')}</div>`;
    try {
      const response = await fetch(`/api/home/animals?region=${region}&lang=${lang}`);
      if (!response.ok) throw new Error("API error");
      const data = await response.json();
      count.textContent = `${data.count} ${ktText('speciesUnit')}`;
      grid.innerHTML = data.results.map((item, index) => `
        <article class="region-card reveal in">
          <div class="region-card-media">
            ${item.image ? `<img src="./img/${encodeURIComponent(item.image)}" alt="${escapeHtml(item.name)}">` : `<div class="region-placeholder">KAMYOB TABIAT</div>`}
            <span class="region-number">${String(index + 1).padStart(2, "0")}</span>
            <span class="region-status">${escapeHtml(item.status)}</span>
          </div>
          <div class="region-card-body">
            <span class="latin">${escapeHtml(item.name_en || item.category || "Rare species")}</span>
            <h3>${escapeHtml(item.name)}</h3>
            <p>${escapeHtml(item.description)}</p>
            <a class="btn-ghost region-video" href="/species/${item.id}">${ktText('viewProfile')}</a>
            ${item.video ? `<a class="btn-ghost region-video" href="${escapeHtml(item.video)}" target="_blank" rel="noopener">${ktText('videoLink')}</a>` : ""}
          </div>
        </article>
      `).join("");
    } catch (error) {
      grid.innerHTML = `<div class="region-loading">${ktText('connectionError')}</div>`;
      count.textContent = "";
    }
  }

  buttons.forEach(btn => btn.addEventListener("click", () => load(btn.dataset.region)));
  window.initRegionExplorerRefresh = () => load(current);
  load(current);
}

function escapeHtml(value){
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
  }[char]));
}

function initTimeCapsule(){
  const root = document.querySelector("[data-time-capsule]");
  if (!root) return;

  const scenarios = {
    today: {
      heading: {
        uz: "Populyatsiyaning tiklanish ssenariysi",
        ru: "Сценарий восстановления популяции",
        en: "Population recovery scenario"
      },
      text: {
        uz: "Tabiatni muhofaza qilish, yashash muhitlarini bog'lash va davlatlararo huquqiy himoya turlarning barqarorlashishi va tiklanishiga yordam beradi.",
        ru: "Охрана природы, связь мест обитания и международная правовая защита помогают стабилизировать и восстановить популяции.",
        en: "Conservation action, habitat connectivity, and cross-border legal protection help species stabilize and recover."
      },
      population: "78%",
      habitat: { uz: "Barqaror", ru: "Стабильная", en: "Stable" },
      threat: { uz: "O'rtacha", ru: "Умеренная", en: "Moderate" }
    },
    2030: {
      heading: {
        uz: "Muhofazaga o'tish",
        ru: "Переход к усиленной охране",
        en: "Protective transition"
      },
      text: {
        uz: "Yashash muhitlari yo'laklari saqlanib, mahalliy muhofaza kuchaysa, tur sekin, ammo sezilarli tiklana boshlashi mumkin.",
        ru: "Если экологические коридоры сохранятся, а местная охрана усилится, популяция сможет начать медленно, но заметно восстанавливаться.",
        en: "If habitat corridors remain intact and local stewardship strengthens, the species can begin a slower but measurable rebound."
      },
      population: "64%",
      habitat: { uz: "Tiklanmoqda", ru: "Восстанавливается", en: "Recovering" },
      threat: { uz: "Yuqori", ru: "Высокая", en: "High" }
    },
    2050: {
      heading: {
        uz: "Kamayish ssenariysi",
        ru: "Сценарий сокращения",
        en: "Decline scenario"
      },
      text: {
        uz: "Qonunlar ijrosi kuchaytirilmasa, ifloslanish kamaytirilmasa va ekotizim tiklanmasa, yashash muhitlari parchalanib, ko'payish muvaffaqiyati pasayadi.",
        ru: "Без усиления контроля, сокращения загрязнения и восстановления экосистем фрагментация местообитаний ускорится, а успешность размножения снизится.",
        en: "Without stronger enforcement, pollution control and ecosystem restoration, fragmentation accelerates and breeding success falls."
      },
      population: "42%",
      habitat: { uz: "Parchalangan", ru: "Фрагментированная", en: "Fragmented" },
      threat: { uz: "Juda yuqori", ru: "Критическая", en: "Critical" }
    },
    2100: {
      heading: {
        uz: "Uzoq muddatli ekologik yo'qotish",
        ru: "Долгосрочная утрата экосистем",
        en: "Long-term ecological loss"
      },
      text: {
        uz: "Bosimlar nazoratsiz davom etsa, butun oziq zanjirida yo'qolib ketish xavfi ortadi va ekologik vazifalar jiddiy izdan chiqadi.",
        ru: "Если давление на природу продолжится, риск исчезновения и утрата экологических функций станут критическими для всей пищевой сети.",
        en: "If pressures continue unchecked, extinction risk and loss of ecological function become severe across the entire food web."
      },
      population: "19%",
      habitat: { uz: "Jiddiy buzilgan", ru: "Сильно нарушенная", en: "Severely degraded" },
      threat: { uz: "O'ta yuqori", ru: "Чрезвычайная", en: "Extreme" }
    }
  };

  const buttons = root.querySelectorAll(".capsule-year");
  const labelEl = root.querySelector("#capsuleLabel");
  const headingEl = root.querySelector("#capsuleHeading");
  const textEl = root.querySelector("#capsuleText");
  const populationEl = root.querySelector("#capsulePopulation");
  const habitatEl = root.querySelector("#capsuleHabitat");
  const threatEl = root.querySelector("#capsuleThreat");

  function render(key){
    const item = scenarios[key] || scenarios.today;
    const language = ktLang();
    labelEl.textContent = key === "today" ? (language === "uz" ? "Bugun" : language === "ru" ? "Сегодня" : "Today") : String(key);
    headingEl.textContent = item.heading[language];
    textEl.textContent = item.text[language];
    populationEl.textContent = item.population;
    habitatEl.textContent = item.habitat[language];
    threatEl.textContent = item.threat[language];
    buttons.forEach((btn) => {
      const isActive = btn.dataset.year === key;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  }

  buttons.forEach((btn) => btn.addEventListener("click", () => render(btn.dataset.year)));
  document.addEventListener("kt:lang", () => render(root.querySelector(".capsule-year.is-active")?.dataset.year || "today"));
  render("today");
}

function initEcosystemSimulator(){
  const root = document.getElementById("ecosystemSimulator");
  if (!root) return;

  const controls = root.querySelectorAll("input[type='range']");
  const controlsPanel = root.querySelector("#simulatorControls");
  const accessNote = root.querySelector("#simulatorAccessNote");
  const scoreEls = {
    survival: root.querySelector('[data-score="survival"]'),
    biodiversity: root.querySelector('[data-score="biodiversity"]'),
    habitat: root.querySelector('[data-score="habitat"]')
  };

  function clamp(value, min, max){
    return Math.min(max, Math.max(min, value));
  }

  function update(){
    const values = {};
    controls.forEach((input) => {
      const key = input.dataset.key;
      const value = Number(input.value);
      values[key] = value;
      const out = root.querySelector('[data-value="' + key + '"]');
      if (out) out.textContent = value;
    });

    const survival = clamp(50 - values.temperature * 0.28 - values.pollution * 0.23 - values.hunting * 0.26 + values.water * 0.18 + values.food * 0.17 + values.protection * 0.22 + values.forest * 0.24, 0, 100);
    const biodiversity = clamp(50 - values.pollution * 0.2 - values.hunting * 0.22 - values.temperature * 0.18 + values.water * 0.16 + values.forest * 0.2 + values.protection * 0.22 + values.food * 0.15, 0, 100);
    const habitat = clamp(50 - values.pollution * 0.25 - values.temperature * 0.16 + values.water * 0.18 + values.forest * 0.26 + values.protection * 0.25 - values.hunting * 0.18, 0, 100);

    scoreEls.survival.textContent = Math.round(survival) + "%";
    scoreEls.biodiversity.textContent = Math.round(biodiversity) + "%";
    scoreEls.habitat.textContent = Math.round(habitat) + "%";
  }

  const messages = {
    uz: { adminOnly: "Simulyator sozlamalarini faqat administrator boshqara oladi.", checkFailed: "Administrator huquqini tekshirib bo'lmadi. Boshqaruv o'chirilgan." },
    ru: { adminOnly: "Управлять настройками симулятора может только администратор.", checkFailed: "Не удалось проверить права администратора. Управление отключено." },
    en: { adminOnly: "Only an administrator can change simulator settings.", checkFailed: "Could not verify administrator access. Controls are disabled." }
  };
  function showAccessNote(key){
    if (!accessNote) return;
    const language = messages[ktLang()] ? ktLang() : "uz";
    accessNote.textContent = messages[language][key];
    accessNote.hidden = false;
  }

  fetch("/api/admin/whoami", { credentials: "same-origin" })
    .then((response) => {
      if (!response.ok) throw new Error("Admin status check failed");
      return response.json();
    })
    .then((data) => {
      if (!data.isAdmin) {
        showAccessNote("adminOnly");
        return;
      }
      if (accessNote) accessNote.hidden = true;
      controls.forEach((input) => {
        input.disabled = false;
        input.addEventListener("input", update);
      });
      update();
    })
    .catch(() => showAccessNote("checkFailed"));
}

function initEcosystemGraph(){
  const root = document.querySelector(".graph-shell");
  const button = root && root.querySelector(".graph-action");
  const outcome = root && root.querySelector("#graphOutcome");
  if (!root || !button || !outcome) return;

  const graphText = {
    uz: {
      question: "Bu tur yo'qolib ketsa, nima bo'ladi?",
      restore: "Ekotizim aloqalarini tiklash",
      outcome: "Bu yirtqich yo'qolsa, o'lja turlari ko'payib, o'simliklar va yashash muhitiga bosim oshishi mumkin. Aniq oqibatlar mahalliy oziq zanjiri ma'lumotlariga bog'liq."
    },
    ru: {
      question: "Что произойдёт, если этот вид исчезнет?",
      restore: "Восстановить связи экосистемы",
      outcome: "Без этого хищника численность добычи может возрасти, усилив нагрузку на растения и среду обитания. Последствия зависят от местных данных о пищевых связях."
    },
    en: {
      question: "What happens if this species disappears?",
      restore: "Restore ecosystem links",
      outcome: "Without this top predator, prey numbers may rise and increase grazing pressure, affecting plants and habitat. The exact cascade depends on local food-web evidence."
    }
  };
  function updateButton() {
    const text = graphText[ktLang()];
    button.textContent = button.getAttribute("aria-expanded") === "true" ? text.restore : text.question;
  }
  document.addEventListener("kt:lang", updateButton);
  button.addEventListener("click", () => {
    const expanded = button.getAttribute("aria-expanded") !== "true";
    button.setAttribute("aria-expanded", String(expanded));
    root.classList.toggle("is-disrupted", expanded);
    outcome.hidden = !expanded;
    outcome.textContent = expanded ? graphText[ktLang()].outcome : "";
    updateButton();
  });
  updateButton();
}

document.addEventListener("DOMContentLoaded", () => {
  initRegionExplorer();
  initTimeCapsule();
  initEcosystemSimulator();
  initEcosystemGraph();
});

/* =========================================================
   FINAL: SEARCH + AI + THEME + UZ/RU/EN
   Existing design and previous interactions remain unchanged.
   ========================================================= */
const KT_TRANSLATIONS = {
  uz: {viewProfile:"Profilni ko'rish", search:"Qidirish", searchBtn:"Qidiruv", searchAction:"Qidirish", searchTitle:"Noyob turlarni qidiring", searchPlaceholder:"Hayvon, qush, baliq yoki o'simlik nomi...", close:"Yopish", home:"Bosh sahifa", plants:"O'simliklar", animals:"Hayvonlar", underwater:"Suv osti", birds:"Qushlar", contact:"Bog'lanish", discover:"Turlarni kashf eting", goal:"Bizning maqsadimiz", regionUZ:"🇺🇿 O'zbekiston", regionGlobal:"🌍 Global", global:"Global", result50:"50 tagacha natija", noResult:"Hech narsa topilmadi.", aiError:"AI xizmatiga ulanib bo'lmadi.", loading:"Yuklanmoqda…", aiSearching:"Ma'lumot bazada topilmadi. AI orqali qidirilmoqda...", themeLight:"Yorug' rejim", themeDark:"Qora rejim", themeAria:"Mavzuni o'zgartirish", speciesUnit:"ta tur", videoLink:"Video ↗", connectionError:"Server bilan aloqa o'rnatilmadi.", compareNow:"Solishtirish", compareMax:"Bir vaqtda eng ko'pi bilan 4 ta turni solishtirish mumkin.", mapNoData:"Xarita uchun ma'lumot topilmadi.", menu:"Menyu", searchLabel:"Qidiruv", language:"Til tanlash"},
  ru: {viewProfile:"Открыть профиль", search:"Поиск", searchBtn:"Поиск", searchAction:"Найти", searchTitle:"Ищите редкие виды", searchPlaceholder:"Животное, птица, рыба или растение...", close:"Закрыть", home:"Главная", plants:"Растения", animals:"Животные", underwater:"Подводный мир", birds:"Птицы", contact:"Контакты", discover:"Открыть виды", goal:"Наша цель", regionUZ:"🇺🇿 Узбекистан", regionGlobal:"🌍 Весь мир", global:"Весь мир", result50:"До 50 результатов", noResult:"Ничего не найдено.", aiError:"Не удалось подключиться к AI.", loading:"Загрузка…", aiSearching:"Не найдено в базе. Идёт поиск через AI...", themeLight:"Светлая тема", themeDark:"Тёмная тема", themeAria:"Сменить тему", speciesUnit:"видов", videoLink:"Видео ↗", connectionError:"Не удалось подключиться к серверу.", compareNow:"Сравнить", compareMax:"Можно сравнивать не более 4 видов одновременно.", mapNoData:"Нет данных для карты.", menu:"Меню", searchLabel:"Поиск", language:"Выбор языка"},
  en: {viewProfile:"View profile", search:"Search", searchBtn:"Search", searchAction:"Search", searchTitle:"Search rare species", searchPlaceholder:"Animal, bird, fish or plant...", close:"Close", home:"Home", plants:"Plants", animals:"Animals", underwater:"Underwater", birds:"Birds", contact:"Contact", discover:"Discover species", goal:"Our mission", regionUZ:"🇺🇿 Uzbekistan", regionGlobal:"🌍 Global", global:"Global", result50:"Up to 50 results", noResult:"Nothing found.", aiError:"Could not connect to AI.", loading:"Loading…", aiSearching:"Not found in database. Searching via AI...", themeLight:"Light mode", themeDark:"Dark mode", themeAria:"Change theme", speciesUnit:"species", videoLink:"Video ↗", connectionError:"Could not connect to the server.", compareNow:"Compare", compareMax:"You can compare up to 4 species at a time.", mapNoData:"No data available for the map.", menu:"Menu", searchLabel:"Search", language:"Select language"}
};

function ktLang(){ const saved=localStorage.getItem("kt_lang") || document.documentElement.lang || "uz"; return KT_TRANSLATIONS[saved] ? saved : "uz"; }
function ktText(k){ const l=ktLang(); return (KT_TRANSLATIONS[l]||KT_TRANSLATIONS.uz)[k] || k; }
function ktSetLang(lang){
  if(!KT_TRANSLATIONS[lang]) return;
  localStorage.setItem("kt_lang",lang); document.documentElement.lang=lang;
  document.querySelectorAll("#langSwitch [data-lang]").forEach(b=>b.classList.toggle("active",b.dataset.lang===lang));
  document.querySelectorAll("#langSwitch").forEach(el=>el.setAttribute("aria-label",ktText("language")));
  document.querySelectorAll(".nav-toggle").forEach(el=>el.setAttribute("aria-label",ktText("menu")));
  document.querySelectorAll(".site-search-btn").forEach(el=>el.setAttribute("aria-label",ktText("searchLabel")));
  const themeToggle=document.querySelector("#themeToggle");
  if(themeToggle) themeToggle.setAttribute("aria-label",ktText("themeAria"));
  document.querySelectorAll(".region-btn").forEach(b=>b.textContent=b.dataset.region==='uzbekistan'?ktText('regionUZ'):ktText('regionGlobal'));
  const title=document.querySelector('.region-title');
  if(title) title.textContent=(localStorage.getItem('kt_region')||'global')==='uzbekistan'?ktText('regionUZ').replace(/^🇺🇿\s*/, ''):ktText('global');
  const searchBtn=document.querySelector('#siteSearchBtn span'); if(searchBtn) searchBtn.textContent=ktText('searchBtn');
  const input=document.querySelector('#siteSearchInput'); if(input) input.placeholder=ktText('searchPlaceholder');
  const st=document.querySelector('#searchTitle'); if(st) st.textContent=ktText('searchTitle');
  const submit=document.querySelector('#siteSearchSubmit'); if(submit) submit.textContent=ktText('searchAction');
  const sm=document.querySelector('#searchMeta'); if(sm) sm.textContent=ktText('result50');
  const close=document.querySelector('#searchClose'); if(close) close.setAttribute('aria-label',ktText('close'));
  document.querySelectorAll('[data-i18n]').forEach(el=>{ const key=el.dataset.i18n; if(KT_TRANSLATIONS[lang][key]) el.textContent=KT_TRANSLATIONS[lang][key]; });

  // Generic sitewide translation: any element can carry data-tr-uz / data-tr-ru / data-tr-en
  // with the text for each language. This drives the nav, footer, hero copy, section
  // headers and specimen-card text on every page without needing a page-specific key
  document.querySelectorAll('[data-tr-uz]').forEach(el=>{
    const cap = lang.charAt(0).toUpperCase() + lang.slice(1);
    const val = el.dataset['tr' + cap];
    if (val === undefined) return;
    if (el.tagName === "META") el.content = val;
    else el.textContent = val;
  });
  ["aria-label","placeholder","title","alt"].forEach(attr=>{
    document.querySelectorAll(`[data-tr-${attr}-uz]`).forEach(el=>{
      const val=el.getAttribute(`data-tr-${attr}-${lang}`);
      if(val!==null) el.setAttribute(attr,val);
    });
  });

  document.dispatchEvent(new CustomEvent("kt:lang",{detail:{lang}}));
  if(typeof window.initRegionExplorerRefresh==='function') window.initRegionExplorerRefresh();
}

function ensureFinalControls(){
  const navRight=document.querySelector('.nav-right');
  if(navRight && !document.getElementById('siteSearchBtn')){
    navRight.insertAdjacentHTML('afterbegin', `<button class="site-search-btn" id="siteSearchBtn" type="button" aria-label="Qidiruv">⌕ <span>Search</span></button><button class="theme-toggle" id="themeToggle" type="button" aria-label="Mavzuni o'zgartirish">☼</button><div class="lang-switch" id="langSwitch" aria-label="Til tanlash"><button type="button" data-lang="uz">UZ</button><button type="button" data-lang="ru">RU</button><button type="button" data-lang="en">EN</button></div>`);
  }
  if(!document.getElementById('searchOverlay')){
    document.body.insertAdjacentHTML('beforeend', `<div class="search-overlay" id="searchOverlay" aria-hidden="true"><div class="search-panel"><div class="search-head"><div><span class="kicker">KAMYOB TABIAT AI</span><h2 id="searchTitle">Noyob turlarni qidiring</h2></div><button class="search-close" id="searchClose" type="button" aria-label="Yopish">×</button></div><div class="search-form"><input id="siteSearchInput" type="search" autocomplete="off" placeholder="Hayvon, qush, baliq yoki o'simlik nomi..."><button id="siteSearchSubmit" class="btn-gold" type="button">Qidirish</button></div><div class="search-meta"><span id="searchMeta">50 tagacha natija</span><span id="searchRegionMeta">Global</span></div><div class="search-results" id="searchResults"></div></div></div>`);
  }
}

function initTheme(){
  const btn=document.getElementById('themeToggle'); if(!btn) return;
  const saved=localStorage.getItem('kt_theme'); if(saved==='light') document.body.classList.add('light-mode');
  const sync=()=>{ btn.textContent=document.body.classList.contains('light-mode')?'☾':'☼'; btn.title=document.body.classList.contains('light-mode')?ktText('themeDark'):ktText('themeLight'); };
  btn.addEventListener('click',()=>{ document.body.classList.toggle('light-mode'); localStorage.setItem('kt_theme',document.body.classList.contains('light-mode')?'light':'dark'); sync(); }); sync();
}

function openSearch(){ const o=document.getElementById('searchOverlay'); if(!o)return; o.classList.add('open'); o.setAttribute('aria-hidden','false'); document.body.style.overflow='hidden'; setTimeout(()=>document.getElementById('siteSearchInput')?.focus(),50); }
function closeSearch(){ const o=document.getElementById('searchOverlay'); if(!o)return; o.classList.remove('open'); o.setAttribute('aria-hidden','true'); document.body.style.overflow=''; }

async function runFinalSearch(){
  const input=document.getElementById('siteSearchInput'), results=document.getElementById('searchResults'); if(!input||!results)return;
  const q=input.value.trim(); const lang=ktLang();
  // Qidiruv har doim GLOBAL bazada ishlaydi — bosh sahifadagi "O'zbekiston/Global"
  // tugmasi faqat o'sha sahifadagi kartalarga tegishli, qidiruvni cheklamasligi kerak.
  // (Avval bu yerda region ham yuborilib, tanlangan hudud "O'zbekiston" bo'lib qolgan
  // paytda qidiruv global turlarni topmay, foydalanuvchiga bo'sh natija ko'rsatardi.)
  const searchRegionMeta=document.getElementById('searchRegionMeta');
  if(searchRegionMeta) searchRegionMeta.textContent=ktText('global');
  results.innerHTML=`<div class="search-empty">${ktText('loading')}</div>`;
  try{
    // 1-bosqich: mahalliy bazadan (aniq + fuzzy) tekshiramiz, AI'ga hali murojaat qilinmaydi
    const checkR=await fetch(`/api/search?q=${encodeURIComponent(q||'all')}&lang=${lang}&limit=50&checkOnly=1`);
    const checkData=await checkR.json();
    if(checkR.ok && (checkData.results||[]).length){
      document.getElementById('searchMeta').textContent=`${checkData.results.length} / 50`;
      renderSearchRows(checkData.results, results);
      return;
    }

    // Bazada topilmadi -> foydalanuvchiga bildiramiz va AI'ga murojaat qilamiz
    results.innerHTML=`<div class="search-empty search-ai-pending">${ktText('aiSearching')}</div>`;

    const r=await fetch(`/api/search?q=${encodeURIComponent(q||'all')}&lang=${lang}&limit=50`);
    const data=await r.json(); if(!r.ok) throw new Error(data.error||'search');
    const rows=(data.results||[]).slice(0,50);
    document.getElementById('searchMeta').textContent=`${rows.length} / 50`;
    if(!rows.length){ results.innerHTML=`<div class="search-empty">${ktText('noResult')}</div>`; return; }
    renderSearchRows(rows, results, data.source==='ai');
  }catch(e){ results.innerHTML=`<div class="search-empty">${escapeHtml(e.message||ktText('aiError'))}</div>`; }
}

function renderSearchRows(rows, results, isAi){
  const aiTag=isAi?`<span class="ai-badge">AI</span>`:'';
  results.innerHTML=rows.map((x,i)=>`<article class="search-card"><div>${x.image?`<img src="./img/${encodeURIComponent(x.image)}" alt="${escapeHtml(x.name)}">`:''}</div><div><span class="latin">${escapeHtml(x.category||'')}</span><h3>${escapeHtml(x.name)} ${aiTag}</h3><p>${escapeHtml(x.description||'')}</p></div></article>`).join('');
}

function initFinalUI(){
  ensureFinalControls();
  document.getElementById('siteSearchBtn')?.addEventListener('click',openSearch);
  document.getElementById('searchClose')?.addEventListener('click',closeSearch);
  document.getElementById('searchOverlay')?.addEventListener('click',e=>{if(e.target.id==='searchOverlay')closeSearch();});
  document.getElementById('siteSearchSubmit')?.addEventListener('click',runFinalSearch);
  document.getElementById('siteSearchInput')?.addEventListener('keydown',e=>{if(e.key==='Enter')runFinalSearch();if(e.key==='Escape')closeSearch();});
  document.querySelectorAll('#langSwitch [data-lang]').forEach(b=>b.addEventListener('click',()=>ktSetLang(b.dataset.lang)));
  initTheme(); ktSetLang(ktLang());
}

document.addEventListener('DOMContentLoaded',initFinalUI);

document.addEventListener("DOMContentLoaded", () => {
  const adminLink = document.getElementById("adminLink");
  if (!adminLink) return;
  fetch("/api/admin/whoami").then(r => r.json()).then(data => {
    if (data.isAdmin) adminLink.hidden = false;
  }).catch(() => {});
});

// PWA: sayt ilova sifatida telefonga/kompyuterga o'rnatilishi va offline
// holatda ham qobiq (CSS/JS/logo) ko'rinishi uchun service worker.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

// Analytics (GA4 / Yandex Metrica) va xayriya tugmasi — faqat .env'da
// tegishli ID'lar sozlangan bo'lsa yoqiladi, aks holda hech narsa yuklanmaydi.
document.addEventListener("DOMContentLoaded", () => {
  fetch("/api/config/public").then(r => r.json()).then(cfg => {
    if (cfg.gaId) {
      const s1 = document.createElement("script");
      s1.async = true;
      s1.src = `https://www.googletagmanager.com/gtag/js?id=${cfg.gaId}`;
      document.head.appendChild(s1);
      window.dataLayer = window.dataLayer || [];
      function gtag(){ window.dataLayer.push(arguments); }
      gtag("js", new Date());
      gtag("config", cfg.gaId);
    }
    if (cfg.yandexId) {
      const s2 = document.createElement("script");
      s2.textContent = `
        (function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};
        m[i].l=1*new Date();k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,
        k.src=r,a.parentNode.insertBefore(k,a)})
        (window, document, "script", "https://mc.yandex.ru/metrika/tag.js", "ym");
        ym(${JSON.stringify(cfg.yandexId)}, "init", { clickmap:true, trackLinks:true, accurateTrackBounce:true });
      `;
      document.head.appendChild(s2);
    }
    document.querySelectorAll("[data-donate-btn]").forEach(btn => {
      btn.hidden = !cfg.donationEnabled;
    });
  }).catch(() => {});
});
