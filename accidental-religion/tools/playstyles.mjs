// Plays the same valley, with the same people and the same random seed, as different kinds of god.
// usage: node tools/playstyles.mjs [minutes] [style|all] [seed]
// Every run first plays the whole opening act, as a visitor who follows it and chooses lightning. SKIP=1 presses Skip instead.
// Only the public acts are used (move, strike, give, lift, wait), and the outcome is printed.
import { buildWorld } from '../src/world.js';
import { Sim, RITES, S } from '../src/sim.js';
import { opening } from './visitor.mjs';
import { ICON_NAMES } from '../src/icons.js';

const DT = 1 / 30, MIN = +(process.argv[2] || 8);
const at = (s, v, r = 14) => ({ x: s.v[v].x + Math.cos(s.time * 0.31) * r, z: s.v[v].z + Math.sin(s.time * 0.23) * r });

const styles = {
  absent: () => {},
  watcher(s) { const k = Math.floor(s.time / 40) % 2; s.setGod(s.v[k].x, s.v[k].z, true, DT); },
  giver(s) {
    const k = Math.floor(s.time / 30) % 2, f = s.w.fields[s.v[k].fieldIds[Math.floor(s.time / 60) % s.v[k].fieldIds.length]];
    if (s.time % 30 < 4) { s.setGod(f.x, f.z, true, DT); s.give(f.x, f.z, DT); } else { s.stopGiving(); const p = at(s, k); s.setGod(p.x, p.z, true, DT); }
  },
  tyrant(s) { const k = Math.floor(s.time / 25) % 2, p = at(s, k, 24); s.setGod(p.x, p.z, true, DT); if (s.frame % (30 * 9) === 0) s.strike(p.x, p.z); },
  // Aims at people, not at the ground.
  murderer(s) { const p = at(s, 0, 9); s.setGod(p.x, p.z, true, DT); if (s.frame % (30 * 6) === 0) { let b = 0, bd = 1e9; for (let i = 0; i < s.n; i++) { if (s.hidden[i] || s.state[i] === S.DEAD) continue; const d = (s.x[i] - p.x) ** 2 + (s.z[i] - p.z) ** 2; if (d < bd) { bd = d; b = i; } } s.strike(s.x[b], s.z[b]); } },
  split(s) {
    // Kind to the west bank, cruel to the east bank.
    const c = s.time % 40;
    if (c < 20) { const p = at(s, 0); s.setGod(p.x, p.z, true, DT); if (c > 4 && c < 9) s.give(p.x, p.z, DT); else s.stopGiving(); } else { s.stopGiving(); const p = at(s, 1, 22); s.setGod(p.x, p.z, true, DT); if (s.frame % (30 * 10) === 0) s.strike(p.x, p.z); }
  },
  oneBolt(s) { const t = s.time - s.began; s.setGod(-20, 34, t < 20, DT); if (t >= 10 && t < 10 + DT) s.strike(-20, 34); },
  collector(s) {
    const c = s.time % 24, k = Math.floor(s.time / 48) % 2, p = at(s, k);
    s.setGod(p.x, p.z, true, DT);
    if (s.god.held < 0 && c > 3 && c < 10) { let b = -1, bd = 400; for (let i = 0; i < s.n; i++) { if (s.hidden[i] || s.state[i] === S.DEAD) continue; const d = (s.x[i] - p.x) ** 2 + (s.z[i] - p.z) ** 2; if (d < bd) { bd = d; b = i; } } if (b >= 0) s.grab(b); }
    if (s.god.held >= 0) { s.carry(p.x, s.w.height(p.x, p.z) + 6, p.z); if (c > 14) s.release(0, 0); }
  },
};

const only = process.argv[3] === 'all' ? '' : process.argv[3], seed = +(process.argv[4] || 11);
const world0 = performance.now();
buildWorld(7);
console.log(`world built in ${(performance.now() - world0).toFixed(0)} ms, ${MIN} simulated minutes per god\n`);
for (const [name, act] of Object.entries(styles)) {
  if (only && only !== name) continue;
  let s; if (process.env.SKIP) { s = new Sim(buildWorld(7), { n: 3000, seed }); s.t = 0.12; s.reach = 0.6; } else s = opening('obedient', seed).sim;
  s.began = s.time; s.events.length = 0; s.stats.killed = 0;
  const t = performance.now();
  const steps = (MIN * 60) / DT;
  for (let k = 0; k < steps; k++) { act(s); s.god.wait = s.god.still > 6; s.step(DT); } // the browser makes the same rule for the hourglass
  const ms = (performance.now() - t) / steps;
  const count = (k) => s.events.filter((e) => e.type === k).length;
  console.log(`#${seed} ${name}: riots ${count('riot')}, feuds ${count('feud')}, monuments ${count('monument')}, small churches ${count('sect')}, killed ${s.stats.killed}, prophets made ${count('prophet')} | ` + s.v.map((v) => `${v.name}: ${v.doctrine < 0 ? 'none' : ICON_NAMES[v.doctrine] + ' (' + s.epithet(v) + ')'} ${v.share.map((x) => Math.round(x * 100)).join('/')} none ${Math.round((1 - v.believers / v.pop) * 100)} rite ${v.riteShare ? RITES[v.rite] : '-'}`).join(' | '));
  console.log(`${name.toUpperCase()}   day ${s.day}, ${ms.toFixed(2)} ms/step, killed ${s.stats.killed}, stories told ${s.stats.told}, moved house ${s.stats.moved}`);
  for (const v of s.v) {
    const believers = Math.round(v.share.reduce((a, b) => a + b, 0) * 100);
    console.log(`  ${v.name.padEnd(5)} pop ${String(v.pop).padStart(4)}  ${v.doctrine < 0 ? 'no religion'.padEnd(28) : `${ICON_NAMES[v.doctrine].padEnd(9)} "${s.epithet(v)}"`.padEnd(34)} believers ${String(believers).padStart(3)}%  arrow/hand/glass ${v.share.map((x) => Math.round(x * 100)).join('/')}  love ${v.love.toFixed(2)} fear ${v.fear.toFixed(2)} anger ${v.anger.toFixed(2)}  rite: ${v.riteShare ? RITES[v.rite] + ` (${Math.round(v.riteShare * 100)}%)` : '-'}  stone ${v.mon.built}/${v.mon.total}  dissenters ${Math.round(v.heretics * 100)}%${v.sect.creed >= 0 ? ` (${v.sect.count} for the ${ICON_NAMES[v.sect.creed]}, ${v.sect.formed || 0} in formation)` : ''}`);
  }
  console.log('  ' + s.events.filter((e) => ['doctrine', 'reformation', 'monument', 'assembly', 'riot', 'topple', 'feud', 'apostasy', 'sect'].includes(e.type)).map((e) => `d${e.day}@${Math.round(e.time)}s ${e.type}${e.v >= 0 ? ':' + s.v[e.v].name : ''}${e.creed >= 0 ? '=' + ICON_NAMES[e.creed] : ''}${e.count ? '(' + e.count + ')' : ''}`).slice(0, 16).join(', ') + '\n');
}
