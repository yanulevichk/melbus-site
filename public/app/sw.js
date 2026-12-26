/*
 * MELBUS Ekipa — офлайн-оболочка приложения бригады (область /app/).
 * Оболочка (/app/*, /os/*, шрифты, логотип) — сразу из кэша, свежая версия подтягивается в фоне (вступит при следующем открытии).
 * Иконки вещей /img/icons/* и /brand/* — из кэша по мере открытия. /api/ — никогда не кэшируем (данные без сети хранит IndexedDB).
 * Обновление приложения — сменить VERSION (v2 — этап 2, 23.12.2026).
 */
const VERSION = 'melbus-app-v2';
// без этих файлов приложение не откроется: если хоть один не скачался, новая версия НЕ ставится — работает прежняя (и без сети тоже)
const CORE = [
  '/app/', '/app/app.css', '/app/app.js', '/app/store.js', '/app/i18n.js', '/app/manifest.webmanifest',
  '/os/api.js', '/os/os.js', '/os/os.css', '/os/fonts.css',
];
// остальное — по возможности (один недоступный файл установку не ломает)
const EXTRA = [
  '/os/jsqr.js',
  '/os/fonts/onest-latin-wght-normal.woff2', '/os/fonts/onest-latin-ext-wght-normal.woff2', '/os/fonts/onest-cyrillic-wght-normal.woff2', '/os/fonts/onest-cyrillic-ext-wght-normal.woff2',
  '/os/fonts/unbounded-latin-wght-normal.woff2', '/os/fonts/unbounded-latin-ext-wght-normal.woff2', '/os/fonts/unbounded-cyrillic-wght-normal.woff2', '/os/fonts/unbounded-cyrillic-ext-wght-normal.woff2',
  '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/brand/melbus-dark.svg', '/brand/melbus-light.svg',
  '/img/icons/box.webp', '/img/icons/wardM.webp', '/img/icons/drill.webp', '/img/icons/shield.webp', '/img/icons/calendar.webp', '/img/icons/pin.webp',
];
const SHELL = [...CORE, ...EXTRA];

self.addEventListener('install', (e) => {
  const get = (c, u) => c.add(new Request(u, { cache: 'reload' }));
  e.waitUntil(caches.open(VERSION)
    .then((c) => Promise.all(CORE.map((u) => get(c, u))).then(() => Promise.all(EXTRA.map((u) => get(c, u).catch(() => null)))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('melbus-app-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

const put = (req, res) => { if (res && res.ok && res.type === 'basic' && !res.redirected) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return res; };

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const u = new URL(req.url);
  if (req.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.startsWith('/api/')) return;   // данные — только сеть

  // страница приложения: сеть (до 4 с), без сети — из кэша
  if (req.mode === 'navigate' && u.pathname.startsWith('/app')) {
    e.respondWith((async () => {
      const cached = await caches.match('/app/');
      try {
        const net = fetch(req).then((r) => (r.ok && !r.redirected ? put('/app/', r) : r));
        if (!cached) return await net;
        return await Promise.race([net, new Promise((res) => setTimeout(() => res(cached), 4000))]);
      } catch (err) { return cached || Response.error(); }
    })());
    return;
  }

  // иконки, логотип, шрифты: сначала кэш
  if (u.pathname.startsWith('/img/icons/') || u.pathname.startsWith('/brand/') || u.pathname.startsWith('/os/fonts/') || /^\/(icon-\d+|apple-touch-icon)\.png$/.test(u.pathname)) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((m) => m || fetch(req).then((r) => put(req, r))));
    return;
  }

  // оболочка: из кэша сразу, в фоне — свежая версия
  if (u.pathname.startsWith('/app/') || u.pathname.startsWith('/os/')) {
    e.respondWith(caches.match(req, { ignoreSearch: true }).then((m) => {
      const net = fetch(req).then((r) => put(req, r)).catch(() => null);
      if (m) { e.waitUntil(net); return m; }
      return net.then((r) => r || Response.error());
    }));
  }
});
