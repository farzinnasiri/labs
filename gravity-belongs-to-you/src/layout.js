// Where everything stands while the world is still in order. Entry: { p, x, y, z, q (quaternion), on (index of its support) }
import { BAYS, SHELF_Y, ZB, X } from './room.js';
const Q = (ax, ay, az, a) => { const s = Math.sin(a / 2); return [ax * s, ay * s, az * s, Math.cos(a / 2)]; };
export const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const HOOK = [0, 3.34, -.62], CHAIN = .03;
export function buildLayout(S) { // the authored arrangement; tools/settle.mjs lets it come to rest and saves the result
  let seed = 11; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const L = []; const D = Math.PI / 180;
  const put = (p, x, y, z, deg = 0, on = -1, tilt) => { let q = Q(0, 1, 0, deg * D); if (tilt) q = qmul(q, tilt); L.push({ p, x, y, z, q, on }); return L.length - 1; };
  // place on top of L[i], in the local frame of that object
  const top = (i, p, lx, lz, deg = 0, h) => { const o = L[i], a = 2 * Math.atan2(o.q[1], o.q[3]), c = Math.cos(a), s = Math.sin(a); return put(p, o.x + lx * c + lz * s, o.y + (h ?? S[o.p].top ?? S[o.p].size[1]) + .004, o.z - lx * s + lz * c, a / D + deg, i); };
  const R = .014;
  // --- seating group on the rug
  const sofa = put('sofa', -1.78, R, -.78, 74); top(sofa, 'pillow1', -.46, .04, 14, .5); top(sofa, 'pillow2', .40, .06, -16, .5);
  const ct = put('coffeetable', 0, R, -.72, 0); const cy = undefined;
  const board = top(ct, 'board', .3, .06, 0, cy); { const by = S.board.size[1] - .001, back = ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook']; const c = .0575; for (let i = 0; i < 8; i++) { const x = (i - 3.5) * c; top(board, back[i] + 'W', x, 3.5 * c, 180, by); top(board, 'pawnW', x, 2.5 * c, 180, by); top(board, back[i] + 'B', x, -3.5 * c, 0, by); top(board, 'pawnB', x, -2.5 * c, 0, by); } }
  top(ct, 'teapot', -.32, -.12, 50, cy); top(ct, 'sugar', -.16, -.24, 10, cy); for (const [x, z, a] of [[-.5, .14, 20], [-.24, .2, -30], [-.52, -.26, 80]]) { const s = top(ct, 'saucer', x, z, a, cy); top(s, 'cup', 0, 0, a, .008); }
  { const b = top(ct, 'book4', -.06, .27, 90); L[b].q = qmul(Q(0, 1, 0, 1.9), Q(0, 0, 1, Math.PI / 2)); L[b].y += S.book4.size[0] / 2; }
  put('armchair', 1.74, R, -1.28, -62); put('greenchair', 1.86, R, .02, -104);
  const ot = put('ottoman', -1.0, R, .60, 16); { const b = top(ot, 'book9', .1, .05); L[b].q = qmul(Q(0, 1, 0, 2.2), Q(0, 0, 1, Math.PI / 2)); L[b].y += S.book9.size[0] / 2; const c = top(ot, 'croissant', -.2, .05, 40); }
  put('football', 1.12, R, .66, 30); put('duck', .42, R, .52, 24);
  put('chandelier', HOOK[0], HOOK[1] - CHAIN - S.chandelier.size[1], HOOK[2], 15);
  // --- right side
  const st = put('sidetable', 2.42, 0, -.62, 0); top(st, 'vaseblue', 0, 0, 40); 
  const tt = put('teatable', 2.72, 0, -1.98, -90); const tv = top(tt, 'tv', 0, .02, 18); top(tv, 'succulent', .1, 0, 0);
  put('clock', 3.13, 0, -1.0, -90); put('suitcase', 3.1, 0, -.18, -84); put('ukulele', 3.2, 0, .22, -90, -1, Q(1, 0, 0, -.2));
  put('painting1', X - .022, 1.5, .78, -90); put('oval', X - .02, 1.72, -2.08, -90);
  // --- left side
  put('plant', -2.86, 0, -2.28, 30); const ns = put('nightstand', -2.82, 0, -1.08, 90); top(ns, 'oillamp', -.10, 0, 0); top(ns, 'alarm', .13, .02, 10); 
  const bt = put('boombox', -2.9, 0, .15, 78);
  // --- mantelpiece
  const my = 1.165, mz = ZB + .36 + .125; put('mantelclock', 0, my, mz, 0); put('candelabra', -.6, my, mz, 0); put('candelabra', .6, my, mz, 0); put('horse', -.32, my, mz, 90); put('cat', .3, my, mz, -10); put('vase1', -.83, my, mz, 0); put('vase4', .83, my, mz, 200);
  put('painting2', 0, 1.5, ZB + .36 + .066, 0);
  put('candle1', -.8, .046, -2.5, 0); put('candle1', .8, .046, -2.5, 0);
  // --- bookcases
  const cz = ZB + .345, books = (x0, x1, y, lean) => { let x = x0, prev = -1; while (true) { const run = 1 + Math.floor(rnd() * 5); let id = Math.floor(rnd() * 16); for (let k = 0; k < run; k++) { const s = S['book' + id].size; if (x + s[0] > x1) return; put('book' + id, x + s[0] / 2, y, cz - .012 - rnd() * .02 - s[2] / 2, 0); x += s[0] + .0012; if (rnd() < .55) id = Math.floor(rnd() * 16); } } };
  const pile = (x, y, n) => { let h = y, on = -1; for (let i = 0; i < n; i++) { const id = Math.floor(rnd() * 16), s = S['book' + id].size; on = put('book' + id, x + s[1] / 2, h + s[0] / 2, cz - .02 - s[2] / 2, 0, on, Q(0, 0, 1, Math.PI / 2)); h += s[0] + .0008; } return [on, h]; };
  const O = (p, x, y, deg = 0, dz = 0) => put(p, x, y, cz - .13 + dz, deg);
  const F = [ // per bay, per shelf: list of [kind, from, to | prop, x, deg]
    [['b', 0, .62], ['o', 'vase2', .78], ['o', 'photo1', .98, -90]], [['o', 'lion', .2], ['b', .42, 1.12]], [['b', 0, 1.12]], [['b', 0, .5], ['o', 'brass3', .66], ['b', .82, 1.12]],
    [['p', .03, 3, 'camera'], ['b', .32, 1.12]], [['b', 0, .74], ['o', 'jug', .94, 20]], [['o', 'shell', .16, 10], ['o', 'brass3', .34], ['b', .46, 1.12]], [['b', 0, .8], ['o', 'succulent', .96]],
    [['b', 0, .7], ['p', .76, 3, 'apple']], [['o', 'elephant', .16, 0], ['b', .32, 1.12]], [['b', 0, .66], ['o', 'bust2', .92]], [['b', 0, 1.12]],
    [['o', 'brass3', .1], ['b', .22, .84], ['o', 'photo2', .99, -90]], [['b', 0, .52], ['o', 'ship', .84]], [['b', 0, .4], ['w', .48], ['b', .92, 1.12]], [['o', 'vase4', .14], ['b', .3, 1.12]]];
  BAYS.forEach(([a], bi) => SHELF_Y.forEach((y, si) => { for (const e of F[bi * 4 + si]) { const x = a + .01; if (e[0] === 'b') books(x + e[1], x + e[2], y + .0005); else if (e[0] === 'p') { const [on, h] = pile(x + e[1], y + .0005, e[2]); if (e[3]) put(e[3], x + e[1] + .12, h + .001, cz - .1, e[3] === 'camera' ? 10 : 0, on); } else if (e[0] === 'w') { put('bottleA', x + e[1], y, cz - .12, 0); put('bottleB', x + e[1] + .1, y, cz - .1, 0); put('bottleC', x + e[1] + .21, y, cz - .12, 0); put('goblet', x + e[1] + .34, y, cz - .12, 0); } else if (e[1] === 'bust2') O('horse', x + e[2], y, -80); else if (e[1] === 'ship') O('ship', x + e[2], y, 0).toString(); else O(e[1], x + e[2], y, e[3] ?? 0); } }));
  // bust on the console in the right corner behind the chairs, fruit bowl beside it
  const co = put('console', 1.0 + .95, 0, ZB + .36 + .4, 0); L.splice(co, 1);
  // --- foreground still life, bottom right
  const sb = put('sidetable', 2.55, 0, .72, 20); const bw = top(sb, 'bowl', 0, 0, 0); for (const [p, x, y, z] of [['apple', -.06, .035, .02], ['lemon', .05, .03, .055], ['pomegranate', .045, .035, -.045], ['pear', -.03, .06, -.05], ['apple', 0, .1, 0]]) put(p, L[bw].x + x, L[bw].y + y, L[bw].z + z, rnd() * 360, bw);
  const pb = put('sidetable', -2.3, 0, .84, 0); top(pb, 'bust', 0, 0, 40);
  return L;
}
