// Free acts all over the open valley, without a browser: is there a person to show, and can the camera see them?
// Houses, trees and monuments count as obstacles. Other people do not. usage: node tools/sight.mjs [acts] [seed]
import { opening, DT } from './visitor.mjs'; import { Sight } from '../src/sight.js'; import { S } from '../src/sim.js';
const N = +(process.argv[2] || 60), seed = +(process.argv[3] || 11), sim = opening('obedient', seed).sim, sight = new Sight(sim.w, sim), R = sim.R, step = (n) => { for (let i = 0; i < n; i++) sim.step(DT); };
const r = { acts: 0, nobody: 0, seen: 0, hidden: 0, before: 0, dead: 0, deadSeen: 0, kin: 0, kinSeen: 0 }, ms = [];
const old = (x, z, px, pz) => sight.sees(sight.eye(x + (px - x) * 0.7, z + (pz - z) * 0.7 - 1, 29, 0.52), px, pz); // fixed angle, nearest person
for (let k = 0; k < N; k++) {
  if (sim.t > 0.4 || sim.t < 0.05) sim.t = 0.12; step(240); const v = sim.v[k % 2], x = v.x + (R() - 0.5) * 90, z = v.z + (R() - 0.5) * 80; sim.setGod(x, z, true, DT); let names = [];
  if (k % 3 === 1) { for (let i = 0; i < 45; i++) { sim.give(x, z, DT); sim.step(DT); } sim.stopGiving(); } else { sim.events.length = 0; sim.strike(x, z); names = sim.events.find((e) => e.type === 'strike').names; }
  r.acts++; const t = performance.now();
  if (names.length) { const a = names[0], j = sim.kin[a]; r.dead++; if (sight.frame(x, z, sim.x[a], sim.z[a])) r.deadSeen++; if (j !== a && !names.includes(j) && !sim.hidden[j] && sim.state[j] === S.MOURN) { r.kin++; if (sight.mourn(sim.x[a], sim.z[a])) r.kinSeen++; } ms.push(performance.now() - t); }
  else if (!sim.god.sees) r.nobody++;
  else { const q = sight.witness(sim.god.sees, x, z); ms.push(performance.now() - t); if (!q) { r.nobody++; continue; } if (q.f) r.seen++; else r.hidden++; const n = sim.god.sees.filter((q) => !sim.hidden[q.i]).sort((a, b) => a.d - b.d)[0]; if (old(x, z, sim.x[n.i], sim.z[n.i])) r.before++; }
}
ms.sort((a, b) => a - b); const w = r.seen + r.hidden;
console.log(`seed ${seed}, ${r.acts} acts. Somebody saw it: ${w}, camera can see them: ${r.seen} (nearest person at a fixed angle: ${r.before}). Nobody near: ${r.nobody}. Killed: ${r.dead}, body in view: ${r.deadSeen}. Mourner: ${r.kin}, place in view found: ${r.kinSeen}. Search took ${ms[ms.length >> 1].toFixed(1)} ms, at most ${ms.at(-1).toFixed(1)} ms`);
