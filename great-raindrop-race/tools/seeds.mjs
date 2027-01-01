// Which evenings have a race worth watching? Plays every seed with the same code as the page and lists the close ones.
//   node tools/seeds.mjs 16:9 1 200 [from]
import { World, frame } from '../src/world.js';
const [,, shape = '16:9', a = 1, n = 100, from = 52] = process.argv, [w, h] = { '16:9': [1920, 1080], '9:16': [1080, 1920], '4:5': [1080, 1350] }[shape], size = frame(w, h), until = Date.now() + 25e3; let played = 0, times = [], gaps = [];
for (let seed = +a; seed < +a + +n && Date.now() < until; seed++) {
  const o = new World({ seed, size, from: +from, demo: true }); let close = 0; for (let i = 0; i < 120 * 40 && !o.game.result; i++) o.step(); const g = o.game, r = g.result; played++; if (!r) { times.push(40); continue; } times.push(g.took); gaps.push(r.by ?? 0);
  if (r.kind === 'win' && !r.blown && g.changes > 0 && r.by < 22 && g.took > 9 && g.took < 24) console.log(shape, 'from', from, 'seed', seed, `${g.took.toFixed(1)} s, ${g.changes} changes at ${g.flip.join(' ')}, ${r.by.toFixed(1)} mm, ${r.who ? 'rival' : 'yours'}`);
}
const mid = (x) => x.sort((p, q) => p - q)[x.length >> 1]; console.log(shape, from, 'played', played, 'median', mid(times)?.toFixed(1), 's, gap', mid(gaps)?.toFixed(0), 'mm');
