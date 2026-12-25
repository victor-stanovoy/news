/* Homepage only: shows the "Editor panel" button to a signed-in editor or admin. The panel itself is protected by the database. */
(function () {
  'use strict';
  var box = document.getElementById('team-bar'), s = document.currentScript;
  if (!box || !s) return;
  try { if (!Object.keys(localStorage).some(function (k) { return /^sb-.*-auth-token$/.test(k); })) return; } catch (e) { return; }
  function run() {
    var sb = window.supabase.createClient(s.getAttribute('data-u'), s.getAttribute('data-k'), { auth: { persistSession: true, autoRefreshToken: true } });
    sb.auth.getSession().then(function (r) {
      if (!r.data.session) return;
      return sb.rpc('editor_role').then(function (x) {
        if (x.data) try { localStorage.setItem('sn-team', '1'); } catch (e) {}
        if (x.data === 'admin' || x.data === 'editor') box.hidden = false;
      });
    }).catch(function () {});
  }
  if (window.supabase) return run();
  var lib = document.createElement('script');
  lib.src = s.src.replace(/team\.js.*$/, 'vendor/supabase.js'); lib.onload = run; document.head.appendChild(lib);
})();
