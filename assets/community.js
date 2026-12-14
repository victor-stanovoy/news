/* SparkNews Community: posts, stories, likes, comments, follows. The rules that protect people's data live in
   supabase/community.sql; this file only draws the pages. Text from members is never inserted as HTML. */
(function () {
  'use strict';
  var root = document.getElementById('community-app'); if (!root) return;
  var conf = {}; try { conf = JSON.parse(document.getElementById('community-data').textContent); } catch (e) {}
  if (!window.supabase || !conf.url) { root.textContent = 'The community is not available right now.'; return; }
  var sb = window.supabase.createClient(conf.url, conf.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  var user = null, me = null, role = null, turn = 0, leave = null;
  var AUTHOR = 'user_id,handle,display_name,avatar_url';
  var P = '*, author:community_profiles!community_posts_author_id_fkey(' + AUTHOR + ')';
  var S = '*, author:community_profiles!community_stories_author_id_fkey(' + AUTHOR + ')';
  var C = '*, author:community_profiles!community_comments_author_id_fkey(' + AUTHOR + ')';

  /* ---------- small helpers ---------- */
  function h(tag, attrs) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    (function add(list) { list.forEach(function (c) { if (c == null || c === false) return; if (Array.isArray(c)) add(c); else e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); }); })([].slice.call(arguments, 2));
    return e;
  }
  function fill(el) { el.replaceChildren.apply(el, [].slice.call(arguments, 1).filter(Boolean)); }   /* skips the parts that are not there */
  function q(p) { return p.then(function (r) { if (r.error) throw r.error; return r.data; }); }
  function errText(e) { return (e && (e.message || e.error_description)) || String(e); }
  function toast(t, bad) {
    var n = h('div', { 'class': 'cm-toast' + (bad ? ' bad' : ''), role: 'status', text: t });
    document.body.appendChild(n); setTimeout(function () { n.remove(); }, bad ? 7000 : 3500);
  }
  function fail(e) { toast(errText(e), true); }
  function ago(iso) {
    var s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return 'now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  function btn(text, fn, cls) { return h('button', { type: 'button', 'class': 'cm-btn' + (cls ? ' ' + cls : ''), text: text, onclick: fn }); }
  function field(label, input, hint) { return h('label', { 'class': 'cm-field' }, h('span', { text: label }), input, hint ? h('small', { text: hint }) : null); }
  function check(input, content) { return h('label', { 'class': 'cm-check' }, input, h('span', {}, content)); }
  function empty(t) { return h('p', { 'class': 'cm-empty', text: t }); }
  function avatar(p, cls) {
    var a = h('span', { 'class': 'cm-av ' + (cls || ''), 'aria-hidden': 'true' });
    if (p && p.avatar_url && imageOk(p.avatar_url)) a.appendChild(h('img', { src: p.avatar_url, alt: '' }));
    else a.textContent = ((p && p.display_name) || '?').trim().charAt(0).toUpperCase();
    return a;
  }
  function who(p, when) {
    return h('a', { 'class': 'cm-who', href: '#/u/' + (p ? p.handle : '') }, avatar(p),
      h('span', {}, h('b', { text: p ? p.display_name : 'Former member' }), h('small', { text: (p ? '@' + p.handle : '') + (when ? ' · ' + ago(when) : '') })));
  }
  /* true when the visitor may act; otherwise sends them to sign in or join */
  function member() {
    if (!user) { go('#/login'); return false; }
    if (!me) { go('#/join'); return false; }
    if (me.banned) { toast('Your account is blocked from writing. ' + (me.banned_reason || ''), true); return false; }
    return true;
  }
  function isStaff() { return role === 'admin' || role === 'editor'; }

  /* ---------- the small formatting language (same rules as community_html() in the database) ---------- */
  var BUCKET = conf.url.replace(/\/+$/, '') + '/storage/v1/object/public/community/';
  function imageOk(u) { return typeof u === 'string' && u.indexOf(BUCKET) === 0 && /^[0-9a-f-]{36}\/[A-Za-z0-9._-]{1,80}$/.test(u.slice(BUCKET.length)); }
  function inline(text, into) {
    var re = /\[([^\]\n]{1,200})\]\((https?:\/\/[^ ()*\n]+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g, last = 0, m;
    function plain(t) { t.split('\n').forEach(function (line, i) { if (i) into.appendChild(h('br')); if (line) into.appendChild(document.createTextNode(line)); }); }
    while ((m = re.exec(text))) {
      plain(text.slice(last, m.index)); last = re.lastIndex;
      if (m[1]) into.appendChild(h('a', { href: m[2], target: '_blank', rel: 'noopener noreferrer nofollow ugc', text: m[1] }));
      else into.appendChild(h(m[3] ? 'strong' : 'em', { text: m[3] || m[4] }));
    }
    plain(text.slice(last));
    return into;
  }
  function renderBody(body) {
    var out = h('div', { 'class': 'cm-body' });
    String(body || '').replace(/\r/g, '').split(/\n[ \t]*\n/).forEach(function (b) {
      b = b.replace(/^[ \t\n]+|[ \t\n]+$/g, ''); if (!b) return;
      var m = b.match(/^!\[([^\]\n]{0,150})\]\(([^ )\n]+)\)$/);
      if (m && imageOk(m[2])) out.appendChild(h('figure', {}, h('img', { src: m[2], alt: m[1], loading: 'lazy' })));
      else if (/^## [^\n]+$/.test(b)) out.appendChild(inline(b.slice(3), h('h2')));
      else if (/^(> ?[^\n]*)(\n> ?[^\n]*)*$/.test(b)) out.appendChild(h('blockquote', {}, inline(b.replace(/(^|\n)> ?/g, '$1'), h('p'))));
      else if (/^(- [^\n]*)(\n- [^\n]*)*$/.test(b)) out.appendChild(h('ul', {}, b.split('\n').map(function (l) { return inline(l.slice(2), h('li')); })));
      else out.appendChild(inline(b, h('p')));
    });
    return out;
  }

  /* ---------- pictures: shrunk and re-saved in the browser, which also removes location and camera data ---------- */
  function upload(file) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return Promise.reject(new Error('Please choose a JPG, PNG or WebP picture.'));
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b) ok(b); else no(new Error('Could not read that picture.')); }, 'image/jpeg', 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('Could not read that picture.')); };
      img.src = url;
    }).then(function (blob) {
      var path = user.id + '/' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8) + '.jpg';
      return q(sb.storage.from('community').upload(path, blob, { contentType: 'image/jpeg' }))
        .then(function () { return sb.storage.from('community').getPublicUrl(path).data.publicUrl; });
    });
  }
  function pickImage(done) {
    var i = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp' });
    i.addEventListener('change', function () { if (i.files[0]) { toast('Uploading picture…'); upload(i.files[0]).then(done, fail); } });
    i.click();
  }
  function removeFiles(urls) {
    var paths = urls.filter(imageOk).map(function (u) { return u.slice(BUCKET.length); }).filter(function (p) { return user && p.indexOf(user.id + '/') === 0; });
    return paths.length ? sb.storage.from('community').remove(paths) : Promise.resolve();
  }

  /* ---------- likes, follows, saves ---------- */
  function mine(table, ids) {
    if (!me || !ids.length) return Promise.resolve({});
    return q(sb.from(table).select('target').in('target', ids)).then(function (rows) { var o = {}; rows.forEach(function (r) { o[r.target] = true; }); return o; });
  }
  function toggle(table, target, on) {
    return q(on ? sb.from(table).insert({ user_id: user.id, target: target }) : sb.from(table).delete().eq('user_id', user.id).eq('target', target));
  }
  function likeButton(table, item, liked) {
    var on = !!liked, n = item.like_count || 0, busy = false;
    var b = h('button', { type: 'button', 'class': 'cm-act' });
    function paint() { b.textContent = (on ? '♥ ' : '♡ ') + n; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', (on ? 'Unlike' : 'Like') + ', ' + n + ' likes'); }
    b.addEventListener('click', function (e) {
      e.preventDefault(); if (!member() || busy) return; busy = true;
      on = !on; n += on ? 1 : -1; paint();
      toggle(table, item.id, on).catch(function (err) { on = !on; n += on ? 1 : -1; paint(); fail(err); }).then(function () { busy = false; });
    });
    paint(); return b;
  }
  function followButton(profile, following) {
    var on = !!following;
    var b = btn('', function () {
      if (!member()) return;
      toggle('community_follows', profile.user_id, !on).then(function () { on = !on; paint(); }).catch(fail);
    }, 'small');
    function paint() { b.textContent = on ? 'Following' : 'Follow'; b.classList.toggle('main', !on); b.setAttribute('aria-pressed', on); }
    paint(); return b;
  }
  function report(type, id) {
    if (!member()) return;
    var why = h('textarea', { rows: 3, maxlength: 500, required: true });
    var d = dialog('Report this', h('p', { text: 'Tell the moderators what is wrong, for example that it is illegal, hateful or shares someone’s private information.' }), field('Reason', why),
      btn('Send report', function () {
        q(sb.from('community_reports').insert({ reporter_id: user.id, target_type: type, target_id: id, reason: why.value.trim() }))
          .then(function () { d.close(); toast('Thank you. A moderator will look at it.'); })
          .catch(function (e) { fail(e.code === '23505' ? 'You have already reported this.' : e); });
      }, 'main'));
  }
  function dialog(title) {
    var d = h('dialog', { 'class': 'cm-dialog', 'aria-label': title });
    d.appendChild(h('header', {}, h('h2', { text: title }), h('button', { type: 'button', 'class': 'cm-x', 'aria-label': 'Close', text: '×', onclick: function () { d.close(); } })));
    [].slice.call(arguments, 1).forEach(function (c) { if (c) d.appendChild(c); });
    d.addEventListener('close', function () { d.remove(); });
    document.body.appendChild(d); d.showModal(); return d;
  }
  function moderate(type, id, hide, after) {
    var reason = hide ? window.prompt('Why are you hiding this? The author can see the reason.') : null;
    if (hide && !reason) return;
    q(sb.rpc('community_moderate', { p_type: type, p_id: id, p_hide: hide, p_reason: reason })).then(function () { toast(hide ? 'Hidden.' : 'Visible again.'); if (after) after(); }).catch(fail);
  }

  /* ---------- comments ---------- */
  function comments(column, item) {
    var box = h('section', { 'class': 'cm-comments' }), list = h('div');
    function form(parent, done) {
      var t = h('textarea', { rows: 2, maxlength: 2000, placeholder: parent ? 'Write a reply…' : 'Write a comment…', 'aria-label': parent ? 'Reply' : 'Comment' });
      var send = btn(parent ? 'Reply' : 'Comment', function () {
        if (!member() || !t.value.trim()) return;
        var row = { author_id: user.id, body: t.value.trim(), parent_id: parent };
        row[column] = item.id; send.disabled = true;
        q(sb.from('community_comments').insert(row)).then(function () { t.value = ''; if (done) done(); load(); }).catch(fail).then(function () { send.disabled = false; });
      }, 'main small');
      return h('div', { 'class': 'cm-cform' }, t, send);
    }
    function one(c, liked, replies) {
      var slot = h('div');
      var el = h('article', { 'class': 'cm-comment' }, who(c.author, c.created_at),
        h('p', { 'class': c.hidden ? 'cm-muted' : null, text: c.hidden ? 'Hidden by a moderator: ' + c.body : c.body }),
        h('div', { 'class': 'cm-acts' }, likeButton('community_comment_likes', c, liked[c.id]),
          replies ? h('button', { type: 'button', 'class': 'cm-act', text: 'Reply', onclick: function () { if (member() && !slot.firstChild) { slot.appendChild(form(c.id)); slot.querySelector('textarea').focus(); } } }) : null,
          me && c.author_id === me.user_id ? h('button', { type: 'button', 'class': 'cm-act', text: 'Delete', onclick: function () { if (confirm('Delete this comment?')) q(sb.from('community_comments').delete().eq('id', c.id)).then(load).catch(fail); } })
            : h('button', { type: 'button', 'class': 'cm-act', text: 'Report', onclick: function () { report('comment', c.id); } }),
          isStaff() ? h('button', { type: 'button', 'class': 'cm-act', text: c.hidden ? 'Unhide' : 'Hide', onclick: function () { moderate('comment', c.id, !c.hidden, load); } }) : null),
        slot);
      return el;
    }
    function load() {
      q(sb.from('community_comments').select(C).eq(column, item.id).order('created_at').limit(500)).then(function (rows) {
        return mine('community_comment_likes', rows.map(function (r) { return r.id; })).then(function (liked) {
          list.replaceChildren();
          rows.filter(function (r) { return !r.parent_id; }).forEach(function (c) {
            var el = one(c, liked, true);
            rows.filter(function (r) { return r.parent_id === c.id; }).forEach(function (r) { el.appendChild(h('div', { 'class': 'cm-reply' }, one(r, liked, false))); });
            list.appendChild(el);
          });
          if (!rows.length) list.appendChild(empty('No comments yet.'));
        });
      }).catch(fail);
    }
    box.appendChild(h('h2', { text: 'Comments' })); box.appendChild(form(null)); box.appendChild(list); load();
    return box;
  }

  /* ---------- stories: short notes that disappear after 24 hours ---------- */
  function storyBar() {
    var bar = h('div', { 'class': 'cm-stories', 'aria-label': 'Stories' });
    bar.appendChild(h('button', { type: 'button', 'class': 'cm-ring new', onclick: function () { if (member()) newStory(); } }, h('span', { 'class': 'cm-av lg', text: '+' }), h('small', { text: 'Your story' })));
    q(sb.from('community_stories').select(S).gt('expires_at', new Date().toISOString()).eq('hidden', false).order('created_at').limit(300)).then(function (rows) {
      var groups = {}, order = [];
      rows.forEach(function (s) { if (!groups[s.author_id]) { groups[s.author_id] = []; order.push(s.author_id); } groups[s.author_id].push(s); });
      order.reverse().forEach(function (id) {
        var g = groups[id], a = g[0].author;
        bar.appendChild(h('button', { type: 'button', 'class': 'cm-ring', 'aria-label': 'Stories by ' + a.display_name, onclick: function () { viewStories(g); } }, avatar(a, 'lg'), h('small', { text: a.display_name })));
      });
    }).catch(function () {});
    return bar;
  }
  function viewStories(list) {
    var i = 0, timer = null, paused = false, spent = 0, STEP = 100, DUR = 7000;
    var d = h('dialog', { 'class': 'cm-story', 'aria-label': 'Story' });
    d.addEventListener('close', function () { clearInterval(timer); d.remove(); });
    document.body.appendChild(d); d.showModal();
    function show(n) {
      if (n >= list.length) { d.close(); return; }
      i = Math.max(0, n); spent = 0; paused = false;
      var s = list[i], bars = h('div', { 'class': 'cm-bars' }, list.map(function (_, k) { return h('i', {}, h('b', { style: 'width:' + (k < i ? 100 : 0) + '%' })); }));
      var more = h('div', { 'class': 'cm-smore' });
      var card = h('div', { 'class': 'cm-scard t' + s.theme });
      if (s.image_url && imageOk(s.image_url)) card.appendChild(h('img', { src: s.image_url, alt: '' }));
      if (s.body) card.appendChild(h('p', { text: s.body }));
      if (s.post_id) card.appendChild(h('a', { href: '#/p/' + s.post_id, 'class': 'cm-btn small', text: 'Read the post →', onclick: function () { d.close(); } }));
      var acts = h('div', { 'class': 'cm-acts' });
      d.replaceChildren(bars, h('header', {}, who(s.author, s.created_at), h('button', { type: 'button', 'class': 'cm-x', 'aria-label': 'Close', text: '×', onclick: function () { d.close(); } })), card, acts, more);
      mine('community_story_likes', [s.id]).then(function (liked) {
        fill(acts,
          h('button', { type: 'button', 'class': 'cm-act', text: '‹ Back', onclick: function () { show(i - 1); } }),
          likeButton('community_story_likes', s, liked[s.id]),
          h('button', { type: 'button', 'class': 'cm-act', text: '💬 ' + s.comment_count, onclick: function () { paused = true; if (!more.firstChild) more.appendChild(comments('story_id', s)); } }),
          me && s.author_id === me.user_id ? h('button', { type: 'button', 'class': 'cm-act', text: 'Delete', onclick: function () { paused = true; if (confirm('Delete this story?')) removeFiles([s.image_url]).then(function () { return q(sb.from('community_stories').delete().eq('id', s.id)); }).then(function () { d.close(); route(); }).catch(fail); } })
            : h('button', { type: 'button', 'class': 'cm-act', text: 'Report', onclick: function () { paused = true; d.close(); report('story', s.id); } }),
          isStaff() ? h('button', { type: 'button', 'class': 'cm-act', text: 'Hide', onclick: function () { paused = true; d.close(); moderate('story', s.id, true, route); } }) : null,
          h('button', { type: 'button', 'class': 'cm-act', text: 'Next ›', onclick: function () { show(i + 1); } }));
      }).catch(fail);
      card.addEventListener('click', function (e) { if (!e.target.closest('a')) paused = !paused; });
    }
    var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    timer = setInterval(function () {
      if (paused || calm) return;
      spent += STEP;
      var b = d.querySelectorAll('.cm-bars b')[i]; if (b) b.style.width = Math.min(100, spent / DUR * 100) + '%';
      if (spent >= DUR) show(i + 1);
    }, STEP);
    show(0);
  }
  function newStory() {
    var theme = 0, image = null, saved = false;
    var text = h('textarea', { rows: 4, maxlength: 500, placeholder: 'A thought, a quote, a note to your readers…' });
    var pick = h('select', {}, h('option', { value: '', text: 'No post linked' }));
    q(sb.from('community_posts').select('id,title').eq('author_id', me.user_id).eq('status', 'published').order('published_at', { ascending: false }).limit(30))
      .then(function (rows) { rows.forEach(function (p) { pick.appendChild(h('option', { value: p.id, text: p.title })); }); }).catch(function () {});
    var swatches = h('div', { 'class': 'cm-swatches' }, [0, 1, 2, 3, 4, 5].map(function (n) {
      return h('button', { type: 'button', 'class': 't' + n, 'aria-label': 'Colour ' + (n + 1), 'aria-pressed': n === 0, onclick: function (e) { theme = n; [].forEach.call(swatches.children, function (c) { c.setAttribute('aria-pressed', c === e.target); }); } });
    }));
    var note = h('small', { 'class': 'cm-muted' });
    var d = dialog('New story', field('Text', text), swatches,
      btn('Add a picture', function () { pickImage(function (u) { removeFiles([image]); image = u; note.textContent = 'Picture added.'; toast('Picture added.'); }); }, 'small'), note,
      field('Link to one of your posts', pick),
      h('p', { 'class': 'cm-muted', text: 'Everyone can see your story for 24 hours.' }),
      btn('Share story', function () {
        if (!text.value.trim() && !image) { toast('Write something or add a picture.', true); return; }
        q(sb.from('community_stories').insert({ author_id: user.id, body: text.value.trim(), image_url: image, theme: theme, post_id: pick.value || null }))
          .then(function () { saved = true; d.close(); toast('Story shared.'); route(); }).catch(fail);
      }, 'main'));
    d.addEventListener('close', function () { if (!saved) removeFiles([image]); });
  }

  /* ---------- lists ---------- */
  function postCard(p, liked) {
    return h('article', { 'class': 'cm-post' }, who(p.author, p.published_at || p.updated_at),
      h('a', { 'class': 'cm-plink', href: '#/p/' + p.id },
        h('div', {}, h('h2', { text: p.title }), p.subtitle ? h('p', { text: p.subtitle }) : null),
        p.cover_url && imageOk(p.cover_url) ? h('img', { src: p.cover_url, alt: '', loading: 'lazy' }) : null),
      h('div', { 'class': 'cm-acts' }, likeButton('community_post_likes', p, liked[p.id]),
        h('a', { 'class': 'cm-act', href: '#/p/' + p.id, text: '💬 ' + p.comment_count }),
        p.status === 'draft' ? h('span', { 'class': 'cm-tag', text: 'Draft' }) : null,
        p.hidden ? h('span', { 'class': 'cm-tag', text: 'Hidden by a moderator' }) : null,
        p.site_published_at ? h('span', { 'class': 'cm-tag hot', text: 'On SparkNews' }) : null));
  }
  function postList(query, none) {
    var box = h('div', {}, h('p', { 'class': 'cm-empty', text: 'Loading…' }));
    q(query).then(function (rows) {
      return mine('community_post_likes', rows.map(function (r) { return r.id; })).then(function (liked) {
        box.replaceChildren.apply(box, rows.length ? rows.map(function (p) { return postCard(p, liked); }) : [empty(none)]);
      });
    }).catch(function (e) { box.replaceChildren(empty(errText(e))); });
    return box;
  }
  function posts() { return sb.from('community_posts').select(P).eq('status', 'published').eq('hidden', false); }
  function tabs(list, current) {
    return h('nav', { 'class': 'cm-tabs' }, list.map(function (t) { return h('a', { href: t[0], 'class': t[0] === current ? 'on' : null, 'aria-current': t[0] === current ? 'page' : null, text: t[1] }); }));
  }

  /* ---------- pages ---------- */
  function feed(kind) {
    var list = h('div');
    var T = [['#/', 'Latest'], ['#/top', 'Top'], ['#/following', 'Following'], ['#/sparknews', 'On SparkNews']];
    var current = '#/' + (kind || '');
    if (kind === 'following') {
      if (!member()) return;
      q(sb.from('community_follows').select('target')).then(function (rows) {
        list.replaceChildren(rows.length ? postList(posts().in('author_id', rows.map(function (r) { return r.target; })).order('published_at', { ascending: false }).limit(50), 'Nothing new yet.') : empty('Follow writers to see their posts here.'));
      }).catch(fail);
    } else {
      var query = posts();
      if (kind === 'top') query = query.gt('published_at', new Date(Date.now() - 30 * 864e5).toISOString()).order('like_count', { ascending: false });
      else if (kind === 'sparknews') query = query.not('site_published_at', 'is', null).order('site_published_at', { ascending: false });
      else query = query.order('published_at', { ascending: false });
      list.appendChild(postList(query.limit(50), 'No posts yet. Write the first one.'));
    }
    return [storyBar(), tabs(T, current), list];
  }

  function postPage(id) {
    var box = h('div', {}, empty('Loading…'));
    q(sb.from('community_posts').select(P).eq('id', id).maybeSingle()).then(function (p) {
      if (!p) { box.replaceChildren(empty('This post is not available. It may have been removed.')); return; }
      var own = me && p.author_id === me.user_id;
      return Promise.all([mine('community_post_likes', [p.id]), mine('community_saves', [p.id]), mine('community_follows', [p.author_id])]).then(function (m) {
        var saved = !!m[1][p.id];
        var save = h('button', { type: 'button', 'class': 'cm-act', text: saved ? 'Saved ✓' : 'Save', onclick: function () {
          if (!member()) return;
          toggle('community_saves', p.id, !saved).then(function () { saved = !saved; save.textContent = saved ? 'Saved ✓' : 'Save'; }).catch(fail);
        } });
        var share = h('button', { type: 'button', 'class': 'cm-act', text: 'Share', onclick: function () {
          var url = location.href;
          if (navigator.share) navigator.share({ title: p.title, url: url }).catch(function () {});
          else navigator.clipboard.writeText(url).then(function () { toast('Link copied.'); }, function () { toast(url); });
        } });
        fill(box, h('article', { 'class': 'cm-article' },
          h('h1', { text: p.title }), p.subtitle ? h('p', { 'class': 'cm-sub', text: p.subtitle }) : null,
          h('div', { 'class': 'cm-byline' }, who(p.author, p.published_at), own || !p.author ? null : followButton(p.author, m[2][p.author_id])),
          p.hidden ? h('p', { 'class': 'cm-note', text: 'Hidden by a moderator: ' + (p.hidden_reason || '') + (own && conf.contact ? ' If you disagree, write to ' + conf.contact + '.' : '') }) : null,
          p.cover_url && imageOk(p.cover_url) ? h('img', { 'class': 'cm-cover', src: p.cover_url, alt: '' }) : null,
          renderBody(p.body),
          h('div', { 'class': 'cm-acts big' }, likeButton('community_post_likes', p, m[0][p.id]), save, share,
            own ? h('a', { 'class': 'cm-act', href: '#/write/' + p.id, text: 'Edit' }) : h('button', { type: 'button', 'class': 'cm-act', text: 'Report', onclick: function () { report('post', p.id); } }),
            isStaff() && !own ? h('button', { type: 'button', 'class': 'cm-act', text: p.hidden ? 'Unhide' : 'Hide', onclick: function () { moderate('post', p.id, !p.hidden, route); } }) : null)),
          role === 'admin' ? sitePanel(p) : null,
          p.status === 'published' ? comments('post_id', p) : empty('This is a draft. Only you can see it.'));
      });
    }).catch(function (e) { box.replaceChildren(empty(errText(e))); });
    return box;
  }

  /* admins: put a post on the main website */
  function sitePanel(p) {
    var panel = h('aside', { 'class': 'cm-admin' }, h('b', { text: 'Main website' }));
    if (p.status !== 'published' || p.hidden) return null;
    if (!p.allow_main_site) { panel.appendChild(h('p', { text: 'The author has not allowed this post on the main website.' })); return panel; }
    var cat = h('input', { list: 'cm-cats', value: 'Community', maxlength: 60, 'aria-label': 'Category' }), list = h('datalist', { id: 'cm-cats' });
    q(sb.rpc('community_categories')).then(function (rows) { rows.forEach(function (r) { list.appendChild(h('option', { value: typeof r === 'string' ? r : r.community_categories })); }); }).catch(function () {});
    var live = !!p.site_published_at, stale = live && new Date(p.updated_at) > new Date(p.site_published_at);
    panel.appendChild(h('p', { text: !live ? 'The author allows you to publish this.' : stale ? 'On the website. The author has edited it since: check it, then update.' : 'On the website.' }));
    panel.appendChild(field('Category', cat)); panel.appendChild(list);
    panel.appendChild(btn(live ? 'Update on website' : 'Publish on website', function (e) {
      if (!confirm('Publish “' + p.title + '” on the main website?')) return;
      e.target.disabled = true;
      q(sb.rpc('community_promote', { p_post: p.id, p_category: cat.value })).then(function () {
        toast('Published. The website updates in a minute or two.'); route();
        sb.rpc('rebuild_site').then(function () {});
      }).catch(function (err) { e.target.disabled = false; fail(err); });
    }, 'main'));
    if (live) panel.appendChild(btn('Remove from website', function () { q(sb.rpc('community_unpromote', { p_post: p.id })).then(function () { toast('Removed.'); route(); sb.rpc('rebuild_site').then(function () {}); }).catch(fail); }));
    return panel;
  }

  function writePage(id) {
    if (!member()) return;
    var box = h('div', {}, empty('Loading…'));
    (id ? q(sb.from('community_posts').select('*').eq('id', id).eq('author_id', me.user_id).maybeSingle()) : Promise.resolve({ status: 'draft' })).then(function (p) {
      if (!p) { box.replaceChildren(empty('You can only edit your own posts.')); return; }
      var cover = p.cover_url || null, dirty = false;
      var title = h('input', { 'class': 'cm-title', maxlength: 140, placeholder: 'Title', 'aria-label': 'Title', value: p.title || '' });
      var sub = h('input', { 'class': 'cm-subin', maxlength: 200, placeholder: 'Add a subtitle…', 'aria-label': 'Subtitle', value: p.subtitle || '' });
      var body = h('textarea', { 'class': 'cm-editor', rows: 18, maxlength: 40000, placeholder: 'Start writing…', 'aria-label': 'Text' });
      body.value = p.body || '';
      var preview = h('div', { 'class': 'cm-article', hidden: true });
      var allow = h('input', { type: 'checkbox' }); allow.checked = !!p.allow_main_site;
      var coverBox = h('div', { 'class': 'cm-coverbox' });
      function paintCover() {
        coverBox.replaceChildren(cover && imageOk(cover) ? h('img', { src: cover, alt: 'Cover picture' }) : '',
          btn(cover ? 'Change cover' : 'Add a cover picture', function () { pickImage(function (u) { cover = u; dirty = true; paintCover(); }); }, 'small'),
          cover ? btn('Remove', function () { cover = null; dirty = true; paintCover(); }, 'small') : '');
      }
      paintCover();
      function wrap(before, after, sample) {
        var a = body.selectionStart, b = body.selectionEnd, sel = body.value.slice(a, b) || sample;
        body.setRangeText(before + sel + after, a, b, 'end'); body.focus(); dirty = true;
      }
      var tools = h('div', { 'class': 'cm-tools' },
        btn('Heading', function () { wrap('\n\n## ', '\n\n', 'Heading'); }, 'small'), btn('Bold', function () { wrap('**', '**', 'bold text'); }, 'small'),
        btn('Italic', function () { wrap('*', '*', 'italic text'); }, 'small'), btn('Quote', function () { wrap('\n\n> ', '\n\n', 'quote'); }, 'small'),
        btn('List', function () { wrap('\n\n- ', '\n\n', 'item'); }, 'small'),
        btn('Link', function () { var u = window.prompt('Web address (https://…)'); if (u && /^https?:\/\/[^ ()*]+$/.test(u)) wrap('[', '](' + u + ')', 'link text'); else if (u) toast('That address cannot be used.', true); }, 'small'),
        btn('Picture', function () { pickImage(function (u) { wrap('\n\n![', '](' + u + ')\n\n', 'description'); }); }, 'small'),
        btn('Preview', function (e) {
          var on = preview.hidden;
          preview.replaceChildren(h('h1', { text: title.value }), h('p', { 'class': 'cm-sub', text: sub.value }), renderBody(body.value));
          preview.hidden = !on; body.hidden = on; e.target.textContent = on ? 'Back to writing' : 'Preview';
        }, 'small'));
      [title, sub, body, allow].forEach(function (el) { el.addEventListener('input', function () { dirty = true; }); });
      function save(status) {
        if (!title.value.trim()) { toast('Please give your post a title.', true); title.focus(); return; }
        var row = { title: title.value.trim(), subtitle: sub.value.trim() || null, body: body.value, cover_url: cover, status: status, allow_main_site: allow.checked };
        var req = p.id ? sb.from('community_posts').update(row).eq('id', p.id) : sb.from('community_posts').insert(Object.assign({ author_id: user.id }, row));
        q(req.select('id').single()).then(function (r) {
          dirty = false;
          if (p.cover_url && p.cover_url !== cover && body.value.indexOf(p.cover_url) < 0) removeFiles([p.cover_url]);
          if (p.site_published_at && (status !== 'published' || !allow.checked)) sb.rpc('rebuild_site').then(function () {});
          toast(status === 'published' ? 'Published.' : 'Draft saved.'); go('#/p/' + r.id);
        }).catch(fail);
      }
      function remove() {
        if (!confirm('Delete this post for good? Its likes and comments go too, also on the main website.')) return;
        var pics = (String(p.body || '').match(/https:\/\/[^ )\n]+/g) || []).concat([p.cover_url]);
        q(sb.from('community_posts').delete().eq('id', p.id)).then(function () { dirty = false; removeFiles(pics); toast('Deleted.'); go('#/me'); }).catch(fail);
      }
      function unload(e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } }
      window.addEventListener('beforeunload', unload);
      leave = function () { if (dirty && !confirm('Leave without saving your changes?')) return false; window.removeEventListener('beforeunload', unload); return true; };
      box.replaceChildren(h('div', { 'class': 'cm-write' }, coverBox, title, sub, tools, body, preview,
        check(allow, 'SparkNews admins may also publish this post on the main website. I can withdraw this at any time, which takes it down again.'),
        h('p', { 'class': 'cm-muted' }, 'Only post what you have the right to share, and no private information about other people. ', h('a', { href: 'rules.html', text: 'Community rules' })),
        h('div', { 'class': 'cm-row' }, btn(p.status === 'published' ? 'Update' : 'Publish', function () { save('published'); }, 'main'),
          btn(p.status === 'published' ? 'Move back to drafts' : 'Save draft', function () { save('draft'); }),
          p.id ? btn('Delete', remove, 'danger') : null)));
    }).catch(function (e) { box.replaceChildren(empty(errText(e))); });
    return box;
  }

  function profilePage(handle) {
    var box = h('div', {}, empty('Loading…'));
    q(sb.from('community_profiles').select('user_id,handle,display_name,bio,avatar_url,follower_count,banned').eq('handle', handle).maybeSingle()).then(function (p) {
      if (!p) { box.replaceChildren(empty('There is no member with that name.')); return; }
      var own = me && p.user_id === me.user_id;
      return mine('community_follows', [p.user_id]).then(function (f) {
        box.replaceChildren(h('header', { 'class': 'cm-profile' }, avatar(p, 'xl'), h('h1', { text: p.display_name }), h('p', { 'class': 'cm-muted', text: '@' + p.handle + ' · ' + p.follower_count + ' follower' + (p.follower_count === 1 ? '' : 's') }),
          p.bio ? h('p', { text: p.bio }) : null,
          h('div', { 'class': 'cm-row center' }, own ? h('a', { 'class': 'cm-btn small', href: '#/me', text: 'Edit profile' }) : followButton(p, f[p.user_id]),
            own ? null : btn('Report', function () { report('profile', p.user_id); }, 'small'),
            isStaff() && !own ? btn(p.banned ? 'Unblock' : 'Block', function () { moderate('profile', p.user_id, !p.banned, route); }, 'small danger') : null)),
          postList(posts().eq('author_id', p.user_id).order('published_at', { ascending: false }).limit(100), 'No posts yet.'));
      });
    }).catch(function (e) { box.replaceChildren(empty(errText(e))); });
    return box;
  }

  function mePage(tab) {
    if (!user) { go('#/login'); return; }
    if (!me) { go('#/join'); return; }
    var T = [['#/me', 'My posts'], ['#/me/saved', 'Saved'], ['#/me/settings', 'Profile and privacy']];
    var out = [tabs(T, tab ? '#/me/' + tab : '#/me')];
    if (!tab) out.push(postList(sb.from('community_posts').select(P).eq('author_id', me.user_id).order('updated_at', { ascending: false }).limit(100), 'You have not written anything yet.'));
    else if (tab === 'saved') {
      var box = h('div'); out.push(box);
      q(sb.from('community_saves').select('target').limit(200)).then(function (rows) {
        box.replaceChildren(rows.length ? postList(posts().in('id', rows.map(function (r) { return r.target; })).order('published_at', { ascending: false }), 'Nothing saved.') : empty('Nothing saved yet.'));
      }).catch(fail);
    } else out.push(settings());
    return out;
  }

  function settings() {
    var avatarUrl = me.avatar_url;
    var name = h('input', { maxlength: 50, value: me.display_name });
    var handle = h('input', { maxlength: 24, value: me.handle });
    var bio = h('textarea', { rows: 3, maxlength: 300 }); bio.value = me.bio || '';
    var pic = h('div', { 'class': 'cm-row' }, avatar(me, 'lg'), btn('Change picture', function () { pickImage(function (u) { avatarUrl = u; pic.replaceChild(avatar({ avatar_url: u }, 'lg'), pic.firstChild); }); }, 'small'));
    return h('div', { 'class': 'cm-form' }, pic, field('Name', name), field('Username', handle), field('About you', bio),
      btn('Save profile', function () {
        var old = me.avatar_url;
        q(sb.from('community_profiles').update({ display_name: name.value.trim(), handle: handle.value.trim().toLowerCase(), bio: bio.value.trim() || null, avatar_url: avatarUrl }).eq('user_id', me.user_id))
          .then(function () { if (old && old !== avatarUrl) removeFiles([old]); toast('Saved.'); return refresh(); }).catch(function (e) { fail(e.code === '23505' ? 'That username is taken.' : e.code === '23514' ? 'Check your name and username (3 to 24 letters, numbers or _).' : e); });
      }, 'main'),
      h('h2', { text: 'Your data' }),
      h('p', { 'class': 'cm-muted', text: 'Signed in as ' + user.email + '. Download everything the community stores about you, or erase it.' }),
      h('div', { 'class': 'cm-row' },
        btn('Download my data', function () {
          q(sb.rpc('community_export')).then(function (data) {
            var a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })), download: 'my-community-data.json' });
            document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
          }).catch(fail);
        }),
        btn('Sign out', function () { sb.auth.signOut().then(function () { go('#/'); }); }),
        btn('Delete my account', deleteAccount, 'danger')));
  }
  function deleteAccount() {
    if (window.prompt('This erases your profile, posts, stories, comments, likes and pictures for good, also on the main website.\n\nType DELETE to confirm.') !== 'DELETE') return;
    var bucket = sb.storage.from('community');
    function wipe() {
      return q(bucket.list(user.id, { limit: 100 })).then(function (files) {
        if (!files.length) return;
        return q(bucket.remove(files.map(function (f) { return user.id + '/' + f.name; }))).then(function (gone) { if (gone.length) return wipe(); throw new Error('Your pictures could not be deleted. Please try again.'); });
      });
    }
    wipe().then(function () { return q(sb.rpc('community_delete_me')); }).then(function (what) {
      sb.rpc('rebuild_site').then(function () {});
      return sb.auth.signOut({ scope: 'local' }).then(function () {
        go('#/'); toast(what === 'account_deleted' ? 'Your account and data are deleted.' : 'Your community data is deleted. Your sign-in is kept because it is also used elsewhere on SparkNews.');
      });
    }).catch(fail);
  }

  function loginPage() {
    if (user) { go(me ? '#/' : '#/join'); return; }
    var email = h('input', { type: 'email', autocomplete: 'email', required: true });
    var pass = h('input', { type: 'password', autocomplete: 'current-password' });
    var msg = h('p', { 'class': 'cm-note', hidden: true });
    function say(t) { msg.hidden = false; msg.textContent = t; }
    return h('form', { 'class': 'cm-form', onsubmit: function (e) {
      e.preventDefault();
      if (pass.value) { q(sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value })).catch(function (x) { say(errText(x)); }); return; }
      q(sb.auth.signInWithOtp({ email: email.value.trim(), options: { shouldCreateUser: true, emailRedirectTo: location.href.split('#')[0] } }))
        .then(function () { say('Check your email and open the link we sent you. It brings you back here.'); }).catch(function (x) { say(errText(x)); });
    } }, h('h1', { text: 'Sign in or join' }), h('p', { 'class': 'cm-muted', text: 'We email you a sign-in link. We use your address only to sign you in.' }),
      field('Email', email), field('Password', pass, 'Only if you already have one. Otherwise leave it empty.'),
      h('button', { type: 'submit', 'class': 'cm-btn main', text: 'Continue' }), msg);
  }

  function joinPage() {
    if (!user) { go('#/login'); return; }
    if (me) { go('#/'); return; }
    var name = h('input', { maxlength: 50, required: true, autocomplete: 'nickname' });
    var handle = h('input', { maxlength: 24, required: true, pattern: '[A-Za-z0-9_]{3,24}', autocomplete: 'off' });
    function box() { return h('input', { type: 'checkbox', required: true }); }
    var age = box(), terms = box(), privacy = box();
    return h('form', { 'class': 'cm-form', onsubmit: function (e) {
      e.preventDefault();
      q(sb.rpc('community_join', { p_handle: handle.value.trim(), p_name: name.value.trim(), p_terms: terms.checked, p_privacy: privacy.checked, p_age: age.checked, p_version: conf.version }))
        .then(function () { return refresh(); }).then(function () { toast('Welcome!'); go('#/'); }).catch(fail);
    } }, h('h1', { text: 'Join the community' }),
      field('Your name', name, 'Shown on your posts. It does not have to be your real name.'),
      field('Username', handle, '3 to 24 letters, numbers or _'),
      h('div', { 'class': 'cm-consent' },
        h('h2', { text: 'Your consent' }),
        h('p', { text: 'What you post is public. We store your email address, your profile and what you write, like, save and follow. You can download or delete it all at any time.' }),
        check(age, 'I am at least 14 years old.'),
        check(terms, ['I accept the ', h('a', { href: 'rules.html', target: '_blank', text: 'community rules' }), '.']),
        check(privacy, ['I agree that my data is processed as described in the ', h('a', { href: 'rules.html#privacy', target: '_blank', text: 'community privacy notice' }), '.'])),
      h('button', { type: 'submit', 'class': 'cm-btn main', text: 'Join' }),
      btn('Not now, sign out', function () { sb.auth.signOut().then(function () { go('#/'); }); }, 'link'));
  }

  function moderationPage() {
    if (!isStaff()) return [empty('Only editors and admins can see this.')];
    var reports = h('div', {}, empty('Loading…'));
    function load() {
      q(sb.rpc('community_report_queue')).then(function (rows) {
        reports.replaceChildren.apply(reports, rows.length ? rows.map(function (r) {
          return h('article', { 'class': 'cm-post' }, h('b', { text: r.target_type + ': ' + (r.excerpt || '(removed)') }), h('p', { text: r.reason }), h('p', { 'class': 'cm-muted', text: ago(r.created_at) }),
            h('div', { 'class': 'cm-row' },
              r.post_id ? h('a', { 'class': 'cm-btn small', href: '#/p/' + r.post_id, text: 'Open' }) : null,
              btn(r.target_type === 'profile' ? 'Block member' : 'Hide it', function () { moderate(r.target_type, r.target_id, true, load); }, 'small danger'),
              btn('Dismiss', function () { q(sb.rpc('community_report_close', { p_id: r.id })).then(load).catch(fail); }, 'small')));
        }) : [empty('No open reports.')]);
      }).catch(function (e) { reports.replaceChildren(empty(errText(e))); });
    }
    load();
    var out = [h('h1', { text: 'Moderation' }), h('h2', { text: 'Reports' }), reports];
    if (role === 'admin') out.push(h('h2', { text: 'Waiting for the main website' }),
      postList(posts().eq('allow_main_site', true).is('site_published_at', null).order('published_at', { ascending: false }).limit(100), 'No posts are waiting.'));
    return out;
  }

  /* ---------- shell and routing ---------- */
  function topBar() {
    return h('div', { 'class': 'cm-top' }, h('a', { 'class': 'cm-brand', href: '#/', text: 'Community' }),
      h('div', { 'class': 'cm-row' },
        isStaff() ? h('a', { 'class': 'cm-btn small', href: '#/moderation', text: 'Moderation' }) : null,
        h('a', { 'class': 'cm-btn small main', href: '#/write', text: 'Write' }),
        me ? h('a', { href: '#/me', 'aria-label': 'Your profile' }, avatar(me))
          : h('a', { 'class': 'cm-btn small', href: user ? '#/join' : '#/login', text: user ? 'Finish joining' : 'Sign in' })));
  }
  var shown = '';
  function route() {
    var hash = location.hash;
    if (hash && hash.indexOf('#/') !== 0) hash = '';          /* e.g. the sign-in link's own #access_token */
    if (leave && hash !== shown) { if (!leave()) { history.replaceState(null, '', shown); return; } }
    leave = null; shown = hash; turn++;
    [].forEach.call(document.querySelectorAll('dialog.cm-story, dialog.cm-dialog'), function (d) { d.close(); });
    var parts = hash.slice(2).split('/'), page = parts[0], arg = parts[1];
    var view = page === 'p' ? postPage(arg) : page === 'u' ? profilePage(arg) : page === 'write' ? writePage(arg)
      : page === 'me' ? mePage(arg) : page === 'login' ? loginPage() : page === 'join' ? joinPage()
      : page === 'moderation' ? moderationPage() : feed(page);
    if (view == null) return;                                 /* that page sent us somewhere else */
    root.replaceChildren.apply(root, [topBar()].concat(view));
    window.scrollTo(0, 0);
  }
  function refresh() {
    if (!user) { me = null; role = null; return Promise.resolve(); }
    return q(sb.rpc('community_me')).then(function (r) { me = r.profile; role = r.role; })
      .catch(function (e) { me = null; role = null; if (/community_me|schema cache/.test(errText(e))) throw new Error('The community is not switched on yet (supabase/community.sql has not been run).'); throw e; });
  }
  /* my own expired stories (and their pictures) are erased the next time I visit */
  function tidy() {
    if (!me) return;
    q(sb.from('community_stories').select('id,image_url').eq('author_id', me.user_id).lt('expires_at', new Date().toISOString())).then(function (rows) {
      if (!rows.length) return;
      return removeFiles(rows.map(function (r) { return r.image_url; })).then(function () { return q(sb.from('community_stories').delete().in('id', rows.map(function (r) { return r.id; }))); });
    }).then(function () { return sb.rpc('community_cleanup'); }).catch(function () {});
  }

  function start(session) {
    user = session && session.user || null;
    return refresh().then(function () {
      if (user && !me && !/^#\/(join|p\/|u\/)/.test(location.hash)) history.replaceState(null, '', '#/join');
      route(); tidy();
    }).catch(function (e) { root.replaceChildren(empty(errText(e))); });
  }
  window.addEventListener('hashchange', route);
  sb.auth.getSession().then(function (r) {
    var seen = r.data.session && r.data.session.user.id;
    start(r.data.session);
    sb.auth.onAuthStateChange(function (ev, session) {
      var id = session && session.user.id;
      if (id === seen || (!id && !seen)) return;
      seen = id;
      setTimeout(function () { leave = null; start(session); }, 0);      /* never call the database inside this callback */
    });
  });
})();
