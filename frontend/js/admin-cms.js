/* Kamyob Tabiat — Admin CMS: turlar (to'liq), hududlar, maqolalar, manbalar, kategoriyalar, media, statistika, audit. */
(function () {
  "use strict";
  var root = document.getElementById("cmsRoot"); if (!root) return;
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var LK = null, tab = "stats";
  function call(method, url, body) {
    var o = { method: method, headers: {} };
    if (body !== undefined) { o.headers["Content-Type"] = "application/json"; o.body = JSON.stringify(body); }
    return fetch(url, o).then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok) { var e = new Error((d.error || "Server xatosi") + " (HTTP " + r.status + ": " + url + ")"); e.details = d.details; e.status = r.status; throw e; } return d; }); });
  }
  var msg = function (m, ok) { var el = $("#cmsMsg"); if (el) { el.textContent = m; el.className = "admin-msg " + (ok ? "admin-msg-ok" : "admin-msg-error"); } };
  var nm = function (o) { return (o && (o.uz || o.en)) || ""; };

  /* ---------- maydon yasovchilar ---------- */
  function f(id, label, type, extra) { return Object.assign({ id: id, label: label, type: type || "text" }, extra || {}); }
  function l3(id, label, kind) { return f(id, label, "l3", { kind: kind || "input" }); }
  var opts = function (arr, vf, lf, sel) { return arr.map(function (x) { return '<option value="' + esc(vf(x)) + '"' + (String(vf(x)) === String(sel) ? " selected" : "") + ">" + esc(lf(x)) + "</option>"; }).join(""); };
  function fieldHTML(fd, v) {
    var id = "cf_" + fd.id.replace(/\./g, "_"), lab = '<span>' + esc(fd.label) + "</span>";
    if (fd.type === "l3") return '<fieldset class="admin-lang-block"><h3>' + esc(fd.label) + "</h3>" + ["uz", "ru", "en"].map(function (l) { var val = (v && v[l]) || ""; return '<label class="field"><span>' + l.toUpperCase() + "</span>" + (fd.kind === "area" ? '<textarea data-f="' + fd.id + "." + l + '" rows="4">' + esc(val) + "</textarea>" : '<input type="text" data-f="' + fd.id + "." + l + '" value="' + esc(val) + '">') + "</label>"; }).join("") + "</fieldset>";
    if (fd.type === "select") return '<label class="field">' + lab + '<select data-f="' + fd.id + '">' + (fd.blank ? '<option value="">—</option>' : "") + opts(fd.options, function (o) { return o[0]; }, function (o) { return o[1]; }, v == null ? "" : v) + "</select></label>";
    if (fd.type === "multi") return '<label class="field">' + lab + '<select multiple size="6" data-f="' + fd.id + '" data-multi="1">' + fd.options.map(function (o) { return '<option value="' + esc(o[0]) + '"' + ((v || []).map(String).indexOf(String(o[0])) >= 0 ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label>";
    if (fd.type === "check") return '<label class="field" style="flex-direction:row;align-items:center;gap:10px"><input type="checkbox" data-f="' + fd.id + '"' + (v ? " checked" : "") + " style='width:auto'>" + lab + "</label>";
    if (fd.type === "area") return '<label class="field">' + lab + '<textarea data-f="' + fd.id + '" rows="' + (fd.rows || 4) + '">' + esc(v) + "</textarea></label>";
    if (fd.type === "lines") return '<label class="field">' + lab + '<textarea data-f="' + fd.id + '" data-lines="1" rows="3" placeholder="har qatorda bitta havola">' + esc((v || []).join("\n")) + "</textarea></label>";
    if (fd.type === "image") return '<label class="field">' + lab + '<input type="text" data-f="' + fd.id + '" value="' + esc(v) + '" placeholder="fayl nomi yoki https://..."><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-up="' + fd.id + '"></label>';
    return '<label class="field">' + lab + '<input type="' + (fd.type === "number" ? "number" : fd.type === "date" ? "date" : "text") + '" step="any" data-f="' + fd.id + '" value="' + esc(v == null ? "" : v) + '"' + (fd.ph ? ' placeholder="' + esc(fd.ph) + '"' : "") + "></label>";
  }
  function collect(form, schema) {
    var out = {};
    $$("[data-f]", form).forEach(function (el) {
      var path = el.dataset.f.split("."), o = out; for (var i = 0; i < path.length - 1; i++) o = o[path[i]] = o[path[i]] || {};
      var k = path[path.length - 1];
      o[k] = el.type === "checkbox" ? el.checked : el.dataset.multi ? $$("option:checked", el).map(function (x) { return x.value; }) : el.dataset.lines ? el.value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean) : el.value;
    });
    return out;
  }
  function getPath(o, p) { return p.split(".").reduce(function (a, k) { return a == null ? a : a[k]; }, o); }

  /* ---------- sxemalar ---------- */
  function schemas() {
    var cats = LK.categories.map(function (c) { return [c.slug, nm(c.name)]; }), regs = LK.regions.map(function (r) { return [r.slug, nm(r.name)]; });
    var srcs = LK.sources.map(function (s) { return [s.id, s.title]; }), spp = LK.species.map(function (s) { return [s.id, s.name]; });
    return {
      species: { label: "Turlar (to'liq)", api: "/api/admin/species", full: function (r) { return "/api/admin/species/" + r.id + "/full"; }, cols: [["id", "ID"], ["slug", "Slug"], ["category", "Turkum"], ["scientific_name", "Ilmiy nom"], function (r) { return ["Nomi", r.names ? r.names.uz : ""]; }],
        fields: [f("category", "Turkum *", "select", { options: cats }), f("subcategory", "Kichik turkum"), l3("names", "Nomi *"), f("scientific_name", "Ilmiy nom", "text", { ph: "Panthera uncia" }), f("synonyms", "Sinonimlar (vergul bilan)"), f("aliases", "Qidiruv uchun qo'shimcha nomlar"), f("slug", "SEO slug"),
          f("red_book_code", "Qizil Kitob holati (O'zbekiston)", "select", { blank: true, options: LK.redBook.map(function (r) { return [r.code, r.code + " — " + nm(r.name)]; }) }), f("red_book_ref", "Qizil Kitob manbasi/nashri"), f("iucn_code", "IUCN kategoriyasi (alohida)", "select", { blank: true, options: LK.iucn.map(function (r) { return [r.code, r.code + " — " + r.name.en]; }) }),
          l3("status_text", "Holat (matn)"), l3("text.description", "Tavsif *", "area"), f("population", "Populyatsiya"), f("population_trend", "Tendensiya", "select", { blank: true, options: [["increasing", "O'smoqda"], ["stable", "Barqaror"], ["decreasing", "Kamaymoqda"], ["unknown", "Noma'lum"]] }),
          l3("text.habitat", "Yashash muhiti", "area"), l3("text.distribution", "Tarqalishi", "area"), l3("text.diet", "Oziqlanishi", "area"), l3("text.reproduction", "Ko'payishi", "area"), l3("text.threats", "Tahdidlar", "area"), l3("text.conservation", "Muhofaza choralari", "area"), l3("text.ecological_role", "Ekologik roli", "area"),
          f("is_uzbekistan", "O'zbekiston turi", "check"), f("is_featured", "Bosh sahifada tanlangan", "check"), f("country", "Davlat"), f("region", "Viloyat", "select", { blank: true, options: regs }), f("province", "Tuman/hudud"), f("lat", "Kenglik (lat)", "number"), f("lng", "Uzunlik (lng)", "number"), f("altitude", "Balandlik"), f("size", "O'lchami"), f("weight", "Vazni"), f("lifespan", "Umr uzunligi"), f("last_observed", "Oxirgi kuzatuv", "date"), f("international_protection", "Xalqaro muhofaza (CITES va h.k.)"),
          f("image", "Asosiy rasm", "image"), f("gallery", "Galereya (URL'lar)", "lines"), f("video", "Video (URL)"), f("audio", "Audio (URL)"), f("source_ids", "Manbalar", "multi", { options: srcs })] },
      areas: { label: "Muhofaza hududlari", api: "/api/admin/protected-areas", cols: [["id", "ID"], ["slug", "Slug"], ["type", "Turi"], function (r) { return ["Nomi", r.names ? r.names.uz : ""]; }],
        fields: [f("type", "Turi *", "select", { options: LK.areaTypes.map(function (x) { return [x, x]; }) }), l3("names", "Nomi *"), f("slug", "SEO slug"), l3("description", "Tavsif", "area"), l3("flora", "Flora", "area"), l3("fauna", "Fauna", "area"), f("region", "Viloyat", "select", { blank: true, options: regs }), f("province", "Tuman"), f("area_ha", "Maydoni (ga)", "number"), f("established_year", "Tashkil etilgan yil", "number"), f("protection_level", "Muhofaza darajasi"), f("address", "Manzil"), f("visiting_hours", "Ish vaqti"), f("lat", "Kenglik", "number"), f("lng", "Uzunlik", "number"), f("image", "Rasm", "image"), f("gallery", "Galereya", "lines"), f("species_ids", "Xavf ostidagi turlar", "multi", { options: spp }), f("source_ids", "Manbalar", "multi", { options: srcs })] },
      articles: { label: "Maqolalar", api: "/api/admin/articles", cols: [["id", "ID"], ["slug", "Slug"], ["publication_date", "Sana"], function (r) { return ["Sarlavha", r.title ? r.title.uz : ""]; }, function (r) { return ["Holat", r.is_published ? "e'lon qilingan" : "qoralama"]; }],
        fields: [l3("title", "Sarlavha *"), f("slug", "SEO slug"), l3("excerpt", "Qisqacha", "area"), l3("content", "Matn", "area"), f("image", "Rasm", "image"), f("author", "Muallif"), f("category", "Bo'lim", "select", { blank: true, options: LK.articleCategories.map(function (c) { return [c.slug, nm(c.name)]; }) }), f("tags", "Teglar (vergul bilan)"), f("source_id", "Manba", "select", { blank: true, options: srcs }), f("publication_date", "E'lon sanasi", "date"), f("is_published", "E'lon qilish", "check")] },
      sources: { label: "Manbalar", api: "/api/admin/sources", cols: [["id", "ID"], ["title", "Sarlavha"], ["organization", "Tashkilot"], ["year", "Yil"], ["type", "Turi"]],
        fields: [f("title", "Sarlavha *"), f("organization", "Tashkilot"), f("url", "Havola (https://…)"), f("year", "Yil", "number"), f("type", "Turi", "select", { options: LK.sourceTypes.map(function (x) { return [x, x]; }) })] }
    };
  }

  /* ---------- ro'yxat + forma ---------- */
  function renderEntity(key) {
    var S = schemas()[key]; $("#cmsBody").innerHTML = '<p>Yuklanmoqda…</p>';
    call("GET", S.api).then(function (d) {
      var rows = d.results; if (key === "species") rows = rows.map(function (r) { return r; });
      var colv = function (r, c) { return typeof c === "function" ? c(r)[1] : r[c[0]]; }, colh = function (c, r) { return typeof c === "function" ? c({})[0] : c[1]; };
      $("#cmsBody").innerHTML = '<p><button type="button" class="btn-gold" id="cmsNew">+ Yangi</button></p><div class="admin-table-wrap"><table class="admin-table"><thead><tr>' + S.cols.map(function (c) { return "<th>" + esc(colh(c)) + "</th>"; }).join("") + "<th>Amallar</th></tr></thead><tbody>" +
        (rows.length ? rows.map(function (r) { return "<tr>" + S.cols.map(function (c) { return "<td>" + esc(colv(r, c)) + "</td>"; }).join("") + '<td><button type="button" class="btn-ghost admin-btn-sm" data-edit="' + r.id + '">Tahrirlash</button><button type="button" class="btn-ghost admin-btn-sm admin-btn-danger" data-del="' + r.id + '">O\'chirish</button></td></tr>'; }).join("") : '<tr><td colspan="9">Yozuv yo\'q</td></tr>') + '</tbody></table></div><div id="cmsForm"></div>';
      $("#cmsNew").addEventListener("click", function () { openForm(key, null); });
      $$("[data-edit]").forEach(function (b) { b.addEventListener("click", function () { var id = Number(b.dataset.edit); (S.full ? call("GET", S.full({ id: id })) : Promise.resolve(rows.filter(function (r) { return r.id === id; })[0])).then(function (rec) { openForm(key, rec); }).catch(function (e) { msg(e.message); }); }); });
      $$("[data-del]").forEach(function (b) { b.addEventListener("click", function () { if (!confirm("O'chirishni tasdiqlaysizmi?")) return; call("DELETE", S.api + "/" + b.dataset.del).then(function () { msg("O'chirildi ✓", true); load(LK = LK, true); renderEntity(key); }).catch(function (e) { msg(e.message); }); }); });
    }).catch(function (e) { $("#cmsBody").innerHTML = '<p class="admin-msg admin-msg-error">' + esc(e.message) + "</p>"; });
  }
  function openForm(key, rec) {
    var S = schemas()[key], box = $("#cmsForm"), isEdit = !!rec;
    box.innerHTML = '<hr style="margin:24px 0;border:0;border-top:1px solid var(--line)"><h3>' + (isEdit ? "Tahrirlash #" + rec.id : "Yangi yozuv") + '</h3><form id="cmsEntityForm" class="admin-form"><div class="admin-grid">' + S.fields.filter(function (x) { return x.type !== "l3"; }).map(function (x) { return fieldHTML(x, rec ? getPath(rec, x.id) : null); }).join("") + "</div>" + S.fields.filter(function (x) { return x.type === "l3"; }).map(function (x) { return fieldHTML(x, rec ? getPath(rec, x.id) : null); }).join("") + '<div class="admin-form-actions"><button type="submit" class="btn-gold">Saqlash</button><button type="button" class="btn-ghost" id="cmsCancel">Bekor qilish</button></div></form>';
    $("#cmsCancel").addEventListener("click", function () { box.innerHTML = ""; });
    $$("[data-up]", box).forEach(function (inp) { inp.addEventListener("change", function () { var fd = new FormData(); fd.append("image", inp.files[0]); fetch("/api/admin/upload-image", { method: "POST", body: fd }).then(function (r) { return r.json(); }).then(function (d) { if (!d.filename) throw new Error(d.error || "Yuklanmadi"); $('[data-f="' + inp.dataset.up + '"]').value = d.filename; msg("Rasm yuklandi ✓", true); }).catch(function (e) { msg(e.message); }); }); });
    $("#cmsEntityForm").addEventListener("submit", function (e) {
      e.preventDefault(); var body = collect(this, S.fields);
      if (key === "species") { body.__v2 = true; ["lat", "lng"].forEach(function (k) { if (body[k] === "") body[k] = null; }); }
      var p = isEdit ? call("PUT", S.api + "/" + rec.id, body) : call("POST", S.api, body);
      p.then(function () { msg("Saqlandi ✓", true); return load(true); }).then(function () { renderEntity(key); }).catch(function (err) { msg(err.message + (err.details && err.details.length > 1 ? " (+" + (err.details.length - 1) + ")" : "")); });
    });
    box.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /* ---------- boshqa tablar ---------- */
  function renderStats() {
    call("GET", "/api/admin/statistics").then(function (s) {
      var T = s.totals;
      $("#cmsBody").innerHTML = '<div class="admin-grid">' + [["Jami turlar", T.species], ["O'zbekiston turlari", T.uzbekistan_species], ["Muhofaza hududlari", T.protected_areas], ["E'lon qilingan maqolalar", T.articles], ["Qoralamalar", s.drafts], ["Manbalar", T.sources], ["Manbasiz turlar", s.species_without_sources], ["Ilmiy nomsiz turlar", s.species_without_scientific_name], ["Qizil Kitob statusi bor", T.red_book_species], ["Statusi kiritilmagan", s.red_book_unassigned]].map(function (x) { return '<div class="admin-card" style="margin:0"><strong style="font-size:28px">' + x[1] + "</strong><br><small>" + esc(x[0]) + "</small></div>"; }).join("") + "</div><p class='admin-msg'>Ma'lumot rejimi: <b>" + esc(LK.mode) + "</b></p>";
    }).catch(function (e) { $("#cmsBody").innerHTML = esc(e.message); });
  }
  function renderCategories() {
    var kinds = [["categories", "Kategoriyalar", LK.categories.map(function (c) { return { key: c.slug, name: c.name }; })],
      ["redBook", "Qizil Kitob toifalari (0–4)", LK.redBook.map(function (c) { return { key: c.code, name: c.name, desc: c.desc }; })],
      ["iucn", "IUCN kategoriyalari", LK.iucn.map(function (c) { return { key: c.code, name: c.name }; })],
      ["regions", "Hududlar (viloyatlar)", LK.regions.map(function (c) { return { key: c.slug, name: c.name }; })],
      ["articleCategories", "Maqola bo'limlari", LK.articleCategories.map(function (c) { return { key: c.slug, name: c.name }; })]];
    $("#cmsBody").innerHTML = kinds.map(function (k) {
      return "<h3 style='margin:22px 0 8px'>" + esc(k[1]) + '</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Kalit</th><th>UZ</th><th>RU</th><th>EN</th><th></th></tr></thead><tbody>' + k[2].map(function (c) {
        var inp = function (grp, l, v, ta) { return (ta ? '<textarea rows="2" ' : '<input type="text" ') + 'data-g="' + grp + '" data-l="' + l + '" style="width:100%;min-width:120px">' + (ta ? esc(v) + "</textarea>" : "").replace(/^$/, ""); };
        return '<tr data-kind="' + k[0] + '" data-key="' + esc(c.key) + '"><td>' + esc(c.key) + "</td>" + ["uz", "ru", "en"].map(function (l) { return "<td>" + '<input type="text" data-g="n" data-l="' + l + '" value="' + esc(c.name[l]) + '" style="width:100%;min-width:120px">' + (c.desc ? '<textarea rows="2" data-g="d" data-l="' + l + '" style="width:100%;margin-top:6px">' + esc(c.desc[l]) + "</textarea>" : "") + "</td>"; }).join("") + '<td><button type="button" class="btn-ghost admin-btn-sm" data-save>Saqlash</button></td></tr>';
      }).join("") + "</tbody></table></div>";
    }).join("") + "<p class='admin-msg'>Qizil Kitob (0–4) va IUCN ranglari/kodlari tizim tomonidan belgilangan; nom va tushuntirishlarni 3 tilda tahrirlash mumkin.</p>";
    $$("[data-save]").forEach(function (b) { b.addEventListener("click", function () { var tr = b.closest("tr"), names = {}, desc = {}; $$("[data-g=n]", tr).forEach(function (i) { names[i.dataset.l] = i.value; }); $$("[data-g=d]", tr).forEach(function (i) { desc[i.dataset.l] = i.value; }); var body = { names: names }; if ($$("[data-g=d]", tr).length) body.desc = desc; call("PUT", "/api/admin/lookups/" + tr.dataset.kind + "/" + encodeURIComponent(tr.dataset.key), body).then(function () { msg("Saqlandi ✓", true); }).catch(function (e) { msg(e.message); }); }); });
  }
  function renderDonations() {
    call("GET", "/api/admin/donations").then(function (d) {
      $("#cmsBody").innerHTML = "<p>Jami: <b>" + d.count + "</b> · To'langan: <b>" + d.paidCount + "</b> · Summa: <b>" + Number(d.totalPaid).toLocaleString("uz") + " so'm</b></p>" +
        '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Buyurtma</th><th>Summa</th><th>Holat</th><th>Yaratilgan</th><th>To\'langan</th></tr></thead><tbody>' + (d.results.length ? d.results.map(function (r) { return "<tr><td>" + esc(r.id) + "</td><td>" + esc(r.amount) + "</td><td>" + esc(r.status) + "</td><td>" + esc(String(r.created || "").slice(0, 19).replace("T", " ")) + "</td><td>" + esc(String(r.paid_at || "").slice(0, 19).replace("T", " ")) + "</td></tr>"; }).join("") : '<tr><td colspan="5">Hali xayriya yo\'q</td></tr>') + "</tbody></table></div>";
    }).catch(function (e) { $("#cmsBody").innerHTML = esc(e.message); });
  }
  function renderMedia() {
    $("#cmsBody").innerHTML = "<p>Yuklanmoqda…</p>";
    call("GET", "/api/admin/media").then(function (d) {
      $("#cmsBody").innerHTML = '<p><input type="file" id="mediaUp" accept="image/jpeg,image/png,image/webp,image/gif"></p><div class="gallery" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px">' + d.results.map(function (m) { return '<figure style="margin:0"><img src="' + esc(m.url) + '" alt="" loading="lazy" style="width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:8px"><figcaption style="font-size:11px;word-break:break-all">' + esc(m.name) + (m.uploaded ? ' <button type="button" class="btn-ghost admin-btn-sm admin-btn-danger" data-rm="' + esc(m.name) + '">×</button>' : "") + "</figcaption></figure>"; }).join("") + "</div>";
      $("#mediaUp").addEventListener("change", function () { var fd = new FormData(); fd.append("image", this.files[0]); fetch("/api/admin/upload-image", { method: "POST", body: fd }).then(function (r) { return r.json(); }).then(function (x) { if (!x.filename) throw new Error(x.error); msg("Yuklandi ✓", true); renderMedia(); }).catch(function (e) { msg(e.message); }); });
      $$("[data-rm]").forEach(function (b) { b.addEventListener("click", function () { if (confirm("O'chirilsinmi?")) call("DELETE", "/api/admin/media/" + encodeURIComponent(b.dataset.rm)).then(renderMedia).catch(function (e) { msg(e.message); }); }); });
    }).catch(function (e) { $("#cmsBody").innerHTML = esc(e.message); });
  }
  function renderAudit() {
    call("GET", "/api/admin/audit").then(function (d) { $("#cmsBody").innerHTML = '<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Vaqt</th><th>Kim</th><th>Amal</th><th>Obyekt</th></tr></thead><tbody>' + (d.results.length ? d.results.map(function (r) { return "<tr><td>" + esc(String(r.at).replace("T", " ").slice(0, 19)) + "</td><td>" + esc(r.actor) + "</td><td>" + esc(r.action) + "</td><td>" + esc(r.entity + " #" + r.entity_id) + "</td></tr>"; }).join("") : '<tr><td colspan="4">Yozuv yo\'q</td></tr>') + "</tbody></table></div>"; }).catch(function (e) { $("#cmsBody").innerHTML = esc(e.message); });
  }

  function renderAI() {
    $("#cmsBody").innerHTML = "<p>AI Researcher holati yuklanmoqda…</p>";
      Promise.all([call("GET", "/api/admin/ai/status"), call("GET", "/api/admin/ai/candidates?status=pending"), call("GET", "/api/admin/ai/notifications"), call("GET", "/api/admin/ai/runs?limit=10"), call("GET", "/api/admin/ai/activity?limit=30"), call("GET", "/api/admin/ai/analytics"), call("GET", "/api/admin/ai/articles?status=pending"), call("GET", "/api/admin/ai/article-runs?limit=10")])
      .then(function (all) {
        var s = all[0], candidates = all[1].results || [], notices = all[2].results || [], runs = all[3].results || [], logs = all[4].results || [], analytics = all[5], articleCandidates = all[6].results || [], articleRuns = all[7].results || [];
        var status = s.active ? "Ishlayapti · run #" + s.active.id : s.enabled ? "Yoqilgan" : "Vaqtincha to'xtatilgan";
          var stats = analytics.global, uzStats = analytics.uzbekistan;
          var rbStats = stats.red_book.map(function (x) { return x.code + ": " + x.count; }).join(" · ");
          var iucnStats = stats.iucn.map(function (x) { return x.code + ": " + x.count; }).join(" · ");
        var notificationsHtml = notices.length ? notices.map(function (n) { return '<tr><td>' + esc(String(n.created_at || "").replace("T", " ").slice(0, 19)) + '</td><td>' + esc(n.title) + '</td><td><a href="' + esc(n.source_url || "#") + '" target="_blank" rel="noopener noreferrer">Manba</a></td><td>' + (n.candidate_status === "pending" ? '<a href="#ai-candidate-' + n.candidate_id + '">Ko\'rib chiqish</a> · ' : "") + (n.is_read ? "Ko'rilgan" : '<button type="button" class="btn-ghost admin-btn-sm" data-notice-read="' + n.id + '">Ko\'rildi</button>') + '</td></tr>'; }).join("") : '<tr><td colspan="4">Bildirishnomalar yo\'q</td></tr>';
        var rows = candidates.length ? candidates.map(function (c) {
          var d = c.details || {};
          return '<article class="admin-card" id="ai-candidate-' + c.id + '" style="margin:12px 0"><h3>' + esc(d.common_name || d.common_name_en || c.scientific_name) + ' <small>— ' + esc(c.scientific_name) + '</small></h3>' +
            '<p><b>Turkum:</b> ' + esc(c.category) + ' · <b>Muhofaza maqomi:</b> ' + esc(c.conservation_status || "ko'rsatilmagan") + ' · <b>Topilgan sana:</b> ' + esc(c.discovery_date) + '</p>' +
            '<p>' + esc((d.verification_details && d.verification_details.summary) || "AI xulosasi mavjud emas") + '</p>' +
            '<p><b>Manbalar:</b> ' + (c.source_urls || []).map(function (u) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc(u) + '</a>'; }).join(" · ") + '</p>' +
            '<details><summary>Topilma ma\'lumotlarini ko\'rish / tahrirlash</summary><label class="field"><span>Candidate JSON</span><textarea rows="12" data-candidate-json="' + c.id + '">' + esc(JSON.stringify(d, null, 2)) + '</textarea></label><button type="button" class="btn-ghost admin-btn-sm" data-candidate-save="' + c.id + '">O\'zgarishni saqlash</button></details>' +
            '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px"><button type="button" class="btn-gold admin-btn-sm" data-candidate-action="approve" data-candidate="' + c.id + '">Tasdiqlash</button><button type="button" class="btn-ghost admin-btn-sm admin-btn-danger" data-candidate-action="reject" data-candidate="' + c.id + '">Rad etish</button><button type="button" class="btn-ghost admin-btn-sm" data-candidate-action="request_review" data-candidate="' + c.id + '">Qayta tekshirish</button><button type="button" class="btn-ghost admin-btn-sm" data-candidate-action="archive" data-candidate="' + c.id + '">Arxivlash</button></div></article>';
        }).join("") : '<p class="admin-msg">Tasdiq kutayotgan AI topilma yo\'q.</p>';
        var runRows = runs.length ? runs.map(function (r) { return '<tr><td>' + esc(r.id) + '</td><td>' + esc(r.status) + '</td><td>' + esc(r.trigger) + '</td><td>' + esc(r.scope) + '</td><td>' + esc(r.candidates_added) + '</td><td>' + esc(r.error || "—") + '</td></tr>'; }).join("") : '<tr><td colspan="6">Tadqiqot hali bajarilmagan</td></tr>';
        var articleRows = articleCandidates.length ? articleCandidates.map(function (a) {
          var title = a.title || {}, excerpt = a.excerpt || {}, content = a.content || {}, urls = Array.isArray(a.source_urls) ? a.source_urls : [];
          return '<article class="admin-card" id="ai-article-' + a.id + '" style="margin:12px 0"><h3>' + esc(title.uz || title.en) + '</h3><p><b>Bo\'lim:</b> ' + esc(a.category) + ' · <b>Voqea sanasi:</b> ' + esc(a.event_date || "aniqlanmagan") + '</p><p>' + esc(excerpt.uz || excerpt.en || (a.verification || {}).summary || "") + '</p>' +
            '<details><summary>Uch tildagi maqolani ko\'rish</summary><h4>O\'zbekcha</h4><p>' + esc(content.uz || "").replace(/\n/g, "<br>") + '</p><h4>Русский</h4><p>' + esc(content.ru || "").replace(/\n/g, "<br>") + '</p><h4>English</h4><p>' + esc(content.en || "").replace(/\n/g, "<br>") + '</p><p><b>Tekshiruv:</b> ' + esc((a.verification || {}).summary || "") + '</p></details>' +
            '<p><b>Google grounding manbalari:</b> ' + urls.map(function (u) { return '<a href="' + esc(u) + '" target="_blank" rel="noopener noreferrer">' + esc((a.source_titles || {})[u] || u) + '</a>'; }).join(" · ") + '</p>' +
            '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px"><button type="button" class="btn-gold admin-btn-sm" data-article-action="approve" data-article="' + a.id + '">Tasdiqlash va e\'lon qilish</button><button type="button" class="btn-ghost admin-btn-sm admin-btn-danger" data-article-action="reject" data-article="' + a.id + '">Rad etish</button></div></article>';
        }).join("") : '<p class="admin-msg">Tasdiq kutayotgan AI maqola/yangilik yo\'q.</p>';
        var articleRunRows = articleRuns.length ? articleRuns.map(function (r) { return '<tr><td>' + esc(r.id) + '</td><td>' + esc(r.status) + '</td><td>' + esc(r.started_at || "") + '</td><td>' + esc(r.articles_added || 0) + '</td><td>' + esc(r.error || "—") + '</td></tr>'; }).join("") : '<tr><td colspan="5">Maqola qidiruvi hali bajarilmagan</td></tr>';
          $("#cmsBody").innerHTML = '<div class="admin-grid">' +
          '<div class="admin-card" style="margin:0"><b>Researcher:</b> ' + esc(status) + '<br><b>Pending turlar:</b> ' + esc(s.pending_count) + '<br><b>Pending maqola/yangilik:</b> ' + esc(s.pending_article_count || 0) + '<br><b>O\'qilmagan bildirishnomalar:</b> ' + esc(s.unread_notifications) + '</div>' +
          '<div class="admin-card" style="margin:0"><button type="button" class="btn-ghost admin-btn-sm" id="aiToggle">' + (s.enabled ? "Avtomatik tadqiqotni to'xtatish" : "Avtomatik tadqiqotni yoqish") + '</button> <button type="button" class="btn-gold admin-btn-sm" data-research="global">Global tur qidiruvi</button> <button type="button" class="btn-gold admin-btn-sm" data-research="uzbekistan">O\'zbekiston tur qidiruvi</button> <button type="button" class="btn-gold admin-btn-sm" id="articleResearch">Kunlik yangilik/ilmiy maqola qidirish</button></div></div>' +
            '<div class="admin-card"><b>Public katalog:</b> ' + esc(stats.totals.species) + ' tur · hayvonlar ' + esc(stats.totals.animals) + ' · qushlar ' + esc(stats.totals.birds) + ' · baliqlar ' + esc(stats.totals.fish) + ' · o\'simliklar ' + esc(stats.totals.plants) + '<br><b>O\'zbekiston:</b> ' + esc(uzStats.totals.species) + ' · <b>Yangi:</b> bugun ' + esc(analytics.new_species.today) + ', 30 kunda ' + esc(analytics.new_species.last_30_days) + '<br><b>Qizil Kitob:</b> ' + esc(rbStats) + '<br><b>IUCN:</b> ' + esc(iucnStats) + '</div>' +
          '<h3>Admin AI chat</h3><form id="aiChatForm" class="admin-form"><label class="field"><span>Buyruq yoki savol (chat orqali tasdiqlash/rad etish cheklangan)</span><input id="aiChatInput" maxlength="500" required placeholder="Bugungi hisobotni tayyorla"></label><button type="submit" class="btn-gold">Yuborish</button></form><p id="aiChatAnswer" class="admin-msg" role="status"></p>' +
          '<h3>AI tayyorlagan yangiliklar va ilmiy maqolalar (admin tasdig\'i bilan)</h3>' + articleRows + '<h3>Maqola qidiruv tarixi</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>ID</th><th>Holat</th><th>Boshlangan</th><th>Taklif</th><th>Xato</th></tr></thead><tbody>' + articleRunRows + '</tbody></table></div>' +
          '<h3>Tasdiq kutayotgan turlar</h3>' + rows + '<h3>Bildirishnomalar</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Sana</th><th>Topilma</th><th>Manba</th><th>Holat</th></tr></thead><tbody>' + notificationsHtml + '</tbody></table></div>' +
          '<h3>Research runs</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>ID</th><th>Holat</th><th>Trigger</th><th>Scope</th><th>Yangi</th><th>Xato</th></tr></thead><tbody>' + runRows + '</tbody></table></div>';
            var logRows = logs.length ? logs.map(function (r) { var canRestore = r.previous_value && ((r.entity === "species_candidate" && r.action !== "approval_rolled_back" && r.previous_value.status !== "approved" && !r.previous_value.public_species_id) || (r.entity === "species" && r.action === "update" && r.previous_value.names && r.previous_value.text)); return '<tr><td>' + esc(String(r.created_at || "").replace("T", " ").slice(0, 19)) + '</td><td>' + esc(r.actor_type + ": " + r.actor) + '</td><td>' + esc(r.action) + '</td><td>' + esc(r.entity + " #" + r.entity_id) + '</td><td>' + (canRestore ? '<button type="button" class="btn-ghost admin-btn-sm" data-restore="' + r.id + '">Oldingi holatni tiklash</button>' : "—") + '</td></tr>'; }).join("") : '<tr><td colspan="5">Audit yozuvlari yo\'q</td></tr>';
            $("#cmsBody").innerHTML += '<h3>AI/Admin activity log</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Vaqt</th><th>Kim</th><th>Amal</th><th>Obyekt</th><th>Tiklash</th></tr></thead><tbody>' + logRows + '</tbody></table></div>';
        $("#aiToggle").addEventListener("click", function () { call("POST", "/api/admin/ai/control", { enabled: !s.enabled }).then(renderAI).catch(function (e) { msg(e.message); }); });
        $("#articleResearch").addEventListener("click", function (e) { e.currentTarget.disabled = true; call("POST", "/api/admin/ai/articles/research", { scope: "both" }).then(function (r) { msg(r.message, true); renderAI(); }).catch(function (err) { msg(err.message); e.currentTarget.disabled = false; }); });
        $$('[data-research]').forEach(function (b) { b.addEventListener("click", function () { b.disabled = true; call("POST", "/api/admin/ai/research", { scope: b.dataset.research }).then(function (r) { msg(r.message, true); renderAI(); }).catch(function (e) { msg(e.message); b.disabled = false; }); }); });
        $$('[data-article-action]').forEach(function (b) { b.addEventListener("click", function () { var action = b.dataset.articleAction, id = b.dataset.article; if (!confirm(action === "approve" ? "Maqolani ommaviy maqolalar sahifasida e'lon qilasizmi?" : "Maqola taklifini rad etasizmi?")) return; b.disabled = true; call("POST", "/api/admin/ai/articles/" + id + "/action", { action: action }).then(function () { msg(action === "approve" ? "Maqola tasdiqlandi va e'lon qilindi ✓" : "Taklif rad etildi ✓", true); renderAI(); }).catch(function (err) { msg(err.message); b.disabled = false; }); }); });
        // ---- HAYVON (candidate) TUGMALARI: Tasdiqlash / Rad etish / Qayta tekshirish / Arxivlash ----
        $$('[data-candidate-action]').forEach(function (b) {
          b.addEventListener("click", function () {
            var action = b.dataset.candidateAction, id = b.dataset.candidate;
            var texts = { approve: "Turni ommaviy katalogga qo'shasizmi?", reject: "Taklifni rad etasizmi?", request_review: "Qayta tekshiruvga yuborasizmi?", archive: "Arxivlaysizmi?" };
            if (!confirm(texts[action] || "Davom etasizmi?")) return;
            b.disabled = true;
            call("POST", "/api/admin/ai/candidates/" + id + "/action", { action: action })
              .then(function () { msg(action === "approve" ? "Tur tasdiqlandi va katalogga qo'shildi ✓" : "Amal bajarildi ✓", true); renderAI(); })
              .catch(function (err) { msg(err.message); b.disabled = false; });
          });
        });
        // ---- "O'zgarishni saqlash" tugmasi ----
        $$('[data-candidate-save]').forEach(function (b) {
          b.addEventListener("click", function () {
            var id = b.dataset.candidateSave, ta = $('[data-candidate-json="' + id + '"]'), details;
            try { details = JSON.parse(ta.value); } catch (e) { msg("JSON noto'g'ri: " + e.message); return; }
            b.disabled = true;
            call("PUT", "/api/admin/ai/candidates/" + id, { details: details })
              .then(function () { msg("O'zgarish saqlandi ✓", true); renderAI(); })
              .catch(function (err) { msg(err.message); b.disabled = false; });
          });
        });
        $$('[data-notice-read]').forEach(function (b) { b.addEventListener("click", function () { call("POST", "/api/admin/ai/notifications/" + b.dataset.noticeRead + "/read", {}).then(renderAI).catch(function (e) { msg(e.message); }); }); });
        $$('[data-restore]').forEach(function (b) { b.addEventListener("click", function () { if (!confirm("Oldingi saqlangan qiymatni tiklaysizmi?")) return; call("POST", "/api/admin/ai/activity/" + b.dataset.restore + "/restore", {}).then(function () { msg("Oldingi qiymat tiklandi va auditga yozildi ✓", true); renderAI(); }).catch(function (e) { msg(e.message); }); }); });
        $("#aiChatForm").addEventListener("submit", function (e) { e.preventDefault(); var input = $("#aiChatInput"), answer = $("#aiChatAnswer"); answer.textContent = "AI javob tayyorlamoqda…"; call("POST", "/api/admin/ai/chat", { message: input.value }).then(function (r) { answer.textContent = r.answer; if (r.candidates && r.candidates.length) answer.textContent += " " + r.candidates.map(function (c) { return "#" + c.id + " " + c.scientific_name; }).join(" · "); }).catch(function (e2) { answer.textContent = e2.message; }); });
      }).catch(function (e) { $("#cmsBody").innerHTML = '<p class="admin-msg admin-msg-error">' + esc(e.message) + '</p>'; });
  }

  var TABS = [["stats", "Statistika"], ["ai", "AI Researcher"], ["species", "Turlar"], ["areas", "Hududlar"], ["articles", "Maqolalar"], ["sources", "Manbalar"], ["categories", "Tarjimalar"], ["donations", "Xayriyalar"], ["media", "Media"], ["audit", "Audit"]];
  function show(t) { tab = t; $$ ("[data-t]").forEach(function (b) { b.classList.toggle("btn-gold", b.dataset.t === t); b.classList.toggle("btn-ghost", b.dataset.t !== t); }); var fns = { stats: renderStats, ai: renderAI, categories: renderCategories, donations: renderDonations, media: renderMedia, audit: renderAudit }; fns[t] ? fns[t]() : renderEntity(t); }
  function load(force) { return call("GET", "/api/admin/lookups").then(function (d) { LK = d; return d; }); }
  root.innerHTML = '<h2>Kontent boshqaruvi (CMS)</h2><div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:16px">' + TABS.map(function (t) { return '<button type="button" class="btn-ghost admin-btn-sm" data-t="' + t[0] + '">' + t[1] + "</button>"; }).join("") + '</div><p id="cmsMsg" class="admin-msg" role="status"></p><div id="cmsBody"></div>';
  $$("[data-t]").forEach(function (b) { b.addEventListener("click", function () { show(b.dataset.t); }); });
  load().then(function () { show("stats"); }).catch(function (e) { $("#cmsBody").innerHTML = '<p class="admin-msg admin-msg-error">' + esc(e.message) + "</p>"; });
})();