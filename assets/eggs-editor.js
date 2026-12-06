/* SparkNews editor: Settings > Easter eggs. The humans.txt team page, extra headlines and secret words. Loaded on demand by editor.js. */
(function () {
  'use strict';
  window.SparkEggs = { panel: panel };

  function panel(ctx) {
    var h = ctx.h, field = ctx.field, check = ctx.check, V = ctx.V, mark = ctx.mark;
    var E = V.eggs = V.eggs || {};
    if (E.enabled === undefined) E.enabled = true;
    var H = E.humans = E.humans || {}; if (!Array.isArray(H.team)) H.team = []; if (!Array.isArray(H.thanks)) H.thanks = []; if (!Array.isArray(E.words)) E.words = []; if (!Array.isArray(E.headlines)) E.headlines = [];
    var box = h('section', { class: 'panel eggspanel' }), team = h('div', { class: 'annlist' }), words = h('div', { class: 'annlist' });

    function txt(obj, key, ph, max) { var i = h('input', { type: 'text', maxlength: String(max || 200), placeholder: ph || '', oninput: function () { obj[key] = i.value; mark(); } }); i.value = obj[key] || ''; return i; }
    function lines(arr, ph, rows, max) {
      var t = h('textarea', { rows: String(rows || 4), placeholder: ph || '', oninput: function () { var v = t.value.split('\n').map(function (x) { return x.trim().slice(0, max || 160); }).filter(Boolean); arr.length = 0; v.forEach(function (x) { arr.push(x); }); mark(); } });
      t.value = arr.join('\n'); return t;
    }
    function drawTeam() {
      team.replaceChildren();
      H.team.forEach(function (m, i) {
        team.appendChild(h('div', { class: 'annitem' },
          h('div', { class: 'row2' }, field('Name', txt(m, 'name', 'e.g. Anna', 60)), field('Role (make it fun)', txt(m, 'role', 'e.g. Chief Coffee Smuggler', 80))),
          field('Fun fact', txt(m, 'fun', 'e.g. Has never once finished a crossword.', 200)),
          h('div', { class: 'btnrow' },
            h('button', { class: 'btn', type: 'button', text: 'Move up', onclick: function () { if (i > 0) { H.team.splice(i - 1, 0, H.team.splice(i, 1)[0]); mark(); drawTeam(); } } }),
            h('button', { class: 'btn danger', type: 'button', text: 'Remove', onclick: function () { H.team.splice(i, 1); mark(); drawTeam(); } }))));
      });
      if (!H.team.length) team.appendChild(h('p', { class: 'hint', text: 'Nobody listed yet. Add the people who make the site; they appear on /humans.txt.' }));
    }
    function drawWords() {
      words.replaceChildren();
      E.words.forEach(function (w, i) {
        words.appendChild(h('div', { class: 'annitem' },
          h('div', { class: 'row2' }, field('Secret word (letters and digits, 3 to 16)', txt(w, 'word', 'e.g. kaffee', 16)), field('Link (optional)', txt(w, 'link', 'https://… or a page like teapot/', 200))),
          field('What the site says when a visitor types it', txt(w, 'reply', 'e.g. Kaffee und Kuchen? Yes, please.', 220)),
          h('div', { class: 'btnrow' }, h('button', { class: 'btn danger', type: 'button', text: 'Remove', onclick: function () { E.words.splice(i, 1); mark(); drawWords(); } }))));
      });
      if (!E.words.length) words.appendChild(h('p', { class: 'hint', text: 'No secret words yet. Visitors can type a word anywhere on the site (outside a text box) and a little message pops up.' }));
    }
    var on = check('Easter eggs are on (hidden pages, games and secret words)', E.enabled !== false, function () { E.enabled = on.input.checked; mark(); });
    box.appendChild(h('h3', { text: 'Easter eggs' }));
    box.appendChild(h('p', { class: 'hint', text: 'Hidden games and jokes for curious visitors: /secrets/ lists them all. Nothing is tracked or stored. Switch them off to remove every hidden page and script.' }));
    box.appendChild(on.box);
    box.appendChild(h('h3', { text: 'humans.txt: the team page' }));
    box.appendChild(h('p', { class: 'hint', text: 'A plain text file at /humans.txt that tells the world who built the site. Make it about the team and make it fun.' }));
    box.appendChild(field('Opening line', txt(H, 'intro', 'e.g. We are a small newsroom with a large teapot.', 300)));
    box.appendChild(team);
    box.appendChild(h('div', { class: 'btnrow' }, h('button', { class: 'btn', type: 'button', text: 'Add a team member', onclick: function () { if (H.team.length >= 40) return; H.team.push({ name: '', role: '', fun: '' }); mark(); drawTeam(); } })));
    box.appendChild(field('Thanks (one line each)', lines(H.thanks, 'Everyone who read the terms and conditions.\nThe pigeon.', 4, 160)));
    box.appendChild(h('h3', { text: 'Your own jokes' }));
    box.appendChild(field('Extra "breaking news" headlines (one per line)', lines(E.headlines, 'Intern discovers the good scissors\nOffice plant promoted to deputy editor', 5, 140), 'Shown when a visitor types "extra", next to the built-in ones.'));
    box.appendChild(h('h4', { text: 'Secret words' }));
    box.appendChild(words);
    box.appendChild(h('div', { class: 'btnrow' }, h('button', { class: 'btn', type: 'button', text: 'Add a secret word', onclick: function () { if (E.words.length >= 40) return; E.words.push({ word: '', reply: '', link: '' }); mark(); drawWords(); } })));
    box.appendChild(h('p', { class: 'hint', text: 'Built in already: the Konami code, typing "extra", "secrets", "tea", "coffee", "teapot", "typos", "slots", five quick clicks on the logo, three on the trademark sign, a pigeon that visits idle readers, and a tab title that misses you.' }));
    drawTeam(); drawWords();
    return box;
  }
})();
