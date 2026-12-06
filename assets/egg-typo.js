/* /typo-hunt/: find the misspelled word in each headline. Nothing is stored. */
(function () {
  'use strict';
  var H = [
    ['Local pigeon denies involvement in clock tower {incidnet|incident}'], ['Teapot refuses to brew coffee, {cties|cites} RFC 2324'],
    ['Nation’s spreadsheets quietly {agre|agree} on “final_v7_REAL”'], ['Vienna coffeehouse waiter {smilles|smiles} at guest; historians alarmed'],
    ['Cat knocks glass off table, insists it was {investigativ|investigative} journalism'], ['Tram 71 arrives on time; commuters check the sky for {omnes|omens}'],
    ['Man reads the terms and {conditons|conditions}; seeks medal, receives popup'], ['Sachertorte declared load-bearing element of the national {ecnomy|economy}'],
    ['Study finds nine out of ten readers skim past this {haedline|headline}'], ['Area man still unsure whether he {mutted|muted} the meeting'],
    ['Scientists discover lost-sock dimension; it is mostly {scoks|socks}'], ['Printer jams exactly when you are in a {hury|hurry}; experts say it can smell fear'],
    ['Houseplant given three weeks of attention; survives out of {spight|spite}'], ['Wednesday declared hump day; camel files formal {complaing|complaint}'],
    ['Experts: the other queue always moves faster, and it is {allways|always} the other queue'], ['Local stairs still undecided whether they go up or {dwon|down}'],
    ['World’s smallest violin plays Musikverein; reviewers call it {intimte|intimate}'], ['Meeting that could have been an email becomes a meeting about {emials|emails}'],
    ['Breaking: the “quick question” was not {qiuck|quick}'], ['Editor demands a correction to the correction of the {corection|correction}'],
    ['Weather: partly cloudy with a 40% chance of “per my last {emial|email}”'], ['Fridge sources say the leftovers are “fine, {probaly|probably}”']
  ];
  var el = document.getElementById('typo'), N = 10, T = 9;
  var order = H.map(function (_, i) { return i; }).sort(function () { return Math.random() - .5; }).slice(0, N);
  var i = 0, score = 0, hits = 0, left = T, timer = 0, locked = false;
  function parse(s) { var m = /\{([^|]+)\|([^}]+)\}/.exec(s); return { pre: s.slice(0, m.index), bad: m[1], good: m[2], post: s.slice(m.index + m[0].length) }; }
  function el$(t, c, x) { var e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
  function round() {
    var q = parse(H[order[i]][0]); left = T; locked = false; el.replaceChildren();
    var top = el$('p', 'egg-meta'); top.innerHTML = 'Headline <b>' + (i + 1) + '</b> of ' + N + ' &middot; Score <b id="sc">' + score + '</b> &middot; Time <b id="tm">' + left + '</b>';
    var bar = el$('div', 'egg-bar'); var fill = el$('i'); fill.style.width = '100%'; bar.appendChild(fill);
    var hd = el$('p', 'typo-head'); hd.setAttribute('role', 'group'); hd.setAttribute('aria-label', 'Click the misspelled word');
    var pieces = (q.pre + '\u0001' + q.post).split('\u0001'), full = [];
    pieces[0].split(/(\s+)/).forEach(function (w) { if (w) full.push({ t: w }); });
    full.push({ t: q.bad, bad: true });
    pieces[1].split(/(\s+)/).forEach(function (w) { if (w) full.push({ t: w }); });
    full.forEach(function (w) {
      if (/^\s+$/.test(w.t)) return hd.appendChild(document.createTextNode(' '));
      var b = el$('button', 'typo-w', w.t); b.type = 'button';
      b.onclick = function () {
        if (locked) return; locked = true; clearInterval(timer);
        if (w.bad) { var pts = 10 + left * 3; score += pts; hits++; b.classList.add('ok'); say('Caught it! +' + pts); }
        else { b.classList.add('no'); say('Not that one. It was “' + q.bad + '” (' + q.good + ').'); }
        setTimeout(next, 1100);
      };
      hd.appendChild(b);
    });
    var msg = el$('p', 'egg-say'); msg.id = 'tsay'; msg.setAttribute('role', 'status'); msg.textContent = 'One word is wrong. Find it before the presses roll.';
    el.append(top, bar, hd, msg);
    timer = setInterval(function () {
      left--; fill.style.width = (left / T * 100) + '%'; var tm = document.getElementById('tm'); if (tm) tm.textContent = left;
      if (left <= 0) { clearInterval(timer); locked = true; say('Too slow. It was “' + q.bad + '” (' + q.good + ').'); setTimeout(next, 1300); }
    }, 1000);
  }
  function say(t) { var m = document.getElementById('tsay'); if (m) m.textContent = t; var s = document.getElementById('sc'); if (s) s.textContent = score; }
  function next() { i++; if (i >= N) return end(); round(); }
  function end() {
    var rank = hits >= 10 ? 'Chief Proofreader of the Realm' : hits >= 8 ? 'Senior Copy Editor' : hits >= 6 ? 'Careful Intern' : hits >= 4 ? 'Autocorrect (unreliable)' : 'Unpaid Typesetter';
    el.replaceChildren(el$('h2', '', 'Final edition'), el$('p', 'egg-lead', 'You caught ' + hits + ' of ' + N + ' typos. Score: ' + score + '. Your rank: ' + rank + '.'));
    var b = el$('button', 'egg-btn primary', 'Hunt again'); b.type = 'button'; b.onclick = function () { location.reload(); };
    var d = el$('div', 'egg-btns'); d.appendChild(b); el.appendChild(d);
  }
  var go = document.getElementById('typo-go'); go.onclick = function () { go.parentNode.hidden = true; round(); };
})();
