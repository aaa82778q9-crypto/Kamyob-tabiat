async function sendTelegram(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;
  await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true })
  }).then(async (response) => { if (!response.ok) throw new Error(`Telegram notification failed (${response.status})`); });
}

async function sendResendEmail(env, subject, text) {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL || !env.ADMIN_NOTIFICATION_EMAIL) return;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.RESEND_FROM_EMAIL, to: [env.ADMIN_NOTIFICATION_EMAIL], subject, text })
  }).then(async (response) => { if (!response.ok) throw new Error(`Email notification failed (${response.status})`); });
}

async function sendEskizSms(env, text) {
  if (!env.ESKIZ_EMAIL || !env.ESKIZ_PASSWORD || !env.ADMIN_PHONE_NUMBER) return;
  const normalizedPhone = String(env.ADMIN_PHONE_NUMBER).replace(/[^0-9]/g, "");
  if (!normalizedPhone) throw new Error("ADMIN_PHONE_NUMBER is invalid");

  const login = await fetch("https://notify.eskiz.uz/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: env.ESKIZ_EMAIL, password: env.ESKIZ_PASSWORD })
  });
  if (!login.ok) throw new Error(`Eskiz login failed (${login.status})`);
  const loginData = await login.json();
  const token = loginData.data && loginData.data.token;
  if (!token) throw new Error("Eskiz token not received");

  const sent = await fetch("https://notify.eskiz.uz/api/message/sms", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ mobile_phone: normalizedPhone, message: text, from: env.ESKIZ_FROM || "4546" })
  });
  if (!sent.ok) throw new Error(`Eskiz SMS failed (${sent.status})`);
}

async function notifyAdmin(env, candidate, kind = "candidate") {
  const name = candidate.common_name || candidate.common_name_en || candidate.scientific_name;
  const subject = kind === "evidence" ? `AI yangi dalil: ${name}` : `AI yangi taklif: ${name}`;
  const text = `${subject}\nIlmiy nom: ${candidate.scientific_name}\nHudud: ${JSON.stringify(candidate.geographic_location || {})}\nTasdiqlash: /admin.html#ai-candidate-${candidate.id || ""}`;
  await Promise.allSettled([
    sendTelegram(env, text),
    sendResendEmail(env, subject, text),
    sendEskizSms(env, `${subject}. /admin.html`)
  ]);
}

async function notifyArticleAdmin(env, draft) {
  const title = draft.title && (draft.title.uz || draft.title.en) || "Yangi ilmiy yangilik";
  const subject = `AI maqola taklifi: ${title}`;
  const text = `${subject}\nBo'lim: ${draft.category}\nHudud: ${JSON.stringify(draft.geographic_location || {})}\nManba: ${(draft.source_urls || [])[0] || ""}\nKo'rib chiqish: /admin.html#ai-article-${draft.id || ""}`;
  await Promise.allSettled([
    sendTelegram(env, text),
    sendResendEmail(env, subject, text),
    sendEskizSms(env, `Yangi ilmiy yangilik: ${title.slice(0, 100)}. Admin panelda ko'ring.`)
  ]);
}

module.exports = { notifyAdmin, notifyArticleAdmin };
