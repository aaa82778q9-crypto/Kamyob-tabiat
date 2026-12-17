// Kamyob Tabiat — service worker (PWA).
// Qobiq fayllari oldindan keshlanadi; sahifa va statik fayllar "avval tarmoq, bo'lmasa kesh" tartibida beriladi,
// shuning uchun yangilanishlar darhol ko'rinadi, offline holatda esa qobiq ishlayveradi.
// /api/ so'rovlari va o'zgartiruvchi so'rovlarga aralashilmaydi.
const CACHE_NAME = "kamyob-tabiat-v3";
const SHELL_FILES = ["/css/style.css", "/css/platform.css", "/js/site.js", "/js/platform.js", "/js/csrf.js", "/img/logo.png", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_FILES)).catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/sitemap.xml" || url.pathname === "/robots.txt") return;

  event.respondWith(
    fetch(event.request).then((res) => {
      if (res && res.ok && res.type === "basic" && /\.(css|js|png|jpe?g|webp|avif|svg|json)$/i.test(url.pathname)) {
        const copy = res.clone(); caches.open(CACHE_NAME).then((c) => c.put(event.request, copy)).catch(() => {});
      }
      return res;
    }).catch(() => caches.match(event.request).then((hit) => hit || (event.request.mode === "navigate" ? caches.match("/css/style.css").then(() => new Response("<!doctype html><meta charset=utf-8><title>Offline</title><body style='font-family:sans-serif;background:#0b120c;color:#eee;text-align:center;padding:20vh 1rem'><h1>Kamyob Tabiat</h1><p>Internet aloqasi yo'q. Aloqa tiklanganda qayta urinib ko'ring.</p>", { headers: { "Content-Type": "text/html; charset=utf-8" } })) : Response.error())))
  );
});
