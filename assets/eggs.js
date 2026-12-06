/* Easter eggs. Nothing here is needed to read the site; it only runs in the browser and stores nothing. */
(function () {
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var ROOT = (document.currentScript && document.currentScript.src || '').replace(/assets\/eggs\.js.*$/, '');
  var HEAD = [
    'Local pigeon denies involvement in clock tower incident',
    'Study finds nine out of ten readers skim past this headline',
    'Area man still unsure whether he muted the meeting',
    'Weather: partly cloudy with a 40% chance of “per my last email”',
    'Scientists discover the lost-sock dimension; it is mostly socks',
    'Vienna coffeehouse waiter smiles at guest; historians alarmed',
    'Tram 71 arrives on time; commuters check the sky for omens',
    'Teapot refuses to brew coffee, cites RFC 2324',
    'Nation’s spreadsheets quietly agree on “final_v7_REAL”',
    'Sources close to the fridge say the leftovers are “fine, probably”',
    'Cat knocks glass off table, insists it was investigative journalism',
    'Man reads the terms and conditions; seeks medal, receives popup',
    'World’s smallest violin plays Musikverein; reviewers call it “intimate”',
    'Printer jams exactly when you are in a hurry; experts say it can smell fear',
    'Wednesday declared hump day; camel files formal complaint',
    'Local stairs still undecided whether they go up or down',
    'Sachertorte declared load-bearing element of the national economy',
    'Typo in headline blamed on gremlin; gremlin demands a correction',
    'Meeting that could have been an email becomes a meeting about emails',
    'Breaking: the “quick question” was not quick',
    'Experts: the other queue always moves faster, and it is always the other queue',
    'Houseplant given three weeks of attention; survives out of spite'
  ];
  var QUIPS = {
    spark: ['✦ Spark!', 'A spark, you say. We do like a good ignition.', 'You typed “spark”. The newsroom is now 3% more excited.'],
    tea: ['Did someone say tea? Try /teapot/. It is the only honest server on the internet.'],
    teapot: ['Short and stout. See /teapot/.'],
    coffee: ['Coffee? We tried. The server said 418. See /coffee/.'],
    pigeon: ['The pigeon denies everything.'],
    sachertorte: ['With whipped cream, please. “Mit Schlag.”'],
    schnitzel: ['Veal, pork, or just very flat? The newsroom is divided.'],
    sudo: ['You are not in the sudoers file. This incident will be reported to the editor.'],
    hello: ['Hello! Please do not feed the headlines.'],
    '42': ['The answer. Now someone find the question.']
  };

  function toast(msg, href, ms) {
    var t = document.querySelector('.eggtoast'); if (t) t.remove();
    t = document.createElement('div'); t.className = 'eggtoast'; t.setAttribute('role', 'status');
    if (href) { var a = document.createElement('a'); a.href = /^https:\/\//.test(href) ? href : ROOT + href.replace(/^\//, ''); a.textContent = msg; t.appendChild(a); } else t.textContent = msg;
    document.body.appendChild(t); requestAnimationFrame(function () { t.classList.add('on'); });
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove('on'); setTimeout(function () { t.remove(); }, 400); }, ms || 4200);
  }
  /* the team's own headlines and secret words (Settings > Easter eggs), fetched once, only when someone types */
  var DATA = null, asked = false;
  function load() {
    if (asked) return; asked = true;
    fetch(ROOT + 'assets/eggs-data.json', { credentials: 'omit' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (!d) return; DATA = d; if (Array.isArray(d.headlines)) d.headlines.forEach(function (x) { HEAD.push(x); });
    }).catch(function () { /* offline: built-in eggs only */ });
  }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }

  /* squares of the site's accent colour rain down (no gradients, no libraries) */
  function shower(msg) {
    toast(msg, '', 5200);
    if (reduce) return;
    var c = document.createElement('canvas'); c.className = 'eggcanvas'; c.setAttribute('aria-hidden', 'true');
    var W = c.width = innerWidth, H = c.height = innerHeight; document.body.appendChild(c);
    var g = c.getContext('2d'), cs = getComputedStyle(document.documentElement);
    var cols = [cs.getPropertyValue('--accent'), cs.getPropertyValue('--spark'), cs.getPropertyValue('--head'), cs.getPropertyValue('--ink')].map(function (x) { return x.trim() || '#d4163f'; });
    var P = []; for (var i = 0; i < 110; i++) P.push({ x: Math.random() * W, y: -20 - Math.random() * H * .6, s: 6 + Math.random() * 12, v: 2 + Math.random() * 4, r: Math.random() * 6, w: (Math.random() - .5) * .2, c: cols[i % cols.length], d: (Math.random() - .5) * 2 });
    var t0 = performance.now();
    (function frame(t) {
      g.clearRect(0, 0, W, H);
      P.forEach(function (p) { p.y += p.v; p.x += p.d; p.r += p.w; g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 2, p.s, p.s); g.restore(); });
      if (t - t0 < 4200 && P.some(function (p) { return p.y < H + 30; })) requestAnimationFrame(frame); else c.remove();
    })(t0);
  }

  /* 1. Konami code */
  var K = [38, 38, 40, 40, 37, 39, 37, 39, 66, 65], ki = 0;
  /* 2. typed words (outside text boxes) */
  var typed = '';
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;
    ki = e.keyCode === K[ki] ? ki + 1 : (e.keyCode === K[0] ? 1 : 0);
    if (ki === K.length) { ki = 0; shower('✦ Extra! Extra! You found the secret edition. (Shh: /secrets/)'); return; }
    if (e.key && e.key.length === 1) {
      load();
      typed = (typed + e.key.toLowerCase()).slice(-12);
      if (/xyzzy$/.test(typed)) { typed = ''; toast('A hollow voice says “Fool.”… unless you try /xyzzy/.', 'xyzzy/', 5200); return; }
      if (/extra$/.test(typed)) { typed = ''; toast('✦ Just in: ' + pick(HEAD), '', 6000); return; }
      if (/(secrets|games|eggs)$/.test(typed)) { typed = ''; toast('✦ There is a list of every secret. Shh.', 'secrets/', 6000); return; }
      if (/(typo|typos)$/.test(typed)) { typed = ''; toast('Typo Hunt: find the wrong word.', 'typo-hunt/', 5200); return; }
      if (/(slots|jackpot)$/.test(typed)) { typed = ''; toast('The Headline Machine is open.', 'headline-machine/', 5200); return; }
      if (/presses$/.test(typed)) { typed = ''; toast('STOP THE PRESSES!', 'stop-the-presses/', 5200); return; }
      if (DATA && DATA.words) for (var j = 0; j < DATA.words.length; j++) { var cw = DATA.words[j]; if (typed.slice(-cw.word.length) === cw.word) { typed = ''; toast(cw.reply, cw.link || '', 6000); return; } }
      if (/teapot$/.test(typed)) { typed = ''; toast(pick(QUIPS.teapot), 'teapot/', 5200); return; }
      if (/coffee$/.test(typed)) { typed = ''; toast(pick(QUIPS.coffee), 'coffee/', 5200); return; }
      for (var k in QUIPS) if (k !== 'teapot' && k !== 'coffee' && typed.slice(-k.length) === k) { typed = ''; toast(pick(QUIPS[k]), k === 'tea' ? 'teapot/' : '', 4600); return; }
    }
  });

  /* 3. five quick clicks on the logo */
  var lc = 0, lt = 0;
  document.addEventListener('click', function (e) {
    var logo = e.target.closest && e.target.closest('a.logo'); if (!logo) return;
    var now = Date.now(); lc = now - lt < 900 ? lc + 1 : 1; lt = now;
    if (lc >= 5) {
      lc = 0; e.preventDefault();
      if (!reduce) { logo.classList.remove('eggwobble'); void logo.offsetWidth; logo.classList.add('eggwobble'); }
      toast(pick(['Careful, you will wear out the spark.', 'The logo is ticklish. It has asked you to stop.', 'Five clicks! The logo files a complaint with HR.', 'Please do not poke the brand.']), '', 4200);
    }
  });

  /* 4. three clicks on the trademark sign in the footer */
  var tc = 0, tt = 0;
  document.addEventListener('click', function (e) {
    var f = e.target.closest && e.target.closest('footer'); if (!f) return;
    var r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
    var n = r && r.startContainer && r.startContainer.nodeType === 3 ? r.startContainer.textContent : '';
    if (n.charAt(r.startOffset) !== '™' && n.charAt(r.startOffset - 1) !== '™') return;
    var now = Date.now(); tc = now - tt < 1200 ? tc + 1 : 1; tt = now;
    if (tc >= 3) { tc = 0; toast('™: trademark pending in several imaginary countries.', '', 4800); }
  });

  /* 5. late-night greeting, once per tab */
  try {
    var hr = new Date().getHours();
    if (hr < 5 && !sessionStorage.getItem('sn-owl')) { sessionStorage.setItem('sn-owl', '1'); setTimeout(function () { toast('Still up? The news will keep. So will the tea.', 'teapot/', 6000); }, 2500); }
  } catch (e) { /* storage blocked: no greeting */ }

  /* 6. whimsy: the tab misses you, a pigeon wanders by when you are idle, and the bottom of the page is acknowledged */
  var title = document.title, away = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { title = document.title; away = Date.now(); document.title = pick(['Come back! The headlines miss you ✦', 'Psst. The pigeon is reading your tab.', '✦ Breaking: you left']); }
    else { document.title = title; if (away && Date.now() - away > 20000) toast('Welcome back. You missed nothing. (You missed a pigeon.)', '', 3600); away = 0; }
  });
  var bottomDone = false;
  addEventListener('scroll', function () {
    if (bottomDone || document.documentElement.scrollHeight < innerHeight * 2.2) return;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) { bottomDone = true; toast('You reached the bottom. There is nothing here but pride.', '', 4200); }
  }, { passive: true });
  var idle = 0, pig = null;
  function pigeon() {
    if (reduce || pig || document.hidden) return;
    pig = document.createElement('button'); pig.type = 'button'; pig.className = 'eggpigeon'; pig.setAttribute('aria-label', 'A pigeon walks across the page. Click to ask it a question.');
    pig.innerHTML = '<svg viewBox="0 0 16 14" width="36" height="32" aria-hidden="true" shape-rendering="crispEdges"><rect x="9" y="1" width="5" height="4" fill="#8a94a6"/><rect x="13" y="2" width="2" height="1" fill="#e0a020"/><rect x="11" y="2" width="1" height="1" fill="#111"/><rect x="2" y="4" width="9" height="6" fill="#8a94a6"/><rect x="0" y="5" width="3" height="3" fill="#6b7587"/><rect x="5" y="5" width="4" height="3" fill="#aab3c2"/><rect x="10" y="3" width="2" height="2" fill="#3c8d6e"/><rect class="l1" x="5" y="10" width="1" height="3" fill="#e0a020"/><rect class="l2" x="8" y="10" width="1" height="3" fill="#e0a020"/></svg>';
    pig.onclick = function () { toast(pick(['I deny everything.', 'I was never here.', 'The crumbs? Not mine.', 'No comment. (Coo.)']), '', 3600); };
    document.body.appendChild(pig); setTimeout(function () { if (pig) { pig.remove(); pig = null; } }, 16000);
  }
  function wake() { clearTimeout(idle); idle = setTimeout(pigeon, 90000); }
  ['mousemove', 'keydown', 'scroll', 'touchstart'].forEach(function (ev) { addEventListener(ev, wake, { passive: true }); }); wake();

  /* 7. a note for people who open the console */
  try {
    console.log('%c✦ SparkNews', 'font:800 22px system-ui,sans-serif;color:#d4163f');
    console.log('%cCurious? Good. Try: the Konami code · typing “extra” or “secrets” · /secrets/ · /teapot/ · /xyzzy/ · /humans.txt\nNo bugs were harmed in the making of this website. Several typos were.', 'font:13px/1.5 system-ui,sans-serif');
  } catch (e) { /* no console */ }
})();
