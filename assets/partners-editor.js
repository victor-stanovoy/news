/* SparkNews Partner sites: each partner's website has its own design, pages, stories and staff.
   Admins see every website; a partner's manager sees their own. */
window.SparkPartners = (function () {
  'use strict';
  var ROLE = { manager: 'Manager', editor: 'Editor', writer: 'Writer' };
  var ROLE_HELP = { manager: 'Changes the design and pages, publishes stories and manages editors and writers.', editor: 'Writes and publishes stories on this website.', writer: 'Writes drafts. An editor or manager publishes them.' };

  function mount(ctx) {
    var h = ctx.h, sb = ctx.sb, toast = ctx.toast, errText = ctx.errText, me = ctx.me, field = ctx.field;
    var admin = me.role === 'admin';
    var base = String((ctx.cfg.site && ctx.cfg.site.base_url) || '').replace(/\/+$/, '');
    var ROOT = ctx.cfg.root || '../', only = me.partner || '';          /* inside a partner's own editor only that website shows */
    function editorUrl(slug) { return new URL(ROOT + 'p/' + slug + '/editor/', location.href).href; }
    var box = h('div', { class: 'dash psites' }, h('div', { class: 'empty', text: 'Loading\u2026' }));
    var sites = [], cur = null, tab = 'design', dirty = false, secrets = {};
    var wanted = new URLSearchParams(location.search).get('site') || '';

    function setDirty(v) {
      dirty = v; (v ? ctx.mark : ctx.clearDirty)();
      var d = box.querySelector('.dirty'); if (d) d.textContent = v ? 'Unsaved changes' : '';
    }
    function missingSql(msg) { return /does not exist|schema cache|Could not find/i.test(msg || '') ? 'Partner websites are not set up yet: run supabase/partner-sites.sql in the Supabase SQL Editor, then reload.' : msg; }
    function fail(r) { toast(missingSql(errText(r.error)), true); }

    function load(select) {
      return sb.from('site_settings').select('data').eq('id', 1).maybeSingle().then(function (r) {
        if (r.error) return box.replaceChildren(h('div', { class: 'msg err', text: missingSql(errText(r.error)) }));
        sites = ((r.data && r.data.data && r.data.data.partners) || []).filter(function (p) { return p && p.slug && (only ? p.slug === only : admin); });
        var pick = select || (cur && cur.slug) || wanted;
        cur = copy(sites.filter(function (p) { return p.slug === pick; })[0] || sites[0] || null);
        draw();
      });
    }
    function copy(o) { return o ? JSON.parse(JSON.stringify(o)) : null; }
    function open(slug) {
      if (dirty && !confirm('You have unsaved changes. Leave them?')) return;
      setDirty(false); cur = copy(sites.filter(function (p) { return p.slug === slug; })[0]); draw();
    }

    function save(btn) {
      var p = cur;
      if (btn) btn.disabled = true;
      sb.rpc('partner_site_save', { p_slug: p.slug, p_data: p }).then(function (r) {
        if (btn) btn.disabled = false;
        if (r.error) return fail(r);
        setDirty(false); toast('Saved. The website updates after the next website update (automatic when instant updates are on).'); load(p.slug);
      });
    }

    /* ---------------------------------------------------------------- form bits: all write straight into cur */
    function at(path) { var o = cur; for (var i = 0; i < path.length - 1; i++) { if (!o[path[i]] || typeof o[path[i]] !== 'object') o[path[i]] = {}; o = o[path[i]]; } return [o, path[path.length - 1]]; }
    function changed() { setDirty(true); preview(); }
    function input(path, attrs) {
      var t = at(path.split('.')), i = h('input', { type: 'text', value: t[0][t[1]] == null ? '' : t[0][t[1]] });
      Object.keys(attrs || {}).forEach(function (k) { i.setAttribute(k, attrs[k]); });
      i.addEventListener('input', function () { t[0][t[1]] = i.value; changed(); }); return i;
    }
    function area(path, rows, ph) {
      var t = at(path.split('.')), a = h('textarea', { rows: rows, placeholder: ph || '' }); a.value = t[0][t[1]] || '';
      a.addEventListener('input', function () { t[0][t[1]] = a.value; changed(); }); return a;
    }
    function select(path, options) {
      var t = at(path.split('.')), s = h('select', {}, options.map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
      s.value = t[0][t[1]] || options[0][0]; s.addEventListener('change', function () { t[0][t[1]] = s.value; changed(); }); return s;
    }
    function imageField(label, path, hint) {
      var i = input(path, { type: 'url', placeholder: 'https://\u2026 or upload', maxlength: 400 });
      var file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', style: 'display:none' });
      file.addEventListener('change', function () {
        var f = file.files && file.files[0]; if (!f) return;
        toast('Uploading\u2026');
        ctx.upload(f).then(function (u) { i.value = u; i.dispatchEvent(new Event('input')); toast('Uploaded. Save to keep it.'); }, function (e) { toast(errText(e), true); });
      });
      return field(label, h('div', { class: 'uprow' }, i, h('button', { class: 'btn', type: 'button', text: 'Upload', onclick: function () { file.click(); } }), file), hint);
    }
    function panel(title) { return h('section', { class: 'panel' }, h('h3', { text: title }), [].slice.call(arguments, 1)); }

    /* ---------------------------------------------------------------- live preview */
    var prevBox = h('div', { class: 'pmock' }), stories = [];
    function preview() {
      if (!cur) return;
      var p = cur, accent = /^#[0-9a-f]{6}$/i.test(p.accent || '') ? p.accent : '#d92c2c', w = p.welcome || {}, n = p.notice || {};
      var fonts = { serif: 'Georgia, serif', rounded: 'ui-rounded, "Trebuchet MS", sans-serif', mono: 'ui-monospace, Menlo, monospace' };
      prevBox.style.setProperty('--pa', accent);
      prevBox.style.fontFamily = fonts[p.font] || 'system-ui, sans-serif';
      var https = function (u) { return /^https:\/\//i.test(u || ''); };
      prevBox.replaceChildren(
        n.text ? h('div', { class: 'pm-note', text: n.text }) : '',
        h('header', { class: 'pm-head' + (p.header === 'solid' ? ' solid' : '') },
          https(p.logo) ? h('img', { src: p.logo, alt: '' }) : h('b', { text: p.name || p.slug }),
          h('nav', {}, ['Home'].concat((p.pages || []).map(function (x) { return x.title; }), (p.menu || []).map(function (x) { return x.label; })).filter(Boolean).map(function (x) { return h('span', { text: x }); }))),
        w.title || w.text || https(w.image) ? h('div', { class: 'pm-welcome', style: https(w.image) ? 'background-image:linear-gradient(#0008,#0008),url("' + w.image.replace(/"/g, '%22') + '")' : '' },
          h('h4', { text: w.title || '' }), h('p', { text: w.text || '' }), w.button ? h('i', { text: w.button }) : null) : '',
        h('div', { class: 'pm-grid' }, (stories.length ? stories.slice(0, 4) : [{ title: 'Your stories appear here' }]).map(function (a) { return h('div', {}, h('em'), h('span', { text: a.title })); })),
        h('footer', { class: 'pm-foot' }, h('span', { text: p.footer || p.name || '' }), p.powered === false ? '' : h('small', { text: 'Powered by SparkNews' })));
    }

    /* ---------------------------------------------------------------- tabs */
    function designTab() {
      var accent = h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(cur.accent || '') ? cur.accent : '#d92c2c', 'aria-label': 'Pick a colour' });
      var accentText = input('accent', { maxlength: 7, placeholder: '#1a73e8' });
      accent.addEventListener('input', function () { accentText.value = accent.value; accentText.dispatchEvent(new Event('input')); });
      var powered = h('input', { type: 'checkbox' }); powered.checked = cur.powered !== false;
      powered.addEventListener('change', function () { cur.powered = powered.checked; changed(); });
      return [
        panel('Look',
          imageField('Logo (replaces the name in the header)', 'logo', 'A transparent PNG works best.'),
          h('div', { class: 'row2' }, field('Colour', h('div', { class: 'uprow' }, accentText, accent)), field('Lettering', select('font', [['', 'Standard'], ['serif', 'Newspaper (serif)'], ['rounded', 'Rounded'], ['mono', 'Typewriter']]))),
          field('Header', select('header', [['', 'Light'], ['solid', 'Filled with your colour']]))),
        panel('Words',
          field('Tagline', input('tagline', { maxlength: 120 })),
          field('About this website', area('about', 5, 'Who you are. Shown on the About page. Headings start with ##, lists with -')),
          field('Footer text', input('footer', { maxlength: 400 })),
          field('Contact (https:// or mailto:)', input('contact', { placeholder: 'mailto:hello@example.org', maxlength: 400 }))),
        panel('Welcome block on the front page',
          field('Headline', input('welcome.title', { maxlength: 120 })), field('Text', area('welcome.text', 2)),
          imageField('Background picture', 'welcome.image'),
          h('div', { class: 'row2' }, field('Button text', input('welcome.button', { maxlength: 40 })), field('Button link', input('welcome.link', { type: 'url', maxlength: 400 })))),
        panel('Notice bar and social links',
          field('Notice at the top of every page (empty = none)', input('notice.text', { maxlength: 240 })), field('Notice link (optional)', input('notice.link', { type: 'url' })),
          h('div', { class: 'row2' }, field('Instagram', input('social.instagram', { type: 'url' })), field('YouTube', input('social.youtube', { type: 'url' }))),
          h('div', { class: 'row2' }, field('TikTok', input('social.tiktok', { type: 'url' })), field('Own website', input('social.website', { type: 'url' }))),
          h('label', { class: 'check' }, powered, 'Show "Powered by SparkNews" and the link back'))
      ];
    }

    function repeater(key, max, blank, addText, fields) {
      var wrap = h('div');
      function rows() {
        if (!Array.isArray(cur[key])) cur[key] = [];
        var list = cur[key];
        function move(i, d) { var j = i + d; if (j < 0 || j >= list.length) return; var t = list[i]; list[i] = list[j]; list[j] = t; changed(); rows(); }
        wrap.replaceChildren.apply(wrap, list.map(function (r, i) {
          return h('div', { class: 'tr' }, fields(r),
            h('div', { class: 'btnrow' },
              h('button', { class: 'btn', type: 'button', text: '\u2191', title: 'Move up', onclick: function () { move(i, -1); } }),
              h('button', { class: 'btn', type: 'button', text: '\u2193', title: 'Move down', onclick: function () { move(i, 1); } }),
              h('button', { class: 'btn danger', type: 'button', text: 'Remove', onclick: function () { list.splice(i, 1); changed(); rows(); } })));
        }).concat([list.length < max ? h('button', { class: 'btn', type: 'button', text: addText, onclick: function () { list.push(copy(blank)); changed(); rows(); } }) : '']));
      }
      rows(); return wrap;
    }
    function bound(row, key, el) { el.value = row[key] || ''; el.addEventListener('input', function () { row[key] = el.value; changed(); }); return el; }

    function pagesTab() {
      var sections = h('input', { type: 'text', value: (cur.sections || []).join(', '), placeholder: 'e.g. School, Sport, Culture' });
      sections.addEventListener('input', function () { cur.sections = sections.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean); changed(); });
      var count = h('input', { type: 'number', min: 0, max: 20, value: cur.home_sections == null ? '' : cur.home_sections, placeholder: 'as on the main site' });
      count.addEventListener('input', function () { cur.home_sections = count.value === '' ? null : Math.max(0, Math.min(20, parseInt(count.value, 10) || 0)); changed(); });
      return [
        panel('Your own pages', h('p', { class: 'hint', text: 'Each page gets a link in the menu. Headings start with ##, lists with -.' }),
          repeater('pages', 12, { title: '', body: '' }, '+ Add a page', function (r) {
            return [field('Page title', bound(r, 'title', h('input', { type: 'text', maxlength: 80 }))), field('Text', bound(r, 'body', h('textarea', { rows: 6, maxlength: 12000 })))];
          })),
        panel('Extra menu links',
          repeater('menu', 8, { label: '', url: '' }, '+ Add a link', function (r) {
            return h('div', { class: 'row2' }, field('Name', bound(r, 'label', h('input', { type: 'text', maxlength: 40 }))), field('Address (https://)', bound(r, 'url', h('input', { type: 'url', maxlength: 400 }))));
          })),
        panel('Front page and sections',
          field('Which stories appear', select('content', [['all', 'Your stories and SparkNews stories'], ['own', 'Only your own stories']])),
          field('Section order in the menu', sections, 'Separated by commas.'),
          field('Sections shown on the front page', count))
      ];
    }

    function storiesTab() {
      var list = h('div', { class: 'tlist' }, h('div', { class: 'empty', text: 'Loading\u2026' }));
      loadStories().then(function () {
        list.replaceChildren.apply(list, stories.length ? stories.map(function (a) {
          return h('a', { class: 'trow pstory', href: 'articles.html#/edit/' + a.id }, h('b', { text: a.title || '(untitled)' }), h('i', { class: 'badge ' + a.status, text: a.taken_down ? 'taken down' : a.status }));
        }) : [h('div', { class: 'empty', text: 'No stories yet.' })]);
      });
      var slug = cur.slug;
      return [panel('Stories on this website',
        h('div', { class: 'btnrow' }, h('a', { class: 'btn primary', href: 'articles.html#/new', text: '+ New story for this website', onclick: function () { try { sessionStorage.setItem('sn-new-partner', slug); } catch (e) { /* the form lets them choose */ } } })),
        list)];
    }
    function loadStories() {
      var slug = cur.slug;
      return sb.from('articles').select('id,title,status,taken_down,updated_at').eq('partner_label', slug).order('updated_at', { ascending: false }).limit(200).then(function (r) {
        if (!cur || cur.slug !== slug) return;
        stories = r.data || []; preview();
      });
    }

    function staffTab() {
      var slug = cur.slug, list = h('div', { class: 'tlist' }), result = h('div');
      var makePassword = window.SparkTeam.makePassword;
      var roles = admin ? ['writer', 'editor', 'manager'] : ['writer', 'editor'];
      function roleSelect(v) { var s = h('select', { 'aria-label': 'Role' }, roles.map(function (r) { return h('option', { value: r, text: ROLE[r] }); })); s.value = v; return s; }
      function copyText(t) { navigator.clipboard.writeText(t).then(function () { toast('Copied'); }, function () { toast('Could not copy. Select the text and copy it yourself.', true); }); }
      function handOver(email, name, pw) {
        var text = 'Hello' + (name ? ' ' + name : '') + ',\n\nYour account for ' + cur.name + ' is ready.\n\nSign in: ' + editorUrl(slug) + '\nEmail: ' + email + '\nTemporary password: ' + pw + '\n\nYou will be asked to choose your own password when you first sign in.';
        result.replaceChildren(h('div', { class: 'msg ok handover' }, h('b', { text: 'Temporary password for ' + email }), h('p', {}, h('code', { class: 'pw', text: pw })), h('p', { text: 'It is shown only now. Tell it to them, or send it.' }),
          h('div', { class: 'btnrow' }, h('button', { class: 'btn', type: 'button', text: 'Copy password', onclick: function () { copyText(pw); } }), h('button', { class: 'btn', type: 'button', text: 'Copy whole message', onclick: function () { copyText(text); } }),
            h('a', { class: 'btn', text: 'Write the email', href: 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent('Your ' + cur.name + ' account') + '&body=' + encodeURIComponent(text) }))));
      }
      function refresh() {
        sb.rpc('partner_staff_list', { p_slug: slug }).then(function (r) {
          if (r.error) return list.replaceChildren(h('div', { class: 'msg err', text: missingSql(errText(r.error)) }));
          var rows = r.data || [];
          list.replaceChildren.apply(list, rows.length ? rows.map(function (m) {
            var who = m.name || m.email, locked = !admin && m.role === 'manager', self = m.user_id === me.id;
            var sel = locked ? h('span', { text: ROLE[m.role] }) : roleSelect(m.role);
            if (!locked) sel.addEventListener('change', function () {
              sb.rpc('partner_staff_set', { p_slug: slug, p_email: m.email, p_role: sel.value, p_name: null }).then(function (r) { if (r.error) fail(r); else toast('Saved'); refresh(); });
            });
            return h('div', { class: 'trow' },
              h('div', {}, h('b', { text: who }), h('small', { text: m.name ? m.email : '' }), h('small', { class: 'st ' + (m.must_change ? 'wait' : 'ok'), text: m.must_change ? 'Has not replaced the temporary password' : 'Active' })),
              sel,
              h('div', { class: 'tbtns' },
                admin && m.can_reset && !self ? h('button', { class: 'btn', type: 'button', text: 'New temporary password', onclick: function () {
                  if (!confirm('Replace the password of ' + who + ' with a new temporary one?')) return;
                  var pw = makePassword();
                  ctx.call('team-accounts', { action: 'reset', partner: slug, user_id: m.user_id, password: pw }).then(function (j) { if (j.error) return toast(j.error, true); handOver(m.email, m.name, pw); refresh(); });
                } }) : null,
                !locked && !self ? h('button', { class: 'btn danger', type: 'button', text: 'Remove', onclick: function () {
                  if (!confirm('Remove ' + who + ' from this website?')) return;
                  sb.rpc('partner_staff_remove', { p_slug: slug, p_user: m.user_id }).then(function (r) { if (r.error) fail(r); refresh(); });
                } }) : null));
          }) : [h('div', { class: 'empty', text: 'Nobody yet. Add the first person.' })]);
        });
      }
      var email = h('input', { type: 'email', required: true, placeholder: 'person@example.com', autocomplete: 'off' });
      var name = h('input', { type: 'text', maxlength: 80, autocomplete: 'off', placeholder: 'Name' });
      var role = roleSelect('writer'), help = h('small', { class: 'hint', text: ROLE_HELP.writer });
      role.addEventListener('change', function () { help.textContent = ROLE_HELP[role.value]; });
      var pw = h('input', { type: 'text', required: true, minlength: 10, maxlength: 72, autocomplete: 'off', value: makePassword() });
      var add = h('button', { class: 'btn primary', type: 'submit', text: 'Add to this website' });
      var form = h('form', { class: 'tadd', onsubmit: function (ev) {
        ev.preventDefault(); add.disabled = true; result.replaceChildren();
        var e = email.value.trim(), n = name.value.trim(), p = pw.value;
        if (!admin) {                      /* managers add people who already have an account; SparkNews admins create new ones */
          return sb.rpc('partner_staff_set', { p_slug: slug, p_email: e, p_role: role.value, p_name: n || null }).then(function (r) {
            add.disabled = false;
            if (r.error) return fail(r);
            toast('Added'); email.value = ''; name.value = ''; refresh();
          });
        }
        ctx.call('team-accounts', { action: 'add', partner: slug, email: e, name: n, role: role.value, password: p }).then(function (j) {
          add.disabled = false;
          if (j.error) return toast(j.error, true);
          if (j.existing) result.replaceChildren(h('div', { class: 'msg info', text: e + ' already had an account, so it was added and keeps its own password.' }));
          else handOver(e, n, p);
          email.value = ''; name.value = ''; pw.value = makePassword(); refresh();
        });
      } }, field('Email', email), field('Name (optional)', name), field('Role', role), help, admin ? field('Temporary password', pw, 'They must replace it the first time they sign in.') : h('p', { class: 'hint', text: 'You can add people who already have a SparkNews account. For a new account, ask a SparkNews admin.' }), add);
      refresh();
      return [result, panel('Staff of this website', h('p', { class: 'hint', text: 'These people only see this website. They cannot open anything else in SparkNews.' }), list), panel('Add a person', form)];
    }

    function setupTab() {
      var slug = cur.slug, embed = (base || 'https://YOUR-SITE') + '/p/' + slug + '/index.html';
      var snippet = '<iframe src="' + embed + '" width="100%" height="900" style="border:0" loading="lazy" allow="autoplay; fullscreen" title="' + String(cur.name || '').replace(/"/g, '') + '"></iframe>';
      var pwIn = h('input', { type: 'password', autocomplete: 'new-password', maxlength: 100, placeholder: secrets[slug] ? 'A password is set. Type a new one to change it.' : 'At least 10 characters' });
      function setPw(v) {
        if (v && v.length < 10) return toast('Use at least 10 characters.', true);
        sb.rpc('partner_password_set', { p_slug: slug, p_password: v }).then(function (r) { if (r.error) return fail(r); secrets[slug] = !!v; toast(v ? 'Password saved' : 'Password removed'); draw(); });
      }
      return [
        panel('Address and access',
          field('Website name', input('name', { maxlength: 80 })),
          field('Own address elsewhere (optional)', input('url', { type: 'url', maxlength: 300, placeholder: 'empty = hosted by SparkNews' }), 'Only if the partner runs their own website. Use {slug} for the story name.'),
          field('Their stories on the main SparkNews website', select('main', [['redirect', 'Listed, and send readers to the partner'], ['hide', 'Not shown at all']])),
          field('Who can read this website', select('protect', [['', 'Anyone with the link (hidden from Google)'], ['password', 'Password protected (encrypted)']]), 'Save after changing this.'),
          cur.protect === 'password' ? h('div', {}, field('Reader password', pwIn, 'Stored where only the website build can read it. Needs the SUPABASE_SERVICE_KEY secret in GitHub (see the README).'),
            h('div', { class: 'btnrow' }, h('button', { class: 'btn', type: 'button', text: 'Save password', onclick: function () { setPw(pwIn.value); } }), secrets[slug] ? h('button', { class: 'btn danger', type: 'button', text: 'Remove password', onclick: function () { setPw(''); } }) : null)) : null),
        panel('Put it on another website', h('p', { class: 'hint', text: 'Link: ' + embed }), h('textarea', { class: 'code', rows: 3, readonly: true }, snippet),
          h('div', { class: 'btnrow' }, h('button', { class: 'btn', type: 'button', text: 'Copy embed code', onclick: function () { navigator.clipboard.writeText(snippet).then(function () { toast('Copied'); }, function () { window.prompt('Copy this', snippet); }); } }))),
        panel('Remove', h('p', { class: 'hint', text: 'Removes the website and its staff access. Its stories stay in the editor and are no longer published anywhere.' }),
          h('button', { class: 'btn danger', type: 'button', text: 'Remove this website', onclick: function () {
            if (prompt('Type ' + slug + ' to remove this website') !== slug) return;
            sb.rpc('partner_site_remove', { p_slug: slug }).then(function (r) { if (r.error) return fail(r); setDirty(false); cur = null; load(); });
          } }))
      ];
    }

    function addSite() {
      var name = prompt('Name of the new website'); if (!name || !name.trim()) return;
      var guess = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
      var slug = prompt('Its address: ' + (base || 'your website') + '/p/\u2026/ (small letters, numbers, dashes)', guess); if (!slug) return;
      sb.rpc('partner_site_add', { p_slug: slug.trim(), p_name: name.trim() }).then(function (r) { if (r.error) return fail(r); setDirty(false); toast('Website created'); tab = 'design'; load(slug.trim()); });
    }

    function draw() {
      var rail = h('aside', { class: 'prail' },
        sites.map(function (p) { return h('button', { type: 'button', class: 'psite' + (cur && cur.slug === p.slug ? ' on' : ''), onclick: function () { open(p.slug); } }, h('i', { style: 'background:' + (/^#[0-9a-f]{6}$/i.test(p.accent || '') ? p.accent : '#d92c2c') }), h('span', { text: p.name || p.slug })); }),
        admin && !only ? h('button', { class: 'btn', type: 'button', text: '+ New website', onclick: addSite }) : null);
      if (!cur) return box.replaceChildren(h('div', { class: 'dashhead' }, h('h2', { text: 'Partner sites' })), h('div', { class: 'msg info', text: admin ? 'There are no partner websites yet.' : 'Your website was not found. Ask a SparkNews admin.' }), rail);
      var tabs = [['design', 'Design'], ['pages', 'Pages & menu'], ['stories', 'Stories'], ['staff', 'Staff']].concat(admin ? [['setup', 'Setup']] : []);
      var editable = tab === 'design' || tab === 'pages' || tab === 'setup';
      var body = tab === 'pages' ? pagesTab() : tab === 'stories' ? storiesTab() : tab === 'staff' ? staffTab() : tab === 'setup' ? setupTab() : designTab();
      var saveBtn = h('button', { class: 'btn primary', type: 'button', text: 'Save', onclick: function () { save(saveBtn); } });
      box.replaceChildren(
        h('div', { class: 'dashhead' }, h('h2', { text: cur.name || cur.slug }), h('span', { class: 'dirty', text: dirty ? 'Unsaved changes' : '' }), h('span', { class: 'sp' }),
          h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: ROOT + 'p/' + encodeURIComponent(cur.slug) + '/index.html', text: 'Visit website' }),
          only ? null : h('a', { class: 'btn', target: '_blank', rel: 'noopener', href: ROOT + 'p/' + encodeURIComponent(cur.slug) + '/editor/', text: 'Their editor' }),
          h('button', { class: 'btn', type: 'button', text: 'Open in own window', onclick: function () { window.open('partners.html?site=' + encodeURIComponent(cur.slug), 'sn-partner-' + cur.slug, 'popup,width=1280,height=820'); } }),
          editable ? saveBtn : null),
        h('div', { class: 'pgrid' }, rail,
          h('div', { class: 'pbody' }, h('div', { class: 'ptabs', role: 'tablist' }, tabs.map(function (t) {
            return h('button', { type: 'button', role: 'tab', 'aria-selected': tab === t[0] ? 'true' : 'false', text: t[1], onclick: function () { tab = t[0]; draw(); } });
          })), body),
          h('div', { class: 'pside' }, h('h3', { text: 'Preview (sketch)' }), prevBox)));
      preview();
      if (tab !== 'stories') loadStories();
    }

    if (admin) sb.rpc('partner_password_status').then(function (r) { (r.data || []).forEach(function (x) { secrets[x] = true; }); }, function () {});
    load();
    return box;
  }
  return { mount: mount };
})();
