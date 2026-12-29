/* SparkNews: one file to read with no connection. Everything, pictures included, is inside it. */
(function () {
  'use strict';
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function web(u) { try { var a = new URL(u, location.href); return /^https?:$/.test(a.protocol) ? a.href : ''; } catch (e) { return ''; } }
  /* a picture, made small enough to travel inside the file */
  function inline(src) {
    var url = src && web(src);
    if (!url) return Promise.resolve('');
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(); return r.blob(); }).then(createImageBitmap).then(function (b) {
      var k = Math.min(1, 800 / Math.max(b.width, b.height)), c = document.createElement('canvas');
      c.width = Math.round(b.width * k) || 1; c.height = Math.round(b.height * k) || 1;
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.72);
    }).catch(function () { return ''; });
  }
  /* the words of one of our own articles, as plain paragraphs */
  function article(src) {
    var url = src && web(src);
    if (!url || new URL(url).origin !== location.origin) return Promise.resolve('');
    return fetch(url).then(function (r) { if (!r.ok) throw new Error(); return r.text(); }).then(function (text) {
      var doc = new DOMParser().parseFromString(text, 'text/html'), body = doc.querySelector('.body') || doc.querySelector('article');
      if (!body) return '';
      return [].map.call(body.querySelectorAll('h2,h3,p,li,blockquote'), function (el) {
        if (el.parentElement.closest('li,blockquote')) return '';
        var tag = el.tagName.toLowerCase(); tag = tag === 'h2' || tag === 'h3' ? 'h3' : tag === 'blockquote' ? 'blockquote' : 'p';
        var words = el.textContent.trim();
        return words ? '<' + tag + '>' + (el.tagName === 'LI' ? '\u2022 ' : '') + esc(words) + '</' + tag + '>' : '';
      }).join('');
    }).catch(function () { return ''; });
  }
  function one(it) {
    var pics = (it.slides && it.slides.length ? it.slides : [it.img]).filter(Boolean).slice(0, 8);
    return Promise.all([Promise.all(pics.map(inline)), it.ours ? article(it.url) : Promise.resolve('')]).then(function (r) {
      var who = it.cid ? (it.author && it.author.display_name) || 'Member' : it.source || '', link = web(it.url);
      return '<article><small>' + esc([it.topic, who].filter(Boolean).join(' \u00b7 ')) + '</small>' + (it.title ? '<h2>' + esc(it.title) + '</h2>' : '') +
        r[0].filter(Boolean).map(function (d) { return '<img alt="" src="' + d + '">'; }).join('') +
        (it.text ? '<p class="lead">' + esc(it.text) + '</p>' : '') + r[1] +
        (it.video ? '<p><em>The video needs a connection.</em></p>' : '') + (it.credit ? '<small>' + esc(it.credit) + '</small>' : '') +
        (link ? '<p><a href="' + esc(link) + '">Open online</a></p>' : '') + '</article>';
    });
  }
  function save(items, site) {
    var parts = [], step = Promise.resolve();
    items.forEach(function (it) { step = step.then(function () { return one(it).then(function (html) { parts.push(html); }); }); });
    return step.then(function () {
      var day = new Date();
      var page = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(site) + ' offline</title><style>' +
        ':root{color-scheme:light dark}body{margin:0 auto;max-width:680px;padding:16px;font:17px/1.6 Georgia,serif;background:#fbf9f6;color:#17152e}' +
        'h1,h2,h3{line-height:1.25}article{border-top:1px solid #ddd6cc;padding:22px 0}small{display:block;font:12px system-ui,sans-serif;opacity:.65;text-transform:capitalize}' +
        'img{display:block;max-width:100%;border-radius:12px;margin:12px 0}a{color:#c1123c}.lead{white-space:pre-line}' +
        '@media(prefers-color-scheme:dark){body{background:#0b0833;color:#eceaff}article{border-color:#2b2766}a{color:#ff5c7f}}</style>' +
        '<h1>' + esc(site) + '</h1><p>' + parts.length + (parts.length === 1 ? ' item' : ' items') + ', saved on ' + esc(day.toLocaleDateString([], { day: 'numeric', month: 'long', year: 'numeric' })) + '. This page works with no connection.</p>' + parts.join('');
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([page], { type: 'text/html' }));
      a.download = site.replace(/[^A-Za-z0-9]+/g, '') + '-offline-' + day.toISOString().slice(0, 10) + '.html';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
      return parts.length;
    });
  }
  window.SparkOffline = { save: save };
})();
