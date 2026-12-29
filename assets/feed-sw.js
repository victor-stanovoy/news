/* Offline reading for the feed: keeps the app, the list of posts and pictures already seen on this device.
   Never anything from the database except public pictures. build.py writes this to feed/sw.js. */
var CACHE = 'spark-feed-v1', PICS = 'spark-feed-pics', LIMIT = 220;

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(['./', 'index.html', 'items.json']); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) { e.waitUntil(self.clients.claim()); });

/* pictures have their own store, so a lot of them never pushes the app itself out */
function keep(req, res) {
  return caches.open(/\.(jpe?g|png|webp|gif)$/i.test(new URL(req.url).pathname) ? PICS : CACHE).then(function (c) {
    var path = new URL(req.url).pathname;
    return c.keys().then(function (keys) {
      /* one copy per file: an older version of the same file goes, and the oldest entries when there are too many */
      var old = keys.filter(function (k) { return new URL(k.url).pathname === path; });
      return Promise.all(old.concat(keys.slice(0, Math.max(0, keys.length - LIMIT))).map(function (k) { return c.delete(k); }));
    }).then(function () { return c.put(req, res); });
  });
}
self.addEventListener('message', function (e) {
  var urls = (e.data && e.data.cache) || [];
  e.waitUntil(Promise.all(urls.filter(function (u) { return new URL(u).origin === self.location.origin; }).map(function (u) {
    return fetch(u).then(function (res) { if (res.ok) return keep(new Request(u), res); }).catch(function () {});
  })));
});
/* network first, so there is nothing stale while online; the saved copy is the fallback */
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url), mine = url.origin === self.location.origin;
  if (e.request.method !== 'GET' || e.request.headers.has('range')) return;
  if (!mine && !(url.pathname.indexOf('/storage/v1/object/public/') === 0 && e.request.destination === 'image')) return;
  e.respondWith(fetch(e.request).then(function (res) {
    if (res.ok || res.type === 'opaque') { var copy = res.clone(); e.waitUntil(keep(e.request, copy).catch(function () {})); }
    return res;
  }).catch(function () {
    return caches.match(e.request, { ignoreSearch: mine }).then(function (hit) {
      return hit || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error());
    });
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var to = new URL('index.html' + ((e.notification.data && e.notification.data.url) || ''), self.location).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(function (list) {
    var c = list[0];
    return c ? c.focus().then(function () { return c.navigate(to); }) : self.clients.openWindow(to);
  }));
});
