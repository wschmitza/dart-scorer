// Service Worker – Offline-Cache. Version bei jeder Änderung erhöhen.
const CACHE = 'dart-scorer-v5';
const ASSETS = ['./', 'index.html', 'style.css', 'app.js', 'training.js', 'charts.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/apple-touch-icon.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network-first für HTML (Updates kommen an), Cache-first für den Rest
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((r) => {
      if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put('index.html', cp)).catch(() => {}); }
      return r;
    }).catch(() => caches.match('index.html')));
    return;
  }
  // App-Dateien: Netz zuerst (immer aktuelle Version), Cache nur offline
  e.respondWith(fetch(req).then((r) => {
    if (r.ok && new URL(req.url).origin === location.origin) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(req, cp)).catch(() => {}); }
    return r;
  }).catch(() => caches.match(req)));
});
