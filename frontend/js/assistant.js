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
  var X = {
    uz: { photoBad: "Faqat JPG, PNG yoki WebP rasm yuboring.", photoBig: "Rasm juda katta yoki o'qib bo'lmadi. Boshqa rasm tanlang.", nomic: "Bu brauzerda ovozli kiritish ishlamaydi. Chrome yoki Edge'dan foydalaning.", micDenied: "Mikrofonga ruxsat berilmadi. Brauzer sozlamalaridan mikrofonga ruxsat bering.", novoice: "Qurilmangizda o'zbekcha ovoz topilmadi, shuning uchun javob matn ko'rinishida. Rus yoki ingliz tilida ovoz ishlaydi.", listening: "Tinglayapman…", attach: "Rasm yuborish", mic: "Ovoz bilan yozish", speak: "Javoblarni ovoz bilan o'qish", del: "Rasmni olib tashlash", photoQ: "Bu nima?" },
    ru: { photoBad: "Отправьте фото в формате JPG, PNG или WebP.", photoBig: "Фото слишком большое или не читается. Выберите другое.", nomic: "В этом браузере голосовой ввод не работает. Используйте Chrome или Edge.", micDenied: "Нет доступа к микрофону. Разрешите его в настройках браузера.", novoice: "На устройстве нет узбекского голоса, поэтому ответ только текстом. Русский и английский озвучиваются.", listening: "Слушаю…", attach: "Отправить фото", mic: "Голосовой ввод", speak: "Озвучивать ответы", del: "Убрать фото", photoQ: "Что это?" },
    en: { photoBad: "Please send a JPG, PNG or WebP photo.", photoBig: "The photo is too large or unreadable. Pick another one.", nomic: "Voice input does not work in this browser. Use Chrome or Edge.", micDenied: "Microphone access was denied. Allow it in your browser settings.", novoice: "No Uzbek voice found on this device, so the answer stays as text. Russian and English can be read aloud.", listening: "Listening…", attach: "Send a photo", mic: "Voice input", speak: "Read answers aloud", del: "Remove photo", photoQ: "What is this?" }
  };
  var chat = [], busy = false, pending = null, viaVoice = false;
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
    q = String(q || "").trim(); if ((!q && !pending) || busy) return;
    var img = pending; pending = null; showPreview();
    var spoken = viaVoice; viaVoice = false; cancelSpeech();
    busy = true; send.disabled = true; input.value = "";
    var me = document.createElement("div"); me.className = "ai-msg me";
    if (img) { var pic = document.createElement("img"); pic.className = "ai-pic"; pic.alt = ""; pic.src = img.preview; me.appendChild(pic); }
    me.appendChild(document.createTextNode(q || X[lang()].photoQ)); log.appendChild(me); log.scrollTop = log.scrollHeight;
    var tp = typing();
    fetch("/api/csrf", { credentials: "same-origin" })
      .then(function (r) { if (!r.ok) throw new Error(t().err); return r.json(); })
      .then(function (csrf) {
        var headers = { "Content-Type": "application/json" };
        if (csrf.token) headers["X-CSRF-Token"] = csrf.token;
        return fetch("/api/assistant/ask", { method: "POST", headers: headers, credentials: "same-origin", body: JSON.stringify({ q: q, lang: lang(), history: chat.slice(-4), image: img ? { mime: img.mime, data: img.data } : undefined }) });
      })
      .then(function (r) { return r.json().then(function (d) { if (!r.ok) throw new Error(d.error || "err"); return d; }); })
      .then(function (d) {
        tp.remove();
        var box = add("bot" + (d.on_topic === false ? " warn" : ""), d.answer || t().err);
        if (d.on_topic !== false) addRefs(box, d.references);
        chat.push({ role: "user", text: q || (img ? "[photo]" : "") }); chat.push({ role: "assistant", text: String(d.answer || "").slice(0, 300) });
        if (chat.length > 8) chat = chat.slice(-8);
        if (d.need_photo && !img) { attach.classList.add("hint"); setTimeout(function () { attach.classList.remove("hint"); }, 4000); }
        if (d.on_topic !== false && d.answer && (speakOn || spoken)) speak(String(d.answer));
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

  // ---- Rasm yuborish ----
  var attach = $("#aiAttach"), fileIn = $("#aiFile"), mic = $("#aiMic"), spk = $("#aiSpeak"), prev = $("#aiPreview"), prevImg = $("#aiPreviewImg"), prevDel = $("#aiPreviewDel");
  function showPreview() {
    if (pending) { prevImg.src = pending.preview; prev.hidden = false; } else { prevImg.removeAttribute("src"); prev.hidden = true; }
  }
  // Rasm brauzerda kichraytiriladi (eng uzun tomoni 1024px, JPEG): server 1,6 MB dan katta rasmni qabul qilmaydi.
  function prepImage(file) {
    return new Promise(function (resolve, reject) {
      if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return reject(new Error("type"));
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var s = Math.min(1, 1024 / Math.max(im.width, im.height)), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(im.width * s)); c.height = Math.max(1, Math.round(im.height * s));
        var g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        var q = 0.85, d;
        do { d = c.toDataURL("image/jpeg", q); q -= 0.15; } while (d.length > 1500000 && q > 0.3);
        if (d.length > 1500000) return reject(new Error("big"));
        resolve({ mime: "image/jpeg", data: d.split(",")[1], preview: d });
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error("bad")); };
      im.src = url;
    });
  }
  attach.addEventListener("click", function () { fileIn.click(); });
  fileIn.addEventListener("change", function () {
    var f = fileIn.files && fileIn.files[0]; fileIn.value = ""; if (!f) return;
    prepImage(f).then(function (p) { pending = p; showPreview(); input.focus(); })
      .catch(function (e) { add("bot warn", e && e.message === "type" ? X[lang()].photoBad : X[lang()].photoBig); });
  });
  prevDel.addEventListener("click", function () { pending = null; showPreview(); });

  // ---- Ovozli kiritish (brauzerning o'z nutq tanish xizmati) ----
  var LOC = { uz: "uz-UZ", ru: "ru-RU", en: "en-US" };
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, rec = null, listening = false;
  function stopMic() { if (rec) { try { rec.stop(); } catch (e) {} } }
  mic.addEventListener("click", function () {
    if (!SR) { add("bot warn", X[lang()].nomic); return; }
    if (listening) { stopMic(); return; }
    cancelSpeech();
    var finalText = "", r = new SR(); rec = r;
    r.lang = LOC[lang()]; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    r.onstart = function () { listening = true; mic.classList.add("rec"); mic.setAttribute("aria-pressed", "true"); input.placeholder = X[lang()].listening; };
    r.onresult = function (e) {
      var all = ""; finalText = "";
      for (var i = 0; i < e.results.length; i++) { all += e.results[i][0].transcript; if (e.results[i].isFinal) finalText += e.results[i][0].transcript; }
      input.value = all.slice(0, 300);
    };
    r.onerror = function (e) { if (e.error === "not-allowed" || e.error === "service-not-allowed") add("bot warn", X[lang()].micDenied); };
    r.onend = function () {
      listening = false; mic.classList.remove("rec"); mic.setAttribute("aria-pressed", "false"); applyLang();
      var txt = (finalText || input.value).trim();
      if (txt) { viaVoice = true; ask(txt); }
    };
    try { r.start(); } catch (e) { listening = false; }
  });
  if (!SR) mic.title = X[lang()].nomic;

  // ---- Javobni ovoz bilan o'qish (brauzerning o'z ovozlari) ----
  var synth = window.speechSynthesis, speakOn = false, warnedVoice = false;
  try { speakOn = localStorage.getItem("kt_ai_speak") === "1"; } catch (e) {}
  function cancelSpeech() { if (synth) { try { synth.cancel(); } catch (e) {} } }
  function pickVoice(l) {
    var vs = synth.getVoices() || [], code = LOC[l].toLowerCase();
    for (var i = 0; i < vs.length; i++) if (String(vs[i].lang).toLowerCase().replace("_", "-") === code) return vs[i];
    for (var j = 0; j < vs.length; j++) if (String(vs[j].lang).toLowerCase().indexOf(l) === 0) return vs[j];
    return null;
  }
  function speak(text) {
    if (!synth) return;
    var l = lang(), v = pickVoice(l);
    if (!v && l === "uz") { if (!warnedVoice) { warnedVoice = true; add("bot warn", X.uz.novoice); } return; }
    cancelSpeech();
    var u = new SpeechSynthesisUtterance(text.replace(/\s+/g, " ").slice(0, 700)); u.lang = LOC[l]; if (v) u.voice = v;
    synth.speak(u);
  }
  function syncSpeak() { spk.textContent = speakOn ? "🔊" : "🔇"; spk.setAttribute("aria-pressed", speakOn ? "true" : "false"); }
  if (!synth) spk.hidden = true;
  spk.addEventListener("click", function () {
    speakOn = !speakOn; try { localStorage.setItem("kt_ai_speak", speakOn ? "1" : "0"); } catch (e) {}
    if (!speakOn) cancelSpeech(); syncSpeak();
  });
  syncSpeak();
  window.addEventListener("pagehide", cancelSpeech);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { stopMic(); cancelSpeech(); } });

  var origApply = applyLang;
  applyLang = function () {
    origApply(); var x = X[lang()];
    attach.title = x.attach; mic.title = x.mic; spk.title = x.speak; prevDel.title = x.del;
    attach.setAttribute("aria-label", x.attach); mic.setAttribute("aria-label", x.mic); spk.setAttribute("aria-label", x.speak); prevDel.setAttribute("aria-label", x.del);
  };
  applyLang();
  add("bot", t().hello);
  input.focus();
})();
