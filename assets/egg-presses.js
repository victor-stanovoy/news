/* /stop-the-presses/: stop a sliding marker inside the deadline zone. Nothing is stored. */
(function () {
  'use strict';
  var track = document.getElementById('track'), zone = document.getElementById('zone'), mark = document.getElementById('mark'), go = document.getElementById('stop'),
      info = document.getElementById('pinfo'), msg = document.getElementById('pmsg');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var round = 0, ROUNDS = 6, score = 0, pos = 0, dir = 1, speed = 0.9, zw = 0.28, zx = 0, raf = 0, running = false, last = 0;
  function start() {
    round++; zw = Math.max(0.07, 0.28 - round * 0.035); zx = 0.1 + Math.random() * (0.8 - zw); speed = (reduce ? 0.45 : 0.7) + round * (reduce ? 0.05 : 0.18);
    zone.style.left = zx * 100 + '%'; zone.style.width = zw * 100 + '%'; pos = 0; dir = 1; running = true; last = 0;
    go.textContent = 'STOP THE PRESSES'; info.textContent = 'Edition ' + round + ' of ' + ROUNDS + ' · Score ' + score; msg.textContent = 'Hit the red deadline zone.';
    raf = requestAnimationFrame(tick);
  }
  function tick(t) {
    if (!running) return; if (!last) last = t; var dt = Math.min(50, t - last) / 1000; last = t;
    pos += dir * speed * dt; if (pos >= 1) { pos = 1; dir = -1; } if (pos <= 0) { pos = 0; dir = 1; }
    mark.style.left = pos * 100 + '%'; raf = requestAnimationFrame(tick);
  }
  function stop() {
    if (!running) { if (round >= ROUNDS) return location.reload(); return start(); }
    running = false; cancelAnimationFrame(raf);
    var c = zx + zw / 2, d = Math.abs(pos - c), hit = d <= zw / 2, pts = hit ? Math.round(100 - (d / (zw / 2)) * 40) : 0;
    score += pts;
    msg.textContent = hit ? (d < zw * 0.08 ? 'PERFECT. The ink is still wet. +' + pts : 'On the deadline! +' + pts) : (pos < zx ? 'Too early. The story is not finished. +0' : 'Too late. The competition has it. +0');
    info.textContent = 'Edition ' + round + ' of ' + ROUNDS + ' · Score ' + score;
    if (round >= ROUNDS) {
      var rank = score >= 480 ? 'Legendary Editor-in-Chief' : score >= 350 ? 'Night Editor' : score >= 220 ? 'Reporter on Deadline' : score >= 100 ? 'Intern with Opinions' : 'Paper Jam';
      msg.textContent += ' Final: ' + score + ' points. Rank: ' + rank + '.'; go.textContent = 'Play again';
    } else go.textContent = 'Next edition';
  }
  go.onclick = stop;
  document.addEventListener('keydown', function (e) { if (e.code === 'Space' && document.activeElement !== go && !(e.target.tagName === 'INPUT')) { e.preventDefault(); stop(); } });
})();
