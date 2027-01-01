/* SparkNews Research Lab. Everything stays in this browser (localStorage); searches go straight to the public services.
   All outside text is put on the page with textContent, never as HTML. */
(function () {
  'use strict';
  var KEY = 'sn-research-v1', TOUR = 'sn-research-tour';
  var popped = new URLSearchParams(location.search).get('pop');
  var desk = document.getElementById('desk'), wins = {}, z = 10, state, memory = null;

  function h(tag, attrs) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (k === 'text') e.textContent = v;
      else if (k === 'value') e.value = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
    });
    for (var i = 2; i < arguments.length; i++) add(e, arguments[i]);
    return e;
  }
  function add(e, c) { if (Array.isArray(c)) c.forEach(function (x) { add(e, x); }); else if (c != null && c !== false) e.append(c); }
  function svg(tag, attrs) { var e = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); return e; }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function toast(t) { var e = document.getElementById('toast'); e.textContent = t; e.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(function () { e.classList.remove('show'); }, 2200); }
  function safeUrl(u) { return /^https?:\/\//i.test(u || '') ? u : ''; }

  /* line icons, drawn like the editor's */
  var ICONS = {
    search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14zM16 16l5 5', reader: 'M12 6C10 4.5 7 4 3 4.5V19c4-.5 7 0 9 1.500 2-1.500 5-2 9-1.500V4.500C17 4 14 4.500 12 6zM12 6v14.5',
    sources: 'M4 4h4v16H4zM8 6h4v14H8zM13.5 6.5l3.800-1L21 19l-3.800 1z', notes: 'M5 3h14v12l-6 6H5zM19 15h-6v6M8 8h8M8 12h6',
    board: 'M3 4h7v5H3zM14 15h7v5h-7zM6.500 9v4a4.500 4.500 0 0 0 4.500 4.500h3M11.500 15l2.500 2.500-2.500 2.500', claims: 'M12 3v18M7 21h10M5 7h14M5 7l-3 7a3.500 3.500 0 0 0 6 0zM19 7l-3 7a3.500 3.500 0 0 0 6 0z',
    timeline: 'M6 3v18M6 7h5M6 12h9M6 17h6M14 7h4M18 12h2M15 17h4', trends: 'M3 3v18h18M6 15l4-5 4 3 6-8', writer: 'M4 20l1-4L16.500 4.500a2.100 2.100 0 0 1 3 3L8 19zM14 7l3 3',
    plus: 'M12 5v14M5 12h14', scale: 'M12 4v16M6 8h12M6 8l-3 6h6zM18 8l-3 6h6z', grid: 'M3 4h8v7H3zM13 4h8v7h-8zM3 13h8v7H3zM13 13h8v7h-8z',
    help: 'M12 3a9 9 0 1 0 0 18a9 9 0 0 0 0-18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.400-1 .900-1 1.700M12 17h.01',
    pop: 'M14 4h6v6M20 4l-9 9M11 5H4v15h15v-7', max: 'M5 5h14v14H5z', x: 'M6 6l12 12M18 6L6 18', check: 'M5 12.500l4.500 4.500L19 7', pointer: 'M6 3l12 10h-6l3 7-3 1.500-3-7-3 4z'
  };
  function icon(name) { var e = svg('svg', { viewBox: '0 0 24 24', class: 'ic', 'aria-hidden': 'true' }); e.append(svg('path', { d: ICONS[name] })); return e; }

  /* ------------------------------------------------------------ data */
  function blank(name) { return { id: uid(), name: name, question: '', sources: [], notes: [], claims: [], events: [], links: [], pos: {}, draft: '' }; }
  function load() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { s = memory; }
    if (!s || !s.projects || !s.projects.length) { var p = blank('My first research'); s = { current: p.id, projects: [p] }; }
    state = s;
  }
  function save() {
    memory = state;
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('This browser cannot save. Use Export to keep your work.'); }
  }
  function P() { return state.projects.filter(function (p) { return p.id === state.current; })[0] || state.projects[0]; }
  function commit(except) { save(); renderAll(except); }

  function cite(s, style) {
    var who = s.authors || s.publisher || 'Unknown', year = s.year || 'n.d.', url = s.url || '';
    if (style === 'mla') return who + '. "' + s.title + '." ' + (s.publisher ? s.publisher + ', ' : '') + year + ', ' + url + '.';
    if (style === 'bibtex') return '@misc{' + who.split(/[ ,]/)[0].replace(/\W/g, '') + (s.year || '') + ',\n  title = {' + s.title + '},\n  author = {' + who + '},\n  year = {' + year + '},\n  url = {' + url + '}\n}';
    return who + ' (' + year + '). ' + s.title + '. ' + (s.publisher ? s.publisher + '. ' : '') + url;
  }
  function addSource(s) {
    var p = P();
    if (s.url && p.sources.some(function (x) { return x.url === s.url; })) return toast('Already in your sources');
    s.id = uid(); s.checks = []; p.sources.push(s); commit('search'); toast('Source saved');
  }
  function addNote(text, sourceId) { P().notes.unshift({ id: uid(), text: text, tag: '', source: sourceId || '' }); commit(); toast('Note added'); }

  /* ------------------------------------------------------------ search services */
  function getJson(url) { return fetch(url, { referrerPolicy: 'no-referrer' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  var ENGINES = {
    wiki: ['Wikipedia', function (q, lang) {
      return getJson('https://' + lang + '.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*&srlimit=12&srsearch=' + encodeURIComponent(q)).then(function (j) {
        return j.query.search.map(function (x) { return { title: x.title, info: new DOMParser().parseFromString(x.snippet, 'text/html').body.textContent, url: 'https://' + lang + '.wikipedia.org/wiki/' + encodeURIComponent(x.title.replace(/ /g, '_')), publisher: 'Wikipedia', year: String(new Date().getFullYear()), wiki: [lang, x.title] }; });
      });
    }],
    openalex: ['Scientific papers (OpenAlex)', function (q) {
      return getJson('https://api.openalex.org/works?per-page=12&search=' + encodeURIComponent(q)).then(function (j) {
        return j.results.map(function (x) {
          var who = (x.authorships || []).slice(0, 3).map(function (a) { return a.author.display_name; }).join(', ');
          return { title: x.display_name || '(untitled)', authors: who, year: String(x.publication_year || ''), url: x.doi || x.id, publisher: (x.primary_location && x.primary_location.source && x.primary_location.source.display_name) || '', info: who + ' · cited ' + x.cited_by_count + ' times' };
        });
      });
    }],
    crossref: ['Published works (Crossref)', function (q) {
      return getJson('https://api.crossref.org/works?rows=12&query=' + encodeURIComponent(q)).then(function (j) {
        return j.message.items.map(function (x) {
          var who = (x.author || []).slice(0, 3).map(function (a) { return [a.given, a.family].filter(Boolean).join(' '); }).join(', ');
          var year = x.issued && x.issued['date-parts'] && x.issued['date-parts'][0][0];
          return { title: (x.title || ['(untitled)'])[0], authors: who, year: year ? String(year) : '', url: x.URL, publisher: x.publisher || '', info: [who, x.type].filter(Boolean).join(' · ') };
        });
      });
    }],
    books: ['Books (Open Library)', function (q) {
      return getJson('https://openlibrary.org/search.json?limit=12&fields=title,author_name,first_publish_year,key,publisher&q=' + encodeURIComponent(q)).then(function (j) {
        return j.docs.map(function (x) { var who = (x.author_name || []).slice(0, 3).join(', '); return { title: x.title, authors: who, year: String(x.first_publish_year || ''), url: 'https://openlibrary.org' + x.key, publisher: (x.publisher || [''])[0], info: who }; });
      });
    }]
  };

  /* ------------------------------------------------------------ the windows */
  var ui = { q: '', engine: 'wiki', lang: 'en', results: null, read: null, trend: '', pick: null, style: 'apa', linkKind: 'supports' };
  var CHECKS = ['I know who wrote it', 'It has a date and is recent enough', 'It shows where its facts come from', 'The publisher is independent of the subject', 'A second source says the same', 'It separates facts from opinion'];

  function sourceSelect(value, onchange) {
    var s = h('select', { 'aria-label': 'Source', onchange: function () { onchange(s.value); } }, h('option', { value: '', text: 'No source' }), P().sources.map(function (x) { return h('option', { value: x.id, text: x.title.slice(0, 50) }); }));
    s.value = value || ''; return s;
  }
  function empty(t) { return h('div', { class: 'empty', text: t }); }
  function remove(list, item) { var i = list.indexOf(item); if (i >= 0) list.splice(i, 1); var p = P(); p.links = p.links.filter(function (l) { return l.a !== item.id && l.b !== item.id; }); commit(); }

  var APPS = {
    search: { icon: 'search', name: 'Search', w: 420, hgt: 520, draw: function (box) {
      var p = P(), out = h('div');
      var q = h('input', { value: ui.q, placeholder: 'What do you want to find out?', 'aria-label': 'Search', oninput: function () { ui.q = q.value; } });
      var eng = h('select', { 'aria-label': 'Where to search', onchange: function () { ui.engine = eng.value; } }, Object.keys(ENGINES).map(function (k) { return h('option', { value: k, text: ENGINES[k][0] }); })); eng.value = ui.engine;
      var lang = h('select', { 'aria-label': 'Wikipedia language', onchange: function () { ui.lang = lang.value; } }, ['en', 'de', 'fr', 'es', 'it'].map(function (l) { return h('option', { value: l, text: l.toUpperCase() }); })); lang.value = ui.lang;
      function results() {
        var r = ui.results;
        out.replaceChildren();
        if (r === 'loading') return add(out, empty('Searching…'));
        if (r === 'error') return add(out, empty('That service did not answer. Check your connection or try another one.'));
        if (!r) return add(out, empty('Pick a place to search, type a question and press Enter.'));
        if (!r.length) return add(out, empty('Nothing found. Try fewer words.'));
        add(out, r.map(function (x) {
          return h('div', { class: 'card' }, h('h4', { text: x.title }), h('div', { class: 'muted', text: [x.year, x.info].filter(Boolean).join(' · ') }),
            h('div', { class: 'row' }, h('button', { text: '+ Save source', onclick: function () { addSource({ title: x.title, url: x.url, authors: x.authors || '', year: x.year, publisher: x.publisher }); } }),
              x.wiki ? h('button', { text: 'Read here', onclick: function () { read(x); } }) : null,
              safeUrl(x.url) ? h('a', { class: 'btn', href: x.url, target: '_blank', rel: 'noopener noreferrer', text: 'Open' }) : null));
        }));
      }
      add(box, [h('form', { onsubmit: function (e) {
        e.preventDefault(); if (!q.value.trim()) return;
        ui.results = 'loading'; results();
        var mine = ui.token = uid();
        ENGINES[ui.engine][1](q.value.trim(), ui.lang).then(function (r) { if (ui.token === mine) { ui.results = r; renderOne('search'); } }, function () { if (ui.token === mine) { ui.results = 'error'; renderOne('search'); } });
      } }, h('div', { class: 'row' }, q, h('button', { class: 'primary', text: 'Search' })), h('div', { class: 'row', style: 'margin-top:6px' }, eng, lang)),
      h('input', { style: 'margin-top:8px', value: p.question, placeholder: 'Your research question (saved with the project)', 'aria-label': 'Research question', oninput: function (e) { p.question = e.target.value; save(); } }), out]);
      results();
    } },

    reader: { icon: 'reader', name: 'Reader', w: 460, hgt: 520, draw: function (box) {
      var r = ui.read;
      if (!r) return add(box, empty('Press “Read here” on a Wikipedia result. Then select any sentence and keep it as a note or a claim.'));
      var body = h('div', { class: 'extract', text: r.text || 'Loading…' });
      function picked() { var s = String(window.getSelection()).trim(); if (!s) toast('First select some text in the article'); return s.slice(0, 1000); }
      function src() { var x = P().sources.filter(function (s) { return s.url === r.url; })[0]; if (!x) { addSource({ title: r.title, url: r.url, authors: '', year: String(new Date().getFullYear()), publisher: 'Wikipedia' }); x = P().sources[P().sources.length - 1]; } return x; }
      add(box, [h('h3', { text: r.title }), h('div', { class: 'row' },
        h('button', { onclick: function () { var s = picked(); if (s) addNote('“' + s + '”', src().id); } }, icon('notes'), 'Selection to note'),
        h('button', { onclick: function () { var s = picked(); if (!s) return; src(); P().claims.unshift({ id: uid(), text: s, pro: [], con: [] }); commit(); open('claims'); } }, icon('scale'), 'Selection to claim'),
        h('button', { onclick: function () { ui.trend = r.title; open('trends'); renderOne('trends'); } }, icon('trends'), 'How popular?')), body]);
    } },

    sources: { icon: 'sources', name: 'Sources', w: 420, hgt: 500, draw: function (box) {
      var p = P();
      var style = h('select', { 'aria-label': 'Citation style', onchange: function () { ui.style = style.value; } }, [['apa', 'APA'], ['mla', 'MLA'], ['bibtex', 'BibTeX']].map(function (o) { return h('option', { value: o[0], text: o[1] }); })); style.value = ui.style;
      var t = h('input', { placeholder: 'Title', 'aria-label': 'Title' }), u = h('input', { placeholder: 'Link (optional)', 'aria-label': 'Link' }), a = h('input', { placeholder: 'Author or person interviewed', 'aria-label': 'Author' });
      add(box, [h('div', { class: 'row' }, style, h('button', { text: 'Copy all citations', onclick: function () { copy(p.sources.map(function (s) { return cite(s, ui.style); }).join('\n\n')); } })),
        h('details', {}, h('summary', { text: 'Add your own (interview, letter, book…)' }), h('form', { class: 'card', onsubmit: function (e) { e.preventDefault(); if (t.value.trim()) addSource({ title: t.value.trim(), url: safeUrl(u.value.trim()), authors: a.value.trim(), year: String(new Date().getFullYear()), publisher: '' }); } }, t, u, a, h('button', { class: 'primary', text: 'Add source' }))),
        p.sources.length ? null : empty('Nothing saved yet. Search and press “+ Save source”.'),
        p.sources.map(function (s) {
          var bar = h('i'), label = h('span', { class: 'muted' });
          function score() { var n = s.checks.length, c = n >= 5 ? '#51cf66' : n >= 3 ? '#ffd166' : '#ff6b6b'; bar.style.width = (n / CHECKS.length * 100) + '%'; bar.style.background = c; label.textContent = 'Trust check ' + n + ' of ' + CHECKS.length + (n >= 5 ? ' · strong' : n >= 3 ? ' · use with care' : ' · not checked enough'); }
          score();
          return h('div', { class: 'card' }, h('h4', { text: s.title }), h('div', { class: 'muted', text: cite(s, 'apa') }), h('div', { class: 'meter' }, bar), label,
            h('details', { class: 'checks' }, h('summary', { text: 'Check this source' }), CHECKS.map(function (c, i) {
              var box2 = h('input', { type: 'checkbox', onchange: function () { s.checks = s.checks.filter(function (x) { return x !== i; }); if (box2.checked) s.checks.push(i); save(); score(); } }); box2.checked = s.checks.indexOf(i) >= 0;
              return h('label', {}, box2, c);
            })),
            h('div', { class: 'row' }, h('button', { text: 'Copy citation', onclick: function () { copy(cite(s, ui.style)); } }), safeUrl(s.url) ? h('a', { class: 'btn', href: s.url, target: '_blank', rel: 'noopener noreferrer', text: 'Open' }) : null, h('button', { text: 'Delete', onclick: function () { if (confirm('Delete this source?')) remove(p.sources, s); } })));
        })]);
    } },

    notes: { icon: 'notes', name: 'Notes', w: 340, hgt: 460, draw: function (box) {
      var p = P(), t = h('textarea', { placeholder: 'A fact, a quote, an idea…', 'aria-label': 'New note' });
      var find = h('input', { placeholder: 'Filter notes or #tags', 'aria-label': 'Filter notes', value: ui.find || '', oninput: function () { ui.find = find.value; filter(); } });
      var cards = p.notes.map(function (n) {
        var text = h('textarea', { value: n.text, 'aria-label': 'Note', oninput: function () { n.text = text.value; save(); } });
        var tag = h('input', { value: n.tag, placeholder: 'tag', 'aria-label': 'Tag', oninput: function () { n.tag = tag.value.replace(/^#/, ''); save(); } });
        var c = h('div', { class: 'card' }, text, h('div', { class: 'row' }, tag, sourceSelect(n.source, function (v) { n.source = v; save(); }), h('button', { title: 'Delete note', 'aria-label': 'Delete note', onclick: function () { remove(p.notes, n); } }, icon('x'))));
        c.note = n; return c;
      });
      function filter() { var q = (ui.find || '').toLowerCase().replace(/^#/, ''); cards.forEach(function (c) { c.hidden = !!q && (c.note.text + ' ' + c.note.tag).toLowerCase().indexOf(q) < 0; }); }
      add(box, [t, h('div', { class: 'row' }, h('button', { class: 'primary', text: 'Add note', onclick: function () { if (t.value.trim()) addNote(t.value.trim()); } })), find, cards.length ? cards : empty('No notes yet.')]);
      filter();
    } },

    board: { icon: 'board', name: 'Evidence board', w: 620, hgt: 480, draw: function (box) {
      var p = P(), board = h('div', { class: 'board' }), lines = svg('svg', {}), pins = {};
      var items = p.sources.map(function (s) { return [s.id, 'source', s.title]; }).concat(p.notes.map(function (n) { return [n.id, 'note', n.text]; }), p.claims.map(function (c) { return [c.id, 'claim', c.text]; }));
      var colours = { supports: '#51cf66', contradicts: '#ff6b6b', related: '#9db4ff' };
      var defs = svg('defs', {});
      Object.keys(colours).forEach(function (k) { var m = svg('marker', { id: 'a-' + k, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 6, markerHeight: 6, orient: 'auto' }); m.append(svg('path', { d: 'M0 0L10 5L0 10z', fill: colours[k] })); defs.append(m); });
      function draw() {
        lines.replaceChildren(defs);
        p.links.forEach(function (l) {
          var a = pins[l.a], b = pins[l.b]; if (!a || !b) return;
          var x1 = a.offsetLeft + a.offsetWidth / 2, y1 = a.offsetTop + a.offsetHeight / 2, x2 = b.offsetLeft + b.offsetWidth / 2, y2 = b.offsetTop + b.offsetHeight / 2;
          var dx = x2 - x1, dy = y2 - y1, cut = Math.min(Math.abs((b.offsetWidth / 2 + 6) / (dx || .01)), Math.abs((b.offsetHeight / 2 + 6) / (dy || .01)), 1);
          lines.append(svg('path', { class: 'flow', stroke: colours[l.kind], 'marker-end': 'url(#a-' + l.kind + ')', d: 'M' + x1 + ' ' + y1 + ' Q' + (x1 + x2) / 2 + ' ' + ((y1 + y2) / 2 - 40) + ' ' + (x2 - dx * cut) + ' ' + (y2 - dy * cut) }));
        });
      }
      items.forEach(function (it, i) {
        var at = p.pos[it[0]] || (p.pos[it[0]] = [20 + (i % 3) * 200, 20 + Math.floor(i / 3) * 110]);
        var pin = h('div', { class: 'pin ' + it[1] + (ui.pick === it[0] ? ' pick' : ''), style: 'left:' + at[0] + 'px;top:' + at[1] + 'px', tabindex: 0, text: it[2].slice(0, 110) });
        pins[it[0]] = pin; board.append(pin);
        function tap() {
          if (!ui.pick) { ui.pick = it[0]; pin.classList.add('pick'); return; }
          if (ui.pick !== it[0]) {
            var same = p.links.filter(function (l) { return l.a === ui.pick && l.b === it[0]; })[0];
            if (same) p.links.splice(p.links.indexOf(same), 1); else p.links.push({ a: ui.pick, b: it[0], kind: ui.linkKind });
          }
          ui.pick = null; commit();
        }
        pin.addEventListener('keydown', function (e) { if (e.key === 'Enter') tap(); });
        drag(pin, function () { return [pin.offsetLeft, pin.offsetTop]; }, function (x, y) { at[0] = Math.max(0, Math.min(1420, x)); at[1] = Math.max(0, Math.min(900, y)); pin.style.left = at[0] + 'px'; pin.style.top = at[1] + 'px'; draw(); }, function (moved) { if (moved) save(); else tap(); });
      });
      board.prepend(lines);
      var kind = h('select', { 'aria-label': 'Arrow meaning', onchange: function () { ui.linkKind = kind.value; } }, ['supports', 'contradicts', 'related'].map(function (k) { return h('option', { value: k, text: 'Arrow means: ' + k }); })); kind.value = ui.linkKind;
      add(box, [h('div', { class: 'row' }, kind, h('span', { class: 'muted', text: 'Click one card, then another, to draw an arrow (again to remove it). Drag to move.' })), items.length ? board : empty('Save sources, notes or claims and they appear here as cards.')]);
      requestAnimationFrame(draw);
    } },

    claims: { icon: 'claims', name: 'Fact check', w: 420, hgt: 480, draw: function (box) {
      var p = P(), t = h('input', { placeholder: 'A statement you want to test', 'aria-label': 'New claim' });
      add(box, [h('form', { class: 'row', onsubmit: function (e) { e.preventDefault(); if (t.value.trim()) { p.claims.unshift({ id: uid(), text: t.value.trim(), pro: [], con: [] }); commit(); } } }, t, h('button', { class: 'primary', text: 'Test it' })),
        p.claims.length ? null : empty('Write down a claim, then attach sources for and against it.'),
        p.claims.map(function (c) {
          var has = function (id) { return p.sources.some(function (s) { return s.id === id; }); };
          c.pro = c.pro.filter(has); c.con = c.con.filter(has);
          var pro = c.pro.length, con = c.con.length;
          var verdict = !pro && !con ? 'Unchecked' : pro >= 2 && !con ? 'Well supported' : con >= 2 && !pro ? 'Looks false' : pro && con ? 'Disputed: explain both sides' : 'Only one source: find another';
          function chooser(side, label) {
            var s = h('select', { 'aria-label': label, onchange: function () { if (s.value) { c.pro = c.pro.filter(function (x) { return x !== s.value; }); c.con = c.con.filter(function (x) { return x !== s.value; }); c[side].push(s.value); commit(); } } }, h('option', { value: '', text: label }), p.sources.map(function (x) { return h('option', { value: x.id, text: x.title.slice(0, 40) }); }));
            return s;
          }
          function names(ids, sign) { return ids.map(function (id) { var s = p.sources.filter(function (x) { return x.id === id; })[0]; return h('div', { class: 'muted' }, icon(sign), ' ' + s.title.slice(0, 60) + ' ', h('button', { class: 'ghost', title: 'Detach', 'aria-label': 'Detach', onclick: function () { c.pro = c.pro.filter(function (x) { return x !== id; }); c.con = c.con.filter(function (x) { return x !== id; }); commit(); } }, icon('x'))); }); }
          return h('div', { class: 'card' }, h('h4', { text: c.text }), h('span', { class: 'tag', text: verdict }),
            h('div', { class: 'meter', style: con ? 'background:#ff6b6b' : '' }, h('i', { style: 'background:#51cf66;width:' + (pro + con ? pro / (pro + con) * 100 : 0) + '%' })),
            names(c.pro, 'check'), names(c.con, 'x'), h('div', { class: 'row' }, chooser('pro', '+ supports'), chooser('con', '+ contradicts'), h('button', { text: 'Delete', onclick: function () { remove(p.claims, c); } })));
        })]);
    } },

    timeline: { icon: 'timeline', name: 'Timeline', w: 340, hgt: 460, draw: function (box) {
      var p = P(), d = h('input', { type: 'date', 'aria-label': 'Date' }), t = h('input', { placeholder: 'What happened?', 'aria-label': 'Event' });
      add(box, [h('form', { onsubmit: function (e) { e.preventDefault(); if (d.value && t.value.trim()) { p.events.push({ id: uid(), date: d.value, text: t.value.trim() }); commit(); } } }, d, t, h('button', { class: 'primary', text: 'Add to timeline' })),
        h('div', { class: 'tl' }, p.events.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).map(function (ev) {
          return h('div', { class: 'card' }, h('b', { text: ev.date }), h('div', { text: ev.text }), h('button', { class: 'ghost', text: 'Delete', onclick: function () { remove(p.events, ev); } }));
        }))]);
    } },

    trends: { icon: 'trends', name: 'Trends', w: 480, hgt: 360, draw: function (box) {
      var out = h('div'), t = h('input', { value: ui.trend, placeholder: 'Name of a Wikipedia article', 'aria-label': 'Topic' });
      function show() {
        if (!ui.trend) return add(out, empty('See how often people looked a topic up in the last 60 days.'));
        add(out, empty('Loading…'));
        var end = new Date(Date.now() - 2 * 864e5), start = new Date(end - 59 * 864e5), f = function (x) { return x.toISOString().slice(0, 10).replace(/-/g, ''); };
        getJson('https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article/' + ui.lang + '.wikipedia/all-access/user/' + encodeURIComponent(ui.trend.replace(/ /g, '_')) + '/daily/' + f(start) + '/' + f(end)).then(function (j) {
          var v = j.items.map(function (x) { return x.views; }), max = Math.max.apply(null, v) || 1;
          var pts = v.map(function (n, i) { return (i / Math.max(1, v.length - 1) * 580 + 10).toFixed(1) + ' ' + (180 - n / max * 160).toFixed(1); });
          var c = svg('svg', { viewBox: '0 0 600 210', class: 'chart' }); c.append(svg('path', { class: 'line', pathLength: 100, d: 'M' + pts.join('L') }));
          [[10, 'top day: ' + max.toLocaleString(), 12], [10, String(start.toISOString().slice(0, 10)), 202], [520, end.toISOString().slice(0, 10), 202]].forEach(function (l) { var e = svg('text', { x: l[0], y: l[2] }); e.textContent = l[1]; c.append(e); });
          out.replaceChildren(h('h4', { text: ui.trend }), c, h('div', { class: 'muted', text: v.reduce(function (a, b) { return a + b; }, 0).toLocaleString() + ' views in 60 days. Popular is not the same as important.' }));
        }, function () { out.replaceChildren(empty('No numbers for that title. Use the exact name of the Wikipedia article.')); });
      }
      add(box, [h('form', { class: 'row', onsubmit: function (e) { e.preventDefault(); ui.trend = t.value.trim(); renderOne('trends'); } }, t, h('button', { class: 'primary', text: 'Show' })), out]);
      show();
    } },

    writer: { icon: 'writer', name: 'Writer', w: 460, hgt: 500, draw: function (box) {
      var p = P(), t = h('textarea', { style: 'min-height:260px', value: p.draft, placeholder: 'Write here…', 'aria-label': 'Draft', oninput: function () { p.draft = t.value; save(); count(); } });
      var n = h('div', { class: 'muted' });
      function count() { var w = (p.draft.trim().match(/\S+/g) || []).length; n.textContent = w + ' words · about ' + Math.max(1, Math.round(w / 220)) + ' min read · ' + p.sources.length + ' sources'; }
      count();
      function outline() {
        var lines = ['# ' + (p.question || p.name), '', '## Why this matters', '', '## What we found'];
        p.notes.forEach(function (x) { var s = p.sources.filter(function (y) { return y.id === x.source; })[0]; lines.push('- ' + x.text + (s ? ' (' + (s.authors || s.publisher || s.title) + ', ' + s.year + ')' : '')); });
        if (p.claims.length) { lines.push('', '## What is still disputed'); p.claims.forEach(function (c) { lines.push('- ' + c.text + ' [' + c.pro.length + ' for, ' + c.con.length + ' against]'); }); }
        if (p.events.length) { lines.push('', '## Timeline'); p.events.slice().sort(function (a, b) { return a.date < b.date ? -1 : 1; }).forEach(function (e) { lines.push('- ' + e.date + ': ' + e.text); }); }
        lines.push('', '## Sources'); p.sources.forEach(function (s, i) { lines.push((i + 1) + '. ' + cite(s, ui.style === 'mla' ? 'mla' : 'apa')); });
        return lines.join('\n');
      }
      add(box, [h('div', { class: 'row' }, h('button', { class: 'primary', onclick: function () { if (p.draft.trim() && !confirm('Replace your draft with a new outline?')) return; p.draft = outline(); commit(); } }, icon('writer'), 'Build outline from my research'), h('button', { text: 'Copy', onclick: function () { copy(p.draft); } }), h('button', { text: 'Download', onclick: function () { download(p.name + '.md', p.draft, 'text/markdown'); } })), t, n]);
    } }
  };
  function read(x) {
    ui.read = { title: x.title, url: x.url, text: '' }; open('reader'); renderOne('reader');
    var r = ui.read;
    getJson('https://' + x.wiki[0] + '.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&format=json&origin=*&titles=' + encodeURIComponent(x.wiki[1])).then(function (j) {
      var pages = j.query.pages; r.text = pages[Object.keys(pages)[0]].extract || 'No text.'; if (ui.read === r) renderOne('reader');
    }, function () { r.text = 'Could not load the article.'; if (ui.read === r) renderOne('reader'); });
  }

  function copy(t) { navigator.clipboard.writeText(t).then(function () { toast('Copied'); }, function () { window.prompt('Copy this', t); }); }
  function download(name, text, type) { var a = h('a', { href: URL.createObjectURL(new Blob([text], { type: type })), download: name.replace(/[^\w .-]+/g, '_') }); document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 5000); }

  /* ------------------------------------------------------------ window manager */
  function drag(el, where, move, end) {
    el.addEventListener('pointerdown', function (e) {
      if (e.button || (el.classList.contains('bar') && e.target.closest('button'))) return;
      var from = where(), x = e.clientX, y = e.clientY, moved = false;
      el.setPointerCapture(e.pointerId);
      function mv(ev) { if (!moved && Math.abs(ev.clientX - x) + Math.abs(ev.clientY - y) < 4) return; moved = true; move(from[0] + ev.clientX - x, from[1] + ev.clientY - y); }
      function up() { el.removeEventListener('pointermove', mv); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); if (end) end(moved); }
      el.addEventListener('pointermove', mv); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    });
  }
  function layout() { if (popped) return; state.layout = {}; Object.keys(wins).forEach(function (id) { var e = wins[id].el; state.layout[id] = [e.offsetLeft, e.offsetTop, e.offsetWidth, e.offsetHeight]; }); save(); }
  function focus(id) { var w = wins[id]; if (!w) return; ui.front = id; if (!w.el.classList.contains('focus') || +w.el.style.zIndex !== z) w.el.style.zIndex = ++z; Object.keys(wins).forEach(function (k) { wins[k].el.classList.toggle('focus', k === id); }); dock(); }
  function open(id, at) {
    var app = APPS[id]; if (!app) return;
    if (wins[id]) return focus(id);
    var n = Object.keys(wins).length, W = desk.clientWidth, H = desk.clientHeight;
    var r = at || [30 + n * 34, 14 + n * 28, Math.min(app.w, W - 20), Math.min(app.hgt, H - 20)];
    r[0] = Math.max(0, Math.min(r[0], W - 120)); r[1] = Math.max(0, Math.min(r[1], H - 60));
    var body = h('div', { class: 'body' }), title = h('div', { class: 'bar' }, h('strong', {}, icon(app.icon), app.name),
      popped ? null : h('button', { title: 'Open in its own browser window', 'aria-label': 'Pop out', onclick: function () { if (window.open('?pop=' + id, 'sn-lab-' + id, 'popup,width=' + app.w + ',height=' + app.hgt)) close(id); else toast('Your browser blocked the new window'); } }, icon('pop')),
      h('button', { title: 'Full size', 'aria-label': 'Full size', onclick: function () { el.classList.toggle('max'); renderOne(id); } }, icon('max')),
      popped ? null : h('button', { title: 'Close', 'aria-label': 'Close', onclick: function () { close(id); } }, icon('x')));
    var grip = h('div', { class: 'grip' });
    var el = h('section', { class: 'win', 'data-app': id, 'aria-label': app.name, style: 'left:' + r[0] + 'px;top:' + r[1] + 'px;width:' + r[2] + 'px;height:' + r[3] + 'px', onpointerdown: function () { focus(id); } }, title, body, grip);
    wins[id] = { el: el, body: body }; desk.append(el);
    drag(title, function () { return [el.offsetLeft, el.offsetTop]; }, function (x, y) { el.style.left = Math.max(-el.offsetWidth + 90, Math.min(desk.clientWidth - 90, x)) + 'px'; el.style.top = Math.max(0, Math.min(desk.clientHeight - 36, y)) + 'px'; }, layout);
    drag(grip, function () { return [el.offsetWidth, el.offsetHeight]; }, function (w, hh) { el.style.width = Math.max(260, w) + 'px'; el.style.height = Math.max(160, hh) + 'px'; }, layout);
    renderOne(id); focus(id); dock(); layout();
  }
  function close(id) { if (!wins[id]) return; wins[id].el.remove(); delete wins[id]; dock(); layout(); }
  function renderOne(id) {
    var w = wins[id]; if (!w) return;
    var top = w.body.scrollTop, left = w.body.scrollLeft;
    w.body.replaceChildren(); APPS[id].draw(w.body);
    w.body.scrollTop = top; w.body.scrollLeft = left;
  }
  function renderAll(except) { Object.keys(wins).forEach(function (id) { if (id !== except) renderOne(id); }); topBar(); status(); }
  function tile() {
    var ids = Object.keys(wins); if (!ids.length) return toast('Open some windows first');
    var cols = Math.ceil(Math.sqrt(ids.length)), rows = Math.ceil(ids.length / cols), W = desk.clientWidth / cols, H = desk.clientHeight / rows;
    ids.forEach(function (id, i) { var s = wins[id].el.style; wins[id].el.classList.remove('max'); s.left = (i % cols) * W + 4 + 'px'; s.top = Math.floor(i / cols) * H + 4 + 'px'; s.width = W - 8 + 'px'; s.height = H - 8 + 'px'; renderOne(id); });
    layout();
  }
  function dock() {
    if (popped) return;
    var d = document.getElementById('dock');
    d.replaceChildren.apply(d, Object.keys(APPS).map(function (id) {
      return h('button', { 'data-app': id, class: 'tool' + (wins[id] ? ' open' : '') + (wins[id] && ui.front === id ? ' on' : ''), title: APPS[id].name, 'aria-label': APPS[id].name, 'aria-pressed': wins[id] ? 'true' : 'false',
        onclick: function () { if (wins[id] && ui.front === id) close(id); else open(id); } }, icon(APPS[id].icon));
    }));
    status();
  }
  function status() {
    var p = P();
    document.getElementById('status').replaceChildren(h('span', { text: ui.front && wins[ui.front] ? APPS[ui.front].name : 'Research Lab' }), h('span', { class: 'sp' }),
      h('span', { text: p.sources.length + ' sources' }), h('span', { text: p.notes.length + ' notes' }), h('span', { text: p.claims.length + ' claims' }), h('span', { text: 'Saved in this browser' }));
  }
  function menu(label, items) {
    var d = h('details', { class: 'menu' }, h('summary', { text: label }), h('div', { class: 'drop' }, items));
    d.addEventListener('toggle', function () { if (d.open) document.querySelectorAll('.menu[open]').forEach(function (o) { if (o !== d) o.open = false; }); });
    d.addEventListener('click', function (e) { if (e.target.closest('button,a')) d.open = false; });
    return d;
  }
  document.addEventListener('click', function (e) { if (!e.target.closest('.menu')) document.querySelectorAll('.menu[open]').forEach(function (o) { o.open = false; }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') document.querySelectorAll('.menu[open]').forEach(function (o) { o.open = false; }); });
  function topBar() {
    if (popped) return;
    var top = document.getElementById('top'), opts = document.getElementById('opts'), p = P();
    var sel = h('select', { id: 'project', 'aria-label': 'Project', onchange: function () { state.current = sel.value; ui.results = ui.read = ui.pick = null; commit(); } }, state.projects.map(function (x) { return h('option', { value: x.id, text: x.name }); })); sel.value = p.id;
    var file = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none', onchange: function () {
      var f = file.files[0]; if (!f || f.size > 3e6) return toast('That file is too big');
      f.text().then(function (t) {
        try {
          var x = JSON.parse(t), n = blank(String(x.name || 'Imported').slice(0, 60));
          ['sources', 'notes', 'claims', 'events', 'links'].forEach(function (k) { if (Array.isArray(x[k])) n[k] = x[k].filter(function (i) { return i && typeof i === 'object'; }); });
          n.sources.forEach(function (s) { s.title = String(s.title || ''); s.url = safeUrl(s.url); if (!Array.isArray(s.checks)) s.checks = []; });
          n.notes.forEach(function (s) { s.text = String(s.text || ''); s.tag = String(s.tag || ''); });
          n.claims.forEach(function (s) { s.text = String(s.text || ''); if (!Array.isArray(s.pro)) s.pro = []; if (!Array.isArray(s.con)) s.con = []; });
          n.events.forEach(function (s) { s.text = String(s.text || ''); s.date = String(s.date || ''); });
          n.question = String(x.question || ''); n.draft = String(x.draft || ''); n.pos = x.pos && typeof x.pos === 'object' ? x.pos : {};
          state.projects.push(n); state.current = n.id; commit(); toast('Project imported');
        } catch (e) { toast('That is not a Research Lab file'); }
      });
    } });
    function newProject() { var n = prompt('Name of the new research project'); if (!n) return; var x = blank(n.slice(0, 60)); state.projects.push(x); state.current = x.id; commit(); }
    function rename() { var n = prompt('New name', p.name); if (n) { p.name = n.slice(0, 60); commit(); } }
    function drop() { if (!confirm('Delete the project “' + p.name + '”? This cannot be undone.')) return; state.projects.splice(state.projects.indexOf(p), 1); if (!state.projects.length) state.projects.push(blank('My research')); state.current = state.projects[0].id; commit(); }
    function b(text, fn) { return h('button', { type: 'button', text: text, onclick: fn }); }
    top.replaceChildren(h('a', { class: 'brand', href: '../index.html', title: 'SparkNews' }, h('img', { src: '../assets/logo.png', alt: 'SparkNews', width: 18, height: 18 })),
      menu('File', [b('New project', newProject), b('Rename project', rename), b('Delete project', drop), b('Import project', function () { file.click(); }), b('Export project', function () { download(p.name + '.json', JSON.stringify(p, null, 1), 'application/json'); })]),
      menu('Window', Object.keys(APPS).map(function (id) { return b(APPS[id].name, function () { open(id); }); }).concat([b('Arrange all', tile), b('Close all', function () { Object.keys(wins).forEach(close); })])),
      menu('Help', [b('Tutorial', tour), h('a', { href: '../index.html', text: 'SparkNews website' })]), file, h('span', { class: 'sp' }), h('span', { class: 'who', text: 'Research Lab' }));
    opts.replaceChildren(h('span', { class: 'muted', text: 'Project' }), sel, b('New', newProject), h('i', { class: 'rule' }),
      h('button', { id: 'tile', type: 'button', onclick: tile }, icon('grid'), 'Arrange'), h('button', { id: 'help', type: 'button', onclick: tour }, icon('help'), 'Tutorial'));
  }

  /* ------------------------------------------------------------ the tutorial */
  var STEPS = [
    [null, null, 'Welcome to the Research Lab', 'A whole research desk in one page. This short tour shows you how to go from a question to a finished text. Everything you collect stays in your own browser.'],
    ['#project', null, 'Projects', 'Each question gets its own project. Export saves it as a file you can send to a teammate.'],
    ['#dock', null, 'Your tools', 'Nine tools sit in the tool bar, just like in the editor. Click one to open its window, click the front one again to close it.'],
    ['.win[data-app=search]', 'search', 'Search', 'Search Wikipedia, scientific papers, published works and books. Write your research question underneath.'],
    ['.win[data-app=search] .bar', 'search', 'Move the windows', 'Drag a window by its top bar, resize it from the bottom corner, or use the pop-out button to put it on a second screen.', 'drag'],
    ['.win[data-app=reader]', 'reader', 'Reader', '“Read here” opens an article. Select a sentence and turn it into a note or a claim.'],
    ['.win[data-app=sources]', 'sources', 'Sources', 'Every saved source gets a six-question trust check and a ready citation.'],
    ['.win[data-app=claims]', 'claims', 'Fact check', 'Write a claim, attach sources for and against. Aim for two independent sources.'],
    ['.win[data-app=board]', 'board', 'Evidence board', 'Your cards appear here. Click one, then another, to draw a moving arrow: supports, contradicts or related.'],
    ['.win[data-app=writer]', 'writer', 'Writer', 'One button builds an outline from your notes, claims, timeline and sources.'],
    ['#tile', null, 'Tidy up', '“Arrange” places all open windows side by side.'],
    ['#help', null, 'That is it', 'Replay this tour whenever you like. Start by typing your first question.']
  ];
  var ARROW = 'M32 6 L54 30 H42 V58 H22 V30 H10 Z';
  function tour() {
    if (document.querySelector('.tour')) return;
    var i = 0, hole = h('div', { class: 'hole' }), art = svg('svg', { viewBox: '0 0 64 64' }), arrow = h('div', { class: 'arrow' }), say = h('div', { class: 'say', role: 'dialog', 'aria-modal': 'true' }), ghost = null;
    art.append(svg('path', { d: ARROW, fill: '#31a8ff', stroke: '#101010', 'stroke-width': 3, 'stroke-linejoin': 'round' })); arrow.append(art);
    var root = h('div', { class: 'tour' }, hole, arrow, say); document.body.append(root);
    function end() { root.remove(); window.removeEventListener('resize', place); document.removeEventListener('keydown', keys); try { localStorage.setItem(TOUR, '1'); } catch (e) { /* shown again next time */ } }
    function keys(e) { if (e.key === 'Escape') end(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); }
    function go(d) { if (i + d >= STEPS.length) return end(); i = Math.max(0, i + d); step(); }
    function place() {
      var s = STEPS[i], t = s[0] && document.querySelector(s[0]), W = window.innerWidth, H = window.innerHeight, sw = say.offsetWidth, sh = say.offsetHeight;
      if (!t) { hole.style.cssText = 'left:' + W / 2 + 'px;top:' + H / 2 + 'px;width:0;height:0'; arrow.style.display = 'none'; say.style.left = (W - sw) / 2 + 'px'; say.style.top = (H - sh) / 2 + 'px'; return; }
      var r = t.getBoundingClientRect();
      hole.style.cssText = 'left:' + (r.left - 6) + 'px;top:' + (r.top - 6) + 'px;width:' + (r.width + 12) + 'px;height:' + (r.height + 12) + 'px';
      arrow.style.display = '';
      var x, y, turn, sx, sy, cx = Math.max(40, Math.min(W - 40, r.left + r.width / 2));
      if (r.right + sw + 90 < W) { x = r.right + 40; y = r.top + Math.min(r.height / 2, 120); turn = -90; sx = x + 40; sy = y - 40; }
      else if (r.left - sw - 90 > 0) { x = r.left - 40; y = r.top + Math.min(r.height / 2, 120); turn = 90; sx = x - 40 - sw; sy = y - 40; }
      else if (r.bottom + sh + 90 < H) { x = cx; y = r.bottom + 40; turn = 0; sx = cx - sw / 2; sy = y + 40; }
      else if (r.top - sh - 90 > 0) { x = cx; y = r.top - 40; turn = 180; sx = cx - sw / 2; sy = y - 40 - sh; }
      else { x = cx; y = r.top + 70; turn = 0; sx = cx - sw / 2; sy = H - sh - 12; }
      arrow.style.left = x + 'px'; arrow.style.top = y + 'px'; arrow.style.transform = 'rotate(' + turn + 'deg)';
      say.style.left = Math.max(10, Math.min(W - sw - 10, sx)) + 'px'; say.style.top = Math.max(10, Math.min(H - sh - 10, sy)) + 'px';
      if (ghost) { ghost.style.left = (r.left + r.width / 3) + 'px'; ghost.style.top = (r.top + 8) + 'px'; }
    }
    function step() {
      var s = STEPS[i];
      if (s[1]) { open(s[1]); focus(s[1]); }
      if (ghost) { ghost.remove(); ghost = null; }
      if (s[4] === 'drag') { ghost = h('div', { class: 'ghostcur' }, icon('pointer')); root.append(ghost); }
      var next = h('button', { class: 'primary', text: i === STEPS.length - 1 ? 'Start researching' : 'Next', onclick: function () { go(1); } });
      say.replaceChildren(h('h3', { text: s[2] }), h('div', { text: s[3] }), h('div', { class: 'dots' }, STEPS.map(function (_, k) { return h('i', { class: k === i ? 'on' : '' }); })),
        h('div', { class: 'row' }, h('button', { text: 'Back', disabled: i === 0, onclick: function () { go(-1); } }), next, h('button', { text: 'Skip', onclick: end })));
      place(); setTimeout(place, 320); next.focus();
    }
    window.addEventListener('resize', place); document.addEventListener('keydown', keys); step();
  }

  /* ------------------------------------------------------------ start */
  load(); save();
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    var busy = document.activeElement && document.activeElement.closest('.win');
    var cur = state.current; load(); if (popped) state.current = state.projects.some(function (p) { return p.id === cur; }) ? state.current : cur;
    renderAll(busy && busy.getAttribute('data-app'));
  });
  if (popped && APPS[popped]) {
    document.body.classList.add('popped');
    document.title = APPS[popped].name + ' | Research Lab';
    open(popped); wins[popped].el.classList.add('max');
  } else {
    topBar(); dock();
    var saved = state.layout || {}, ids = Object.keys(saved);
    if (ids.length) ids.forEach(function (id) { open(id, saved[id].slice()); }); else open('search');
    var seen = false; try { seen = !!localStorage.getItem(TOUR); } catch (e) { /* storage blocked */ }
    if (!seen) tour();
  }
})();
