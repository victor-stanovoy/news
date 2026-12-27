/* SparkNews Community: the post and story editor. Loaded when somebody presses Create.
   Every slide is drawn on a canvas, so what is on screen is exactly what gets posted. */
(function () {
  'use strict';
  window.SparkComposer = { open: open };

  var TYPES = [['photo', 'Photo'], ['text', 'Text'], ['quote', 'Quote'], ['question', 'Question'], ['list', 'List'], ['fact', 'Fact'], ['video', 'Video']];
  var HINTS = { photo: 'Words on your photo (optional)', text: 'Type something\u2026', quote: 'The quote', question: 'Ask something\u2026', list: 'One item per line', fact: 'Did you know\u2026', video: '' };
  var SECOND = { quote: 'Who said it', list: 'Title of the list', fact: 'Source', question: 'Small line underneath (optional)' };
  var COLOURS = ['#f7f3ea', '#ffffff', '#110c4a', '#1b1b1f', '#b31238', '#e8652b', '#f4d35e', '#14503f', '#1d5fa8', '#6b3fa0', '#e58fa8', '#8fd3c1'];
  var FONTS = [['Modern', '"Figtree",system-ui,sans-serif', 800], ['Classic', 'Georgia,"Newsreader",serif', 500], ['Typewriter', '"Courier New",monospace', 700], ['Hand', '"Segoe Print","Bradley Hand",cursive', 700], ['Poster', 'Impact,"Arial Narrow",sans-serif', 400]];
  var FILTERS = [['Original', ''], ['Mono', 'grayscale(1) contrast(1.1)'], ['Warm', 'sepia(.35) saturate(1.3)'], ['Cool', 'hue-rotate(15deg) saturate(.9) brightness(1.05)'], ['Vivid', 'saturate(1.6) contrast(1.1)'], ['Fade', 'contrast(.85) brightness(1.12) saturate(.8)']];
  var STICKERS = ['\u2728', '\u2764\ufe0f', '\ud83d\udd25', '\ud83d\udca1', '\ud83c\udf0d', '\ud83d\udd2d', '\ud83c\udf3f', '\ud83d\udcda', '\ud83c\udfa8', '\ud83c\udfb5', '\ud83d\ude02', '\ud83e\udd14'];
  var GUIDE = ['Share what you like: ideas, questions, photos, videos, books, places, projects, science, culture and everyday discoveries.', 'Say where a fact comes from. No rumours presented as fact.',
    'Be kind. No harassment, hate, sexual content or violence.', 'Only your own words, pictures and videos, or ones you may share. Nobody else without their permission.', 'No spam, hidden adverts or personal details.'];
  var MAX_SLIDES = 10, MAX_VIDEO = 20 * 1024 * 1024, MAX_SECONDS = 60;

  function open(ctx, start) {
    var h = ctx.h, ico = ctx.ico, toast = ctx.toast;
    var kind = start === 'story' ? 'story' : 'post', slides = [], at = 0, panel = 'type', busy = false;
    var d = h('dialog', { 'class': 'sc', 'aria-label': 'Create' });
    var canvas = h('canvas', { 'class': 'sc-canvas', 'aria-label': 'Preview of your slide' }), g = canvas.getContext('2d');
    var video = h('video', { 'class': 'sc-video', controls: true, playsinline: true, hidden: true });
    var strip = h('div', { 'class': 'sc-strip' }), tools = h('div', { 'class': 'sc-tools' }), body = h('div', { 'class': 'sc-panel' }), fields = h('div', { 'class': 'sc-fields' });
    var caption = h('textarea', { rows: 2, maxlength: 2000, 'aria-label': 'Caption', placeholder: 'Write a caption\u2026' });
    var about = !ctx.hasTopics ? null : h('select', { 'aria-label': 'Topic' }, h('option', { value: '', text: 'Topic (optional)' }), ...ctx.TOPICS.map(function (t) { return h('option', { value: t, text: ctx.cap(t) }); }));
    var photos = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, hidden: true });
    var movie = h('input', { type: 'file', accept: 'video/mp4,video/webm,video/quicktime', hidden: true });
    var share = h('button', { type: 'button', 'class': 'sc-share', text: 'Share', onclick: publish });
    var kinds = h('div', { 'class': 'sc-kinds', role: 'group', 'aria-label': 'What to make' }, ...[['post', 'Post'], ['story', 'Story']].map(function (k) {
      return h('button', { type: 'button', 'data-kind': k[0], text: k[1], onclick: function () { kind = k[0]; paint(); } });
    }));

    function blank(type) { return { type: type || 'text', text: '', second: '', colour: type === 'photo' ? 3 : 2, font: type === 'quote' ? 1 : 0, align: 'center', size: 1, x: .5, y: .5, ink: '', filter: 0, fit: 'cover', stickers: [], img: null, video: null }; }
    function s() { return slides[at]; }
    function ratio() { return kind === 'story' ? [1080, 1920] : [1080, 1350]; }
    function ink(sl) {
      if (sl.ink) return sl.ink;
      if (sl.img) return '#ffffff';
      var n = parseInt(COLOURS[sl.colour].slice(1), 16);
      return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#14122b' : '#ffffff';
    }
    function wrap(c, text, width) {
      var out = [];
      text.split('\n').forEach(function (para) {
        var line = '';
        para.split(' ').forEach(function (word) {
          var next = line ? line + ' ' + word : word;
          if (c.measureText(next).width <= width || !line) line = next; else { out.push(line); line = word; }
          while (c.measureText(line).width > width && line.length > 1) {   /* one very long word is broken */
            var cut = line.length - 1; while (cut > 1 && c.measureText(line.slice(0, cut)).width > width) cut--;
            out.push(line.slice(0, cut)); line = line.slice(cut);
          }
        });
        out.push(line);
      });
      return out;
    }
    function draw(sl, cv) {
      var size = ratio(), W = size[0], H = size[1], c = cv.getContext('2d');
      cv.width = W; cv.height = H;
      c.fillStyle = COLOURS[sl.colour]; c.fillRect(0, 0, W, H);
      if (sl.img) {
        var k = Math[sl.fit === 'cover' ? 'max' : 'min'](W / sl.img.width, H / sl.img.height), w = sl.img.width * k, ht = sl.img.height * k;
        c.save(); if ('filter' in c) c.filter = FILTERS[sl.filter][1] || 'none'; c.drawImage(sl.img, (W - w) / 2, (H - ht) / 2, w, ht); c.restore();
        if (sl.text) { c.fillStyle = 'rgba(0,0,0,.28)'; c.fillRect(0, 0, W, H); }
      }
      var font = FONTS[sl.font], parts = [], text = sl.text;
      var base = (text.length > 260 ? 46 : text.length > 120 ? 60 : text.length > 50 ? 76 : 96) * sl.size;
      function part(words, px, weight, alpha) {
        if (!words) return;
        c.font = weight + ' ' + px + 'px ' + font[1];
        wrap(c, words, W - 160).forEach(function (line) { parts.push({ t: line, px: px, w: weight, a: alpha || 1 }); });
      }
      if (sl.type === 'question' && text) part('?', base * 2.4, font[2]);
      if (sl.type === 'quote' && text) part('\u201c' + text + '\u201d', base, font[2]);
      else if (sl.type === 'list') { part(sl.second, base * 1.1, font[2]); part(text.split('\n').filter(Boolean).map(function (l, i) { return (i + 1) + '.  ' + l; }).join('\n'), base * .72, 600); }
      else if (sl.type === 'fact' && text) { part('DID YOU KNOW', base * .42, 800, .75); part(text, base, font[2]); }
      else part(text, base, font[2]);
      if (sl.type === 'quote' && sl.second) part('\u2014 ' + sl.second, base * .52, 600, .85);
      if (sl.type === 'fact' && sl.second) part('Source: ' + sl.second, base * .4, 600, .75);
      if (sl.type === 'question' && sl.second) part(sl.second, base * .5, 600, .85);
      var total = parts.reduce(function (n, p) { return n + p.px * 1.28; }, 0);
      var y = Math.max(60, Math.min(H - total - 60, H * sl.y - total / 2));
      var x = sl.align === 'left' ? 80 + (sl.x - .5) * W : sl.align === 'right' ? W - 80 + (sl.x - .5) * W : W * sl.x;
      c.textAlign = sl.align; c.textBaseline = 'top'; c.fillStyle = ink(sl);
      if (sl.img) { c.shadowColor = 'rgba(0,0,0,.6)'; c.shadowBlur = 14; }
      parts.forEach(function (p) { c.globalAlpha = p.a; c.font = p.w + ' ' + p.px + 'px ' + font[1]; c.fillText(p.t, x, y); y += p.px * 1.28; });
      c.globalAlpha = 1; c.shadowBlur = 0; c.textAlign = 'center'; c.textBaseline = 'middle';
      sl.stickers.forEach(function (st) { c.font = '150px system-ui,sans-serif'; c.fillText(st.e, st.x * W, st.y * H); });
      if (!text && !sl.img && !sl.stickers.length && cv === canvas) { c.fillStyle = ink(sl); c.globalAlpha = .45; c.font = '600 52px ' + font[1]; c.fillText(sl.type === 'photo' ? 'Add a photo below' : HINTS[sl.type] || '', W / 2, H / 2); c.globalAlpha = 1; }
    }
    function redraw() {
      var sl = s(), isVideo = sl.type === 'video';
      video.hidden = !(isVideo && sl.video); canvas.hidden = !video.hidden;
      if (sl.video && video.src !== sl.video.url) video.src = sl.video.url;
      if (!canvas.hidden) draw(sl, canvas);
      var mini = strip.children[at] && strip.children[at].querySelector('canvas');
      if (mini) { var m = mini.getContext('2d'); mini.width = 108; mini.height = 108 * ratio()[1] / 1080; if (canvas.hidden) { m.fillStyle = '#000'; m.fillRect(0, 0, mini.width, mini.height); m.fillStyle = '#fff'; m.font = '40px sans-serif'; m.fillText('\u25b6', 36, mini.height / 2); } else m.drawImage(canvas, 0, 0, mini.width, mini.height); }
    }

    /* drag the words, or a sticker, anywhere on the slide */
    var drag = null;
    function point(e) { var r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; }
    canvas.addEventListener('pointerdown', function (e) {
      var p = point(e), hit = null;
      s().stickers.forEach(function (st) { if (Math.abs(st.x - p.x) < .09 && Math.abs(st.y - p.y) < .07) hit = st; });
      drag = { what: hit || s(), dx: (hit || s()).x - p.x, dy: (hit || s()).y - p.y };
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!drag) return; var p = point(e);
      drag.what.x = Math.max(.05, Math.min(.95, p.x + drag.dx)); drag.what.y = Math.max(.05, Math.min(.95, p.y + drag.dy)); redraw();
    });
    canvas.addEventListener('pointerup', function () { drag = null; });
    canvas.addEventListener('pointercancel', function () { drag = null; });

    function chip(label, on, fn, attrs) { var b = h('button', Object.assign({ type: 'button', 'class': 'sc-chip', 'aria-pressed': String(!!on), text: label, onclick: fn }, attrs || {})); return b; }
    function set(key, value) { s()[key] = value; paintPanel(); redraw(); }
    function paintPanel() {
      var sl = s(), row = [];
      if (panel === 'type') row = TYPES.map(function (t) { return chip(t[1], sl.type === t[0], function () { setType(t[0]); }, { 'data-type': t[0] }); });
      if (panel === 'colour') row = COLOURS.map(function (c, i) { return h('button', { type: 'button', 'class': 'sc-dot', style: 'background:' + c, 'aria-label': 'Background ' + (i + 1), 'aria-pressed': String(sl.colour === i), onclick: function () { set('colour', i); } }); });
      if (panel === 'font') {
        row = FONTS.map(function (f, i) { return chip(f[0], sl.font === i, function () { set('font', i); }); });
        row.push(chip('Align: ' + sl.align, false, function () { set('align', { left: 'center', center: 'right', right: 'left' }[sl.align]); }), chip('A\u2212', false, function () { set('size', Math.max(.5, sl.size - .15)); }), chip('A+', false, function () { set('size', Math.min(1.8, sl.size + .15)); }));
        ['', '#ffffff', '#14122b', '#f4d35e', '#ff5a7a'].forEach(function (c) { row.push(c ? h('button', { type: 'button', 'class': 'sc-dot', style: 'background:' + c, 'aria-label': 'Text colour ' + c, 'aria-pressed': String(sl.ink === c), onclick: function () { set('ink', c); } }) : chip('Auto colour', !sl.ink, function () { set('ink', ''); })); });
      }
      if (panel === 'photo') {
        row = [chip(sl.img ? 'Change photo' : 'Add photos', false, function () { photos.click(); })];
        if (sl.img) row = row.concat(FILTERS.map(function (f, i) { return chip(f[0], sl.filter === i, function () { set('filter', i); }); }), chip(sl.fit === 'cover' ? 'Show whole photo' : 'Fill the frame', false, function () { set('fit', sl.fit === 'cover' ? 'contain' : 'cover'); }), chip('Remove photo', false, function () { set('img', null); }));
      }
      if (panel === 'sticker') row = STICKERS.map(function (e) { return chip(e, false, function () { if (s().stickers.length < 8) s().stickers.push({ e: e, x: .3 + Math.random() * .4, y: .12 + Math.random() * .12 }); redraw(); }, { 'aria-label': 'Sticker ' + e }); }).concat(chip('Clear', false, function () { s().stickers = []; redraw(); }));
      body.replaceChildren.apply(body, row);
      [].forEach.call(tools.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.panel === panel)); b.hidden = s().type === 'video' && b.dataset.panel !== 'type'; });
    }
    function paintFields() {
      var sl = s(), out = [];
      if (sl.type === 'video') out.push(h('button', { type: 'button', 'class': 'fd-btn ghost', text: sl.video ? 'Choose another video' : 'Choose a video', onclick: function () { movie.click(); } }),
        h('p', { 'class': 'fd-hint', text: 'Up to 60 seconds and 20 MB. The file is uploaded as it is, including anything your camera saved in it, such as the location.' }));
      else {
        var text = h('textarea', { rows: sl.type === 'list' ? 3 : 2, maxlength: 400, 'aria-label': 'Words on the slide', placeholder: HINTS[sl.type] });
        text.value = sl.text; text.addEventListener('input', function () { sl.text = text.value; redraw(); });
        out.push(text);
        if (SECOND[sl.type]) {
          var two = h('input', { type: 'text', maxlength: 100, 'aria-label': SECOND[sl.type], placeholder: SECOND[sl.type] });
          two.value = sl.second; two.addEventListener('input', function () { sl.second = two.value; redraw(); }); out.push(two);
        }
      }
      fields.replaceChildren.apply(fields, out);
    }
    function paintStrip() {
      strip.replaceChildren.apply(strip, slides.map(function (sl, i) {
        return h('button', { type: 'button', 'class': 'sc-mini', 'aria-label': 'Slide ' + (i + 1), 'aria-pressed': String(i === at), onclick: function () { at = i; paint(); } }, h('canvas', {}));
      }));
      var keep = at;
      slides.forEach(function (sl, i) { if (i !== keep) { at = i; redraw(); } }); at = keep;
      if (slides.length < MAX_SLIDES) strip.appendChild(h('button', { type: 'button', 'class': 'sc-mini sc-add', 'aria-label': 'Add a slide', onclick: function () { slides.push(blank(s().type === 'video' ? 'text' : s().type)); at = slides.length - 1; slides[at].colour = slides[at - 1].colour; slides[at].font = slides[at - 1].font; paint(); } }, ico('plus')));
      if (slides.length > 1) {
        strip.appendChild(h('button', { type: 'button', 'class': 'sc-chip', text: 'Move left', disabled: at === 0, onclick: function () { slides.splice(at - 1, 0, slides.splice(at, 1)[0]); at--; paint(); } }));
        strip.appendChild(h('button', { type: 'button', 'class': 'sc-chip', text: 'Delete slide', onclick: function () { slides.splice(at, 1); at = Math.min(at, slides.length - 1); paint(); } }));
      }
    }
    function paint() {
      [].forEach.call(kinds.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.kind === kind)); });
      share.textContent = kind === 'story' ? 'Add to story' : 'Share';
      caption.hidden = kind === 'story' && s().type !== 'video';
      paintStrip(); paintFields(); paintPanel(); redraw();
    }
    function setType(type) {
      var sl = s(); if (sl.type === type) return;
      sl.type = type; if (type === 'quote') sl.font = 1;
      if (type === 'video') movie.click(); else if (type === 'photo' && !sl.img) photos.click();
      paint();
    }

    function loadImage(file) {
      return new Promise(function (ok, no) {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return no(new Error('Please choose JPG, PNG or WebP pictures.'));
        var img = new Image(), url = URL.createObjectURL(file);
        img.onload = function () {   /* shrunk here; drawing it also leaves the camera and location data behind */
          var k = Math.min(1, 1920 / Math.max(img.width, img.height)), c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          URL.revokeObjectURL(url); ok(c);
        };
        img.onerror = function () { URL.revokeObjectURL(url); no(new Error('Could not read that picture.')); };
        img.src = url;
      });
    }
    photos.addEventListener('change', function () {
      var files = [].slice.call(photos.files || [], 0, MAX_SLIDES); photos.value = '';
      if (!files.length) return;
      Promise.all(files.map(loadImage)).then(function (list) {
        list.forEach(function (img, i) {
          if (i && slides.length >= MAX_SLIDES) return;
          if (i) { slides.push(blank('photo')); at = slides.length - 1; }
          s().img = img; s().type = 'photo';
        });
        panel = 'photo'; paint();
      }).catch(ctx.fail);
    });
    movie.addEventListener('change', function () {
      var file = movie.files && movie.files[0]; movie.value = '';
      if (!file) return;
      if (!/^video\/(mp4|webm|quicktime)$/.test(file.type)) return toast('Please choose an MP4, WebM or MOV video.');
      if (file.size > MAX_VIDEO) return toast('That video is over 20 MB. Trim it or record it at a lower quality.');
      var url = URL.createObjectURL(file), probe = document.createElement('video');
      probe.muted = true; probe.playsInline = true; probe.preload = 'auto';
      probe.onerror = function () { toast('This browser cannot read that video. An MP4 works best.'); };
      probe.onloadedmetadata = function () {
        if (probe.duration > MAX_SECONDS + 1) return toast('Videos can be up to 60 seconds.');
        var sl = s(); sl.type = 'video'; sl.video = { file: file, url: url, poster: null };
        probe.onseeked = function () {
          var c = document.createElement('canvas'), k = Math.min(1, 1080 / Math.max(probe.videoWidth, probe.videoHeight, 1));
          c.width = Math.round(probe.videoWidth * k) || 1080; c.height = Math.round(probe.videoHeight * k) || 1080;
          c.getContext('2d').drawImage(probe, 0, 0, c.width, c.height); sl.video.poster = c;
        };
        probe.currentTime = Math.min(.2, probe.duration || 0);
        paint();
      };
      probe.src = url;
    });

    /* ---------- publishing ---------- */
    function blobOf(cv) { return new Promise(function (ok, no) { cv.toBlob(function (b) { if (b) ok(b); else no(new Error('Could not prepare the picture.')); }, 'image/jpeg', .86); }); }
    function put(blob, prefix, ext, type) {
      var path = ctx.user.id + '/' + prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.' + ext;
      return ctx.q(ctx.sb.storage.from('community').upload(path, blob, { contentType: type })).then(function () { return ctx.sb.storage.from('community').getPublicUrl(path).data.publicUrl; }, function (e) {
        if (/^video/.test(type) && /mime|not supported|exceeded|too large/i.test(e.message || '')) throw new Error('Video uploads are not switched on for this site yet.');
        throw e;
      });
    }
    function uploadSlide(sl) {
      if (sl.type === 'video') {
        var v = sl.video, ext = v.file.type === 'video/webm' ? 'webm' : v.file.type === 'video/quicktime' ? 'mov' : 'mp4';
        return put(v.file, 'v-', ext, v.file.type).then(function (url) {
          return blobOf(v.poster || document.createElement('canvas')).then(function (b) { return put(b, 'poster-', 'jpg', 'image/jpeg'); }).then(function (poster) { return { video: url, image: poster }; });
        });
      }
      var cv = document.createElement('canvas'); draw(sl, cv);
      return blobOf(cv).then(function (b) { return put(b, 'card-', 'jpg', 'image/jpeg'); }).then(function (url) { return { image: url }; });
    }
    function words(sl) { return [sl.type === 'list' ? sl.second : sl.text, sl.type === 'list' ? sl.text : sl.second].filter(Boolean).join(' \u00b7 ').replace(/[\[\]()\n]+/g, ' ').trim(); }
    function empty(sl) { return sl.type === 'video' ? !sl.video : !sl.text.trim() && !sl.img && !sl.stickers.length; }
    function insert(table, row) {
      return ctx.q(ctx.sb.from('community_' + table).insert(row).select('*, author:community_profiles!community_' + table + '_author_id_fkey' + ctx.who).single())
        .then(function (r) { ctx.done(r, table); });
    }
    function publish() {
      if (busy) return;
      var use = slides.filter(function (sl) { return !empty(sl); });
      if (!use.length) return toast('Add some words, a photo or a video first.');
      if (kind === 'post' && use.length > 1 && use.some(function (sl) { return sl.type === 'video'; })) return toast('A video is posted on its own. Remove the other slides or the video.');
      busy = true; share.disabled = true; share.textContent = 'Sharing\u2026';
      var topic = about && about.value, text = caption.value.trim(), job;
      if (kind === 'story') {
        job = use.reduce(function (before, sl) {
          return before.then(function () {
            return uploadSlide(sl).then(function (u) {
              var row = { author_id: ctx.user.id, body: (sl.type === 'video' ? text : words(sl)).slice(0, 500), image_url: u.video || u.image, theme: 1 };
              if (topic) row.topic = topic;
              return insert('stories', row).then(function () { slides.splice(slides.indexOf(sl), 1); });   /* a retry does not post it twice */
            });
          });
        }, Promise.resolve());
      } else {
        job = use.reduce(function (before, sl) { return before.then(function (all) { return uploadSlide(sl).then(function (u) { u.alt = words(sl).slice(0, 140); all.push(u); return all; }); }); }, Promise.resolve([])).then(function (up) {
          var media = up.map(function (u) { return u.video ? '![video](' + u.video + ')' : '![' + u.alt + '](' + u.image + ')'; });
          var first = use[0], title = (words(first) || text).replace(/\s+/g, ' ').slice(0, 80) || (first.type === 'video' ? 'Video' : 'Photo');
          var row = { author_id: ctx.user.id, title: title, body: media.concat(text ? [text] : []).join('\n\n'), cover_url: up[0].image, status: 'published' };
          if (topic) row.topic = topic;
          if (ctx.hasKinds) row.kind = 'photo';
          return insert('posts', row);
        });
      }
      job.then(function () { d.close(); toast(kind === 'story' ? 'Your story is up for 24 hours.' : 'Posted.'); if (kind === 'post') ctx.home(); })
        .catch(function (e) { busy = false; share.disabled = false; if (!slides.length) slides.push(blank()); at = 0; paint(); ctx.fail(e); });
    }

    [['type', 'Type'], ['colour', 'Colour'], ['font', 'Text'], ['photo', 'Photo'], ['sticker', 'Stickers']].forEach(function (t) {
      tools.appendChild(h('button', { type: 'button', 'data-panel': t[0], text: t[1], onclick: function () { panel = t[0]; paintPanel(); } }));
    });
    slides.push(blank('text'));
    d.appendChild(h('header', {}, h('button', { type: 'button', 'class': 'sc-x', 'aria-label': 'Close', onclick: function () { if (slides.every(empty) && !caption.value || window.confirm('Discard what you made?')) d.close(); } }, ico('close')), kinds, share));
    d.appendChild(h('div', { 'class': 'sc-main' }, h('div', { 'class': 'sc-stage' }, canvas, video), strip, tools, body, fields, h('div', { 'class': 'sc-fields' }, caption, about),
      h('details', { 'class': 'fd-guide' }, h('summary', { text: 'Community guidelines' }), h('ul', {}, ...GUIDE.map(function (x) { return h('li', { text: x }); }))),
      h('p', { 'class': 'fd-hint' }, 'By sharing you follow the guidelines. ', kind === 'post' ? h('a', { href: '../community/index.html#/write/new/article', text: 'Write a long article instead' }) : ''), photos, movie));
    d.addEventListener('close', function () { video.pause(); d.remove(); });
    d.addEventListener('cancel', function (e) { if (!(slides.every(empty) && !caption.value)) e.preventDefault(); });
    document.body.appendChild(d); d.showModal(); paint();
  }
})();
