/* Counts visits without cookies and without storing anything in the browser. Only the page address, the linking site's name
   and what every request carries anyway are sent; see supabase/analytics.sql for what is kept. */
(function () {
  'use strict';
  var s = document.currentScript;
  if (!s || window.self !== window.top) return;
  if (location.hostname.replace(/^www\./, '') !== s.getAttribute('data-host')) return;   /* previews and copies do not count */
  try {
    if (localStorage.getItem('sn-team')) return;                                        /* our own team's visits would inflate the numbers */
    var c = JSON.parse(localStorage.getItem('spark-consent'));
    if (c && c.stats === false) return;                                                 /* switched off under Cookie settings */
  } catch (e) {}
  var sent = false;
  function send() {
    if (sent || document.visibilityState !== 'visible') return;                          /* a tab nobody looked at is not a visit */
    sent = true;
    var ref = '';
    try { if (document.referrer) ref = new URL(document.referrer).hostname; } catch (e) {}
    fetch(s.getAttribute('data-u') + '/rest/v1/rpc/site_hit', { method: 'POST', keepalive: true,
      headers: { apikey: s.getAttribute('data-k'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_path: location.pathname, p_ref: ref }) }).catch(function () {});
  }
  document.addEventListener('visibilitychange', send);
  send();
})();
