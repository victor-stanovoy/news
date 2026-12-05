/* Ads: bold banners the site team picks (image, GIF/video, text, Google AdSense).
   Visitors can turn ads off for the rest of the week by solving five riddles that are drawn fresh from a large bank every time.
   The choice ends next Monday. AdSense loads only after the visitor allows advertising. */
(function () {
  'use strict';
  var KEY = 'sn_adfree', NEED = 5;                       /* not a "spark-" key: this is the visitor's own choice, always allowed */
  var script = document.currentScript, ROOT = script ? script.src.replace(/assets\/ads\.js.*$/, '') : '', REV = script && script.getAttribute('data-rev') || '';
  var mem = 0;

  function nextMonday() {                                /* local midnight starting next week: "it resets next week" */
    var d = new Date(); d.setHours(0, 0, 0, 0);
    var add = (8 - (d.getDay() || 7)) % 7 || 7;          /* Monday = 1 ... Sunday = 7 */
    d.setDate(d.getDate() + add); return d.getTime();
  }
  function adFreeUntil() { try { return +localStorage.getItem(KEY) || mem; } catch (e) { return mem; } }
  function adFree() { return adFreeUntil() > Date.now(); }
  function setAdFree() { var t = nextMonday(); mem = t; try { localStorage.setItem(KEY, String(t)); } catch (e) {} }
  function removeAll() { [].slice.call(document.querySelectorAll('.ad')).forEach(function (a) { a.classList.add('ad-gone'); setTimeout(function () { a.remove(); }, 350); }); }

  if (adFree()) { [].slice.call(document.querySelectorAll('.ad')).forEach(function (a) { a.remove(); }); return; }

  /* GIF/video ads stay silent and have no controls; people who asked for less motion get a still frame */
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  [].slice.call(document.querySelectorAll('.ad video')).forEach(function (v) {
    v.muted = true; v.controls = false; v.removeAttribute('controls');
    if (reduce) { v.removeAttribute('autoplay'); v.pause(); } else { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
  });

  /* ---------- the riddle gate ---------- */
  function norm(t) { return String(t).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').trim().replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]/g, ''); }
  function sha(t) {
    if (!(window.crypto && crypto.subtle)) return Promise.reject(new Error('no crypto'));
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)).then(function (b) { return [].map.call(new Uint8Array(b), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); });
  }
  function pick(bank, n) {                               /* a fresh random set every time */
    var a = bank.slice(), out = []; while (out.length < n && a.length) out.push(a.splice(Math.floor(Math.random() * a.length), 1)[0]); return out;
  }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }
  function loadBank(cb) {
    if (window.SparkRiddles) return cb(window.SparkRiddles);
    var s = document.createElement('script'); s.src = ROOT + 'assets/riddles.js?v=' + encodeURIComponent(REV);
    s.onload = function () { cb(window.SparkRiddles || []); }; s.onerror = function () { cb([]); };
    document.head.appendChild(s);
  }
  var gate = null, lastFocus = null;
  function closeGate() { if (!gate) return; gate.remove(); gate = null; document.removeEventListener('keydown', onKey); if (lastFocus && lastFocus.focus) lastFocus.focus(); }
  function onKey(e) { if (e.key === 'Escape') closeGate(); }

  function openGate() {
    if (gate) return;
    lastFocus = document.activeElement;
    gate = el('div', 'adgate'); gate.setAttribute('role', 'dialog'); gate.setAttribute('aria-modal', 'true'); gate.setAttribute('aria-labelledby', 'adg-t');
    var card = el('div', 'adgate-card'); gate.appendChild(card); document.body.appendChild(gate);
    document.addEventListener('keydown', onKey);
    gate.addEventListener('click', function (e) { if (e.target === gate) closeGate(); });
    loadBank(function (bank) { if (bank.length < NEED) { card.textContent = ''; card.appendChild(el('h2', '', 'Not available right now')); var b = el('button', 'btn', 'Close'); b.onclick = closeGate; card.appendChild(b); return; } round(card, bank); });
  }

  function round(card, bank) {
    var set = pick(bank, NEED), i = 0;
    function draw(msg) {
      card.textContent = '';
      var t = el('h2', '', 'Turn off ads for this week'); t.id = 'adg-t';
      card.appendChild(t);
      card.appendChild(el('p', 'adgate-note', 'Answer five riddles correctly in a row. A wrong answer draws a completely new set. Ads come back next Monday.'));
      var bar = el('div', 'adgate-bar'); for (var k = 0; k < NEED; k++) bar.appendChild(el('i', k < i ? 'on' : k === i ? 'now' : ''));
      card.appendChild(bar);
      var qp = el('p', 'adgate-q'), qn = el('span', 'adgate-n', (i + 1) + ' / ' + NEED); qp.appendChild(qn); qp.appendChild(document.createTextNode(set[i].q)); card.appendChild(qp);
      var form = el('form', 'adgate-form'), inp = el('input'); inp.type = 'text'; inp.autocomplete = 'off'; inp.autocapitalize = 'off'; inp.spellcheck = false; inp.setAttribute('aria-label', 'Your answer'); inp.placeholder = 'Your answer';
      var go = el('button', 'btn primary', i === NEED - 1 ? 'Finish' : 'Next'); go.type = 'submit';
      var cancel = el('button', 'btn', 'Keep the ads'); cancel.type = 'button'; cancel.onclick = closeGate;
      form.appendChild(inp); form.appendChild(go); form.appendChild(cancel); card.appendChild(form);
      var m = el('p', 'adgate-msg', msg || ''); m.setAttribute('role', 'status'); card.appendChild(m);
      form.addEventListener('submit', function (e) {
        e.preventDefault(); var ans = norm(inp.value); if (!ans) return;
        go.disabled = true;
        sha('sparknews:' + ans).then(function (hash) {
          if (set[i].h.indexOf(hash) >= 0) {
            i++;
            if (i >= NEED) { setAdFree(); closeGate(); removeAll(); return; }
            draw('Correct.');
          } else { set = pick(bank, NEED); i = 0; draw('Not right. Here is a new set of riddles.'); }
        }, function () { go.disabled = false; m.textContent = 'This browser cannot check answers on this page (it needs a secure connection).'; });
      });
      inp.focus();
    }
    draw('');
  }

  document.addEventListener('click', function (e) {
    var x = e.target.closest && e.target.closest('.ad-x'); if (!x) return;
    e.preventDefault(); openGate();
  });

  /* ---------- Google AdSense, only with the visitor's permission ---------- */
  var slots = [].slice.call(document.querySelectorAll('.ad-adsense'));
  if (!slots.length) return;
  var loaded = false, LIB = /pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js/;
  function show() {                                      /* one request per unit, made only after the visitor allowed advertising */
    slots.forEach(function (a) {
      var ins = a.querySelector('ins.adsbygoogle'); if (!ins || ins.getAttribute('data-sn-pushed')) return;
      ins.setAttribute('data-sn-pushed', '1'); a.hidden = false;
      try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { a.hidden = true; }
    });
  }
  function go() {
    var C = window.SparkConsent; if (loaded || !C || !C.allowed('ads')) return;
    var ins = slots[0].querySelector('ins.adsbygoogle'); if (!ins) return;
    loaded = true;
    if ([].some.call(document.scripts, function (x) { return LIB.test(x.src || ''); })) return show();   /* the page already loads Google's script */
    var s = document.createElement('script'); s.async = true; s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(ins.getAttribute('data-ad-client'));
    s.onload = show; s.onerror = function () { loaded = false; };
    document.head.appendChild(s);
  }
  function wire() { if (window.SparkConsent) { go(); window.SparkConsent.onChange(go); } else setTimeout(wire, 200); }
  wire();
})();
