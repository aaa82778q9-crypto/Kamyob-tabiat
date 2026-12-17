# KAMYOB TABIAT - PRODUCTION SETUP REQUIRED

The codebase includes the application features, but this checkout is not yet a live production deployment or ready-to-sell service. Complete the production checklist below before handing it to a buyer or opening it to visitors.

## Funksiyalar

- O'zbekiston / Global rejimi
- Hayvonlar, qushlar, suv osti va o'simliklar katalogi
- 50 tagacha search natijasi
- OpenAI AI fallback search
- **Google Gemini AI fallback** — bepul (karta talab qilmaydi), Gemini kaliti sozlansa OpenAI o'rniga shu ishlatiladi
- **Mahalliy "aqlli qidiruv"** — hech qanday AI sozlanmagan bo'lsa ham, imlo xatolari va yaqin so'zlarni topadi (masalan "pnada" -> "panda"), hech qanday tashqi xizmat yoki to'lov kerak emas
- UZ / RU / EN til almashtirish
- yumshoq light/dark theme
- responsive chapdan ochiladigan burger
- 4 tomonli video kub
- PostgreSQL persistent database
- `/api/health` health check
- API rate limit va security headers
- login session cookie
- foydalanuvchilar uchun Google OAuth kirishi (Google tomonidan tasdiqlangan email; parol saytga berilmaydi)
- **Boshqaruv paneli** (`/admin.html`) — faqat `ADMIN_EMAIL` bilan kirgan foydalanuvchi uchun: tur qo'shish, tahrirlash, o'chirish
- **PWA** — sayt telefon/kompyuterga "ilova" sifatida o'rnatiladi, offline holatda ham asosiy qobiq ko'rinadi
- **SEO** — `robots.txt`, `sitemap.xml`, Open Graph teglar (faqat haqiqatan ochiq sahifalar uchun — pastdagi "Muhim" bo'limiga qarang)
- **Google Analytics 4 / Yandex Metrica** — `.env`ga ID kiritilsa avtomatik yoqiladi
- **Click to'lov tizimi** — to'liq integratsiya: Prepare/Complete webhooklari, MD5 imzo tekshiruvi, replay himoyasi; xayriyalar admin panelda ko'rinadi

## Windows'da ishga tushirish

1. Node.js 20.9+ o'rnating.
2. Papkada `.env.example` nusxasidan `.env` yarating.
3. Google Cloud Console'da quyidagi "Google orqali kirishni yoqish" bo'limini bajaring va `.env`dagi OAuth qiymatlarini kiriting.
4. Development uchun `NODE_ENV=development` qoldiring. Production uchun quyidagi checklist'ni bajaring.
5. `ISHGA_TUSHIRISH.bat` ni ishga tushiring va saytni `http://localhost:3000` orqali oching.

Yoki:

```bash
npm install
npm start
```

Sayt: `http://localhost:3000`

## Loyiha tuzilmasi

- `frontend/` — HTML sahifalar, CSS/JS, rasmlar, videolar va PWA fayllari.
- `backend/` — Express serveri, API/platforma modullari, PostgreSQL sxemasi/migratsiyalari va AI worker.
- `data/` — lokal rejimdagi foydalanuvchi sessiyalari va kontent; loyiha ildizida qoladi.
- `tests/` — backend, statik fayl va brauzer tekshiruvlari.

`npm start` `backend/server.js`ni ishga tushiradi; avvalgi `node server.js` buyrug'i uchun ildizda moslik entrypoint'i saqlangan. Frontend manzillari (`/css`, `/js`, `/img`, sahifa URL'lari va PWA endpointlari) o'zgarmagan. Development'da PostgreSQL tayyorlanishi `DATABASE_STARTUP_TIMEOUT_MS` (standart 120000 ms) ichida tugamasa, server lokal xotira rejimida ochiladi; `NODE_ENV=production` esa DB yoki migratsiya xatosida ishga tushishni rad etadi.

## Google orqali kirishni yoqish

Google login uchun oddiy API key emas, OAuth **Client ID** va **Client Secret** kerak. Kalitlarni frontendga kiritmang; ular faqat server o'qiydigan `.env` faylida qolishi kerak.

1. Google Cloud Console'da loyiha yarating yoki tanlang. **Google Auth Platform**'da branding/consent ma'lumotlarini to'ldiring; ilova **External** test rejimida bo'lsa, **Test users** ro'yxatiga login qilib ko'radigan Google hisoblarini qo'shing.
2. **Clients → Create client → Web application** tanlang. **Authorized redirect URIs** ga aynan `http://localhost:3000/auth/google/callback` qo'shing. Local OAuth uchun JavaScript origin kiritish shart emas.
3. Google bergan Client ID va Client Secret'ni `.env` ichidagi `GOOGLE_CLIENT_ID` va `GOOGLE_CLIENT_SECRET` ga qo'ying. `GOOGLE_REDIRECT_URI=http://localhost:3000/auth/google/callback` qiymatini o'zgartirmang.
4. Saqlab, serverni qayta ishga tushiring; brauzerda `http://localhost:3000` ni ochib **Google orqali kirish** tugmasini bosing. Server ishga tushganda konsolda `Google OAuth: configured` yozuvi ko'rinishi kerak.

Production domeniga chiqqanda Google Console'da `https://SIZNING-DOMEN/auth/google/callback` redirect URI'ni alohida qo'shing va hosting secret sozlamalarida `GOOGLE_REDIRECT_URI` ni xuddi shu HTTPS manzilga almashtiring. Google Console'dagi URI, `.env` qiymati va foydalanuvchi kirayotgan domen bir-biriga mos bo'lishi shart.

Muammo bo'lsa:
- `Google OAuth: NOT configured` — Client ID, Client Secret yoki callback URI bo'sh/noto'g'ri; `.env`ni saqlang va serverni qayta ishga tushiring.
- `redirect_uri_mismatch` — Google Console'dagi callback URI'ni har bir belgigacha aynan moslang; `localhost` va `127.0.0.1` farqli manzillar.
- `access_blocked`/test mode — kiradigan Google hisobini OAuth consent sahifasidagi **Test users** ro'yxatiga qo'shing yoki ilovani ommaga ochish uchun kerakli tasdiqlashlardan o'ting.
- Callback'dan keyin kirish ishlamasa, server terminalidagi `Google OAuth callback failed` xabarini tekshiring; Client Secret'ni hech kimga yubormang.

## Production launch checklist

The server refuses production startup unless the persistent database, HTTPS site URL, session secret, Google OAuth client and a server-side administrator allowlist/account are configured. If the optional password fallback is enabled, its password must be strong. It also refuses to use in-memory storage if the database or schema migration fails.

Before sale or public launch:

1. Provision PostgreSQL and verify automated backups and a restore.
2. Create a Google OAuth Web application client. Add `https://YOUR_DOMAIN/auth/google/callback` as an authorized redirect URI, then set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` in the hosting provider's secret store. For local development, add `http://localhost:3000/auth/google/callback` as a separate authorized redirect URI and use that exact value locally.
3. Set `NODE_ENV=production`, `DATABASE_URL`, `SITE_URL` (HTTPS), `SESSION_SECRET` (at least 32 random characters), and `ADMIN_EMAIL` or `ADMIN_EMAILS` for Google-authenticated admins. If enabling password fallback, use a unique password of at least 16 characters. Never deploy `.env`.
4. Configure the production domain, TLS certificate, reverse proxy and monitoring.
5. Public catalog access is selected (`PUBLIC_SITE=1`); the admin panel still requires administrator authentication. Verify this policy on the live deployment.
6. Have the content owner verify conservation statuses, species information, references and translations. Only 81 of 131 image assets currently have source/license entries; provenance and usage rights for the other 50 need to be established before sale.
7. If Click donations are enabled, complete merchant sandbox/acceptance tests; otherwise leave donation checkout disabled.
8. Privacy/terms pages are not present yet: publish owner- and jurisdiction-reviewed notices, then test account/data handling on the live service.
9. Configure the AI Researcher as a separate Render Cron Job only after PostgreSQL migration succeeds. Its daily schedule is `0 2 * * *` UTC (07:00 Asia/Tashkent); detailed environment and verification steps are in [AI-ADMIN-SETUP.md](AI-ADMIN-SETUP.md).

This workspace has not been connected to the buyer's domain, hosting, or production database; code tests alone cannot establish that the service is ready to sell.

PostgreSQL:
```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
```

Google Gemini (tavsiya etiladi — bepul, https://aistudio.google.com/apikey dan olinadi):
```env
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-3.1-flash-lite
```

OpenAI (ixtiyoriy, pullik — Gemini kaliti bo'lmasa ishlatiladi):
```env
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-4o-mini
```

Set the remaining required values from `.env.example`; production HTTPS and a stable `SESSION_SECRET` are required.

## API

**Qidiruv tartibi** (`/api/search`): 1) bazadagi aniq mos kelish → 2) mahalliy "aqlli qidiruv" (bepul, imlo xatolarini topadi) → 3) AI (`.env`dagi `AI_PROVIDER` qaysi ekaniga qarab — standart holatda Gemini) → 4) hech narsa topilmadi.

