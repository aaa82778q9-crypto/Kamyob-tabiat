# AI Researcher va Admin Approval — sozlash

## Ishlash tartibi

- Gemini Google Search grounding bilan manba qidiradi. Faqat grounding natijasidagi, allowlistdagi HTTPS ilmiy/ekologik manbaga bog'langan yozuvlar nomzod sifatida olinadi. Ilmiy nomlar normallashtiriladi; ochiq katalog va oldingi candidate'lar bilan takroriy yozuvlar tekshiriladi.
- Topilmalar `species_candidates` jadvalida `pending` holatda turadi. Bu jadval `species`, katalog dataset'i, qidiruv indeksi va public API'ga qo'shilmagan.
- Kunlik worker Google Search grounding bilan so'nggi 7 kun ichidagi ekologiya, bioxilma-xillik, muhofaza va ilmiy yangiliklardan ko'pi bilan 3 ta uch tilli maqola draft tayyorlaydi. Faqat grounding natijasidagi ishonchli HTTPS manbalarga tayangan, takrorlanmagan draftlar `ai_article_candidates`da `pending` bo'lib turadi; manbalar va tekshiruv xulosasi admin panelda ko'rinadi.
- Maqola draftlari avtomatik e'lon qilinmaydi. Faqat asosiy `ADMIN_EMAIL` egasi tasdiqlasa, maqola mavjud public `articles`/`article_translations` tizimiga e'lon qilingan yozuv sifatida qo'shiladi; rad etilsa public sahifaga chiqmaydi. Amallar `ai_article_approvals` va `activity_logs`ga yoziladi.
- Admin paneldagi **AI Researcher** tabida manbalar, Gemini xulosasi va candidate ma'lumotini ko'rish/tahrirlash mumkin. Faqat Adminning **Tasdiqlash** amali mavjud `species` yozuvini yaratadi; public katalog, qidiruv va statistika mavjud dataset yo'li orqali yangilanadi.
- Rad etilgan candidate yangi grounded manba bo'lmasa qayta taklif qilinmaydi. Yangi manba topilsa `pending`ga qaytadi. Chat faqat candidate ko'rish, hisobot/statistika va tadqiqot ishga tushirish amallariga ruxsat beradi; tasdiqlash/rad etish chat orqali bajarilmaydi.
- Admin va AI harakatlari `activity_logs`, `admin_approvals`, `ai_research_runs` hamda mavjud `audit_logs`ga yoziladi. Candidate tahriri/rad etish/arxivlash, mavjud public tur tahriri va approval snapshotdan tiklanadi; tiklash faqat yozuv keyin yana o'zgarmagan bo'lsa ishlaydi. Approval rollback turi DELETE qilmaydi: `is_public=false` qilib yashiradi, candidate'ni `pending`ga qaytaradi va keyingi tasdiqda o'sha species qatoridan foydalanadi.
- Notificationlar admin panelda saqlanadi. Ixtiyoriy Telegram (`TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID`), Resend email (`RESEND_API_KEY`) va Eskiz SMS (`ESKIZ_EMAIL`/`ESKIZ_PASSWORD`) xabarlari yuborilishi mumkin; SMS uchun Eskiz hisobida ruxsat va yuboruvchi nomi talab qilinadi.

## Yangi environment sozlamalari

| O'zgaruvchi | Talab | Izoh |
|---|---|---|
| `ADMIN_EMAIL` / `ADMIN_EMAILS` | Tavsiya etiladi | Mavjud `ADMIN_EMAIL` bitta Google OAuth adminini belgilaydi; ko'p admin uchun `ADMIN_EMAILS` vergul-separated allowlist. Masalan `admin@example.uz,reviewer@example.uz`. Bu allowlist oddiy user tomonidan o'zgartirilmaydi; admin email o'z Google akkaunti bilan login qiladi. |
| `GEMINI_RESEARCH_MODEL` | Ixtiyoriy | Research worker modeli; standart `gemini-3.1-flash-lite`. Mavjud `GEMINI_MODEL` bo'sh bo'lsa fallback sifatida ishlatiladi. |
| `AI_RESEARCH_SCOPE` | Cron uchun ixtiyoriy | Standart `both`: avval `uzbekistan`, keyin `global` tur tadqiqoti. Xarajat/limitni boshqarish uchun `global` yoki `uzbekistan` qilib cheklash mumkin. |
| `AI_ARTICLE_RESEARCH_SCOPE` | Ixtiyoriy | Kunlik maqola qidiruvi; standart `both`, muqobil qiymatlar `global` yoki `uzbekistan`. |
| `AI_RESEARCH_TIMEOUT_MS` | Ixtiyoriy | Gemini so'rovi timeout'i millisekundda; standart 90000. |

