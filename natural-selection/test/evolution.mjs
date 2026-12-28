// The experiment: identical seeds and pressures, with inheritance tied to success (selection) and untied from it (control).
//   node test/evolution.mjs [seeds] [workers] [first seed] [name]   writes test/<name>.json, stamped with a hash of src/sim
import { writeFileSync, readFileSync, readdirSync } from 'node:fs'; import { createHash } from 'node:crypto'; import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { World, G, MAX_POP } from '../src/sim/world.js'; import { NEUTRAL, NAMES } from '../src/sim/genome.js';
const T0 = 150, T1 = 1000;
const PRESS = { calm: {}, flood: { sea: 4 }, cold: { temp: -4 }, heat: { temp: 37 }, forest: { canopy: 8 }, heavy: { gravity: 2.2 }, light: { gravity: 0.25 } };
const TRAITS = ['size', 'leg', 'thick', 'neck', 'fin', 'fur', 'sail', 'armor', 'gill', 'carn', 'girth', 'tail'];
function run({ name, heredity, seed }) {
  const w = new World({ seed, heredity }), snap = () => TRAITS.map((t) => w.mean(G[t])); let before = null, last = null, lo = 1e9, hi = 0, n = 0, capped = 0, died = 0, hunterTime = 0;
  for (let i = 0; i < T1 * 10; i++) {
    if (i === T0 * 10) { before = w.all.length ? snap() : null; Object.assign(w.goal, PRESS[name]); w.haste = 6; } if (i === T0 * 10 + 100) w.haste = 1;
    w.step(); w.events.length = 0; const k = w.all.length; if (!k) { died = +w.t.toFixed(0); break; }
    if (i > T0 * 10) { n++; lo = Math.min(lo, k); hi = Math.max(hi, k); capped += k >= MAX_POP; if (i % 100 === 0) { if (k >= 10) last = snap(); hunterTime += w.all.some((c) => c.p.carn > 0.38) ? 100 : 0; } }
  }
  return { name, heredity, seed, died, end: w.all.length, lo: lo > 1e8 ? 0 : lo, hi, capped: +(capped / Math.max(1, n)).toFixed(3), hunters: w.all.filter((c) => c.p.carn > 0.38).length, hunterTime: +(hunterTime / Math.max(1, n)).toFixed(2), gens: w.all.length ? Math.round(w.all.reduce((s, c) => s + c.gen, 0) / w.all.length) : 0, lines: w.lines.filter((l) => l.now).length, change: before && last ? last.map((v, i) => +(v - before[i]).toFixed(4)) : null, causes: w.causes };
}
if (!isMainThread) { for (const j of workerData) parentPort.postMessage(run(j)); }
else {
  const SEEDS = +(process.argv[2] || 16), WORKERS = +(process.argv[3] || 4), FIRST = +(process.argv[4] || 101), NAME = process.argv[5] || 'results', dir = new URL('../src/sim/', import.meta.url), hash = createHash('sha256'); for (const f of readdirSync(dir).sort()) hash.update(readFileSync(new URL(f, dir))); const sim = hash.digest('hex').slice(0, 12);
  const jobs = []; for (const name of Object.keys(PRESS)) for (const heredity of [true, false]) for (let seed = FIRST; seed < FIRST + SEEDS; seed++) jobs.push({ name, heredity, seed });
  const out = []; await Promise.all(Array.from({ length: WORKERS }, (_, k) => new Promise((res, rej) => { const wk = new Worker(new URL(import.meta.url), { workerData: jobs.filter((_, i) => i % WORKERS === k) }); wk.on('message', (m) => out.push(m)); wk.on('error', rej); wk.on('exit', res); })));
  const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, sd = (a) => { const m = avg(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); }, f = (x) => (x >= 0 ? '+' : '') + x.toFixed(2);
  console.log(`sim ${sim}  seeds ${FIRST}-${FIRST + SEEDS - 1}  pressure at t=${T0}, end t=${T1}, cap ${MAX_POP}. Change in population mean, mean (SD) [min..max]; worlds that died out count up to their last census with 10+ animals.`);
  for (const name of Object.keys(PRESS)) { const S = out.filter((o) => o.name === name && o.heredity), C = out.filter((o) => o.name === name && !o.heredity);
    for (const [lab, r] of [['selection', S], ['control', C]]) console.log(`${name} ${lab}: extinct ${r.filter((o) => o.died).length}/${r.length}, final pop ${r.map((o) => o.end).sort((a, b) => a - b).join(' ')}, at cap ${(avg(r.map((o) => o.capped)) * 100).toFixed(1)}% of time (worst world ${(Math.max(...r.map((o) => o.capped)) * 100).toFixed(0)}%), generations ${Math.round(avg(r.filter((o) => o.gens).map((o) => o.gens)))}, hunters left in ${r.filter((o) => o.hunters).length}, founding lines left ${avg(r.map((o) => o.lines)).toFixed(1)}`);
    TRAITS.forEach((t, i) => { const a = S.filter((o) => o.change).map((o) => o.change[i]), b = C.filter((o) => o.change).map((o) => o.change[i]), d = (avg(a) - avg(b)) / Math.sqrt(sd(a) ** 2 / a.length + sd(b) ** 2 / b.length); if (Math.abs(d) > 2.5) console.log(`    ${t.padEnd(6)} selection ${f(avg(a))} (${sd(a).toFixed(2)}) [${f(Math.min(...a))}..${f(Math.max(...a))}]   control ${f(avg(b))} (${sd(b).toFixed(2)})   t=${d.toFixed(1)}`); }); }
  writeFileSync(new URL(`./${NAME}.json`, import.meta.url), JSON.stringify({ sim, TRAITS, T0, T1, cap: MAX_POP, PRESS, out }));
}
