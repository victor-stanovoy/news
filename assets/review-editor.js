/* SparkNews editor: sorting the automatic feed posts by hand. One card at a time: swipe right to keep, left to remove.
   Loaded on demand by editor.js. */
(function () {
  'use strict';
  window.SparkReview = { mount: mount };

  var CSS = '.rv{max-width:460px;margin:0 auto;padding:8px 16px 40px}.rv h2{text-align:center;margin:6px 0 2px;font-family:Georgia,serif;font-weight:700}' +
    '.rv-sub{text-align:center;margin:0 0 10px;opacity:.7;font-size:14px}.rv-tools{display:flex;gap:8px;justify-content:center;margin-bottom:14px}.rv-tools select{font:inherit;padding:6px 8px}' +
    '.rv-table{position:relative;height:min(60vh,520px);min-height:360px;margin:0 6px;touch-action:pan-y;user-select:none}' +
    '.rv-card{position:absolute;inset:0;display:flex;flex-direction:column;background:#fffdf8;color:#1d1b16;border:1px solid #d8d0bd;border-radius:6px;box-shadow:0 2px 1px rgba(40,30,10,.08),0 14px 28px rgba(40,30,10,.18);padding:14px 14px 10px;overflow:hidden;transform-origin:50% 110%;transition:transform .28s ease,opacity .28s ease}' +
    '.rv-card.drag{transition:none}.rv-card.top{cursor:grab}.rv-card.drag{cursor:grabbing}' +
    '.rv-card figure{margin:0 0 10px;height:46%;flex:none;background:#eee8da;display:grid;place-items:center;overflow:hidden}.rv-card img{width:100%;height:100%;object-fit:cover;pointer-events:none}' +
    '.rv-card figure span{font:italic 15px Georgia,serif;opacity:.55}.rv-kicker{font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:#8a7b55;margin:0 0 4px}' +
    '.rv-card h3{font:700 21px/1.2 Georgia,serif;margin:0 0 6px}.rv-body{flex:1;overflow:auto;font:16px/1.5 Georgia,serif;margin:0}' +
    '.rv-foot{display:flex;justify-content:space-between;gap:10px;font-size:12px;opacity:.65;border-top:1px dashed #cfc6ae;padding-top:7px;margin-top:8px}.rv-foot a{color:inherit;text-decoration:underline}' +
    '.rv-flags{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 6px}.rv-flags i{font:12px/1 "Segoe Print","Bradley Hand",cursive;border:1px solid #c9772e;color:#9a5310;border-radius:12px;padding:4px 9px;transform:rotate(-1.5deg)}' +
    '.rv-stamp{position:absolute;top:22px;font:900 30px/1 Georgia,serif;letter-spacing:.08em;text-transform:uppercase;border:4px double currentColor;border-radius:8px;padding:8px 14px;opacity:0;background:rgba(255,253,248,.9);pointer-events:none}' +
    '.rv-stamp.keep{left:18px;color:#24713f;transform:rotate(-13deg)}.rv-stamp.drop{right:18px;color:#b3261e;transform:rotate(12deg)}' +
    '.rv-acts{display:flex;justify-content:center;align-items:center;gap:22px;margin-top:20px}.rv-acts button{font:700 15px Georgia,serif;cursor:pointer;border-radius:50%;width:76px;height:76px;border:2px solid currentColor;background:transparent}' +
    '.rv-acts .drop{color:#b3261e}.rv-acts .keep{color:#24713f}.rv-acts .undo{width:54px;height:54px;font-size:12px;color:inherit;opacity:.7}.rv-acts button:disabled{opacity:.3;cursor:default}' +
    '.rv-acts button:hover:not(:disabled){background:rgba(127,127,127,.12)}.rv-done{display:grid;place-items:center;height:100%;text-align:center;font:italic 19px Georgia,serif}' +
    '@media (prefers-reduced-motion:reduce){.rv-card{transition:none}}';

  function mount(ctx) {
    var h = ctx.h, sb = ctx.sb, errText = ctx.errText, toast = ctx.toast;
    if (!document.getElementById('rv-css')) document.head.appendChild(h('style', { id: 'rv-css', text: CSS }));
    var table = h('div', { class: 'rv-table', 'aria-live': 'polite' }), count = h('p', { class: 'rv-sub' });
    var order = h('select', { 'aria-label': 'Order' }, h('option', { value: 'weak', text: 'Weakest first' }), h('option', { value: 'feed', text: 'As in the feed' }));
    var topic = h('select', { 'aria-label': 'Topic' }, h('option', { value: '', text: 'All topics' }));
    var dropB = h('button', { type: 'button', class: 'drop', text: 'Delete', onclick: function () { decide(false); } });
    var keepB = h('button', { type: 'button', class: 'keep', text: 'Keep', onclick: function () { decide(true); } });
    var undoB = h('button', { type: 'button', class: 'undo', text: 'Undo', disabled: true, onclick: undo });
    var root = h('div', { class: 'rv' }, h('h2', { text: 'Sort old posts' }), count, h('div', { class: 'rv-tools' }, order, topic), table, h('div', { class: 'rv-acts' }, dropB, undoB, keepB),
      h('p', { class: 'rv-sub', text: 'Swipe right to keep, left to delete. Arrow keys work too; Z undoes. A deleted post leaves the feed at once and can be undone here.' }));
    var all = [], queue = [], done = {}, history_ = [], kept = 0, removed = 0, busy = false;

    function flags(it) {
      var f = [];
      if (!it.img) f.push('no picture');
      if ((it.text || '').length < 70) f.push('very short');
      if (/^Wikipedia/.test(it.source || '') && !it.picked) f.push('picked by machine');
      if (/\u2026$/.test(it.text || '')) f.push('cut off');
      return f;
    }
    function card(it) {
      var fig = h('figure', {}, it.img ? h('img', { src: /^https:/.test(it.img) ? it.img : '../feed/' + it.img, alt: '', draggable: 'false' }) : h('span', { text: 'No picture' }));
      if (it.img) fig.firstChild.addEventListener('error', function () { fig.replaceChildren(h('span', { text: 'Picture does not load' })); });
      var link = /^https:|^\.\./.test(it.url || '') ? h('a', { href: /^\.\./.test(it.url) ? it.url.replace(/^\.\.\//, '../') : it.url, target: '_blank', rel: 'noopener noreferrer', text: 'Check the source' }) : null;
      return h('article', { class: 'rv-card' }, fig, h('p', { class: 'rv-kicker', text: it.topic + ' \u00b7 ' + it.type }), h('div', { class: 'rv-flags' }, flags(it).map(function (f) { return h('i', { text: f }); })),
        it.title ? h('h3', { text: it.title }) : null, h('p', { class: 'rv-body', text: it.text }), h('div', { class: 'rv-foot' }, h('span', { text: it.source || '' }), link),
        h('span', { class: 'rv-stamp keep', text: 'Keep' }), h('span', { class: 'rv-stamp drop', text: 'Delete' }));
    }
    function stamps(el, x) { el.querySelector('.rv-stamp.keep').style.opacity = Math.max(0, Math.min(1, x / 90)); el.querySelector('.rv-stamp.drop').style.opacity = Math.max(0, Math.min(1, -x / 90)); }
    function top() { return table.querySelector('.rv-card.top'); }
    function draw() {
      var next = queue.slice(0, 3);
      table.replaceChildren.apply(table, next.length ? next.map(card).reverse() : [h('div', { class: 'rv-done', text: 'All sorted. Nothing is waiting here.' })]);
      [].slice.call(table.querySelectorAll('.rv-card')).reverse().forEach(function (el, i) {
        el.style.transform = i ? 'rotate(' + (i === 1 ? 2.2 : -2.6) + 'deg) translateY(' + i * 5 + 'px)' : '';
        if (i) el.setAttribute('aria-hidden', 'true'); else { el.classList.add('top'); drag(el); }
      });
      count.textContent = queue.length + ' to sort \u00b7 ' + kept + ' kept and ' + removed + ' deleted this time';
      dropB.disabled = keepB.disabled = !queue.length; undoB.disabled = !history_.length;
    }
    function drag(el) {
      var x0 = 0, y0 = 0, x = 0, id = null;
      el.addEventListener('pointerdown', function (e) { if (busy || e.target.closest('a')) return; id = e.pointerId; x0 = e.clientX; y0 = e.clientY; x = 0; el.setPointerCapture(id); el.classList.add('drag'); });
      el.addEventListener('pointermove', function (e) {
        if (e.pointerId !== id) return;
        x = e.clientX - x0; el.style.transform = 'translate(' + x + 'px,' + (e.clientY - y0) * .25 + 'px) rotate(' + x / 18 + 'deg)'; stamps(el, x);
      });
      function end(e) {
        if (e.pointerId !== id) return; id = null; el.classList.remove('drag');
        if (e.type !== 'pointercancel' && Math.abs(x) > Math.min(130, el.offsetWidth * .3)) decide(x > 0);
        else { el.style.transform = ''; stamps(el, 0); }
      }
      el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    }
    function decide(keep) {
      var el = top(), it = queue[0]; if (!el || !it || busy) return;
      busy = true; stamps(el, keep ? 90 : -90);
      el.style.transform = 'translate(' + (keep ? 130 : -130) + '%,30px) rotate(' + (keep ? 22 : -22) + 'deg)'; el.style.opacity = '0';
      sb.rpc('feed_review', { p_item: it.id, p_keep: keep }).then(function (r) {
        if (r.error) throw r.error;
        setTimeout(function () { queue.shift(); done[it.id] = keep; history_.push([it, keep]); if (keep) kept++; else removed++; busy = false; draw(); }, 230);
      }).catch(function (e) { busy = false; draw(); toast(errText(e), true); });
    }
    function undo() {
      var last = history_[history_.length - 1]; if (!last || busy) return;
      busy = true;
      sb.rpc('feed_review', { p_item: last[0].id, p_keep: null }).then(function (r) {
        if (r.error) throw r.error;
        history_.pop(); delete done[last[0].id]; queue.unshift(last[0]); if (last[1]) kept--; else removed--; busy = false; draw();
      }).catch(function (e) { busy = false; toast(errText(e), true); });
    }
    function sort() {
      queue = all.filter(function (i) { return !(i.id in done) && (!topic.value || i.topic === topic.value); });
      if (order.value === 'weak') queue.sort(function (a, b) { return flags(b).length - flags(a).length; });
      draw();
    }
    order.addEventListener('change', sort); topic.addEventListener('change', sort);
    function keys(e) {
      if (!root.isConnected) return document.removeEventListener('keydown', keys);
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); decide(true); } else if (e.key === 'ArrowLeft') { e.preventDefault(); decide(false); } else if (e.key === 'z' || e.key === 'Z') undo();
    }
    document.addEventListener('keydown', keys);

    table.replaceChildren(h('div', { class: 'rv-done', text: 'Getting the cards\u2026' }));
    Promise.all([
      fetch('../feed/items.json', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('The feed list could not be loaded.'); return r.json(); }),
      sb.from('feed_reviewed').select('item,keep').limit(10000), sb.from('feed_overrides').select('item,action').limit(5000)
    ]).then(function (res) {
      if (res[1].error) throw res[1].error;
      (res[1].data || []).forEach(function (r) { done[r.item] = r.keep; });
      (res[2].data || []).forEach(function (r) { if (r.action === 'hide') done[r.item] = false; });
      /* our own articles are managed with the articles; members' posts through reports */
      all = (res[0].items || []).filter(function (i) { return !i.ours && i.type !== 'member' && /^[0-9a-f]{16}$/.test(i.id); });
      var names = {}; all.forEach(function (i) { names[i.topic] = 1; });
      Object.keys(names).sort().forEach(function (t) { topic.appendChild(h('option', { value: t, text: t.charAt(0).toUpperCase() + t.slice(1) })); });
      sort();
    }).catch(function (e) { table.replaceChildren(h('div', { class: 'msg err', text: errText(e) })); });
    return root;
  }
})();
