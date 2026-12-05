/* SparkNews editor: Settings > Advertising. Image, GIF/video, text and Google AdSense banners, placed on the main website
   and/or chosen partner sites. Loaded on demand by editor.js. */
(function () {
  'use strict';
  window.SparkAds = { panel: panel };

  function panel(ctx) {
    var h = ctx.h, field = ctx.field, check = ctx.check, V = ctx.V, mark = ctx.mark, upload = ctx.upload;
    var A = V.ads = V.ads || { enabled: false, items: [] }; if (!Array.isArray(A.items)) A.items = [];
    var KINDS = [['image', 'Image banner'], ['media', 'GIF or video (silent, no controls)'], ['text', 'Text ad'], ['adsense', 'Google AdSense']];
    var WHERE = [['top', 'Top of the page (most noticed)'], ['home', 'Home page, below the first block'], ['article', 'Under the article text'], ['strip', 'Bottom of the page']];
    var SIZES = [['wide', 'Large banner (970 × 250)'], ['slim', 'Slim banner (728 × 90)'], ['box', 'Square box (300 × 250)']];
    var box = h('section', { class: 'panel adspanel' }), list = h('div', { class: 'annlist' });

    function sel(obj, key, opts, dflt) {
      var s = h('select', { onchange: function () { obj[key] = s.value; mark(); draw(); } }, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
      s.value = obj[key] || dflt; if (!obj[key]) obj[key] = dflt; return s;
    }
    function txt(obj, key, ph, max, type) {
      var i = h('input', { type: type || 'text', maxlength: String(max || 200), placeholder: ph || '', oninput: function () { obj[key] = i.value; mark(); } }); i.value = obj[key] || ''; return i;
    }
    function toLocalDT(iso) { if (!iso) return ''; var d = new Date(iso); if (isNaN(d)) return ''; var z = function (n) { return (n < 10 ? '0' : '') + n; }; return d.getFullYear() + '-' + z(d.getMonth() + 1) + '-' + z(d.getDate()) + 'T' + z(d.getHours()) + ':' + z(d.getMinutes()); }
    function when(obj, key) { var i = h('input', { type: 'datetime-local', value: toLocalDT(obj[key]), onchange: function () { var d = i.value ? new Date(i.value) : null; obj[key] = d && !isNaN(d) ? d.toISOString() : ''; mark(); } }); return i; }

    function sitesPicker(a) {
      if (!Array.isArray(a.sites) || !a.sites.length) a.sites = ['main'];
      var wrap = h('div', { class: 'checks' });
      var partners = (V.partners || []).filter(function (p) { return p && p.slug; });
      function add(val, label) {
        var c = check(label, a.sites.indexOf(val) >= 0 || a.sites.indexOf('all') >= 0, function () {
          var set = a.sites.filter(function (x) { return x !== 'all'; });
          if (a.sites.indexOf('all') >= 0) set = ['main'].concat(partners.map(function (p) { return p.slug; }));
          var i = set.indexOf(val); if (c.input.checked && i < 0) set.push(val); if (!c.input.checked && i >= 0) set.splice(i, 1);
          a.sites = set; mark();
        });
        wrap.appendChild(c.box);
      }
      add('main', 'Main website');
      partners.forEach(function (p) { add(p.slug, 'Partner: ' + (p.name || p.slug)); });
      if (!partners.length) wrap.appendChild(h('p', { class: 'hint', text: 'No partner sites yet. Add them under Partner sites in Settings and they appear here.' }));
      return wrap;
    }

    function item(a, i) {
      var kind = sel(a, 'kind', KINDS, 'image');
      var body = [];
      if (a.kind === 'image' || a.kind === 'media') {
        var img = txt(a, 'image', a.kind === 'media' ? 'https://…/ad.mp4, .webm or .gif' : 'https://…/banner.jpg or .gif', 500);
        var up = upload ? h('button', { class: 'btn', type: 'button', text: 'Upload image or GIF', onclick: function () {
          var f = h('input', { type: 'file', accept: 'image/*' });
          f.onchange = function () { if (!f.files[0]) return; upload(f.files[0]).then(function (u) { a.image = u; img.value = u; mark(); }, function (e) { alert(e && e.message || 'Upload failed'); }); };
          f.click(); } }) : null;
        body.push(field(a.kind === 'media' ? 'Video or GIF address (https)' : 'Picture address (https)', img, a.kind === 'media' ? 'MP4/WebM videos play silently on a loop with no controls. A GIF works too. Videos must be hosted somewhere else (paste the address).' : 'Best size: 1940 × 500 for the large banner. Animated GIFs work.'));
        if (up) body.push(h('div', { class: 'btnrow' }, up));
        if (a.kind === 'media') body.push(field('Still picture (optional, for visitors who asked for less motion)', txt(a, 'poster', 'https://…', 500)));
        body.push(h('div', { class: 'row2' }, field('Describe the picture (for screen readers)', txt(a, 'alt', 'e.g. Spring sale at Café Mozart', 140)), field('Link when clicked', txt(a, 'link', 'https://…', 400))));
      } else if (a.kind === 'text') {
        body.push(field('Headline', txt(a, 'headline', 'e.g. Study abroad? Ask us how', 90)));
        body.push(field('Text', txt(a, 'text', 'One or two short sentences', 220)));
        body.push(h('div', { class: 'row2' }, field('Link', txt(a, 'link', 'https://…', 400)), field('Button text', txt(a, 'cta', 'Learn more', 30))));
      } else {
        body.push(h('div', { class: 'row2' }, field('AdSense publisher ID', txt(a, 'client', 'ca-pub-1234567890123456', 40)), field('Ad slot ID', txt(a, 'slot', '1234567890', 20))));
        body.push(h('p', { class: 'hint', text: 'Google ads load only after the visitor allows "Advertising" in the privacy choices. Your site must be approved in AdSense, and AdSense may not approve partner domains.' }));
      }
      var on = check('Switched on', a.enabled !== false, function () { a.enabled = on.input.checked; mark(); });
      return h('div', { class: 'annitem' },
        h('div', { class: 'row2' }, field('Name (only you see it)', txt(a, 'name', 'e.g. Spring campaign', 60)), field('Type', kind)),
        body,
        h('div', { class: 'row2' }, field('Where on the page', sel(a, 'where', WHERE, 'top')), field('Size', sel(a, 'size', SIZES, 'wide'))),
        h('div', { class: 'row2' }, field('Look', sel(a, 'look', [['bold', 'Bold: strong colour frame that pulses gently'], ['plain', 'Plain: quiet frame']], 'bold')), field('Label shown to visitors', sel(a, 'label', [['Advertisement', 'Advertisement'], ['Sponsored', 'Sponsored']], 'Advertisement'))),
        field('Show on', sitesPicker(a), 'Tick the main website, one or several partner sites, or all.'),
        h('div', { class: 'row2' }, field('Starts (empty = right away)', when(a, 'start')), field('Ends (empty = until you stop it)', when(a, 'end'))),
        on.box, h('div', { class: 'btnrow' }, h('button', { class: 'btn danger', type: 'button', text: 'Delete this ad', onclick: function () { if (!window.confirm('Delete this ad?')) return; A.items.splice(i, 1); mark(); draw(); } })));
    }

    function draw() {
      list.replaceChildren.apply(list, A.items.map(item));
      if (!A.items.length) list.appendChild(h('p', { class: 'hint', text: 'No ads yet.' }));
    }
    var master = check('Show ads (nothing shows while this is off)', !!A.enabled, function () { A.enabled = master.input.checked; mark(); });
    box.appendChild(h('h3', { text: 'Advertising' }));
    box.appendChild(h('p', { class: 'hint', text: 'Banners are always labelled and sit in the flow of the page (no pop-ups). Visitors can turn ads off for the rest of the week by solving five riddles; the ads return next Monday. Takes effect after "Save settings" and "Update website". Only one ad per place on a page is shown: the first matching one in this list.' }));
    box.appendChild(master.box);
    /* ---- AdSense units for inside articles ---- */
    if (!Array.isArray(A.units)) A.units = [];
    if (!A.auto || typeof A.auto !== 'object') A.auto = { unit: '', after: 3 };
    var unitBox = h('div', { class: 'annlist' }), autoBox = h('div', {});
    var FORMATS = [['inarticle', 'In-article (fluid, recommended inside text)'], ['auto', 'Responsive display'], ['horizontal', 'Horizontal banner'], ['rectangle', 'Rectangle']];
    function drawUnits() {
      unitBox.replaceChildren.apply(unitBox, A.units.map(function (u, i) {
        return h('div', { class: 'annitem' },
          h('div', { class: 'row2' }, field('Unit name (for you)', txt(u, 'name', 'e.g. In-article 1', 60)), field('Ad slot ID (digits from AdSense)', txt(u, 'slot', '4232552063', 20))),
          h('div', { class: 'row2' }, field('Format', sel(u, 'format', FORMATS, 'inarticle')), field('Publisher ID (empty = the one above)', txt(u, 'client', 'ca-pub-\u2026', 40))),
          h('div', { class: 'btnrow' }, h('button', { class: 'btn danger', type: 'button', text: 'Delete unit', onclick: function () { if (!window.confirm('Delete this unit? Articles using it will use the first remaining unit.')) return; A.units.splice(i, 1); mark(); drawUnits(); drawAuto(); } })));
      }));
      if (!A.units.length) unitBox.appendChild(h('p', { class: 'hint', text: 'No units yet. Until you add one, articles use the site\u2019s standard in-article unit.' }));
    }
    function drawAuto() {
      var opts = [['', 'Off: only where I insert an ad in the article editor']].concat(A.units.filter(function (u) { return u.slot; }).map(function (u) { return [u.id, 'Automatically use: ' + (u.name || 'unit ' + u.slot)]; }));
      var uSel = h('select', { onchange: function () { A.auto.unit = uSel.value; mark(); } }, opts.map(function (o) { return h('option', { value: o[0], text: o[1] }); })); uSel.value = A.auto.unit || '';
      var n = h('input', { type: 'number', min: 1, max: 30, value: A.auto.after || 3, onchange: function () { A.auto.after = Math.max(1, Math.min(30, +n.value || 3)); mark(); } });
      autoBox.replaceChildren(field('Automatic ad in every article (without one inserted by hand)', uSel), field('Place it after paragraph number', n, 'Articles with too few paragraphs get none.'));
    }
    drawUnits(); drawAuto();
    var cl = txt(A, 'client', 'ca-pub-1234567890123456', 40);
    box.appendChild(h('h3', { text: 'Google AdSense units inside articles' }));
    box.appendChild(h('p', { class: 'hint', text: 'Create ad units in your AdSense account (Ads > By ad unit), then add each one here with its slot ID. In the article editor press "+ Insert ad here" and pick a unit, or let one be placed automatically.' }));
    box.appendChild(field('Your AdSense publisher ID', cl, 'Starts with ca-pub-. Leave empty to keep the site\u2019s current one.'));
    box.appendChild(unitBox);
    box.appendChild(h('div', { class: 'btnrow' }, h('button', { class: 'btn', type: 'button', text: 'Add an AdSense unit', onclick: function () {
      if (A.units.length >= 20) return; A.units.push({ id: Math.random().toString(36).slice(2, 10), name: '', slot: '', format: 'inarticle' }); mark(); drawUnits(); drawAuto(); } })));
    box.appendChild(autoBox);
    box.appendChild(h('h3', { text: 'Banners and other ads' }));
    box.appendChild(list);
    box.appendChild(h('div', { class: 'btnrow' }, h('button', { class: 'btn', type: 'button', text: 'New ad', onclick: function () {
      if (A.items.length >= 30) return;
      A.items.push({ id: Math.random().toString(36).slice(2, 10), kind: 'image', name: '', where: 'top', size: 'wide', look: 'bold', label: 'Advertisement', enabled: true, sites: ['main'] }); mark(); draw(); } })));
    draw();
    return box;
  }
})();
