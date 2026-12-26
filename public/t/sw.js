/*
 * MELBUS — кабинет клиента /t/: офлайн-оболочка (06.12.2026). Область — /t/.
 * Кэшируем только оболочку страницы, общий слой /os/*, шрифты, логотип и иконки. /api/ НЕ кэшируем никогда
 * (данные переезда приходят свежими; последний ответ страница сама хранит в localStorage для показа без сети).
 * Свои файлы — сначала сеть (свежая версия), без сети — из кэша. Шрифты не меняются — сначала кэш.
 * Обновление оболочки — сменить VERSION.
 */
const VERSION = 'melbus-t-v2';   // v2 (23.12.2026): этап 2 — plan.js, boxes.js, after.js
const FONTS = ['onest-cyrillic-ext', 'onest-cyrillic', 'onest-latin-ext', 'onest-latin', 'unbounded-cyrillic-ext', 'unbounded-cyrillic', 'unbounded-latin-ext', 'unbounded-latin']
  .map((f) => `/os/fonts/${f}-wght-normal.woff2`);
const SHELL = [
  '/t/', '/t/ui.css', '/t/ui.js', '/t/i18n.js', '/t/app.js', '/t/plan.js', '/t/boxes.js', '/t/after.js', '/t/box.js', '/t/manifest.webmanifest',
  '/os/api.js', '/os/os.js', '/os/os.css', '/os/fonts.css', ...FONTS,
  '/brand/melbus-dark.svg', '/brand/melbus-light.svg', '/favicon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/img/icons/box.webp',
];

self.addEventListener('install', (e) => {
  // по одному: если какой-то файл не загрузился, остальные всё равно попадут в кэш
  e.waitUntil(caches.open(VERSION).then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('melbus-t-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const own = (p) => p.startsWith('/t/') || p.startsWith('/os/') || p.startsWith('/brand/') || p.startsWith('/img/icons/') || SHELL.includes(p);

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== self.location.origin || u.pathname.startsWith('/api/')) return;   // данные — только из сети
  const nav = r.mode === 'navigate';
  if (nav ? !u.pathname.startsWith('/t/') : !own(u.pathname)) return;
  const key = nav ? '/t/' : r;

  if (u.pathname.startsWith('/os/fonts/')) {
    e.respondWith(caches.match(r, { ignoreSearch: true }).then((m) => m || fetch(r).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(r, copy)); }
      return res;
    })));
    return;
  }
  e.respondWith(fetch(r).then((res) => {
    if (res.ok && !res.redirected && res.type === 'basic') { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(key, copy)); }
    return res;
  }).catch(() => caches.match(key, { ignoreSearch: true }).then((m) => m || (nav ? caches.match('/t/') : Response.error()))));
});
