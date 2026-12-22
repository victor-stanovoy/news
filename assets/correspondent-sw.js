/* Correspondent Mode: keeps the app itself (never any database data) on the phone so it opens without a signal.
   build.py fills in the file list and writes this to editor/correspondent/sw.js. */
var CACHE = 'spark-correspondent-{{VER}}';
var SHELL = {{FILES}};

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('spark-correspondent-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
/* network first, so a new version shows as soon as there is a signal; the saved copy is only the fallback */
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;
  var mine = SHELL.some(function (f) { return new URL(f, self.location).pathname === url.pathname; });
  if (!mine) return;
  e.respondWith(fetch(e.request).then(function (res) {
    if (res.ok) { var copy = res.clone(); e.waitUntil(caches.open(CACHE).then(function (c) { return c.put(e.request, copy); })); }
    return res;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
