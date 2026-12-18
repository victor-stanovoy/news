/* error log used by the ?debug panel */
window.__sparkErrors = [];
window.addEventListener('error', function (e) { window.__sparkErrors.push(e.message); });

/* SparkNews site script. Settings come from site.json -> "ticker". */
(function () {
  /* ---- pause / play button on the in-page ticker ---- */
  var bar = document.querySelector('.ticker'), btn = document.querySelector('.tpause');
  if (bar && btn) {
    btn.addEventListener('click', function () {
      var paused = bar.classList.toggle('paused');
      btn.innerHTML = paused ? '<i class="ico ico-play" aria-hidden="true"></i>' : '<i class="ico ico-pause" aria-hidden="true"></i>';
    });
  }

  /* ---- "Edit this article" link, shown only to people who are signed in to the editor ---- */
  try {
    var signedIn = Object.keys(localStorage).some(function (k) { return /^sb-.*-auth-token$/.test(k); });
    if (signedIn) document.querySelectorAll('.editlink').forEach(function (a) { a.hidden = false; });
  } catch (e) {}

  /* ---- red dot on the "Live" menu link while radio or TV is on air ---- */
  try {
    var ll = document.querySelector('.livelink'), td = document.getElementById('spark-ticker-data');
    var lc = td && JSON.parse(td.textContent).live;
    if (ll && lc && lc.url) {
      var poll = function () {
        fetch(lc.url.replace(/\/+$/, '') + '/rest/v1/live_now?select=kind', { headers: { apikey: lc.key } })
          .then(function (r) { return r.ok ? r.json() : []; })
          .then(function (rows) { ll.classList.toggle('onair', Array.isArray(rows) && rows.length > 0); })
          .catch(function () {});
      };
      poll(); setInterval(function () { if (!document.hidden) poll(); }, 30000);
    }
  } catch (e) {}

  /* ---- seasonal themes: local calendar, optional manual override ---- */
  (function () {
    var trigger = document.querySelector('.season-trigger');
    if (!trigger || document.querySelector('.seasonal-explorer')) return;
    var themes = [
      ['christmas','Christmas','10–26 December','A quiet winter-holiday palette: evergreen, cranberry and warm candlelight.'],
      ['newyear','New Year','27 December–3 January','A midnight-blue and champagne palette for fresh starts and the turn of the year.'],
      ['winter','Winter','December–February','Cool ink blues, pale frost and a calm, low-contrast winter atmosphere.'],
      ['valentine','Valentine’s Day','10–15 February','Warm rose, berry and soft blush tones; romantic in colour, restrained in layout.'],
      ['womensday','International Women’s Day','8 March','A rich violet and rose palette recognising women’s achievements and the ongoing work for equality.'],
      ['stpatricks','St Patrick’s Day','17 March','A crisp emerald and clover-green palette for the Irish cultural celebration.'],
      ['lunarnewyear','Lunar New Year','Date varies · January or February','Vermilion, lacquer red and gold, inspired by celebrations across East and Southeast Asia.'],
      ['ramadan','Ramadan & Eid','Dates vary · lunar calendar','Deep twilight blue and lantern gold. Dates can vary by local moon-sighting.'],
      ['spring','Spring','March–May','Fresh leaf green, clear sky and soft botanical tones as the days grow longer.'],
      ['spring-equinox','Spring equinox','Around 20 March','A fresh, balanced palette for the astronomical start of spring in the Northern Hemisphere.'],
      ['easter','Western Easter','March or April · date varies','A gentle palette of lilac, sage and butter yellow. Other Christian traditions may observe Easter on a different date.'],
      ['earthday','Earth Day','22 April','An earth-minded mix of forest green, ocean blue and natural paper.'],
      ['summer','Summer','June–August','Bright coastal blue and sun-warmed citrus, with a clean, airy feel.'],
      ['summer-solstice','Summer solstice','Around 20–22 June','The longest-day palette: golden light, clear sky and a long evening glow.'],
      ['pride','Pride','June','A confident, celebratory spectrum with accessible contrast and no change to article imagery.'],
      ['autumn','Autumn','September–November','Burnt amber, russet and deep olive inspired by changing leaves.'],
      ['autumn-equinox','Autumn equinox','Around 22–23 September','A balanced harvest palette marking the seasonal shift toward shorter days.'],
      ['halloween','Halloween','25 October–1 November','Ink, pumpkin and muted violet: atmospheric rather than spooky or cluttered.'],
      ['diwali','Diwali','Date varies · October or November','Rich plum, marigold and lamp-gold, inspired by the festival of lights.'],
      ['hanukkah','Hanukkah','Date varies · November or December','Midnight blue and silver with a clear, luminous accent.'],
      ['winter-solstice','Winter solstice','Around 20–22 December','The longest-night palette: deep blue, starlight and a small point of warmth.']
    ];
    var descriptions = {};
    themes.forEach(function (t) { descriptions[t[0]] = t; });
    var overlay = document.createElement('div');
    overlay.className = 'seasonal-explorer'; overlay.hidden = true;
    overlay.innerHTML = '<div class="seasonal-backdrop" data-season-close></div><section class="seasonal-panel" role="dialog" aria-modal="true" aria-labelledby="seasonal-title"><header class="seasonal-head"><div><p class="seasonal-kicker">SPARKNEWS / THEME STUDIO</p><h2 id="seasonal-title">A look for every time of year.</h2><p class="seasonal-intro">Choose a seasonal palette, or let the calendar bring one in automatically. Your choice stays on this device.</p></div><button class="seasonal-close" type="button" aria-label="Close themes" data-season-close>×</button></header><div class="seasonal-current" aria-live="polite"></div><div class="seasonal-grid"></div><footer class="seasonal-foot"><span>Dates for lunar and religious observances can vary by region and calendar.</span><button type="button" class="seasonal-reset" data-season-reset>Use automatic themes</button></footer></section>';
    document.body.appendChild(overlay);
    var grid = overlay.querySelector('.seasonal-grid'), current = overlay.querySelector('.seasonal-current');
    var activeFocus = null;
    var palette = {
      christmas:['#b52e45','#174b3a','#f7f0e5'],newyear:['#d8b76a','#172744','#f4f0e7'],winter:['#8baec8','#20384e','#edf3f7'],
      valentine:['#bd456b','#6d2747','#fff0f3'],womensday:['#8d4a83','#59365f','#f8edf6'],stpatricks:['#32845b','#20543d','#edf6ed'],lunarnewyear:['#d72e32','#84221e','#fff1d9'],ramadan:['#c5a45e','#23365c','#f4f0e5'],
      spring:['#568d68','#315d4a','#f1f6ed'],'spring-equinox':['#76a878','#416b59','#f2f6e9'],easter:['#8b72a9','#647e65','#f7f2e8'],earthday:['#347d63','#225c70','#edf4ed'],
      summer:['#2786a0','#145a78','#eef8f7'],'summer-solstice':['#c28a2e','#225d72','#fff5dc'],pride:['#a43d71','#543f91','#fff3ed'],
      autumn:['#b76b35','#69452f','#f6eee2'],'autumn-equinox':['#b47a3e','#596044','#f6f0e4'],halloween:['#d87535','#38264d','#f3eee8'],
      diwali:['#d18a28','#62304f','#fff1d8'],hanukkah:['#8eafd7','#243b69','#eff4fb'],'winter-solstice':['#9bb6d1','#1d2b48','#edf2f7']
    };
    function parseKey(s) { var p=s.split('-').map(Number); return new Date(p[0],p[1]-1,p[2]); }
    function diffDays(a,b) { return Math.round((a-b)/86400000); }
    function easter(y) {
      var a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),g=Math.floor((b-f+1)/3);
      var h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451);
      var month=Math.floor((h+l-7*m+114)/31),day=((h+l-7*m+114)%31)+1;
      return new Date(y,month-1,day);
    }
    var lunar = {2025:'2025-01-29',2026:'2026-02-17',2027:'2027-02-06',2028:'2028-01-26',2029:'2029-02-13',2030:'2030-02-03',2031:'2031-01-23',2032:'2032-02-11',2033:'2033-01-31',2034:'2034-02-19',2035:'2035-02-08'};
    var diwali = {2025:'2025-10-20',2026:'2026-11-08',2027:'2027-10-29',2028:'2028-10-17',2029:'2029-11-05',2030:'2030-10-26',2031:'2031-11-14',2032:'2032-11-02',2033:'2033-10-22',2034:'2034-11-10',2035:'2035-10-30'};
    var hanukkah = {2025:'2025-12-14',2026:'2026-12-04',2027:'2027-12-24',2028:'2028-12-12',2029:'2029-12-01',2030:'2030-12-20',2031:'2031-12-10',2032:'2032-11-28',2033:'2033-12-17',2034:'2034-12-06',2035:'2035-11-25'};
    var ramadan = {2026:'2026-02-18',2027:'2027-02-08',2028:'2028-01-28',2029:'2029-01-16',2030:'2030-01-06',2031:'2031-12-26',2032:'2032-12-15',2033:'2033-12-04',2034:'2034-11-24',2035:'2035-11-13'};
    function nearTable(table, d, before, after) {
      var key=String(d.getFullYear()), start=table[key]; if(!start)return false;
      var delta=diffDays(d,parseKey(start)); return delta>=-before && delta<=after;
    }
    function autoTheme(d) {
      var m=d.getMonth()+1, day=d.getDate(), y=d.getFullYear();
      if(nearTable(hanukkah,d,0,7))return 'hanukkah';
      if(nearTable(ramadan,d,0,32))return 'ramadan';
      if(nearTable(lunar,d,0,7))return 'lunarnewyear';
      if(nearTable(diwali,d,0,3))return 'diwali';
      if(m===12 && day>=19 && day<=23)return 'winter-solstice';
      if(m===12 && day>=10 && day<=26)return 'christmas';
      if(m===12 && day>=27 || m===1 && day<=3)return 'newyear';
      if(m===2 && day>=10 && day<=15)return 'valentine';
      if(m===3 && day>=7 && day<=9)return 'womensday';
      if(m===3 && day>=15 && day<=18)return 'stpatricks';
      if(m===3 && day>=19 && day<=21)return 'spring-equinox';
      var e=easter(y); if(Math.abs(diffDays(d,e))<=3)return 'easter';
      if(m===4 && day>=21 && day<=23)return 'earthday';
      if(m===6 && day>=19 && day<=23)return 'summer-solstice';
      if(m===6 && day>=1 && day<=30)return 'pride';
      if(m===9 && day>=20 && day<=24)return 'autumn-equinox';
      if(m===10 && day>=25 || m===11 && day===1)return 'halloween';
      if(m>=3 && m<=5)return 'spring';
      if(m>=6 && m<=8)return 'summer';
      if(m>=9 && m<=11)return 'autumn';
      return 'winter';
    }
    function apply(value) {
      var chosen=value==='auto'?autoTheme(new Date()):value;
      if(value==='off')document.documentElement.removeAttribute('data-season');
      else document.documentElement.dataset.season=chosen;
      try { localStorage.setItem('spark-season',value); } catch(e) {}
      updateCurrent(value,chosen);
      Array.prototype.forEach.call(grid.querySelectorAll('[data-season-choice]'),function(b){b.setAttribute('aria-pressed',b.dataset.seasonChoice===value?'true':'false');});
    }
    function updateCurrent(value,chosen) {
      var t=descriptions[chosen], label=value==='auto'?'Automatic · '+t[1]:value==='off'?'Seasonal themes off':t[1];
      current.innerHTML='<span class="seasonal-current-label">CURRENT LOOK</span><strong>'+label+'</strong><span>'+(value==='auto'?'Following the local calendar. ':value==='off'?'Your regular SparkNews appearance is active. ':'Manually selected. ')+(t?t[3]:'Choose a theme below.')+'</span>';
    }
    function makeCard(t) {
      var p=palette[t[0]], card=document.createElement('button'); card.type='button';card.className='seasonal-card';card.dataset.seasonChoice=t[0];card.setAttribute('aria-pressed','false');
      card.innerHTML='<span class="seasonal-swatch" style="--sw1:'+p[0]+';--sw2:'+p[1]+';--sw3:'+p[2]+'"><i></i><i></i><i></i></span><span class="seasonal-card-copy"><strong>'+t[1]+'</strong><small>'+t[2]+'</small><span>'+t[3]+'</span></span><span class="seasonal-check" aria-hidden="true">✓</span>';
      card.addEventListener('click',function(){apply(t[0]);});
      return card;
    }
    var auto=document.createElement('button');auto.type='button';auto.className='seasonal-card seasonal-auto';auto.dataset.seasonChoice='auto';
    auto.innerHTML='<span class="seasonal-auto-icon" aria-hidden="true">✳</span><span class="seasonal-card-copy"><strong>Follow the calendar</strong><small>Recommended</small><span>Automatically changes for seasons, solstices and selected holidays.</span></span><span class="seasonal-check" aria-hidden="true">✓</span>';
    auto.addEventListener('click',function(){apply('auto');});
    grid.appendChild(auto);
    themes.forEach(function(t){grid.appendChild(makeCard(t));});
    var off=document.createElement('button');off.type='button';off.className='seasonal-card seasonal-auto';off.dataset.seasonChoice='off';
    off.innerHTML='<span class="seasonal-auto-icon" aria-hidden="true">◌</span><span class="seasonal-card-copy"><strong>Standard appearance</strong><small>No seasonal palette</small><span>Keep your regular light, dark or sepia theme.</span></span><span class="seasonal-check" aria-hidden="true">✓</span>';
    off.addEventListener('click',function(){apply('off');});grid.appendChild(off);
    var saved='auto';try{saved=localStorage.getItem('spark-season')||'auto';}catch(e){}
    if(saved!=='auto'&&saved!=='off'&&!descriptions[saved])saved='auto';
    apply(saved);
    function close(){if(overlay.hidden)return;overlay.hidden=true;if(activeFocus&&activeFocus.focus)activeFocus.focus();}
    trigger.addEventListener('click',function(){activeFocus=document.activeElement;overlay.hidden=false;});
    overlay.addEventListener('click',function(e){if(e.target.closest('[data-season-close]'))close();if(e.target.closest('[data-season-reset]'))apply('auto');});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!overlay.hidden)close();});
  })();

  /* ---- light / dark toggle (remembers the choice) ---- */
  var tb = document.querySelector('.theme');
  if (tb) {
    tb.addEventListener('click', function () {
      var root = document.documentElement;
      var now = root.dataset.theme || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
      var next = /^(dark|midnight|forest|contrast)$/.test(now) ? 'light' : 'dark';
      root.dataset.theme = next;
      try { localStorage.setItem('spark-theme', next); } catch (e) {}
    });
  }

  /* ---- visitor preferences (set on the Settings page, kept in this browser only) ---- */
  var PKEY = 'spark-prefs';
  function getPrefs() {
    try { var p = JSON.parse(localStorage.getItem(PKEY) || '{}'); return p && typeof p === 'object' ? p : {}; } catch (e) { return {}; }
  }
  function setPrefs(p) { try { localStorage.setItem(PKEY, JSON.stringify(p)); return true; } catch (e) { return false; } }
  var SPEEDS = { slow: 1.8, normal: 1, fast: 0.55 };   /* multiplier on the time between ticks */

  /* ---- tab title ticker: runs while the visitor is away from the page ---- */
  var el = document.getElementById('spark-ticker-data');
  var data = null;
  if (el) { try { data = JSON.parse(el.textContent); } catch (e) { data = null; } }
  var site = data && data.tab, items = (data && data.items) || [];
  var ua = navigator.userAgent || '';
  var isSafari = /Safari\//.test(ua) && !/Chrome\/|Chromium\/|CriOS|FxiOS|Edg\/|OPR\//.test(ua) || /iP(hone|ad|od)/.test(ua);

  /* site settings, overridden by what this visitor chose */
  function eff() {
    var t = {}, k, pr = getPrefs();
    for (k in site) t[k] = site[k];
    if (pr.tab === false) t.enabled = false;
    if (pr.mode === 'scroll' || pr.mode === 'headline') t.mode = pr.mode;
    var m = SPEEDS[pr.speed] || 1;
    t.interval_ms = Math.round((t.interval_ms || 350) * m);
    t.headline_interval_ms = Math.round((t.headline_interval_ms || 3000) * m);
    return t;
  }

  var original = document.title, timer = null, worker = null, startedAt = 0, testing = false, cur = null;

  /* Safari trims leading spaces from the title and shows only about 20 characters in a tab,
     so use non-breaking spaces and a shorter window there. */
  function fit(str) { return isSafari ? str.replace(/ /g, ' ') : str; }

  /* Position comes from elapsed time, not from counting ticks, so the speed stays
     right even when the browser slows timers down in a background tab. */
  function render() {
    var t = cur; if (!t) return;
    var sep = t.separator || '  ●  ';
    var text = (t.prefix || '') + items.join(sep) + sep;
    var elapsed = Date.now() - startedAt;
    if (t.mode === 'headline') {
      var i = Math.floor(elapsed / (t.headline_interval_ms || 3000)) % items.length;
      document.title = (t.prefix || '') + items[i];
    } else {
      var win = t.window_chars || 34;
      if (isSafari) win = Math.min(win, 22);
      var pos = (Math.floor(elapsed / (t.interval_ms || 350)) * (t.step || 2)) % text.length;
      var loop = text;
      while (loop.length < win + text.length) loop += text;
      document.title = fit(loop.substr(pos, win));
    }
  }
  /* Safari slows setInterval in hidden tabs to about once a second (and more after a few minutes);
     a Web Worker clock is not slowed the same way, so use one when the browser allows it. */
  function tick(ms) {
    if (isSafari && window.Worker && window.Blob && window.URL && URL.createObjectURL) {
      try {
        var src = 'var m=' + ms + ';setInterval(function(){postMessage(1)},m)';
        worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'application/javascript' })));
        worker.onmessage = render;
        return;
      } catch (e) { worker = null; }
    }
    timer = setInterval(render, ms);
  }
  function running() { return !!(timer || worker); }
  function start() {
    if (running() || !site || !items.length) return;
    cur = eff();
    if (!cur.enabled) return;
    original = document.title;
    startedAt = Date.now();
    render();
    tick(Math.min(cur.interval_ms || 350, cur.mode === 'headline' ? 500 : 350));
  }
  function stop() {
    if (!running()) return;
    if (timer) clearInterval(timer);
    if (worker) { worker.terminate(); }
    timer = null; worker = null;
    document.title = original;
  }

  if (site && items.length) {
    /* leaving = switching tab / minimising, or the window losing focus (clicking another window) */
    document.addEventListener('visibilitychange', function () {
      if (testing) return;
      if (document.hidden) start(); else stop();
    });
    window.addEventListener('blur', function () {
      if (testing) return;
      /* clicking into an embedded quiz/interactive also fires blur; that is not leaving.
         Safari fires blur for things that are not leaving, so there only trust visibility. */
      if (isSafari) return;
      setTimeout(function () {
        var a = document.activeElement;
        if (a && a.tagName === 'IFRAME') return;
        start();
      }, 0);
    });
    window.addEventListener('focus', function () { if (!testing) stop(); });
    /* Safari's back/forward cache can freeze the page with the ticker still in the title */
    window.addEventListener('pagehide', function () { stop(); });
    window.addEventListener('pageshow', function () { if (!testing && !document.hidden) stop(); });
    if (document.hidden) start();
  }

  /* add ?tickertest to any page address to preview the tab ticker without leaving; click the page to stop */
  if (site && items.length && /[?&]tickertest\b/.test(location.search)) {
    testing = true; start();
    document.addEventListener('click', function () { testing = false; stop(); }, { once: true });
  }

  /* ---- Settings page ---- */
  var form = document.getElementById('prefs');
  if (form) {
    var pr = getPrefs(), siteOn = !!(site && site.enabled && items.length);
    var q = function (n) { return form.elements[n]; };
    var lp = document.getElementById('listen-pref');
    if (lp) { try { lp.checked = localStorage.getItem('spark-listen-off') !== '1'; } catch (e) { lp.checked = true; }
      lp.addEventListener('change', function () { try { if (lp.checked) localStorage.removeItem('spark-listen-off'); else localStorage.setItem('spark-listen-off', '1'); } catch (e) {} }); }
    var uiSel = document.getElementById('ui-lang-pref');
    if (uiSel) uiSel.addEventListener('change', function () { if (window.SparkI18n) window.SparkI18n.set(uiSel.value); });
    var themeNow = 'auto';
    try { themeNow = localStorage.getItem('spark-theme') || 'auto'; } catch (e) {}
    q('tab').checked = siteOn && pr.tab !== false;
    q('tab').disabled = !siteOn;
    var off = document.getElementById('prefs-off'); if (off) off.hidden = siteOn;
    [].forEach.call(form.querySelectorAll('input[name=mode]'), function (r) { r.checked = r.value === (pr.mode || (site && site.mode) || 'scroll'); });
    [].forEach.call(form.querySelectorAll('input[name=speed]'), function (r) { r.checked = r.value === (pr.speed || 'normal'); });
    [].forEach.call(form.querySelectorAll('input[name=theme]'), function (r) { r.checked = r.value === themeNow; });
    var sizeNow = ''; try { sizeNow = localStorage.getItem('spark-size') || ''; } catch (e) {}
    [].forEach.call(form.querySelectorAll('input[name=size]'), function (r) { r.checked = r.value === sizeNow; });
    var msg = document.getElementById('prefs-msg');
    var say = function (m) { if (msg) msg.textContent = m; };
    function sync() {
      var p = getPrefs();
      p.tab = q('tab').checked;
      var m = form.querySelector('input[name=mode]:checked'), sp = form.querySelector('input[name=speed]:checked'), th = form.querySelector('input[name=theme]:checked');
      if (m) p.mode = m.value;
      if (sp) p.speed = sp.value;
      var ok = setPrefs(p);
      if (th) {
        try { if (th.value === 'auto') localStorage.removeItem('spark-theme'); else localStorage.setItem('spark-theme', th.value); } catch (e) { ok = false; }
        if (th.value === 'auto') document.documentElement.removeAttribute('data-theme'); else document.documentElement.dataset.theme = th.value;
      }
      var sz = form.querySelector('input[name=size]:checked');
      if (sz) {
        try { if (!sz.value) localStorage.removeItem('spark-size'); else localStorage.setItem('spark-size', sz.value); } catch (e) { ok = false; }
        if (!sz.value) document.documentElement.removeAttribute('data-size'); else document.documentElement.dataset.size = sz.value;
      }
      form.classList.toggle('tab-off', !p.tab);
      say(ok ? 'Saved on this device.' : 'Could not save: your browser is blocking storage.');
    }
    form.addEventListener('change', sync);
    form.addEventListener('submit', function (e) { e.preventDefault(); });
    form.classList.toggle('tab-off', !q('tab').checked);
    var pv = document.getElementById('prefs-preview');
    if (pv && siteOn) pv.addEventListener('click', function () {
      if (running()) { stop(); pv.textContent = 'Preview in this tab'; testing = false; return; }
      testing = true; start(); pv.textContent = 'Stop preview';
      if (!running()) { testing = false; pv.textContent = 'Preview in this tab'; say('The tab ticker is turned off.'); }
    });
    var note = document.getElementById('prefs-safari');
    if (note) note.hidden = !isSafari;
  }
})();

