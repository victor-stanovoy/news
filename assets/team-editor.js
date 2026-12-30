/* SparkNews Team page (admins): add people, give roles, hand out temporary passwords, approve trainees. */
window.SparkTeam = (function () {
  'use strict';
  var HELP = {
    admin: 'Everything, including settings, the team and deleting articles.',
    editor: 'Writes, edits and publishes any article, and runs the newsletter and studios.',
    writer: 'Writes drafts. An editor publishes them.',
    admin_trainee: 'Takes the full course first. No access until you approve them.',
    editor_trainee: 'Takes the editor course first. No access until you approve them.',
    writer_trainee: 'Takes the writer course first. No access until you approve them.'
  };
  var ORDER = ['writer_trainee', 'editor_trainee', 'admin_trainee', 'writer', 'editor', 'admin'];

  /* easy to read out loud: no 0/O, 1/l/I */
  function makePassword() {
    var abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789', n = new Uint32Array(12), out = '';
    window.crypto.getRandomValues(n);
    for (var i = 0; i < 12; i++) out += (i && i % 4 === 0 ? '-' : '') + abc[n[i] % abc.length];
    return out;
  }

  function mount(ctx) {
    var h = ctx.h, sb = ctx.sb, toast = ctx.toast, errText = ctx.errText, me = ctx.me;
    var list = h('div', { class: 'tlist' }), result = h('div'), legacy = false;
    var signIn = new URL('./', location.href).href;

    function roleSelect(value) {
      var sel = h('select', { 'aria-label': 'Role' }, ORDER.map(function (r) { return h('option', { value: r, text: ctx.roles[r] }); }));
      sel.value = value; return sel;
    }
    function copy(text) { navigator.clipboard.writeText(text).then(function () { toast('Copied'); }, function () { toast('Could not copy. Select the text and copy it yourself.', true); }); }

    /* shown once: the password is not stored anywhere you can read it again */
    function handOver(email, name, password) {
      var text = 'Hello' + (name ? ' ' + name : '') + ',\n\nYour SparkNews account is ready.\n\nSign in: ' + signIn + '\nEmail: ' + email +
        '\nTemporary password: ' + password + '\n\nYou will be asked to choose your own password when you first sign in.';
      result.replaceChildren(h('div', { class: 'msg ok handover' },
        h('b', { text: 'Temporary password for ' + email }),
        h('p', {}, h('code', { class: 'pw', text: password })),
        h('p', { text: 'It is shown only now. Tell it to them, or send it.' }),
        h('div', { class: 'btnrow' },
          h('button', { class: 'btn', type: 'button', text: 'Copy password', onclick: function () { copy(password); } }),
          h('button', { class: 'btn', type: 'button', text: 'Copy whole message', onclick: function () { copy(text); } }),
          h('a', { class: 'btn', text: 'Write the email', href: 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent('Your SparkNews account') + '&body=' + encodeURIComponent(text) }))));
      result.scrollIntoView({ block: 'nearest' });
    }

    function rpc(fn, args, self) {
      return sb.rpc(fn, args).then(function (r) {
        if (r.error) toast(errText(r.error), true); else { toast('Saved'); if (self) return location.reload(); }
        load();
      });
    }

    function status(m) {
      if (m.must_change_password) return ['wait', 'Has not replaced the temporary password'];
      if (/_trainee$/.test(m.role)) return m.training_done_at ? ['ready', 'Course finished: waiting for your approval'] : ['wait', 'In training: ' + (m.lessons_done || 0) + ' lessons passed'];
      return ['ok', 'Active'];
    }

    function row(m) {
      var self = m.user_id === me.id, st = status(m), sel = roleSelect(m.role);
      sel.onchange = function () { rpc('team_set', { p_email: m.email, p_role: sel.value, p_name: null }, self); };
      var full = m.role.replace('_trainee', ''), who = m.name || m.email;
      return h('div', { class: 'trow' },
        h('div', {}, h('b', { text: who }), h('small', { text: m.name ? m.email : '' }), h('small', { class: 'st ' + st[0], text: st[1] })),
        sel,
        h('div', { class: 'tbtns' },
          full !== m.role && m.training_done_at ? h('button', { class: 'btn primary', type: 'button', text: 'Approve as ' + ctx.roles[full], onclick: function () {
            if (confirm('Give ' + who + ' the full ' + ctx.roles[full] + ' role?')) rpc('team_set', { p_email: m.email, p_role: full, p_name: null });
          } }) : null,
          m.can_reset && !self ? h('button', { class: 'btn', type: 'button', text: 'New temporary password', onclick: function () {
            if (!confirm('Replace the password of ' + who + ' with a new temporary one?')) return;
            var pw = makePassword();
            ctx.call('team-accounts', { action: 'reset', user_id: m.user_id, password: pw }).then(function (j) {
              if (j.error) return toast(j.error, true);
              handOver(m.email, m.name, pw); load();
            });
          } }) : null,
          h('button', { class: 'btn danger', type: 'button', text: 'Remove', onclick: function () {
            if (confirm('Remove ' + who + ' from the team? They keep their account but can no longer edit.')) rpc('team_remove', { p_user: m.user_id }, self);
          } })));
    }

    function load() {
      sb.rpc('team_members').then(function (r) {
        legacy = !!r.error;
        return r.error ? sb.rpc('team_list') : r;
      }).then(function (r) {
        if (r.error) return list.replaceChildren(h('div', { class: 'msg err', text: errText(r.error) }));
        var rows = (r.data || []).slice();
        rows.sort(function (a, b) { return (b.training_done_at && /_trainee$/.test(b.role) ? 1 : 0) - (a.training_done_at && /_trainee$/.test(a.role) ? 1 : 0); });
        list.replaceChildren.apply(list, [legacy ? h('div', { class: 'msg info', text: 'Trainee roles and temporary passwords need supabase/training.sql. Run it once in the Supabase SQL Editor.' }) : ''].concat(rows.map(row)));
      });
    }

    var email = h('input', { type: 'email', required: true, placeholder: 'colleague@example.com', autocomplete: 'off' });
    var name = h('input', { type: 'text', placeholder: 'Name', autocomplete: 'off', maxlength: 80 });
    var role = roleSelect('writer_trainee');
    var help = h('small', { class: 'hint', text: HELP.writer_trainee });
    role.onchange = function () { help.textContent = HELP[role.value]; };
    var pw = h('input', { type: 'text', required: true, minlength: 10, maxlength: 72, autocomplete: 'off', value: makePassword(), 'aria-label': 'Temporary password' });
    var add = h('button', { class: 'btn primary', type: 'submit', text: 'Add to team' });
    var form = h('form', { class: 'tadd', onsubmit: function (ev) {
      ev.preventDefault(); add.disabled = true; result.replaceChildren();
      var e = email.value.trim(), n = name.value.trim(), p = pw.value;
      ctx.call('team-accounts', { action: 'add', email: e, name: n, role: role.value, password: p }).then(function (j) {
        add.disabled = false;
        if (j.error) return toast(j.error, true);
        if (j.existing) result.replaceChildren(h('div', { class: 'msg info', text: e + ' already had an account, so it now has the role and keeps its own password.' }));
        else handOver(e, n, p);
        email.value = ''; name.value = ''; pw.value = makePassword(); load();
      });
    } },
      ctx.field('Email', email), ctx.field('Name (optional)', name), ctx.field('Role', role), help,
      ctx.field('Temporary password', pw, 'They must replace it the first time they sign in.'),
      h('button', { class: 'btn', type: 'button', text: 'Generate another', onclick: function () { pw.value = makePassword(); } }), add);

    load();
    return h('div', { class: 'dash team' },
      h('div', { class: 'dashhead' }, h('h2', { text: 'Team' })),
      h('div', { class: 'teamgrid' },
        h('div', {}, result, h('section', { class: 'panel' }, h('h3', { text: 'Members' }), list)),
        h('section', { class: 'panel' }, h('h3', { text: 'Add a person' }), form)));
  }
  return { mount: mount, makePassword: makePassword };
})();
