# Mahalliy AI (Ollama) — bepul, pulsiz qidiruv

Bu sayt endi standart holatda **Ollama** orqali ishlaydi — bu sizning
kompyuteringizda ishlaydigan bepul AI. Hech qanday API kalit, hech qanday
oylik to'lov kerak emas. Faqat bir marta o'rnatasiz.

## 1-qadam: Ollama'ni o'rnatish

1. https://ollama.com/download saytiga kiring
2. Windows yoki Mac uchun mos versiyani yuklab oling
3. O'rnatuvchini ishga tushiring (oddiy "Next, Next, Finish")
4. O'rnatilgach, Ollama fonda avtomatik ishlab turadi (tray/menu bar'da belgisini ko'rasiz)

## 2-qadam: AI modelini yuklab olish

Terminal (Mac) yoki Command Prompt / PowerShell (Windows) oching va shuni yozing:

```bash
ollama pull llama3.2:3b
```

Bu ~2 GB hajmdagi modelni yuklaydi (bir necha daqiqa vaqt oladi, internetga bog'liq).
16 GB RAM uchun bu model tez va yaxshi ishlaydi.

**Tekshirish** — model to'g'ri ishlashini ko'rish uchun:
```bash
ollama run llama3.2:3b
```
Biror savol yozib ko'ring, javob kelsa — hammasi joyida. `/bye` deb yozib chiqing.

## 3-qadam: Saytni ishga tushirish

`.env` faylida quyidagi qatorlar borligiga ishonch hosil qiling (allaqachon qo'yilgan):
```
AI_PROVIDER=ollama
OLLAMA_URL=http://127.0.0.1:11434
OLLAMA_MODEL=llama3.2:3b
```

Keyin oddiy tartibda serverni ishga tushiring:
```bash
npm install
node server.js
```

Terminalda shunday yozuv ko'rinishi kerak:
```
AI: Ollama - mahalliy, model: llama3.2:3b (http://127.0.0.1:11434)
```

## Qanday tekshirish AI ishlayaptimi?

Brauzerda oching: `http://localhost:3000/api/health`

Agar `"ai": "ollama-running (llama3.2:3b)"` deb chiqsa — hammasi tayyor.
Agar `"ollama-not-running"` chiqsa — Ollama dasturi ishlamayapti, uni oching.

## Muhim eslatmalar

- **Ollama doim fonda ishlab turishi kerak** — kompyuterni yoqqanda saytni
  ishlatmoqchi bo'lsangiz, Ollama ham ishga tushgan bo'lishi kerak
  (odatda kompyuter yoqilganda avtomatik ishga tushadi).
- **Javob biroz sekinroq** bo'lishi mumkin (2-15 soniya), chunki bu
  kompyuteringizning o'zi hisoblayapti, tezkor internet server emas.
- **Sifatni oshirish** kerak bo'lsa (RAM yetsa), kattaroq modelga o'ting:
  ```bash
  ollama pull qwen2.5:7b
  ```
  va `.env`da `OLLAMA_MODEL=qwen2.5:7b` deb o'zgartiring. Bu ancha aqlliroq,
  lekin sekinroq javob beradi.
- Agar xohlasangiz, keyinchalik OpenAI'ga ham qaytish mumkin — shunchaki
  `.env`da `AI_PROVIDER=openai` qiling va API kalitni qo'ying.
