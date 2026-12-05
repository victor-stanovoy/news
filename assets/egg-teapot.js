/* /teapot/: HTTP 418. Click the teapot to pour. */
(function () {
  'use strict';
  var btn = document.getElementById('pour'), pot = document.getElementById('pot'), tea = document.getElementById('tea'), cup = document.getElementById('cupfill'),
      say = document.getElementById('say'), count = document.getElementById('cups'), mop = document.getElementById('mop'), order = document.getElementById('order'), stamp = document.getElementById('stamp');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var level = 0, served = 0, busy = false, over = 0;
  var LINES = [
    'Ahh. Earl Grey, naturally.',
    'Careful, it is hot, and also a little bit regulatory.',
    'The server has no opinion on milk. The editor does, loudly.',
    'RFC 2324 is the only standards document anyone has ever read for fun.',
    'Fun fact: the teapot has been refusing coffee since 1 April 1998.',
    'Steeping for exactly four minutes. Not three. Not five. Four.',
    'This tea is brought to you by absolutely nobody.',
    'The cup is now at its emotional capacity.'
  ];
  var OVER = ['Oh no. The cup is overflowing.', 'That is a lot of tea for a news site.', 'The saucer has left the chat.', 'We are a newsroom, not a tea service. Mop, please.'];
  function setLevel(v) { level = v; cup.setAttribute('height', String(Math.round(v * 72))); cup.setAttribute('y', String(197 - Math.round(v * 72))); }
  setLevel(0);
  function pour() {
    if (busy) return; busy = true;
    pot.classList.add('tilt'); tea.classList.add('flow');
    setTimeout(function () {
      var full = level >= 1;
      if (full) { over++; stamp.removeAttribute('hidden'); say.textContent = OVER[Math.min(over - 1, OVER.length - 1)]; mop.hidden = false; }
      else { served++; setLevel(Math.min(1, level + .34)); say.textContent = LINES[(served - 1) % LINES.length]; }
      count.textContent = String(served);
      pot.classList.remove('tilt'); tea.classList.remove('flow'); busy = false;
    }, reduce ? 50 : 1100);
  }
  btn.addEventListener('click', pour);
  mop.addEventListener('click', function () { setLevel(0); over = 0; stamp.setAttribute('hidden', ''); mop.hidden = true; say.textContent = 'All clean. Nobody saw anything.'; });
  order.addEventListener('click', function () {
    var b = document.getElementById('code'); b.classList.remove('shake'); void b.offsetWidth; if (!reduce) b.classList.add('shake');
    say.textContent = 'You asked for coffee. The server replied: 418 I’m a teapot. Short and stout. Tip me over and pour me out.';
  });
})();
