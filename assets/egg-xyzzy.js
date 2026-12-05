/* /xyzzy/: a very small text adventure. Nothing is stored. */
(function () {
  'use strict';
  var out = document.getElementById('term'), form = document.getElementById('cmdform'), inp = document.getElementById('cmd');
  var R = {
    news: { n: 'The Newsroom, 3 a.m.', d: 'Rows of dark monitors. One keyboard is still warm. Doors lead north (coffee), east (archive), west (the editor’s office). A ladder goes up to the roof.', x: { n: 'coffee', e: 'archive', w: 'office', u: 'roof' } },
    coffee: { n: 'The Coffee Machine', d: 'A big chrome machine. Its screen says OUT OF ORDER. A note taped to it reads: “ASK THE TEAPOT.” The way back is south.', x: { s: 'news' }, items: ['mug'] },
    archive: { n: 'The Archive', d: 'Shelves of yellowed front pages. A pigeon stands on the shelf marked “UNSOLVED” and stares at you. Back west is the newsroom.', x: { w: 'news' }, items: [] },
    office: { n: 'The Editor’s Office', d: 'The editor is asleep on the desk under a blanket of galley proofs, snoring in 12-point type. Back east is the newsroom.', x: { e: 'news' }, items: ['pen'] },
    roof: { n: 'The Roof', d: 'The city is small from up here. A cloud shaped suspiciously like a teapot drifts by. A kettle simmers on the ledge; nobody knows who put it there. Down is the ladder.', x: { d: 'news' }, items: ['kettle'] }
  };
  var NAMES = { mug: 'a mug', pen: 'a red pen', kettle: 'a hot kettle', teabag: 'a tea bag', tea: 'a cup of tea' };
  var ALIAS = { 'tea bag': 'teabag', bag: 'teabag', 'red pen': 'pen', cup: 'mug', 'hot kettle': 'kettle', 'cup of tea': 'tea' };
  var here = 'news', inv = [], pigeon = false, won = false, moves = 0;
  function p(t, cls) { var e = document.createElement('p'); if (cls) e.className = cls; e.textContent = t; out.appendChild(e); out.scrollTop = out.scrollHeight; window.scrollTo(0, document.body.scrollHeight); }
  function look() { var r = R[here]; p(r.n.toUpperCase(), 'h'); p(r.d); var it = (r.items || []).map(function (i) { return NAMES[i]; }); if (here === 'archive' && !pigeon) it.push('a very suspicious pigeon'); if (it.length) p('You see: ' + it.join(', ') + '.'); }
  function id(w) { w = (w || '').trim(); return ALIAS[w] || w; }
  function take(w) {
    var r = R[here], i = (r.items || []).indexOf(w);
    if (w === 'pigeon') return p('The pigeon steps back. “I deny everything,” it says.');
    if (i < 0) return p(inv.indexOf(w) >= 0 ? 'You already have that.' : 'There is no ' + (w || 'that') + ' here.');
    r.items.splice(i, 1); inv.push(w); p('Taken: ' + NAMES[w] + '.');
  }
  function go(dir) {
    var d = { north: 'n', south: 's', east: 'e', west: 'w', up: 'u', down: 'd' }[dir] || dir, to = R[here].x[d];
    if (!to) return p('You walk into a wall. The wall does not comment.');
    here = to; look();
  }
  function run(line) {
    var s = line.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').replace(/\b(the|a|an|to|at|with|my)\b/g, ' ').replace(/\s+/g, ' ').trim(); if (!s) return;
    p('> ' + line, 'you'); moves++;
    if (won) return p('The story is already on page one. Reload to play again.');
    var w = s.split(' '), v = w[0], rest = id(w.slice(1).join(' '));
    if (/^(n|s|e|w|u|d|north|south|east|west|up|down)$/.test(v)) return go(v);
    if (v === 'go' || v === 'walk' || v === 'climb') return go(w[1] || '');
    switch (v) {
      case 'look': case 'l': return look();
      case 'i': case 'inventory': return p(inv.length ? 'You carry: ' + inv.map(function (i) { return NAMES[i]; }).join(', ') + '.' : 'You carry nothing but a deadline.');
      case 'take': case 'get': case 'grab': return take(rest);
      case 'drop': { var k = inv.indexOf(rest); if (k < 0) return p('You do not have that.'); inv.splice(k, 1); (R[here].items = R[here].items || []).push(rest); return p('Dropped.'); }
      case 'read': return p(here === 'coffee' && /note|machine|^$/.test(rest) ? 'It says: “ASK THE TEAPOT.” Someone underlined it twice.' : 'Nothing worth reading here, which is unusual for a newsroom.');
      case 'ask': case 'talk': case 'pet': case 'kick': case 'shoo':
        if (/pigeon/.test(rest) && here === 'archive') {
          if (v === 'pet') return p('The pigeon allows it for exactly one second.');
          if (!pigeon) { pigeon = true; R.archive.items.push('teabag'); return p('“I deny everything,” says the pigeon, and flaps off. Something small and dry drops from its wing: a tea bag.'); }
          return p('The pigeon has left the building. Officially it was never here.');
        }
        if (/editor/.test(rest) && here === 'office') return p('The editor snores: “stop the presses… later…”. Perhaps a hot drink would help.');
        if (/teapot/.test(rest)) return p('The teapot is not here. It is at /teapot/, being short and stout.');
        return p('Nobody here answers to that.');
      case 'make': case 'brew': case 'use': {
        if (!/tea|brew/.test(rest + v)) return p('You wave it around. Nothing happens, but with confidence.');
        if (inv.indexOf('tea') >= 0) return p('You already made tea. Do not push it.');
        if (inv.indexOf('mug') < 0) return p('You need something to pour it into.');
        if (inv.indexOf('teabag') < 0) return p('Tea without a tea bag is just hot water with ambitions.');
        if (inv.indexOf('kettle') < 0) return p('You need hot water. Somewhere there is a kettle, and it is probably higher than you think.');
        inv = inv.filter(function (i) { return i !== 'mug' && i !== 'teabag' && i !== 'kettle'; }); inv.push('tea');
        return p('You steep it for exactly four minutes. Not three. Not five. Four. You now hold a cup of tea.');
      }
      case 'give': case 'serve': case 'offer': case 'drink':
        if (v === 'drink') return p(inv.indexOf('tea') >= 0 ? 'Tempting. But someone needs this more than you do.' : 'You have nothing to drink. A familiar feeling.');
        if (inv.indexOf('tea') < 0) return p('You have nothing to give.');
        if (here !== 'office') return p('Nobody here deserves it.');
        won = true;
        p('The editor sniffs the air, opens one eye and sees the cup. “Is that… tea? In THIS economy?” He drinks it in one go.', '');
        p('“Run the teapot story on page one,” he whispers, and goes back to sleep.');
        p('✦ YOU WIN ✦', 'h'); p('Front page: TEAPOT REFUSES TO BREW COFFEE. Circulation up 400%. Moves: ' + moves + '. Reload to play again.');
        return;
      case 'eat': return p(/teabag/.test(rest) ? 'Dry. Educational, but dry.' : 'You are not that hungry. Or that desperate.');
      case 'xyzzy': return p('A hollow voice says “Fool.” The coffee machine hums once, sadly.');
      case 'plugh': return p('Nothing happens. Plugh is a different newspaper.');
      case 'sudo': return p('You are not in the sudoers file. This incident will be reported to the editor, who is asleep.');
      case 'hello': case 'hi': return p('Hello! The newsroom is quiet. Suspiciously so.');
      case 'die': case 'quit': return p('You are fired. This is a metaphor. You respawn at your desk.');
      case 'help': case '?': return p('Try: look, n/s/e/w/up/down, take, drop, inventory, read, ask, make tea, give tea. Goal: get the editor something hot.');
      case 'dance': return p('You dance. The monitors, one by one, pretend not to see.');
      case 'coffee': return p('Error 418: you are not a teapot, and neither is this machine, but it is still not coffee.');
      default: return p('I do not know how to “' + line.trim() + '”. The editor would call that a creative approach.');
    }
  }
  form.addEventListener('submit', function (e) { e.preventDefault(); var v = inp.value; inp.value = ''; run(v); });
  p('THE NEWSROOM AT 3 A.M.', 'h'); p('A tiny text adventure. Type “help” if you need it.'); look(); inp.focus();
})();
