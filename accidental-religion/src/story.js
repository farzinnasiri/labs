// The opening act. One line, one thing to do, one consequence, then the next line.
// The acts are the visitor's own and the people really fall, run, eat and copy each other, but who stands where is arranged,
// and in here telling somebody always works. Afterwards the same people carry on by themselves.
import { CHUTE } from './world.js';
import { S, P, RITES, RITE_POSE, VERB, DO } from './sim.js';

const cap = (s) => s[0].toUpperCase() + s.slice(1), W = 6.2832;

export class Story {
  constructor(c) {
    this.c = c; this.sim = c.sim; this.T = 0; this.t0 = 0; this.asked = ''; this.last = null; this.tag = this.eye = -1; this.tick = null; this.log = []; this.lost = false;
    const { sim } = this, r = [0, 1, 2, 3, 4]; for (let k = 4; k > 0; k--) { const j = (sim.R() * (k + 1)) | 0; [r[k], r[j]] = [r[j], r[k]]; } this.rite = r.slice(0, 3);
    Object.assign(sim, { calm: true, mercy: true, reach: 0.42, hold: 0, gossip: 0.2 }); this.g = this.script(); this.next();
  }
  next() { const r = this.g.next(); this.t0 = this.T; if (r.done) { this.cond = null; this.over = true; } else this.cond = typeof r.value === 'number' ? (t) => t >= r.value : r.value; }
  step(dt) { this.T += dt; this.tick?.(dt); if (this.cond?.(this.T - this.t0)) this.next(); }
  say(s) { this.asked = ''; this.c.say(s, '', ''); this.log.push([this.T, s]); }
  // acts: which presses count now. 'any' lets a click be a click and a hold be a hold.
  ask(s, what, act) { this.last = null; this.asked = act; this.c.say(s, what, act); this.log.push([this.T, s, what]); }
  did(type, x, z) { if (this.last || !this.asked) return; this.last = { type, x, z }; this.asked = ''; this.c.say('', '', ''); }
  // Nobody is hurried. If nothing happens, that is remarked upon, and the offer stands.
  *wait(what, act, C, nudge, alone) {
    this.alone = false; yield (t) => this.last || t > 13; if (this.last) return; this.ask(nudge, what, act); yield (t) => this.last || t > 13; if (this.last) return;
    // Do nothing at all, and it happens without you. That is rather the point.
    this.alone = true; if (act === 'give') { this.c.bread(C.x - 1, C.z + 3, 60); this.last = { type: 'give', x: C.x - 1, z: C.z + 3 }; } else { this.sim.strike(C.x - 3, C.z + 2.5); this.last = { type: 'strike', x: C.x - 3, z: C.z + 2.5 }; }
    this.asked = ''; this.c.say('', '', ''); yield 1.3; this.say(alone); yield 2.2;
  }
  // Everybody who is not in the scene goes home first, while nobody is looking.
  clear(v, C, r, cast) { const { sim } = this, on = new Set(cast); for (let i = 0; i < sim.n; i++) { if (on.has(i) || sim.state[i] === S.DEAD || sim.hidden[i]) continue; const d = Math.hypot(sim.x[i] - C.x, sim.z[i] - C.z); if (d > (sim.vil[i] === v ? r : 60)) continue; const h = sim.w.houses[sim.home[i]]; sim.x[i] = h.doorX; sim.z[i] = h.doorZ; sim.y[i] = sim.w.walkY(h.doorX, h.doorZ); sim.routine(i); } }

