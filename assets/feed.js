/* SparkNews Discover: full-screen feed of facts, quotes and reading recommendations.
   Likes are kept on this device; community members' likes and comments also go to the database
   (rules in supabase/feed.sql). Text from the database or other websites is never inserted as HTML. */
(function () {
  'use strict';
  var root = document.getElementById('feed-app'); if (!root) return;
  var conf = {}; try { conf = JSON.parse(document.getElementById('feed-data').textContent); } catch (e) {}
  /* "spark-consent-" keys are the ones consent.js always lets through: the gate answer has to be remembered */
  var GATE = 'spark-consent-feed', STORE = 'sn-feed', GATE_VERSION = 2, PAGE = 8;
  var KINDS = { fact: 'Fact', quote: 'Quote', read: 'Worth reading', post: 'Reader post', member: 'Community' };
  var stories = { day: '', topics: [] }, byId = {}, bar, chip, meter, watcher = null, tabBar, goal, fixes = [], posts = [], GOAL = 10;
  var sb = null, user = null, me = null, staff = false, counts = {}, dbReady = false, canPost = false;
  var people = {}, authors = {}, memberPosts = [], memberStories = [], hasTopics = false, hasKinds = false;
  var items = [], shown = [], drawn = 0, mode = 'all', topic = '', list, state;

  function h(tag, attrs) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'text') e.textContent = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    });
    [].slice.call(arguments, 2).forEach(function (c) { if (c != null && c !== false) e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  function ico(n) { return h('i', { 'class': 'ico ico-' + n, 'aria-hidden': 'true' }); }
  function q(p) { return p.then(function (r) { if (r.error) throw r.error; return r.data; }); }
  function toast(t) { var n = h('div', { 'class': 'fd-toast', role: 'status', text: t }); (document.querySelector('dialog[open]') || document.body).appendChild(n); setTimeout(function () { n.remove(); }, 3500); }
  function fail(e) { toast((e && e.message) || 'That did not work. Please try again.'); }
  function load() {
    var v = null; try { v = JSON.parse(localStorage.getItem(STORE)); } catch (e) {}
    v = v && v.liked ? v : { liked: {} };
    v.viewed = v.viewed || []; v.taste = v.taste || {}; v.story = v.story || {}; v.hidden = v.hidden || {}; v.nopic = v.nopic || {}; v.saved = v.saved || {}; v.topics = v.topics || {}; v.alerts = v.alerts || {};
    return v;
  }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(state)); } catch (e) {} }
  state = load();

  /* ---------- seasonal theme: same dates and names as the rest of the site ---------- */
  (function () {
    var c = conf.seasonal;
    if (!c || c.enabled !== true || !c.theme || c.theme === 'off' || !c.start || !c.end) return;
    var today = new Date().toLocaleDateString('sv-SE');
    if (today >= c.start && today <= c.end) document.documentElement.dataset.season = c.theme;
  })();

  /* ---------- first visit: age and consent ---------- */
  function passed() { try { var v = JSON.parse(localStorage.getItem(GATE)); return !!v && v.v === GATE_VERSION; } catch (e) { return false; } }
  function gate(done) {
    if (passed()) return done();
    var age = h('input', { type: 'checkbox' }), ok = h('input', { type: 'checkbox' });
    var enter = h('button', { type: 'button', 'class': 'fd-btn', text: 'Enter', disabled: true });
    function check() { enter.disabled = !(age.checked && ok.checked); }
    age.addEventListener('change', check); ok.addEventListener('change', check);
    var d = h('dialog', { 'class': 'fd-gate', 'aria-labelledby': 'fd-gate-h' },
      h('h2', { id: 'fd-gate-h', text: 'Before you start' }),
      h('p', { text: 'The community feed mixes posts and stories by members with facts, quotes and reading tips about science and culture.' }),
      h('label', {}, age, h('span', { text: 'I am at least 14 years old.' })),
      h('label', {}, ok, h('span', {}, 'I agree that my likes, what I have seen and this answer are saved on this device, and I have read the ',
        h('a', { href: '../privacy/index.html', target: '_blank', rel: 'noopener', text: 'privacy notice' }),
        conf.community ? ' and the ' : '.', conf.community ? h('a', { href: '../community/rules.html', target: '_blank', rel: 'noopener', text: 'community rules' }) : null, conf.community ? '.' : null)),
      h('div', {}, enter, h('a', { 'class': 'fd-btn ghost', href: '../index.html', text: 'No thanks, take me back' })));
    d.addEventListener('cancel', function (e) { e.preventDefault(); });
    d.addEventListener('close', function () { if (!passed() && !d.dataset.ok) d.showModal(); });   /* Escape twice closes a dialog in some browsers */
    enter.addEventListener('click', function () {
      try { localStorage.setItem(GATE, JSON.stringify({ v: GATE_VERSION, t: Date.now() })); } catch (e) {}
      d.dataset.ok = '1'; d.close(); d.remove(); done();
    });
    document.body.appendChild(d); d.showModal();
  }

  /* ---------- likes ---------- */
  function paintLike(b, it) {
    var on = !!state.liked[it.id], n = (counts[it.id] || {}).likes || 0;
    b.replaceChildren(ico(on ? 'ig-heart-fill' : 'ig-heart'));
    if (b.labelled) b.appendChild(h('span', { text: 'Like' }));
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', (on ? 'Unlike' : 'Like') + (n ? ', ' + n + ' likes' : ''));
    if (b.likesEl) { b.likesEl.textContent = n ? n + (n === 1 ? ' like' : ' likes') : ''; b.likesEl.hidden = !n; }
  }
  function like(it, b) {
    var on = !state.liked[it.id];
    if (on) state.liked[it.id] = it; else delete state.liked[it.id];
    save(); paintLike(b, it);
    if (!(dbReady && me && !me.banned)) return;
    if (it.cid) {
      var likes = it.table === 'stories' ? 'community_story_likes' : 'community_post_likes';
      q(on ? sb.from(likes).insert({ user_id: user.id, target: it.cid }) : sb.from(likes).delete().eq('user_id', user.id).eq('target', it.cid))
        .then(function () { var n = counts[it.id]; n.likes = Math.max(0, n.likes + (on ? 1 : -1)); paintLike(b, it); })
        .catch(function (e) { if (e.code !== '23505') fail(e); });
      return;
    }
    var c = counts[it.id] || (counts[it.id] = { likes: 0, comments: 0 });
    q(on ? sb.from('feed_likes').insert({ user_id: user.id, item: it.id }) : sb.from('feed_likes').delete().eq('user_id', user.id).eq('item', it.id))
      .then(function () { c.likes = Math.max(0, c.likes + (on ? 1 : -1)); paintLike(b, it); })
      .catch(function (e) { if (e.code !== '23505') fail(e); });
  }

  /* ---------- comments ---------- */
  function comments(it, button, closed) {
    var table = it.cid ? 'community_comments' : 'feed_comments', column = !it.cid ? 'item' : it.table === 'stories' ? 'story_id' : 'post_id', key = it.cid || it.id;
    var box = h('div', { 'class': 'fd-clist', 'aria-live': 'polite' });
    var d = h('dialog', { 'class': 'fd-sheet', 'aria-label': 'Comments' },
      h('header', {}, h('h2', { text: 'Comments' }), h('button', { type: 'button', 'class': 'fd-x', 'aria-label': 'Close', onclick: function () { d.close(); } }, ico('close'))), box);
    d.addEventListener('close', function () { d.remove(); if (closed) closed(); });
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    function note(a, b, c) { d.appendChild(h('p', { 'class': 'fd-note' }, a, b ? h('a', { href: b, text: c }) : null)); }
    function refresh() {
      var creator = it.cid && me && it.author.user_id === me.user_id;
      q(sb.from(table).select('id,body,hidden,created_at,author_id' + (it.cid ? ',pinned' : '') + ',author:community_profiles!' + table + '_author_id_fkey(display_name)').eq(column, key).order('created_at').limit(300)).then(function (rows) {
        rows.sort(function (a, b) { return !!b.pinned - !!a.pinned; });
        box.replaceChildren();
        if (!rows.length) box.appendChild(h('p', { 'class': 'fd-c', text: 'No comments yet. What do you make of it?' }));
        rows.forEach(function (r) {
          var own = me && r.author_id === me.user_id;
          function act(label, fn) { return h('button', { type: 'button', text: label, onclick: fn }); }
          box.appendChild(h('div', { 'class': 'fd-c' + (r.pinned ? ' pinned' : '') },
            r.pinned ? h('small', { 'class': 'fd-pinned', text: 'Pinned by the author' }) : null,
            h('b', { text: r.author ? r.author.display_name : 'Former member' }),
            h('small', { text: new Date(r.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + (r.hidden ? ' · hidden' : '') }),
            h('p', { text: r.body }),
            creator ? act(r.pinned ? 'Unpin' : 'Pin', function () { q(sb.rpc('community_pin_comment', { p_id: r.id, p_on: !r.pinned })).then(refresh).catch(fail); }) : null,
            own ? act('Delete', function () { if (confirm('Delete this comment?')) q(sb.from(table).delete().eq('id', r.id)).then(function () { bump(-1); refresh(); }).catch(fail); })
              : me ? act('Report', function () {
                q(it.cid ? sb.from('community_reports').insert({ reporter_id: user.id, target_type: 'comment', target_id: r.id, reason: 'Reported in Discover' })
                  : sb.from('feed_reports').insert({ reporter_id: user.id, comment_id: r.id })).then(function () { toast('Thank you. A moderator will look at it.'); })
                  .catch(function (e) { if (e.code === '23505') toast('You have already reported this.'); else fail(e); });
              }) : null,
            staff ? act(r.hidden ? 'Unhide' : 'Hide', function () { q(it.cid ? sb.rpc('community_moderate', { p_type: 'comment', p_id: r.id, p_hide: !r.hidden, p_reason: 'Hidden by an editor' }) : sb.rpc('feed_moderate', { p_id: r.id, p_hide: !r.hidden })).then(refresh).catch(fail); }) : null));
        });
      }).catch(fail);
    }
    function bump(n) { var c = counts[it.id] || (counts[it.id] = { likes: 0, comments: 0 }); c.comments = Math.max(0, c.comments + n); if (button.countEl) button.countEl.textContent = talkLabel(c.comments); }
    if (!dbReady) { box.appendChild(h('p', { 'class': 'fd-c', text: 'Comments are not available right now.' })); }
    else {
      refresh();
      if (!user) note('To comment, ', '../community/index.html#/login', 'sign in to the community');
      else if (!me) note('To comment, ', '../community/index.html#/join', 'join the community');
      else if (me.banned) note('Your account is blocked from writing.');
      else {
        var t = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'Add a thoughtful comment', 'aria-label': 'Your comment' });
        window.SparkFields.mention(t, sb);
        var send = h('button', { type: 'submit', 'class': 'fd-btn', text: 'Post' });
        d.appendChild(h('form', { 'class': 'fd-form', onsubmit: function (e) {
          e.preventDefault(); if (!t.value.trim()) return; send.disabled = true;
          var row = { author_id: user.id, body: t.value.trim() }; row[column] = key;
          q(sb.from(table).insert(row))
            .then(function () { t.value = ''; bump(1); refresh(); }).catch(fail).then(function () { send.disabled = false; });
        } }, t, send));
      }
    }
    document.body.appendChild(d); d.showModal();
  }

  /* ---------- suggestions: "this post is bad", "the picture doesn't match", ideas ---------- */
  var REASONS = { pic: 'The picture doesn\u2019t match', wrong: 'It looks wrong', dull: 'Not interesting', offensive: 'Offensive or not suitable', broken: 'Link or text is broken', idea: 'I have a suggestion' };
  function sheet(title, label) {
    var d = h('dialog', { 'class': 'fd-sheet', 'aria-label': label || title },
      h('header', {}, h('h2', { text: title }), h('button', { type: 'button', 'class': 'fd-x', 'aria-label': 'Close', onclick: function () { d.close(); } }, ico('close'))));
    d.addEventListener('close', function () { d.remove(); });
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });
    document.body.appendChild(d); d.showModal();
    return d;
  }
  /* what the reader reported changes on their own device straight away */
  function fixHere(it, reason) {
    if (reason === 'pic') state.nopic[it.id] = 1;
    else if (reason === 'wrong' || reason === 'offensive' || reason === 'dull') state.hidden[it.id] = 1;
    else return;
    if (reason === 'dull') state.taste[it.topic] = Math.max(0, (state.taste[it.topic] || 0) - 3);
    save();
    [].forEach.call(document.querySelectorAll('[data-id="' + it.id + '"]'), function (el) {
      if (reason === 'pic') { var m = el.querySelector('.fd-media'); if (m) m.remove(); el.classList.remove('pic'); }
      else el.remove();
    });
    if (list.querySelectorAll('.fd-card').length < 3) more();
  }
  function suggest(it, closed) {
    var d = sheet(it ? 'What should be better?' : 'Send us an idea');
    if (closed) d.addEventListener('close', closed);
    var reason = it ? '' : 'idea';
    var note = h('textarea', { rows: 3, maxlength: 500, 'aria-label': 'Details', placeholder: it ? 'Anything to add? (optional)' : 'A topic, a fact, a quote, a source\u2026' });
    var send = h('button', { type: 'submit', 'class': 'fd-btn', text: 'Send', disabled: !reason });
    var choices = !it ? null : h('div', { 'class': 'fd-reasons', role: 'group', 'aria-label': 'Reason' }, ...Object.keys(REASONS).map(function (k) {
      return h('button', { type: 'button', 'class': 'fd-btn ghost', 'aria-pressed': 'false', text: REASONS[k], onclick: function (e) {
        reason = k; send.disabled = false;
        [].forEach.call(choices.children, function (b) { b.setAttribute('aria-pressed', String(b === e.currentTarget)); });
      } });
    }));
    d.appendChild(h('form', { 'class': 'fd-suggest', onsubmit: function (e) {
      e.preventDefault();
      var text = note.value.trim();
      if (!reason || (!it && !text)) return toast('Please write your idea first.');
      send.disabled = true;
      var local = function () { d.close(); if (it) fixHere(it, reason); };
      if (!dbReady) { local(); toast(it && reason !== 'broken' && reason !== 'idea' ? 'Changed on this device.' : 'Suggestions cannot be sent right now.'); return; }
      q(sb.from('feed_feedback').insert({ item: it ? it.id : null, reason: reason, note: text, snippet: it ? (it.title || it.text || '').slice(0, 200) : '' }))
        .then(function () { local(); toast('Thank you. An editor will look at it.'); })
        .catch(function (err) { send.disabled = false; fail(err); });
    } }, choices, note, h('p', { 'class': 'fd-hint', text: 'Sent without your name. Please leave out personal details.' }), send));
  }
  /* ---------- progress: a level for every topic you explore ---------- */
  function progress() {
    var d = sheet('Your progress'), box = h('div', { 'class': 'fd-clist' }), day = today(); d.appendChild(box);
    box.appendChild(h('p', { 'class': 'fd-c', text: day.streak + '-day streak \u00b7 ' + day.count + ' discoveries today \u00b7 best quiz run ' + (day.best || 0) }));
    items.map(function (i) { return i.topic; }).filter(function (t, i, a) { return a.indexOf(t) === i; })
      .sort(function (a, b) { return (state.taste[b] || 0) - (state.taste[a] || 0); }).forEach(function (t) {
        var n = state.taste[t] || 0;
        box.appendChild(h('button', { type: 'button', 'class': 'fd-level', onclick: function () { d.close(); go('t/' + t); } }, ico(t),
          h('span', {}, h('b', { text: t }), h('span', { 'class': 'fd-goal' }, h('b', { style: 'width:' + (n % 10) * 10 + '%' }))),
          h('small', { text: 'Level ' + (Math.floor(n / 10) + 1) })));
      });
  }

  /* the first post that still reaches below the top of the screen */
  function current() {
    return [].find.call(list.querySelectorAll('.fd-card'), function (c) { return c.offsetTop + c.offsetHeight > list.scrollTop + 80; }) || null;
  }
  /* one unread post from anywhere, shown next */
  function surprise() {
    var pool = items.filter(function (i) { return !state.hidden[i.id] && state.viewed.indexOf(i.id) < 0; });
    if (!pool.length) return toast('You have seen everything for now.');
    var it = pool[Math.floor(Math.random() * pool.length)], here = current();
    var el = card(it);
    list.insertBefore(el, here ? here.nextSibling : null);
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function celebrate() {
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var box = h('div', { 'class': 'fd-confetti', 'aria-hidden': 'true' });
    for (var i = 0; i < 36; i++) box.appendChild(h('i', { style: 'left:' + (i * 2.8) + '%;animation-delay:' + (i % 7) * 0.08 + 's' }));
    document.body.appendChild(box); setTimeout(function () { box.remove(); }, 2400);
  }

  function share(it) {
    var text = (it.title ? it.title + '. ' : '') + it.text + (it.type === 'quote' ? ' (' + it.source + ')' : '');
    var url = it.url || location.href.split('#')[0];
    if (navigator.share) { navigator.share({ text: text, url: url }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(text + ' ' + url).then(function () { toast('Copied.'); }, function () { toast('Could not copy.'); });
  }

  /* ---------- following: topics (kept on this device, and in the account for members) and people ---------- */
  var TOPICS = ['science', 'space', 'nature', 'maths', 'technology', 'mind', 'history', 'philosophy', 'language', 'literature', 'art', 'economics'];
  function follows(key) {
    if (key.slice(0, 2) === 'u:') return !!people[key.slice(2)];
    var t = key.slice(2);
    return t === 'sparknews' ? state.topics.sparknews !== false : !!state.topics[t];   /* SparkNews itself is followed until you say otherwise */
  }
  function cap(t) { return t === 'sparknews' ? conf.site : t.charAt(0).toUpperCase() + t.slice(1); }
  function paintFollow(b) { var on = follows(b.dataset.follow); b.textContent = on ? 'Following' : 'Follow'; b.setAttribute('aria-pressed', on); }
  function follow(key) {
    var on = !follows(key), id = key.slice(2);
    if (key.slice(0, 2) === 'u:') {
      if (!me) return joinSheet('Follow people');
      if (on) people[id] = true; else delete people[id];
      q(on ? sb.from('community_follows').insert({ user_id: user.id, target: id }) : sb.from('community_follows').delete().eq('user_id', user.id).eq('target', id))
        .catch(function (e) { if (e.code !== '23505') fail(e); });
    } else {
      state.topics[id] = on; save();
      if (me && hasTopics && id !== 'sparknews') q(on ? sb.from('community_topic_follows').insert({ user_id: user.id, topic: id }) : sb.from('community_topic_follows').delete().eq('user_id', user.id).eq('topic', id))
        .catch(function (e) { if (e.code !== '23505') fail(e); });
    }
    [].forEach.call(document.querySelectorAll('[data-follow="' + key + '"]'), paintFollow);
    ringBar();
  }
  function followButton(key) {
    var b = h('button', { type: 'button', 'class': 'fd-follow', 'data-follow': key, onclick: function () { follow(key); } });
    paintFollow(b); return b;
  }
  function followSheet() {
    var d = sheet('Follow topics'), box = h('div', { 'class': 'fd-clist' }); d.appendChild(box);
    box.appendChild(h('p', { 'class': 'fd-c', text: 'Stories at the top come only from the topics and people you follow.' }));
    ['sparknews'].concat(TOPICS, ['oddities']).forEach(function (t) {
      box.appendChild(h('div', { 'class': 'fd-row2' }, ico(t === 'sparknews' ? 'spark' : t), h('span', { text: cap(t) }), followButton('t:' + t)));
    });
    Object.keys(people).forEach(function (uid) {
      var p = authors[uid]; if (p) box.appendChild(h('div', { 'class': 'fd-row2' }, avatar(p), h('span', { text: p.display_name }), followButton('u:' + uid)));
    });
  }

  /* ---------- community posts and stories ---------- */
  function ownPicture(u) { return typeof u === 'string' && u.indexOf(String(conf.url).replace(/\/+$/, '') + '/storage/v1/object/public/community/') === 0; }
  function avatar(p) {
    return p && ownPicture(p.avatar_url) ? h('img', { 'class': 'fd-av', src: p.avatar_url, alt: '' })
      : h('span', { 'class': 'fd-av', 'aria-hidden': 'true', text: String((p && p.display_name) || '?').charAt(0).toUpperCase() });
  }
  function plain(t) { return String(t || '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/^[#>\-] ?/gm, '').replace(/\*/g, '').replace(/\s+/g, ' ').trim(); }
  function asMember(r, table) {
    var story = table === 'stories', a = r.author || {}, first = !story && String(r.body || '').match(/!\[[^\]]*\]\((https:[^ )]+)\)/);
    var img = story ? r.image_url : r.cover_url || (first && first[1]) || '';
    var isMovie = function (u) { return /\.(mp4|webm|mov)$/i.test(u || ''); }, pics = [], alts = [], clip = '';
    if (story) { if (isMovie(img)) { clip = img; img = ''; } }
    else String(r.body || '').replace(/!\[([^\]]*)\]\((https:[^ )]+)\)/g, function (_, alt, u) { if (ownPicture(u)) { if (isMovie(u)) clip = u; else { pics.push(u); alts.push(alt); } } });
    var text = plain(story ? r.body : r.subtitle || r.body);
    var title = !story && r.title && r.title !== 'Photo' && text.indexOf(r.title) !== 0 ? r.title : '';
    var it = { id: (story ? 's' : 'm') + r.id.replace(/-/g, '').slice(0, 15), type: 'member', cid: r.id, table: table, topic: r.topic || 'community', title: title,
      text: text.length > 280 ? text.slice(0, 280).replace(/\s+\S*$/, '') + '\u2026' : text, img: ownPicture(img) ? img : '', author: a,
      source: a.handle ? '@' + a.handle : 'Member', url: story ? '' : '../community/index.html#/p/' + r.id, at: r.published_at || r.created_at };
    if (clip && ownPicture(clip)) it.video = clip;
    if (pics.length > 1) { it.slides = pics; it.alts = alts; }
    if (/\/card-[a-z0-9]+\.jpg$/.test(it.img)) {
      it.card = true;   /* the words are already part of the picture */
      if (story) it.alt = it.text; else if (title && alts[0] && alts[0].indexOf(title.slice(0, 20)) === 0) it.title = '';
    }
    if (a.user_id) authors[a.user_id] = a;
    it.pinned = r.pinned_at || '';
    if (window.SparkSound && window.SparkSound.valid(r.sound)) it.sound = r.sound;
    counts[it.id] = { likes: r.like_count || 0, comments: r.comment_count || 0 };
    return it;
  }
  var WHO = '(user_id,handle,display_name,avatar_url)';
  var PROFILE = 'user_id,handle,display_name,avatar_url,bio,banner_url,link,accent,follower_count';   /* other columns are not readable */
  function has(table, column) { return sb.from(table).select(column).limit(1).then(function (r) { return !r.error; }); }
  function loadCommunity() {
    if (!conf.community) return Promise.resolve();
    function rows(query, done) { return query.then(function (r) { if (!r.error) done(r.data || []); }, function () {}); }
    var jobs = [
      rows(sb.from('community_posts').select('*, author:community_profiles!community_posts_author_id_fkey' + WHO).eq('status', 'published').eq('hidden', false).order('published_at', { ascending: false }).limit(100),
        function (list) { memberPosts = list.map(function (r) { return asMember(r, 'posts'); }); }),
      rows(sb.from('community_stories').select('*, author:community_profiles!community_stories_author_id_fkey' + WHO).gt('expires_at', new Date().toISOString()).eq('hidden', false).order('created_at').limit(200),
        function (list) { memberStories = list.map(function (r) { return asMember(r, 'stories'); }); }),
      has('community_posts', 'topic').then(function (ok) { hasTopics = ok; }),
      has('community_posts', 'kind').then(function (ok) { hasKinds = ok; })
    ];
    if (me) jobs.push(
      rows(sb.from('community_follows').select('target,who:community_profiles!community_follows_target_fkey' + WHO), function (list) { list.forEach(function (r) { people[r.target] = true; if (r.who) authors[r.target] = r.who; }); }),
      rows(sb.from('community_topic_follows').select('topic'), function (list) { list.forEach(function (r) { state.topics[r.topic] = true; }); save(); }));
    return Promise.all(jobs).then(function () {
      /* a copy of the public member posts, so they can still be read without a connection */
      try { if (memberPosts.length) localStorage.setItem('sn-feed-members', JSON.stringify(memberPosts.slice(0, 40).map(function (i) { return [i, counts[i.id]]; }))); } catch (e) {}
      if (!me) return;
      var byPost = {}; memberPosts.forEach(function (i) { byPost[i.cid] = i; });
      return Promise.all([['community_post_likes', state.liked], ['community_saves', state.saved]].map(function (t) {
        return rows(sb.from(t[0]).select('target'), function (list) { list.forEach(function (r) { var i = byPost[r.target]; if (i) t[1][i.id] = i; }); });
      })).then(save);
    });
  }
  function joinSheet(why) {
    var d = sheet(why), out = !user;
    d.appendChild(h('div', { 'class': 'fd-suggest' },
      h('p', { text: out ? 'Make an account or log in to do this.' : 'Finish joining the community (age 14 and over), then come back here.' }),
      out ? h('button', { type: 'button', 'class': 'fd-btn', text: 'Sign up', onclick: function () { d.close(); authSheet(true); } }) : h('a', { 'class': 'fd-btn', href: '../community/index.html#/join', text: 'Join the community' }),
      out ? h('button', { type: 'button', 'class': 'fd-btn ghost', text: 'Log in', onclick: function () { d.close(); authSheet(false); } }) : null,
      canPost && why === 'Create' ? h('button', { type: 'button', 'class': 'fd-btn ghost', text: 'Send an anonymous post instead', onclick: function () { d.close(); composeAnon(); } }) : null));
  }
  /* the editor is loaded the first time somebody creates something */
  var composerReady;
  function compose(start) {
    if (!me || me.banned) return me ? toast('Your account is blocked from writing.') : joinSheet('Create');
    composerReady = composerReady || new Promise(function (ok, no) {
      var mine = document.querySelector('script[src*="feed.js"]');
      var tag = h('script', { src: mine ? mine.getAttribute('src').replace('feed.js', 'composer.js') : '../assets/composer.js' });
      tag.onload = ok; tag.onerror = function () { composerReady = null; tag.remove(); no(new Error('The editor could not load. Please try again.')); };
      document.head.appendChild(tag);
    });
    composerReady.then(function () {
      window.SparkComposer.open({ h: h, ico: ico, q: q, sb: sb, user: user, toast: toast, fail: fail, cap: cap, TOPICS: TOPICS, hasTopics: hasTopics, hasKinds: hasKinds, who: WHO, home: home,
        done: function (row, table) {
          var it = asMember(row, table); byId[it.id] = it;
          if (table === 'stories') { memberStories.push(it); ringBar(); } else items.unshift(it);
        } }, start);
    }).catch(fail);
  }
  /* several pictures side by side, swiped like a slide show */
  function carousel(list_, alts) {
    var track = h('div', { 'class': 'fd-track', tabindex: '0', 'aria-label': 'Slides, swipe to see more' }, ...list_.map(function (u, i) { return h('img', { src: u, alt: alts[i] || 'Slide ' + (i + 1), loading: 'lazy' }); }));
    var first = track.firstChild;
    first.addEventListener('load', function () { if (first.naturalWidth) track.style.aspectRatio = String(Math.max(0.8, Math.min(1.91, first.naturalWidth / first.naturalHeight))); });
    var count = h('span', { 'class': 'fd-count', text: '1/' + list_.length });
    var dots = h('div', { 'class': 'fd-dots', 'aria-hidden': 'true' }, ...list_.map(function (_, i) { return h('i', { 'class': i ? '' : 'on' }); }));
    function now() { return Math.round(track.scrollLeft / (track.clientWidth || 1)); }
    track.addEventListener('scroll', function () {
      var n = now(); count.textContent = (n + 1) + '/' + list_.length;
      [].forEach.call(dots.children, function (d, i) { d.className = i === n ? 'on' : ''; });
    }, { passive: true });
    function arrow(cls, step, label) { return h('button', { type: 'button', 'class': 'fd-arrow ' + cls, 'aria-label': label, text: step < 0 ? '\u2039' : '\u203a', onclick: function () { track.scrollTo({ left: (now() + step) * track.clientWidth, behavior: 'smooth' }); } }); }
    return h('div', {}, h('div', { 'class': 'fd-slides' }, track, count, arrow('prev', -1, 'Previous slide'), arrow('next', 1, 'Next slide')), dots);
  }
  /* videos in the posts start silently when they are on screen */
  var videoWatch = window.IntersectionObserver ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { var p = e.target.play(); if (p) p.catch(function () {}); } else e.target.pause(); });
  }, { threshold: 0.6 }) : null;
  function movie(it) {
    var v = h('video', { src: it.video, poster: it.img || null, loop: true, playsinline: true, preload: 'none', controls: !videoWatch });
    v.muted = true; if (videoWatch) videoWatch.observe(v);
    var sound = h('button', { type: 'button', 'class': 'fd-sound', text: 'Sound off', onclick: function () { v.muted = !v.muted; sound.textContent = v.muted ? 'Sound off' : 'Sound on'; if (v.paused) v.play().catch(function () {}); } });
    return h('div', { 'class': 'fd-vid' }, v, sound);
  }
  /* report, or for the author and editors remove, something a member shared */
  function reportMember(it, closed) {
    var type = it.table === 'stories' ? 'story' : 'post';
    if (!me) { if (closed) closed(); return joinSheet('Report this ' + type); }
    var d = sheet('This ' + type), box = h('div', { 'class': 'fd-suggest' }); d.appendChild(box);
    if (closed) d.addEventListener('close', closed);
    function gone(message) {
      d.close(); toast(message);
      items = items.filter(function (x) { return x.id !== it.id; }); memberStories = memberStories.filter(function (x) { return x.id !== it.id; });
      [].forEach.call(document.querySelectorAll('.fd-card[data-id="' + it.id + '"]'), function (el) { el.remove(); }); ringBar();
    }
    if (it.author.user_id === me.user_id && type === 'post') box.appendChild(h('button', { type: 'button', 'class': 'fd-btn ghost', text: it.pinned ? 'Unpin from my profile' : 'Pin to my profile', onclick: function () {
      q(sb.rpc('community_pin_post', { p_id: it.cid, p_on: !it.pinned })).then(function () { d.close(); it.pinned = it.pinned ? '' : new Date().toISOString(); toast(it.pinned ? 'Pinned to your profile.' : 'Unpinned.'); if (route) show(); }).catch(fail);
    } }));
    if (it.author.user_id === me.user_id) box.appendChild(h('button', { type: 'button', 'class': 'fd-btn', text: 'Delete my ' + type, onclick: function () {
      if (confirm('Delete this ' + type + '?')) q(sb.from('community_' + it.table).delete().eq('id', it.cid)).then(function () { gone('Deleted.'); }).catch(fail);
    } }));
    else ['Spam or advertising', 'Unkind or harassing', 'False or misleading', 'Not suitable'].forEach(function (why) {
      box.appendChild(h('button', { type: 'button', 'class': 'fd-btn ghost', text: why, onclick: function () {
        q(sb.from('community_reports').insert({ reporter_id: user.id, target_type: type, target_id: it.cid, reason: why }))
          .then(function () { d.close(); toast('Thank you. An editor will look at it.'); })
          .catch(function (e) { if (e.code === '23505') { d.close(); toast('You have already reported this.'); } else fail(e); });
      } }));
    });
    if (staff) box.appendChild(h('button', { type: 'button', 'class': 'fd-btn', text: 'Editor: remove it now', onclick: function () {
      q(sb.rpc('community_moderate', { p_type: type, p_id: it.cid, p_hide: true, p_reason: 'Not in line with the community guidelines' })).then(function () { gone('Removed.'); }).catch(fail);
    } }));
  }

  /* ---------- cards ---------- */
  function safe(u) { return typeof u === 'string' && /^(https:\/\/|\.\.\/)/.test(u); }
  function talkLabel(n) { return n ? (n === 1 ? 'View 1 comment' : 'View all ' + n + ' comments') : 'Add a comment\u2026'; }
  function iconButton(icon, label, fn, act) { return h('button', { type: 'button', 'class': 'fd-act', 'data-act': act || icon, 'aria-label': label, title: label, onclick: fn }, ico(icon)); }
  function paintSave(b, it) {
    var on = !!state.saved[it.id];
    b.replaceChildren(ico(on ? 'ig-save-fill' : 'ig-save'));
    b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Remove from saved' : 'Save');
  }
  /* a post with no picture of its subject gets a designed card: a flat colour, the topic's sign and, when there is one, its big number */
  function figure(t) {
    var m = String(t || '').match(/\d[\d,.]*(?:\s?(?:%|per cent|million|billion|trillion|years|kilometres|km|metres|minutes|seconds|days|hearts)\b|%)?/);
    return m && m[0].length <= 16 ? m[0].replace(/[,.]$/, '') : '';
  }
  function poster(it, words) {
    var look = parseInt(String(it.id).slice(0, 2), 16) % 4 || 0, big = it.type === 'fact' ? figure(it.text) : '';
    var mark = ico(it.topic); mark.className += ' fd-mark';
    return h('div', { 'class': 'fd-board look' + look }, mark,
      it.type === 'quote' ? h('span', { 'class': 'fd-big', 'aria-hidden': 'true', text: '\u201c' }) : big ? h('span', { 'class': 'fd-big', 'aria-hidden': 'true', text: big }) : null,
      it.title ? h('h2', { 'class': 'fd-title', text: it.title }) : words);
  }
  /* a saved post stays readable offline: its picture, and for our own articles the whole page */
  function keepCopy(it, on) {
    var page = it.ours && /^\.\.?\//.test(it.url || '') ? it.url : '';
    if (page) {
      try {
        var path = new URL(page, location.href).pathname, list_ = JSON.parse(localStorage.getItem('spark-saved') || '[]').filter(function (x) { return x.u !== path; });
        if (on) list_.unshift({ u: path, t: it.title || it.text });
        localStorage.setItem('spark-saved', JSON.stringify(list_.slice(0, 60)));
      } catch (e) {}
    }
    if (!window.SparkKeep) return;
    [page, it.img].concat(it.slides || []).filter(Boolean).forEach(function (u) {
      if (on) window.SparkKeep.save(u).then(function (ok) { if (ok && u === page) toast('The article is saved on this device.'); });
      else window.SparkKeep.drop(u);
    });
  }
  function card(it) {
    var liked = h('button', { type: 'button', 'class': 'fd-act', 'data-act': 'like' });
    liked.likesEl = h('p', { 'class': 'fd-likes' });
    paintLike(liked, it); liked.addEventListener('click', function () { like(it, liked); });
    var more = h('button', { type: 'button', 'class': 'fd-talk' }, talkLabel((counts[it.id] || {}).comments));
    var talk = iconButton('ig-comment', 'Comment', function () { comments(it, talk); }, 'comment');
    talk.countEl = more; more.addEventListener('click', function () { comments(it, talk); });
    var keep = iconButton('ig-save', 'Save', function () {
      if (state.saved[it.id]) delete state.saved[it.id]; else { state.saved[it.id] = it; toast('Saved. Find it under \u201cSaved\u201d.'); }
      keepCopy(it, !!state.saved[it.id]);
      save(); paintSave(keep, it);
      if (it.cid && me) q(state.saved[it.id] ? sb.from('community_saves').insert({ user_id: user.id, target: it.cid }) : sb.from('community_saves').delete().eq('user_id', user.id).eq('target', it.cid)).catch(function () {});
    }, 'save');
    keep.classList.add('end'); paintSave(keep, it);
    var media = it.video ? movie(it) : it.slides ? carousel(it.slides, it.alts) : picture(it);
    var words = it.text ? h('p', { 'class': 'fd-text', text: it.type === 'quote' ? '\u201c' + it.text + '\u201d' : it.text }) : null;
    var board = media ? null : poster(it, words);
    if (media && words && it.cid) words.prepend(h('b', { 'class': 'fd-by', text: it.author.handle || it.author.display_name || 'member' }), ' ');
    var inner = h('div', { 'class': 'fd-inner' }, liked.likesEl,
      it.sound ? window.SparkSound.chip(it.sound) : null,
      media && it.title ? h('h2', { 'class': 'fd-title', text: it.title }) : null,
      media || it.title ? words : null,
      it.cid && it.url ? h('a', { 'class': 'fd-go', href: it.url }, 'Open post') : null,
      it.cid ? null : h('p', { 'class': 'fd-source' }, it.type === 'quote' ? it.source : it.type === 'fact' && safe(it.url)
        ? h('a', { href: it.url, target: '_blank', rel: 'noopener noreferrer', text: 'Read more: ' + it.source }) : it.source),
      it.type === 'read' && safe(it.url) ? h('a', { 'class': 'fd-go', href: it.url, target: it.url.charAt(0) === '.' ? '_self' : '_blank', rel: 'noopener noreferrer' }, it.ours ? 'Read the article' : 'Read it', ico('external')) : null,
      more);
    var mine = it.cid && me && it.author.user_id === me.user_id;
    var target = it.cid ? it.author.user_id && 'u/' + it.author.user_id : it.type === 'post' ? '' : 't/' + (it.ours ? 'sparknews' : it.topic);
    var head = h('header', { 'class': 'fd-head', onclick: function (e) { if (target && e.target.closest('.fd-who, .fd-ava, .fd-av')) go(target); } },
      it.cid ? avatar(it.author) : h('span', { 'class': 'fd-ava' }, ico(it.ours ? 'spark' : it.topic)),
      h('span', { 'class': 'fd-who' }, h('b', { text: it.cid ? it.author.display_name || 'Member' : it.ours ? conf.site : KINDS[it.type] }),
        h('small', { text: it.cid ? it.source + (it.topic === 'community' ? '' : ' \u00b7 ' + it.topic) : it.topic })),
      it.cid ? (mine || !it.author.user_id ? null : followButton('u:' + it.author.user_id)) : it.type === 'post' ? null : followButton('t:' + (it.ours ? 'sparknews' : it.topic)),
      iconButton('more', 'Report a problem or suggest a change', function () { if (it.cid) reportMember(it); else suggest(it); }, 'more'));
    var el = h('article', { 'class': 'fd-card ' + it.type + (media ? ' pic' : ''), 'data-id': it.id }, head, media || board,
      h('div', { 'class': 'fd-acts' }, liked, talk, iconButton('ig-send', 'Share', function () { share(it); }, 'share'), keep), inner);
    el.addEventListener('dblclick', function (e) {
      if (e.target.closest('a, button')) return;
      if (!state.liked[it.id]) like(it, liked);
      var pop = h('span', { 'class': 'fd-pop', 'aria-hidden': 'true' }, ico('ig-heart-fill'));
      el.appendChild(pop); setTimeout(function () { pop.remove(); }, 800);
    });
    if (watcher) watcher.observe(el);
    return el;
  }
  function picture(it) {
    if (!it.img || state.nopic[it.id] || !/^(https:\/\/|\.\.\/images\/|img\/[0-9a-f]+\.jpg$)/.test(it.img)) return null;
    var img = h('img', { src: it.img, alt: '', loading: 'lazy', decoding: 'async' });
    var fig = h('figure', { 'class': 'fd-media' }, img, it.credit ? h('figcaption', { text: it.credit }) : null);
    img.addEventListener('error', function () { fig.closest('.fd-card, .fd-slide').classList.remove('pic'); fig.remove(); });
    img.addEventListener('load', function () {
      if (it.cid && fig.closest('.fd-card') && img.naturalWidth) fig.style.aspectRatio = String(Math.max(0.8, Math.min(1.91, img.naturalWidth / img.naturalHeight)));
      img.classList.add('on');   /* very wide or tall pictures (maps, portraits) are shown whole */
      var r = (img.naturalWidth / img.naturalHeight) / ((fig.clientWidth || 1) / (fig.clientHeight || 1));
      if (r > 1.9 || r < 0.55) img.style.objectFit = 'contain';
    });
    return fig;
  }

  /* ---------- auto curation: what you stop to read shapes "For you", and seen things move back ---------- */
  function seen(it) {
    if (state.viewed.indexOf(it.id) >= 0) return;
    state.viewed.push(it.id); if (state.viewed.length > 1500) state.viewed.shift();
    state.taste[it.topic] = (state.taste[it.topic] || 0) + 1;
    var d = today();
    d.count += 1;
    if (d.count === 1) { d.streak = d.last === dayKey(-1) ? d.streak + 1 : 1; d.last = dayKey(0); }
    save(); paintDay();
    if (d.count === GOAL) { toast('Daily goal reached: ' + GOAL + ' discoveries.'); celebrate(); }
    if (d.count % 30 === 0) pause(d.count);
  }
  function dayKey(off) { var t = new Date(); t.setDate(t.getDate() + off); return t.toLocaleDateString('sv-SE'); }
  function today() {
    var d = state.day || (state.day = { date: '', last: '', streak: 0, count: 0, right: 0, asked: 0 });
    if (d.date !== dayKey(0)) { d.date = dayKey(0); d.count = 0; if (d.last !== dayKey(-1) && d.last !== d.date) d.streak = 0; }
    return d;
  }
  function paintDay() {
    var d = today();
    goal.textContent = Math.min(d.count, GOAL) + '/' + GOAL;
    meter.replaceChildren(
      h('span', { 'class': 'fd-goal', role: 'progressbar', 'aria-label': 'Daily goal', 'aria-valuemin': '0', 'aria-valuemax': String(GOAL), 'aria-valuenow': String(Math.min(d.count, GOAL)) },
        h('b', { style: 'width:' + Math.min(100, d.count / GOAL * 100) + '%' })));
  }
  /* a natural place to stop: said once every 30 new cards, never blocking */
  function pause(n) {
    var here = current();
    var el = h('article', { 'class': 'fd-card fact' }, h('div', { 'class': 'fd-inner' },
      h('h2', { 'class': 'fd-title', text: n + ' discoveries today' }),
      h('p', { 'class': 'fd-text', text: 'That is a good haul. A break helps it stick.' }),
      h('a', { 'class': 'fd-go', href: '../index.html', text: 'Back to the news' }),
      h('p', { 'class': 'fd-source', text: 'Or scroll on to keep exploring.' })));
    list.insertBefore(el, here ? here.nextSibling : null);
  }

  /* ---------- "Who said it?" cards ---------- */
  function who(s) { return s.replace(/^(Often attributed to|Attributed to|Paraphrase of) /, '').split(/[,;]/)[0]; }
  function quiz(n) {
    var quotes = items.filter(function (i) { return i.type === 'quote'; });
    var names = quotes.map(function (i) { return who(i.source); }).filter(function (x, i, a) { return a.indexOf(x) === i; });
    if (names.length < 3) return null;
    var day = Math.floor(Date.now() / 864e5), it = quotes[(day + n * 7) % quotes.length], right = who(it.source);
    var wrong = names.filter(function (x) { return x !== right; }), at = (day + n * 3) % wrong.length;
    var opts = [wrong[at], wrong[(at + 1) % wrong.length]]; opts.splice((day + n) % 3, 0, right);
    var note = h('p', { 'class': 'fd-source', 'aria-live': 'polite', text: 'Pick one.' });
    var buttons = opts.map(function (name) {
      return h('button', { type: 'button', 'class': 'fd-opt', text: name, onclick: function (e) {
        var d = today(), ok = name === right;
        d.asked += 1; if (ok) d.right += 1; d.run = ok ? (d.run || 0) + 1 : 0; d.best = Math.max(d.best || 0, d.run); save(); paintDay();
        if (ok && d.run % 3 === 0) celebrate();
        buttons.forEach(function (b) { b.disabled = true; if (b.textContent === right) b.classList.add('right'); });
        if (!ok) e.currentTarget.classList.add('wrong');
        note.textContent = (ok ? (d.run > 1 ? 'Correct, ' + d.run + ' in a row. ' : 'Correct. ') : 'Not this time. ') + it.source + '.';
      } });
    });
    return h('article', { 'class': 'fd-card quote fd-quiz' }, h('div', { 'class': 'fd-inner' },
      h('div', { 'class': 'fd-kind' }, h('span', { 'class': 'fd-tile' }, ico('quote')), h('span', {}, h('b', { text: 'Who said it?' }), h('small', { text: 'Quick quiz' }))),
      h('p', { 'class': 'fd-text', text: '\u201c' + it.text + '\u201d' }), h('div', { 'class': 'fd-opts' }, ...buttons), note));
  }

  function watch() {
    if (!window.IntersectionObserver) return;
    var timers = new Map();
    watcher = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        clearTimeout(timers.get(e.target));
        if (e.isIntersecting) timers.set(e.target, setTimeout(function () { var it = byId[e.target.dataset.id]; if (it) seen(it); }, 3000));
      });
    }, { root: list, threshold: 0.5 });
  }

  /* ---------- stories: one per topic per day ---------- */
  function storyList() {
    var out = [], byPerson = {};
    memberStories.forEach(function (i) { var u = i.author.user_id; (byPerson[u] = byPerson[u] || []).push(i); });
    Object.keys(byPerson).forEach(function (u) {
      var own = me && u === me.user_id;
      if (own || people[u]) out.push({ key: 'u:' + u, person: byPerson[u][0].author, name: own ? 'Your story' : byPerson[u][0].author.display_name, ids: byPerson[u].map(function (i) { return i.id; }) });
    });
    TOPICS.concat('oddities').forEach(function (t) {
      if (!follows('t:' + t)) return;
      var daily = stories.topics.filter(function (s) { return s.topic === t; })[0];
      var shared = memberStories.filter(function (i) { return i.topic === t && !people[i.author.user_id]; }).map(function (i) { return i.id; });
      var ids = shared.concat(daily ? daily.ids : []);
      if (ids.length) out.push({ key: 't:' + t, topic: t, name: cap(t), ids: ids, cover: daily ? daily.cover : '' });
    });
    out.forEach(function (s) { s.stamp = s.ids.join(); });
    /* people before topics, and unseen first within each */
    return out.sort(function (a, b) { return (!a.person - !b.person) || ((state.story[a.key] === a.stamp) - (state.story[b.key] === b.stamp)); });
  }
  function ringBar() {
    if (!bar) return;
    var order = storyList();
    function ring(label, face, cls, fn, aria) {
      return h('button', { type: 'button', 'class': 'fd-ring' + cls, 'aria-label': aria || label, onclick: fn }, h('span', { 'class': 'fd-face' }, face), h('small', { text: label }));
    }
    var kids = order.map(function (s, n) {
      var done = state.story[s.key] === s.stamp;
      var face = s.person ? avatar(s.person) : s.cover ? h('img', { src: s.cover, alt: '' }) : ico(s.topic === 'sparknews' ? 'spark' : s.topic);
      return ring(s.name, face, done ? ' done' : '', function () { play(order, n); }, s.name + ' story' + (done ? ', seen' : ''));
    });
    if (conf.community && dbReady) kids.unshift(ring('Add story', ico('ig-plus'), ' done add', function () { compose('story'); }));
    kids.push(ring('Follow topics', ico('ig-plus'), ' done add', followSheet));
    bar.replaceChildren.apply(bar, kids);
  }
  function play(order, at) {
    var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var n = 0, done = 0, paused = false, held = false, raf = 0, last = 0, slides = [];
    var stage = h('div', { 'class': 'fd-stage' }), chrome = h('div', { 'class': 'fd-chrome' }), foot = h('div', { 'class': 'fd-sfoot' });
    var d = h('dialog', { 'class': 'fd-story', 'aria-label': 'Story', tabindex: '-1' }, stage, chrome, foot);
    function close() { d.close(); }
    d.addEventListener('close', function () { if (window.SparkSound) window.SparkSound.stop(); });
    function open(t, how) {
      at = t; n = 0;
      slides = order[at].ids.map(function (id) { return byId[id]; }).filter(function (i) { return i && !state.hidden[i.id]; });
      show(how);
    }
    function topicStep(k) { if (order[at + k]) open(at + k, k > 0 ? 'next' : 'prev'); else if (k > 0) close(); else show(); }
    function step(k) {
      if (n + k >= slides.length) topicStep(1);
      else if (n + k < 0) topicStep(-1);
      else { n += k; show('fade'); }
    }
    function heart(it, button) {
      if (!state.liked[it.id]) like(it, button);
      var pop = h('span', { 'class': 'fd-pop', 'aria-hidden': 'true' }, ico('ig-heart-fill'));
      d.appendChild(pop); setTimeout(function () { pop.remove(); }, 800);
    }
    function show(how) {
      var it = slides[n], s = order[at]; done = 0;
      if (!it) return close();
      seen(it);
      if (n === slides.length - 1) { state.story[s.key] = s.stamp; save(); }
      [slides[n + 1], byId[(order[at + 1] || { ids: [] }).ids[0]]].forEach(function (x) { if (x && x.img) new Image().src = x.img; });
      var name = s.name;
      var media = picture(it);
      var deco = media ? null : ico(it.topic); if (deco) deco.className += ' fd-mark';
      var clip = it.video ? h('video', { src: it.video, playsinline: true, loop: true }) : null;
      if (clip) { media = clip; deco = null; var p = clip.play(); if (p) p.catch(function () { clip.muted = true; clip.play().catch(function () {}); }); }
      var slide = h('div', { 'class': 'fd-slide ' + it.type + (it.card ? ' card' : '') + (media ? ' pic' : ' look' + (parseInt(String(it.id).slice(0, 2), 16) % 4 || 0)) + ' in-' + (how || 'fade') }, media || deco,
        h('div', { 'class': 'fd-caption' },
          h('span', { 'class': 'fd-sticker' }, ico(it.topic), it.ours ? conf.site : it.cid ? it.author.display_name : KINDS[it.type]),
          it.title ? h('h2', { 'class': 'fd-title', text: it.title }) : null,
          it.text ? h('p', { 'class': 'fd-text', text: it.type === 'quote' ? '\u201c' + it.text + '\u201d' : it.text }) : null,
          h('p', { 'class': 'fd-source', text: it.source }),
          it.sound ? window.SparkSound.chip(it.sound, true) : null));
      if (window.SparkSound) window.SparkSound.stop();
      stage.replaceChildren(slide);
      chrome.replaceChildren(
        h('div', { 'class': 'fd-bars' }, ...slides.map(function (_, i) { return h('i', {}, h('b', { style: 'transform:scaleX(' + (i < n ? 1 : 0) + ')' })); })),
        h('header', {}, s.person ? avatar(s.person) : h('span', { 'class': 'fd-tile' }, ico(s.topic === 'sparknews' ? 'spark' : s.topic)),
          h('span', {}, h('b', { text: name }), h('small', { text: 'Today \u00b7 ' + (n + 1) + ' of ' + slides.length })),
          h('button', { type: 'button', 'class': 'fd-x', 'aria-label': paused ? 'Play' : 'Pause', onclick: function (e) { paused = !paused; e.currentTarget.replaceChildren(ico(paused ? 'next' : 'pause')); e.currentTarget.setAttribute('aria-label', paused ? 'Play' : 'Pause'); } }, ico(paused ? 'next' : 'pause')),
          h('button', { type: 'button', 'class': 'fd-x', 'aria-label': 'Close', onclick: close }, ico('close'))));
      var liked = h('button', { type: 'button', 'class': 'fd-round' }); paintLike(liked, it); liked.addEventListener('click', function () { like(it, liked); });
      function round(icon, label, fn) { return h('button', { type: 'button', 'class': 'fd-round', 'aria-label': label, title: label, onclick: fn }, ico(icon)); }
      function hold() { paused = true; }
      function go() { paused = false; }
      var talk = h('button', { type: 'button', 'class': 'fd-reply', onclick: function () { hold(); comments(it, talk, go); } }, 'Add a comment\u2026');
      foot.replaceChildren(
        safe(it.url) ? h('a', { 'class': 'fd-open', href: it.url, target: it.url.charAt(0) === '.' ? '_self' : '_blank', rel: 'noopener noreferrer', onclick: hold }, it.ours ? 'Read the article' : 'Read more', ico('external')) : '',
        talk, liked, round('ig-send', 'Share', function () { share(it); }), round('more', 'More', function () { hold(); if (it.cid) reportMember(it, go); else suggest(it, go); }),
        s.person ? '' : round(s.topic === 'sparknews' ? 'spark' : s.topic, 'See all in the feed', function () {
          close();
          go('t/' + s.topic);
        }));
      /* tap: left third goes back, the rest forward. Hold: pause. Swipe: change topic or close. */
      var x = 0, y = 0, t = 0, lastTap = 0, tapTimer;
      slide.addEventListener('pointerdown', function (e) { x = e.clientX; y = e.clientY; t = Date.now(); held = true; slide.setPointerCapture(e.pointerId); setTimeout(function () { if (held && Date.now() - t >= 250) d.classList.add('held'); }, 260); });
      slide.addEventListener('pointermove', function (e) {
        if (!held) return;
        var dx = e.clientX - x, dy = e.clientY - y;
        slide.style.transform = dy > 20 && dy > Math.abs(dx) ? 'translateY(' + dy + 'px) scale(' + Math.max(0.85, 1 - dy / 1500) + ')' : Math.abs(dx) > 20 ? 'translateX(' + dx + 'px)' : '';
      });
      function release() { held = false; d.classList.remove('held'); slide.style.transform = ''; }
      slide.addEventListener('pointercancel', release);
      slide.addEventListener('pointerup', function (e) {
        var dx = e.clientX - x, dy = e.clientY - y, ms = Date.now() - t; release();
        if (dy > 110 && dy > Math.abs(dx)) return close();
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy)) return topicStep(dx < 0 ? 1 : -1);
        if (ms > 300 || Math.abs(dx) > 12 || Math.abs(dy) > 12) return;
        var r = slide.getBoundingClientRect(), where = (e.clientX - r.left) / r.width;
        if (tapTimer && Date.now() - lastTap < 280) { clearTimeout(tapTimer); tapTimer = 0; return heart(it, liked); }   /* double tap likes */
        lastTap = Date.now();
        tapTimer = setTimeout(function () { tapTimer = 0; if (slide.isConnected) step(where < 0.3 ? -1 : 1); }, 280);
      });
    }
    function tick(now) {
      raf = requestAnimationFrame(tick);
      var dt = Math.min(100, now - (last || now)); last = now;
      var it = slides[n], clip = stage.querySelector('video');
      var stop = !it || paused || held || document.hidden || document.querySelector('.fd-sheet');
      if (clip) { if (stop) clip.pause(); else if (clip.paused) clip.play().catch(function () {}); }
      if (still || stop) return;
      done += dt;
      var need = clip && clip.duration ? clip.duration * 1000 : 5000 + 35 * (it.text || '').length, fill = chrome.querySelectorAll('.fd-bars b')[n];
      if (fill) fill.style.transform = 'scaleX(' + Math.min(1, done / need) + ')';
      if (done >= need) step(1);
    }
    d.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1);
      else if (e.key === 'ArrowDown') topicStep(1); else if (e.key === 'ArrowUp') topicStep(-1);
      else if (e.key === ' ' && e.target === d) { e.preventDefault(); paused = !paused; }
    });
    d.addEventListener('close', function () { cancelAnimationFrame(raf); d.remove(); ringBar(); });
    document.body.appendChild(d); d.showModal(); d.focus(); open(at, 'open'); raf = requestAnimationFrame(tick);
  }

  /* ---------- reader posts: anonymous, and shown only after an editor approves them ---------- */
  function asItem(p) {
    return { id: p.item, type: 'post', kind: p.kind, topic: p.topic, title: '', text: p.body, url: '',
      source: 'Anonymous reader' + (p.source ? ' \u00b7 source: ' + p.source : ''), at: p.created_at };
  }
  function composeAnon() {
    var d = sheet('Share something', 'Write an anonymous post');
    if (!canPost) { d.appendChild(h('p', { 'class': 'fd-c', text: 'Posting is not available right now.' })); return; }
    var kind = h('select', { 'aria-label': 'Kind' }, ...[['thought', 'A thought'], ['fact', 'A fact'], ['quote', 'A quote']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    var about = h('select', { 'aria-label': 'Topic' }, ...TOPICS.map(function (t) { return h('option', { value: t, text: t.charAt(0).toUpperCase() + t.slice(1) }); }));
    var body = h('textarea', { rows: 5, minlength: 10, maxlength: 400, required: true, 'aria-label': 'Your post', placeholder: 'What did you discover?' });
    var src = h('input', { type: 'text', maxlength: 120, 'aria-label': 'Source', placeholder: 'Who said it or where it is from (optional)' });
    var count = h('small', { 'class': 'fd-hint', text: '0 / 400' }), send = h('button', { type: 'submit', 'class': 'fd-btn', text: 'Send to the editors' });
    body.addEventListener('input', function () { count.textContent = body.value.length + ' / 400'; });
    d.appendChild(h('form', { 'class': 'fd-suggest', onsubmit: function (e) {
      e.preventDefault();
      var text = body.value.trim(), from = src.value.trim();
      if (text.length < 10) return toast('Please write at least 10 characters.');
      if (/(https?:\/\/|www\.)/i.test(text + ' ' + from)) return toast('Links are not allowed in posts.');
      send.disabled = true;
      q(sb.from('feed_posts').insert({ kind: kind.value, topic: about.value, body: text, source: from }))
        .then(function () { d.close(); toast('Sent. It appears once an editor approves it.'); })
        .catch(function (err) { send.disabled = false; fail(err); });
    } }, h('div', { 'class': 'fd-two' }, kind, about), body, count, src,
      h('p', { 'class': 'fd-hint' }, 'Posted without your name, after an editor has checked it. No names or personal details, please. By sending you accept the ',
        h('a', { href: '../community/rules.html', target: '_blank', rel: 'noopener', text: 'community rules' }), '. This is not a help line: in an emergency call 112.'), send));
  }

  /* ---------- the curated feeds ---------- */
  /* every fourth card is one of the site's own articles: unread ones first, newest first */
  /* what people share comes first, newest first (seen ones after unseen); the automatic posts follow */
  /* ---------- the order of the home feed: everything competes, members' posts do not just sit on top ---------- */
  function rank(pool, old) {
    var now = Date.now(), taste = 1;
    Object.keys(state.taste).forEach(function (t) { taste = Math.max(taste, state.taste[t]); });
    function shared(i) { return i.type === 'post' || i.type === 'member'; }
    function who(i) { return (i.author && i.author.user_id) || i.source || ''; }
    var curated = pool.filter(function (i) { return !shared(i); }), n = curated.length || 1, place = {};
    curated.forEach(function (i, k) { place[i.id] = k; });
    var left = pool.map(function (i) {
      var s, c = counts[i.id] || {};
      if (shared(i)) {
        var age = Math.max(0, (now - Date.parse(i.at)) / 36e5) || 0;
        s = 1.5 * Math.pow(.5, age / 36) + .3 * Math.log(1 + (c.likes || 0) + 2 * (c.comments || 0)) + .3;
        if (i.author && people[i.author.user_id]) s += .8;
        if (me && i.author && i.author.user_id === me.user_id && age < 3) s += 1;      /* so people see that their post arrived */
      } else s = 1.3 * (1 - place[i.id] / n) + (i.ours ? .25 : 0);                     /* the curated order is redone every hour */
      if (follows('t:' + (i.ours ? 'sparknews' : i.topic))) s += .4;
      s += .5 * (state.taste[i.topic] || 0) / taste;
      if (old[i.id] || state.liked[i.id]) s -= 4;
      return { i: i, s: s };
    }).sort(function (a, b) { return b.s - a.s; });
    var out = [];
    while (left.length) {
      var best = 0, top = -1e9, recent = out.slice(-3);
      for (var k = 0; k < Math.min(30, left.length); k++) {
        var x = left[k].i, v = left[k].s, last = recent[recent.length - 1];
        if (last && last.topic === x.topic) v -= .35;
        if (last && shared(last) && shared(x)) v -= .6;
        if (shared(x) && recent.some(function (r) { return who(r) === who(x); })) v -= .7;
        if (v > top) { top = v; best = k; }
      }
      out.push(left.splice(best, 1)[0].i);
    }
    return out;
  }

  /* ---------- followers, notifications, settings ---------- */
  var admin = false, notes = [], bellBadge = null, onlinePill = null, started = false;
  var dm = null, dmButton = null, dmBadge = null;
  function dmOn() { return !!(dm && dm.ready()); }
  function paintDm() {
    if (!dmButton) return;
    var n = dmOn() ? dm.unread() : 0;
    dmButton.hidden = !dmOn(); dmBadge.hidden = !n; dmBadge.textContent = n > 9 ? '9+' : String(n);
    dmButton.setAttribute('aria-label', n ? 'Messages, ' + n + ' unread' : 'Messages');
  }
  function startMessages() {
    if (dm || !sb || !me || !dbReady || !window.SparkDM) return;
    dm = window.SparkDM({ h: h, ico: ico, q: q, sb: sb, toast: toast, fail: fail, sheet: sheet, avatar: avatar, ago: ago, go: go, user: function () { return user; },
      changed: paintDm, redraw: show, alert: function (t) {
        if (!t || !state.alerts.me || !canNotify() || !document.hidden) return;
        try { navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.showNotification('New message', { body: t.preview || '', tag: 'dm-' + t.id, icon: '../assets/icon-512.png', data: { url: '#dm/' + t.id } }); }); } catch (e) {}
      } });
    dm.start().then(function () { if (dmOn() && /^(chat|messages|dm|settings|u|t)(\/|$)/.test(route)) show(); paintDm(); });
  }
  function peopleSheet(followers) {
    var d = sheet(followers ? 'Followers' : 'Following'), box = h('div', { 'class': 'fd-people' }, h('p', { 'class': 'fd-note', text: 'Loading\u2026' }));
    d.appendChild(box);
    q(sb.rpc('community_my_people', { p_followers: followers })).then(function (rows) {
      if (!rows.length) return box.replaceChildren(h('p', { 'class': 'fd-note', text: followers ? 'No followers yet. Share something and people will find you.' : 'You are not following anyone yet. Try Search.' }));
      box.replaceChildren.apply(box, rows.map(function (p) {
        if (p.followed) people[p.user_id] = true;
        return h('div', { 'class': 'fd-person-row' }, h('button', { type: 'button', 'class': 'fd-person', onclick: function () { d.close(); go('u/' + p.user_id); } }, avatar(p),
          h('span', {}, h('b', { text: p.display_name }), h('small', { text: '@' + p.handle }))), followButton('u:' + p.user_id));
      }));
    }).catch(function (e) { d.close(); fail(e); });
  }
  var NOTE_TEXT = { follow: 'started following you', like: 'liked your post', comment: 'commented', reply: 'replied to you', mention: 'mentioned you', chat: 'mentioned you in a chat' };
  function lastLook() { try { return localStorage.getItem('sn-feed-noted-' + user.id) || ''; } catch (e) { return ''; } }
  function fresh() { var since = lastLook(); return notes.filter(function (x) { return !since || Date.parse(x.at) > Date.parse(since); }); }
  function paintBadge() {
    if (!bellBadge) return;
    var n = me && route !== 'notifications' ? fresh().length : 0;
    bellBadge.hidden = !n; bellBadge.textContent = n > 9 ? '9+' : String(n);
    bellBadge.parentNode.setAttribute('aria-label', n ? 'Notifications, ' + n + ' new' : 'Notifications');
  }
  function loadNotes() {
    if (!sb || !me || !dbReady) return Promise.resolve();
    return q(sb.rpc('community_notifications')).then(function (rows) {
      var known = notes.length ? Date.parse(notes[0].at) : 0;
      notes = rows || [];
      if (known && state.alerts.me && canNotify() && document.hidden) notes.filter(function (x) { return Date.parse(x.at) > known; }).slice(0, 3).forEach(function (x) {
        try { navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.showNotification(x.display_name + ' ' + NOTE_TEXT[x.kind], { body: x.excerpt || '', tag: 'note-' + x.at, icon: '../assets/icon-512.png', data: { url: '#notifications' } }); }); } catch (e) {}
      });
      paintBadge();
    }).catch(function () {});
  }
  function openNote(x) {
    if (x.kind === 'follow') return go('u/' + x.actor);
    if (x.kind === 'chat') return go('chat/' + x.topic);
    var it = memberPosts.filter(function (i) { return i.cid === x.post_id; })[0];
    if (it) openPost(it, [it]);
    else if (x.post_id) location.href = '../community/index.html#/p/' + x.post_id;
    else go('me');
  }
  function notificationsPage() {
    var box = h('div', { 'class': 'fd-people' });
    var page = h('div', { 'class': 'fd-page' }, pageHead('Notifications'), box);
    if (!me) { box.appendChild(signedOut('See who follows you, likes your posts and answers you.')); return page; }
    var since = lastLook();
    function draw() {
      box.replaceChildren.apply(box, notes.length ? notes.map(function (x) {
        return h('div', { 'class': 'fd-person-row' + (!since || Date.parse(x.at) > Date.parse(since) ? ' new' : '') }, h('button', { type: 'button', 'class': 'fd-person', onclick: function () { openNote(x); } }, avatar(x),
          h('span', {}, h('span', {}, h('b', { text: x.display_name }), ' ' + NOTE_TEXT[x.kind]), x.excerpt ? h('small', { text: x.excerpt }) : null, h('small', { text: ago(x.at) }))),
          x.kind === 'follow' ? followButton('u:' + x.actor) : null);
      }) : [h('p', { 'class': 'fd-note', text: 'Nothing yet. New followers, likes, comments and mentions show up here.' })]);
    }
    draw();
    loadNotes().then(function () { draw(); try { localStorage.setItem('sn-feed-noted-' + user.id, new Date().toISOString()); } catch (e) {} paintBadge(); });
    return page;
  }
  function ago(t) { var m = Math.max(0, (Date.now() - Date.parse(t)) / 6e4); return m < 1 ? 'now' : m < 60 ? Math.floor(m) + ' min' : m < 1440 ? Math.floor(m / 60) + ' h' : Math.floor(m / 1440) + ' d'; }
  function pageHead(title) { return h('div', { 'class': 'fd-back' }, h('button', { type: 'button', 'aria-label': 'Back', text: '\u2039', onclick: function () { history.back(); } }), h('b', { text: title })); }
  function signedOut(text) {
    return h('div', { 'class': 'fd-suggest' }, h('p', { text: text }),
      h('button', { type: 'button', 'class': 'fd-btn', text: 'Sign up', onclick: function () { authSheet(true); } }),
      h('button', { type: 'button', 'class': 'fd-btn ghost', text: 'Log in', onclick: function () { authSheet(false); } }));
  }
  function themeNow() { return document.documentElement.dataset.theme || 'auto'; }
  function themeName() { var t = themeNow(); return t === 'auto' ? 'Same as your device' : t === 'light' ? 'Light' : t === 'dark' ? 'Dark' : cap(t); }
  function settingsPage() {
    var page = h('div', { 'class': 'fd-page' }, pageHead('Settings'));
    function group(title) { var g = h('div', { 'class': 'fd-clist' }); page.appendChild(h('h2', { 'class': 'fd-group', text: title })); page.appendChild(g); return g; }
    function row(g, icon, label, sub, fn) {
      var small = h('small', { text: sub || '' });
      var b = h('button', { type: 'button', 'class': 'fd-level', onclick: function () { fn(small); } }, ico(icon), h('span', {}, h('b', { text: label }), small));
      g.appendChild(b); return b;
    }
    if (admin) {
      var tally = h('div', { 'class': 'fd-tally' }, h('p', { 'class': 'fd-note', text: 'Counting\u2026' }));
      page.appendChild(h('h2', { 'class': 'fd-group', text: 'Live (admins only)' })); page.appendChild(tally); liveTally(tally);
    }
    if (!me) page.appendChild(signedOut(user ? 'Finish joining to get a profile.' : 'Make an account to post, follow and chat.'));
    else {
      var a = group('Account');
      row(a, 'user', 'Edit profile', 'Name, username, pictures, bio and link', function () { q(sb.from('community_profiles').select(PROFILE).eq('user_id', user.id).single()).then(editProfile).catch(fail); });
      row(a, 'user', 'Followers', 'See who follows you', function () { peopleSheet(true); });
      row(a, 'user', 'Following', 'People you follow', function () { peopleSheet(false); });
      row(a, 'ig-save', 'Saved', '', function () { go('saved'); });
    }
    var look_ = group('Appearance');
    row(look_, 'spark', 'Theme', themeName(), function (small) {
      var next = { auto: 'light', light: 'dark', dark: 'auto' }[themeNow()] || 'auto';
      if (next === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = next;
      try { if (next === 'auto') localStorage.removeItem('spark-theme'); else localStorage.setItem('spark-theme', next); } catch (e) {}
      small.textContent = themeName();
      if (next !== 'auto' && window.SparkConsent && !window.SparkConsent.allowed('prefs')) toast('To keep this next time, allow Preferences under Cookie settings.');
    });
    var f = group('Your feed');
    row(f, 'spark', 'Topics you follow', 'They show up more often', followSheet);
    if ('Notification' in window && me) row(f, 'bell', 'Browser notifications', state.alerts.me && canNotify() ? 'On, while the feed is open' : 'Off', function (small) {
      if (state.alerts.me && canNotify()) { delete state.alerts.me; save(); small.textContent = 'Off'; return; }
      Promise.resolve(Notification.requestPermission()).then(function (p) {
        if (p !== 'granted') return toast('Notifications are blocked. Allow them in your browser settings for this site.');
        state.alerts.me = 1; save(); small.textContent = 'On, while the feed is open';
      });
    });
    row(f, 'help', 'Take the tour', 'A short introduction', onboarding);
    row(f, 'ig-save', 'Download for offline', 'One file with your saved posts and their pictures', download);
    row(f, 'close', 'Remove the offline copy', 'Frees space on this device', function (small) {
      try { localStorage.removeItem('sn-feed-members'); } catch (e) {}
      if (window.SparkKeep) window.SparkKeep.clear();
      if (window.caches) Promise.all([caches.delete('spark-feed-v1'), caches.delete('spark-feed-pics')]).then(function () { small.textContent = 'Removed'; });
    });
    var x = group('More');
    row(x, 'shuffle', 'Surprise me', '', function () { go(''); setTimeout(surprise, 60); });
    row(x, 'trophy', 'Your progress', '', progress);
    if (conf.community && dbReady && !dmOn()) row(x, 'ig-comment', 'Chats', '', chatsSheet);
    row(x, 'bulb', 'Send an idea', '', function () { suggest(null); });
    if (document.documentElement.requestFullscreen) row(x, 'expand', 'Full screen', '', fullscreen);
    row(x, 'home', 'Back to ' + conf.site, '', function () { location.href = '../index.html'; });
    var o = group('Privacy and help');
    row(o, 'report', 'Community rules and privacy', '', function () { location.href = '../community/rules.html'; });
    if (window.SparkConsent && window.SparkConsent.open) row(o, 'gear', 'Cookie settings', '', function () { window.SparkConsent.open(true); });
    if (me) row(o, 'gear', 'Download or delete your data', '', function () { location.href = '../community/index.html#/me/settings'; });
    if (user) row(o, 'external', 'Sign out', '', function () { sb.auth.signOut().then(function () { location.hash = ''; location.reload(); }); });
    return page;
  }

  /* ---------- admins: who is here right now ---------- */
  function liveTally(box) {
    function tick() {
      sb.rpc('site_live_count').then(function (r) {
        if (r.error) return;
        if (onlinePill) { onlinePill.hidden = false; onlinePill.textContent = '\u25cf ' + r.data.online; onlinePill.setAttribute('aria-label', r.data.online + ' people online now'); }
        if (box && box.isConnected) box.replaceChildren(stat(r.data.online, 'online now'), stat(r.data.signed_in, 'signed in'), stat(r.data.members, 'members'), stat(r.data.joined_today, 'new today'));
      }, function () {});
    }
    tick();
    if (box) { var t = setInterval(function () { if (!box.isConnected) clearInterval(t); else if (!document.hidden) tick(); }, 10000); }
  }

  /* ---------- log in, sign up ---------- */
  function authSheet(signup) {
    if (!sb || !dbReady) return toast('Accounts need a connection. Please try again when you are online.');
    if (user) { location.href = '../community/index.html#/join'; return; }
    var d = sheet(signup ? 'Sign up' : 'Log in'), msg = h('p', { 'class': 'fd-note', role: 'status' });
    var email = h('input', { type: 'email', required: true, autocomplete: 'email', placeholder: 'you@example.org', 'aria-label': 'Email' });
    var pass = signup ? null : h('input', { type: 'password', autocomplete: 'current-password', placeholder: 'Password (if you have one)', 'aria-label': 'Password' });
    var send = h('button', { type: 'submit', 'class': 'fd-btn', text: signup ? 'Email me a sign-up link' : 'Log in' });
    d.appendChild(h('form', { 'class': 'fd-auth', onsubmit: function (e) {
      e.preventDefault(); send.disabled = true;
      var job = pass && pass.value ? q(sb.auth.signInWithPassword({ email: email.value.trim(), password: pass.value })).then(function () { location.reload(); })
        : q(sb.auth.signInWithOtp({ email: email.value.trim(), options: { shouldCreateUser: !!signup, emailRedirectTo: new URL('../community/index.html', location.href).href } }))
          .then(function () { msg.textContent = 'Check your email and open the link we sent. It brings you back here.'; });
      job.catch(function (x) { msg.textContent = /signups? not allowed|user not found/i.test(x.message) ? 'There is no account with that address yet. Choose Sign up.' : x.message; send.disabled = false; });
    } }, h('p', { text: signup ? 'We email you a link. No password needed. You choose your name and username after opening it (age 14 and over).' : 'Leave the password empty and we email you a link.' }),
      email, pass, send, msg,
      h('button', { type: 'button', 'class': 'fd-btn ghost', text: signup ? 'I already have an account' : 'New here? Sign up', onclick: function () { d.close(); authSheet(!signup); } })));
  }

  /* ---------- onboarding ---------- */
  function seenTour() {
    try { if (localStorage.getItem('sn-feed-tour') === (user ? user.id : 'visitor')) return true; } catch (e) {}
    return !!(user && user.user_metadata && user.user_metadata.onboarded);
  }
  function tourDone() {
    try { localStorage.setItem('sn-feed-tour', user ? user.id : 'visitor'); } catch (e) {}
    if (user && sb) sb.auth.updateUser({ data: { onboarded: true } }).catch(function () {});
  }
  function onboarding() {
    var at = 0, d = sheet('Welcome'), body = h('div', { 'class': 'fd-tour' }); d.appendChild(body);
    var steps = [
      function () { return [h('h3', { text: 'Smart things, not endless noise' }), h('p', { text: 'Facts, quotes and reading from ' + conf.site + ', plus posts from members about science and culture. The order follows what you like.' })]; },
      function () {
        return [h('h3', { text: 'Pick a few topics' }), h('p', { text: 'You will see more of them. Change this any time.' }),
          h('div', { 'class': 'fd-topics' }, ...TOPICS.map(function (t) { return h('span', { 'class': 'fd-pickrow' }, h('b', { text: cap(t) }), followButton('t:' + t)); }))];
      },
      function () {
        return me ? [h('h3', { text: 'Make it yours' }), h('p', { text: 'Add a photo and a line about yourself, so people know who they are following.' }),
          h('button', { type: 'button', 'class': 'fd-btn ghost', text: 'Edit my profile', onclick: function () { d.close(); tourDone(); q(sb.from('community_profiles').select(PROFILE).eq('user_id', user.id).single()).then(editProfile).catch(fail); } })]
          : [h('h3', { text: 'Join in' }), h('p', { text: 'With an account you can post, follow people and chat. You can also just read.' }), signedOut('')];
      },
      function () { return [h('h3', { text: 'You are set' }), h('p', { text: 'The + button makes a post or a story. The bell shows who followed, liked or answered you. Tap the logo to get back to the top.' })]; }
    ];
    function draw() {
      var last = at === steps.length - 1;
      body.replaceChildren(h('div', { 'class': 'fd-dots', 'aria-label': 'Step ' + (at + 1) + ' of ' + steps.length }, ...steps.map(function (_, i) { return h('i', { 'class': i === at ? 'on' : '' }); })),
        ...steps[at](), h('div', { 'class': 'fd-two' }, h('button', { type: 'button', 'class': 'fd-btn ghost', text: at ? 'Back' : 'Skip', onclick: function () { if (at) { at--; draw(); } else d.close(); } }),
          h('button', { type: 'button', 'class': 'fd-btn', text: last ? 'Start reading' : 'Next', onclick: function () { if (last) d.close(); else { at++; draw(); } } })));
    }
    d.addEventListener('close', tourDone);
    draw();
  }
  function welcome() {
    if (started || route || !dbReady || seenTour() || document.querySelector('dialog[open]')) return;
    started = true;
    if (me && Date.now() - Date.parse(me.created_at) < 864e5) return onboarding();   /* just joined: straight into it */
    if (user && !me) return;
    var d = sheet(me ? 'Want a quick tour?' : 'Welcome to ' + conf.site);
    d.appendChild(h('div', { 'class': 'fd-suggest' }, h('p', { text: me ? 'Would you like to go through the introduction? It takes a minute: topics, profile and notifications.' : 'Make an account to post, follow and chat, or just read.' }),
      me ? h('button', { type: 'button', 'class': 'fd-btn', text: 'Yes, show me', onclick: function () { d.close(); onboarding(); } }) : h('button', { type: 'button', 'class': 'fd-btn', text: 'Sign up', onclick: function () { d.close(); authSheet(true); } }),
      me ? null : h('button', { type: 'button', 'class': 'fd-btn ghost', text: 'Log in', onclick: function () { d.close(); authSheet(false); } }),
      me ? null : h('button', { type: 'button', 'class': 'fd-btn ghost', text: 'Show me around', onclick: function () { d.close(); onboarding(); } }),
      h('button', { type: 'button', 'class': 'fd-btn ghost', text: me ? 'No thanks' : 'Just browse', onclick: function () { d.close(); } })));
    d.addEventListener('close', tourDone);
  }
  function social() {
    welcome(); loadNotes(); startMessages();
    setInterval(function () { if (!document.hidden || state.alerts.me) loadNotes(); }, 60000);
    if (admin) { liveTally(); setInterval(function () { if (!document.hidden) liveTally(); }, 20000); }
  }

  function pick() {
    var mine = mode === 'liked' ? state.liked : mode === 'saved' ? state.saved : null;
    var pool = mine ? Object.keys(mine).map(function (k) { return mine[k]; }).reverse() : items.slice();
    pool = pool.filter(function (i) { return !i.story && !state.hidden[i.id]; });
    if (topic) pool = pool.filter(function (i) { return i.topic === topic; });
    if (mode === 'fact' || mode === 'quote' || mode === 'read') pool = pool.filter(function (i) { return i.type === mode; });
    if (mode === 'follow') pool = pool.filter(function (i) { return i.cid ? people[i.author.user_id] || follows('t:' + i.topic) : follows('t:' + (i.ours ? 'sparknews' : i.topic)); });
    if (mode === 'post') pool = pool.filter(function (i) { return i.type === 'post' || i.type === 'member'; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    if (mode === 'news') pool = pool.filter(function (i) { return i.ours; }).sort(function (a, b) { return a.rank - b.rank; });
    if (mode === 'talked') {
      var score = function (i) { var c = counts[i.id]; return c ? c.likes + 2 * c.comments : 0; };
      pool = pool.filter(score).sort(function (a, b) { return score(b) - score(a); });
    }
    if (mode === 'follow') { var had = {}; state.viewed.forEach(function (id) { had[id] = true; }); pool = rank(pool, had); }
    if (mode === 'you' || mode === 'all') {
      var w = {};
      if (mode === 'you') {
        Object.keys(state.taste).forEach(function (t) { w[t] = state.taste[t] / 4; });
        Object.keys(state.liked).forEach(function (k) { var t = state.liked[k].topic; w[t] = (w[t] || 0) + 3; });
        Object.keys(state.saved).forEach(function (k) { var t = state.saved[k].topic; w[t] = (w[t] || 0) + 4; });
      }
      var old = {}; state.viewed.forEach(function (id) { old[id] = true; });
      pool = pool.map(function (i, n) { return [(n + 1) / (1 + Math.sqrt(w[i.topic] || 0)) + (old[i.id] || state.liked[i.id] ? 1e6 : 0), i]; })
        .sort(function (a, b) { return a[0] - b[0]; }).map(function (p) { return p[1]; });
      pool = rank(pool, old);
    }
    return pool;
  }
  function veil(el) {
    var text = el.querySelector('.fd-text'); if (!text) return;
    text.classList.add('fd-veil'); text.setAttribute('aria-hidden', 'true');
    var b = h('button', { type: 'button', 'class': 'fd-go fd-reveal', text: 'Tap to reveal this one', onclick: function () { text.classList.remove('fd-veil'); text.removeAttribute('aria-hidden'); b.remove(); } });
    text.after(b);
  }
  function more() {
    var next = shown.slice(drawn, drawn + PAGE);
    next.forEach(function (it, i) {
      var n = drawn + i;
      var el = card(it); list.appendChild(el);
      if (it.type === 'fact' && n % 7 === 3) veil(el);
      if ((mode === 'all' || mode === 'you') && !topic && n % 9 === 5) { var z = quiz((n - 5) / 9); if (z) list.appendChild(z); }
    });
    drawn += next.length;
  }
  function greeting() {
    var now = new Date(), hr = now.getHours(), name = me && me.display_name ? ', ' + me.display_name.split(' ')[0] : '';
    return h('div', { 'class': 'fd-hello' }, h('b', { text: (hr < 5 ? 'Still up' : hr < 12 ? 'Good morning' : hr < 18 ? 'Good afternoon' : 'Good evening') + name + (hr < 5 ? '?' : '.') }),
      h('small', { text: now.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' }) }));
  }
  function render() {
    shown = pick(); drawn = 0; if (watcher) watcher.disconnect(); list.replaceChildren(bar); list.scrollTop = 0;
    if (mode === 'all' && !topic) list.insertBefore(greeting(), bar);
    chip.hidden = !topic;
    chip.replaceChildren(ico(topic || 'close'), h('span', { text: topic }), ico('close'));
    if (!shown.length) {
      list.appendChild(h('p', { 'class': 'fd-empty', text: mode === 'liked' ? 'Nothing liked yet.' : mode === 'saved' ? 'Nothing saved yet. Press the bookmark on anything you want to keep.'
        : mode === 'follow' ? 'Follow a topic or a person and their posts appear here.' : mode === 'talked' ? 'No likes or comments yet. Be the first.' : 'Nothing here yet. Try another topic.' }));
    } else more();
  }

  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(function () {});
  }

  /* ---------- pages inside the app: search, saved, profiles and topics ---------- */
  var route = '';
  function go(to) {
    [].forEach.call(document.querySelectorAll('dialog[open]'), function (d) { if (!d.classList.contains('fd-gate')) d.close(); });
    if (location.hash.slice(1) === to) show(); else location.hash = to;
  }
  function live(i) { return !i.story && !state.hidden[i.id]; }
  var opened = null;
  function openPost(it, pool) {
    var all = pool && pool.indexOf(it) >= 0 ? pool : [it];
    opened = all.slice(all.indexOf(it), all.indexOf(it) + 30);
    go(route === 'post' ? '' : 'post');
  }
  function postPage() {
    return h.apply(null, ['div', { 'class': 'fd-page fd-posts' }, h('div', { 'class': 'fd-back' },
      h('button', { type: 'button', 'aria-label': 'Back', text: '\u2039', onclick: function () { history.back(); } }), h('b', { text: 'Posts' }))].concat(opened.map(card)));
  }
  function grid(pool, none) {
    if (!pool.length) return h('p', { 'class': 'fd-empty', text: none || 'Nothing here yet.' });
    return h('div', { 'class': 'fd-grid' }, ...pool.slice(0, 90).map(function (it) {
      var label = it.title || it.text || 'Photo';
      return h('button', { type: 'button', 'class': 'fd-tile2 look' + (parseInt(String(it.id).slice(0, 2), 16) % 4 || 0), 'aria-label': label.slice(0, 90), onclick: function () { openPost(it, pool); } },
        it.img ? h('img', { src: it.img, alt: '', loading: 'lazy' }) : h('span', { text: label }));
    }));
  }
  function searchPage() {
    var chosen = '', words = '', results = h('div'), found = h('div'), turn = 0;
    var input = h('input', { type: 'search', 'class': 'fd-search', 'aria-label': 'Search posts and people', placeholder: 'Search posts and people', list: 'fd-topiclist', autocomplete: 'on' });
    var hints = h('datalist', { id: 'fd-topiclist' }, ...TOPICS.concat('oddities').map(function (t) { return h('option', { value: cap(t) }); }));
    var chips = h('div', { 'class': 'fd-row fd-chips' }, ...[['', 'All'], ['sparknews', conf.site]].concat(TOPICS.concat('oddities').map(function (t) { return [t, cap(t)]; }),
      [['fact', 'Facts'], ['quote', 'Quotes'], ['read', 'Reads'], ['talked', 'Talked about']]).map(function (c) {
        return h('button', { type: 'button', 'class': 'fd-pick', 'data-c': c[0], 'aria-pressed': String(c[0] === ''), text: c[1], onclick: function () {
          chosen = c[0]; [].forEach.call(chips.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.c === chosen)); }); paint();
        } });
      }));
    function score(i) { var c = counts[i.id]; return c ? c.likes + 2 * c.comments : 0; }
    function paint() {
      var pool = items.filter(live);
      if (chosen === 'sparknews') pool = pool.filter(function (i) { return i.ours; });
      else if (chosen === 'talked') pool = pool.filter(score).sort(function (a, b) { return score(b) - score(a); });
      else if (chosen === 'fact' || chosen === 'quote' || chosen === 'read') pool = pool.filter(function (i) { return i.type === chosen; });
      else if (chosen) pool = pool.filter(function (i) { return i.topic === chosen; });
      if (words) pool = pool.filter(function (i) { return [i.title, i.text, i.source, i.topic, i.author && i.author.display_name].join(' ').toLowerCase().indexOf(words) >= 0; });
      var head = chosen && TOPICS.concat('oddities', 'sparknews').indexOf(chosen) >= 0
        ? h('a', { 'class': 'fd-person', href: '#t/' + chosen }, h('span', { 'class': 'fd-ava' }, ico(chosen === 'sparknews' ? 'spark' : chosen)), h('b', { text: cap(chosen) }), h('small', { text: 'See the page and follow' })) : null;
      results.replaceChildren.apply(results, [head, grid(pool, 'No posts match.')].filter(Boolean));
    }
    function people_() {
      var mine = ++turn, term = words.replace(/[^\w\u00C0-\u024F -]/g, '').trim();
      found.replaceChildren();
      if (!sb || term.length < 2) return;
      sb.from('community_profiles').select('user_id,handle,display_name,avatar_url').or('handle.ilike.%' + term + '%,display_name.ilike.%' + term + '%').limit(8).then(function (r) {
        if (mine !== turn || r.error) return;
        found.replaceChildren.apply(found, (r.data || []).map(function (p) {
          return h('a', { 'class': 'fd-person', href: '#u/' + p.user_id }, avatar(p), h('b', { text: p.display_name }), h('small', { text: '@' + p.handle }));
        }));
      });
    }
    var wait;
    input.addEventListener('input', function () { words = input.value.trim().toLowerCase(); paint(); clearTimeout(wait); wait = setTimeout(people_, 300); });
    paint();
    return h('div', { 'class': 'fd-page' }, input, hints, chips, found, results);
  }
  function switcher(pairs) {
    var box = h('div'), tabs = h('div', { 'class': 'fd-switch' });
    pairs.forEach(function (p, n) {
      var b = h('button', { type: 'button', text: p[0], 'aria-pressed': String(!n), onclick: function () {
        [].forEach.call(tabs.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); }); box.replaceChildren(p[1]());
      } });
      tabs.appendChild(b);
    });
    box.appendChild(pairs[0][1]());
    return [tabs, box];
  }
  function kept(map) { return Object.keys(map).map(function (k) { return map[k]; }).reverse().filter(function (i) { return !state.hidden[i.id]; }); }
  var packing = false;
  function download() {
    if (packing || !window.SparkOffline) return;
    var mine = kept(state.saved), pool = mine.length ? mine.slice(0, 100) : items.filter(live).slice(0, 40);
    if (!pool.length) return toast('There is nothing to download yet.');
    packing = true; toast(mine.length ? 'Packing your saved posts\u2026' : 'Nothing saved yet, so packing the latest posts\u2026');
    window.SparkOffline.save(pool, conf.site).then(function (n) { toast('Downloaded ' + n + ' to your device. Open the file any time, even offline.'); })
      .catch(function () { toast('The file could not be made.'); }).then(function () { packing = false; });
  }
  function savedPage() {
    return h.apply(null, ['div', { 'class': 'fd-page' }, h('h1', { text: 'Saved' }), h('button', { type: 'button', 'class': 'fd-btn', text: 'Download to read offline', onclick: download })].concat(switcher([
      ['Saved', function () { return grid(kept(state.saved), 'Press the bookmark on anything you want to keep.'); }],
      ['Liked', function () { return grid(kept(state.liked), 'Nothing liked yet.'); }]])));
  }
  function stat(n, label) { return h('span', {}, h('b', { text: String(n) }), label); }
  function statButton(n, label, fn) { return h('button', { type: 'button', 'class': 'fd-statb', onclick: fn }, h('b', { text: String(n) }), label); }
  function storiesOf(uid) { return memberStories.filter(function (i) { return i.author.user_id === uid; }); }
  /* ---------- topic pages: a profile with its posts and a chat ---------- */
  var TOPIC_LOOK = {
    sparknews: ['#14122b', 'News and stories from the newsroom.'], science: ['#1d5fa8', 'How we know what we know.'], space: ['#2a2466', 'Planets, stars and everything between them.'],
    nature: ['#14503f', 'Living things and the places they live.'], maths: ['#6b3fa0', 'Patterns, puzzles and proofs.'], technology: ['#23566b', 'Things people build, and how they work.'],
    mind: ['#8a3b6b', 'Memory, attention and why we do what we do.'], history: ['#7a4a21', 'People and events worth remembering.'], philosophy: ['#3f3f4f', 'Good questions, argued carefully.'],
    language: ['#a0442c', 'Words, where they come from and what they do.'], literature: ['#5a2e3e', 'Books, poems and the people who write them.'], art: ['#b31238', 'Looking closely at things people made.'],
    economics: ['#35603a', 'Money, choices and how societies trade.'], oddities: ['#8f5a10', 'Strange but true.']
  };
  var liveChat = null, alertChannel = null;
  function chatTable() { return sb.from('community_chat'); }
  var CHAT_COLUMNS = '*, author:community_profiles!community_chat_author_id_fkey' + WHO;
  function leaveChat() {
    if (!liveChat) return;
    clearInterval(liveChat.timer); if (liveChat.channel) sb.removeChannel(liveChat.channel); liveChat = null;
  }
  function chatPanel(t) {
    leaveChat();
    var seen = {}, log = h('div', { 'class': 'fd-chatlog', role: 'log', 'aria-label': cap(t) + ' chat' });
    var note = h('p', { 'class': 'fd-chatnote', text: 'Loading the chat\u2026' });
    log.appendChild(note);
    if (!sb || !dbReady) { note.textContent = 'The chat needs a connection. Please try again when you are online.'; return log; }
    var room = liveChat = { topic: t, channel: null, timer: 0 };
    function bubble(m) {
      var mine = !!user && m.author_id === user.id, a = m.author || {};
      var tools = h('span', { 'class': 'fd-msgtools' });
      function tool(label, fn) { tools.appendChild(h('button', { type: 'button', text: label, onclick: fn })); }
      var row = h('div', { 'class': 'fd-msg' + (mine ? ' mine' : '') }, mine ? null : h('a', { href: '#u/' + m.author_id, 'aria-label': a.display_name || 'Member' }, avatar(a)),
        h('div', {}, mine ? null : h('small', { text: a.display_name || 'Member' }), window.SparkFields.rich(m.body, h('p'), function (n) { return '#u/@' + n; }),
          h('span', { 'class': 'fd-msgfoot' }, h('time', { text: new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }), tools)));
      if (mine || staff) tool('Delete', function () { if (confirm('Delete this message?')) q(chatTable().delete().eq('id', m.id)).then(function () { row.remove(); }).catch(fail); });
      if (me && !mine) tool('Report', function () {
        q(sb.from('community_reports').insert({ reporter_id: user.id, target_type: 'chat', target_id: m.id, reason: 'Reported in the ' + t + ' chat' }))
          .then(function () { toast('Thank you. A moderator will look at it.'); }).catch(function (e) { if (e.code === '23505') toast('You have already reported this.'); else fail(e); });
      });
      return row;
    }
    function add(list_) {
      var bottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80 || !Object.keys(seen).length;
      list_.forEach(function (m) { if (!seen[m.id]) { seen[m.id] = true; note.remove(); log.appendChild(bubble(m)); } });
      if (bottom) log.scrollTop = log.scrollHeight;
    }
    function fetchNew() {
      chatTable().select(CHAT_COLUMNS).eq('topic', t).eq('hidden', false).order('created_at', { ascending: false }).limit(60).then(function (r) {
        if (liveChat !== room) return;
        if (r.error) { note.textContent = 'The chat could not be loaded.'; return; }
        add((r.data || []).slice().reverse());
        if (!Object.keys(seen).length) note.textContent = 'No messages yet. Start the conversation.';
      }, function () { note.textContent = 'You seem to be offline.'; });
    }
    fetchNew();
    if (sb.channel) room.channel = sb.channel('room-' + t).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'community_chat', filter: 'topic=eq.' + t }, fetchNew).subscribe();
    room.timer = setInterval(function () { if (!document.hidden) fetchNew(); }, 20000);   /* in case the live connection drops */
    room.refresh = fetchNew;
    var form, input = null;
    if (me && !me.banned) {
      input = h('input', { maxlength: 500, 'aria-label': 'Message', placeholder: 'Message ' + cap(t) + '\u2026', autocomplete: 'off' });
      var send = h('button', { type: 'submit', 'class': 'fd-btn', text: 'Send' });
      form = h('form', { 'class': 'fd-chatform', onsubmit: function (e) {
        e.preventDefault(); var text = input.value.trim(); if (!text) return;
        send.disabled = true;
        q(chatTable().insert({ topic: t, body: text })).then(function () { input.value = ''; fetchNew(); }).catch(fail).then(function () { send.disabled = false; input.focus(); });
      } }, input, send);
    } else form = h('div', { 'class': 'fd-chatform' }, h('button', { type: 'button', 'class': 'fd-btn', text: me ? 'Your account cannot write' : 'Join to write', disabled: !!me, onclick: function () { joinSheet('Chat'); } }));
    if (input) window.SparkFields.mention(input, sb);
    return h('div', { 'class': 'fd-chat' }, log, form, h('p', { 'class': 'fd-chatrule' }, 'Public chat. Be kind. ', h('a', { href: '../community/rules.html', text: 'Rules' })));
  }
  /* ---------- browser notifications for new chat messages, while the feed is open in any tab ---------- */
  function wanted() { return Object.keys(state.alerts).filter(function (k) { return state.alerts[k]; }); }
  function canNotify() { return 'Notification' in window && Notification.permission === 'granted'; }
  function watchAlerts() {
    if (!sb || !sb.channel || !dbReady) return;
    var on = canNotify() && wanted().length;
    if (!on) { if (alertChannel) { sb.removeChannel(alertChannel); alertChannel = null; } return; }
    if (alertChannel) return;
    alertChannel = sb.channel('chat-alerts').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'community_chat' }, function (p) {
      var m = p.new || {};
      if (!state.alerts[m.topic] || (user && m.author_id === user.id)) return;
      if (!document.hidden && liveChat && liveChat.topic === m.topic) return;
      announce(m.topic, m.body);
    }).subscribe();
  }
  function announce(t, body) {
    if (!canNotify()) return;
    var title = cap(t) + ' chat', url = '#chat/' + t;
    var opts = { body: String(body || '').slice(0, 140), tag: 'chat-' + t, icon: '../assets/icon-512.png', data: { url: url } };
    function plainOne() { try { var n = new Notification(title, opts); n.onclick = function () { window.focus(); go(url.slice(1)); n.close(); }; } catch (e) {} }
    if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistration().then(function (r) { if (r && r.active) r.showNotification(title, opts); else plainOne(); }, plainOne);
    else plainOne();
  }
  function bellButton(t) {
    if (!('Notification' in window)) return null;
    var b = h('button', { type: 'button', 'class': 'fd-btn ghost', onclick: function () {
      if (state.alerts[t] && canNotify()) { delete state.alerts[t]; save(); paint(); watchAlerts(); return; }
      if (Notification.permission === 'denied') return toast('Notifications are blocked. Allow them in your browser settings for this site.');
      Promise.resolve(Notification.requestPermission()).then(function (p) {
        if (p !== 'granted') return;
        state.alerts[t] = 1; save(); paint(); watchAlerts(); toast('You will be told about new messages while the feed is open.');
      });
    } });
    function paint() { var on = !!state.alerts[t] && canNotify(); b.textContent = on ? 'Notifications on' : 'Notify me'; b.setAttribute('aria-pressed', String(on)); }
    paint(); return b;
  }
  function topicPage(t, tab) {
    var pool = items.filter(function (i) { return live(i) && (t === 'sparknews' ? i.ours : i.topic === t); });
    var story = storyList().filter(function (s) { return s.key === 't:' + t; });
    var look = TOPIC_LOOK[t] || TOPIC_LOOK.sparknews, members = {};
    pool.forEach(function (i) { if (i.author && i.author.user_id) members[i.author.user_id] = i.author; });
    var face = h(story.length ? 'button' : 'span', { 'class': 'fd-pic' + (story.length ? ' ringed' : ''), 'aria-label': story.length ? 'Watch the story' : null,
      onclick: story.length ? function () { play(story, 0); } : null }, ico(t === 'sparknews' ? 'spark' : t));
    var banner = h('div', { 'class': 'fd-banner fd-tbanner' }, h('span', {}, ico(t === 'sparknews' ? 'spark' : t)));
    banner.style.background = look[0];
    return h('div', { 'class': 'fd-page fd-topic' },
      h('div', { 'class': 'fd-back' }, h('button', { type: 'button', 'aria-label': 'Back', text: '\u2039', onclick: function () { history.back(); } }), h('b', { text: cap(t) })),
      banner, h('div', { 'class': 'fd-profile' }, face, stat(pool.length, 'posts'), stat(Object.keys(members).length, 'writers'), stat(story.length, 'stories')),
      h('h1', { text: cap(t) }), h('p', { 'class': 'fd-bio', text: look[1] }),
      h('div', { 'class': 'fd-two' }, followButton('t:' + t), dmOn() ? null : bellButton(t)),
      dmOn() ? null : h('a', { 'class': 'fd-openchat', href: '#chat/' + t }, ico('ig-comment'), h('span', {}, h('b', { text: 'Chat' }), h('small', { text: 'Talk with others about ' + cap(t) })), h('span', { 'aria-hidden': 'true', text: '\u203a' })),
      grid(pool, 'No posts yet. Be the first to share something.'));
  }
  function chatPage(t) {
    return h('div', { 'class': 'fd-page fd-chatpage' },
      h('div', { 'class': 'fd-back' }, h('button', { type: 'button', 'aria-label': 'Back', text: '\u2039', onclick: function () { history.back(); } }),
        h('a', { 'class': 'fd-chathead', href: '#t/' + t }, h('span', { 'class': 'fd-ava' }, ico(t === 'sparknews' ? 'spark' : t)), h('b', { text: cap(t) + ' chat' })), bellButton(t)),
      chatPanel(t));
  }
  function chatsSheet() {
    var d = sheet('Chats'), box = h('div', { 'class': 'fd-clist' }); d.appendChild(box);
    ['sparknews'].concat(TOPICS, ['oddities']).forEach(function (t) {
      box.appendChild(h('button', { type: 'button', 'class': 'fd-level', onclick: function () { d.close(); go('chat/' + t); } }, ico(t === 'sparknews' ? 'spark' : t), h('span', {}, h('b', { text: cap(t) }))));
    });
  }
  /* ---------- profiles ---------- */
  var ACCENTS = ['#b31238', '#e8652b', '#f4d35e', '#14503f', '#1d5fa8', '#6b3fa0', '#e58fa8', '#14122b'];
  var PROFILE_ICONS = {
    grid: 'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18', video: 'M3 6h13v12H3zM16 10l5-3v10l-5-3', save: 'M6 3h12v18l-6-4-6 4z',
    pin: 'M9 3h6l-1 6 4 4H6l4-4zM12 13v8', stack: 'M8 8h13v13H8zM16 8V3H3v13h5'
  };
  function line(name) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'fd-line'); p.setAttribute('d', PROFILE_ICONS[name]); s.appendChild(p); return s;
  }
  /* a picture for a profile: shrunk and re-saved here, which leaves camera and location data behind */
  function sendPicture(file, max, prefix) {
    if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return Promise.reject(new Error('Please choose a JPG, PNG or WebP picture.'));
    return new Promise(function (ok, no) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b) ok(b); else no(new Error('Could not read that picture.')); }, 'image/jpeg', 0.86);
      };
      img.onerror = function () { URL.revokeObjectURL(url); no(new Error('Could not read that picture.')); };
      img.src = url;
    }).then(function (blob) {
      var path = user.id + '/' + prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + '.jpg';
      return q(sb.storage.from('community').upload(path, blob, { contentType: 'image/jpeg' })).then(function () { return sb.storage.from('community').getPublicUrl(path).data.publicUrl; });
    });
  }
  function editProfile(p) {
    var d = sheet('Edit profile'), draft = { banner_url: p.banner_url || null, avatar_url: p.avatar_url || null, accent: p.accent };
    var banner = h('div', { 'class': 'fd-banner' }), face = h('div', { 'class': 'fd-editface' });
    function paint() {
      banner.style.background = ACCENTS[draft.accent || 0];
      banner.replaceChildren(ownPicture(draft.banner_url) ? h('img', { src: draft.banner_url, alt: 'Your banner' }) : '');
      face.replaceChildren(avatar({ avatar_url: draft.avatar_url, display_name: p.display_name }));
      [].forEach.call(colours.children, function (b, i) { b.setAttribute('aria-pressed', String(i === (draft.accent || 0))); });
    }
    function picker(key, max, label) {
      var input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
      input.addEventListener('change', function () {
        if (!input.files[0]) return; save_.disabled = true; toast('Uploading\u2026');
        sendPicture(input.files[0], max, key === 'banner_url' ? 'banner-' : 'face-').then(function (u) { draft[key] = u; paint(); }).catch(fail).then(function () { save_.disabled = false; });
      });
      return h('div', { 'class': 'fd-pickrow' }, h('button', { type: 'button', 'class': 'fd-textbtn', text: 'Change ' + label, onclick: function () { input.click(); } }),
        h('button', { type: 'button', 'class': 'fd-textbtn red', text: 'Remove', onclick: function () { draft[key] = null; paint(); } }), input);
    }
    var colours = h('div', { 'class': 'fd-swatches', role: 'group', 'aria-label': 'Profile colour' }, ...ACCENTS.map(function (c, i) {
      return h('button', { type: 'button', style: 'background:' + c, 'aria-label': 'Colour ' + (i + 1), onclick: function () { draft.accent = i; paint(); } });
    }));
    var name = h('input', { type: 'text', maxlength: 50, required: true }), handle = h('input', { type: 'text', maxlength: 24, required: true });
    name.setAttribute('autocomplete', 'name');
    var bio = h('textarea', { rows: 3, maxlength: 300 }), link = window.SparkFields.link(h('input', { maxlength: 200, placeholder: 'example.org' }));
    name.value = p.display_name; handle.value = p.handle; bio.value = p.bio || ''; link.value = p.link || '';
    window.SparkFields.username(handle, { sb: sb, mine: user.id });
    window.SparkFields.mention(bio, sb);
    var save_ = h('button', { type: 'submit', 'class': 'fd-btn', text: 'Save' });
    function field(label, el) { return h('label', { 'class': 'fd-field' }, h('span', { text: label }), el); }
    d.appendChild(h('form', { 'class': 'fd-suggest', onsubmit: function (e) {
      e.preventDefault();
      var row = { display_name: name.value.trim(), handle: handle.value.trim().toLowerCase(), bio: bio.value.trim() || null, link: link.value.trim() || null,
        banner_url: draft.banner_url, avatar_url: draft.avatar_url, accent: draft.accent || 0 };
      if (row.link && !/^https:\/\/[^\s<>"']+$/.test(row.link)) return toast('A link has to start with https://');
      save_.disabled = true;
      q(sb.from('community_profiles').update(row).eq('user_id', user.id).select(PROFILE).single()).then(function (fresh) {
        me = Object.assign(me, fresh || row); authors[me.user_id] = me; d.close(); toast('Saved.'); show(); ringBar();
      }).catch(function (err) { save_.disabled = false; if (err.code === '23505') toast('That username is taken.'); else fail(err); });
    } }, banner, picker('banner_url', 1600, 'banner'), face, picker('avatar_url', 640, 'photo'), field('Name', name), field('Username', handle), field('Bio', bio), field('Link', link), h('p', { 'class': 'fd-hint', text: 'Profile colour' }), colours, save_,
      h('a', { href: '../community/index.html#/me/settings', text: 'Privacy, sign out and account' })));
    paint();
  }
  function shareProfile(p) {
    var url = location.href.split('#')[0] + '#u/@' + p.handle;
    if (navigator.share) navigator.share({ title: p.display_name, url: url }).catch(function () {});
    else navigator.clipboard.writeText(url).then(function () { toast('Profile link copied.'); }, function () { toast(url); });
  }
  function tile(it, n, pool) {
    var mark = it.pinned ? 'pin' : it.video ? 'video' : it.slides ? 'stack' : '';
    var label = it.title || it.text || it.alt || 'Post';
    return h('button', { type: 'button', 'class': 'fd-tile2 tall look' + (parseInt(String(it.id).slice(0, 2), 16) % 4 || 0), 'aria-label': (it.pinned ? 'Pinned: ' : '') + label.slice(0, 90), onclick: function () { openPost(it, pool); } },
      it.img ? h('img', { src: it.img, alt: '', loading: 'lazy' }) : h('span', { text: label }), mark ? line(mark) : '');
  }
  function tiles(pool, none) { return pool.length ? h('div', { 'class': 'fd-grid' }, ...pool.map(tile)) : h('p', { 'class': 'fd-empty', text: none }); }
  function profilePage(who) {
    var box = h('div', { 'class': 'fd-page' }, h('p', { 'class': 'fd-empty', text: 'Loading\u2026' }));
    var own = who === 'me';
    function note(text, link, label) { box.replaceChildren(h('p', { 'class': 'fd-empty' }, text), link ? h('a', { 'class': 'fd-btn', href: link, text: label }) : ''); }
    if (own && !me) { box.appendChild(signedOut(user ? 'Finish joining to get your profile (age 14 and over).' : 'Sign in to get your profile, post and share stories.')); return box; }
    if (!sb) { note('Profiles are not available right now.'); return box; }
    var find = sb.from('community_profiles').select(PROFILE);
    find = own ? find.eq('user_id', user.id) : who.charAt(0) === '@' ? find.eq('handle', who.slice(1)) : find.eq('user_id', who);
    q(find.maybeSingle()).then(function (p) {
      if (!p) return note('This profile does not exist.');
      var mine = me && p.user_id === me.user_id;
      return q(sb.from('community_posts').select('*, author:community_profiles!community_posts_author_id_fkey' + WHO).eq('author_id', p.user_id).eq('status', 'published').eq('hidden', false).order('published_at', { ascending: false }).limit(90)).then(function (rows) {
        var posts_ = rows.map(function (r) { var it = asMember(r, 'posts'); byId[it.id] = it; return it; });
        posts_.sort(function (a, b) { return (b.pinned || '') < (a.pinned || '') ? -1 : (b.pinned || '') > (a.pinned || '') ? 1 : 0; });   /* pinned first, the rest stay newest first */
        var ring = storiesOf(p.user_id), likes = posts_.reduce(function (n, i) { return n + ((counts[i.id] || {}).likes || 0); }, 0);
        var accent = ACCENTS[p.accent || 0];
        var face = h(ring.length ? 'button' : 'span', { 'class': 'fd-pic' + (ring.length ? ' ringed' : ''), 'aria-label': ring.length ? 'Watch the story' : null,
          onclick: ring.length ? function () { play([{ key: 'u:' + p.user_id, person: p, name: p.display_name, ids: ring.map(function (i) { return i.id; }), stamp: ring.map(function (i) { return i.id; }).join() }], 0); } : null }, avatar(p));
        if (ring.length) face.style.borderColor = accent;
        var banner = h('div', { 'class': 'fd-banner', style: 'background:' + accent }, ownPicture(p.banner_url) ? h('img', { src: p.banner_url, alt: '' }) : '');
        var views = [['grid', 'Posts', function () { return tiles(posts_, mine ? 'Share your first post.' : 'No posts yet.'); }],
          ['video', 'Videos', function () { return tiles(posts_.filter(function (i) { return i.video; }), 'No videos yet.'); }]];
        if (mine) views.push(['save', 'Saved', function () { return grid(kept(state.saved), 'Press the bookmark on anything you want to keep.'); }]);
        var area = h('div'), bar_ = h('div', { 'class': 'fd-switch' }, ...views.map(function (v, n) {
          return h('button', { type: 'button', 'aria-label': v[1], title: v[1], 'aria-pressed': String(!n), onclick: function (e) {
            [].forEach.call(bar_.children, function (x) { x.setAttribute('aria-pressed', String(x === e.currentTarget)); }); area.replaceChildren(v[2]());
          } }, line(v[0]));
        }));
        area.appendChild(views[0][2]());
        var btn = function (label, fn) { return h('button', { type: 'button', 'class': 'fd-btn ghost', text: label, onclick: fn }); };
        box.replaceChildren(
          h('p', { 'class': 'fd-user' }, p.handle), banner,
          h('div', { 'class': 'fd-profile' }, face, stat(posts_.length, 'posts'), mine ? statButton(p.follower_count || 0, 'followers', function () { peopleSheet(true); }) : stat(p.follower_count || 0, 'followers'),
            mine ? statButton(Object.keys(people).length, 'following', function () { peopleSheet(false); }) : stat(likes, 'likes')),
          h('div', { 'class': 'fd-bio' }, h('b', { text: p.display_name }), p.bio ? h('p', { text: p.bio }) : '',
            p.link && /^https:\/\/[^\s<>"']+$/.test(p.link) ? h('a', { href: p.link, target: '_blank', rel: 'noopener noreferrer nofollow ugc', text: p.link.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '') }) : ''),
          h('div', { 'class': 'fd-two' }, mine ? btn('Edit profile', function () { editProfile(p); }) : followButton('u:' + p.user_id), !mine && dmOn() ? btn('Message', function () { dm.message(p.user_id); }) : '', btn('Share profile', function () { shareProfile(p); }), mine ? btn('New story', function () { compose('story'); }) : ''),
          bar_, area,
          mine && staff ? h('p', { 'class': 'fd-note' }, h('a', { href: '../editor/index.html#/moderation', text: 'Moderation is in the editor panel' })) : '');
      });
    }).catch(function () { note('This profile could not be loaded.'); });
    return box;
  }
  function menu() {
    var d = sheet('More'), box = h('div', { 'class': 'fd-clist' }); d.appendChild(box);
    function row(icon, label, fn) { box.appendChild(h('button', { type: 'button', 'class': 'fd-level', onclick: function () { d.close(); fn(); } }, ico(icon), h('span', {}, h('b', { text: label })))); }
    row('shuffle', 'Surprise me', function () { if (route) { go(''); setTimeout(surprise, 60); } else surprise(); });
    row('trophy', 'Your progress', progress);
    if (conf.community && dbReady && !dmOn()) row('ig-comment', 'Chats', chatsSheet);
    row('bulb', 'Send an idea', function () { suggest(null); });
    if (document.documentElement.requestFullscreen) row('expand', 'Full screen', fullscreen);
    row('home', 'Back to ' + conf.site, function () { location.href = '../index.html'; });
  }
  function show() {
    if (!list) return;
    leaveChat();
    route = location.hash.slice(1);
    var parts = route.split('/'), page = parts[0], arg = decodeURIComponent(parts[1] || '');
    if (page === 'create') { history.replaceState(null, '', location.pathname); route = ''; show(); compose(); return; }
    if (page === 'post' && !opened) { page = ''; route = ''; }
    if (page === 't' && parts[2] === 'chat') { location.replace('#chat/' + parts[1]); return; }
    if (page === 'chat' && dmOn()) { location.replace('#messages'); return; }
    var view = page === 'messages' && dmOn() ? dm.listPage() : page === 'dm' && dmOn() && arg ? dm.threadPage(arg) : page === 'post' ? postPage() : page === 'search' ? searchPage() : page === 'saved' ? savedPage() : page === 'me' ? profilePage('me') : page === 'u' && arg ? profilePage(arg)
      : page === 't' && TOPICS.concat('oddities', 'sparknews').indexOf(arg) >= 0 ? topicPage(arg)
      : page === 'notifications' ? notificationsPage() : page === 'settings' ? settingsPage()
      : page === 'chat' && TOPICS.concat('oddities', 'sparknews').indexOf(arg) >= 0 ? chatPage(arg) : null;
    if (!view) route = '';
    var tab = !route ? 'home' : page === 'search' || page === 't' || page === 'chat' ? 'search' : page === 'saved' ? 'ig-save' : 'user';
    [].forEach.call(document.querySelectorAll('.fd-nav button'), function (b) { b.setAttribute('aria-current', String(b.dataset.nav === tab)); });
    tabBar.hidden = !!route;
    paintBadge();
    if (!view) return render();
    shown = []; drawn = 0; if (watcher) watcher.disconnect(); list.replaceChildren(view); list.scrollTop = 0;
  }
  window.addEventListener('hashchange', show);

  /* icons only, like a phone app; the name is read out to screen readers and shown on hover */
  function nav(icon, label, fn) {
    return h('button', { type: 'button', 'data-nav': icon, 'aria-label': typeof label === 'string' ? label : 'Your progress', title: typeof label === 'string' ? label : 'Your progress', onclick: fn },
      ico(icon === 'plus' ? 'ig-plus' : icon), typeof label === 'string' ? null : label);
  }
  function home() {
    if (route) return go('');
    if (mode !== 'all') tabBar.querySelector('[data-mode=all]').click();
    else if (list.scrollTop > 5) list.scrollTo({ top: 0, behavior: 'smooth' });
    else render();
  }
  function build() {
    var tabs = h('div', { 'class': 'fd-row fd-feeds', role: 'group', 'aria-label': 'Feeds' });
    [['all', 'For you'], ['follow', 'Following']].forEach(function (m) {
      tabs.appendChild(h('button', { type: 'button', 'class': 'fd-tab', 'data-mode': m[0], 'aria-pressed': String(m[0] === mode), text: m[1], onclick: function (e) {
        mode = m[0]; [].forEach.call(tabs.children, function (b) { b.setAttribute('aria-pressed', String(b === e.currentTarget)); }); render();
      } }));
    });
    tabBar = tabs; meter = h('div', { 'class': 'fd-day' }); goal = h('span', { text: '' });
    bar = h('div', { 'class': 'fd-row fd-rings', role: 'group', 'aria-label': 'Stories' });
    chip = h('button', { type: 'button', hidden: true });
    var logo = h('a', { 'class': 'fd-logo', href: '../index.html', 'aria-label': 'Home', onclick: function (e) {
      if (route) { e.preventDefault(); go(''); }
      else if (list.scrollTop > 5) { e.preventDefault(); list.scrollTo({ top: 0, behavior: 'smooth' }); }
    } });
    logo.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + String(conf.spark).replace(/[^A-Za-z0-9 .-]/g, '') + '"/></svg>';
    logo.appendChild(h('span', {}, h('b', { text: conf.left }), conf.right));
    logo.appendChild(h('small', { text: conf.slogan || 'Community' }));
    list = h('main', { 'class': 'fd-list', tabindex: '0' });
    list.addEventListener('scroll', function () { if (list.scrollHeight - list.scrollTop < list.clientHeight * 3) more(); }, { passive: true });
    var social_ = conf.community && dbReady;
    root.replaceChildren(h('div', { 'class': social_ ? 'fd has-social' : 'fd' },
      h('header', { 'class': 'fd-top' }, h('div', { 'class': 'fd-bar' }, logo,
        onlinePill = h('button', { type: 'button', 'class': 'fd-online', hidden: true, onclick: function () { go('settings'); } }),
        social_ ? h('button', { type: 'button', 'class': 'fd-ib fd-bell', 'aria-label': 'Notifications', title: 'Notifications', onclick: function () { go('notifications'); } }, ico('bell'), bellBadge = h('i', { 'class': 'fd-badge', hidden: true })) : null,
        social_ ? (dmButton = h('button', { type: 'button', 'class': 'fd-ib fd-bell', hidden: true, 'aria-label': 'Messages', title: 'Messages', onclick: function () { go('messages'); } }, ico('ig-send'), dmBadge = h('i', { 'class': 'fd-badge', hidden: true }))) : null,
        social_ ? h('button', { type: 'button', 'class': 'fd-ib', 'aria-label': 'Settings', title: 'Settings', onclick: function () { go('settings'); } }, ico('gear')) : null,
        h('button', { type: 'button', 'class': 'fd-ib fd-morebtn', 'aria-label': 'More', title: 'More', onclick: menu }, ico('more'))), tabs),
      list,
      h('nav', { 'class': 'fd-nav', 'aria-label': 'Community' }, meter,
        nav('home', 'Home', home), nav('search', 'Search', function () { go('search'); }), social_ ? nav('plus', 'Create', function () { compose(); }) : null,
        nav('ig-save', 'Saved', function () { go('saved'); }), social_ ? nav('user', 'Profile', function () { go('me'); }) : null)));
    watch(); ringBar(); paintDay();
    show(); list.focus({ preventScroll: true });
  }

  document.addEventListener('keydown', function (e) {
    if (!list || document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return;
    var step = e.key === 'ArrowDown' || e.key === 'j' ? 1 : e.key === 'ArrowUp' || e.key === 'k' ? -1 : 0;
    var c = current();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') return;          /* the arrows scroll freely; j and k jump from post to post */
    if (step) { e.preventDefault(); var t = c && (step > 0 ? c.nextElementSibling : c.previousElementSibling); if (t && t !== bar) t.scrollIntoView({ behavior: 'smooth' }); }
    else if (e.key === 'l' || e.key === 'c') { var b = c && c.querySelector('[data-act=' + (e.key === 'l' ? 'like' : 'comment') + ']'); if (b) { e.preventDefault(); b.click(); } }
  });

  /* ---------- the database part is optional: without it the feed still works ---------- */
  function connect() {
    if (!conf.url || !window.supabase) return Promise.resolve();
    sb = window.supabase.createClient(conf.url, conf.key, { auth: { persistSession: true, autoRefreshToken: true } });
    return q(sb.rpc('feed_counts')).then(function (rows) {
      dbReady = true;
      rows.forEach(function (r) { counts[r.item] = { likes: Number(r.likes), comments: Number(r.comments) }; });
      return Promise.all([
        sb.from('feed_overrides').select('item,action').limit(2000).then(function (r) { fixes = r.data || []; }),
        sb.from('feed_posts').select('item,kind,topic,body,source,created_at').eq('status', 'approved').order('created_at', { ascending: false }).limit(150).then(function (r) { canPost = !r.error; posts = r.data || []; }),   /* no table yet: no posting */
        sb.auth.getSession()]).then(function (res) { return res[2]; }).then(function (r) {
        user = r.data.session && r.data.session.user;
        if (!user) return;
        return q(sb.rpc('community_me')).then(function (m) { me = m && m.profile; staff = !!m && (m.role === 'admin' || m.role === 'editor'); admin = !!m && m.role === 'admin'; });
      }).then(loadCommunity);
    }).catch(function () {});
  }

  /* ---------- offline: a service worker keeps the app and what has been seen ---------- */
  function offline() {
    var bar_ = h('p', { 'class': 'fd-offline', role: 'status', text: 'You are offline. Showing what is saved on this device.' });
    function paint() {
      var header = document.querySelector('.fd-top');
      if (navigator.onLine) bar_.remove(); else if (header) header.appendChild(bar_);
      if (navigator.onLine && liveChat && liveChat.refresh) liveChat.refresh();
    }
    window.addEventListener('online', paint); window.addEventListener('offline', paint); paint();
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('sw.js').then(function () { return navigator.serviceWorker.ready; }).then(function (r) {
      var seen_ = performance.getEntriesByType('resource').map(function (x) { return x.name; }).filter(function (u) { return u.indexOf(location.origin) === 0; });
      r.active.postMessage({ cache: [location.href.split('#')[0]].concat(seen_) });
    }).catch(function () {});
  }
  gate(function () {
    var wait = new Promise(function (ok) { setTimeout(ok, 5000); });
    Promise.all([
      fetch('items.json?v=' + encodeURIComponent(conf.rev || '')).then(function (r) { if (!r.ok) throw new Error(); return r.json(); }),
      Promise.race([connect(), wait])
    ]).then(function (r) { items = r[0].items; stories = r[0].stories;
      if (!dbReady) { try { memberPosts = JSON.parse(localStorage.getItem('sn-feed-members') || '[]').map(function (x) { if (x[1]) counts[x[0].id] = x[1]; return x[0]; }); } catch (e) {} }
      var mine = posts.map(asItem);
      items = memberPosts.concat(mine, items);
      memberStories.forEach(function (i) { byId[i.id] = i; });
      fixes.forEach(function (f) {
        var i = items.findIndex(function (x) { return x.id === f.item; }); if (i < 0) return;
        if (f.action === 'hide') items.splice(i, 1);
        else { stories.topics.forEach(function (s) { if (s.cover === items[i].img) s.cover = ''; }); delete items[i].img; }
      });
      items.forEach(function (i) { byId[i.id] = i; }); build(); offline(); watchAlerts(); social(); })
      .catch(function () { root.replaceChildren(h('p', { 'class': 'fd-empty' }, 'The feed could not be loaded. Please check your connection and reload.')); });
  });
})();
