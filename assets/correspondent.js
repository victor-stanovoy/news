/* SparkNews Correspondent Mode: write and edit articles from a phone, with or without a signal.
   Uses the same database, sign-in and permissions as the full editor (see supabase/schema.sql).
   Rule that keeps it safe: only the fields you actually changed are ever sent to the database. */
(function () {
  'use strict';

  var cfg = {};
  try { cfg = JSON.parse(document.getElementById('spark-config').textContent); } catch (e) {}
  var app = document.getElementById('app');
  var sb = null, me = null;                      /* me = {id, role, name} */
  var store = null;                              /* this person's local copy: {list, rows, work} */
  var list = [], query = '', open = null, quill = null, saveT = 0, busy = {}, settings = { min_words: 0, admin_override: true };
  var ME_KEY = 'sn-corr-me';
  var LIST_COLS = 'id,title,category,status,updated_at,created_by,taken_down';

  /* ------------------------------------------------------------ helpers */
  function h(tag, attrs) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === false || v == null) return;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'value') e.value = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (function add(items) {
      items.forEach(function (c) {
        if (Array.isArray(c)) add(c);
        else if (c != null && c !== false) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
      });
    })([].slice.call(arguments, 2));
    return e;
  }
  var toastT;
  function toast(msg, bad) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : '');
    clearTimeout(toastT); toastT = setTimeout(function () { t.className = 'toast'; }, bad ? 7000 : 3000);
  }
  function errText(e) { return (e && (e.message || e.error_description)) || String(e); }
  function isNetwork(e) { return !navigator.onLine || /fetch|network|load failed|timed? ?out/i.test(errText(e)); }
  /* saved article HTML is cleaned before it goes into the editing box, so a story can never run code in a colleague's session */
  function safeHtml(html) {
    var doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
    doc.querySelectorAll('script,style,object,embed,form,meta,link,base,template,noscript,svg,math').forEach(function (n) { n.remove(); });
    doc.body.querySelectorAll('*').forEach(function (n) {
      [].slice.call(n.attributes).forEach(function (at) {
        var k = at.name.toLowerCase(), v = at.value.replace(/[\u0000-\u0020]/g, '').toLowerCase();
        if (k.slice(0, 2) === 'on' || k === 'srcdoc' || (/^(href|src|action|formaction|xlink:href|data)$/.test(k) && /^(javascript|vbscript|data):/.test(v) && !(k === 'src' && n.tagName === 'IMG' && /^data:image\//.test(v)))) n.removeAttribute(at.name);
      });
      if (n.tagName === 'IFRAME' && !/^https:\/\//i.test(n.getAttribute('src') || '')) n.remove();
    });
    return doc.body.innerHTML;
  }
  function canPublish() { return me.role === 'admin' || me.role === 'editor'; }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }
  function same(a, b) { return JSON.stringify(a == null ? null : a) === JSON.stringify(b == null ? null : b); }
  function newId() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }
  function slugify(s) {
    return String(s || '').toLowerCase().replace(/[^\p{L}\p{N}_\s-]/gu, '').replace(/[\s_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'article';
  }
  function when(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  function words(html) { var d = new DOMParser().parseFromString(String(html || '').replace(/<\/(p|h\d|li|blockquote|div)>|<br\s*\/?>/gi, '$& '), 'text/html'); var m = d.body.textContent.match(/\S+/g); return m ? m.length : 0; }

  /* ------------------------------------------------------------ local storage */
  function storeKey() { return 'sn-corr:' + me.id; }
  function loadStore() {
    try { store = JSON.parse(localStorage.getItem(storeKey())); } catch (e) { store = null; }
    store = store || {}; store.list = store.list || []; store.rows = store.rows || {}; store.work = store.work || {};
  }
  function persist() {
    try { localStorage.setItem(storeKey(), JSON.stringify(store)); return true; }
    catch (e) {                                  /* full: drop the offline copies, never the unsent work */
      store.rows = {};
      try { localStorage.setItem(storeKey(), JSON.stringify(store)); return true; }
      catch (e2) { toast('This phone cannot store a backup. Keep this page open until it has saved.', true); return false; }
    }
  }
  function cacheRow(row) {
    delete store.rows[row.id]; store.rows[row.id] = row;
    var ids = Object.keys(store.rows);
    while (ids.length > 15) delete store.rows[ids.shift()];
  }
  function hasWork(w) { return !!w && (Object.keys(w.changes).length > 0 || !!w.note); }

  /* ------------------------------------------------------------ sign-in */
  function start() {
    if (!cfg.url || !cfg.anon_key) { app.replaceChildren(h('p', { class: 'empty', text: 'The database is not connected yet. Fill in "supabase" in site.json.' })); return; }
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
    sb = window.supabase.createClient(cfg.url, cfg.anon_key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
    sb.auth.getSession().then(function (r) {
      var user = r.data && r.data.session && r.data.session.user;
      var saved = null; try { saved = JSON.parse(localStorage.getItem(ME_KEY)); } catch (e) {}
      if (user) return signedIn(user, saved);
      /* no signal and an expired session: let them keep writing on the phone, send it after they reconnect */
      if (saved && (!navigator.onLine || (r.error && isNetwork(r.error)))) { me = saved; return enter(); }
      renderLogin();
    });
  }
  function signedIn(user, saved) {
    return sb.from('editors').select('*').eq('user_id', user.id).maybeSingle().then(function (r) {
      if (r.error) {
        if (saved && saved.id === user.id && isNetwork(r.error)) { me = saved; return enter(); }
        return renderLogin('Could not check your access: ' + errText(r.error));
      }
      if (!r.data) return renderLogin('This account has no editor role yet. Ask an admin to add it on the Team page.');
      if (/_trainee$/.test(r.data.role)) return renderLogin('Finish your training course in the editor first. An admin then approves you.');
      if (r.data.must_change_password) return renderLogin('Sign in to the editor first and replace your temporary password.');
      me = { id: user.id, role: r.data.role, name: r.data.name || '' };
      try { localStorage.setItem(ME_KEY, JSON.stringify(me)); } catch (e) {}
      enter();
    });
  }
  function renderLogin(note) {
    var email = h('input', { type: 'email', autocomplete: 'username', required: true });
    var pass = h('input', { type: 'password', autocomplete: 'current-password', required: true });
    var go = h('button', { class: 'btn primary wide', type: 'submit', text: 'Sign in' });
    app.replaceChildren(h('div', { class: 'top' }, h('b', { text: 'Correspondent Mode' })), h('form', { class: 'wrap', onsubmit: function (ev) {
      ev.preventDefault(); go.disabled = true;
      sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value }).then(function (r) {
        go.disabled = false;
        if (r.error) return toast(errText(r.error), true);
        signedIn(r.data.user);
      });
    } },
      note ? h('div', { class: 'msg', text: note }) : null,
      h('label', { class: 'field' }, h('span', { text: 'Email' }), email),
      h('label', { class: 'field' }, h('span', { text: 'Password' }), pass), go,
      h('p', { class: 'hint' }, 'Use the same account as the editor. No password yet? Sign in to the ', h('a', { href: '../', text: 'full editor' }), ' with a login link and press Password.')));
  }
  function signOut() {
    var unsent = Object.keys(store.work).filter(function (k) { return hasWork(store.work[k]); }).length;
    if (unsent && !confirm(unsent + ' article(s) have changes that are only on this phone. Signing out deletes them. Sign out anyway?')) return;
    try { localStorage.removeItem(storeKey()); localStorage.removeItem(ME_KEY); } catch (e) {}
    me = null; open = null;
    sb.auth.signOut({ scope: 'local' }).then(function () { renderLogin(); });
  }
  function enter() {
    loadStore(); list = store.list;
    sb.from('site_settings').select('data').eq('id', 1).maybeSingle().then(function (r) {
      var e = r && r.data && r.data.data && r.data.data.editorial;
      if (e) settings = { min_words: Math.max(0, parseInt(e.min_words, 10) || 0), admin_override: e.admin_override !== false };
    }, function () {});
    var m = location.hash.match(/^#\/edit\/(.+)$/);
    if (m) openArticle(decodeURIComponent(m[1])); else renderList();
    sync();
  }

  /* ------------------------------------------------------------ list */
  function refresh() {
    var q = sb.from('articles').select(LIST_COLS).order('updated_at', { ascending: false }).limit(100);
    if (query) q = q.ilike('title', '%' + query.replace(/[%_\\]/g, '\\$&') + '%');
    if (me.role === 'writer') q = q.eq('created_by', me.id);
    var asked = query;
    return q.then(function (r) {
      if (r.error || asked !== query) return;
      list = r.data || [];
      if (!query) { store.list = list; persist(); }
      if (!open) paintItems();
    });
  }
  var itemsEl, netEl;
  function netBadge() {
    netEl = h('span', { class: 'net' + (navigator.onLine ? '' : ' off'), text: navigator.onLine ? '' : 'Offline' });
    return netEl;
  }
  function paintItems() {
    if (!itemsEl) return;
    var seen = {};
    var rows = list.map(function (a) { seen[a.id] = 1; return a; });
    var fresh = Object.keys(store.work).filter(function (id) { return !seen[id] && hasWork(store.work[id]); }).map(function (id) {
      var w = store.work[id]; return Object.assign({}, w.row, w.changes);
    });
    rows = fresh.concat(rows).filter(function (a) { return !query || String(a.title || '').toLowerCase().indexOf(query.toLowerCase()) >= 0; });
    if (!rows.length) return itemsEl.replaceChildren(h('p', { class: 'empty', text: query ? 'Nothing matches.' : 'No articles here yet.' }));
    itemsEl.replaceChildren.apply(itemsEl, rows.map(function (a) {
      var w = store.work[a.id], title = (w && w.changes.title) || a.title || 'Untitled';
      return h('button', { class: 'item', type: 'button', onclick: function () { openArticle(a.id); } },
        h('b', { text: title }),
        h('span', { class: 'tag ' + a.status, text: a.taken_down ? 'taken down' : a.status }),
        hasWork(w) ? h('span', { class: 'tag local', text: 'not sent' }) : null,
        h('small', { text: (a.category || '') + (a.updated_at ? ' · ' + when(a.updated_at) : '') }));
    }));
  }
  function renderList() {
    open = null; quill = null; history.replaceState(null, '', '#/');
    var searchT, search = h('input', { type: 'search', placeholder: 'Search headlines', 'aria-label': 'Search headlines', value: query, oninput: function () {
      query = search.value.trim(); paintItems(); clearTimeout(searchT); searchT = setTimeout(refresh, 400);
    } });
    itemsEl = h('div');
    app.replaceChildren(
      h('div', { class: 'top' }, h('b', { text: 'Correspondent' }), netBadge(),
        h('a', { class: 'btn', href: '../', text: 'Full editor' }), h('button', { class: 'btn', type: 'button', text: 'Sign out', onclick: signOut })),
      h('div', { class: 'wrap' }, search), itemsEl,
      h('div', { class: 'dock' }, h('div', {}, h('button', { class: 'btn primary wide', type: 'button', text: '+ New story', onclick: newArticle }))));
    paintItems(); refresh(); window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------ open */
  function newArticle() {
    var id = newId();
    var row = { id: id, title: '', subtitle: null, category: '', content: '', content_type: 'rich', status: 'draft', author_name: me.name || null, created_by: me.id };
    show({ isNew: true, row: row, changes: {}, note: '' });
  }
  function openArticle(id) {
    var w = store.work[id];
    if (w && w.isNew) return show(w);
    var offlineCopy = w ? w : store.rows[id] ? { isNew: false, row: store.rows[id], changes: {}, note: '' } : null;
    app.replaceChildren(h('p', { class: 'empty', text: 'Opening…' }));
    sb.from('articles').select('*').eq('id', id).maybeSingle().then(function (r) {
      if (r.error || !r.data) {
        if (offlineCopy && (!r.error || isNetwork(r.error))) return show(offlineCopy);
        toast(r.error ? (isNetwork(r.error) ? 'No signal, and this article is not saved on the phone.' : errText(r.error)) : 'Article not found, or you may not open it.', true);
        return renderList();
      }
      cacheRow(r.data); persist();
      if (!hasWork(w)) return show({ isNew: false, row: r.data, changes: {}, note: '' });
      if (!moveOn(w, r.data)) w.conflict = true;
      show(w);
    });
  }
  /* take a newer copy from the database underneath unsent changes; false when both sides changed the same field */
  function moveOn(w, fresh) {
    var clash = Object.keys(w.changes).some(function (k) { return !same(fresh[k], w.row[k]) && !same(fresh[k], w.changes[k]); });
    if (!clash) { w.row = fresh; w.conflict = false; persist(); }
    return !clash;
  }

  /* ------------------------------------------------------------ edit screen */
  var stateEl;
  function value(k) { return k in open.changes ? open.changes[k] : open.row[k]; }
  function set(k, v) {
    var old = open.row[k];
    if (same(v, old) || (old == null && (v === '' || v === false))) delete open.changes[k];
    else open.changes[k] = v;
    touched();
  }
  function touched() {
    var id = open.row.id;
    if (hasWork(open)) store.work[id] = open; else delete store.work[id];
    var ok = persist();
    say(hasWork(open) ? (ok ? 'Kept on this phone' : 'Not backed up') : '');
    clearTimeout(saveT);
    if (open.row.status === 'draft') { var w = open; saveT = setTimeout(function () { send(w); }, 3000); }   /* drafts only: nothing live changes by itself */
  }
  function say(t) { if (stateEl) stateEl.textContent = t; }
  function field(label, input) { return h('label', { class: 'field' }, h('span', { text: label }), input); }
  function textInput(k, attrs, multi) {
    var el = h(multi ? 'textarea' : 'input', Object.assign(multi ? {} : { type: 'text' }, attrs));
    el.value = value(k) || '';
    el.addEventListener('input', function () { set(k, el.value === '' && k !== 'title' ? null : el.value); });
    return el;
  }
  function checkbox(k, label) {
    var i = h('input', { type: 'checkbox', onchange: function () { set(k, i.checked); } }); i.checked = !!value(k);
    return h('label', { class: 'check' }, i, label);
  }

  function show(w) {
    open = w; quill = null; itemsEl = null;
    var row = w.row, readOnly = me.role === 'writer' && row.status !== 'draft';
    history.replaceState(null, '', '#/edit/' + encodeURIComponent(row.id));
    stateEl = h('div', { class: 'state', role: 'status' });

    var cats = h('datalist', { id: 'cats' }), seen = {};
    list.forEach(function (a) { if (a.category && !seen[a.category]) { seen[a.category] = 1; cats.appendChild(h('option', { value: a.category })); } });

    var coverImg = h('img', { class: 'cover', alt: 'Cover photo' });
    function paintCover() { var u = value('image_url'); coverImg.hidden = !u; if (u) coverImg.src = u; }
    var coverBtns = photoButtons(function (url) { if (open !== w) return; set('image_url', url); paintCover(); });
    paintCover();

    var body = h('div'), isHtml = row.content_type === 'html' || row.content_type === 'interactive';
    /* things the phone editor would silently throw away if it rewrote the article */
    var fragile = /<(table|figure|details|dl|hr|sup|sub|mark|small|cite|caption|abbr|q|code|del|ins)\b/i.test(row.content || '');
    if (isHtml || fragile || readOnly) {
      var shown = h('div', { class: 'locked' });
      shown.textContent = new DOMParser().parseFromString(String(value('content') || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<\/(p|h\d|li)>/gi, '$& '), 'text/html').body.textContent;
      body.append(h('p', { class: 'hint', text: readOnly ? 'This article is published, so only an editor can change it.' : 'The text has special formatting that a phone would break, so it is read only here. Change it in the full editor.' }), shown);
    }

    var live = h('div'), note = h('textarea', { placeholder: 'What just happened?', 'aria-label': 'New live update' });
    note.value = w.note || '';
    note.addEventListener('input', function () { w.note = note.value; touched(); });
    var postBtn = h('button', { class: 'btn primary wide', type: 'button', text: 'Post live update', onclick: function () { postUpdate(w, note, postBtn, live); } });
    paintUpdates(live, row);

    var sched = h('input', { type: 'datetime-local' });
    var actions = [];
    if (!readOnly) {
      if (row.status === 'published' || row.status === 'scheduled') actions.push(h('button', { class: 'btn primary', type: 'button', text: 'Update live article', onclick: function () { save(w); } }));
      else {
        actions.push(h('button', { class: 'btn', type: 'button', text: 'Save draft', onclick: function () { save(w); } }));
        if (canPublish()) actions.push(h('button', { class: 'btn primary', type: 'button', text: 'Publish', onclick: function () { publish(w); } }));
      }
    }

    app.replaceChildren(
      h('div', { class: 'top' }, h('button', { class: 'btn', type: 'button', text: '‹ Stories', onclick: leave }),
        h('b', { text: w.isNew ? 'New story' : row.status }), netBadge()),
      h('div', { class: 'wrap' },
        w.conflict ? conflictBox(w) : null,
        row.translations && Object.keys(row.translations).some(function (l) { return row.translations[l]; }) ? h('div', { class: 'msg', text: 'This article has translations. Changes made here are not translated: update them in the full editor.' }) : null,
        h('fieldset', { style: 'border:0;margin:0;padding:0;min-width:0', disabled: readOnly },
          field('Headline', textInput('title', { class: 'title-in', maxlength: 300 })),
          field('Standfirst', textInput('subtitle', { maxlength: 400 })),
          field('Section', textInput('category', { list: 'cats', maxlength: 80, placeholder: 'News' })), cats,
          h('div', { class: 'field' }, coverImg, coverBtns)),
        body,
        row.is_live_update && !readOnly && !w.isNew ? h('div', { class: 'field' }, h('span', { text: 'Live updates' }), note, h('div', { class: 'row' }, postBtn), live) : null,
        h('fieldset', { style: 'border:0;margin:0;padding:0;min-width:0', disabled: readOnly },
          h('details', {}, h('summary', { text: 'More' }),
            field('Byline', textInput('author_name', { maxlength: 120 })),
            field('Sources and credits', textInput('citations', {}, true)),
            field('Video (YouTube link)', textInput('reporter_video_url', { type: 'url' })),
            canPublish() ? [checkbox('is_breaking', 'Breaking news banner'), field('Banner text', textInput('breaking_description', { placeholder: 'Defaults to the headline' }))] : null,
            row.is_live_update ? null : h('button', { class: 'btn wide', type: 'button', text: 'Make this a live page', onclick: function () {
              set('is_live_update', true); toast('Save the article, then you can post live updates.'); this.disabled = true;
            } }),
            canPublish() && row.status === 'draft' ? [field('Or publish later', sched), h('button', { class: 'btn wide', type: 'button', text: 'Schedule', onclick: function () { publish(w, sched.value); } })] : null,
            canPublish() && row.status !== 'draft' ? h('button', { class: 'btn wide', type: 'button', text: 'Unpublish (back to draft)', onclick: function () {
              if (confirm('Take this article off the website and make it a draft?')) save(w, { status: 'draft' });
            } }) : null))),
      h('div', { class: 'dock' }, h('div', {}, stateEl, h('div', { class: 'row' }, actions))));

    if (!(isHtml || fragile || readOnly)) buildQuill(body, w);
    say(hasWork(w) ? 'Kept on this phone' : '');
    window.scrollTo(0, 0);
  }
  function leave() {
    var w = open;
    clearTimeout(saveT);
    if (w && w.row.status === 'draft') send(w);
    renderList();
  }

  function registerAdBlot() {                    /* keeps "ad here" blocks placed in the full editor */
    var Block = window.Quill.import('blots/block/embed');
    class Ad extends Block {
      static create(v) { var n = super.create(); if (typeof v === 'string' && /^[a-z0-9]{1,16}$/.test(v)) n.setAttribute('data-unit', v); n.textContent = 'Ad placement'; n.setAttribute('contenteditable', 'false'); return n; }
      static value(n) { return n.getAttribute('data-unit') || true; }
    }
    Ad.blotName = 'sparknewsAd'; Ad.tagName = 'div'; Ad.className = 'sn-ad-editor';
    window.Quill.register(Ad, true);
  }
  function buildQuill(box, w) {
    registerAdBlot();
    var el = h('div', { id: 'quill-box' });
    box.append(el);
    quill = new window.Quill(el, { theme: 'snow', placeholder: 'Write your story…', modules: { toolbar: [['bold', 'italic', 'link'], [{ header: 2 }, 'blockquote', { list: 'bullet' }], ['clean']] } });
    var q = quill;
    q.clipboard.dangerouslyPasteHTML(safeHtml(value('content')), 'silent');
    q.history.clear();
    q.on('text-change', function (d, o, src) { if (src === 'user' && open === w) set('content', q.getLength() > 1 ? q.root.innerHTML : ''); });
    box.append(photoButtons(function (url) {
      if (quill !== q) return;
      var r = q.getSelection(true); q.insertEmbed(r.index, 'image', url, 'user'); q.setSelection(r.index + 1);
    }, 'in text'));
  }

  /* ------------------------------------------------------------ photos */
  /* shrink and re-encode on the phone: faster on mobile data, and it removes the hidden location data from photos */
  function shrink(file) {
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = h('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? ok(b) : no(new Error('Could not process this photo')); }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('This picture format cannot be read. Try a JPEG or PNG.')); };
      img.src = url;
    });
  }
  function upload(file) {
    var d = new Date(), path = d.getFullYear() + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + newId() + '.jpg';
    return shrink(file).then(function (blob) { return sb.storage.from('images').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' }); })
      .then(function (r) { if (r.error) throw r.error; return sb.storage.from('images').getPublicUrl(path).data.publicUrl; });
  }
  function photoButtons(done, where) {
    function button(label, camera) {
      var input = h('input', { type: 'file', accept: 'image/*', capture: camera ? 'environment' : null, hidden: true, onchange: function () {
        var file = input.files[0]; input.value = '';
        if (!file) return;
        if (!navigator.onLine) return toast('Photos need a signal. The picture stays in your gallery: add it when you are back online.', true);
        toast('Uploading photo…');
        upload(file).then(function (u) { done(u); toast('Photo added'); }, function (e) { toast(errText(e), true); });
      } });
      return [h('button', { class: 'btn', type: 'button', text: label + (where ? ' ' + where : ''), onclick: function () { input.click(); } }), input];
    }
    return h('div', { class: 'row' }, button('Take photo', true), button('Add photo', false));
  }

  /* ------------------------------------------------------------ saving */
  /* Sends one article's changes. Resolves true when the database has them. extra = fields like status. */
  function send(w, extra) {
    var id = w.row.id;
    if (busy[id]) return busy[id].then(function () { return send(w, extra); });
    var sent = Object.assign({}, w.changes, extra || {});
    if (!Object.keys(sent).length) return Promise.resolve(true);
    if (w.conflict && !extra) return Promise.resolve(false);
    if (!navigator.onLine) { if (open === w) say('Offline: kept on this phone'); return Promise.resolve(false); }
    sent = copy(sent);
    var data = copy(sent), req;
    if (open === w) say('Saving…');
    if (w.isNew) {
      data.id = id;
      data.title = (data.title || '').trim() || 'Untitled draft';
      data.category = (data.category || '').trim() || 'News';
      data.slug = slugify(data.title) + '-' + id.replace(/-/g, '').slice(0, 6);
      data.status = data.status || 'draft';
      data.content_type = 'rich';
      if (!('author_name' in data)) data.author_name = w.row.author_name;
      req = sb.from('articles').insert(data).select().single().then(function (r) {
        if (!r.error || r.error.code !== '23505') return r;
        /* an earlier try reached the database but the answer got lost: write on top of it */
        delete data.slug;
        return sb.from('articles').update(data).eq('id', id).select().single();
      });
    } else {
      if ('category' in data) data.category = (data.category || '').trim() || 'News';
      if ('title' in data && !(data.title || '').trim()) delete data.title;
      /* only overwrite the version we started from */
      req = sb.from('articles').update(data).eq('id', id).eq('updated_at', w.row.updated_at).select().maybeSingle();
    }
    var p = req.then(function (r) {
      if (r.error && r.error.code !== 'PGRST116') throw r.error;   /* PGRST116 = no row matched: somebody changed it first */
      if (!r.data) {
        return sb.from('articles').select('*').eq('id', id).maybeSingle().then(function (f) {
          if (f.error) throw f.error;
          if (!f.data) throw new Error('This article was deleted, or you may no longer edit it.');
          if (same(f.data.updated_at, w.row.updated_at)) throw new Error('You are not allowed to save this change.');
          if (moveOn(w, f.data)) return 'again';
          w.conflict = true; w.theirs = f.data; persist();
          if (open === w) show(w);
          return false;
        });
      }
      w.row = r.data; w.isNew = false; w.conflict = false; delete w.theirs;
      Object.keys(sent).forEach(function (k) { if (same(w.changes[k], sent[k])) delete w.changes[k]; });
      if (hasWork(w)) store.work[id] = w; else delete store.work[id];
      cacheRow(r.data); persist();
      if (open === w) say('Saved ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      return true;
    }).catch(function (e) {
      if (open === w) say('Not sent: kept on this phone');
      if (!isNetwork(e)) toast(errText(e), true);
      return false;
    }).then(function (res) {
      delete busy[id];
      return res === 'again' ? send(w, extra) : res;
    });
    busy[id] = p;
    return p;
  }
  function save(w, extra) {
    if (w.conflict) return toast('Choose which version to keep first (top of the page).', true);
    if (!String('title' in w.changes ? w.changes.title : w.row.title).trim()) return toast('Write a headline first.', true);
    if (w.row.status !== 'draft' && !extra) {
      if (!Object.keys(w.changes).length) return toast('Nothing to update.');
      if (!confirm('Change the article on the website now?')) return;
    }
    clearTimeout(saveT);
    return send(w, extra).then(function (ok) {
      if (ok) { toast(w.row.status === 'draft' && !extra ? 'Draft saved' : 'Saved. The website updates shortly.'); if (open === w) show(w); }
      else if (!w.conflict) toast(navigator.onLine ? 'Not saved yet. It is kept on this phone.' : 'No signal. It is kept on this phone; try again when you are back online.', true);
      return ok;
    });
  }
  function publish(w, at) {
    function v(k) { return k in w.changes ? w.changes[k] : w.row[k]; }
    if (!String(v('title') || '').trim()) return toast('Write a headline first.', true);
    var date = at ? new Date(at) : null;
    if (at !== undefined && (!date || isNaN(date) || date <= new Date())) return toast('Pick a time in the future.', true);
    if (!navigator.onLine) return toast('No signal. Publishing has to happen online; your story is kept on this phone.', true);
    var n = words(v('content'));
    if (settings.min_words && n < settings.min_words && !v('is_live_update')) {
      var short = 'This story has ' + n + ' words; the minimum is ' + settings.min_words + '.';
      if (!(me.role === 'admin' && settings.admin_override && confirm(short + ' Publish anyway?'))) return toast(short, true);
    } else if (!confirm((date ? 'Publish on ' + when(date) + ': “' : 'Publish now: “') + v('title') + '”?')) return;
    return save(w, date ? { status: 'scheduled', scheduled_publish_at: date.toISOString() } : { status: 'published', published_at: v('published_at') || new Date().toISOString() });
  }

  function conflictBox(w) {
    function withTheirs(fn) {
      sb.from('articles').select('*').eq('id', w.row.id).maybeSingle().then(function (r) {
        if (r.error || !r.data) return toast(r.error ? errText(r.error) : 'Article not found.', true);
        fn(r.data);
      });
    }
    return h('div', { class: 'msg err' }, 'Someone else changed this article while you were working on it. Your version is still on this phone.',
      h('div', { class: 'row' },
        h('button', { class: 'btn', type: 'button', text: 'Keep mine', onclick: function () {
          if (!confirm('Replace their changes to the same fields with yours? Nothing is sent until you save.')) return;
          withTheirs(function (t) { w.row = t; w.conflict = false; store.work[t.id] = w; persist(); show(w); });
        } }),
        h('button', { class: 'btn', type: 'button', text: 'Use theirs', onclick: function () {
          if (!confirm('Delete your unsent changes to this article?')) return;
          withTheirs(function (t) { delete store.work[t.id]; cacheRow(t); persist(); show({ isNew: false, row: t, changes: {}, note: w.note }); });
        } })));
  }

  /* ------------------------------------------------------------ live updates */
  function paintUpdates(box, row) {
    box.replaceChildren.apply(box, (row.live_updates || []).slice().reverse().map(function (u) {
      return h('p', {}, h('small', { class: 'hint', text: when(u.timestamp) }), h('br'), u.text || '');
    }));
  }
  function postUpdate(w, note, btn, box) {
    var text = note.value.trim(), id = w.row.id;
    if (!text) return toast('Write the update first.', true);
    if (!navigator.onLine) return toast('No signal. Your update is kept here; post it when you are back online.', true);
    btn.disabled = true;
    var stamp = new Date().toISOString();
    (function attempt(left) {
      /* always add to the newest list, so two reporters never erase each other's updates */
      return sb.from('articles').select('*').eq('id', id).single().then(function (f) {
        if (f.error) throw f.error;
        var updates = (f.data.live_updates || []).concat({ timestamp: stamp, text: text });
        return sb.from('articles').update({ live_updates: updates }).eq('id', id).eq('updated_at', f.data.updated_at).select().maybeSingle().then(function (r) {
          if (r.error) throw r.error;
          if (r.data) return { before: f.data, after: r.data };
          if (left) return attempt(left - 1);
          throw new Error('Could not post the update. Please try again.');
        });
      });
    })(2).then(function (res) {
      /* keep unsent edits to other fields valid on top of the new version */
      var clean = moveOn(w, res.before);
      if (clean) w.row = res.after; else w.conflict = true;
      w.note = ''; note.value = ''; btn.disabled = false;
      if (hasWork(w)) store.work[id] = w; else delete store.work[id];
      cacheRow(res.after); persist(); toast('Update posted');
      if (open === w) { if (clean) paintUpdates(box, res.after); else show(w); }
    }).catch(function (e) { btn.disabled = false; toast(errText(e), true); });
  }

  /* ------------------------------------------------------------ back online */
  /* unsent drafts go up by themselves; anything already on the website waits for a tap */
  function sync() {
    if (!me || !navigator.onLine) return;
    Object.keys(store.work).reduce(function (p, id) {
      return p.then(function () {
        var w = open && open.row.id === id ? open : store.work[id];
        if (w && w.row.status === 'draft' && Object.keys(w.changes).length) return send(w);
      });
    }, Promise.resolve()).then(function () { if (me && !open) refresh(); });
  }
  window.addEventListener('online', function () { if (netEl) { netEl.textContent = ''; netEl.className = 'net'; } sync(); });
  window.addEventListener('offline', function () { if (netEl) { netEl.textContent = 'Offline'; netEl.className = 'net off'; } });

  start();
})();
