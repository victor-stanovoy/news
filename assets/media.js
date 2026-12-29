/* Sounds (our own public-domain loops, plus openly licensed ones searched on Openverse) and camera RAW photos.
   Shared by the feed and its editor. */
(function () {
  'use strict';
  var ROOT = document.currentScript ? document.currentScript.src.replace(/media\.js.*$/, '') : '../assets/';
  var GROUPS = {
    'Calm': [['harp', 'Harp'], ['flute-meadow', 'Flute meadow'], ['soft-pad', 'Soft chords'], ['music-box', 'Music box'], ['focus', 'Deep focus'], ['first-light', 'First light'], ['still-water', 'Still water'], ['paper-boats', 'Paper boats'], ['slow-snow', 'Slow snow'], ['long-evening', 'Long evening'], ['lantern', 'Lantern'], ['northern-sky', 'Northern sky'], ['tea-time', 'Tea time']],
    'Piano': [['piano-waltz', 'Piano waltz'], ['quiet-piano', 'Quiet piano'], ['old-letters', 'Old letters'], ['rain-window', 'Rain on the window'], ['little-waltz', 'Little waltz'], ['sunday-walk', 'Sunday walk'], ['winter-song', 'Winter song']],
    'Guitar': [['morning-guitar', 'Morning guitar'], ['campfire', 'Campfire'], ['sunny-pop', 'Sunny day'], ['back-porch', 'Back porch'], ['road-trip', 'Road trip'], ['slow-river', 'Slow river'], ['island-day', 'Island day'], ['old-town', 'Old town']],
    'Jazz and bossa': [['jazz-cafe', 'Jazz caf\u00e9'], ['late-table', 'Late table'], ['blue-hour', 'Blue hour'], ['bossa-terrace', 'Terrace bossa'], ['corner-club', 'Corner club']],
    'Lo-fi': [['lofi', 'Slow beat'], ['book-shop', 'Book shop'], ['homework', 'Homework'], ['night-bus', 'Night bus'], ['warm-socks', 'Warm socks']],
    'Upbeat': [['marimba', 'Marimba'], ['hopeful', 'Hopeful'], ['bike-ride', 'Bike ride'], ['market-day', 'Market day'], ['confetti', 'Confetti'], ['good-news', 'Good news'], ['kitchen-dance', 'Kitchen dance']],
    'Cinematic': [['big-window', 'Big window'], ['expedition', 'Expedition'], ['discovery', 'Discovery'], ['deep-space', 'Deep space'], ['museum', 'At the museum']],
    'Electronic': [['night-drive', 'Night drive'], ['8-bit', '8-bit'], ['pixel-garden', 'Pixel garden'], ['neon-rain', 'Neon rain'], ['orbit', 'Orbit'], ['signal', 'Signal']],
    'Nature': [['rain', 'Rain'], ['ocean', 'Ocean waves'], ['wind', 'Wind'], ['night', 'Night crickets']]
  };
  var LIBRARY = [].concat.apply([], Object.keys(GROUPS).map(function (g) {
    return GROUPS[g].map(function (s) { return { url: 'lib:' + s[0], title: s[1], credit: 'SparkNews', license: 'CC0', group: g }; });
  }));
  var HOSTS = /^https:\/\/(cdn\.freesound\.org|upload\.wikimedia\.org|prod-[0-9]+\.storage\.jamendo\.com|mp3d\.jamendo\.com)\/[^\s<>"']+$/;
  var css = '.sm-chip{display:inline-flex;align-items:center;gap:8px;max-width:100%;border:1px solid var(--line);background:var(--bg);color:var(--ink);border-radius:999px;padding:6px 14px;font:inherit;font-size:13px;cursor:pointer}' +
    '.sm-chip b{white-space:nowrap}.sm-chip span{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;opacity:.75}' +
    'dialog.sm{width:min(480px,100%);max-height:80dvh;border:0;padding:0;background:var(--bg);color:var(--ink)}dialog.sm::backdrop{background:rgba(0,0,0,.6)}' +
    '.sm header{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;border-bottom:1px solid var(--line)}.sm h2{margin:0;font-size:18px}' +
    '.sm form{display:flex;gap:8px;padding:10px 14px}.sm input{flex:1;min-width:0;font:inherit;font-size:16px;padding:9px 12px;border:1px solid var(--line);background:var(--bg);color:var(--ink)}' +
    '.sm button{font:inherit;cursor:pointer;background:var(--soft);color:var(--ink);border:0;padding:8px 12px}.sm-row{display:flex;gap:8px;align-items:center;padding:8px 14px;border-bottom:1px solid var(--line)}' +
    '.sm-row span{flex:1;min-width:0}.sm-row small{display:block;opacity:.7;font-size:12px}.sm-group{margin:0;padding:14px 14px 4px;font-size:12px;letter-spacing:.08em;text-transform:uppercase;opacity:.6}.sm-note{padding:8px 14px;font-size:12.5px;opacity:.75;margin:0}';
  var style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function valid(s) { return !!(s && s.title && typeof s.url === 'string' && (/^lib:[a-z0-9-]+$/.test(s.url) || HOSTS.test(s.url))); }
  function src(s) { return s.url.indexOf('lib:') === 0 ? ROOT + 'sounds/' + s.url.slice(4) + '.mp3' : s.url; }
  var player = new Audio(), playing = null; player.loop = true; player.preload = 'none';
  function paint() { [].forEach.call(document.querySelectorAll('[data-sound]'), function (b) { var on = b.dataset.sound === playing; b.setAttribute('aria-pressed', String(on)); var i = b.querySelector('b') || b; i.textContent = on ? '\u275a\u275a' : '\u25b6'; }); }
  function stop() { player.pause(); playing = null; paint(); }
  function play(s) {
    if (playing === s.url) return stop();
    player.src = src(s); playing = s.url; paint();
    var p = player.play(); if (p) p.catch(function () { playing = null; paint(); });
  }
  window.addEventListener('hashchange', stop);
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); });
  function credit(s) { return [s.credit, s.license].filter(Boolean).join(' \u00b7 '); }
  /* the button on a post or story; nothing is fetched until it is pressed (or, in a story, for our own sounds) */
  function chip(s, auto) {
    if (!valid(s)) return null;
    var b = el('button', 'sm-chip'); b.type = 'button'; b.dataset.sound = s.url; b.setAttribute('aria-label', 'Play sound: ' + s.title + ', ' + credit(s));
    b.appendChild(el('b', '', '\u25b6')); b.appendChild(el('span', '', '\u266a ' + s.title + ' \u00b7 ' + credit(s)));
    b.addEventListener('click', function (e) { e.stopPropagation(); play(s); });
    if (auto && s.url.indexOf('lib:') === 0) setTimeout(function () { if (playing !== s.url && b.isConnected) play(s); }, 60);
    return b;
  }

  function fromOpenverse(r) {
    return { url: r.url, title: String(r.title || 'Sound').slice(0, 120), credit: String(r.creator || 'Unknown').slice(0, 80),
      license: r.license === 'cc0' ? 'CC0' : ('CC ' + String(r.license || '').toUpperCase() + ' ' + (r.license_version || '')).trim(), page: String(r.foreign_landing_url || '').slice(0, 300) };
  }
  function pick(done) {
    var d = el('dialog', 'sm'), head = el('header'), x = el('button', '', 'Close'), list = el('div'), form = el('form'), q = el('input'), go = el('button', '', 'Search');
    d.setAttribute('aria-label', 'Sounds'); x.type = 'button'; x.onclick = function () { d.close(); };
    head.appendChild(el('h2', '', 'Sounds')); head.appendChild(x); d.appendChild(head);
    q.type = 'search'; q.placeholder = 'Search free sounds (rain, piano\u2026)'; q.setAttribute('aria-label', 'Search free sounds'); form.appendChild(q); form.appendChild(go); d.appendChild(form);
    function rows(sounds, note) {
      list.replaceChildren();
      if (note) list.appendChild(el('p', 'sm-note', note));
      var heading = '';
      sounds.forEach(function (s) {
        if (s.group && s.group !== heading) { heading = s.group; list.appendChild(el('h3', 'sm-group', heading)); }
        var row = el('div', 'sm-row'), listen = el('button', '', '\u25b6'), text = el('span'), use = el('button', '', 'Use');
        listen.type = use.type = 'button'; listen.dataset.sound = s.url; listen.setAttribute('aria-label', 'Listen to ' + s.title);
        listen.onclick = function () { play(s); }; use.onclick = function () { d.close(); done(s); };
        text.appendChild(el('b', '', s.title)); text.appendChild(el('small', '', credit(s))); row.appendChild(listen); row.appendChild(text); row.appendChild(use); list.appendChild(row);
      });
    }
    function ours(word) { word = word.trim().toLowerCase(); return LIBRARY.filter(function (s) { return (s.title + ' ' + s.group).toLowerCase().indexOf(word) >= 0; }); }
    q.addEventListener('input', function () { var found = ours(q.value); rows(found, found.length ? 'Our own sounds, free for anyone to use (CC0).' : 'Press Search to look in the free online library.'); });
    form.onsubmit = function (e) {
      e.preventDefault(); if (!q.value.trim()) return rows(LIBRARY);
      rows([], 'Searching\u2026');
      fetch('https://api.openverse.org/v1/audio/?license=cc0,by&page_size=20&q=' + encodeURIComponent(q.value.trim()), { referrerPolicy: 'no-referrer' })
        .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
        .then(function (r) {
          var found = (r.results || []).map(fromOpenverse).filter(valid);
          rows(ours(q.value).concat(found), found.length ? 'Ours first, then Openverse. CC0 or CC BY; the maker is named on your post.' : 'Nothing found. Try another word.');
        }).catch(function () { var own = ours(q.value); rows(own.length ? own : LIBRARY, 'The online library cannot be reached right now. Here are our own sounds.'); });
    };
    d.appendChild(list); rows(LIBRARY, 'Our own sounds, free for anyone to use (CC0).');
    d.addEventListener('close', function () { stop(); d.remove(); });
    document.body.appendChild(d); d.showModal();
  }
  window.SparkSound = { pick: pick, chip: chip, stop: stop, valid: valid, library: LIBRARY };

  /* ---------- camera RAW: every camera stores a JPEG picture inside the RAW file; the largest one is used ---------- */
  var RAW = /\.(dng|cr2|cr3|nef|nrw|arw|srf|sr2|orf|rw2|raf|pef|srw)$/i;
  function sizeAt(b, o) {                       /* width x height of the JPEG starting at o; lossless sensor data does not count */
    var i = o + 2, exif = false;
    while (i + 9 < b.length && b[i] === 0xff) {
      var m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
      if (m === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78) exif = true;
      if (m >= 0xc0 && m <= 0xc2) return { area: ((b[i + 5] << 8) | b[i + 6]) * ((b[i + 7] << 8) | b[i + 8]), at: o, exif: exif };
      if (m === 0xc3 || m === 0xda) return null;
      i += 2 + len;
    }
    return null;
  }
  function orientation(b) {                     /* from the TIFF header most RAW formats begin with */
    var le = b[0] === 0x49;
    if (!le && b[0] !== 0x4d) return 1;
    var u16 = function (o) { return le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]; };
    var ifd = le ? (b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0 : ((b[4] << 24) | (b[5] << 16) | (b[6] << 8) | b[7]) >>> 0;
    if (ifd + 2 > b.length) return 1;
    for (var n = u16(ifd), k = 0; k < n && ifd + 14 + k * 12 <= b.length; k++) if (u16(ifd + 2 + k * 12) === 0x0112) return u16(ifd + 10 + k * 12) || 1;
    return 1;
  }
  function preview(file) {
    if (file.size > 120 * 1024 * 1024) return Promise.reject(new Error('That RAW file is over 120 MB.'));
    return file.arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf), best = null, i = 0;
      while ((i = b.indexOf(0xff, i)) >= 0 && i + 3 < b.length) {
        if (b[i + 1] === 0xd8 && b[i + 2] === 0xff) { var s = sizeAt(b, i); if (s && (!best || s.area > best.area)) best = s; }
        i++;
      }
      if (!best) throw new Error('No picture was found inside that RAW file. Please export it as a JPG first.');
      return { blob: file.slice(best.at, file.size, 'image/jpeg'), turn: best.exif ? 1 : orientation(b) };
    });
  }
  window.SparkRaw = { is: function (file) { return RAW.test(file.name || ''); }, preview: preview,
    accept: '.dng,.cr2,.cr3,.nef,.nrw,.arw,.srf,.sr2,.orf,.rw2,.raf,.pef,.srw' };
})();
