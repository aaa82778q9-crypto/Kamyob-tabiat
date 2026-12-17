/* Kamyob Tabiat — video optimizatsiyasi: poster, kechiktirib yuklash (lazy), mobil/past tarmoq rejimi.
   - Video faqat ekranga yaqinlashganda yuklanadi (IntersectionObserver), ekrandan chiqsa pauza qilinadi.
   - Mobil (≤820px), "Saqlash rejimi" (saveData), sekin tarmoq yoki "harakatni kamaytirish" sozlamasida: faqat poster ko'rsatiladi,
     birinchi video yuzi esa bosilganda yuklanadi — foydalanuvchi trafigi tejaladi. */
(function () {
  "use strict";
  var vids = Array.prototype.slice.call(document.querySelectorAll("video[data-src], video[data-lazy]"));
  if (!vids.length) return;
  var conn = navigator.connection || {};
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var small = window.matchMedia && matchMedia("(max-width: 820px)").matches;
  var slow = conn.saveData || /(^|-)2g$/.test(conn.effectiveType || "");
  var light = reduce || slow || small;           // yengil rejim: avtomatik yuklash/ijro yo'q (kub uchun faqat 1-yuz)

  function src(v) { return v.getAttribute("data-src") || v.querySelector("source[data-src]") && v.querySelector("source[data-src]").getAttribute("data-src"); }
  function load(v, play) {
    if (v.dataset.loaded) { if (play) v.play().catch(function () {}); return; }
    var s = src(v); if (!s) return;
    var srcEl = v.querySelector("source[data-src]");
    if (srcEl) srcEl.src = s; else v.src = s;
    v.preload = "metadata"; v.load(); v.dataset.loaded = "1";
    if (play) v.play().catch(function () {});
  }
  function playBtn(v) {
    if (v.parentNode.querySelector(".vid-play")) return;
    var b = document.createElement("button"); b.type = "button"; b.className = "vid-play"; b.setAttribute("aria-label", "Videoni ijro etish / Play video"); b.textContent = "▶";
    b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); v.controls = true; load(v, true); b.remove(); });
    v.parentNode.appendChild(b);
  }
  vids.forEach(function (v) {
    v.muted = true; v.setAttribute("playsinline", "");
    if (!v.getAttribute("poster") && v.dataset.poster) v.setAttribute("poster", v.dataset.poster);
    v.preload = "none";
  });
  if (!("IntersectionObserver" in window)) { vids.forEach(function (v) { if (!light) load(v, true); else if (!v.hasAttribute("data-bg")) playBtn(v); }); return; }
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      var v = en.target;
      if (en.isIntersecting) {
        if (light) { if (!v.hasAttribute("data-bg") && !v.dataset.loaded) playBtn(v); }
        else load(v, v.hasAttribute("data-autoplay"));
      } else if (v.dataset.loaded && !v.paused) v.pause();
    });
  }, { rootMargin: "200px 0px", threshold: 0.05 });
  vids.forEach(function (v) { io.observe(v); });
  document.addEventListener("visibilitychange", function () { if (document.hidden) vids.forEach(function (v) { if (!v.paused) v.pause(); }); });
})();