  // ---- directing
  crowd(v, n, skip = []) {
    const { sim } = this, l = [], seen = new Set(); for (let i = 0; i < sim.n; i++) if (sim.vil[i] === v && !skip.includes(i) && sim.state[i] !== S.DEAD) l.push(i);
    const w = sim.v[v]; l.sort((a, b) => Math.hypot(sim.x[a] - w.x, sim.z[a] - w.z) - Math.hypot(sim.x[b] - w.x, sim.z[b] - w.z));
    const out = []; for (const i of l) { if (out.length >= n) break; if (out.length < 14) { const m = sim.name(i); if (seen.has(m) || sim.job[i] === 5 && out.length < 4) continue; seen.add(m); } out.push(i); } return out;
  }
  place(i, x, z, pose, o) { const { sim } = this; sim.hidden[i] = 0; sim.x[i] = x; sim.z[i] = z; sim.y[i] = sim.w.walkY(x, z); sim.vx[i] = sim.vz[i] = 0; sim.fear[i] = sim.anger[i] = 0; sim.cast(i, x, z, pose, o); sim.pose[i] = pose; }
  // An open half circle, so that nobody turns their back on you for long and there is room in the middle.
  half(k, n, r0, r1, C) { const a = Math.PI * (1.08 + 0.84 * ((k + 0.5) / n) * 1) , r = r0 + (r1 - r0) * ((k * 0.618) % 1); return [C.x + Math.cos(a) * r * 1.25, C.z + Math.sin(a) * r]; }
  back(list, C, look, pose, run = true) { const { sim } = this; list.forEach((i) => { if (sim.state[i] === S.AIR || sim.state[i] === S.HELD) { this.late.push([i, look, pose]); return; } const [x, z] = this.spot.get(i); sim.cast(i, x, z, pose(i), { run, god: look < 0, lx: look >= 0 ? sim.x[look] : 0, lz: look >= 0 ? sim.z[look] : 0 }); }); }
  late_() { const { sim } = this; this.late = this.late.filter(([i, look, pose]) => { if (sim.state[i] === S.AIR || sim.state[i] === S.DOWN && sim.timer[i] > 0.2) return true; const [x, z] = this.spot.get(i); sim.cast(i, x, z, pose(i), { run: true, god: look < 0, lx: look >= 0 ? sim.x[look] : 0, lz: look >= 0 ? sim.z[look] : 0 }); return false; }); }
  // Told by somebody nearby, who was told by somebody nearby. Starts with those who already do it.
  spread(v, creed, rite, from, limit, pace, green) {
    const { sim } = this, inn = new Set(from), C = sim.v[v]; let q = inn.size, front = [...from];
    const rest = []; for (let i = 0; i < sim.n; i++) if (sim.vil[i] === v && !inn.has(i) && !sim.hidden[i] && sim.state[i] !== S.DEAD && Math.hypot(sim.x[i] - C.x, sim.z[i] - C.z) < C.r * 2.1) rest.push(i);
    const o = from[0], d = (i) => Math.hypot(sim.x[i] - sim.x[o], sim.z[i] - sim.z[o]); rest.sort((a, b) => d(a) - d(b)); this.count = inn.size;
    return (dt) => { this.late_(); q = Math.min(limit, q * Math.exp(dt * pace)); while (inn.size < q && rest.length) { const i = rest.shift(); inn.add(i); const j = front[(sim.R() * front.length) | 0]; this.join(i, j, creed, rite, green); front.push(i); if (front.length > 60) front.shift(); if (sim.busy(i)) sim.cast(i, sim.x[i], sim.z[i], RITE_POSE[rite], { god: !green, lx: green ? sim.rock.x : 0, lz: green ? sim.rock.z : 0 }); } this.count = inn.size; };
  }
  join(i, from, creed, rite, green) { const { sim } = this; if (green) { sim.other[i] = 1; sim.rite[i] = rite; sim.riteW[i] = 1; sim.creed[i] = 255; } else sim.convince(from, i, creed, rite); }
  // Whoever is standing where the stone will be, is not.
  path(w) { const { sim } = this, [x0, z0, x1, z1] = CHUTE, L = Math.hypot(x1 - x0, z1 - z0), ux = (x1 - x0) / L, uz = (z1 - z0) / L; for (let i = 0; i < sim.n; i++) { if (sim.vil[i] !== 2 && !(sim.z[i] < -80) || sim.hidden[i]) continue; const a = (sim.x[i] - x0) * ux + (sim.z[i] - z0) * uz; if (a < 0 || a > L + 1) continue; const s = (sim.x[i] - x0) * uz - (sim.z[i] - z0) * ux; if (Math.abs(s) >= w) continue; const e = (s < 0 ? -1 : 1) * (w + 0.4 + sim.sense[i] * 2.5) - s; sim.x[i] += uz * e; sim.z[i] -= ux * e; if (sim.state[i] !== S.CAST) sim.cast(i, sim.x[i], sim.z[i], P.STAND, { god: false, lx: x1, lz: z1 }); } }
  formed() { const { sim } = this; let n = 0, k = 0; for (let i = 0; i < sim.n; i++) if (sim.vigil?.fl[i] >= 0) { n++; if (sim.state[i] === S.SWARM && sim.speed[i] < 2.5) k++; } return k / (n || 1); }
  release() { const { sim } = this; sim.stage = null; this.tick = null; for (let i = 0; i < sim.n; i++) if (sim.state[i] === S.CAST) sim.routine(i); }

