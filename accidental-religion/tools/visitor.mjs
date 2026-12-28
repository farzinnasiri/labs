// The opening act without a browser: the real simulation and the real story, with a visitor made of a few rules.
import { buildWorld } from '../src/world.js'; import { Sim } from '../src/sim.js'; import { Story } from '../src/story.js';
export const DT = 1 / 30;
// who: obedient (lightning where there is a choice), kind (bread where there is a choice), wild, waiter
export function opening(who, seed, print = () => {}) {
  const sim = new Sim(buildWorld(7), { n: 3000, seed }); sim.t = 0.588; for (let i = 0; i < 500; i++) { sim.step(1 / 20); sim.t = 0.588; } sim.time = 0; sim.events.length = 0;
  const ground = { x: -34, z: 12 }, view = {}, rnd = sim.R; let clock = 0, travel = 0, give = 0, over = false, n = 0;
  const c = { sim, snd: { event() {} }, ground, cam: (o) => Object.assign(view, o), landed: () => clock > 2.1, moved: () => travel, touch: () => false, say: (a, b) => (a || b) && print(clock, a, b), free() { over = true; }, rumble() {}, dust() {}, dark() {}, bread(x, z, n) { for (let k = 0; k < n; k++) sim.grain.push({ x, z, t: 2 }); } };
  const st = new Story(c); let since = 0, was = '';
  while (!over && clock < 400) {
    clock += DT; if (st.asked !== was) { was = st.asked; since = 0; } since += DT; let act = '';
    if (who === 'wild') { if (n++ % 12 === 0) { ground.x = view.x + (rnd() - 0.5) * 18; ground.z = view.z + (rnd() - 0.5) * 12; travel += 200; act = rnd() < 0.7 ? 'strike' : 'give'; } }
    else if (who !== 'waiter' && since > 1.6) { if (st.asked === 'move') { travel += 40; ground.x = view.x + Math.sin(clock) * 6; ground.z = view.z + 3; } else if (st.asked === 'strike') { ground.x = view.x - 2; ground.z = view.z + 2; act = 'strike'; } else if (st.asked === 'give') act = 'give'; else if (st.asked === 'any') act = who === 'kind' ? 'give' : 'strike'; else if (st.asked === 'tell' && since > 2) { since = 1; for (let i = 0; i < sim.n; i++) if (st.waiting?.(i)) { ground.x = sim.x[i]; ground.z = sim.z[i]; break; } } }
    if (act && ['strike', 'any', 'move', 'give'].includes(st.asked)) { if (st.asked === 'give' || act === 'give' && st.asked === 'any') give = 1.5; else sim.strike(ground.x, ground.z); }
    sim.setGod(ground.x, ground.z, true, DT); if (give > 0) { give -= DT; sim.give(ground.x, ground.z, DT); if (give <= 0) sim.stopGiving(); }
    sim.step(DT); for (const e of sim.events) if (e.type === 'strike' || e.type === 'gift') st.did(e.type === 'gift' ? 'give' : 'strike', e.x, e.z); sim.events.length = 0; st.step(DT);
  }
  sim.stopGiving(); return { sim, story: st, clock, over };
}
