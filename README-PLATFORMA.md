# Kamyob Tabiat — Raqamli Qizil Kitob platformasi (v6)

Mavjud dizayn, video cube, 3 til, Global/O'zbekiston, AI qidiruv, Leaflet, admin, PDF, PWA, compare va xayriya saqlangan.
Ustiga relyatsion baza, yangi REST API, katalog, tur profili, hududlar, maqolalar, statistika, ta'lim va CMS qo'shildi.

## Production holati

The code is not a live deployment or a completed sale package. Production startup requires PostgreSQL, a valid HTTPS `SITE_URL`, a unique `SESSION_SECRET` (at least 32 characters), Google OAuth credentials and valid admin credentials (at least 16 characters). Database or schema migration failures stop startup instead of silently switching to volatile storage. See `README.md` for the release checklist.

The catalog still needs owner/editor verification: conservation status, references, protected-area details, translations, and image-credit obligations. Add the appropriate privacy/terms notices, configure hosting/domain/TLS/backups, and test any enabled payment flow before release.

## Ishga tushirish
```
npm install
cp .env.example .env     # GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI, ADMIN_EMAIL/PASSWORD, DATABASE_URL, SITE_URL
npm start
```
- `DATABASE_URL` bo'lsa PostgreSQL ishlatiladi; server birinchi ishga tushishda `backend/db/schema.sql` va `backend/db/migrate.js` ni **additive** bajaradi (eski `species` jadvali o'chmaydi).
- Tuzilma: brauzer sahifalari va statik aktivlar `frontend/`da, server, API, DB migratsiyalari va worker'lar `backend/`da. `npm start` o'zgarmagan public URL'larni saqlaydi.
- `DATABASE_URL` bo'lmasa — lokal rejim: eski xotiradagi turlar + `data/content.json` (yangi kontent shu faylda saqlanadi).
- `sharp` (ixtiyoriy dependency) o'rnatilsa `/imgx/<fayl>?w=640` rasmlarni WebP/AVIF ga o'tkazib keshlaydi.

## Yangi sahifalar
`/species`, `/animals|birds|plants|underwater|fish|reptiles|amphibians|insects|fungi`, `/species/:slug`, `/map`, `/protected-areas[/:slug]`, `/articles[/:slug]`, `/statistics`, `/education`, `/favorites`, `/compare`, `/search`, `/sitemap.xml`, `/robots.txt`.

## REST API (hammasi `?lang=uz|ru|en`, sahifalash `?page=1&limit=20`)
`GET /api/species`, `/api/species/:id|slug`, `/api/species/search`, `/api/categories`, `/api/red-book`, `/api/regions`, `/api/sources`, `/api/protected-areas[/:id]`, `/api/articles[/:slug]`, `/api/statistics`, `/api/map/species`, `/api/map/areas`, `/api/search/all`, `/api/search/suggest`, `/api/compare?ids=`, `/api/favorites`, `/api/education/quiz|facts`, `POST /api/ai/ask`.
Admin (sessiya + CSRF): `POST|PUT|DELETE /api/admin/species|protected-areas|articles|sources`, `PUT /api/admin/categories/:slug`, `/api/admin/media`, `/api/admin/audit`, `/api/admin/statistics`, `/api/admin/import-csv`.
Xato formati hamma joyda bir xil: `{ "error": "...", "code": "...", "status": 400 }`.

