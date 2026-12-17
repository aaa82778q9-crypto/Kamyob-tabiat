/* Kamyob Tabiat — CSRF: o'zgartiruvchi (POST/PUT/DELETE) so'rovlarga X-CSRF-Token qo'shadi. Sessiya cookie'si HttpOnly bo'lib qoladi. */
(function () {
  var orig = window.fetch.bind(window), tok = null, pending = null;
  function token() {
    if (tok !== null) return Promise.resolve(tok);
    if (!pending) pending = orig("/api/csrf", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (d) { tok = d.token || ""; return tok; }).catch(function () { pending = null; return ""; });
    return pending;
  }
  window.fetch = function (input, init) {
    init = init || {};
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var method = String(init.method || (input && input.method) || "GET").toUpperCase();
    var local = url.charAt(0) === "/" || url.indexOf(location.origin) === 0;
    if (!local || method === "GET" || method === "HEAD") return orig(input, init);
    if (/\/api\/(auth|click)\//.test(url)) { tok = null; pending = null; return orig(input, init); }
    return token().then(function (t) {
      var h = new Headers(init.headers || (input && input.headers) || {});
      if (t) h.set("X-CSRF-Token", t);
      init.headers = h; init.credentials = init.credentials || "same-origin";
      return orig(input, init);
    });
  };
})();