## AI provayderi

`.env`dagi `AI_PROVIDER` orqali tanlanadi:
- **`gemini`** (standart, tavsiya etiladi) — bepul, https://aistudio.google.com/apikey dan kalit olinadi, real hostingda muammosiz ishlaydi.
- **`ollama`** — butunlay bepul va mahalliy, lekin kompyuteringizda (yoki serveringizda) doim ishlab turishi kerak. Batafsili: `OLLAMA_SETUP.md`. Oddiy hostingga (Render/Railway) mos emas — faqat o'zingiz boshqaradigan, doim yoniq turadigan serverga mos.
- **`openai`** — pullik, karta talab qiladi.

## AI Researcher (Admin)

Admin paneldagi **AI Researcher** tabida grounded topilmalarni ko'rish, tahrirlash, tasdiqlash/rad etish, statistika va activity logni tekshirish mumkin. Bu funksiya PostgreSQL va Gemini Search grounding talab qiladi; yangi topilmalar tasdiqlanmaguncha public katalogga chiqmaydi. Kunlik schedule doimiy server timeri emas, Render Cron Job orqali ishlaydi. Sozlash va cheklovlar: [AI-ADMIN-SETUP.md](AI-ADMIN-SETUP.md).

- `GET /api/health`
- `GET /api/species?lang=uz`
- `GET /api/species/:id?lang=uz`
- `GET /api/species/:id/pdf?lang=uz` — PDF fakt-varag'ini yuklab beradi
- `GET /api/home/animals?region=uzbekistan&lang=uz`
- `GET /api/search?q=leopard&lang=uz&limit=50`
- `GET /auth/google` — Google OAuth orqali foydalanuvchini tasdiqlaydi; `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` sozlangan bo'lishi kerak.
- `POST /api/auth/login` — faqat admin uchun eski zaxira kirish; oddiy foydalanuvchi parollari avtomatik ro'yxatga olinmaydi.
- `POST /api/auth/logout`
- `GET /api/admin/species`, `POST /api/admin/species`, `PUT /api/admin/species/:id`, `DELETE /api/admin/species/:id` — faqat `ADMIN_EMAIL` bilan kirilganda ishlaydi (403 aks holda)
- `POST /api/admin/upload-image` — rasm yuklash (faqat admin)
- `GET /api/admin/import-template`, `POST /api/admin/import-csv` — ommaviy import (faqat admin)
- `GET /api/config/public` — GA/Yandex ID va xayriya tugmasi holatini frontendga beradi
- `GET /api/donate/click?amount=10000` — foydalanuvchini Click to'lov sahifasiga yo'naltiradi (sozlanmagan bo'lsa 503)
- `POST /api/click/prepare` — Click Shop API, 1-bosqich (imzo tekshiriladi)
- `POST /api/click/complete` — Click Shop API, 2-bosqich (to'lov tasdiqlanadi)
- `GET /api/admin/donations` — xayriyalar ro'yxati va jami summa (faqat admin)
- `/api/admin/ai/*` — AI researcher holati, private candidate review, analytics, notifications, activity/restore va chat (faqat server tomonda admin ruxsati bilan)

## Boshqaruv paneli

`/admin.html` — serverdagi `ADMIN_EMAIL`, `ADMIN_EMAILS` allowlist yoki `ADMIN_ACCOUNTS` admin login bilan tasdiqlangan foydalanuvchiga ochiq (boshqa hamma uchun avtomatik qaytariladi). Bu yerdan:
- Yangi tur qo'shish (UZ majburiy, RU/EN ixtiyoriy), joylashuv (xarita uchun lat/lng) kiritish
- Mavjud turni tahrirlash, o'chirish
- Rasmni to'g'ridan-to'g'ri kompyuterdan yuklash (JPG/PNG/WEBP/GIF, 5MB gacha)
- Excel/CSV orqali ko'plab turni birdaniga qo'shish yoki yangilash (namuna fayl tugmasi bilan)
- Kelib tushgan xayriyalarni ko'rish (agar Click ulangan bo'lsa)
- AI Researcher topilmalarini ko'rib chiqish va Admin tasdig'i bilan katalogga chiqarish

Bir nechta Google admin uchun `.env`da vergul-separated `ADMIN_EMAILS=email1@example.uz,email2@example.uz` belgilang. Password fallback uchun `ADMIN_ACCOUNTS=email1:parol1,email2:parol2` ishlaydi.

## Qo'shimcha funksiyalar

- **Turlarni solishtirish** — har bir tur kartasida "Solishtirish" belgisini bosib, 2 tagacha turni tanlab, yonma-yon taqqoslash mumkin
- **Interaktiv xarita** (bosh sahifada) — barcha turlarning geografik joylashuvi Leaflet + OpenStreetMap orqali ko'rsatiladi (bepul, API kalit shart emas)
- **PDF fakt-varag'i** — "Batafsil" panelida "PDF yuklab olish" tugmasi orqali har bir tur haqida chop etish uchun tayyor hujjat yuklab olinadi (UZ/RU/EN, kirill harflari to'g'ri chiqadi)

## To'lov (Click) integratsiyasi

Click Shop API to'liq ulangan: `Prepare` (action=0) va `Complete` (action=1) bosqichlari, MD5 imzo tekshiruvi, takroriy to'lovdan (replay) himoya, summa mosligini tekshirish.

**Sozlash:**
1. `.env` faylida `CLICK_MERCHANT_ID`, `CLICK_SERVICE_ID`, `CLICK_SECRET_KEY` ni to'ldiring (uchalasi ham bo'lmasa xayriya tugmasi ko'rinmaydi).
2. Click kabinetida (merchant.click.uz) quyidagi manzillarni ko'rsating:
   - Prepare URL: `https://SIZNING-DOMEN/api/click/prepare`
   - Complete URL: `https://SIZNING-DOMEN/api/click/complete`
3. Click webhooklari HTTPS talab qiladi — saytni albatta SSL bilan joylashtiring.

Kelib tushgan xayriyalar boshqaruv panelida (`/admin.html`) ko'rinadi.

Production donations are stored in PostgreSQL. JSON files under `data/` are local-development fallbacks, not a production persistence or backup strategy.

## Foydalanuvchilar ro'yxati

With PostgreSQL configured, visitor accounts and sessions are stored in the database. JSON files under `data/` are only for local development; production startup does not permit that fallback. Admin credentials are configured separately through environment variables.

## Muhim

- `.env` faylini GitHub yoki mijozga ochiq repositoryga joylamang.
- API keyni frontend JS ichiga qo'ymang.
- AI faqat kamyob/yo'qolib borayotgan o'simliklar, hayvonlar, qushlar va suv osti hayvonlari mavzusida ishlaydi.
- PostgreSQL local development uchun ixtiyoriy, production uchun majburiy. Production database/schema initialization xatosida server start olmaydi; runtime database xatosi `/api/health` orqali `503` qaytaradi.
- Login va indexing holati `PUBLIC_SITE` qiymatiga bog'liq; deploymentdan oldin tanlangan access policy'ni tekshiring.
- `manifest.json`, `sitemap.xml`, `robots.txt` ichidagi `https://kamyobtabiat.uz` manzilini haqiqiy domeningizga almashtiring.
- Xarita (Leaflet) va uning ma'lumotlari `unpkg.com` orqali yuklanadi — internet ulanishi kerak. Xaritaning to'liq brauzerda ko'rinishi test muhitida tekshirib bo'lmadi (sinov vositalari chinakam brauzer render qilishini qo'llab-quvvatlamaydi); kod rasmiy Leaflet hujjatlariga muvofiq yozilgan va API ma'lumotlari (turlar joylashuvi) sinovdan o'tgan.
