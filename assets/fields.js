/* Helpers for text fields, shared by the feed and the community pages: usernames that format themselves,
   links that complete themselves, @name suggestions, and links and names in messages that can be tapped. */
(function () {
  'use strict';
  var USER_RULE = '3 to 24 characters: small letters a\u2013z, numbers and _ (for example ada_lovelace).';
  var css = '.sf-hint{display:block;font-size:12.5px;line-height:1.4;color:var(--muted);margin-top:3px}.sf-hint.bad{color:var(--accent)}' +
    '.sf-menu{position:fixed;z-index:200;background:var(--bg);color:var(--ink);border:1px solid var(--line);box-shadow:0 8px 24px rgba(0,0,0,.2);max-height:220px;overflow-y:auto;min-width:200px}' +
    '.sf-menu button{display:flex;gap:8px;width:100%;text-align:left;background:none;border:0;padding:10px 14px;font:inherit;font-size:14px;color:inherit;cursor:pointer}' +
    '.sf-menu button small{color:var(--muted)}.sf-menu button.on{background:var(--soft)}.sf-link{text-decoration:underline;overflow-wrap:anywhere}';
  var style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);

  function toUsername(v) {
    return String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^@/, '').replace(/[\s.-]+/g, '_').replace(/[^a-z0-9_]/g, '').slice(0, 24);
  }
  /* opts: sb, mine (the person's own id), from (a name field that fills an untouched username) */
  function username(input, opts) {
    opts = opts || {};
    var hint = document.createElement('small'), wait, turn = 0, touched = !!input.value;
    hint.className = 'sf-hint'; hint.setAttribute('aria-live', 'polite'); hint.textContent = USER_RULE;
    input.setAttribute('autocomplete', 'username'); input.setAttribute('autocapitalize', 'none'); input.setAttribute('spellcheck', 'false');
    input.setAttribute('pattern', '[a-z0-9_]{3,24}'); input.setAttribute('title', USER_RULE); input.setAttribute('placeholder', 'ada_lovelace');
    function say(text, bad) { hint.textContent = text; hint.className = 'sf-hint' + (bad ? ' bad' : ''); }
    function check() {
      var v = input.value, mine = ++turn; clearTimeout(wait);
      if (!v) return say(USER_RULE);
      if (v.length < 3) return say('A little longer. ' + USER_RULE, true);
      say(USER_RULE);
      if (!opts.sb) return;
      wait = setTimeout(function () {
        opts.sb.from('community_profiles').select('user_id').eq('handle', v).limit(1).then(function (r) {
          if (mine !== turn || r.error) return;
          var taken = (r.data || []).some(function (p) { return p.user_id !== opts.mine; });
          say((taken ? '@' + v + ' is taken. Try another. ' : '@' + v + ' is free. ') + USER_RULE, taken);
        }, function () {});
      }, 350);
    }
    input.addEventListener('input', function () { touched = !!input.value; var v = toUsername(input.value); if (v !== input.value) input.value = v; check(); });
    if (opts.from) opts.from.addEventListener('input', function () { if (!touched) { input.value = toUsername(opts.from.value); check(); } });
    var box = document.createDocumentFragment(); box.appendChild(hint);
    setTimeout(function () { if (input.parentNode) input.parentNode.appendChild(box); }, 0);
    return input;
  }

  function toLink(v) {
    v = String(v || '').trim();
    if (!v) return '';
    if (/^http:\/\//i.test(v)) return 'https://' + v.slice(7);
    if (/^https:\/\//i.test(v)) return 'https://' + v.slice(8);
    return /^[^\s\/@:]+\.[a-z]{2,}([\/?#:]\S*)?$/i.test(v) ? 'https://' + v : v;
  }
  function link(input) {
    input.type = 'text'; input.setAttribute('inputmode', 'url'); input.setAttribute('autocomplete', 'url'); input.setAttribute('autocapitalize', 'none'); input.setAttribute('spellcheck', 'false');
    function done() { var v = toLink(input.value); if (v !== input.value) input.value = v; }
    input.addEventListener('blur', done); input.addEventListener('change', done);
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter') done(); });
    return input;
  }

  /* type "@ad" and pick the person */
  function mention(input, sb) {
    if (!sb) return input;
    var menu = null, list = [], at = 0, turn = 0, wait;
    function close() { if (menu) menu.remove(); menu = null; list = []; }
    function word() { var m = /(^|\s)@([a-z0-9_]{1,24})$/i.exec(input.value.slice(0, input.selectionStart)); return m ? m[2].toLowerCase() : ''; }
    function pick(n) {
      var p = list[n], end = input.selectionStart, start = input.value.slice(0, end).lastIndexOf('@');
      if (!p || start < 0) return;
      input.value = input.value.slice(0, start) + '@' + p.handle + ' ' + input.value.slice(end);
      close(); input.focus(); input.setSelectionRange(start + p.handle.length + 2, start + p.handle.length + 2);
    }
    function paint() { if (menu) [].forEach.call(menu.children, function (b, i) { b.className = i === at ? 'on' : ''; }); }
    function show() {
      if (menu) menu.remove();
      menu = document.createElement('div'); menu.className = 'sf-menu'; menu.setAttribute('role', 'listbox'); at = 0;
      list.forEach(function (p, i) {
        var b = document.createElement('button'), s = document.createElement('small'), n = document.createElement('b');
        b.type = 'button'; b.setAttribute('role', 'option'); n.textContent = '@' + p.handle; s.textContent = p.display_name; b.appendChild(n); b.appendChild(s);
        b.addEventListener('pointerdown', function (e) { e.preventDefault(); });
        b.addEventListener('click', function () { pick(i); }); menu.appendChild(b);
      });
      (input.closest('dialog') || document.body).appendChild(menu); paint();
      var r = input.getBoundingClientRect(), below = window.innerHeight - r.bottom > 240;
      menu.style.left = Math.max(8, Math.min(r.left, window.innerWidth - menu.offsetWidth - 8)) + 'px';
      menu.style.top = (below ? r.bottom + 4 : r.top - menu.offsetHeight - 4) + 'px';
    }
    input.addEventListener('input', function () {
      var w = word(), mine = ++turn; clearTimeout(wait);
      if (!w) return close();
      wait = setTimeout(function () {
        sb.from('community_profiles').select('handle,display_name').ilike('handle', w.replace(/_/g, '\\_') + '%').limit(6).then(function (r) {
          if (mine !== turn || r.error) return;
          list = r.data || []; if (list.length) show(); else close();
        }, function () {});
      }, 180);
    });
    input.addEventListener('keydown', function (e) {
      if (!menu) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { at = (at + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length; paint(); }
      else if (e.key === 'Enter' || e.key === 'Tab') pick(at);
      else if (e.key === 'Escape') close();
      else return;
      e.preventDefault(); e.stopPropagation();
    });
    input.addEventListener('blur', function () { setTimeout(close, 150); });
    return input;
  }

  /* message text as nodes: web addresses (completed to https) and @names become links, nothing is read as HTML */
  function rich(text, into, person) {
    var re = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)|(^|\s)@([a-z0-9_]{3,24})/gi, last = 0, m;
    text = String(text || '');
    function plain(t) { if (t) into.appendChild(document.createTextNode(t)); }
    function a(href, label, outside) {
      var e = document.createElement('a'); e.className = 'sf-link'; e.href = href; e.textContent = label;
      if (outside) { e.target = '_blank'; e.rel = 'noopener noreferrer nofollow ugc'; }
      into.appendChild(e);
    }
    while ((m = re.exec(text))) {
      plain(text.slice(last, m.index));
      if (m[1]) { var url = m[1].replace(/[.,!?;:)]+$/, ''); a(toLink(url), url, true); plain(m[1].slice(url.length)); }
      else { plain(m[2]); if (person) a(person(m[3].toLowerCase()), '@' + m[3]); else plain('@' + m[3]); }
      last = re.lastIndex;
    }
    plain(text.slice(last));
    return into;
  }
  window.SparkFields = { username: username, link: link, mention: mention, rich: rich, toUsername: toUsername, toLink: toLink };
})();
