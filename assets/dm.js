/* SparkNews messages: private chats between two people, and groups that members make.
   Only switches on when the database has the message tables (supabase/community-dm.sql). */
(function () {
  'use strict';
  window.SparkDM = function (ctx) {
    var h = ctx.h, ico = ctx.ico, q = ctx.q, toast = ctx.toast, fail = ctx.fail, sb = ctx.sb;
    var threads = [], ready = false, open_ = null, started = false;
    function uid() { return ctx.user().id; }
    function unread() { return threads.reduce(function (n, t) { return n + t.unread; }, 0); }
    function refresh() {
      return q(sb.rpc('dm_list')).then(function (rows) {
        var before = unread(), first = !ready;
        threads = rows || []; ready = true; ctx.changed(unread());
        if (!first && unread() > before) ctx.alert(threads.filter(function (t) { return t.unread; })[0]);
      });
    }
    /* asks once whether messages exist; if not, nothing else here ever shows */
    function start() {
      return refresh().then(function () {
        if (started) return; started = true;
        if (sb.channel) sb.channel('dm').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_messages' }, function () {
          if (open_) open_.load();
          refresh().catch(function () {});
        }).subscribe();
        setInterval(function () { if (open_ && !open_.box.isConnected) open_ = null; if (!document.hidden) { if (open_) open_.load(); refresh().catch(function () {}); } }, 25000);
      }, function () {});
    }
    function title(t) { return t.is_group ? t.name : t.members[0] ? t.members[0].display_name : 'Former member'; }
    function face(t) { return t.is_group || !t.members[0] ? h('span', { 'class': 'fd-av' }, ico('community')) : ctx.avatar(t.members[0]); }
    function head(text, extra) { return h('div', { 'class': 'fd-back' }, h('button', { type: 'button', 'aria-label': 'Back', text: '\u2039', onclick: function () { history.back(); } }), h('b', { text: text }), extra || null); }
    function button(label, fn, ghost) { return h('button', { type: 'button', 'class': 'fd-btn' + (ghost ? ' ghost' : ''), text: label, onclick: fn }); }

    function message(userId) { return q(sb.rpc('dm_open', { p_user: userId })).then(function (id) { return refresh().then(function () { ctx.go('dm/' + id); }); }).catch(fail); }

    function followers(d, box, draw) {
      q(sb.rpc('community_my_people', { p_followers: true })).then(function (rows) {
        if (!rows.length) return box.replaceChildren(h('p', { 'class': 'fd-note', text: 'You can message people who follow you. Nobody follows you yet: share something and they will find you.' }));
        draw(rows);
      }).catch(function (e) { d.close(); fail(e); });
    }
    function newMessage() {
      var d = ctx.sheet('New message'), box = h('div', { 'class': 'fd-people' }, h('p', { 'class': 'fd-note', text: 'Loading\u2026' })); d.appendChild(box);
      followers(d, box, function (rows) {
        box.replaceChildren.apply(box, rows.map(function (p) {
          return h('div', { 'class': 'fd-person-row' }, h('button', { type: 'button', 'class': 'fd-person', onclick: function () { d.close(); message(p.user_id); } }, ctx.avatar(p), h('span', {}, h('b', { text: p.display_name }), h('small', { text: '@' + p.handle }))));
        }));
      });
    }
    /* pick people for a new group, or more people for an existing one */
    function group(thread) {
      var d = ctx.sheet(thread ? 'Add people' : 'New group'), box = h('div', { 'class': 'fd-people' }, h('p', { 'class': 'fd-note', text: 'Loading\u2026' })); d.appendChild(box);
      followers(d, box, function (rows) {
        var have = {}; (thread ? thread.members : []).forEach(function (m) { have[m.user_id] = true; });
        rows = rows.filter(function (p) { return !have[p.user_id]; });
        var name = thread ? null : h('input', { 'class': 'fd-search', maxlength: 60, placeholder: 'Group name', 'aria-label': 'Group name' });
        var ticks = rows.map(function (p) { return h('input', { type: 'checkbox', value: p.user_id }); });
        var go_ = button(thread ? 'Add' : 'Create group', function () {
          var chosen = ticks.filter(function (t) { return t.checked; }).map(function (t) { return t.value; });
          if (!chosen.length) return toast('Choose at least one person.');
          if (name && !name.value.trim()) return toast('Give the group a name.');
          go_.disabled = true;
          var job = thread ? Promise.all(chosen.map(function (id) { return q(sb.rpc('dm_add', { p_thread: thread.id, p_user: id })); })).then(function () { return thread.id; })
            : q(sb.rpc('dm_create_group', { p_name: name.value.trim(), p_members: chosen }));
          job.then(function (id) { return refresh().then(function () { d.close(); ctx.go('dm/' + id); ctx.redraw(); }); }).catch(function (e) { go_.disabled = false; fail(e); });
        });
        box.replaceChildren.apply(box, (name ? [name] : []).concat(rows.length ? rows.map(function (p, i) {
          return h('label', { 'class': 'fd-person-row' }, h('span', { 'class': 'fd-person' }, ctx.avatar(p), h('span', {}, h('b', { text: p.display_name }), h('small', { text: '@' + p.handle }))), ticks[i]);
        }) : [h('p', { 'class': 'fd-note', text: 'Everyone who follows you is already here.' })], [go_]));
      });
    }

    function listPage() {
      var box = h('div', { 'class': 'fd-people' });
      function draw() {
        box.replaceChildren.apply(box, threads.length ? threads.map(function (t) {
          return h('div', { 'class': 'fd-person-row' + (t.unread ? ' new' : '') }, h('button', { type: 'button', 'class': 'fd-person', onclick: function () { ctx.go('dm/' + t.id); } }, face(t),
            h('span', {}, h('b', { text: title(t) }), h('small', { text: t.preview || 'No messages yet' }), h('small', { text: ctx.ago(t.last_at) }))),
            t.unread ? h('i', { 'class': 'fd-unread', text: String(t.unread) }) : null);
        }) : [h('p', { 'class': 'fd-note', text: 'No messages yet. Write to someone who follows you, or make a group.' })]);
      }
      draw(); refresh().then(draw, function () {});
      return h('div', { 'class': 'fd-page' }, head('Messages'), h('div', { 'class': 'fd-two' }, button('New message', newMessage), button('New group', function () { group(); }, true)), box);
    }

    function options(t) {
      var d = ctx.sheet(title(t)), box = h('div', { 'class': 'fd-clist' }); d.appendChild(box);
      function row(icon, label, fn) { box.appendChild(h('button', { type: 'button', 'class': 'fd-level', onclick: function () { d.close(); fn(); } }, ico(icon), h('span', {}, h('b', { text: label })))); }
      if (t.is_group) {
        t.members.forEach(function (m) { row('user', m.display_name, function () { ctx.go('u/' + m.user_id); }); });
        if (t.created_by === uid()) row('community', 'Add people', function () { group(t); });
        row('close', 'Leave group', function () { if (window.confirm('Leave this group?')) q(sb.rpc('dm_leave', { p_thread: t.id })).then(refresh).then(function () { ctx.go('messages'); }).catch(fail); });
      } else if (t.members[0]) {
        var other = t.members[0].user_id;
        row('user', 'View profile', function () { ctx.go('u/' + other); });
        q(sb.from('dm_blocks').select('target').eq('target', other)).then(function (rows) {
          var blocked = rows.length > 0;
          row('report', blocked ? 'Unblock' : 'Block', function () {
            q(blocked ? sb.from('dm_blocks').delete().eq('user_id', uid()).eq('target', other) : sb.from('dm_blocks').insert({ user_id: uid(), target: other }))
              .then(function () { toast(blocked ? 'Unblocked.' : 'Blocked. They cannot write to you.'); }).catch(fail);
          });
        }).catch(fail);
      }
    }

    function threadPage(id) {
      var box = h('div', { 'class': 'fd-page fd-chatpage' }, head('Messages'), h('p', { 'class': 'fd-empty', text: 'Loading\u2026' }));
      function build() {
        var t = threads.filter(function (x) { return x.id === id; })[0];
        if (!t) return box.replaceChildren(head('Messages'), h('p', { 'class': 'fd-empty', text: 'This chat is not available.' }));
        var seen = {}, who = {}; t.members.forEach(function (m) { who[m.user_id] = m; });
        var log = h('div', { 'class': 'fd-chatlog', role: 'log', 'aria-label': title(t) }), note = h('p', { 'class': 'fd-chatnote', text: 'No messages yet. Say hello.' });
        log.appendChild(note);
        function bubble(m) {
          var mine = m.author_id === uid(), a = who[m.author_id] || { display_name: 'Former member' }, tools = h('span', { 'class': 'fd-msgtools' });
          var row = h('div', { 'class': 'fd-msg' + (mine ? ' mine' : '') }, mine || !t.is_group ? null : ctx.avatar(a),
            h('div', {}, mine || !t.is_group ? null : h('small', { text: a.display_name }), window.SparkFields.rich(m.body, h('p'), function (n) { return '#u/@' + n; }),
              h('span', { 'class': 'fd-msgfoot' }, h('time', { text: new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }), tools)));
          tools.appendChild(h('button', { type: 'button', text: mine ? 'Delete' : 'Report', onclick: function () {
            if (mine) { if (window.confirm('Delete this message?')) q(sb.from('dm_messages').delete().eq('id', m.id)).then(function () { row.remove(); }).catch(fail); return; }
            if (window.confirm('Report this message? A moderator will be able to read it.')) q(sb.from('community_reports').insert({ reporter_id: uid(), target_type: 'dm', target_id: m.id, reason: 'Reported in a private chat' }))
              .then(function () { toast('Thank you. A moderator will look at it.'); }).catch(function (e) { if (e.code === '23505') toast('You have already reported this.'); else fail(e); });
          } }));
          return row;
        }
        function load() {
          return q(sb.from('dm_messages').select('id,author_id,body,created_at').eq('thread_id', id).order('created_at', { ascending: false }).limit(100)).then(function (rows) {
            if (!box.isConnected) return;
            var bottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80 || !Object.keys(seen).length, added = false;
            rows.slice().reverse().forEach(function (m) { if (!seen[m.id]) { seen[m.id] = added = true; note.remove(); log.appendChild(bubble(m)); } });
            if (added && bottom) log.scrollTop = log.scrollHeight;
            if (added && !document.hidden) q(sb.rpc('dm_read', { p_thread: id })).then(function () { t.unread = 0; ctx.changed(unread()); }).catch(function () {});
          }).catch(function () {});
        }
        var input = h('input', { maxlength: 1000, 'aria-label': 'Message', placeholder: 'Message\u2026', autocomplete: 'off' }), send = h('button', { type: 'submit', 'class': 'fd-btn', text: 'Send' });
        var form = h('form', { 'class': 'fd-chatform', onsubmit: function (e) {
          e.preventDefault(); var text = input.value.trim(); if (!text) return;
          send.disabled = true;
          q(sb.from('dm_messages').insert({ thread_id: id, body: text })).then(function () { input.value = ''; return load(); }).catch(fail).then(function () { send.disabled = false; input.focus(); });
        } }, input, send);
        window.SparkFields.mention(input, sb);
        box.replaceChildren(head(title(t), h('button', { type: 'button', 'class': 'fd-textbtn fd-dmmore', 'aria-label': 'Chat options', onclick: function () { options(t); } }, ico('more'))),
          h('div', { 'class': 'fd-chat' }, log, form));
        open_ = { box: box, load: load };
        load();
      }
      refresh().then(build, function () { box.replaceChildren(head('Messages'), h('p', { 'class': 'fd-empty', text: 'You seem to be offline.' })); });
      return box;
    }
    return { start: start, ready: function () { return ready; }, unread: unread, message: message, listPage: listPage, threadPage: threadPage };
  };
})();
