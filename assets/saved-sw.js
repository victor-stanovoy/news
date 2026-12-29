/* Only for things the reader saved: when the network fails, hand out the kept copy. Everything else is left alone. */
self.addEventListener('install', function () { self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || e.request.headers.has('range')) return;
  e.respondWith(fetch(e.request).catch(function (err) {
    return caches.open('spark-kept').then(function (c) { return c.match(e.request, { ignoreSearch: true }); }).then(function (hit) { if (hit) return hit; throw err; });
  }));
});