## Ma'lumot halolligi
- Qizil Kitob (0–4) va IUCN **alohida** maydonlar. Migratsiya Qizil Kitob statuslarini o'ylab topmaydi; IUCN faqat eski matn IUCN atamasiga aynan mos kelganda (global turlar uchun) qo'yiladi.
- Ilmiy nomlar (`db/taxonomy.js`) — faqat nomenklatura. Populyatsiya, tahdid, muhofaza, manbalar admin/CSV orqali kiritiladi; bo'sh maydonlar saytda "ma'lumot kiritilmagan" deb ko'rsatiladi.
- Muhofaza hududlari faqat nom/tur/(aniq bo'lsa) viloyat bilan seed qilingan: maydon, yil, koordinata, tavsif — admin tomonidan manba bilan.
- AI faqat baza yozuvlari kontekstida javob beradi, bazada yo'q narsani to'qimaydi va yangi turni bazaga yozmaydi (eski `/api/search` AI-generatsiyasi `unverified` deb belgilanadi).
- Statistika bazadan hisoblanadi (30 soniyalik kesh, admin o'zgartirsa darhol tozalanadi).

## Xavfsizlik
HttpOnly + SameSite cookie, 24 soatlik sessiya, CSRF (HMAC token, `X-CSRF-Token`), CSP va boshqa sarlavhalar, parametrli SQL, kirish validatsiyasi, rasm turi magic-bytes bo'yicha, rate limit, audit log, scrypt parol xeshi (mavjud).

## Qo'shimcha (v6.1)
- Foydalanuvchilar, xayriyalar va sessiyalar PostgreSQL'ga o'tkazildi (`users`, `donations`, `sessions`); baza yo'q bo'lsa `data/*.json`. Eski JSON fayllar bazaga birinchi ishga tushishda avtomatik ko'chiriladi. Sessiya tokenlari faqat SHA-256 xeshda saqlanadi va server qayta ishga tushganda yo'qolmaydi.
- 61 ta boshlang'ich tur `backend/server.js` dan `backend/db/seed-species.json` ga chiqarildi (baza bo'sh bo'lsa shundan to'ldiriladi).
- Admin: "Tarjimalar" (kategoriya, Qizil Kitob nomi va tushuntirishi, IUCN, hududlar, maqola bo'limlari — 3 tilda) va "Xayriyalar" bo'limlari.
- Video: poster (`frontend/vidyo/posters/`), `frontend/js/media.js` — faqat ko'ringanda yuklanadi; mobil, "saqlash rejimi", sekin tarmoq va reduced-motion'da faqat poster.
- Statistika sahifasi va bosh sahifa raqamlari Global / O'zbekiston rejimiga mos.
- Eski kategoriya sahifalarida (animals/birds/...) bazadan jonli tur ro'yxati qo'shildi; eski compare paneli 4 tagacha tanlab, yangi taqqoslash jadvaliga olib boradi.
- Tuzatilgan eski xato: `rateLimit` hamma limiterlar uchun bitta hisoblagich ishlatardi — ko'p API so'rovdan keyin login ham bloklanardi.

## v6.2 (oxirgi bosqich)
- **CSP**: `script-src` da `'unsafe-inline'` olib tashlandi — har so'rovga yangi nonce; inline `onclick/onerror/onsubmit` yo'q. Faqat `style=""` atributlari (`style-src-attr`) ruxsat etilgan.
- **Sessiyalar**: PostgreSQL ulangan bo'lsa nusxalar orasida umumiy (kesh 60 soniyada bazadan qayta tekshiriladi) — bir nechta server nusxasi ishlatish mumkin.
- **Rasmlar**: `frontend/tools/optimize_images.py` oldindan WebP variantlarni (`frontend/img/opt/`) yaratadi — `sharp`siz ham `/imgx` WebP beradi; `sharp` bo'lsa AVIF/WebP/JPEG tanlanadi va keshlanadi (ikkala yo'l ham sinalgan).
- **Global rejim**: tur profilida "Xalqaro muhofaza" (CITES va h.k.) maydoni (admin/CSV), statistika va bosh sahifa rejimga mos; O'zbekiston rejimida bosh sahifada viloyatlar bloki.
- **Yorug' tema**: eski sahifalardagi yorug' temaning to'liqsiz kartalari/matnlari tuzatildi (kontrast WCAG AA).
- **PG spy testi** (`tests/pg-spy.test.js`): har bir SQL so'rovda `$N`/parametr/ustun soni va jadval-ustun nomlari `backend/db/schema.sql` bilan mosligi + `buildPg` xaritalash tekshiriladi.

## Hali ham qolgan cheklovlar (halol ro'yxat)
- PostgreSQL SQL **semantikasi** (JOIN, ON CONFLICT natijalari, tranzaksiyalar) real production bazasida ishga tushirib ko'rilmagan — spy test faqat JS↔SQL moslikni isbotlaydi.
- Haqiqiy Leaflet + xarita plitkalari va haqiqiy `pdfkit` bilan brauzerda sinalmagan (tarmoq/paket yo'q edi).
- Ma'lumot (Qizil Kitob statuslari, populyatsiya, tahdidlar, manbalar, maqolalar, hudud tavsiflari) bo'sh — o'ylab topilmagan, admin/CSV orqali kiritiladi.
- Asosiy 11 ta nav havolasi 1360px dan kichik ekranlarda hamburger menyuda.

## Testlar
`npm test` → static, PostgreSQL query-shape, and API integration tests. Install Chromium once with `npx playwright install chromium`, then `npm run test:browser` runs the browser + accessibility checks.
`tests/stubs/` — faqat test uchun express/pg/multer/pdfkit nusxalari (haqiqiy paketlar o'rnatilmagan muhitda). `tests/browser.test.js` — Playwright (Chromium) bilan UI testi.
**Muhim:** PostgreSQL SQL so'rovlari (`backend/db/schema.sql`, `backend/db/migrate.js`, `backend/platform/dataset.js` `buildPg`, `backend/platform/writes.js`) real PostgreSQL'da sinalmagan — birinchi ishga tushirishda terminaldagi "DB migratsiyasi" xabarini tekshiring.
