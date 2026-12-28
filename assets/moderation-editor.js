/* SparkNews editor: the Moderation window. Everything that waits for a decision, in one list. Loaded on demand by editor.js. */
(function () {
  'use strict';
  window.SparkModeration = { mount: mount };

  var REASONS = { pic: 'Picture does not match', wrong: 'Wrong or outdated', dull: 'Boring or low quality', offensive: 'Offensive', idea: 'Idea' };

  function mount(ctx) {
    var h = ctx.h, sb = ctx.sb, errText = ctx.errText, toast = ctx.toast, admin = ctx.role === 'admin';
    var list = h('div', {}), root = h('div', { class: 'dash' }, h('h2', { text: 'Moderation' }),
      h('p', { class: 'hint', text: 'Reports, suggestions and submissions from the Community, oldest first.' }),
      h('p', {}, h('a', { class: 'btn primary', href: '#/review', text: 'Sort old automatic posts' })), list);
    var titles = fetch('../feed/items.json').then(function (r) { return r.json(); }).then(function (d) {
      var map = {}; (d.items || d).forEach(function (i) { map[i.id] = i.title || i.text; }); return map;
    }).catch(function () { return {}; });

    function q(p) { return p.then(function (r) { if (r.error) throw r.error; return r.data || []; }); }
    /* a part whose database table has not been set up yet is simply empty; other failures are shown */
    function optional(p) { return q(p).catch(function (e) { if (/PGRST205|PGRST202|42P01|42883/.test(e.code || '')) return []; throw e; }); }
    function run(p) { p.then(function (r) { if (r.error) throw r.error; load(); }).catch(function (e) { toast(errText(e), true); }); }
    function button(label, fn, main) { return h('button', { type: 'button', class: 'btn' + (main ? ' primary' : ''), text: label, onclick: fn }); }
    function open(href) { return h('a', { class: 'btn', href: href, target: '_blank', text: 'Open' }); }
    function entry(at, kind, what, note, actions) {
      return { at: at || '', el: h('div', { class: 'panel' }, h('h3', { text: kind }), h('p', { text: what || '(removed)' }),
        note ? h('p', { class: 'hint', text: note }) : null, h('div', { class: 'btnrow' }, actions)) };
    }
    function hide(type, id) {
      var reason = window.prompt('Why? The author can see the reason.');
      if (reason) run(sb.rpc('community_moderate', { p_type: type, p_id: id, p_hide: true, p_reason: reason }));
    }

    function load() {
      Promise.all([
        titles,
        optional(sb.rpc('community_report_queue')),
        optional(sb.from('feed_reports').select('comment_id,created_at,comment:feed_comments(body,hidden)').order('created_at').limit(200)),
        optional(sb.from('feed_feedback').select('id,item,reason,note,snippet,created_at').eq('handled', false).order('created_at').limit(100)),
        optional(sb.from('feed_posts').select('id,kind,topic,body,source,created_at').eq('status', 'pending').order('created_at').limit(100)),
        admin ? optional(sb.from('community_posts').select('id,title,published_at').eq('status', 'published').eq('allow_main_site', true).eq('hidden', false).is('site_published_at', null).order('published_at').limit(100)) : []
      ]).then(function (res) {
        var map = res[0], all = [], seen = {};
        res[1].forEach(function (r) {
          all.push(entry(r.created_at, 'Reported ' + r.target_type, r.excerpt, r.reason, [
            button(r.target_type === 'profile' ? 'Block member' : 'Hide it', function () { hide(r.target_type, r.target_id); }, true),
            r.post_id ? open('../community/index.html#/p/' + r.post_id) : null,
            button('Dismiss', function () { run(sb.rpc('community_report_close', { p_id: r.id })); })]));
        });
        res[2].forEach(function (r) {
          if (seen[r.comment_id]) return; seen[r.comment_id] = true;
          all.push(entry(r.created_at, 'Reported comment', r.comment && r.comment.body, '', [
            button('Hide it', function () { run(sb.rpc('feed_moderate', { p_id: r.comment_id, p_hide: true })); }, true),
            button('Keep it', function () { run(sb.rpc('feed_moderate', { p_id: r.comment_id, p_hide: false })); })]));
        });
        res[3].forEach(function (r) {
          function act(a) { return function () { run(sb.rpc('feed_act', { p_id: r.id, p_action: a })); }; }
          all.push(entry(r.created_at, 'Reader says: ' + (REASONS[r.reason] || r.reason), r.item ? map[r.item] || r.snippet : r.note, r.item ? r.note : '', [
            r.item ? button('Remove post', act('hide'), true) : null, r.item ? button('Remove picture', act('nopic')) : null, button('Dismiss', act('dismiss'))]));
        });
        res[4].forEach(function (p) {
          function act(s) { return function () { run(sb.rpc('feed_post_act', { p_id: p.id, p_status: s })); }; }
          all.push(entry(p.created_at, 'New anonymous ' + p.kind + ' \u00b7 ' + p.topic, p.body, p.source ? 'Source: ' + p.source : '', [
            button('Approve', act('approved'), true), button('Reject', act('removed'))]));
        });
        res[5].forEach(function (p) {
          all.push(entry(p.published_at, 'Offered to the main website', p.title, 'Open the post to publish it.', [open('../community/index.html#/p/' + p.id)]));
        });
        all.sort(function (a, b) { return a.at < b.at ? -1 : a.at > b.at ? 1 : 0; });
        list.replaceChildren.apply(list, all.length ? all.map(function (e) { return e.el; }) : [h('p', { class: 'hint', text: 'Nothing is waiting.' })]);
      }).catch(function (e) { list.replaceChildren(h('div', { class: 'msg err', text: errText(e) })); });
    }
    load();
    return root;
  }
})();