  *script() {
    const { sim, c } = this, [rO, rT, rI] = this.rite, name = (i) => sim.name(i); this.late = []; this.spot = new Map();
    // ---- 1. Oum. It comes down.
    const O = { x: -34, z: 12 }; sim.stage = { ...O, r: 17 }; sim.t = 0.588;
    const all = this.crowd(0, 34), L = all[0], B = all[1], D = all[2], cast = all.slice(0, 13), outer = all.slice(13);
    const near = cast.slice(1); near.forEach((i, k) => { const a = Math.PI * (1.0 + 0.66 * (k - 1) / 10), r = 5.4 + (k * 0.618 % 1) * 1.8; this.spot.set(i, [O.x + Math.cos(a) * r * 1.2, O.z + Math.sin(a) * r]); }); this.spot.set(L, [O.x + 2.6, O.z + 0.9]); this.spot.set(B, [O.x + 5.9, O.z + 0.2]); this.spot.set(D, [O.x - 4.4, O.z + 0.9]); // Nobody stands behind these three.
    outer.forEach((i, k) => { const a = Math.PI * (0.93 + 1.14 * (k + 0.5) / outer.length), r = 10.4 + (k % 3) * 1.5; this.spot.set(i, [O.x + Math.cos(a) * r * 1.12, O.z + Math.sin(a) * r]); });
    this.clear(0, O, 17, all); const idle = [P.CHAT, P.STAND, P.SHRUG, P.STAND, P.CHAT]; for (const i of all) { const [x, z] = this.spot.get(i); this.place(i, x, z, i === L ? RITE_POSE[rO] : idle[i % 5], { god: false, lx: x + Math.sin(i) * 3, lz: z + 4 }); }
    // The whole valley looks at the same thing, except for one person, who is busy.
    for (let i = 0; i < sim.n; i++) if (i !== L && !sim.hidden[i] && Math.hypot(sim.x[i] - O.x, sim.z[i] - O.z) < 48) { if (all.includes(i)) sim.cast(i, ...this.spot.get(i), P.GAZE, { god: false, lx: O.x + 6, lz: O.z - 200 }); else sim.gaze(i, O.x + 6, O.z - 200, 5); sim.head[i] = Math.PI + (sim.sense[i] - 0.5) * 0.5; }
    c.cam({ x: O.x + 3.4, z: O.z - 28, dist: 42, pitch: -0.27, y: 11.4, fov: 56 }, 0);
    yield () => c.landed();
    for (const i of all) if (i !== L) sim.jump[i] = sim.time + sim.sense[i] * 0.25;
    yield 1.2; { let u = 0; this.tick = (dt) => { this.late_(); u = Math.min(1, u + dt / 1.5); sim.t = 0.588 - 0.124 * u * u * (3 - 2 * u); }; }
    c.cam({ x: O.x + 0.8, z: O.z + 0.2, dist: 26.5, pitch: 0.42, y: 0.5, fov: 30 }, 1.5); yield 1.6; for (const i of near) sim.pose_(i, P.GAZE);
    // They get out of its way, and look at it.
    this.tick = () => { this.late_(); const g = c.ground; for (const i of near) { if (sim.state[i] !== S.CAST) continue; const [x, z] = this.spot.get(i), dx = x - g.x, dz = z - g.z, d = Math.hypot(dx, dz) || 1; const k = d < 3.4 ? 3.4 / d : 1, nx = g.x + dx * k, nz = g.z + dz * k; if (Math.hypot(nx - sim.tx[i], nz - sim.tz[i]) > 0.8) { if (k > 1 && sim.time - sim.jump[i] > 1.2) sim.jump[i] = sim.time; sim.cast(i, nx, nz, this.poseOf?.(i) ?? P.GAZE, { run: k > 1 }); } } };
    yield 0.4;
    this.ask('Nobody in Oum has seen anything like you.', c.touch() ? 'Drag to move' : 'Move', 'move'); const m0 = c.moved();
    yield (t) => this.last || t > 1.6 && c.moved() - m0 > 700 || t > 11;
    if (!this.last) { this.say('They have no word for you.'); yield 2.3; }
    // ---- 2. A fright, and a coincidence.
    if (!this.last) { this.tag = L; this.ask(`${name(L)} is ${RITES[rO]}. ${name(L)} does that.`, 'Click', 'strike'); yield* this.wait('Click', 'strike', O, `${name(L)} is still ${RITES[rO]}.`, 'You did nothing. Lightning came anyway.'); } this.tag = L;
    { const h = this.last, hit = Math.hypot(sim.x[L] - h.x, sim.z[L] - h.z) < 1.8; this.tick = () => this.late_(); sim.cast(L, ...this.spot.get(L), RITE_POSE[rO], { god: false }); sim.y[L] = sim.w.walkY(sim.x[L], sim.z[L]); sim.jump[L] = -9;
      const fell = near.filter((i) => sim.state[i] === S.AIR).length; yield 1.1;
      this.say(hit ? `You hit ${name(L)}. ${name(L)} is fine. ${name(L)} was ${RITES[rO]}.` : fell > 2 ? `They fell over. ${name(L)} did not. ${name(L)} was ${RITES[rO]}.` : `They all ran. ${name(L)} did not. ${name(L)} was ${RITES[rO]}.`); }
    yield 1.7; this.back(near, O, L, (i) => (i % 3 ? P.SHRUG : P.FREEZE)); yield 2.2;
    this.eye = this.tag = B; c.cam({ x: O.x + 4.4, z: O.z + 0.6, dist: 16.5, pitch: 0.34, y: 0, fov: 30 }, 1.7); this.say(`So ${name(B)} tries ${RITES[rO]} too.`); yield 0.9; sim.pose_(B, RITE_POSE[rO], false); yield 2.3; sim.pose_(D, RITE_POSE[rO], false); this.eye = this.tag = D; c.cam({ x: O.x + 0.6, z: O.z + 0.2, dist: 26.5, pitch: 0.42, y: 0.5, fov: 30 }, 1.5); this.say(`And ${name(D)}.`); yield 1.9; this.eye = -1; this.tag = L;
    // ---- 3. A gift.
    this.ask('It cannot hurt.', c.touch() ? 'Hold, to drop bread' : 'Hold the button, to drop bread', 'give'); yield* this.wait(c.touch() ? 'Hold, to drop bread' : 'Hold the button, to drop bread', 'give', O, `${name(L)}, ${name(B)} and ${name(D)} are ${RITES[rO]}, and waiting.`, 'A baker has tripped. There is bread everywhere.');
    yield this.alone ? 0.2 : 1.7; { const g = this.last || c.ground; for (const i of near) if (sim.state[i] !== S.AIR) { const k = near.indexOf(i), a = k * 2.4, r = 2 + (k % 4) * 1.1; sim.cast(i, g.x + Math.cos(a) * r, g.z + Math.sin(a) * r, P.PICK, { run: true, god: false, lx: g.x, lz: g.z }); sim.loaf[i] = sim.time + 14; } }
    yield 1.3; this.say(`Bread! Just when ${name(L)}, ${name(B)} and ${name(D)} were ${RITES[rO]}.`); yield 2.9;
    for (const i of [L, ...near]) { sim.loaf[i] = 0; sim.convince(L, i, 0, rO); } this.back(near, O, -1, () => RITE_POSE[rO]); sim.pose_(L, RITE_POSE[rO]); this.tag = -1;
    this.say(`That settles it. Everybody ${VERB[rO]}.`); yield 2.9;
    // ---- 4. Somebody tells it.
    c.cam({ x: O.x, z: O.z - 5, dist: 38, pitch: 0.50, y: 0, fov: 31 }, 1.6); for (const i of outer) sim.cast(i, ...this.spot.get(i), i % 2 ? P.SHRUG : P.STAND, { god: false, lx: O.x, lz: O.z });
    let told = 0; const busy = new Set(), done = new Set([L, ...near]), runs = [];
    this.waiting = (i) => sim.vil[i] === 0 && !sim.hidden[i] && !done.has(i) && !busy.has(i) && (sim.state[i] === S.CAST || sim.busy(i)); const send = (i) => { let j = -1, bd = 1e9; for (const k of done) { if (busy.has(k) || sim.state[k] !== S.CAST) continue; const d = Math.hypot(sim.x[k] - sim.x[i], sim.z[k] - sim.z[i]); if (d < bd) { bd = d; j = k; } } if (j < 0) return; busy.add(j).add(i); const a = Math.atan2(sim.z[j] - sim.z[i], sim.x[j] - sim.x[i]); sim.cast(j, sim.x[i] + Math.cos(a) * 1.7, sim.z[i] + Math.sin(a) * 1.7, P.TELL, { run: true, god: false, lx: sim.x[i], lz: sim.z[i] }); runs.push({ i, j, t: 0, near: 0 }); };
    this.tick = (dt) => { this.late_(); if (this.asked === 'tell') if (runs.length < 3) { let b = -1, bd = 3.2; for (let i = 0; i < sim.n; i++) if (this.waiting(i)) { const d = Math.hypot(sim.x[i] - c.ground.x, sim.z[i] - c.ground.z); if (d < bd) { bd = d; b = i; } } if (b >= 0) { sim.cast(b, sim.x[b], sim.z[b], P.SHRUG, { god: false, lx: O.x, lz: O.z }); send(b); } }
      for (const r of [...runs]) { r.t += dt; if (Math.hypot(sim.x[r.i] - sim.x[r.j], sim.z[r.i] - sim.z[r.j]) < 2.9) { if (!r.near) sim.cast(r.i, sim.x[r.i], sim.z[r.i], P.FREEZE, { god: false, lx: sim.x[r.j], lz: sim.z[r.j] }); r.near += dt; } if (r.near > 1.1 || r.t > 4) { runs.splice(runs.indexOf(r), 1); busy.delete(r.i); busy.delete(r.j); done.add(r.i); told++; sim.convince(r.j, r.i, 0, rO); sim.jump[r.i] = sim.time; sim.pose_(r.i, RITE_POSE[rO]); sim.pose_(r.j, RITE_POSE[rO]); snd(c, 'bell', { k: told * 2 }); } } };
    yield 1.4; this.ask('The others have not heard about it.', 'Point at one of them', 'tell'); yield (t) => told >= 3 || t > 13 || this.last;
    this.say(told ? 'Told by somebody who was told by somebody.' : 'They tell each other anyway.'); sim.stage = null; this.tick = this.spread(0, 0, rO, [...done], 900, 0.62); c.cam({ x: O.x + 1, z: O.z - 3, dist: 74, pitch: 0.66, y: 0, fov: 38 }, 0.7); yield 4.2;
    { let blind = 0; for (let i = 0; i < sim.n; i++) if (sim.vil[i] === 0 && sim.creed[i] === 0 && !sim.seen[i]) blind++; const n = this.count; this.say(blind > n * 0.4 ? `Now ${n} people ${DO[rO]}. ${blind} of them never saw a thing.` : `Now ${n} people ${DO[rO]}. ${name(L)} is no longer mentioned.`); } yield 3.6;
    // ---- 5. Dusk: the shape.
    for (let i = 0; i < sim.n; i++) if (sim.vil[i] === 0 && sim.creed[i] !== 0) sim.convince(L, i, 0, rO); this.release(); sim.hold = (0.642 - sim.t) / 4.2; c.cam({ x: -4, z: 40, dist: 108, pitch: 0.86, y: 0, fov: 42 }, 1.0); sim.god.x = c.ground.x; sim.god.z = c.ground.z; sim.descend();
    this.say('At dusk they stand in your shape, in case you are looking.'); yield 4.2; sim.hold = 0.0012; yield (t) => t > 7 || this.formed() > 0.86;
    this.ask('', c.touch() ? 'Drag. See who follows' : 'Move. See who follows', 'move'); { const m = c.moved(); yield (t) => t > 5 && c.moved() - m > 900 || t > 16; }
    this.say('Nobody asked them to.'); yield 3.2;
    // ---- 6. Tesh, the next morning. The same visitor, another accident.
    const A = { x: 45, z: 2 }; sim.hold = 0.145; c.cam({ x: A.x, z: A.z + 6, dist: 60, pitch: 0.5, y: 0, fov: 36 }, 0.75); this.say('The next morning, across the river.'); yield () => sim.t > 0.80 && sim.t < 0.99; sim.endVigil(); yield () => sim.t < 0.5 && sim.t > 0.10; sim.hold = 0.0004;
    const tesh = this.crowd(1, 30), Q = tesh[0]; sim.stage = { ...A, r: 16 }; this.clear(1, A, 16, tesh); tesh.forEach((i, k) => { const p = k ? this.half(k - 1, 29, 5.0, 11.5, A) : [A.x + 2.6, A.z + 1]; this.spot.set(i, p); this.place(i, ...p, k ? idle[i % 5] : RITE_POSE[rT], { god: k > 0 }); });
    c.cam({ x: A.x + 0.4, z: A.z - 1.5, dist: 29, pitch: 0.43, y: 0.1, fov: 30 }, 1.5); this.tag = Q; this.tick = () => this.late_(); this.last = null; yield 1.6;
    this.ask(`This is Tesh. ${name(Q)} is ${RITES[rT]}.`, 'Click to frighten them, or hold to feed them', 'any'); yield* this.wait('Click to frighten them, or hold to feed them', 'any', A, 'Tesh is not expecting anything.', 'You did nothing. Lightning came anyway.'); const kind = this.last.type === 'give' ? 1 : 0, tl = tesh.slice(1); this.asked = '';
    sim.cast(Q, ...this.spot.get(Q), RITE_POSE[rT], { god: false }); sim.y[Q] = sim.w.walkY(sim.x[Q], sim.z[Q]); sim.jump[Q] = -9;
    if (kind) { yield 1.6; const g = this.last || c.ground; tl.slice(0, 16).forEach((i, k) => { const a = k * 2.4, r = 2 + (k % 5); sim.cast(i, g.x + Math.cos(a) * r, g.z + Math.sin(a) * r, P.PICK, { run: true, god: false, lx: g.x, lz: g.z }); sim.loaf[i] = sim.time + 12; }); yield 1.0; } else yield 1.1;
    this.say(kind ? `Bread fell on Tesh while ${name(Q)} was ${RITES[rT]}.` : `Tesh was struck while ${name(Q)} was ${RITES[rT]}.`); yield 1.8; if (!kind) { this.back(tl, A, Q, () => P.SHRUG); yield 1.6; }
    for (const i of tesh) { sim.loaf[i] = 0; sim.convince(Q, i, kind, rT); } this.back(tl, A, -1, () => RITE_POSE[rT]); sim.pose_(Q, RITE_POSE[rT]); this.tag = -1; sim.stage = null; this.tick = this.spread(1, kind, rT, tesh, 900, 0.8); c.cam({ x: A.x, z: A.z + 2, dist: 72, pitch: 0.64, y: 0, fov: 38 }, 0.8);
    this.say(kind ? `So Tesh ${VERB[rT]}. And what they saw was a hand.` : `So Tesh ${VERB[rT]}, to be on the safe side.`); yield 4.6;
    // ---- 7. The bridge.
    for (let i = 0; i < sim.n; i++) if (sim.vil[i] === 1 && sim.creed[i] === 255) sim.convince(Q, i, kind, rT); this.release(); const br = sim.w.bridges[0], sides = [this.crowd(0, 64), this.crowd(1, 64)]; c.dark(1); yield 0.42; this.clear(-1, br, 0, sides.flat()); c.dark(0);
    // The keenest stand on the bridge itself, three abreast, with a gap between them that nobody wants to cross.
    sides.forEach((l, s) => l.forEach((i, k) => { const e = s ? 1 : -1, q = k - 15, x = br.x + e * (k < 15 ? 2.6 + ((k / 3) | 0) * 1.45 : br.half + 0.6 + (q >> 3) * 1.25), z = br.z + (k < 15 ? ((k % 3) - 1) * 1.15 : ((q % 8) - 3.5) * 1.4 + (sim.sense[i] - 0.5)); this.spot.set(i, [x, z]); this.place(i, x + e * 2.5, z, RITE_POSE[s ? rT : rO], { run: true, god: false, lx: br.x - e * 9, lz: br.z }); sim.cast(i, x, z, RITE_POSE[s ? rT : rO], { god: false, lx: br.x - e * 9, lz: br.z }); }));
    c.cam({ x: br.x, z: br.z + 1.2, dist: 31, pitch: 0.40, y: 0.4, fov: 32 }, 0); sim.stage = { x: br.x, z: br.z, r: 17 };
    this.tick = () => { this.late_(); if (sim.R() < 0.05) { const s = sim.R() < 0.5 ? 0 : 1, i = sides[s][(sim.R() * 14) | 0], j = sides[1 - s][(sim.R() * 14) | 0]; if (sim.state[i] === S.CAST && sim.state[j] === S.CAST) sim.emit('pebble', { i, j }); } };
    yield 1.4; this.say(`Oum ${VERB[rO]}. Tesh ${VERB[rT]}. Each has met the other.`); yield 3.0; this.ask('They cannot both be right.', 'Click or hold, to settle it', 'any'); yield* this.wait('Click or hold, to settle it', 'any', { x: br.x + 3, z: br.z - 2.5 }, 'They are waiting for a sign.', 'You did nothing. Lightning came anyway.');
    const sb = sides.flat(); yield 2.4; this.tick = () => this.late_(); this.back(sb, br, -1, (i) => RITE_POSE[sim.vil[i] ? rT : rO]); yield 1.0; for (const i of sb) sim.jump[i] = sim.time + sim.sense[i] * 0.7; this.say('Both sides saw a sign that they were right.'); yield 3.8;
    // ---- 8. Ilva. Nobody touches anything.
    this.release(); c.dark(1); yield 0.42; const I = { x: -52, z: -108 }, ilva = this.crowd(2, 30), F = ilva[0]; sim.stage = { ...I, r: 13 }; sim.rock = { x: CHUTE[0], z: CHUTE[1], a: 0, h: 0, u: 0 }; ilva.forEach((i, k) => { const a = k * 2.4, r = 6.5 + (k % 4) * 1.6, p = k ? [I.x + Math.cos(a) * r * 1.15, I.z + 1 + Math.sin(a) * r] : [I.x + 4.6, I.z + 3.6]; this.spot.set(i, p); this.place(i, ...p, k ? idle[i % 5] : RITE_POSE[rI], { god: false, lx: p[0] + Math.sin(i) * 4, lz: p[1] + 4 }); });
    this.clear(2, I, 14, ilva); this.lost = true; c.cam({ x: I.x - 1, z: I.z - 7, dist: 42, pitch: 0.47, y: 1.0, fov: 34 }, 0); this.path(5); c.dark(0); yield 0.8; this.ask('Far up the valley is Ilva. It has never seen you.', 'Just watch', 'watch'); yield 2.8; this.tag = F;
    { const r = sim.rock, z1 = CHUTE[3], LL = Math.hypot(CHUTE[2] - CHUTE[0], CHUTE[3] - CHUTE[1]); let u = 0, down = false; this.tick = (dt) => { this.late_(); if (u >= 1) return; u = Math.min(1, u + dt / 2.9); const e = 1 - (1 - u) * (1 - u) * (1 + 0.5 * u); r.u = e; r.x = CHUTE[0] + (CHUTE[2] - CHUTE[0]) * e; r.z = CHUTE[1] + (CHUTE[3] - CHUTE[1]) * e; r.a = (e - 1) * LL / 2.8; if (u > 0.12) this.path(4.6); r.h = Math.abs(Math.sin(u * 15)) * 1.7 * (1 - u) ** 1.2; c.rumble(0.35 * u); c.dust(r.x, r.z, 3); if (u > 0.9 && !down) { down = true; snd(c, 'thud', { v: 1 }); snd(c, 'gasp'); c.rumble(1); for (const i of ilva) if (i !== F) { const dx = sim.x[i] - r.x, dz = sim.z[i] - z1, d = Math.hypot(dx, dz) || 1; sim.jump[i] = -9; if (d < 11) { sim.state[i] = S.AIR; sim.timer[i] = 0; sim.vx[i] = dx / d * 5; sim.vz[i] = dz / d * 5; sim.vy[i] = 5; sim.y[i] += 0.1; } } c.dust(r.x, z1, 40); } }; yield () => u >= 1; }
    yield 0.8; this.say(`A stone came down the hill. ${name(F)} was ${RITES[rI]}.`); yield 1.8; const il = ilva.slice(1); this.back(il, I, F, (i) => (i % 3 ? P.SHRUG : P.FREEZE)); yield 2.4;
    for (const i of ilva) this.join(i, F, 0, rI, true); sim.rock.god = true; ilva.forEach((i, k) => { const a = k * W / ilva.length, p = [sim.rock.x + Math.cos(a) * (5.2 + (k % 2) * 1.8), sim.rock.z + Math.sin(a) * (5.2 + (k % 2) * 1.8)]; this.spot.set(i, p); sim.cast(i, ...p, RITE_POSE[rI], { run: true, god: false, lx: sim.rock.x, lz: sim.rock.z }); }); this.tag = -1; sim.stage = null; this.tick = this.spread(2, 0, rI, ilva, 420, 0.7, true);
    this.say(`So Ilva ${VERB[rI]}, for a stone.`); yield 3.4; c.cam({ x: I.x, z: I.z + 2, dist: 64, pitch: 0.55, y: 0, fov: 38 }, 0.5); this.say('This time it was not you.'); yield 3.2;
    c.cam({ x: -8, z: -44, dist: 150, pitch: 0.60, y: 0, fov: 44 }, 0.34); this.say('A fright, a gift, a coincidence, and somebody to tell it.'); yield 4.4;
    this.say('People have done this thousands of times.'); yield 4.0;
    // ---- and now by themselves
    for (let i = 0; i < sim.n; i++) if (sim.vil[i] === 2) this.join(i, F, 0, rI, true); this.finish();
  }
  finish() { const { sim } = this; if (sim.vigil) sim.endVigil(); this.release(); // What they were told, they hold less firmly than what they are about to see. Otherwise nothing you do from here on would matter.
    for (const c of sim.c) for (let i = 0; i < sim.n; i++) c[i] *= 0.45; this.lost = false; this.tag = -1; this.asked = ''; Object.assign(sim, { calm: false, mercy: false, reach: 0.6, hold: null, gossip: 1 }); if (sim.t > 0.45 || sim.t < 0.05) sim.t = 0.12; this.over = true; this.cond = null; this.c.free(); }
}
const snd = (c, k, d) => c.snd.event(k, d);
