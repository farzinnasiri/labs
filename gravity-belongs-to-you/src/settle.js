// The making of a room out of its strands. Every piece of the shell and every object starts as a long line through its own place, along one of the three directions,
// and shortens, slides home and widens into itself. This file only says who comes along which direction, and when: [signed direction, start], [length of time, half height, slide, -]
import { ZB } from './room.js';
const h = i => { const s = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return s - Math.floor(s); };
export const LAST = .955; // when the duck begins to set itself down
const BIG = { sofa: [-1, 0, 0, .20], armchair: [1, 0, 0, .24], greenchair: [1, 0, 0, .27], coffeetable: [0, 0, 1, .25], ottoman: [0, 0, 1, .29], clock: [0, 1, 0, .34], console: [-1, 0, 0, .22], sidetable: [1, 0, 0, .28], teatable: [1, 0, 0, .28], nightstand: [-1, 0, 0, .28], plant: [-1, 0, 0, .34], tv: [1, 0, 0, .38], chandelier: [0, 1, 0, .52], bust: [-1, 0, 0, .40], suitcase: [1, 0, 0, .40], boombox: [-1, 0, 0, .42] };
export function shellPlan(room, rows) { // two texels per piece
  const n = room.parts.length, lo = new Float32Array(n * 3).fill(1e9), hi = new Float32Array(n * 3).fill(-1e9), o = new Float32Array(256 * rows * 4); room.part.forEach((p, i) => { if (p < n) for (let k = 0; k < 3; k++) { const x = room.pos[i * 3 + k]; lo[p * 3 + k] = Math.min(lo[p * 3 + k], x); hi[p * 3 + k] = Math.max(hi[p * 3 + k], x); } });
  for (let p = 0; p < n; p++) { const c = [0, 1, 2].map(k => (lo[p * 3 + k] + hi[p * 3 + k]) / 2), e = [0, 1, 2].map(k => hi[p * 3 + k] - lo[p * 3 + k]), r = h(p), q = h(p + .5), l = Math.max(...e); let a, long = false; if (!(l > 0)) continue;
    if (l > .55 && l > 3 * [...e].sort((x, y) => x - y)[1]) { a = e.indexOf(l); long = true; } else if (c[1] < .06 || c[1] > 3.3) a = r < .74 ? 2 : 0; else if (Math.abs(c[0]) > 3.3) a = r < .5 ? 2 : 1; else a = r < .5 ? 0 : 1;
    const d = [0, 0, 0]; d[a] = a === 2 ? 1 : a === 0 ? Math.sign(c[0]) || 1 : c[1] > 1.55 ? 1 : -1; const depth = Math.max(0, c[2] - ZB) / 8.8, up = c[1] / 3.4;
    const t = (long ? .02 : .05) + depth * .15 + up * .06 + q * .10, len = .32 + .06 * r; o.set([...d, t, len, 0, (.5 + r), 0], p * 8); } return o; }
export function objectPlan(slots, NO, size, rows) { const o = new Float32Array(256 * rows * 4), done = [], seen = {};
  slots.forEach((s, i) => { if (i >= NO) { o.set([1, 0, 0, 0, .1, 0, 0, 0], i * 8); return; } const m = size(s), H = s.home, r = h(i), q = h(i + .5), B = BIG[s.name]; let d, t, len, D = 1.4;
    if (/^(painting|oval|photo)/.test(s.name)) { d = [0, 1, 0]; t = .30; len = .02; D = 0; } /* woven where they hang, see gbufF */ else if (s.name === 'duck') { d = [0, 1, 0]; t = LAST - .115; len = .145; D = .55; } else if (B) { d = B.slice(0, 3); t = B[3] + .02 * r; len = .30; D = 2.2; if (seen[s.name]) t += .03; seen[s.name] = 1; }
    else if (s.mat === 'book') { d = [Math.sign(H[0]) || 1, 0, 0]; t = .30 + .20 * (1 - Math.min(1, Math.abs(H[0]) / 3.4)) + .05 * (H[1] / 2.4) + .10 * r; len = .22; D = .8 + .8 * q; }
    else { const big = Math.min(1, s.R / .4); d = r < .45 ? [Math.sign(H[0]) || 1, 0, 0] : r < .85 ? [0, 1, 0] : [0, 0, 1]; t = .50 + .20 * (1 - big) + .08 * q; len = .20; D = .9; }
    o.set([...d, t, len, m[1] / 2, D, 0], i * 8); done.push([D ? t + len * .86 : .72, i]); });
  return { data: o, done: done.sort((a, b) => a[0] - b[0]) }; }
