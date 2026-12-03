/* SparkNews editor: the Policy Book window (admins only).
   Lists every section of /policy-book/, lets you change the text right on a preview of the page (click and type),
   add new sections to a chapter, remove sections, or switch to the HTML view. Saved changes are stored in the database
   (supabase/policybook.sql) and laid over the policy book the next time the website is updated. Loaded on demand by editor.js. */
(function () {
  'use strict';
  window.SparkPolicy = { mount: mount };
  var TEXT = 'h1,h2,h3,h4,p,li,summary,td,th,blockquote,figcaption,.kicker,.sub';

  function slug(t) { return String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50); }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function mount(ctx) {
    var h = ctx.h, toast = ctx.toast, sb = ctx.sb, errText = ctx.errText;
    var root = h('div', { class: 'dash policy' }), doc = null, rows = {}, groups = [], css = '', open = null, saving = false;

    function titleOf(sec) { var t = sec.querySelector(':scope > .sectionhead h2, :scope > h2') || sec.querySelector('summary'); return t ? t.textContent.trim() : sec.id; }

    /* the built page (current published state) + the database rows (changes not yet published) */
    function load() {
      return Promise.all([
        fetch('../policy-book/index.html', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('The policy book page could not be loaded.'); return r.text(); }),
        sb.from('policy_sections').select('*').limit(1000),
      ]).then(function (v) {
        doc = new DOMParser().parseFromString(v[0], 'text/html');
        css = [].map.call(doc.querySelectorAll('style'), function (s) { return s.textContent; }).join('\n');
        var res = v[1]; rows = {};
        if (res.error && !/relation|does not exist|schema cache/i.test(res.error.message || '')) throw res.error;
        var missing = !!(res.error);
        (res.data || []).forEach(function (r) { rows[r.id] = r; });
        groups = [].map.call(doc.querySelectorAll('main section.policy-group'), function (g) {
          return { id: g.id, title: titleOf(g), items: [].filter.call(g.children, function (c) { return c.tagName === 'SECTION'; }).map(function (c) { return { id: c.id, title: titleOf(c), html: c.outerHTML }; }) };
        });
        /* rows for sections the built page does not have yet (added since the last website update) */
        Object.keys(rows).forEach(function (id) {
          var r = rows[id]; if (r.deleted || doc.getElementById(id)) return;
          var g = groups.filter(function (x) { return x.id === r.group_id; })[0]; if (!g) return;
          var tmp = document.createElement('div'); tmp.innerHTML = r.html; var s = tmp.firstElementChild;
          g.items.push({ id: id, title: s ? titleOf(s) : id, html: r.html });
        });
        if (missing) root.setAttribute('data-missing', '1');
        draw();
      }).catch(function (e) { root.replaceChildren(h('div', { class: 'msg err', text: errText(e) })); });
    }

    function status(it) {
      var r = rows[it.id];
      if (!r) return '';
      if (r.deleted) return 'removed';
      return doc.getElementById(it.id) ? 'edited' : 'new';
    }

    function draw() {
      open = null;
      var nodes = [h('p', { class: 'hint', text: 'Edit the SparkNews Policy Book. Pick a section, click on the text in the preview and type. Changes are saved to the database right away and appear on /policy-book/ after "Update website".' })];
      if (root.getAttribute('data-missing')) nodes.push(h('div', { class: 'msg err', text: 'Saving is not set up yet. Run supabase/policybook.sql once in the Supabase SQL Editor, then reload.' }));
      nodes.push(h('p', {}, h('a', { href: '../policy-book/', target: '_blank', rel: 'noopener', text: 'Open the policy book ↗' })));
      groups.forEach(function (g) {
        var list = h('div', { class: 'list' });
        g.items.forEach(function (it) {
          var st = status(it);
          list.appendChild(h('div', { class: 'item' + (st === 'removed' ? ' off' : '') },
            h('div', {}, h('strong', { text: it.title }), ' ', st ? h('i', { class: 'badge ' + (st === 'removed' ? 'draft' : 'published'), text: st === 'removed' ? 'removed' : st === 'new' ? 'new' : 'edited' }) : null, h('div', { class: 'hint', text: '#' + it.id })),
            h('div', { class: 'row' },
              st === 'removed' ? h('button', { type: 'button', class: 'btn', text: 'Bring back', onclick: function () { restore(it); } })
                : h('button', { type: 'button', class: 'btn', text: 'Edit', onclick: function () { edit(g, it); } }))));
        });
        nodes.push(h('section', { class: 'panel' }, h('h3', { text: g.title }), list,
          h('p', {}, h('button', { type: 'button', class: 'btn', text: '+ Add a section to this chapter', onclick: function () { addNew(g); } }))));
      });
      root.replaceChildren.apply(root, nodes);
    }

    function restore(it) { sb.rpc('policy_reset', { p_id: it.id }).then(function (r) { if (r.error) return toast(errText(r.error), true); delete rows[it.id]; toast('Brought back. It appears after "Update website".'); draw(); }); }

    function addNew(g) {
      var name = window.prompt('Title of the new section (in ' + g.title + '):'); if (!name || name.trim().length < 2) return;
      var id = 'custom-' + (slug(name) || 'section'), n = 1, base = id;
      while (doc.getElementById(id) || rows[id]) id = base + '-' + (++n);
      var html = '<section id="' + id + '" data-search="' + esc(name.toLowerCase()) + '"><div class="sectionhead"><div class="kicker">NEW SECTION</div><h2>' + esc(name.trim()) + '</h2><p>Write a one-line summary here.</p></div>' +
        '<details class="panel" open><summary>First heading</summary><div class="inside"><p>Write the policy text here.</p></div></details></section>';
      edit(g, { id: id, title: name.trim(), html: html, fresh: true });
    }

    function edit(g, it) {
      var r = rows[it.id], html = r && !r.deleted ? r.html : it.html;
      var frame = h('iframe', { class: 'polframe', title: 'Preview of ' + it.title, style: 'width:100%;min-height:60vh;border:1px solid #d2d2d7;background:#fff' });
      frame.setAttribute('sandbox', 'allow-same-origin');
      var src = h('textarea', { rows: 24, spellcheck: 'false', style: 'width:100%;font:13px/1.5 ui-monospace,Menlo,monospace;display:none' });
      var mode = 'visual', msg = h('p', { class: 'hint' });
      var wasOpen = '';
      frame.srcdoc = '<!doctype html><html><head><meta charset="utf-8"><style>' + css + '\nbody{padding:18px;background:#fff}[contenteditable]{outline:1px dashed #c7d2fe;outline-offset:2px}[contenteditable]:focus{outline:2px solid #4f46e5;background:#f8f8ff}.layout{display:block}</style></head><body><main class="content" id="policyContent">' + html + '</main></body></html>';
      frame.addEventListener('load', function () {
        var d = frame.contentDocument; if (!d) return;
        [].forEach.call(d.querySelectorAll('details'), function (x) { x.setAttribute('data-was', x.hasAttribute('open') ? '1' : '0'); x.setAttribute('open', ''); });
        [].forEach.call(d.querySelectorAll(TEXT), function (x) { x.setAttribute('contenteditable', 'true'); });
        [].forEach.call(d.querySelectorAll('summary'), function (x) { x.addEventListener('click', function (e) { e.preventDefault(); }); });
        [].forEach.call(d.querySelectorAll('a'), function (x) { x.addEventListener('click', function (e) { e.preventDefault(); }); });
        frame.style.height = Math.min(Math.max(d.documentElement.scrollHeight + 20, 420), 1400) + 'px';
      });
      function cmd(c, v) { var d = frame.contentDocument; if (!d) return; frame.contentWindow.focus(); d.execCommand(c, false, v || null); }
      function tbtn(t, fn, title) { return h('button', { type: 'button', class: 'btn', text: t, title: title || t, onclick: fn }); }
      function block() { var d = frame.contentDocument, n = d.getSelection().anchorNode; n = n && n.nodeType === 3 ? n.parentNode : n; return n && n.closest ? n.closest('p,li,h3,h4,summary,td,blockquote,.card') : null; }
      var bar = h('div', { class: 'row', style: 'flex-wrap:wrap;gap:6px;margin:8px 0' },
        tbtn('Bold', function () { cmd('bold'); }), tbtn('Italic', function () { cmd('italic'); }),
        tbtn('Link', function () { var u = window.prompt('Link address (https://… or #section-id):'); if (u && /^(https?:\/\/|mailto:|#|\/)/i.test(u.trim())) cmd('createLink', u.trim()); }),
        tbtn('Unlink', function () { cmd('unlink'); }), tbtn('Undo', function () { cmd('undo'); }), tbtn('Redo', function () { cmd('redo'); }),
        tbtn('+ Paragraph below', function () { var b = block(); if (!b) return toast('Click into the text first', true); var p = frame.contentDocument.createElement('p'); p.setAttribute('contenteditable', 'true'); p.textContent = 'New paragraph'; (b.tagName === 'LI' ? b.parentNode : b.closest('summary') ? b.parentNode.querySelector('.inside') : b).insertAdjacentElement(b.closest('summary') ? 'afterbegin' : 'afterend', p); p.focus(); }),
        tbtn('Delete this block', function () { var b = block(); if (!b) return toast('Click into the text first', true); if (window.confirm('Delete this paragraph/item?')) b.remove(); }));

      function serialise() {
        var d = frame.contentDocument, sec = d.querySelector('#policyContent > section'); if (!sec) return null;
        var c = sec.cloneNode(true);
        [].forEach.call(c.querySelectorAll('[contenteditable]'), function (x) { x.removeAttribute('contenteditable'); });
        [].forEach.call(c.querySelectorAll('details'), function (x) { if (x.getAttribute('data-was') === '0') x.removeAttribute('open'); x.removeAttribute('data-was'); });
        return c.outerHTML.replace(/\sstyle=""/g, '');
      }
      function current() { return mode === 'html' ? src.value : serialise(); }
      var vBtn = tbtn('Visual', function () { setMode('visual'); }), hBtn = tbtn('HTML (advanced)', function () { setMode('html'); });
      function setMode(m) {
        if (m === mode) return;
        if (m === 'html') { var s = serialise(); if (s == null) return; src.value = s; frame.style.display = 'none'; bar.style.display = 'none'; src.style.display = ''; }
        else { frame.srcdoc = frame.srcdoc.replace(/<main class="content" id="policyContent">[\s\S]*<\/main>/, function () { return '<main class="content" id="policyContent">' + src.value + '</main>'; }); frame.style.display = ''; bar.style.display = ''; src.style.display = 'none'; }
        mode = m;
      }
      var saveBtn = h('button', { type: 'button', class: 'btn primary', text: 'Save', onclick: save });
      function save() {
        if (saving) return; var out = current();
        if (!out || !/^\s*<section\b/i.test(out)) return toast('The section must start with <section ...>', true);
        if (/<script\b/i.test(out)) return toast('Scripts are not allowed in the policy book', true);
        var tmp = document.createElement('div'); tmp.innerHTML = out; var s = tmp.firstElementChild;
        if (!s || s.id !== it.id) return toast('Keep the section id "' + it.id + '" unchanged', true);
        saving = true; saveBtn.disabled = true; msg.textContent = 'Saving…';
        sb.rpc('policy_save', { p_id: it.id, p_group: g.id, p_html: out, p_deleted: false }).then(function (res) {
          saving = false; saveBtn.disabled = false;
          if (res.error) { msg.textContent = ''; return toast(errText(res.error), true); }
          rows[it.id] = { id: it.id, group_id: g.id, html: out, deleted: false };
          if (!g.items.some(function (x) { return x.id === it.id; })) g.items.push({ id: it.id, title: titleOf(s), html: out });
          g.items.forEach(function (x) { if (x.id === it.id) x.title = titleOf(s); });
          dirty = false; msg.className = 'hint ok'; msg.textContent = 'Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + '. It appears on /policy-book/ after "Update website".';
        });
      }
      var dirty = false;
      frame.addEventListener('input', function () { dirty = true; });
      var back = h('button', { type: 'button', class: 'btn', text: '← All sections', onclick: function () { if (dirty && !window.confirm('Leave without saving your changes?')) return; draw(); } });
      var rm = h('button', { type: 'button', class: 'btn danger', text: 'Remove section', onclick: function () {
        if (!window.confirm('Remove "' + it.title + '" from the policy book? You can bring it back from the list.')) return;
        var isNew = !doc.getElementById(it.id);
        (isNew ? sb.rpc('policy_reset', { p_id: it.id }) : sb.rpc('policy_save', { p_id: it.id, p_group: g.id, p_html: '', p_deleted: true })).then(function (res) {
          if (res.error) return toast(errText(res.error), true);
          if (isNew) { delete rows[it.id]; g.items = g.items.filter(function (x) { return x.id !== it.id; }); } else rows[it.id] = { id: it.id, deleted: true, html: '' };
          toast('Removed. It disappears after "Update website".'); draw();
        });
      } });
      var rs = r ? h('button', { type: 'button', class: 'btn', text: 'Undo all my edits', onclick: function () {
        if (!window.confirm('Go back to the original text of this section?')) return;
        sb.rpc('policy_reset', { p_id: it.id }).then(function (res) { if (res.error) return toast(errText(res.error), true); delete rows[it.id]; toast('Original text restored after "Update website".'); draw(); });
      } }) : null;
      root.replaceChildren(h('div', { class: 'row', style: 'gap:8px;flex-wrap:wrap' }, back, vBtn, hBtn, saveBtn, rs, rm),
        h('h2', { text: it.title }), h('p', { class: 'hint', text: 'Click into any text below and type. Dashed outlines show what can be edited. For tables, boxes and other structure use the HTML view.' }),
        bar, frame, src, msg);
    }

    root.replaceChildren(h('div', { class: 'empty', text: 'Loading the policy book…' }));
    load();
    return root;
  }
})();
