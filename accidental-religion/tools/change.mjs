// Can a visitor change a village's mind within three minutes of the open valley? Plays the opening, then one consistent visitor.
// An act every 6 seconds, aimed at the busiest place in the village, as somebody watching would. usage: node tools/change.mjs [seeds] [minutes]
// The opening is played so that both villages start with the god the visitor is trying to replace.
import { opening, DT } from './visitor.mjs'; import { S } from '../src/sim.js'; import { ICON_NAMES } from '../src/icons.js';
const seeds = (process.argv[2] || '11').split(',').map(Number), MIN = +(process.argv[3] || 3), G = (d) => (d < 0 ? 'none' : ICON_NAMES[d]);
// Where most people are standing, within 12 m of each other.
function busiest(s, v) { let best = null, bn = -1; for (let k = 0; k < 40; k++) { const i = (s.R() * s.n) | 0; if (s.vil[i] !== v || s.hidden[i] || s.state[i] === S.DEAD) continue; let n = 0; for (let j = 0; j < s.n; j += 3) if (s.vil[j] === v && !s.hidden[j] && Math.hypot(s.x[j] - s.x[i], s.z[j] - s.z[i]) < 12) n++; if (n > bn) { bn = n; best = [s.x[i], s.z[i]]; } } return best || [s.v[v].x, s.v[v].z]; }
const acts = {
  'bread for Oum': ['obedient', 0, 'give'], 'bread for Tesh': ['obedient', 1, 'give'], 'lightning on Tesh': ['kind', 1, 'strike'], 'watching Oum': ['obedient', 0, 'wait'], 'killing in Oum': ['obedient', 0, 'kill'], 'nothing': ['obedient', 0, ''],
};
for (const [name, [open, v, act]] of Object.entries(acts)) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) continue;
  for (const seed of seeds) {
    const s = opening(open, seed).sim, V = s.v[v], t0 = s.time, log = []; let k = 0, spot = [V.x, V.z], give = 0; s.events.length = 0; s.stats.killed = 0; const start = V.doctrine, share = () => V.share.map((x) => Math.round(x * 100)).join('/'), marks = [];
    while (s.time - t0 < MIN * 60) {
      if (k % 180 === 0) { if (act !== 'wait' || k === 0) spot = busiest(s, v); if (act === 'strike') { spot[0] += 2.6; s.strike(...spot); } if (act === 'kill') s.strike(...spot); if (act === 'give') give = 1.6; }
      if (k % 1800 === 1799) marks.push(share()); s.setGod(spot[0], spot[1], act !== '', DT); s.god.wait = act === 'wait' && s.time - t0 > 6; if (give > 0) { give -= DT; s.give(...spot, DT); if (give <= 0) s.stopGiving(); }
      s.step(DT); k++; for (const e of s.events) if (['doctrine', 'reformation', 'riot', 'apostasy'].includes(e.type)) log.push(`${Math.round(s.time - t0)}s ${s.v[e.v].name} ${e.type === 'riot' ? 'riots' : e.type === 'apostasy' ? 'stops believing' : 'now ' + G(e.creed)}`); s.events.length = 0;
    }
    console.log(name.padEnd(18), 'seed', seed, `${V.name}: ${G(start)} -> ${G(V.doctrine)} | arrow/hand/glass each minute ${marks.join(', ')} | other village ${G(s.v[1 - v].doctrine)} | killed ${s.stats.killed} | ${log.join(', ') || 'no change'}`);
  }
}
