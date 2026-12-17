function initGate(){
  const button = document.getElementById("googleLogin");
  const message = document.getElementById("gateMessage");
  if (!button || !message) return;

  const lang = document.documentElement.lang || "uz";
  const messages = {
    uz: {
      ready: "Google hisobingiz orqali xavfsiz kiring.",
      unavailable: "Google orqali kirish hali sozlanmagan. Sayt administratori Google OAuth sozlamalarini kiritishi kerak.",
      failed: "Google akkauntini tasdiqlab bo'lmadi. Qayta urinib ko'ring.",
      cancelled: "Google orqali kirish bekor qilindi.",
      server: "Kirish xizmatiga ulanib bo'lmadi. Keyinroq qayta urinib ko'ring."
    },
    ru: {
      ready: "Безопасный вход через аккаунт Google.",
      unavailable: "Вход через Google ещё не настроен. Администратору сайта нужно настроить Google OAuth.",
      failed: "Не удалось подтвердить аккаунт Google. Попробуйте ещё раз.",
      cancelled: "Вход через Google отменён.",
      server: "Не удалось подключиться к сервису входа. Попробуйте позже."
    },
    en: {
      ready: "Sign in securely with your Google account.",
      unavailable: "Google sign-in is not configured yet. The site administrator must configure Google OAuth.",
      failed: "Could not verify the Google account. Please try again.",
      cancelled: "Google sign-in was cancelled.",
      server: "Could not reach the sign-in service. Please try again later."
    }
  };
  const text = messages[lang] || messages.uz;
  const error = new URLSearchParams(location.search).get("auth");

  if (error === "failed") message.textContent = text.failed;
  else if (error === "cancelled") message.textContent = text.cancelled;
  else if (error === "unavailable") message.textContent = text.unavailable;

  fetch("/api/auth/config", { credentials: "same-origin" })
    .then((response) => {
      if (!response.ok) throw new Error(`Auth configuration request failed (${response.status})`);
      return response.json();
    })
    .then((config) => {
      if (config.googleEnabled) {
        message.classList.remove("setup-notice", "error");
        if (!error) message.textContent = text.ready;
        return;
      }
      button.removeAttribute("href");
      button.setAttribute("aria-disabled", "true");
      button.classList.add("disabled");
      message.textContent = text.unavailable;
      message.classList.add("setup-notice");
    })
    .catch((error) => {
      console.error("Kirish sozlamasini tekshirishda xato:", error);
      button.removeAttribute("href");
      button.setAttribute("aria-disabled", "true");
      button.classList.add("disabled");
      message.textContent = text.server;
      message.classList.add("error");
    });
}

document.addEventListener("DOMContentLoaded", initGate);