document.addEventListener('visibilitychange', function () { document.documentElement.classList.toggle('tabhid', document.hidden); });

/* add ?debug to any page address to see what the page is doing on your device */
(function () {
  if (!/[?&]debug\b/.test(location.search)) return;
  var original = document.title;
  var box = document.createElement('pre');
  box.style.cssText = 'position:fixed;right:8px;bottom:8px;z-index:99;max-width:92vw;background:#000;color:#0f0;padding:10px;font:12px/1.4 monospace;white-space:pre-wrap;border-radius:6px';
  document.body.appendChild(box);
  setInterval(function () {
    var track = document.querySelector('.track'), cs = track && getComputedStyle(track);
    var d = document.getElementById('spark-ticker-data'), n = 0;
    try { n = JSON.parse(d.textContent).items.length; } catch (e) {}
    box.textContent = [
      'site.js: running',
      'ticker bar: ' + (track ? 'found, animation=' + cs.animationName + ' ' + cs.animationPlayState + ' ' + cs.animationDuration : 'MISSING'),
      'headlines: ' + n,
      'document.hidden=' + document.hidden + '  hasFocus=' + document.hasFocus(),
      'tab title now: ' + document.title,
      'theme: ' + (document.documentElement.dataset.theme || 'system'),
      'errors: ' + (window.__sparkErrors.join(' | ') || 'none')
    ].join('\n');
  }, 400);
})();

