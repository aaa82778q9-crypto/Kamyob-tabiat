// Kamyob Tabiat — v7: yangi turlar uchun boyitilgan ma'lumot (ilmiy nom, oila, IUCN, O'zbekiston bayrog'i, davlat, manbalar).
// Ma'lumot db/enrichment-data.json da (generatsiya qilingan). Bu modul uni ikkala rejimda (PostgreSQL / lokal) bir xil qo'llaydi.
// Qoida: bu qatlam FAQAT bo'sh maydonlarni to'ldiradi — admin kiritgan/tahrirlagan qiymatlarni hech qachon bosib yozmaydi.
const fs = require("fs");
const path = require("path");

const DATA = JSON.parse(fs.readFileSync(path.join(__dirname, "enrichment-data.json"), "utf8"));
const ENRICH = {};
for (const [id, rec] of Object.entries(DATA.species)) ENRICH[Number(id)] = rec;
const UZ_IDS = Object.keys(ENRICH).map(Number).filter((id) => ENRICH[id].is_uzbekistan);
const RB_BASE_TITLE = "O'zbekiston Respublikasi Qizil kitobi";

function iucnSearchSource(sci) {
  const q = String(sci).split(/\s+/).slice(0, 2).join(" ");
  return { title: "IUCN Red List — " + q, organization: "IUCN", url: "https://www.iucnredlist.org/search?query=" + encodeURIComponent(q) + "&searchType=species", year: null, type: "iucn" };
}

// Tur uchun manba tavsiflari: [{ ...manba }] yoki { rbBase: true } (mavjud Qizil kitob yozuviga bog'lash uchun)
function sourcesFor(id) {
  const rec = ENRICH[id];
  if (!rec) return [];
  const out = [];
  for (const [kind, v] of rec.sources || []) {
    if (kind === "iucn") out.push(iucnSearchSource(v));
    else if (kind === "shared" && DATA.shared_sources[v]) out.push({ ...DATA.shared_sources[v] });
    else if (kind === "rb-base") out.push({ rbBase: true, title: RB_BASE_TITLE });
  }
  return out;
}

// Barcha kerakli manbalar (unikal URL bo'yicha) — katalogga qo'shish uchun
function allSources() {
  const seen = new Map();
  for (const id of Object.keys(ENRICH)) for (const s of sourcesFor(Number(id))) if (!s.rbBase && !seen.has(s.url)) seen.set(s.url, s);
  return [...seen.values()];
}

// Lokal rejim: species uchun "ext" yozuvi (admin qiymati ustun)
function extDefaults(id) {
  const r = ENRICH[id];
  if (!r) return {};
  const e = { scientific_name: r.scientific_name, synonyms: r.synonyms || [], subcategory: r.subcategory, iucn_code: r.iucn_code,
    is_uzbekistan: !!r.is_uzbekistan, country: r.country };
  if (r.red_book_code != null) e.red_book_code = r.red_book_code;
  if (r.red_book_ref) e.red_book_ref = r.red_book_ref;
  return e;
}

module.exports = { ENRICH, UZ_IDS, DATA, FIRST_ID: DATA.firstId, LAST_ID: DATA.lastId, sourcesFor, allSources, extDefaults, iucnSearchSource, RB_BASE_TITLE };
