// Offline-first service worker: precache the whole app shell, serve cache-first.
const VERSION = 'fb-v59';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js',
  './js/analysis.js',
  './js/camera-icons.js',
  './js/cameras.js',
  './js/capture-worklet.js',
  './js/checklist.js',
  './js/db.js',
  './js/exif.js',
  './js/icons.js',
  './js/sensors.js',
  './js/silhouettes.js',
  './js/store.js',
  './js/ui.js',
  './js/views/checklist.js',
  './js/views/importer.js',
  './js/views/meter.js',
  './js/views/editor.js',
  './js/tests.js',
  './js/views/shutter.js',
  './js/views/slowmo.js',
  './js/views/tools.js',
  './js/views/rolls.js',
  './js/views/report.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/share-qr.svg',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (new URL(req.url).pathname.startsWith('/_vercel/')) return; // analytics: never cache
  if (req.mode === 'navigate') {
    // Network first for the page so deploys show up, but never wait more than 2.5 s:
    // in a dead zone the cached shell wins.
    const net = fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put('./index.html', copy)); }
      return res;
    });
    const cached = caches.match('./index.html');
    const timeout = new Promise((r) => setTimeout(r, 2500)).then(() => cached);
    e.respondWith(
      Promise.race([net, timeout]).then((r) => r || net).catch(() => cached.then((c) => c || Response.error())),
    );
    return;
  }
  // Stale-while-revalidate: instant (and offline) from cache, refreshed in the background
  // so a new deploy is picked up on the next launch.
  e.respondWith(
    caches.open(VERSION).then((cache) => cache.match(req, { ignoreSearch: true }).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok) cache.put(req, res.clone()); // clone before the body is read
        return res;
      }).catch(() => hit);
      if (hit) { e.waitUntil(net); return hit; }
      return net;
    })),
  );
});
