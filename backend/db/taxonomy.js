// Ilmiy (lotin) nomlar — keng tarqalgan taksonomik faktlar (tur id -> ilmiy nom, sinonimlar).
// Bu yerda populyatsiya, holat yoki boshqa taxminiy ma'lumot YO'Q — faqat nomenklatura.
const TAXONOMY = {
  1: ["Rafflesia arnoldii"], 2: ["Dendrophylax lindenii"], 3: ["Amorphophallus titanum"], 4: ["Strongylodon macrobotrys"],
  5: ["Panthera uncia", ["Uncia uncia", "irbis", "barys"]], 6: ["Panthera tigris altaica", ["Ussuri tiger", "Siberian tiger"]],
  7: ["Diceros bicornis"], 8: ["Ailuropoda melanoleuca"], 9: ["Phocoena sinus"], 10: ["Caretta caretta"],
  11: ["Carcharodon carcharias"], 12: ["Trichechus manatus"], 13: ["Gymnogyps californianus"], 14: ["Pithecophaga jefferyi"],
  15: ["Leptoptilos dubius"], 16: ["Strigops habroptilus"], 17: ["Wollemia nobilis"], 18: ["Franklinia alatamaha"],
  19: ["Dionaea muscipula"], 20: ["Welwitschia mirabilis"], 21: ["Adansonia grandidieri"], 22: ["Encephalartos woodii"],
  23: ["Nepenthes attenboroughii"], 24: ["Jubaea chilensis"], 25: ["Abies beshanzuensis"], 26: ["Rhinoceros sondaicus"],
  27: ["Panthera pardus orientalis"], 28: ["Gorilla gorilla diehli"], 29: ["Pseudoryx nghetinhensis"],
  30: ["Elephas maximus sumatranus"], 31: ["Lynx pardinus"], 32: ["Manis javanica"], 33: ["Ailurus fulgens"],
  34: ["Gorilla beringei beringei"], 35: ["Eretmochelys imbricata"], 36: ["Balaenoptera musculus"],
  37: ["Eubalaena glacialis"], 38: ["Mobula birostris"], 39: ["Anguilla anguilla"], 40: ["Epinephelus striatus"],
  41: ["Cheilinus undulatus"], 42: ["Dugong dugon"], 43: ["Cyanopsitta spixii"], 44: ["Apteryx mantelli"],
  45: ["Grus americana"], 46: ["Ardeotis nigriceps"], 47: ["Anthochaera phrygia"], 48: ["Leucopsar rothschildi"],
  49: ["Harpia harpyja"], 50: ["Bubo scandiacus"], 51: ["Cervus elaphus bactrianus"], 52: ["Gazella subgutturosa"],
  53: ["Falco cherrug"], 54: ["Tetrax tetrax"], 55: ["Pseudoscaphirhynchus kaufmanni"], 56: ["Pseudoscaphirhynchus hermanni"],
  57: ["Tulipa spp."], 58: ["Juniperus seravschanica"], 59: ["Ovis ammon"], 60: ["Ciconia nigra"], 61: ["Salmo trutta oxianus"]
};

// Faqat IUCN atamasi bilan AYNAN mos keladigan eski matnli status IUCN kodiga o'tkaziladi.
// Boshqa matnlar (masalan "Threatened") o'zgartirilmaydi — ma'lumot o'ylab topilmaydi.
const LEGACY_IUCN = {
  "critically endangered": "CR", "endangered": "EN", "vulnerable": "VU", "near threatened": "NT",
  "extinct in the wild": "EW", "extinct": "EX", "least concern": "LC", "data deficient": "DD"
};
// O'zbekiston turlari (51–61) uchun eski status matni global IUCN emas, mahalliy baho bo'lishi mumkin — o'tkazilmaydi.
const UZ_LEGACY_IDS = [5, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61];

function legacyIucn(id, statusEn) {
  if (id >= 51 && id <= 61) return null;
  return LEGACY_IUCN[String(statusEn || "").trim().toLowerCase()] || null;
}

// Haqiqiy tashkilotlar (manba katalogi). Turlarga AVTOMATIK bog'lanmaydi — admin aniq tur bilan bog'laydi.
const BASE_SOURCES = [
  { title: "The IUCN Red List of Threatened Species", organization: "IUCN", url: "https://www.iucnredlist.org", year: null, type: "iucn" },
  { title: "O'zbekiston Respublikasi Qizil kitobi", organization: "O'zbekiston Respublikasi Ekologiya vazirligi", url: "", year: null, type: "red_book" }
];

// Muhofaza etiladigan hududlar — faqat nom, tur va (aniq bo'lsa) viloyat. Maydon, yil, koordinata admin tomonidan manba bilan kiritiladi.
const BASE_AREAS = [
  { slug: "zarafshan-qoriqxonasi", type: "state_reserve", region: "samarqand", uz: "Zarafshon davlat qo'riqxonasi", ru: "Зарафшанский государственный заповедник", en: "Zarafshan State Reserve" },
  { slug: "hisor-qoriqxonasi", type: "state_reserve", region: "qashqadaryo", uz: "Hisor davlat qo'riqxonasi", ru: "Гиссарский государственный заповедник", en: "Hissar State Reserve" },
  { slug: "surxon-qoriqxonasi", type: "state_reserve", region: "surxondaryo", uz: "Surxon davlat qo'riqxonasi", ru: "Сурхандарьинский государственный заповедник", en: "Surkhan State Reserve" },
  { slug: "qizilqum-qoriqxonasi", type: "state_reserve", region: null, uz: "Qizilqum davlat qo'riqxonasi", ru: "Кызылкумский государственный заповедник", en: "Kyzylkum State Reserve" },
  { slug: "nurota-qoriqxonasi", type: "state_reserve", region: null, uz: "Nurota davlat qo'riqxonasi", ru: "Нуратинский государственный заповедник", en: "Nurata State Reserve" },
  { slug: "badoy-toqay-qoriqxonasi", type: "state_reserve", region: "qoraqalpogiston", uz: "Boday-To'qay davlat qo'riqxonasi", ru: "Бадай-Тугайский государственный заповедник", en: "Badai-Tugai State Reserve" },
  { slug: "chotqol-biosfera-rezervati", type: "biosphere_reserve", region: "toshkent-viloyati", uz: "Chotqol biosfera qo'riqxonasi", ru: "Чаткальский биосферный заповедник", en: "Chatkal Biosphere Reserve" },
  { slug: "ugom-chotqol-milliy-bogi", type: "national_park", region: "toshkent-viloyati", uz: "Ugom-Chotqol milliy tabiat bog'i", ru: "Угам-Чаткальский национальный природный парк", en: "Ugam-Chatkal National Nature Park" },
  { slug: "zomin-milliy-bogi", type: "national_park", region: "jizzax", uz: "Zomin milliy tabiat bog'i", ru: "Зааминский национальный парк", en: "Zaamin National Park" },
  { slug: "quyi-amudaryo-biosfera-rezervati", type: "biosphere_reserve", region: null, uz: "Quyi Amudaryo biosfera rezervati", ru: "Нижнеамударьинский биосферный резерват", en: "Lower Amudarya Biosphere Reserve" }
];

module.exports = { TAXONOMY, UZ_LEGACY_IDS, legacyIucn, BASE_SOURCES, BASE_AREAS };
