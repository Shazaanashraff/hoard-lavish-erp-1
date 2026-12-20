/* Hoard Lavish companion service worker.
   - App shell: cache-first, so the app opens instantly and offline.
   - Other same-origin GETs: stale-while-revalidate. Supabase (another origin) is never cached here.
   The synced data lives in IndexedDB, not here. Bump VERSION on every release. */
const VERSION = 'hl-companion-v2';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/tokens.css',
  './css/app.css',
  './css/brand.css',
  './css/motion.css',
  './js/app.js',
  './js/core.js',
  './js/data.js',
  './js/ui.js',
  './js/motion.js',
  './js/install.js',
  './js/auth.js',
  './js/calendar.js',
  './js/cache.js',
  './js/export.js',
  './js/files.js',
  './config.js',
  './js/pages/today.js',
  './js/pages/sales.js',
  './js/pages/reports.js',
  './js/pages/stock.js',
  './js/pages/settings.js',
  './fonts/inter-latin-wght-normal.woff2',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/'))
    return;
  if (req.mode === 'navigate') {
    // only the app itself falls back to the cached shell; other pages (preview.html) hit the network
    if (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html'))
      e.respondWith(caches.match('./index.html').then((hit) => hit || fetch(req)));
    return;
  }
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req)
        .then((res) => {
          if (res.ok) caches.open(VERSION).then((c) => c.put(req, res.clone()));
          return res;
        })
        .catch(() => hit);
      return hit || net;
    }),
  );
});