`DATABASE_URL` va `GEMINI_API_KEY` ham kerak. Kalitlarni Render Environment ichida saqlang, browser/client kodiga kiritmang. Production'da Google OAuth ham mavjud sozlamalar (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`) bilan ishlashi kerak. `ADMIN_EMAILS`ga kiritilgan email Google orqali login qilishi lozim. Mavjud `ADMIN_EMAIL`/`ADMIN_PASSWORD` va `ADMIN_ACCOUNTS` admin loginlari saqlanib qolgan.

## PostgreSQL migration

Web service server ishga tushganda mavjud `backend/db/migrate.js` migratsiyasidan so'ng additive `backend/db/migrations/002_ai_admin.sql`ni qo'llaydi. Jadvallar idempotent `CREATE TABLE IF NOT EXISTS` va `ON CONFLICT` bilan yaratiladi; mavjud tur ma'lumotlari o'chirilmaydi.

Render Cron Job'ni yoqishdan oldin web service'ni shu PostgreSQL bilan kamida bir marta ishga tushiring va logda DB migratsiyasi muvaffaqiyatli ekanini tekshiring. `backend/scripts/run-ai-research.js` migratsiya yo'qligida xavfsiz xato berib, ma'lumot bazasini o'zgartirmaydi.

## Render Cron Job

Alohida **Cron Job** yarating (web service ichida `setInterval` ishlatilmaydi; shu sabab web server doimiy ishlashi jadvalning o'zi uchun shart emas):

- **Root Directory:** repo/project root
- **Build Command:** `npm install` (yoki web service bilan bir xil build)
- **Command:** `node backend/scripts/run-ai-research.js`
- **Schedule:** `0 2 * * *`
- **Timezone:** Render cron jadvali UTC bo'yicha. O'zbekiston `Asia/Tashkent` UTC+5 bo'lgani uchun `02:00 UTC` = har kuni `07:00 Asia/Tashkent`.
- **Environment:** web service'dagi aynan bir xil `DATABASE_URL`, `GEMINI_API_KEY`, `GEMINI_RESEARCH_MODEL` (yoki `GEMINI_MODEL`), va ixtiyoriy `AI_RESEARCH_SCOPE=both`, `AI_RESEARCH_TIMEOUT_MS`.

Cron'ni birinchi marta ishga tushirib job logini tekshiring: standart holatda har kuni ikki scope tur tadqiqoti va bitta maqola/yangilik tadqiqoti bajariladi. Maqola natijalari faqat admin tasdiqlagandan keyin saytda e'lon qilinadi. Researcher pauzada yoki parallel run mavjud bo'lsa sabab bilan `started:false` qaytadi. Gemini quota/rate-limit xatolari tegishli run tarixida `failed` bo'lib yoziladi; quota to'ldirilmaguncha yangi draft chiqmasligi mumkin.

## Tekshiruv va ma'lum chegaralar

`npm test` migration strukturasi, Node sintaksisi, evidence allowlist/normalizatsiya, buyruq intentlari hamda mavjud API'da admin bo'lmagan foydalanuvchining AI endpointiga kira olmasligini tekshiradi. Mavjud PostgreSQL spy testi SQL parametr shaklini qamraydi, ammo real PostgreSQL serverning tranzaksiya/JSONB semantikasini isbotlamaydi. Live Gemini Search va Render Cron uchun haqiqiy kalit/hosting kerak; bu muhitda ular ishga tushirilmagan. Birinchi deployda staging PostgreSQL'da migratsiya, bir marta research run va approve/reject oqimini alohida sinang.
