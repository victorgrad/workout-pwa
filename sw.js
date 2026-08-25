/* sw.js — service worker for offline use.
   Stale-while-revalidate: serves the cached copy instantly (works offline) and
   refreshes it from the network in the background, so an online launch picks up
   the latest version for next time. Bump CACHE on any asset change. */
const CACHE = '531-v9';
const ASSETS = [
  '.',
  'index.html',
  'manifest.webmanifest',
  'css/styles.css',
  'js/data.js',
  'js/store.js',
  'js/app.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.open(CACHE).then(function (cache) {
      return cache.match(e.request).then(function (cached) {
        // kick off a background refresh of the cache
        var network = fetch(e.request).then(function (res) {
          if (res && res.ok && new URL(e.request.url).origin === self.location.origin) {
            cache.put(e.request, res.clone());
          }
          return res;
        }).catch(function () { return cached || cache.match('index.html'); });
        // serve cache immediately if we have it, else wait for the network
        return cached || network;
      });
    })
  );
});
