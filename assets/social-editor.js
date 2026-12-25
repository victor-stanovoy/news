/* SparkNews editor: the Social posts window. Turns an article into a newspaper-style carousel (1080x1350 pictures) and a caption.
   Everything is drawn in this browser from the article's own words; nothing is sent anywhere. */
(function () {
  'use strict';
  window.SparkSocial = { mount: mount, draft: draft, slides: slides };
  var W = 1080, H = 1350, M = 76, PAPER = '#f5f0e6', INK = '#16131f', RED = '#d4163f', NAVY = '#110c4a', GREY = '#5d5866';
  var SERIF = '"SN Serif", Newsreader, Georgia, serif', SANS = '"SN Sans", "Bricolage Grotesque", Arial, sans-serif';
  var fontsReady = null;

  function fonts() {
    if (!fontsReady) fontsReady = Promise.all([
      ['SN Serif', 'newsreader-latin-wght-normal', {}], ['SN Serif', 'newsreader-latin-ext-wght-normal', {}],
      ['SN Serif', 'newsreader-latin-wght-italic', { style: 'italic' }], ['SN Sans', 'bricolage-grotesque-latin-wght-normal', {}],
      ['SN Sans', 'bricolage-grotesque-latin-ext-wght-normal', {}]
    ].map(function (f) {
      var opt = { weight: '200 800', style: f[2].style || 'normal', unicodeRange: /-ext-/.test(f[1]) ? 'U+0100-02BA, U+1E00-1EFF' : 'U+0000-00FF, U+0131, U+0152-0153, U+2000-206F, U+20AC, U+2122, U+2190-2199' };
      var face = new FontFace(f[0], 'url(../assets/fonts/' + f[1] + '.woff2)', opt);
      return face.load().then(function (x) { document.fonts.add(x); }, function () {});
    }));
    return fontsReady;
  }

  /* ---------- words: pick a hook and key points out of the article ---------- */
  function paragraphs(html) {
    var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');   /* parsed only, never run */
    doc.querySelectorAll('script,style,figure,figcaption,table,sup').forEach(function (n) { n.remove(); });
    var ps = [].map.call(doc.querySelectorAll('p,li,blockquote'), function (n) { return n.textContent.replace(/\s+/g, ' ').trim(); }).filter(function (t) { return t.length > 40; });
    if (!ps.length) ps = [(doc.body.textContent || '').replace(/\s+/g, ' ').trim()];
    return ps;
  }
  function sentences(text) {
    return (text.match(/[^.!?]+(?:[.!?](?!\s+["'\u201c\u2018]?\p{Lu}|\s*$)[^.!?]*)*[.!?]+["'\u201d\u2019)]*/gu) || []).map(function (s) { return s.trim(); });
  }
  function clip(s, n) { s = String(s || '').replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; return s.slice(0, n).replace(/\s+\S*$/, '').replace(/[,;:\-\u2013\u2014]$/, '') + '\u2026'; }
  function draft(a) {
    var all = [];
    paragraphs(a.content).forEach(function (p, i) { sentences(p).forEach(function (s) { all.push({ s: s, p: i }); }); });
    var lead = String(a.subtitle || a.seo_description || '').trim() || (all.length ? all[0].s : '');
    var good = all.filter(function (x) { return x.s.length >= 60 && x.s.length <= 230 && x.s !== lead && !/^(this|that|these|those|it|he|she|they|but|and|so|however)\b/i.test(x.s) && !/https?:|©|photo:|image:/i.test(x.s); });
    good.forEach(function (x) { x.score = (/\d/.test(x.s) ? 3 : 0) + (/["\u201c]/.test(x.s) ? 2 : 0) + (/\b(first|most|never|only|new|now|million|billion|why|because|record)\b/i.test(x.s) ? 2 : 0); });
    var points = [], n = Math.min(3, good.length);
    for (var k = 0; k < n; k++) {       /* the best sentence from each third, so the slides follow the story */
      var part = good.slice(Math.floor(k * good.length / n), Math.floor((k + 1) * good.length / n)).sort(function (x, y) { return y.score - x.score; });
      if (part[0]) points.push(part[0].s);
    }
    return { headline: a.title || '', lead: clip(lead, 320), points: points };
  }

  /* ---------- drawing ---------- */
  function font(c, size, weight, family, italic) { c.font = (italic ? 'italic ' : '') + (weight || 400) + ' ' + size + 'px ' + (family || SERIF); }
  function lines(c, text, width) {
    var out = [], cur = '';
    String(text).split(/\s+/).forEach(function (word) {
      while (c.measureText(word).width > width && word.length > 4) {             /* a single over-long word is broken */
        var cut = word.length - 1; while (cut > 1 && c.measureText(word.slice(0, cut) + '-').width > width) cut--;
        if (cur) { out.push(cur); cur = ''; } out.push(word.slice(0, cut) + '-'); word = word.slice(cut);
      }
      var t = cur ? cur + ' ' + word : word;
      if (c.measureText(t).width <= width) cur = t; else { out.push(cur); cur = word; }
    });
    if (cur) out.push(cur);
    return out;
  }
  /* biggest size at which the text fits the box; returns the y below it */
  function block(c, text, x, y, width, height, o) {
    var size = o.max, ls;
    for (;;) {
      font(c, size, o.weight, o.family, o.italic); ls = lines(c, text, width);
      if (ls.length * size * (o.lead || 1.15) <= height || size <= o.min) break;
      size -= 2;
    }
    var lh = size * (o.lead || 1.15), fit = Math.max(1, Math.floor(height / lh));
    if (ls.length > fit) { ls = ls.slice(0, fit); ls[fit - 1] = ls[fit - 1].replace(/\s*\S*$/, '') + '\u2026'; }
    c.fillStyle = o.color || INK; c.textBaseline = 'top'; c.textAlign = o.align || 'left';
    var at = o.align === 'center' ? x + width / 2 : x;
    ls.forEach(function (l, i) { c.fillText(l, at, y + i * lh); });
    c.textAlign = 'left';
    return y + ls.length * lh;
  }
  function rule(c, y, h, color, x, w) { c.fillStyle = color || INK; c.fillRect(x == null ? M : x, y, w == null ? W - 2 * M : w, h); }
  function spaced(c, text, x, y, size, color, align) {
    font(c, size, 700, SANS); c.fillStyle = color; c.textBaseline = 'top';
    if ('letterSpacing' in c) c.letterSpacing = Math.round(size * 0.24) + 'px';
    c.textAlign = align || 'left'; c.fillText(String(text).toUpperCase(), x, y); c.textAlign = 'left';
    if ('letterSpacing' in c) c.letterSpacing = '0px';
  }
  function base(meta, page, total, dark) {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var c = cv.getContext('2d'), ink = dark ? '#fff' : INK;
    c.fillStyle = dark ? NAVY : PAPER; c.fillRect(0, 0, W, H);
    rule(c, 46, 6, ink); rule(c, 58, 2, ink);
    font(c, 58, 800, SERIF); c.fillStyle = ink; c.textBaseline = 'top'; c.textAlign = 'center'; c.fillText(meta.site, W / 2, 76); c.textAlign = 'left';
    spaced(c, meta.slogan, W / 2, 146, 24, dark ? '#ff7a95' : RED, 'center');
    rule(c, 190, 2, ink);
    spaced(c, meta.section, M, 204, 21, dark ? '#c9c5e6' : GREY);
    spaced(c, meta.date, W - M, 204, 21, dark ? '#c9c5e6' : GREY, 'right');
    rule(c, 240, 2, ink);
    rule(c, H - 112, 2, ink);
    spaced(c, meta.host, M, H - 84, 22, ink);
    spaced(c, page < total ? 'Swipe  \u2192' : page + ' / ' + total, W - M, H - 84, 22, dark ? '#ff7a95' : RED, 'right');
    if (page < total) spaced(c, page + ' / ' + total, W / 2, H - 84, 22, dark ? '#c9c5e6' : GREY, 'center');
    return { cv: cv, c: c };
  }
  function cover(c, img, x, y, w, h, fx, fy) {
    var r = Math.max(w / img.naturalWidth, h / img.naturalHeight), sw = w / r, sh = h / r;
    c.drawImage(img, (img.naturalWidth - sw) * fx, (img.naturalHeight - sh) * fy, sw, sh, x, y, w, h);
  }
  /* returns canvases: cover, the story, one per key point, closing page */
  function slides(meta, text, img) {
    var pts = text.points.filter(Boolean).slice(0, 6), total = 2 + pts.length + (text.lead ? 1 : 0), out = [], page = 1, s, c, y;
    s = base(meta, page++, total); c = s.c; out.push(s.cv);
    if (img) {
      cover(c, img, M, 270, W - 2 * M, 540, meta.fx, meta.fy);
      block(c, text.headline, M, 852, W - 2 * M, H - 852 - 140, { max: 96, min: 46, weight: 700, lead: 1.04 });
    } else {
      rule(c, 300, 14, RED, M, 140);
      block(c, text.headline, M, 370, W - 2 * M, 800, { max: 150, min: 60, weight: 700, lead: 1.03 });
    }
    if (text.lead) {
      s = base(meta, page++, total); c = s.c; out.push(s.cv);
      spaced(c, 'The story', M, 300, 30, RED); rule(c, 352, 5, INK, M, 120);
      block(c, text.lead, M, 410, W - 2 * M, 700, { max: 76, min: 40, italic: true, lead: 1.22 });
    }
    pts.forEach(function (p, i) {
      var dark = i % 2 === 1;                       /* alternate paper and navy so swiping feels like turning pages */
      s = base(meta, page++, total, dark); c = s.c; out.push(s.cv);
      font(c, 190, 800, SERIF); c.fillStyle = dark ? '#ff7a95' : RED; c.textBaseline = 'top'; c.fillText(String(i + 1), M, 262);
      spaced(c, i === 0 ? 'Start here' : i === pts.length - 1 ? 'The takeaway' : 'Then this', M + 160, 352, 28, dark ? '#fff' : INK);
      rule(c, 488, 3, dark ? '#fff' : INK);
      block(c, p, M, 540, W - 2 * M, 640, { max: 72, min: 38, weight: 500, lead: 1.2, color: dark ? '#fff' : INK });
    });
    s = base(meta, page, total, true); c = s.c; out.push(s.cv);
    y = block(c, meta.slogan, M, 320, W - 2 * M, 380, { max: 150, min: 70, weight: 700, italic: true, lead: 1.02, color: '#fff', align: 'center' });
    rule(c, y + 46, 8, RED, W / 2 - 90, 180);
    y = block(c, 'Read the full story', M, y + 100, W - 2 * M, 90, { max: 62, min: 40, weight: 700, color: '#fff', align: 'center' });
    y = block(c, meta.host, M, y + 8, W - 2 * M, 70, { max: 42, min: 30, weight: 600, family: SANS, color: '#ff7a95', align: 'center' });
    block(c, 'What do you think? Tell us in the comments, and send this to someone who should read it.', M + 40, y + 60, W - 2 * M - 80, H - 150 - (y + 60), { max: 40, min: 26, italic: true, color: '#c9c5e6', align: 'center', lead: 1.3 });
    return out;
  }

  /* ---------- a tiny .zip writer (pictures are already compressed, so they are only stored) ---------- */
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function zip(files) {
    var parts = [], dir = [], at = 0, enc = new TextEncoder();
    function head(bytes) { var b = new Uint8Array(bytes.reduce(function (n, f) { return n + f[1]; }, 0)), v = new DataView(b.buffer), o = 0; bytes.forEach(function (f) { if (f[1] === 2) v.setUint16(o, f[0], true); else v.setUint32(o, f[0], true); o += f[1]; }); return b; }
    files.forEach(function (f) {
      var name = enc.encode(f.name), crc = 0xffffffff;
      for (var i = 0; i < f.data.length; i++) crc = CRC[(crc ^ f.data[i]) & 255] ^ (crc >>> 8);
      crc = (crc ^ 0xffffffff) >>> 0;
      var common = [[20, 2], [0x800, 2], [0, 2], [0, 2], [0x5b99, 2], [crc, 4], [f.data.length, 4], [f.data.length, 4], [name.length, 2], [0, 2]];
      var local = head([[0x04034b50, 4]].concat(common));
      dir.push(head([[0x02014b50, 4], [20, 2]].concat(common, [[0, 2], [0, 2], [0, 2], [0, 4], [at, 4]])), name);
      parts.push(local, name, f.data); at += local.length + name.length + f.data.length;
    });
    var size = dir.reduce(function (n, p) { return n + p.length; }, 0);
    return new Blob(parts.concat(dir, [head([[0x06054b50, 4], [0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [at, 4], [0, 2]])]), { type: 'application/zip' });
  }

  /* ---------- the window ---------- */
  function mount(ctx) {
    var h = ctx.h, field = ctx.field, toast = ctx.toast, sb = ctx.sb, errText = ctx.errText, site = ctx.site || {};
    var root = h('div', { class: 'dash social' }), pick = h('select', { 'aria-label': 'Article' }), area = h('div'), list = [], turn = 0;
    var host = String(site.base_url || 'https://www.sparknews.cc').replace(/^https?:\/\/(www\.)?/, '').replace(/\/.*$/, '');
    var slogan = site.tagline || 'Inspire Greatness', name = String(site.site_name || 'SparkNews').replace('\u2122', '');

    function url(a) { return String(site.base_url || 'https://www.sparknews.cc').replace(/\/$/, '') + '/a/' + a.slug + '.html'; }
    function tag(t) { return '#' + String(t || '').replace(/[^\p{L}\p{N}]+/gu, ''); }
    function caption(a, t) {
      var tags = [tag(slogan), tag(name), tag(a.category), '#news', '#journalism', '#vienna'].filter(function (x, i, all) { return x.length > 1 && all.indexOf(x) === i; });
      return t.headline + '\n\n' + (t.lead ? t.lead + '\n\n' : '') + 'Swipe through, then read the full story: ' + url(a) + '\n(link in bio)\n\nWhat do you think? Tell us below.\n\n' + slogan + '. \u2014 ' + name + '\n\n' + tags.join(' ');
    }
    function loadImage(src) {
      return new Promise(function (ok) {
        if (!src) return ok(null);
        var i = new Image(); if (!/^data:/.test(src)) i.crossOrigin = 'anonymous';
        i.onload = function () { ok(i); }; i.onerror = function () { ok(null); };
        i.src = /^(https?:|data:)/.test(src) ? src : '../' + src.replace(/^\/+/, '');
      });
    }
    function save(blob, filename) {
      var a = h('a', { href: URL.createObjectURL(blob), download: filename });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000);
    }
    function jpeg(cv) { return new Promise(function (ok, no) { cv.toBlob(function (b) { if (b) ok(b); else no(new Error('This picture does not allow being copied')); }, 'image/jpeg', 0.92); }); }

    function editor(a, img) {
      var d = draft(a), when = a.published_at ? new Date(a.published_at) : new Date();
      var meta = { site: name, slogan: slogan, host: host, section: a.category || 'News', date: when.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }),
        fx: (a.cover_focus_x == null ? 50 : a.cover_focus_x) / 100, fy: (a.cover_focus_y == null ? 50 : a.cover_focus_y) / 100 };
      var head = h('input', { type: 'text', value: d.headline }), lead = h('textarea', { rows: '3' }), points = h('textarea', { rows: '9' });
      lead.value = d.lead; points.value = d.points.join('\n\n');
      var cap = h('textarea', { rows: '10', 'aria-label': 'Caption' }), strip = h('div', { class: 'so-strip' }), files = [], timer = 0;
      function words() { return { headline: head.value.trim(), lead: lead.value.trim(), points: points.value.split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean) }; }
      function paint() {
        var run = ++turn, t = words(), canvases = slides(meta, t, img);
        cap.value = caption(a, t);
        Promise.all(canvases.map(jpeg)).then(function (blobs) {
          if (run !== turn) return;
          files.forEach(function (f) { URL.revokeObjectURL(f.url); });
          files = blobs.map(function (b, i) { return { name: (a.slug || 'post') + '-' + (i + 1) + '.jpg', blob: b, url: URL.createObjectURL(b) }; });
          strip.replaceChildren.apply(strip, files.map(function (f, i) {
            return h('figure', {}, h('img', { src: f.url, alt: 'Slide ' + (i + 1) }), h('button', { type: 'button', class: 'btn', text: 'Save slide ' + (i + 1), onclick: function () { save(f.blob, f.name); } }));
          }));
        }).catch(function (e) { toast(errText(e), true); });
      }
      function later() { clearTimeout(timer); timer = setTimeout(paint, 500); }
      [head, lead, points].forEach(function (x) { x.addEventListener('input', later); });
      function all() {
        Promise.all(files.map(function (f) { return f.blob.arrayBuffer().then(function (b) { return { name: f.name, data: new Uint8Array(b) }; }); })).then(function (list) {
          list.push({ name: 'caption.txt', data: new TextEncoder().encode(cap.value) });
          save(zip(list), (a.slug || 'post') + '-carousel.zip');
        });
      }
      function share() {
        var fs = files.map(function (f) { return new File([f.blob], f.name, { type: 'image/jpeg' }); });
        if (navigator.clipboard) navigator.clipboard.writeText(cap.value).catch(function () {});
        navigator.share({ files: fs, text: cap.value }).catch(function (e) { if (e.name !== 'AbortError') toast(errText(e), true); });
      }
      var canShare = false; try { canShare = !!(navigator.canShare && navigator.canShare({ files: [new File([''], 'a.jpg', { type: 'image/jpeg' })] })); } catch (e) {}
      area.replaceChildren(
        a.status !== 'published' ? h('div', { class: 'msg err', text: 'This article is not published yet: the link in the post will not work until it is.' }) : null,
        h('div', { class: 'so-actions' },
          h('button', { type: 'button', class: 'btn primary', text: 'Download all (.zip)', onclick: all }),
          canShare ? h('button', { type: 'button', class: 'btn', text: 'Share to an app', onclick: share }) : null,
          h('button', { type: 'button', class: 'btn', text: 'Copy caption', onclick: function () { navigator.clipboard.writeText(cap.value).then(function () { toast('Caption copied'); }, function () { cap.select(); }); } })),
        strip,
        h('div', { class: 'panel' }, h('h3', { text: 'Caption' }), cap),
        h('div', { class: 'panel' }, h('h3', { text: 'Change the words' }), h('p', { class: 'hint', text: 'The slides are written for you from the article. Check them before posting; edits redraw the pictures.' }),
          field('Headline', head), field('The story', lead), field('Key points (empty line between slides)', points),
          h('button', { type: 'button', class: 'btn', text: 'Start again from the article', onclick: function () { editor(a, img); } })));
      paint();
    }
    function open(id) {
      var want = ++turn;
      area.replaceChildren(h('div', { class: 'empty', text: 'Drawing the slides\u2026' }));
      sb.from('articles').select('*').eq('id', id).single().then(function (r) {
        if (r.error) throw r.error;
        return Promise.all([loadImage(r.data.image_url), fonts()]).then(function (x) { if (want === turn) editor(r.data, x[0]); });
      }).catch(function (e) { area.replaceChildren(h('div', { class: 'msg err', text: errText(e) })); });
    }
    sb.from('articles').select('id,title,status,published_at').eq('status', 'published').order('published_at', { ascending: false }).limit(200).then(function (r) {
      if (r.error) throw r.error;
      list = r.data || [];
      if (!list.length) return area.replaceChildren(h('div', { class: 'empty', text: 'Publish an article and its carousel appears here.' }));
      list.forEach(function (a) { pick.appendChild(h('option', { value: a.id, text: a.title })); });
      pick.onchange = function () { open(pick.value); };
      open(list[0].id);
    }).catch(function (e) { area.replaceChildren(h('div', { class: 'msg err', text: errText(e) })); });

    root.append(h('h2', { text: 'Social posts' }), h('p', { class: 'hint', text: 'A ready-made carousel (1080 \u00d7 1350) and caption for every published article. The newest is shown first.' }), field('Article', pick), area);
    return root;
  }
})();
