/* SparkNews school area: sign in with an allowed school email (a 6-digit code is emailed), then read "School only" articles and the school archive.
   The text is never in the page: it is fetched from the database with the session token after the code was accepted. */
(function () {
  'use strict';
  var conf = {};
  try { conf = (JSON.parse(document.getElementById('spark-ticker-data').textContent) || {}).school || {}; } catch (e) {}
  if (!conf.url) return;
  var base = conf.url.replace(/\/+$/, '');
  var KEY = 'sn_school';       // not a "spark-" key: signing in is the reader's own action, so it is stored without the optional-cookie consent

  function load() { try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && s.token && Date.parse(s.exp) > Date.now() ? s : null; } catch (e) { return null; } }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function clear() { try { localStorage.removeItem(KEY); } catch (e) {} }
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { n.appendChild(c); });
    return n;
  }
  function fn(body) {
    return fetch(base + '/functions/v1/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: conf.key }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok && !j.error) j = { error: 'The school area is not available right now.' }; return { ok: r.ok && !j.error, j: j }; }); })
      .catch(function () { return { ok: false, j: { error: 'No connection. Please try again.' } }; });
  }
  function rpc(name, body) {
    return fetch(base + '/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: conf.key, Authorization: 'Bearer ' + conf.key }, body: JSON.stringify(body) })
      .then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
  }

  /* only plain article markup gets through */
  var TAGS = /^(P|H2|H3|H4|UL|OL|LI|BLOCKQUOTE|STRONG|EM|B|I|U|A|BR|IMG|FIGURE|FIGCAPTION|HR|CODE|PRE|TABLE|THEAD|TBODY|TR|TD|TH|SPAN|DIV|SUB|SUP|S)$/;
  function clean(html) {
    var doc = new DOMParser().parseFromString('<body>' + html, 'text/html');
    (function walk(node) {
      [].slice.call(node.childNodes).forEach(function (c) {
        if (c.nodeType === 3) return;
        if (c.nodeType !== 1 || !TAGS.test(c.tagName)) { c.remove(); return; }
        [].slice.call(c.attributes).forEach(function (a) {
          var n = a.name.toLowerCase(), v = a.value;
          var ok = (n === 'href' && /^(https?:|mailto:|#)/i.test(v)) || (n === 'src' && /^https:/i.test(v)) || n === 'alt' || n === 'title';
          if (!ok) c.removeAttribute(a.name);
        });
        if (c.tagName === 'A') { c.setAttribute('rel', 'noopener'); c.setAttribute('target', '_blank'); }
        walk(c);
      });
    })(doc.body);
    return doc.body.innerHTML;
  }

  /* the sign-in box: email, then code */
  function signIn(box, done) {
    var msg = el('p', { class: 'smsg', role: 'status', 'aria-live': 'polite' });
    var email = el('input', { type: 'email', placeholder: 'you@yourschool.at', autocomplete: 'email', required: '', 'aria-label': 'School email address' });
    var go = el('button', { type: 'submit', class: 'btn-start', text: 'Send me a code' });
    var form = el('form', { class: 'sform' }, [email, go]);
    var mailed = '';
    function stepCode() {
      var code = el('input', { type: 'text', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '6', placeholder: '6-digit code', 'aria-label': '6-digit code', required: '' });
      var ok = el('button', { type: 'submit', class: 'btn-start', text: 'Open' });
      var again = el('button', { type: 'button', class: 'slink', text: 'Use another address' });
      var f2 = el('form', { class: 'sform' }, [code, ok]);
      box.replaceChildren(el('p', { text: 'We sent a 6-digit code to ' + mailed + '. It works for 10 minutes (check your spam folder).' }), f2, again, msg);
      code.focus();
      again.onclick = function () { msg.textContent = ''; box.replaceChildren(form, msg); };
      f2.onsubmit = function (e) {
        e.preventDefault(); ok.disabled = true; msg.className = 'smsg'; msg.textContent = 'Checking…';
        fn({ mode: 'school_verify', email: mailed, code: code.value }).then(function (r) {
          ok.disabled = false;
          if (!r.ok) { msg.className = 'smsg err'; msg.textContent = r.j.error; return; }
          save({ token: r.j.token, email: r.j.email, exp: r.j.expires }); done();
        });
      };
    }
    form.onsubmit = function (e) {
      e.preventDefault(); go.disabled = true; msg.className = 'smsg'; msg.textContent = 'Sending…';
      mailed = email.value.trim().toLowerCase();
      fn({ mode: 'school_request', email: mailed }).then(function (r) {
        go.disabled = false;
        if (!r.ok) { msg.className = 'smsg err'; msg.textContent = r.j.error; return; }
        msg.textContent = ''; stepCode();
      });
    };
    box.appendChild(form); box.appendChild(msg);
  }
  function who(s, after) {
    var out = el('button', { type: 'button', class: 'slink', text: 'Sign out' });
    out.onclick = function () { clear(); location.reload(); };
    return el('p', { class: 'swho' }, [document.createTextNode('Signed in as ' + s.email + ' · '), out]);
  }

  /* a school-only article */
  var gate = document.getElementById('schoolgate');
  if (gate) {
    var slug = gate.getAttribute('data-slug');
    var show = function () {
      var s = load(); if (!s) return;
      rpc('school_article', { p_token: s.token, p_slug: slug }).then(function (r) {
        if (!r || !r.content) { clear(); gate.appendChild(el('p', { class: 'smsg err', text: 'Your sign-in has expired. Please sign in again.' })); return signIn(gate, show); }
        var body = el('div', { class: 'body' });
        body.innerHTML = clean(r.content);
        gate.replaceWith(body); body.parentNode.insertBefore(who(s), body);
      });
    };
    if (load()) show(); else signIn(gate, show);
  }

  /* the school archive on the library page */
  var arch = document.getElementById('schoolarch');
  if (arch) {
    var KINDS = { document: 'Document', issue: 'Issue', photo: 'Photo', video: 'Video', audio: 'Audio', other: 'Other' };
    var showA = function () {
      var s = load(); if (!s) return;
      rpc('school_archive', { p_token: s.token }).then(function (rows) {
        if (!rows) { clear(); return signIn(arch, showA); }
        [].slice.call(arch.querySelectorAll('form,.smsg,.slink,.swho,ul')).forEach(function (n) { n.remove(); });
        arch.appendChild(who(s));
        var ul = el('ul', { class: 'liblist' });
        rows.forEach(function (i) {
          var li = el('li', {});
          li.appendChild(i.url && /^https?:/i.test(i.url) ? el('a', { href: i.url, rel: 'noopener', text: i.title }) : el('b', { text: i.title }));
          li.appendChild(el('small', { text: (KINDS[i.kind] || 'Other') + (i.year ? ' · ' + i.year : '') + (i.tags ? ' · ' + i.tags : '') }));
          if (i.description) li.appendChild(el('p', { text: i.description }));
          ul.appendChild(li);
        });
        arch.appendChild(rows.length ? ul : el('p', { class: 'count', text: 'Nothing here yet.' }));
      });
    };
    if (load()) showA(); else signIn(arch, showA);
  }
})();