/* shadow under the section bar once it sticks to the top */
(function () {
  var nb = document.querySelector('.navbar'); if (!nb) return;
  function f() { nb.classList.toggle('stuck', nb.getBoundingClientRect().top <= 0 && window.scrollY > 0); }
  window.addEventListener('scroll', f, { passive: true }); f();
})();

/* ---- small comforts ---- */
(function () {
  var root = document.documentElement;
  /* the browser's address bar takes the colour of the current look */
  function tint() {
    var m = document.querySelector('meta[name=theme-color]'); if (!m || !document.body) return;
    var c = getComputedStyle(document.body).backgroundColor; if (c && c !== 'rgba(0, 0, 0, 0)') m.setAttribute('content', c);
  }
  tint(); try { new MutationObserver(tint).observe(root, { attributes: true, attributeFilter: ['data-theme'] }); } catch (e) {}
  /* "/" jumps to search, like most news and code sites */
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target || {}).tagName) || (e.target && e.target.isContentEditable)) return;
    var trigger = document.querySelector('.search-trigger'); if (trigger) { e.preventDefault(); trigger.click(); return; }
    var box = document.querySelector('input[type=search], #q'); if (box) { e.preventDefault(); box.focus(); return; }
    var link = document.querySelector('a[href$="search.html"]'); if (link) { e.preventDefault(); location.href = link.href; }
  });
  /* copy link */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('.copylink'); if (!b) return;
    var url = b.getAttribute('data-copy') || location.href.split('#')[0], old = b.textContent;
    function done(okk) { b.textContent = okk ? 'Copied' : 'Press Ctrl+C'; b.classList.toggle('done', okk); setTimeout(function () { b.textContent = old; b.classList.remove('done'); }, 1600); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { done(true); }, function () { done(false); }); else done(false);
  });
  /* the section bar tucks away while you read down the page and returns as soon as you scroll up */
  var nav = document.querySelector('.navbar');
  if (nav && !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches)) {
    var last = window.scrollY, tick = false;
    addEventListener('scroll', function () {
      if (tick) return; tick = true;
      requestAnimationFrame(function () {
        tick = false; var y = window.scrollY, d = y - last;
        if (Math.abs(d) < 8) return;
        nav.classList.toggle('tuck', d > 0 && y > 360 && !nav.contains(document.activeElement)); last = y;
      });
    }, { passive: true });
    nav.addEventListener('focusin', function () { nav.classList.remove('tuck'); });
  }
  /* saved articles: a list kept in this browser (needs the Preferences choice in the cookie banner, like other settings) */
  var SK = 'spark-saved';
  function saved() { try { var v = JSON.parse(localStorage.getItem(SK) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function keep(v) { try { localStorage.setItem(SK, JSON.stringify(v.slice(0, 60))); } catch (e) {} }
  var sb = document.querySelector('.savebtn');
  if (sb) {
    var me = location.pathname, has = function () { return saved().some(function (x) { return x.u === me; }); };
    var paint = function () { var on = has(); sb.setAttribute('aria-pressed', on ? 'true' : 'false'); sb.textContent = on ? 'Saved ✓' : 'Save'; sb.classList.toggle('done', on); };
    sb.addEventListener('click', function () {
      var v = saved(), h = document.querySelector('h1');
      if (has()) v = v.filter(function (x) { return x.u !== me; }); else v.unshift({ u: me, t: (h ? h.textContent : document.title).trim() });
      keep(v); paint();
    });
    paint();
  }
  var sl = document.getElementById('saved-list');
  if (sl) {
    var draw = function () {
      var v = saved(); sl.textContent = '';
      v.forEach(function (x) {
        var li = document.createElement('li'), a = document.createElement('a'), r = document.createElement('button');
        a.href = x.u; a.textContent = x.t; r.type = 'button'; r.className = 'unsave'; r.textContent = '✕'; r.setAttribute('aria-label', 'Remove');
        r.addEventListener('click', function () { keep(saved().filter(function (y) { return y.u !== x.u; })); draw(); });
        li.appendChild(a); li.appendChild(r); sl.appendChild(li);
      });
      var n = document.getElementById('saved-none'); if (n) n.hidden = v.length > 0;
    };
    draw();
  }
  var ws = document.getElementById('wsaved-list');
  if (ws) { var sv = saved().slice(0, 4); if (sv.length) { sv.forEach(function (x) { var li = document.createElement('li'), a = document.createElement('a'); a.href = x.u; a.textContent = x.t; li.appendChild(a); ws.appendChild(li); }); document.getElementById('wsaved').hidden = false; } }
  /* article pictures: slideshow buttons and the full-screen viewer (cover + extra pictures) */
  (function () {
    var cover = document.querySelector('figure.cover'), gal = document.querySelector('[data-gallery]');
    var figs = [].slice.call(document.querySelectorAll('figure.cover, [data-gallery] figure'));
    if (!figs.length) return;
    var lbl = function (t) { return (window.SparkI18n && window.SparkI18n.t) ? window.SparkI18n.t(t) : t; };
    if (gal && gal.classList.contains('slideshow')) {
      var strip = document.createElement('div'); strip.className = 'strip';
      [].slice.call(gal.children).forEach(function (f) { strip.appendChild(f); }); gal.appendChild(strip);
      var n = strip.children.length, cnt = document.createElement('span'); cnt.className = 'gal-count'; gal.appendChild(cnt);
      var cur = function () { return Math.round(Math.abs(strip.scrollLeft) / Math.max(1, strip.clientWidth)); };
      var upd = function () { cnt.textContent = (cur() + 1) + ' / ' + n; };
      var go = function (d) { var k = Math.max(0, Math.min(n - 1, cur() + d)); strip.scrollTo({ left: (document.dir === 'rtl' ? -1 : 1) * k * strip.clientWidth, behavior: 'smooth' }); };
      if (n > 1) {
        [['gal-prev', '‹', -1, 'Previous'], ['gal-next', '›', 1, 'Next']].forEach(function (b) {
          var el = document.createElement('button'); el.type = 'button'; el.className = 'gal-btn ' + b[0]; el.textContent = b[1]; el.setAttribute('aria-label', b[3]);
          el.addEventListener('click', function (e) { e.stopPropagation(); go(b[2]); }); gal.appendChild(el);
        });
        strip.addEventListener('scroll', function () { clearTimeout(strip._t); strip._t = setTimeout(upd, 60); }); upd();
      } else cnt.hidden = true;
    }
    var box = null, idx = 0, items = [];
    figs.forEach(function (f, k) {
      var im = f.querySelector('img'); if (!im) return;
      im.addEventListener('click', function () { open(f); });
    });
    function collect() { return [].slice.call(document.querySelectorAll('figure.cover, [data-gallery] figure')).filter(function (f) { return f.querySelector('img'); }); }
    function show() {
      var f = items[idx], im = f.querySelector('img'), cap = f.querySelector('figcaption'), credit = f.getAttribute('data-credit') || '';
      var text = ''; if (cap) { var c = cap.cloneNode(true); [].slice.call(c.querySelectorAll('.pcred')).forEach(function (x) { x.remove(); }); text = c.textContent.trim(); }
      box.querySelector('img').src = im.currentSrc || im.src; box.querySelector('img').alt = im.alt || '';
      var p = box.querySelector('p'); p.textContent = text; var sm = document.createElement('small'); sm.textContent = 'Photo: ' + credit; p.appendChild(sm);
      box.querySelector('.lb-c').textContent = items.length > 1 ? (idx + 1) + ' / ' + items.length : '';
      box.querySelector('.lb-p').hidden = box.querySelector('.lb-n').hidden = items.length < 2;
    }
    function step(d) { idx = (idx + d + items.length) % items.length; show(); }
    function close() { if (!box) return; box.hidden = true; document.body.style.overflow = ''; document.removeEventListener('keydown', key); if (box._from) box._from.focus(); }
    function key(e) { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') step(document.dir === 'rtl' ? -1 : 1); else if (e.key === 'ArrowLeft') step(document.dir === 'rtl' ? 1 : -1); }
    function open(f) {
      items = collect(); idx = Math.max(0, items.indexOf(f));
      if (!box) {
        box = document.createElement('div'); box.className = 'lb'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Picture viewer');
        box.innerHTML = '<span class="lb-c"></span><button type="button" class="lb-x" aria-label="Close">✕</button><button type="button" class="lb-p" aria-label="Previous">‹</button><img alt=""><p></p><button type="button" class="lb-n" aria-label="Next">›</button>';
        box.addEventListener('click', function (e) { if (e.target === box) close(); });
        box.querySelector('.lb-x').addEventListener('click', close);
        box.querySelector('.lb-p').addEventListener('click', function () { step(-1); }); box.querySelector('.lb-n').addEventListener('click', function () { step(1); });
        var x0 = null; box.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
        box.addEventListener('touchend', function (e) { if (x0 == null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(dx) > 50) step(dx < 0 ? 1 : -1); });
        document.body.appendChild(box);
      }
      box._from = document.activeElement; box.hidden = false; document.body.style.overflow = 'hidden'; show(); box.querySelector('.lb-x').focus(); document.addEventListener('keydown', key);
    }
  })();
})();

;
/* ---- SparkNews command search ---- */
(function () {
  var trigger = document.querySelector('.search-trigger');
  if (!trigger || document.querySelector('.sn-search')) return;
  var rootLink = document.querySelector('a.logo');
  var home = rootLink ? new URL(rootLink.getAttribute('href'), location.href) : new URL('./', location.href);
  var root = new URL('.', home).href;
  var overlay = document.createElement('div');
  overlay.className = 'sn-search'; overlay.hidden = true;
  overlay.innerHTML = '<div class="sn-search-backdrop" data-search-close></div><section class="sn-search-panel" role="dialog" aria-modal="true" aria-labelledby="sn-search-title"><header class="sn-search-head"><div><p class="sn-search-eyebrow">SPARKNEWS / EXPLORE</p><h2 id="sn-search-title">What are you curious about?</h2></div><button class="sn-search-close" type="button" aria-label="Close search" data-search-close>×</button></header><label class="sn-search-field"><i class="ico ico-search" aria-hidden="true"></i><input type="search" autocomplete="off" spellcheck="false" placeholder="Search articles, ideas, discoveries…" aria-label="Search SparkNews"><kbd>ESC</kbd></label><div class="sn-search-meta"><span class="sn-search-status">RECENT STORIES</span><span class="sn-search-hint">↑ ↓ to navigate · ↵ to open</span></div><div class="sn-search-results" role="listbox" aria-label="Search results"></div><footer class="sn-search-foot"><span>Independent journalism. Follow your curiosity.</span><a href="' + root + 'search.html">Advanced search <span aria-hidden="true">↗</span></a></footer></section>';
  document.body.appendChild(overlay);
  var input=overlay.querySelector('input'), results=overlay.querySelector('.sn-search-results'), status=overlay.querySelector('.sn-search-status');
  var records=null, active=-1, lastFocus=null, timer=null, prepared=null;
  function close(){if(overlay.hidden)return;overlay.hidden=true;document.body.classList.remove('sn-search-open');if(lastFocus&&lastFocus.focus)lastFocus.focus();}
  function prepare(data){
    records=Array.isArray(data)?data:[];
    prepared=records.map(function(a){
      return {a:a,t:norm(a.t),b:norm([a.s,a.c,a.x,a.e].join(' ')),d:String(a.d||'')};
    });
  }
  function open(){
    lastFocus=document.activeElement;overlay.hidden=false;document.body.classList.add('sn-search-open');
    input.value='';active=-1;render('');input.focus();
    if(!records)fetch(root+'search.json').then(function(r){if(!r.ok)throw new Error('Search index unavailable');return r.json();})
      .then(function(data){prepare(data);render(input.value);})
      .catch(function(){status.textContent='SEARCH UNAVAILABLE';results.textContent='Please try the advanced search page.';});
  }
  function norm(s){return String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');}
  function score(item,words){
    var n=0;
    for(var i=0;i<words.length;i++){
      var w=words[i];if(!w)continue;
      if(item.t.indexOf(w)===0)n+=9;
      else if(item.t.indexOf(w)>=0)n+=6;
      else if(item.b.indexOf(w)>=0)n+=1;
      else return 0;
    }
    return n;
  }
  function render(query){
    if(!prepared){status.textContent='LOADING THE ARCHIVE';results.textContent='Gathering stories…';return;}
    var words=norm(query).trim().split(/\s+/).filter(Boolean), hits=[];
    for(var i=0;i<prepared.length;i++){
      var item=prepared[i], rank=words.length?score(item,words):1;
      if(rank>0){
        var hit={a:item.a,s:rank,d:item.d}, at=hits.length;
        while(at>0&&(hits[at-1].s<rank||(hits[at-1].s===rank&&hits[at-1].d<item.d)))at--;
        if(at<9){hits.splice(at,0,hit);if(hits.length>9)hits.pop();}
      }
    }
    status.textContent=words.length?(hits.length?hits.length+' MATCHING STORIES':'NO MATCHES YET'):'RECENT STORIES';results.textContent='';active=-1;
    if(!hits.length){var empty=document.createElement('div');empty.className='sn-search-empty';empty.innerHTML='<span class="sn-search-empty-mark">✳</span><strong>No stories found.</strong><span>Try a broader phrase or a different keyword.</span>';results.appendChild(empty);return;}
    hits.forEach(function(hit,i){var a=hit.a,link=document.createElement('a');link.className='sn-search-result';link.href=root+a.u;link.setAttribute('role','option');link.setAttribute('aria-selected','false');link.dataset.index=i;
      var copy=document.createElement('span');copy.className='sn-search-copy';var cat=document.createElement('span');cat.className='sn-search-category';cat.textContent=a.c||'SPARKNEWS';
      var title=document.createElement('strong');title.textContent=a.t||'Untitled story';var excerpt=document.createElement('span');excerpt.className='sn-search-excerpt';excerpt.textContent=a.e||a.s||'';
      var date=document.createElement('span');date.className='sn-search-date';date.textContent=a.df||'';var arrow=document.createElement('span');arrow.className='sn-search-arrow';arrow.textContent='↗';
      copy.appendChild(cat);copy.appendChild(title);copy.appendChild(excerpt);link.appendChild(copy);link.appendChild(date);link.appendChild(arrow);
      link.addEventListener('mouseenter',function(){setActive(i);});results.appendChild(link);
    });
  }
  function setActive(i){var links=results.querySelectorAll('.sn-search-result');if(!links.length)return;active=(i+links.length)%links.length;Array.prototype.forEach.call(links,function(el,n){el.setAttribute('aria-selected',n===active?'true':'false');});links[active].scrollIntoView({block:'nearest'});}
  trigger.addEventListener('click',open);
  overlay.addEventListener('click',function(e){if(e.target.closest('[data-search-close]'))close();});
  input.addEventListener('input',function(){clearTimeout(timer);timer=setTimeout(function(){render(input.value);},90);});
  input.addEventListener('keydown',function(e){if(e.key==='ArrowDown'){e.preventDefault();setActive(active+1);}else if(e.key==='ArrowUp'){e.preventDefault();setActive(active<0?0:active-1);}else if(e.key==='Enter'){var links=results.querySelectorAll('.sn-search-result');if(active>=0&&links[active]){e.preventDefault();links[active].click();}else if(input.value.trim())location.href=root+'search.html?q='+encodeURIComponent(input.value.trim());}});
  document.addEventListener('keydown',function(e){if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();if(overlay.hidden)open();else close();}else if(e.key==='/'&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!/^(INPUT|TEXTAREA|SELECT)$/.test((e.target||{}).tagName)&&!(e.target&&e.target.isContentEditable)){e.preventDefault();if(overlay.hidden)open();}else if(e.key==='Escape'&&!overlay.hidden)close();});
})();