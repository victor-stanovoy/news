/* SparkNews Community: the post and story editor, in three steps: choose, edit, share.
   Every slide is drawn on a canvas, so what is on screen is exactly what gets posted. */
(function () {
  'use strict';
  window.SparkComposer = { open: open };

  var W = 1080, MAX_SLIDES = 10, MAX_LAYERS = 30, MAX_VIDEO = 20 * 1024 * 1024, MAX_SECONDS = 60;
  var COLOURS = ['#000000', '#ffffff', '#f7f3ea', '#110c4a', '#b31238', '#e8652b', '#f4d35e', '#14503f', '#1d5fa8', '#6b3fa0', '#e58fa8', '#8fd3c1'];
  var FONTS = [['Modern', '"Figtree",system-ui,sans-serif', 800], ['Classic', 'Georgia,"Newsreader",serif', 500], ['Typewriter', '"Courier New",monospace', 700], ['Hand', '"Segoe Print","Bradley Hand",cursive', 700], ['Poster', 'Impact,"Arial Narrow",sans-serif', 400]];
  /* a filter is a set of adjustments: brightness, contrast, saturation, warmth (worked out here, so it works on every phone) */
  var FILTERS = [['Normal', 0, 0, 0, 0], ['Mono', 0, 10, -100, 0], ['Warm', 4, 0, 15, 35], ['Cool', 4, 0, -8, -30], ['Vivid', 0, 15, 45, 0], ['Fade', 14, -18, -20, 8], ['Noir', -8, 40, -100, 0], ['Sunset', 2, 8, 25, 55]];
  var SLIDERS = [['Brightness', 'bright'], ['Contrast', 'contrast'], ['Saturation', 'sat'], ['Warmth', 'warm'], ['Vignette', 'vignette']];
  var SHAPES = { rect: 'M4 6h16v12H4z', circle: ICONS_CIRCLE(), line: 'M4 20L20 4', arrow: 'M4 20L20 4M11 4h9v9' };
  function ICONS_CIRCLE() { return 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'; }
  var RATIOS = [['4:5', 1350], ['1:1', 1080], ['16:9', 608], ['Full', 0]];
  var EMOJI = [['Smileys', '😀 😂 🥹 😊 😍 🤩 😎 🤔 🤯 😴 😭 😡 🥳 🤓 🫠 👀 🙌 👏 👍 👎 🤝 🙏 💪 🫶'],
    ['Nature', '🌍 🌙 ☀️ ⭐ ✨ ⚡ 🔥 🌈 ❄️ 🌊 🌋 🌿 🌵 🌸 🍄 🍂 🐝 🦋 🐙 🐢 🦉 🐋 🐈 🐕'],
    ['Things', '💡 🔭 🔬 🧪 🧬 🛰️ 🚀 🧠 📚 📖 ✏️ 🖋️ 🎨 🎭 🎵 🎬 📷 🏛️ 🗺️ ⏳ 🧩 ♟️ 🏆 🎁'],
    ['Life', '☕ 🍎 🍕 🍜 🍰 ⚽ 🏀 🚲 ✈️ 🚆 🏔️ 🏖️ 🏠 🎉 💬 ❓ ❗ ✅ ❌ ➡️ ❤️ 💛 💙 🖤']];
  /* line icons on a 24 x 24 grid, used both for the buttons here and as stickers */
  var ICONS = {
    heart: 'M12 20s-8-4.9-8-11a4.4 4.4 0 0 1 8-2.5A4.4 4.4 0 0 1 20 9c0 6.1-8 11-8 11z', star: 'M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2-5.6-3-5.6 3 1.2-6.2L3 9.500l6.300-.8z',
    bolt: 'M13 2L5 14h6l-1 8 8-12h-6z', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2', moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
    check: 'M4 12.5l5 5L20 6.500', cross: 'M6 6l12 12M18 6L6 18', right: 'M4 12h15M13 6l6 6-6 6', up: 'M12 20V5M6 11l6-6 6 6', pin: 'M12 21s7-6.2 7-11.500A7 7 0 0 0 5 9.500C5 14.800 12 21 12 21zM12 7.5a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600z',
    music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z', camera: 'M3 8h4l2-3h6l2 3h4v12H3zM12 10.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z', book: 'M3 5c3-1.500 6-1.500 9 .5 3-2 6-2 9-.5v14c-3-1.500-6-1.500-9 .5-3-2-6-2-9-.5zM12 5.500v14',
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 2.500 3.800 5.500 3.800 9s-.8 6.500-3.800 9c-3-2.500-3.800-5.500-3.800-9S9 5.500 12 3z', leaf: 'M5 19C4 9 11 4 20 4c0 10-6 16-15 15zM5 19l8-8', flask: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.700 3h10.600a2 2 0 0 0 1.700-3l-5-9V3M8 15h8',
    bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900V15h7v-1.100A6 6 0 0 0 12 3z', chat: 'M4 5h16v11H10l-5 4v-4H4z', eye: 'M2 12s3.500-6.500 10-6.500S22 12 22 12s-3.500 6.500-10 6.500S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2',
    bell: 'M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4', cloud: 'M7 18a5 5 0 0 1-.5-10 6 6 0 0 1 11.500 1.500A4.300 4.300 0 0 1 17.500 18z', drop: 'M12 3s6 7 6 11.500a6 6 0 0 1-12 0C6 10 12 3 12 3z', mountain: 'M2 20L9 7l4 7 3-4 6 10z', trophy: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1.500 4.500 3.500 4.500M17 6h3c0 3-1.500 4.500-3.500 4.500M12 14v4M8 21h8', flag: 'M5 21V4M5 5h12l-2 4 2 4H5'
  };
  /* icons only used by the editor's own buttons */
  var UI = { back: 'M15 4l-8 8 8 8', close: ICONS.cross, trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6', smile: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 14c2 2.500 6 2.500 8 0M9 9.500v.1M15 9.500v.1',
    image: 'M4 4h16v16H4zM4 17l5-5 4 4 3-3 4 4M15.500 8.500v.1', filter: 'M9 4a6 6 0 1 0 0 12A6 6 0 0 0 9 4zM15 8a6 6 0 1 0 0 12 6 6 0 0 0 0-12z', plus: 'M12 5v14M5 12h14', copy: 'M9 9h11v11H9zM15 9V4H4v11h5', undo: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6', redo: 'M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6', pen: 'M4 20l4-1L20 7l-3-3L5 16zM14 6l3 3', sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4v6M9 14v6', square: 'M5 5h14v14H5z', video: 'M3 6h13v12H3zM16 10l5-3v10l-5-3', shapes: ICONS.star };
  var START = [['photo', 'Photos', 'image'], ['video', 'Video', 'video'], ['text', 'Text', null, 'Aa'], ['quote', 'Quote', null, '“ ”'], ['question', 'Question', null, '?'], ['list', 'List', null, '1.'], ['fact', 'Did you know', 'bulb']];
  var GUIDE = ['Share anything you like: ideas, questions, photos, videos, books, places, projects.', 'If you state a fact, say where it is from.',
    'Be kind. No harassment, hate, sexual content or violence.', 'Use your own words, pictures and videos, or ones you may share. Ask before you post other people.', 'No spam, hidden adverts or personal details.'];

  function text(words, o) { return Object.assign({ kind: 'text', text: words || '', font: 0, colour: '', box: false, align: 'center', size: 1, x: .5, y: .5, r: 0 }, o || {}); }
  function hint(words, o) { return text('', Object.assign({ hint: words }, o)); }
  function preset(type) {
    var sl = { colour: 3, layers: [], img: null, video: null, filter: 0, bright: 0, contrast: 0, sat: 0, warm: 0, vignette: 0, turn: 0, flip: false, zoom: 1, px: 0, py: 0, undo: [], redo: [] };
    if (type === 'quote') { sl.colour = 2; sl.layers = [hint('“Tap to add the quote”', { font: 1, size: 1.1, y: .45 }), hint('Who said it', { size: .55, y: .68 })]; }
    else if (type === 'question') { sl.colour = 4; sl.layers = [text('?', { size: 2.6, y: .3 }), hint('Ask something', { y: .55 })]; }
    else if (type === 'list') { sl.colour = 7; sl.layers = [hint('Title of your list', { y: .2 }), hint('1. Tap to write\n2. One item per line', { size: .7, y: .55, align: 'left', font: 0 })]; }
    else if (type === 'fact') { sl.colour = 8; sl.layers = [text('Did you know?', { size: .55, y: .24, box: true }), hint('Tap to add the fact', { y: .5 }), hint('Source', { size: .42, y: .8 })]; }
    return sl;
  }

  function open(ctx, start) {
    var h = ctx.h, toast = ctx.toast;
    var shape = 0, pen = null, kind = start === 'story' ? 'story' : 'post', step = 'choose', slides = [], at = 0, chosen = null, busy = false;
    var draftId = 'd' + Date.now().toString(36), draftCount = 0, autosave = 0;
    var d = h('dialog', { 'class': 'sc', 'aria-label': 'Create' });
    var canvas = h('canvas', { 'class': 'sc-canvas', 'aria-label': 'Your slide. Tap something to select it, drag to move it.' });
    var video = h('video', { 'class': 'sc-video', controls: true, playsinline: true });
    var caption = h('textarea', { rows: 3, maxlength: 2000, 'aria-label': 'Caption', placeholder: 'Write a caption…' });
    if (window.SparkFields) window.SparkFields.mention(caption, ctx.sb);
    var about = !ctx.hasTopics ? null : h('select', { 'aria-label': 'Topic' }, h('option', { value: '', text: 'No topic' }), ...ctx.TOPICS.map(function (t) { return h('option', { value: t, text: ctx.cap(t) }); }));
    var photos = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/heic,' + (window.SparkRaw ? window.SparkRaw.accept : ''), multiple: true, hidden: true });
    var sound = null;
    var cut = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', hidden: true });
    var movie = h('input', { type: 'file', accept: 'video/mp4,video/webm,video/quicktime', hidden: true });
    var page = h('div', { 'class': 'sc-page' }), stage, strip, extra, bin, shareButton;

    function svg(path) {
      var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', path); s.appendChild(p); return s;
    }
    function button(cls, label, fn, inside) { return h('button', { type: 'button', 'class': cls, 'aria-label': label, title: label, onclick: fn }, inside || label); }
    function tool(icon, label, fn, letters) { return button('sc-tool', label, fn, letters ? h('b', { text: letters }) : svg(UI[icon] || ICONS[icon])); }
    function s() { return slides[at]; }
    function height() {
      if (kind === 'story') return 1920;
      if (RATIOS[shape][1]) return RATIOS[shape][1];
      var first = slides.filter(function (x) { return x.img; })[0];          /* "Full": the photo keeps its own shape */
      return first ? Math.max(565, Math.min(1920, Math.round(1080 * first.img.height / first.img.width))) : 1350;
    }
    /* undo and redo, per slide */
    var KEPT = ['colour', 'img', 'filter', 'bright', 'contrast', 'sat', 'warm', 'vignette', 'turn', 'flip', 'zoom', 'px', 'py'];
    function snap(sl) { var o = { layers: sl.layers.map(function (l) { var c = Object.assign({}, l); if (l.points) c.points = l.points.slice(); return c; }) }; KEPT.forEach(function (k) { o[k] = sl[k]; }); return o; }
    function remember() { var sl = s(); sl.undo.push(snap(sl)); if (sl.undo.length > 40) sl.undo.shift(); sl.redo = []; }
    function travel(from, to) { var sl = s(); if (!sl[from].length) return toast(from === 'undo' ? 'Nothing to undo.' : 'Nothing to redo.'); sl[to].push(snap(sl)); Object.assign(sl, sl[from].pop()); chosen = null; closeTray(); paintExtra(); redraw(); }
    /* the photo with its turn, flip and adjustments worked in; kept until one of them changes */
    function photo(sl) {
      var f = FILTERS[sl.filter], b = f[1] + sl.bright, k = f[2] + sl.contrast, sat = f[3] + sl.sat, warm = f[4] + sl.warm;
      var key = [b, k, sat, warm, sl.turn, sl.flip].join();
      if (sl.done && sl.done.from === sl.img && sl.done.key === key) return sl.done.canvas;
      var img = sl.img, side = sl.turn % 180 !== 0, out = document.createElement('canvas'), g = out.getContext('2d');
      out.width = side ? img.height : img.width; out.height = side ? img.width : img.height;
      g.translate(out.width / 2, out.height / 2); g.rotate(sl.turn * Math.PI / 180); if (sl.flip) g.scale(-1, 1); g.drawImage(img, -img.width / 2, -img.height / 2);
      if (b || k || sat || warm) {
        var data = g.getImageData(0, 0, out.width, out.height), p = data.data, c = 1 + k / 100, m = 1 + sat / 100, add = b * 1.2, w = warm * .5;
        for (var i = 0; i < p.length; i += 4) {
          var grey = p[i] * .299 + p[i + 1] * .587 + p[i + 2] * .114;
          p[i] = (grey + (p[i] - grey) * m - 128) * c + 128 + add + w;
          p[i + 1] = (grey + (p[i + 1] - grey) * m - 128) * c + 128 + add;
          p[i + 2] = (grey + (p[i + 2] - grey) * m - 128) * c + 128 + add - w;
        }
        g.putImageData(data, 0, 0);
      }
      sl.done = { from: sl.img, key: key, canvas: out };
      return out;
    }
    function auto(sl) {
      if (sl.img) return '#ffffff';
      var n = parseInt(COLOURS[sl.colour].slice(1), 16);
      return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150 ? '#14122b' : '#ffffff';
    }
    function lines(c, words, width) {
      var out = [];
      words.split('\n').forEach(function (para) {
        var line = '';
        para.split(' ').forEach(function (word) {
          var next = line ? line + ' ' + word : word;
          if (c.measureText(next).width <= width || !line) line = next; else { out.push(line); line = word; }
          while (c.measureText(line).width > width && line.length > 1) {
            var n = line.length - 1; while (n > 1 && c.measureText(line.slice(0, n)).width > width) n--;
            out.push(line.slice(0, n)); line = line.slice(n);
          }
        });
        out.push(line);
      });
      return out;
    }
    /* draws one layer around its own middle and remembers the area it covers */
    function layer(c, sl, l, H, preview) {
      var cx = l.x * W, cy = l.y * H, w = 0, ht = 0;
      if (l.kind === 'draw') {
        c.save(); c.strokeStyle = l.colour; c.lineWidth = l.width; c.lineCap = c.lineJoin = 'round'; c.beginPath();
        l.points.forEach(function (p, i) { c[i ? 'lineTo' : 'moveTo'](p[0] * W, p[1] * H); });
        if (l.points.length === 1) c.lineTo(l.points[0][0] * W + .1, l.points[0][1] * H);
        c.stroke(); c.restore(); l.box_ = null; return;
      }
      c.save(); c.translate(cx, cy); c.rotate(l.r * Math.PI / 180); c.globalAlpha = l.alpha == null ? 1 : l.alpha;
      if (l.kind === 'shape') {
        w = ht = 400 * l.size; var u = w / 24; c.scale(u, u); c.translate(-12, -12);
        var path = new Path2D(SHAPES[l.name]);
        if (l.filled && (l.name === 'rect' || l.name === 'circle')) { c.fillStyle = l.colour || auto(sl); c.fill(path); }
        else { c.strokeStyle = l.colour || auto(sl); c.lineWidth = 8 / u * Math.max(1, l.size * 1.4); c.lineCap = c.lineJoin = 'round'; c.stroke(path); }
      } else if (l.kind === 'emoji') {
        w = ht = 180 * l.size; c.font = (150 * l.size) + 'px system-ui,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(l.e, 0, 8 * l.size);
      } else if (l.kind === 'icon') {
        w = ht = 200 * l.size; c.scale(w / 24, w / 24); c.translate(-12, -12);
        c.strokeStyle = l.colour || auto(sl); c.lineWidth = 2; c.lineCap = c.lineJoin = 'round'; c.stroke(new Path2D(ICONS[l.name]));
      } else if (l.kind === 'pic') {
        w = 400 * l.size; ht = w * l.img.height / l.img.width; c.drawImage(l.img, -w / 2, -ht / 2, w, ht);
      } else {
        var words = l.text || (preview ? l.hint : '');
        if (words) {
          var font = FONTS[l.font], px = 76 * l.size;
          c.font = font[2] + ' ' + px + 'px ' + font[1]; c.textBaseline = 'middle';
          var rows = lines(c, words, W - 140), lh = px * 1.3, wide = rows.reduce(function (m, r) { return Math.max(m, c.measureText(r).width); }, 0);
          w = wide + 40; ht = rows.length * lh + 16;
          var colour = l.colour || auto(sl);
          if (!l.text) c.globalAlpha *= .5;
          rows.forEach(function (r, i) {
            var y = -ht / 2 + 8 + lh * (i + .5), rw = c.measureText(r).width, x = l.align === 'left' ? -wide / 2 : l.align === 'right' ? wide / 2 - rw : -rw / 2;
            if (l.box) { c.fillStyle = colour; c.fillRect(x - 18, y - lh / 2, rw + 36, lh + 1); c.fillStyle = /^#(f|e|8f)/i.test(colour) ? '#14122b' : '#ffffff'; }
            else { c.fillStyle = colour; if (sl.img) { c.shadowColor = 'rgba(0,0,0,.55)'; c.shadowBlur = 12; } }
            c.textAlign = 'left'; c.fillText(r, x, y); c.shadowBlur = 0;
          });
        }
      }
      c.restore();
      l.box_ = { x: cx - w / 2, y: cy - ht / 2, w: w, h: ht };
    }
    function draw(sl, cv, preview) {
      var H = height(), c = cv.getContext('2d');
      cv.width = W; cv.height = H;
      c.fillStyle = COLOURS[sl.colour]; c.fillRect(0, 0, W, H);
      if (sl.img) {
        var img = photo(sl), k = Math.max(W / img.width, H / img.height) * sl.zoom, w = img.width * k, ht = img.height * k;
        c.drawImage(img, (W - w) / 2 + sl.px * W, (H - ht) / 2 + sl.py * H, w, ht);
      }
      if (sl.vignette) {
        var v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.hypot(W, H) / 2);
        v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,' + sl.vignette / 120 + ')'); c.fillStyle = v; c.fillRect(0, 0, W, H);
      }
      sl.layers.forEach(function (l) { layer(c, sl, l, H, preview); });
      if (preview && drag && drag.moved && drag.l) {   /* guides when something sits in the middle */
        c.save(); c.strokeStyle = '#4aa8ff'; c.lineWidth = 3;
        if (drag.l.x === .5) { c.beginPath(); c.moveTo(W / 2, 0); c.lineTo(W / 2, H); c.stroke(); }
        if (drag.l.y === .5) { c.beginPath(); c.moveTo(0, H / 2); c.lineTo(W, H / 2); c.stroke(); }
        c.restore();
      }
      if (preview && chosen && chosen !== 'photo' && chosen.box_ && sl.layers.indexOf(chosen) >= 0) {
        var b = chosen.box_; c.save(); c.setLineDash([16, 12]); c.lineWidth = 4; c.strokeStyle = '#fff'; c.shadowColor = '#000'; c.shadowBlur = 6; c.strokeRect(b.x, b.y, b.w, b.h); c.restore();
      }
    }
    function redraw() {
      if (step !== 'edit') return;
      var sl = s(); if (!sl.video) draw(sl, canvas, true);
      var mini = strip && strip.children[at] && strip.children[at].querySelector('canvas');
      if (mini) thumb(sl, mini);
    }
    function thumb(sl, mini) {
      var m = mini.getContext('2d'); mini.width = 108; mini.height = Math.round(108 * height() / W);
      if (sl.video) { if (sl.video.poster) m.drawImage(sl.video.poster, 0, 0, mini.width, mini.height); else { m.fillStyle = '#222'; m.fillRect(0, 0, mini.width, mini.height); } return; }
      var full = document.createElement('canvas'); draw(sl, full, true); m.drawImage(full, 0, 0, mini.width, mini.height);
    }

    /* ---------- touching the slide: select, drag, pinch to resize and turn, drop on the bin to delete ---------- */
    var fingers = {}, drag = null, pinch = null;
    function point(e) { var r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, cx: e.clientX, cy: e.clientY }; }
    function hit(p) {
      var x = p.x * W, y = p.y * height(), list = s().layers;
      for (var i = list.length - 1; i >= 0; i--) { var b = list[i].box_; if (b && x >= b.x - 30 && x <= b.x + b.w + 30 && y >= b.y - 30 && y <= b.y + b.h + 30) return list[i]; }
      return null;
    }
    function two() { var k = Object.keys(fingers); if (k.length < 2) return null; var a = fingers[k[0]], b = fingers[k[1]]; return { d: Math.hypot(a.cx - b.cx, a.cy - b.cy), a: Math.atan2(b.cy - a.cy, b.cx - a.cx) * 180 / Math.PI }; }
    canvas.addEventListener('pointerdown', function (e) {
      var p = point(e); fingers[e.pointerId] = p; canvas.setPointerCapture(e.pointerId);
      if (pen) { remember(); pen.line = { kind: 'draw', colour: pen.colour, width: pen.width, points: [[p.x, p.y]] }; s().layers.push(pen.line); return redraw(); }
      var t = two();
      if (t) { var what = chosen && chosen !== 'photo' ? chosen : s().img ? s() : null; if (what) remember(); if (what) pinch = { what: what, d: t.d, a: t.a, size: what.size || what.zoom, r: what.r || 0 }; drag = null; return; }
      var l = hit(p);
      chosen = l || (s().img ? 'photo' : null);
      drag = chosen ? { l: l, x: p.x, y: p.y, ox: l ? l.x : s().px, oy: l ? l.y : s().py, moved: false } : null;
      paintExtra(); redraw();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!fingers[e.pointerId]) return;
      var p = point(e); fingers[e.pointerId] = p;
      if (pen) { if (pen.line) { pen.line.points.push([p.x, p.y]); redraw(); } return; }
      var t = two();
      if (t && pinch) {
        if (pinch.what.kind) { pinch.what.size = Math.max(.25, Math.min(5, pinch.size * t.d / pinch.d)); pinch.what.r = pinch.r + t.a - pinch.a; }
        else pinch.what.zoom = Math.max(.3, Math.min(4, pinch.size * t.d / pinch.d));
        return redraw();
      }
      if (!drag) return;
      var dx = p.x - drag.x, dy = p.y - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > .012) drag.moved = true;
      if (!drag.moved) return;
      if (!drag.saved) { remember(); drag.saved = true; }
      if (drag.l) {
        var nx = Math.max(0, Math.min(1, drag.ox + dx)), ny = Math.max(0, Math.min(1, drag.oy + dy));
        drag.l.x = Math.abs(nx - .5) < .02 ? .5 : nx; drag.l.y = Math.abs(ny - .5) < .015 ? .5 : ny;
        var r = bin.getBoundingClientRect(); bin.hidden = false; drag.over = p.cy > r.top - 24 && Math.abs(p.cx - (r.left + r.width / 2)) < 70; bin.classList.toggle('on', drag.over);
      } else { s().px = drag.ox + dx; s().py = drag.oy + dy; }
      redraw();
    });
    function lift(e) {
      delete fingers[e.pointerId];
      if (Object.keys(fingers).length < 2) pinch = null;
      if (pen) { pen.line = null; return; }
      if (!drag) return;
      var was = drag; drag = null; bin.hidden = true; redraw();
      if (was.over) return remove(was.l);
      if (e.type === 'pointerup' && !was.moved && was.l && was.l.kind === 'text') write(was.l);
    }
    canvas.addEventListener('pointerup', lift);
    canvas.addEventListener('pointercancel', lift);
    function remove(l) {
      var sl = s(); remember();
      if (l === 'photo') sl.img = null; else sl.layers = sl.layers.filter(function (x) { return x !== l; });
      chosen = null; paintExtra(); redraw();
    }
    function add(l) {
      if (s().layers.length >= MAX_LAYERS) return toast('That is as much as one slide holds.');
      remember(); s().layers.push(l); chosen = l; closeTray(); paintExtra(); redraw();
    }

    /* ---------- writing, on top of the slide ---------- */
    function write(l) {
      var fresh = !l, was = l;
      l = Object.assign(text(), l || {});
      var area = h('textarea', { rows: 3, maxlength: 400, 'aria-label': 'Your words', placeholder: l.hint || 'Type…' });
      area.value = l.text;
      var fonts = h('div', { 'class': 'sc-fonts' }), dots = h('div', { 'class': 'sc-dots' });
      var align = button('sc-tool', 'Alignment', function () { l.align = { left: 'center', center: 'right', right: 'left' }[l.align]; look(); }, svg('M4 6h16M7 12h10M4 18h16'));
      var boxed = button('sc-tool', 'Highlight', function () { l.box = !l.box; look(); }, h('b', { text: 'A' }));
      var size = h('input', { type: 'range', min: '35', max: '220', 'aria-label': 'Text size', 'class': 'sc-size' });
      size.value = l.size * 100; size.addEventListener('input', function () { l.size = size.value / 100; look(); });
      function look() {
        var colour = l.colour || '#ffffff';
        area.style.fontFamily = FONTS[l.font][1]; area.style.fontWeight = FONTS[l.font][2]; area.style.textAlign = l.align; area.style.fontSize = Math.max(14, Math.min(44, 26 * l.size)) + 'px';
        area.style.color = l.box ? (/^#(f|e|8f)/i.test(colour) ? '#14122b' : '#fff') : colour; area.style.background = l.box ? colour : 'transparent';
        boxed.setAttribute('aria-pressed', String(l.box));
        [].forEach.call(fonts.children, function (b, i) { b.setAttribute('aria-pressed', String(i === l.font)); });
        [].forEach.call(dots.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.c === l.colour)); });
      }
      FONTS.forEach(function (f, i) { fonts.appendChild(button('sc-font', f[0], function () { l.font = i; look(); area.focus(); })); fonts.lastChild.style.fontFamily = f[1]; });
      [''].concat(COLOURS).forEach(function (c) {
        var b = button('sc-dot' + (c ? '' : ' auto'), c ? 'Colour ' + c : 'Automatic colour', function () { l.colour = c; look(); }, ' '); b.dataset.c = c; if (c) b.style.background = c; dots.appendChild(b);
      });
      var over = h('div', { 'class': 'sc-write' });
      function done() {
        l.text = area.value.replace(/\s+$/, ''); over.remove();
        var list = s().layers;
        if (!l.text && !l.hint) { s().layers = list.filter(function (x) { return x !== was; }); chosen = null; }
        else if (fresh) add(l); else { remember(); Object.assign(was, l); chosen = was; }
        paintExtra(); redraw();
      }
      over.appendChild(h('div', { 'class': 'sc-bar' }, align, boxed, button('sc-next', 'Done', done)));
      over.appendChild(size); over.appendChild(area); over.appendChild(fonts); over.appendChild(dots);
      over.done = done; d.appendChild(over); look(); area.focus();
    }

    /* ---------- the bottom sheet for emoji, icons, filters and backgrounds ---------- */
    var tray = null;
    function closeTray() { if (tray) { tray.remove(); tray = null; } }
    function openTray(title, content) {
      closeTray();
      tray = h('div', { 'class': 'sc-tray' }, h('div', { 'class': 'sc-bar' }, h('b', { text: title }), button('sc-tool', 'Close', closeTray, svg(UI.close))), content);
      d.appendChild(tray);
    }
    function emojiTray() {
      var own = h('input', { type: 'text', 'aria-label': 'Type any emoji or symbol', placeholder: 'Or type any emoji or symbol', maxlength: 16 });
      var go = button('sc-next', 'Add', function () { var v = own.value.trim(); if (v) add({ kind: 'emoji', e: v, size: 1, x: .5, y: .5, r: 0 }); });
      openTray('Emoji', h('div', { 'class': 'sc-scroll' }, h('div', { 'class': 'sc-own' }, own, go),
        ...EMOJI.map(function (g) { return h('div', {}, h('p', { text: g[0] }), h('div', { 'class': 'sc-grid' }, ...g[1].split(' ').map(function (e) { return button('', e, function () { add({ kind: 'emoji', e: e, size: 1, x: .5, y: .5, r: 0 }); }); }))); })));
    }
    function iconTray() {
      openTray('Icons', h('div', { 'class': 'sc-scroll' }, h('div', { 'class': 'sc-grid' }, ...Object.keys(ICONS).map(function (n) { return button('', n, function () { add({ kind: 'icon', name: n, colour: '', size: 1, x: .5, y: .5, r: 0 }); }, svg(ICONS[n])); }))));
    }
    function filterTray() {
      if (!s().img) return toast('Filters work on a photo. Add one with the picture button.');
      openTray('Filters', h('div', { 'class': 'sc-row' }, ...FILTERS.map(function (f, i) {
        var m = h('canvas', { width: 90, height: 90 }), g = m.getContext('2d'), img = s().img, k = Math.max(90 / img.width, 90 / img.height);
        var small = document.createElement('canvas'); small.width = small.height = 90;
        small.getContext('2d').drawImage(img, (90 - img.width * k) / 2, (90 - img.height * k) / 2, img.width * k, img.height * k);
        g.drawImage(photo({ img: small, filter: i, bright: 0, contrast: 0, sat: 0, warm: 0, turn: 0, flip: false }), 0, 0);
        return button('sc-filter', f[0], function () { remember(); s().filter = i; redraw(); }, h('span', {}, m, f[0]));
      })));
    }
    function adjustTray() {
      if (!s().img) return toast('Adjust works on a photo. Add one with the picture button.');
      remember();
      var sl = s();
      openTray('Adjust photo', h('div', { 'class': 'sc-scroll' }, ...SLIDERS.map(function (a) {
        var input = h('input', { type: 'range', min: a[1] === 'vignette' ? '0' : '-60', max: a[1] === 'vignette' ? '100' : '60', 'aria-label': a[0] });
        input.value = sl[a[1]];
        input.addEventListener('input', function () { sl[a[1]] = Number(input.value); redraw(); });
        return h('label', { 'class': 'sc-slider' }, h('span', { text: a[0] }), input);
      }), h('div', { 'class': 'sc-row' }, button('sc-link', 'Turn 90°', function () { sl.turn = (sl.turn + 90) % 360; redraw(); }), button('sc-link', 'Mirror', function () { sl.flip = !sl.flip; redraw(); }),
        button('sc-link', 'Reset', function () { SLIDERS.forEach(function (a) { sl[a[1]] = 0; }); sl.turn = 0; sl.flip = false; adjustTray(); redraw(); }))));
    }
    function shapeTray() {
      function put_(name, filled) { add({ kind: 'shape', name: name, filled: filled, colour: '', size: 1, x: .5, y: .5, r: 0 }); }
      openTray('Shapes', h('div', { 'class': 'sc-row' }, ...[['rect', false], ['rect', true], ['circle', false], ['circle', true], ['line', false], ['arrow', false]].map(function (x) {
        var icon = svg(SHAPES[x[0]]); if (x[1]) icon.style.fill = 'currentColor';
        return button('sc-tool', (x[1] ? 'Solid ' : '') + x[0], function () { put_(x[0], x[1]); }, icon);
      })));
    }
    /* drawing with a finger: everything else waits until Done */
    function drawTray() {
      pen = { colour: '#ffffff', width: 14, line: null }; chosen = null; paintExtra(); redraw();
      var width = h('input', { type: 'range', min: '4', max: '70', 'aria-label': 'Brush size' }); width.value = pen.width;
      width.addEventListener('input', function () { pen.width = Number(width.value); });
      var dots = h('div', { 'class': 'sc-row' }, ...COLOURS.map(function (c) {
        var b = button('sc-dot', 'Brush colour ' + c, function () { pen.colour = c; [].forEach.call(dots.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); }); }, ' '); b.style.background = c; return b;
      }));
      extra.replaceChildren(h('label', {}, 'Brush', width), button('sc-link', 'Undo line', function () { travel('undo', 'redo'); }), button('sc-next', 'Done drawing', function () { pen = null; paintExtra(); redraw(); }), dots);
      dots.classList.add('sc-full');
    }
    function colourTray() {
      remember();
      openTray('Background', h('div', { 'class': 'sc-row' }, ...COLOURS.map(function (c, i) { var b = button('sc-dot', 'Background ' + (i + 1), function () { s().colour = i; redraw(); }, ' '); b.style.background = c; return b; })));
    }

    /* what can be done with whatever is selected */
    function paintExtra() {
      if (step !== 'edit') return;
      var sl = s(), out = [];
      if (sl.video) out.push(button('sc-link', 'Choose another video', function () { movie.click(); }), h('small', { text: 'Uploaded as it is, including any location your camera saved in it.' }));
      else if (chosen && chosen !== 'photo') {
        var size = h('input', { type: 'range', min: '25', max: '400', 'aria-label': 'Size' }), turn = h('input', { type: 'range', min: '-180', max: '180', 'aria-label': 'Turn' });
        size.value = chosen.size * 100; turn.value = chosen.r;
        size.addEventListener('input', function () { chosen.size = size.value / 100; redraw(); });
        turn.addEventListener('input', function () { chosen.r = Number(turn.value); redraw(); });
        var fade = h('input', { type: 'range', min: '15', max: '100', 'aria-label': 'Opacity' }); fade.value = (chosen.alpha == null ? 1 : chosen.alpha) * 100;
        fade.addEventListener('input', function () { chosen.alpha = fade.value / 100; redraw(); });
        [size, turn, fade].forEach(function (i) { i.addEventListener('pointerdown', remember); });
        out.push(h('label', {}, 'Size', size), h('label', {}, 'Turn', turn), h('label', {}, 'Opacity', fade),
          button('sc-link', 'To front', function () { remember(); var l = s().layers; l.push(l.splice(l.indexOf(chosen), 1)[0]); redraw(); }),
          button('sc-link', 'To back', function () { remember(); var l = s().layers; l.unshift(l.splice(l.indexOf(chosen), 1)[0]); redraw(); }));
        if (chosen.kind === 'text') out.push(button('sc-link', 'Edit', function () { write(chosen); }));
        if (chosen.kind === 'icon' || chosen.kind === 'shape') out.push(h('div', { 'class': 'sc-row' }, ...COLOURS.map(function (c) { var b = button('sc-dot', 'Colour ' + c, function () { remember(); chosen.colour = c; redraw(); }, ' '); b.style.background = c; return b; })));
        out.push(button('sc-link', 'Duplicate', function () { var copy = Object.assign({}, chosen, { x: Math.min(1, chosen.x + .06), y: Math.min(1, chosen.y + .06) }); delete copy.hint; add(copy); }),
          button('sc-link red', 'Delete', function () { remove(chosen); }));
      } else if (sl.img) {
        var zoom = h('input', { type: 'range', min: '30', max: '300', 'aria-label': 'Zoom photo' }); zoom.value = sl.zoom * 100;
        zoom.addEventListener('pointerdown', remember);
        zoom.addEventListener('input', function () { sl.zoom = zoom.value / 100; redraw(); });
        out.push(h('label', {}, 'Zoom', zoom), button('sc-link red', 'Delete photo', function () { remove('photo'); }));
      } else out.push(h('small', { text: 'Tap an item to change or delete it.' }));
      extra.replaceChildren.apply(extra, out);
    }
    function paintStrip() {
      strip.replaceChildren.apply(strip, slides.map(function (sl, i) {
        var m = h('canvas', {}); thumb(sl, m);
        return h('button', { type: 'button', 'class': 'sc-mini', 'aria-label': 'Slide ' + (i + 1), 'aria-pressed': String(i === at), onclick: function () { at = i; chosen = null; go('edit'); } }, m);
      }));
      if (slides.length < MAX_SLIDES) strip.appendChild(button('sc-mini add', 'Add a slide', function () { var n = preset('text'); n.colour = s().colour; slides.push(n); at = slides.length - 1; chosen = null; go('edit'); }, svg(UI.plus)));
      if (at > 0) strip.appendChild(tool('back', 'Move this slide earlier', function () { slides.splice(at - 1, 0, slides.splice(at, 1)[0]); at--; go('edit'); }));
      strip.appendChild(tool('trash', 'Delete this slide', function () {
        if (!empty(s()) && !window.confirm('Delete this slide?')) return;
        slides.splice(at, 1); chosen = null;
        if (!slides.length) return go('choose');
        at = Math.min(at, slides.length - 1); go('edit');
      }));
    }

    /* ---------- the three steps ---------- */
    function header(left, title, right) { return h('div', { 'class': 'sc-bar' }, left, h('b', { text: title }), right || h('span')); }
    function leave() {                              /* nothing is thrown away: closing keeps a draft */
      if (busy || slides.every(empty) && !caption.value.trim()) return d.close();
      saveDraft().then(function () { toast('Saved to your drafts.'); d.close(); }, function () { if (window.confirm('A draft could not be saved on this device. Discard what you made?')) d.close(); });
    }
    function go(next) {
      step = next; pen = null; drag = null; closeTray(); video.pause();
      if (step === 'choose') {
        page.replaceChildren(header(tool('close', 'Close', leave), kind === 'story' ? 'New story' : 'New post'),
          draftsButton(),
          h('div', { 'class': 'sc-choose' }, ...START.map(function (t) {
            return button('sc-start', t[1], function () { begin(t[0]); }, h('span', {}, t[2] ? svg(UI[t[2]] || ICONS[t[2]]) : h('i', { text: t[3] }), t[1]));
          })),
          h('div', { 'class': 'sc-kinds', role: 'group', 'aria-label': 'What to make' }, ...[['post', 'POST'], ['story', 'STORY']].map(function (k) {
            var b = button('', k[1], function () { kind = k[0]; go('choose'); }); b.dataset.kind = k[0]; b.setAttribute('aria-pressed', String(kind === k[0])); return b;
          })));
      } else if (step === 'edit') {
        var sl = s();
        stage = h('div', { 'class': 'sc-stage' });
        strip = h('div', { 'class': 'sc-strip' }); extra = h('div', { 'class': 'sc-extra' });
        bin = h('div', { 'class': 'sc-bin', hidden: true }, svg(UI.trash));
        if (sl.video) { video.src = sl.video.url; stage.appendChild(video); }
        else {
          stage.appendChild(canvas);
          stage.appendChild(h('div', { 'class': 'sc-side' }, tool(null, 'Add text', function () { write(); }, 'Aa'), tool('smile', 'Add emoji', emojiTray), tool('shapes', 'Add an icon', iconTray),
            tool('image', sl.img ? 'Add a picture on top' : 'Add a photo', function () { (s().img ? cut : photos).click(); }), tool('filter', 'Filters', filterTray), tool('sliders', 'Adjust the photo', adjustTray), tool('pen', 'Draw', drawTray), tool('square', 'Add a shape', shapeTray),
            button('sc-tool', 'Background colour', colourTray, h('i', { 'class': 'sc-wheel' }))));
          stage.appendChild(bin);
        }
        var middle = h('span', { 'class': 'sc-history' }, tool('undo', 'Undo', function () { travel('undo', 'redo'); }), tool('redo', 'Redo', function () { travel('redo', 'undo'); }),
          kind === 'post' ? button('sc-ratio', 'Shape of the post', function () { shape = (shape + 1) % RATIOS.length; go('edit'); }, h('span', { text: RATIOS[shape][0] })) : null);
        page.replaceChildren(h('div', { 'class': 'sc-bar' }, tool('back', 'Back', function () { go('choose'); }), middle, button('sc-next', 'Next', next_)), stage, extra, strip);
        paintStrip(); paintExtra(); redraw();
      } else share();
    }
    function begin(type) {
      if (type === 'photo') return photos.click();
      if (type === 'video') return movie.click();
      /* coming back to this step adds to what is there */
      var n = preset(type);
      if (slides.length >= MAX_SLIDES) return go('edit');
      slides.push(n); at = slides.length - 1; chosen = null; go('edit');
      if (type === 'text') write();
    }
    function next_() {
      if (!slides.some(function (sl) { return !empty(sl); })) return toast('Add some words, a photo or a video first.');
      if (kind === 'post' && slides.length > 1 && slides.some(function (sl) { return sl.video; })) return toast('A video is posted on its own. Delete the other slides or the video.');
      chosen = null; go('share');
    }
    function share() {
      var use = slides.filter(function (sl) { return !empty(sl); }), video_ = use.some(function (sl) { return sl.video; });
      shareButton = button('sc-share', kind === 'story' ? 'Add to your story' : 'Share', publish);
      page.replaceChildren(header(tool('back', 'Back to editing', function () { go('edit'); }), kind === 'story' ? 'Your story' : 'New post'),
        h('div', { 'class': 'sc-last' },
          h('div', { 'class': 'sc-row' }, ...use.map(function (sl) { var m = h('canvas', { 'class': 'sc-thumb' }); thumb(sl, m); return m; })),
          kind === 'post' || video_ ? caption : null, about, soundRow(),
          h('div', { 'class': 'sc-rules' }, h('h3', { text: 'Before you share' }), h('ul', {}, ...GUIDE.map(function (g) { return h('li', { text: g }); })),
            h('p', {}, h('a', { href: '../community/rules.html', target: '_blank', rel: 'noopener', text: 'Read the full community rules' }))),
          shareButton, kind === 'post' ? h('a', { 'class': 'sc-long', href: '../community/index.html#/write/new/article', text: 'Writing something long? Use the article editor' }) : null));
    }

    function soundRow() {
      if (!window.SparkSound || slides.some(function (sl) { return sl.video; })) return null;
      var row = h('div', { 'class': 'sc-row' });
      function paint() {
        row.replaceChildren(sound ? window.SparkSound.chip(sound) : '', button('sc-link', sound ? 'Change sound' : 'Add a sound', function () { window.SparkSound.pick(function (s) { sound = s; paint(); }); }),
          sound ? button('sc-link', 'Remove sound', function () { window.SparkSound.stop(); sound = null; paint(); }) : '');
      }
      paint(); return row;
    }

    /* ---------- drafts, kept on this device only ---------- */
    var PLAIN = ['colour', 'filter', 'bright', 'contrast', 'sat', 'warm', 'vignette', 'turn', 'flip', 'zoom', 'px', 'py'];
    function store(mode, work) {
      return new Promise(function (ok, no) {
        if (!window.indexedDB) return no(new Error('no storage'));
        var open_ = indexedDB.open('spark-drafts', 1);
        open_.onupgradeneeded = function () { open_.result.createObjectStore('drafts', { keyPath: 'id' }); };
        open_.onerror = function () { no(open_.error); };
        open_.onsuccess = function () {
          var db = open_.result, tx = db.transaction('drafts', mode), req = work(tx.objectStore('drafts'));
          tx.oncomplete = function () { db.close(); ok(req && req.result); };
          tx.onerror = tx.onabort = function () { db.close(); no(tx.error); };
        };
      });
    }
    function drafts() { return store('readonly', function (s_) { return s_.getAll(); }).then(function (all) { return all.filter(function (x) { return x.owner === ctx.user.id; }).sort(function (a, b) { return b.at - a.at; }); }); }
    function removeDraft(id) { return store('readwrite', function (s_) { s_.delete(id); }).catch(function () {}); }
    function pack(canvas_) { return new Promise(function (ok, no) { canvas_.toBlob(function (b) { if (b) ok(b); else no(new Error('too big')); }, 'image/png'); }); }
    function unpack(blob) { return createImageBitmap(blob).then(function (bm) { var c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); return c; }); }
    function saveDraft() {
      var use = slides.filter(function (sl) { return !empty(sl); });
      return Promise.all(use.map(function (sl) {
        var o = {}; PLAIN.forEach(function (k) { o[k] = sl[k]; });
        var jobs = [(sl.img ? pack(sl.img) : Promise.resolve(null)).then(function (b) { o.img = b; })];
        o.layers = sl.layers.map(function (l) {
          var c = Object.assign({}, l);
          if (l.img) jobs.push(pack(l.img).then(function (b) { c.img = b; }));
          return c;
        });
        if (sl.video) jobs.push((sl.video.poster ? pack(sl.video.poster) : Promise.resolve(null)).then(function (p) { o.video = { file: sl.video.file, poster: p }; }));
        return Promise.all(jobs).then(function () { return o; });
      })).then(function (packed) {
        var small = document.createElement('canvas'), big = document.createElement('canvas');
        if (use[0] && !use[0].video) { draw(use[0], big, false); small.width = 120; small.height = Math.round(120 * big.height / big.width); small.getContext('2d').drawImage(big, 0, 0, small.width, small.height); }
        var item = { id: draftId, owner: ctx.user.id, at: Date.now(), kind: kind, shape: shape, caption: caption.value, topic: about ? about.value : '', sound: sound,
          thumb: small.width > 0 && use[0] && !use[0].video ? small.toDataURL('image/jpeg', .7) : '', slides: packed };
        return store('readwrite', function (s_) { s_.put(item); }).then(drafts).then(function (all) { return Promise.all(all.slice(20).map(function (x) { return removeDraft(x.id); })); });
      });
    }
    function openDraft(item) {
      return Promise.all(item.slides.map(function (o) {
        var sl = preset('photo'); PLAIN.forEach(function (k) { if (o[k] !== undefined) sl[k] = o[k]; });
        var jobs = [];
        if (o.img) jobs.push(unpack(o.img).then(function (c) { sl.img = c; }));
        sl.layers = o.layers.map(function (l) { var c = Object.assign({}, l); if (l.img) jobs.push(unpack(l.img).then(function (i) { c.img = i; })); return c; });
        if (o.video) jobs.push((o.video.poster ? unpack(o.video.poster) : Promise.resolve(null)).then(function (p) { sl.video = { file: o.video.file, url: URL.createObjectURL(o.video.file), poster: p }; }));
        return Promise.all(jobs).then(function () { return sl; });
      })).then(function (list_) {
        slides = list_; at = 0; chosen = null; draftId = item.id; kind = item.kind; shape = item.shape || 0; caption.value = item.caption || ''; if (about) about.value = item.topic || ''; sound = item.sound || null;
        go(slides.length ? 'edit' : 'choose');
      });
    }
    function draftsButton() {
      var b = button('sc-link sc-drafts', 'Drafts', showDrafts); b.hidden = true;
      drafts().then(function (all) { draftCount = all.length; b.hidden = !all.length; b.textContent = 'Drafts (' + all.length + ')'; }, function () {});
      return b;
    }
    function showDrafts() {
      drafts().then(function (all) {
        if (!all.length) return go('choose');
        page.replaceChildren(header(tool('back', 'Back', function () { go('choose'); }), 'Drafts'),
          h('div', { 'class': 'sc-draftlist' }, ...all.map(function (x) {
            var row = h('div', { 'class': 'sc-draft' });
            row.appendChild(button('sc-draft-open', 'Open draft', function () { openDraft(x).catch(ctx.fail); }, h('span', {}, x.thumb ? h('img', { src: x.thumb, alt: '' }) : h('i', { text: x.kind === 'story' ? 'Story' : 'Post' }),
              h('span', {}, h('b', { text: x.caption.trim().slice(0, 60) || (x.kind === 'story' ? 'Story' : 'Post') + ' draft' }), h('small', { text: new Date(x.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) })))));
            row.appendChild(button('sc-link', 'Delete', function () { if (window.confirm('Delete this draft?')) removeDraft(x.id).then(showDrafts); }));
            return row;
          })), h('p', { 'class': 'sc-note', text: 'Drafts are kept on this device only.' }));
      }, ctx.fail);
    }
    /* switching away from the tab keeps the work too */
    function onHide() { if (document.hidden && !busy && slides.some(function (sl) { return !empty(sl); })) saveDraft().catch(function () {}); }
    document.addEventListener('visibilitychange', onHide);

    /* ---------- files ---------- */
    function loadImage(file) {
      if (window.SparkRaw && window.SparkRaw.is(file)) return window.SparkRaw.preview(file).then(function (r) { return decode(r.blob, r.turn); });
      if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) return Promise.reject(new Error('Please choose JPG, PNG, WebP, HEIC or camera RAW pictures.'));
      return decode(file, 1);
    }
    function decode(file, orient) {
      return new Promise(function (ok, no) {
        var img = new Image(), url = URL.createObjectURL(file);
        img.onload = function () {   /* redrawn here, which leaves the camera and location data behind */
          var k = Math.min(1, 1920 / Math.max(img.width, img.height)), c = document.createElement('canvas');
          var w = Math.round(img.width * k), hh = Math.round(img.height * k), side = orient === 6 || orient === 8, g = c.getContext('2d');
          c.width = side ? hh : w; c.height = side ? w : hh;
          g.translate(c.width / 2, c.height / 2); g.rotate(orient === 6 ? Math.PI / 2 : orient === 8 ? -Math.PI / 2 : orient === 3 ? Math.PI : 0); g.drawImage(img, -w / 2, -hh / 2, w, hh);
          URL.revokeObjectURL(url); ok(c);
        };
        img.onerror = function () { URL.revokeObjectURL(url); no(new Error('This browser cannot read that picture. A JPG works everywhere.')); };
        img.src = url;
      });
    }
    photos.addEventListener('change', function () {
      var files = [].slice.call(photos.files || [], 0, MAX_SLIDES); photos.value = '';
      if (!files.length) return;
      Promise.all(files.map(loadImage)).then(function (list) {
        var here = step === 'edit' && !s().video && !s().img;   /* the picture button fills the slide in front of you */
        list.forEach(function (img, i) {
          var sl = here && !i ? s() : null;
          if (!sl) { if (slides.length >= MAX_SLIDES) return; sl = preset('photo'); slides.push(sl); if (!i) at = slides.length - 1; }
          sl.img = img;
        });
        chosen = null; go('edit');
      }).catch(ctx.fail);
    });
    cut.addEventListener('change', function () {
      var file = cut.files && cut.files[0]; cut.value = '';
      if (file) loadImage(file).then(function (img) { add({ kind: 'pic', img: img, size: 1, x: .5, y: .5, r: 0 }); }).catch(ctx.fail);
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
        var clip = { file: file, url: url, poster: null };
        probe.onseeked = function () {
          var c = document.createElement('canvas'), k = Math.min(1, 1080 / Math.max(probe.videoWidth, probe.videoHeight, 1));
          c.width = Math.round(probe.videoWidth * k) || 1080; c.height = Math.round(probe.videoHeight * k) || 1080;
          c.getContext('2d').drawImage(probe, 0, 0, c.width, c.height); clip.poster = c;
          if (step === 'edit') paintStrip();
        };
        if (step === 'edit' && s().video) s().video = clip;
        else { if (slides.length >= MAX_SLIDES) return; var sl = preset('video'); sl.video = clip; slides.push(sl); at = slides.length - 1; }
        chosen = null; go('edit');
        probe.currentTime = Math.min(.2, probe.duration || 0);
      };
      probe.src = url;
    });

    /* ---------- publishing ---------- */
    function written(sl) { return sl.layers.filter(function (l) { return l.kind === 'text' && l.text && l.text !== '?' && l.text !== 'Did you know?'; }).map(function (l) { return l.text; }).join(' · ').replace(/[\[\]()\n]+/g, ' ').trim(); }
    function empty(sl) { return !sl.video && !sl.img && !sl.layers.some(function (l) { return l.kind !== 'text' || (l.text && l.text !== '?' && l.text !== 'Did you know?'); }); }
    function blobOf(cv) { return new Promise(function (ok, no) { cv.toBlob(function (b) { if (b) ok(b); else no(new Error('Could not prepare the picture.')); }, 'image/jpeg', .86); }); }
    function put(blob, prefix, ext, type) {
      var path = ctx.user.id + '/' + prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.' + ext;
      return ctx.q(ctx.sb.storage.from('community').upload(path, blob, { contentType: type })).then(function () { return ctx.sb.storage.from('community').getPublicUrl(path).data.publicUrl; });
    }
    function uploadSlide(sl) {
      if (sl.video) {
        var v = sl.video, ext = v.file.type === 'video/webm' ? 'webm' : v.file.type === 'video/quicktime' ? 'mov' : 'mp4';
        return put(v.file, 'v-', ext, v.file.type).then(function (url) {
          return blobOf(v.poster || document.createElement('canvas')).then(function (b) { return put(b, 'poster-', 'jpg', 'image/jpeg'); }).then(function (poster) { return { video: url, image: poster }; });
        });
      }
      var cv = document.createElement('canvas'); draw(sl, cv, false);
      return blobOf(cv).then(function (b) { return put(b, 'card-', 'jpg', 'image/jpeg'); }).then(function (url) { return { image: url }; });
    }
    function insert(table, row) {
      return ctx.q(ctx.sb.from('community_' + table).insert(row).select('*, author:community_profiles!community_' + table + '_author_id_fkey' + ctx.who).single())
        .then(function (r) { ctx.done(r, table); });
    }
    function publish() {
      if (busy) return;
      var use = slides.filter(function (sl) { return !empty(sl); });
      busy = true; shareButton.disabled = true; shareButton.textContent = 'Sharing…';
      var topic = about && about.value, words = caption.value.trim(), job;
      if (kind === 'story') {
        job = use.reduce(function (before, sl) {
          return before.then(function () {
            return uploadSlide(sl).then(function (u) {
              var row = { author_id: ctx.user.id, body: (sl.video ? words : written(sl)).slice(0, 500), image_url: u.video || u.image, theme: 1 };
              if (topic) row.topic = topic;
              if (sound && !sl.video) row.sound = sound;
              return insert('stories', row).then(function () { slides.splice(slides.indexOf(sl), 1); });   /* a retry does not post it twice */
            });
          });
        }, Promise.resolve());
      } else {
        job = use.reduce(function (before, sl) { return before.then(function (all) { return uploadSlide(sl).then(function (u) { u.alt = written(sl).slice(0, 140); all.push(u); return all; }); }); }, Promise.resolve([])).then(function (up) {
          var media = up.map(function (u) { return u.video ? '![video](' + u.video + ')' : '![' + u.alt + '](' + u.image + ')'; });
          var title = (written(use[0]) || words).replace(/\s+/g, ' ').slice(0, 80) || (use[0].video ? 'Video' : 'Photo');
          var row = { author_id: ctx.user.id, title: title, body: media.concat(words ? [words] : []).join('\n\n'), cover_url: up[0].image, status: 'published' };
          if (topic) row.topic = topic;
          if (ctx.hasKinds) row.kind = 'photo';
          if (sound && !use[0].video) row.sound = sound;
          return insert('posts', row);
        });
      }
      job.then(function () { removeDraft(draftId); d.close(); toast(kind === 'story' ? 'Your story is up for 24 hours.' : 'Posted.'); if (kind === 'post') ctx.home(); })
        .catch(function (e) { busy = false; at = 0; if (slides.length) go('share'); else go('choose'); ctx.fail(e); });
    }

    d.appendChild(page); d.appendChild(photos); d.appendChild(cut); d.appendChild(movie);
    d.addEventListener('close', function () { video.pause(); document.removeEventListener('visibilitychange', onHide); d.remove(); });
    d.addEventListener('cancel', function (e) {   /* Escape closes what is on top first */
      e.preventDefault();
      var over = d.querySelector('.sc-write');
      if (over) over.done(); else if (tray) closeTray(); else leave();
    });
    d.addEventListener('keydown', function (e) {
      if ((e.key === 'Delete' || e.key === 'Backspace') && step === 'edit' && chosen && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); remove(chosen); }
    });
    document.body.appendChild(d); d.showModal(); go('choose');
  }
})();
