/* Saved articles and pictures are copied onto this device, so they can be read without a connection. */
(function () {
  'use strict';
  var ROOT = new URL('../', document.currentScript.src), CACHE = 'spark-kept';
  function ours(u) { try { var x = new URL(u, location.href); return x.origin === location.origin || (x.pathname.indexOf('/storage/v1/object/public/') === 0 && x.protocol === 'https:') ? x.href.split('#')[0] : ''; } catch (e) { return ''; } }
  function put(cache, url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error('not saved'); return cache.put(url, r.clone()).then(function () { return r; }); }); }
  /* a page: itself, its style, scripts and pictures. Anything else: just that file. */
  function save(url) {
    url = ours(url);
    if (!url || !window.caches) return Promise.resolve(false);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register(new URL('saved-sw.js', ROOT).href).catch(function () {});
    return caches.open(CACHE).then(function (c) {
      return put(c, url).then(function (res) {
        if (!/text\/html/.test(res.headers.get('content-type') || '')) return true;
        return res.text().then(function (html) {
          var doc = new DOMParser().parseFromString(html, 'text/html'), files = [];
          doc.querySelectorAll('link[rel=stylesheet][href],script[src],img[src]').forEach(function (el) {
            var u = ours(new URL(el.getAttribute('href') || el.getAttribute('src'), url).href); if (u && files.indexOf(u) < 0) files.push(u);
          });
          return Promise.all(files.slice(0, 40).map(function (u) { return put(c, u).catch(function () {}); })).then(function () { return true; });
        });
      });
    }).catch(function () { return false; });
  }
  function drop(url) { url = ours(url); if (url && window.caches) caches.open(CACHE).then(function (c) { c.delete(url); }); }
  function clear() { return window.caches ? caches.delete(CACHE) : Promise.resolve(); }
  window.SparkKeep = { save: save, drop: drop, clear: clear };
  /* articles saved earlier are copied the next time there is a connection */
  if (window.caches && navigator.onLine) {
    var list = [];
    try { list = JSON.parse(localStorage.getItem('spark-saved') || '[]'); } catch (e) {}
    if (list.length) caches.open(CACHE).then(function (c) {
      list.slice(0, 30).forEach(function (x) { var u = x && x.u && ours(x.u); if (u) c.match(u).then(function (hit) { if (!hit) save(u); }); });
    });
  }
})();
