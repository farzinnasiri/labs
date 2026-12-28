// What becomes of the family, for different kinds of visitor? The story's own rules (src/story.js) and the shipped simulation,
// without a screen; durations follow what the real page was measured to take.
//   node test/survival.mjs <first seed> <seeds> <workers> [rules as JSON, or "round2"] [visitors,...] [name to save as]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'; import { writeFileSync } from 'node:fs';
import { World, DT, REST, LIMITS } from '../src/sim/world.js'; import { RULES, KINDS, DIAL, kindred, choose, pull, strain, invite, ready, broken } from '../src/story.js'; import { rng } from '../src/sim/genome.js';
export const ROUND2 = { night: 9, span: 22, auto: 6, least: 0, most: 40, first: 9, share: 9, firstDay: 1, perDay: 3, relief: false, easeDay: 0, dawn: 0, detent: false, vary: false };
const FAR = { sun: 37, sea: 2.9, moon: 2.2, tree: 7.8 }; // where the test visitor's long drag ends, before any limit per pull
export const VISITORS = {
  full: { about: 'accepts every invitation, always drags all the way', push: () => 1, ease: true },
  defiant: { about: 'the same, but ignores every invitation to ease off', push: () => 1, ease: false },
  gentle: { about: 'accepts every invitation, drags a third of the way', push: () => 0.35, ease: true },
  mixed: { about: 'random strength, random direction, follows half of the calls to ease off', push: (r) => (r() < 0.5 ? -1 : 1) * (0.2 + 0.8 * r()), ease: 0.5 },
  attentive: { about: 'drags all the way, but watches the count: lets go at night and puts the world back once half are gone', push: () => 1, ease: true, watch: true },
  idle: { about: 'touches nothing', idle: true },
};
export function play(seed, who, R) {
  const V = VISITORS[who], w = new World({ seed }), r = rng(seed * 31 + who.length * 7), used = new Set(); let past = 0; for (; !ready(w, past, R) && (w.all.length || !past); past++) { w.step(); w.events.length = 0; }
  const c = choose(w, 1, R); if (!c) return { seed, who, none: true }; const K = kindred(w, c, R); for (const o of K) o.mark = 1; const gen0 = K.reduce((s, o) => s + o.gen, 0) / K.length, f = { size: K.length, kin: K.length, gens: 0, gone: false }; let secs = 0, nights = 0;
  const sees = { sun: true, sea: r() < 0.15, moon: true, tree: true }; // in ten logged browser runs of round 2 the sea was never in a place to be invited
  const step = () => { w.step(); w.events.length = 0; let n = 0, g = 0; for (const o of w.all) if (o.mark) { n++; g += o.gen; } f.kin = n; if (!n) f.gone = true; else f.gens = Math.max(f.gens, Math.floor(g / n - gen0 + 0.5)); };
  const day = (s) => { for (let i = 0; i < s * 0.5 / DT && !f.gone; i++) step(); secs += s; };
  const turn = (k, to) => { const key = DIAL[k]; w.goal[key] = pull(key, w.env[key], to, !used.size, R); w.haste = k === 'moon' ? 14 : 12; day(1.5); w.haste = 1; used.add(k); day(1.5); };
  day(9.5); let ended = false;
  while (!ended && nights < 12 && !f.gone) {
    let today = 0; if (V.idle) day(nights ? 20 : 26);
    else { if (V.watch && f.dusk && f.kin < f.dusk * 0.5) for (const k of KINDS) if (strain(w, k) > 0.12) { turn(k, REST[DIAL[k]]); today = 9; }
      for (let n = 0; n < 5 && !f.gone; n++) { const v = invite({ world: w, fam: f, used, today, seen: (k) => sees[k], R }); if (!v) break; const key = DIAL[v.kind]; if (v.ease) { if (V.ease === false || (V.ease !== true && r() > V.ease)) break; turn(v.kind, REST[key]); } else { const p = V.push(r), far = p > 0 ? FAR[v.kind] - REST[key] : (LIMITS[key][0] - REST[key]) * -1; turn(v.kind, w.env[key] + p * far); } today++; day(2); } day(3.5); }
    if (f.gone) break; f.dusk = f.kin; const from = f.gens; day(1.5); let t = 0, shown = f.gens, due = 1.6; nights++;
    while (!f.gone && f.gens - from < (V.idle ? R.auto : R.night) && t < 13) { const sp = f.gens - shown > 1 ? 5 : 26; step(); t += DT / sp; if (t > due) { due = t + 1.6; if (shown < f.gens) shown++; } if (broken(f, R)) { t = Math.max(t, 4); break; } if (V.watch && t > 1 && f.kin < f.dusk * 0.5) { t += 0.8; break; } }
    secs += t; if (f.gone || f.gens >= R.span) ended = true; else day(2.4);
  }
  return { seed, who, past, size: f.size, gens: f.gens, kin: f.kin, alive: w.all.length, secs: Math.round(secs + (f.gone ? 11 : 8)), nights };
}
if (!isMainThread) { if (workerData?.jobs) { for (const [s, v] of workerData.jobs) parentPort.postMessage(play(s, v, workerData.R)); } }
else if (process.argv[1]?.endsWith('survival.mjs')) {
  const [, , first = 1, count = 40, workers = 4, rules = '{}', who = Object.keys(VISITORS).join(','), name] = process.argv, R = rules === 'round2' ? ROUND2 : { ...RULES, ...JSON.parse(rules) }, jobs = []; for (let s = +first; s < +first + +count; s++) for (const v of who.split(',')) jobs.push([s, v]);
  const out = []; await Promise.all(Array.from({ length: +workers }, (_, k) => new Promise((ok, no) => { const wk = new Worker(new URL(import.meta.url), { workerData: { jobs: jobs.filter((_, i) => i % +workers === k), R } }); wk.on('message', (m) => out.push(m)); wk.on('error', no); wk.on('exit', ok); })));
  report(rules, R, out, who.split(','), first, count); if (name) writeFileSync(new URL(`./${name}.json`, import.meta.url), JSON.stringify({ rules: R, out }));
}
export function report(label, R, out, who, first, count) {
  const q = (v, p) => [...v].sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))]; console.log(`${label}  seeds ${first}-${+first + +count - 1}`);
  for (const v of who) { const A = out.filter((o) => o.who === v && !o.none), n = A.length, live = A.filter((o) => o.kin > 0), p = live.length / n; console.log(`  ${v.padEnd(9)} family survives ${(100 * p).toFixed(0).padStart(3)}% (±${(196 * Math.sqrt(p * (1 - p) / n)).toFixed(0)})  world empty ${(100 * A.filter((o) => !o.alive).length / n).toFixed(0).padStart(3)}%  length median ${q(A.map((o) => o.secs), .5)}s (${q(A.map((o) => o.secs), .05)}-${q(A.map((o) => o.secs), .95)})  under 60 s ${(100 * A.filter((o) => o.secs < 60).length / n).toFixed(0)}%  family at start ${q(A.map((o) => o.size), 0)}/${q(A.map((o) => o.size), .5)}/${q(A.map((o) => o.size), 1)}  n ${n}${live.length ? '  left ' + q(live.map((o) => o.kin), .5) : ''}`); }
}
