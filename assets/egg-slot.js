/* /headline-machine/: a slot machine that prints headlines. Nothing is stored. */
(function () {
  'use strict';
  var R = [
    ['Local pigeon', 'Area man', 'Scientists', 'A very tired tram', 'The mayor’s cat', 'Vienna', 'Experts', 'Nation', 'A suspicious teapot', 'The editor'],
    ['denies', 'discovers', 'accidentally invents', 'refuses to explain', 'files complaint about', 'celebrates', 'quietly leaves', 'rehearses', 'sues', 'forgets about'],
    ['the lost-sock dimension', 'a meeting that could be an email', 'the world’s largest Sachertorte', 'Wednesday', 'the other queue', 'a perfectly good stairway', 'the printer’s feelings', 'the final_v7_REAL file', 'its own headline', 'the tea situation']
  ];
  var reels = [0, 1, 2].map(function (k) { return document.getElementById('reel' + k); }), holds = [false, false, false], idx = [0, 0, 0], busy = false, prints = 0;
  var go = document.getElementById('spin'), msg = document.getElementById('slotmsg'), out = document.getElementById('slotout'), hb = [0, 1, 2].map(function (k) { return document.getElementById('hold' + k); });
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw(k) { reels[k].textContent = R[k][idx[k]]; }
  function show() { out.textContent = R[0][idx[0]] + ' ' + R[1][idx[1]] + ' ' + R[2][idx[2]] + '.'; }
  [0, 1, 2].forEach(function (k) {
    draw(k);
    hb[k].onclick = function () { holds[k] = !holds[k]; hb[k].setAttribute('aria-pressed', holds[k]); hb[k].classList.toggle('on', holds[k]); };
  });
  show();
  go.onclick = function () {
    if (busy) return; busy = true; go.disabled = true; msg.textContent = 'Rolling the presses…';
    var ticks = reduce ? 1 : 14, n = 0;
    var t = setInterval(function () {
      n++;
      [0, 1, 2].forEach(function (k) { if (holds[k] || (!reduce && n > ticks - (2 - k) * 3)) return; idx[k] = Math.floor(Math.random() * R[k].length); draw(k); });
      if (n >= ticks + 6 || (reduce && n >= ticks)) {
        clearInterval(t); busy = false; go.disabled = false; show();
        var jack = idx[0] === idx[1] && idx[1] === idx[2];
        msg.textContent = jack ? '✦ JACKPOT! Every reel agrees. This never happens in a newsroom. Stop the presses.' : 'Hold a reel you like and spin again, or print this one.';
        out.classList.toggle('jack', jack);
      }
    }, reduce ? 10 : 80);
  };
  document.getElementById('print').onclick = function () {
    var s = out.textContent; prints++;
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(function () { msg.textContent = 'Printed and copied: “' + s + '” (' + prints + ' printed)'; }, function () { msg.textContent = 'Printed: “' + s + '”'; });
    else msg.textContent = 'Printed: “' + s + '”';
  };
})();
