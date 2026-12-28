/* SparkNews editor: the Analytics window. Loaded on demand by editor.js. */
(function () {
  'use strict';
  window.SparkStats = { mount: mount };

  function mount(ctx) {
    var h = ctx.h, sb = ctx.sb, errText = ctx.errText, days = 30, root = h('div', { class: 'dash stats' });
    var names = null;
    try { names = new Intl.DisplayNames(['en'], { type: 'region' }); } catch (e) {}
    function country(c) { if (!c) return 'Unknown'; try { return names ? names.of(c) : c; } catch (e) { return c; } }
    function num(n) { return Number(n || 0).toLocaleString('en-GB'); }

    function card(label, value, note) { return h('div', { class: 'st-card' }, h('b', { text: num(value) }), h('span', { text: label }), note ? h('small', { text: note }) : null); }
    function table(title, rows, label, empty) {
      var max = rows.reduce(function (m, r) { return Math.max(m, r.visitors); }, 1);
      return h('div', { class: 'panel' }, h('h3', { text: title }), !rows.length ? h('p', { class: 'hint', text: empty || 'Nothing yet.' }) :
        h('table', { class: 'st-table' }, h('thead', {}, h('tr', {}, h('th', { text: '' }), h('th', { text: 'Visitors' }), h('th', { text: 'Views' }))),
          h('tbody', {}, rows.map(function (r) {
            var bar = h('i'); bar.style.width = Math.round(r.visitors / max * 100) + '%';
            return h('tr', {}, h('td', {}, bar, h('span', { text: label(r.name) })), h('td', { text: num(r.visitors) }), h('td', { text: num(r.views) }));
          }))));
    }
    function chart(daily) {
      var max = daily.reduce(function (m, d) { return Math.max(m, d.views); }, 1);
      return h('div', { class: 'panel' }, h('h3', { text: 'Per day' }), h('p', { class: 'hint', text: 'Dark: unique visitors. Light: page views. Point at a day for the figures.' }),
        h('div', { class: 'st-chart', role: 'img', 'aria-label': 'Visitors and page views per day' }, daily.map(function (d) {
          var v = h('i', { class: 'v' }), u = h('i', { class: 'u' });
          v.style.height = d.views / max * 100 + '%'; u.style.height = d.visitors / max * 100 + '%';
          return h('div', { title: d.day + ': ' + num(d.visitors) + ' visitors, ' + num(d.visits) + ' visits, ' + num(d.views) + ' views' }, v, u);
        })),
        h('div', { class: 'st-axis' }, h('span', { text: daily[0].day }), h('span', { text: daily[daily.length - 1].day })));
    }
    function csv(s) {
      var out = 'day,visitors,visits,views\n' + s.daily.map(function (d) { return [d.day, d.visitors, d.visits, d.views].join(','); }).join('\n') + '\n\ncountry,visitors,views\n' +
        s.countries.map(function (c) { return ['"' + country(c.name) + '"', c.visitors, c.views].join(','); }).join('\n');
      var a = h('a', { href: URL.createObjectURL(new Blob([out], { type: 'text/csv' })), download: 'sparknews-analytics-' + s.today + '.csv' });
      document.body.appendChild(a); a.click(); a.remove();
    }
    /* who is here right now; the database answers admins only, so the row stays hidden for everyone else */
    var live = h('div', { class: 'st-cards', 'aria-live': 'polite', hidden: true }), ticking = false;
    function tally() {
      sb.rpc('site_live_count').then(function (r) {
        if (r.error) { live.hidden = true; return; }
        live.hidden = false;
        live.replaceChildren(card('Online now', r.data.online, 'updates every 10 seconds'), card('Signed-in members online', r.data.signed_in), card('Members', r.data.members, num(r.data.joined_today) + ' joined in the last day'));
        if (!ticking) { ticking = true; var t = setInterval(function () { if (!live.isConnected) { clearInterval(t); ticking = false; } else if (!document.hidden) tally(); }, 10000); }
      });
    }
    tally();
    function draw(s) {
      var today = s.daily[s.daily.length - 1];
      var picks = h('div', { class: 'st-picks' }, [[1, 'Today'], [7, '7 days'], [30, '30 days'], [90, '90 days'], [365, '1 year']].map(function (p) {
        return h('button', { type: 'button', class: 'btn' + (p[0] === days ? ' primary' : ''), text: p[1], onclick: function () { days = p[0]; load(); } });
      }), h('button', { type: 'button', class: 'btn', text: 'Refresh', onclick: load }), h('button', { type: 'button', class: 'btn', text: 'Download CSV', onclick: function () { csv(s); } }));
      root.replaceChildren(
        h('h2', { text: 'Website analytics' }), live, picks,
        h('div', { class: 'st-cards' },
          card('Unique visitors', s.totals.visitors, days > 1 ? 'counted per day, added up' : null),
          card('Visits', s.totals.visits, 'a new one after 30 quiet minutes'),
          card('Page views', s.totals.views),
          card('Visitors today', today.visitors, num(today.views) + ' views'),
          card('On the site now', s.now, 'last 5 minutes')),
        chart(s.daily),
        h('div', { class: 'st-grid' },
          table('Countries', s.countries, country),
          table('Most visited pages', s.pages, function (p) { return p; }),
          table('Where visits come from', s.sources, function (r) { return r || 'Direct or unknown'; }),
          table('Devices', s.devices, function (d) { return d; })),
        h('p', { class: 'hint', text: 'No cookies. A visitor is recognised for one day only, so the same person on two days counts twice, and two people on one network with identical browsers can count once. Known robots and signed-in team members are left out. Browsers that block scripts are not counted. Days follow Vienna time.' }));
    }
    function load() {
      return sb.rpc('site_stats', { p_days: days }).then(function (r) {
        if (r.error) throw r.error;
        draw(r.data);
      }).catch(function (e) { root.replaceChildren(h('div', { class: 'msg err', text: errText(e) })); });
    }
    load();
    return root;
  }
})();
