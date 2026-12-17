// Kamyob Tabiat — AI yordamchi sahifasi. Javoblar serverdagi /api/assistant/ask dan keladi (u mavzuni qat'iy cheklaydi).
(function () {
  "use strict";
  var UI = {
    uz: { hello: "Salom! Men Kamyob Tabiat yordamchisiman. Tabiat (hayvonlar, qushlar, baliqlar, o'simliklar, zamburug'lar, hasharotlar), Qizil kitob yoki saytdan foydalanish haqida so'rang.", thinking: "Javob tayyorlanyapti", err: "Hozir javob olib bo'lmadi. Birozdan keyin qayta urinib ko'ring.", refs: "Bog'liq sahifalar",
      chips: ["Qor qoplon qayerda yashaydi?", "Sayg'oq qaysi xavf ostida?", "Asalarilar qanday yashaydi?", "O'zbekiston rejimini qanday yoqaman?", "Qidiruvda tur topolmayapman"] },
    ru: { hello: "Здравствуйте! Я помощник Kamyob Tabiat. Спросите о природе (животные, птицы, рыбы, растения, грибы, насекомые), Красной книге или о работе с сайтом.", thinking: "Готовлю ответ", err: "Сейчас не удалось получить ответ. Попробуйте чуть позже.", refs: "Связанные страницы",
      chips: ["Где живёт снежный барс?", "Какие угрозы у сайгака?", "Как живут пчёлы?", "Как включить режим Узбекистана?", "Не могу найти вид в поиске"] },
    en: { hello: "Hello! I'm the Kamyob Tabiat assistant. Ask about nature (animals, birds, fish, plants, fungi, insects), the Red Book, or using the site.", thinking: "Preparing an answer", err: "Could not get an answer right now. Please try again shortly.", refs: "Related pages",
      chips: ["Where does the snow leopard live?", "What threatens the saiga?", "How do bees live?", "How do I switch to Uzbekistan mode?", "I can't find a species in search"] }
  };
  var $ = function (s) { return document.querySelector(s); };
  var log = $("#aiLog"), form = $("#aiForm"), input = $("#aiInput"), send = $("#aiSend"), chips = $("#aiChips");
  var chat = [], busy = false;
  function lang() { var l = ""; try { l = localStorage.getItem("kt_lang") || ""; } catch (e) {} return UI[l] ? l : (UI[document.documentElement.lang] ? document.documentElement.lang : "uz"); }
  function t() { return UI[lang()]; }

  function applyLang() {
    var l = lang(); document.documentElement.lang = l;
    var cap = l.charAt(0).toUpperCase() + l.slice(1);
    document.querySelectorAll("[data-tr-uz]").forEach(function (el) {
      var v = el.dataset["tr" + cap];
      if (v === undefined) return;
      if (el.tagName === "INPUT") el.placeholder = v;
      else if (el.tagName === "META") el.content = v;
      else el.textContent = v;
    });
    ["aria-label","placeholder","title","alt"].forEach(function (attr) {
      document.querySelectorAll("[data-tr-" + attr + "-uz]").forEach(function (el) {
        var value = el.getAttribute("data-tr-" + attr + "-" + l);
        if (value !== null) el.setAttribute(attr, value);
      });
    });
    document.querySelectorAll("#aiLang [data-lang]").forEach(function (b) { b.classList.toggle("active", b.dataset.lang === l); b.setAttribute("aria-pressed", b.dataset.lang === l ? "true" : "false"); });
    renderChips();
  }
  function renderChips() {
    chips.textContent = "";
    t().chips.forEach(function (c) { var b = document.createElement("button"); b.type = "button"; b.textContent = c; b.addEventListener("click", function () { ask(c); }); chips.appendChild(b); });
  }
  function add(cls, text) {
    var d = document.createElement("div"); d.className = "ai-msg " + cls; d.textContent = text; log.appendChild(d); log.scrollTop = log.scrollHeight; return d;
  }
  function addRefs(box, refs) {
    var ok = (refs || []).filter(function (r) { return r && typeof r.url === "string" && r.url.charAt(0) === "/" && r.url.charAt(1) !== "/"; });
    if (!ok.length) return;
    var w = document.createElement("div"); w.className = "ai-refs"; w.setAttribute("aria-label", t().refs);
    ok.forEach(function (r) { var a = document.createElement("a"); a.href = r.url; a.textContent = r.title || r.url; w.appendChild(a); });
    box.appendChild(w);
  }
  function typing() {
    var d = document.createElement("div"); d.className = "ai-msg bot"; d.setAttribute("aria-label", t().thinking);
    d.innerHTML = '<span class="ai-typing"><i></i><i></i><i></i></span>'; log.appendChild(d); log.scrollTop = log.scrollHeight; return d;
  }
  function ask(q) {
    q = String(q || "").trim(); if (!q || busy) return;
    busy = true; send.disabled = true; input.value = "";
    add("me", q);
    var tp = typing();
    fetch("/api/csrf", { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error(t().err); return r.json(); })
      .then(function (csrf) {
        var headers = { "Content-Type": "application/json" };
        if (csrf.token) headers["X-CSRF-Token"] = csrf.token;
        return fetch("/api/assistant/ask", { method: "POST", headers: headers, credentials: "same-origin", body: JSON.stringify({ q: q, lang: lang(), history: chat.slice(-4) }) });
      })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || "err"); return d; }); })
      .then(function (d) {
        tp.remove();
        var box = add("bot" + (d.on_topic === false ? " warn" : ""), d.answer || t().err);
        if (d.on_topic !== false) addRefs(box, d.references);
        chat.push({ role: "user", text: q }); chat.push({ role: "assistant", text: String(d.answer || "").slice(0, 300) });
        if (chat.length > 8) chat = chat.slice(-8);
      })
      .catch(function (e) { tp.remove(); add("bot warn", (e && e.message && e.message !== "err" && e.message.length < 160) ? e.message : t().err); })
      .then(function () { busy = false; send.disabled = false; input.focus(); });
  }
  form.addEventListener("submit", function (e) { e.preventDefault(); ask(input.value); });
  document.querySelectorAll("#aiLang [data-lang]").forEach(function (b) { b.addEventListener("click", function () { try { localStorage.setItem("kt_lang", b.dataset.lang); } catch (e) {} applyLang(); }); });

  // Tema (saytdagi kt_theme bilan bir xil)
  var theme = $("#aiTheme");
  var themeColor = document.querySelector('meta[name="theme-color"]');
  try { if (localStorage.getItem("kt_theme") === "light") document.body.classList.add("light-mode"); } catch (e) {}
  function syncThemeIcon() {
    var isLight = document.body.classList.contains("light-mode");
    theme.textContent = isLight ? "☾" : "☼";
    if (themeColor) themeColor.content = isLight ? "#eee9da" : "#0b120c";
  }
  syncThemeIcon();
  theme.addEventListener("click", function () {
    document.body.classList.toggle("light-mode");
    try { localStorage.setItem("kt_theme", document.body.classList.contains("light-mode") ? "light" : "dark"); } catch (e) {}
    syncThemeIcon();
  });

  // X tugmasi: foydalanuvchi qaysi sahifadan kelgan bo'lsa, o'sha sahifaga qaytaradi; bo'lmasa bosh sahifaga
  $("#aiClose").addEventListener("click", function (e) {
    try {
      var ref = document.referrer ? new URL(document.referrer) : null;
      if (ref && ref.origin === location.origin && ref.pathname.indexOf("/assistant") !== 0 && history.length > 1) { e.preventDefault(); window.history.back(); }
    } catch (err) {}
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") $("#aiClose").click(); });

  applyLang();
  add("bot", t().hello);
  input.focus();
})();
