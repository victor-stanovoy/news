/* SparkNews editor: Settings > Community promotion. The advert for the community app on the main pages, and a one-click announcement.
   Loaded on demand by editor.js. */
(function () {
  'use strict';
  window.SparkCommunity = { panel: panel };

  function panel(ctx) {
    var h = ctx.h, field = ctx.field, check = ctx.check, V = ctx.V, mark = ctx.mark;
    var C = V.community_promo = V.community_promo || {};
    var D = { enabled: false, where: ['home', 'article'], style: 'night', phone: true, badge: 'New',
      headline: 'Your story deserves more than a comment section.',
      text: 'Write posts, share 24-hour stories, follow writers you like and join the conversation. The best posts are published right here on the main website.',
      button: 'Open the community app' };
    Object.keys(D).forEach(function (k) { if (C[k] === undefined) C[k] = D[k]; });
    if (!Array.isArray(C.where)) C.where = D.where.slice();

    function txt(key, max, ph) { var i = h('input', { type: 'text', maxlength: String(max), placeholder: ph || '', oninput: function () { C[key] = i.value; mark(); } }); i.value = C[key] || ''; return i; }
    var on = check('Show the community advert on the main website', !!C.enabled, function () { C.enabled = on.input.checked; mark(); });
    var phone = check('Show the phone picture of the app', C.phone !== false, function () { C.phone = phone.input.checked; mark(); });
    var style = h('select', { onchange: function () { C.style = style.value; mark(); } },
      [['night', 'Night: deep blue and purple'], ['spark', 'Spark: bold red'], ['paper', 'Paper: calm and light']].map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
    style.value = C.style || 'night';
    var where = h('div', { class: 'checks' }, [['home', 'Home page, a big banner with the phone'], ['article', 'Under every article, a slim banner'], ['section', 'At the bottom of every section page']].map(function (w) {
      var c = check(w[1], C.where.indexOf(w[0]) >= 0, function () {
        var i = C.where.indexOf(w[0]);
        if (c.input.checked && i < 0) C.where.push(w[0]); else if (!c.input.checked && i >= 0) C.where.splice(i, 1);
        mark();
      });
      return c.box;
    }));
    var msg = h('p', { class: 'hint' });
    var annBtn = h('button', { class: 'btn', type: 'button', text: 'Also add a bar announcement', onclick: function () {
      V.announcements = V.announcements || [];
      V.announcements.push({ id: Math.random().toString(36).slice(2, 10), text: 'The ' + (V.site_name || 'SparkNews') + ' community is open: write, share stories and join in.', style: 'info', mode: 'bar', where: 'all',
        enabled: true, dismissible: true, link: 'community/index.html', link_label: 'Join now' });
      mark(); msg.className = 'hint ok'; msg.textContent = 'Added. Edit it under "Announcements" below. Press "Save settings", then "Update website".';
    } });
    return h('section', { class: 'panel' }, h('h3', { text: 'Community promotion' }),
      h('p', { class: 'hint', text: 'A designed advert that sends visitors to the community app. The community itself is switched on in site.json ("community"), and needs supabase/community.sql and supabase/community-app.sql.' }),
      on.box, field('Where it appears', where),
      field('Look', style), phone.box,
      h('div', { class: 'row2' }, field('Small label (empty = none)', txt('badge', 24, 'New')), field('Button text', txt('button', 40, 'Open the community app'))),
      field('Headline', txt('headline', 90)), field('Text', txt('text', 260)),
      h('div', { class: 'btnrow' }, annBtn), msg,
      h('p', { class: 'hint', text: 'Takes effect after "Save settings" and "Update website". Look at the home page to see it.' }));
  }
})();
