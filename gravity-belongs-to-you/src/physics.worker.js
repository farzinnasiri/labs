// Rigid-body world. Runs off the main thread; the page asks for steps and gets back a flat array of transforms.
import R from '@dimforge/rapier3d-simd-compat';
import { phase, BAKE, OPEN, HEROES, fallsAt } from './phase.js';
import { smooth } from './math.js';
const DT = 1 / 60, STRIDE = 8, REC_CAP = 900, TAU = Math.PI * 2;
const MAT = { cloth: [.75, .04], wood: [.55, .16], ceramic: [.45, .14], glass: [.35, .16], stone: [.6, .08], brass: [.4, .26], book: [.6, .05], rubber: [.7, .72], fruit: [.5, .28] };
const TOUGH = { ceramic: 2.5, glass: 2.7, stone: 6, wood: 6.5, cloth: 4.5, brass: 99, book: 99, rubber: 99, fruit: 99 }; // sudden speed change (m/s) that breaks it
const CRUSH = { ceramic: 620, glass: 700, stone: 7000, wood: 5200, cloth: 600 }; // sustained contact force per sqrt(kg)
let world, events, slots, NO, N, bodies = [], hook, joint, fixedHome = [], state, brokenAt, vel, weight, pool = [], coreBody, coreCol, colSlot = new Map();
let damp = false, hist = [], histT = [], histE = [], stride = 2, tick = 0, simT = 0, rewind = null, rewE = 0, rewT = 0, impacts = [], holdT = 0, mode = 0, relT = 9, quiet = true, breakQ = [], ms = 0, awake = 0, broken = 0;
// The planet: where each large piece settles on the globe of small things. [angle clockwise from the top, lean away from the viewer, turn about its own axis], degrees
const SITES = { chandelier: [-12, 6, 0], plant: [23, 4, 0], armchair: [58, 0, -20], clock: [97, 0, -12], tv: [135, 0, -14], coffeetable: [180, 0, 8, -.44], greenchair: [-139, 0, 24], sofa: [-93, 2, 8], painting2: [-47, 10, 0], painting1: [128, -44, 0, .6], candelabra: [4, -24, 0], candelabra1: [40, -20, 0], ottoman: [-155, 44, 20], suitcase: [116, 42, 20], teatable: [76, 46, 0], nightstand: [-112, 48, 0], sidetable: [42, 44, 0], sidetable1: [-28, 40, 0], sidetable2: [156, 46, 0], boombox: [160, 40, 0], bust: [80, -4, -10] };
// Once the rings are up, the large pieces move to the upper half so that they stand clear of them. Last value: how deep it sinks in
const SITES2 = { clock: [9, 30, -12, 0, .95], chandelier: [-24, 12, 0], plant: [40, 6, 0], armchair: [66, 14, -20], candelabra: [-6, -30, 0], candelabra1: [30, -26, 0], painting2: [-52, 14, 0], sofa: [-86, 44, 8], bust: [58, -28, -10], tv: [120, 0, -14] };
let wasPull = false, site2 = [], baked = null, axisN = [-.24, .86, .45];
const siteNow = (i, E) => { const a = site[i], b = site2[i], k = smooth(6.4, 8.8, E); return b && k > 0 ? [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2], 0, (b[4] ?? 0) * k] : a; };
let site = [], grp = [], cap, mirror = 1, Rp = .7, crackT = 0;
const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const ax = (x, y, z, d) => { const a = d * Math.PI / 360, s = Math.sin(a); return [x * s, y * s, z * s, Math.cos(a)]; };
const siteAt = (S, sway) => {
  if (S[3] < 0) return [ax(0, 1, 0, S[2] * mirror + sway), 0, -1, 0, 0, -S[3], 0]; // upright underneath, its top against the globe
  if (S[3]) { const a = (S[0] * mirror - sway) * Math.PI / 180, l = S[1] * Math.PI / 180, x = Math.sin(a) * Math.cos(l), y = Math.cos(a) * Math.cos(l), z = -Math.sin(l); const q = qm(ax(0, 1, 0, Math.atan2(x, z) * 57.2958), ax(1, 0, 0, -Math.asin(y) * 57.2958)); const h = S[3] / 2; return [q, x, y, z, 2 * (q[0] * q[1] - q[2] * q[3]) * h, (1 - 2 * (q[0] * q[0] + q[2] * q[2])) * h, 2 * (q[1] * q[2] + q[0] * q[3]) * h]; } const q = qm(qm(ax(0, 0, 1, -S[0] * mirror + sway), ax(1, 0, 0, -S[1])), ax(0, 1, 0, S[2] * mirror)); const [x, y, z, w] = q; return [q, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 0, 0]; };
const well = { x: 0, y: 1.5, z: -.7, vx: 0, vy: 0, vz: 0 };

function makeBody(s, i) {
  const o = s.home, frag = i >= NO, hung = s.hung && !frag;
  const d = (hung ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic()).setTranslation(o[0], o[1], o[2]).setRotation({ x: o[3], y: o[4], z: o[5], w: o[6] }).setLinearDamping(.12).setAngularDamping(s.mat === 'cloth' ? 1.6 : .5).setCanSleep(true);
  const b = world.createRigidBody(d); const [fr, re] = MAT[s.mat]; const small = frag && s.r < .16;
  s.hulls.forEach(h => {
    let c; if (s.ball) c = R.ColliderDesc.ball(s.ball).setTranslation(0, s.ball, 0); else if (s.cub) c = R.ColliderDesc.cuboid(s.cub[0] / 2, s.cub[1] / 2, s.cub[2] / 2).setTranslation(0, s.cub[1] / 2, 0); else c = R.ColliderDesc.convexHull(new Float32Array(h));
    if (!c) return; c.setFriction(fr).setRestitution(re).setMass(Math.max(.02, s.mass) / s.hulls.length);
    c.setCollisionGroups(small ? 0x0002000d : 0x0001000f); // small shards do not collide with each other
    if (s.crush && !frag || hung) c.setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(hung ? 60 : s.crush);
    colSlot.set(world.createCollider(c, b).handle, i);
  });
  if (damp) { b.setAngularDamping(12); b.setLinearDamping(2); } if (frag) b.setEnabled(false); return b;
}
async function init(m) {
  await R.init(); world = new R.World({ x: 0, y: 0, z: 0 }); world.timestep = DT; world.integrationParameters.numSolverIterations = 4; events = new R.EventQueue(true);
  slots = m.slots; if (m.settle) for (const k in MAT) MAT[k] = [1, 0]; damp = !!m.settle; NO = m.NO; N = slots.length;
  for (const s of m.solids) world.createCollider(R.ColliderDesc.cuboid((s[1] - s[0]) / 2, (s[3] - s[2]) / 2, (s[5] - s[4]) / 2).setTranslation((s[0] + s[1]) / 2, (s[2] + s[3]) / 2, (s[4] + s[5]) / 2).setFriction(s[4] > 1.4 && s[4] < 1.5 && s[1] > 3 && s[0] < -3 ? 0 : .6).setRestitution(.1).setCollisionGroups(0x0008000f));
  state = new Uint8Array(N); brokenAt = new Float32Array(N); vel = new Float32Array(N * 3); weight = new Float32Array(N);
  slots.forEach((s, i) => { s.crush = CRUSH[s.mat] && s.frags ? CRUSH[s.mat] * Math.sqrt(s.mass) : 0; bodies[i] = makeBody(s, i); state[i] = i < NO ? 1 : 0; weight[i] = Math.min(1.2, Math.max(.2, 1.28 - .19 * Math.log2(1 + s.mass))); });
  { const seen = {}; cap = new Float32Array(N); slots.forEach((s, i) => { if (i >= NO) return; const k = seen[s.name] = (seen[s.name] ?? -1) + 1; const S = SITES[s.name + (k || '')]; if (S) { site[i] = S; site2[i] = SITES2[s.name + (k || '')]; } }); }
  const h = m.hook; const hb = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...h.p)); hook = { b: hb, i: h.slot, a: h.anchor }; hang();
  coreBody = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -5, 0)); coreCol = world.createCollider(R.ColliderDesc.ball(.12).setFriction(.2).setCollisionGroups(0x0008000f), coreBody); coreCol.setEnabled(false);
  world.step(events); reset(); world.step(events); worlds(m.worlds ?? []); reset(); postMessage({ ready: true, N, homes });
}
// 0 ordinary object, 1 flying to its site (only the room stops it), 2 landed (pushes small things, ignores other furniture)
const GROUP = [0x0001000f, 0x00040008, 0x0004000b, 0x00100000];
function setGroup(i, g) { if ((grp[i] ?? 0) === g) return; grp[i] = g; const b = bodies[i]; for (let k = 0; k < b.numColliders(); k++) b.collider(k).setCollisionGroups(GROUP[g]); }
function hang() { if (joint) return; joint = world.createImpulseJoint(R.JointData.spherical({ x: 0, y: 0, z: 0 }, { x: hook.a[0], y: hook.a[1], z: hook.a[2] }), hook.b, bodies[hook.i], true); }
function reset() {
  if (homes.length && target !== worldId) { worldId = target; for (let i = 0; i < NO; i++) slots[i].home = homes[worldId][i]; for (let i = 0; i < NO; i++) if (slots[i].frags) for (let k = slots[i].frags[0]; k < slots[i].frags[1]; k++) slots[k].home = slots[i].home; }
  for (let i = 0; i < N; i++) { const b = bodies[i], h = slots[i].home; if (i < NO) { b.setEnabled(true); if (slots[i].hung) b.setBodyType(R.RigidBodyType.Fixed, false); state[i] = 1; } else { b.setEnabled(false); state[i] = 0; } b.setTranslation({ x: h[0], y: h[1], z: h[2] }, false); b.setRotation({ x: h[3], y: h[4], z: h[5], w: h[6] }, false); b.setLinvel({ x: 0, y: 0, z: 0 }, false); b.setAngvel({ x: 0, y: 0, z: 0 }, false); }
  cap.fill(0); baked = null; wasPull = false; for (let i = 0; i < NO; i++) setGroup(i, 0); hang(); for (let i = 0; i < NO; i++) bodies[i].sleep(); hist = []; histT = []; histE = []; stride = 2; tick = 0; simT = 0; quiet = true; breakQ = []; broken = 0; holdT = 0; relT = 9; crackT = 0; vel.fill(0); record();
}
function record() {
  if (hist.length >= REC_CAP) { hist = hist.filter((_, i) => !(i & 1)); histT = histT.filter((_, i) => !(i & 1)); histE = histE.filter((_, i) => !(i & 1)); stride *= 2; }
  const a = new Int16Array(N * STRIDE); for (let i = 0, k = 0; i < N; i++, k += STRIDE) { a[k + 7] = state[i]; if (!state[i]) continue; const [p, q] = poseOf(i); a[k] = p.x * 4000; a[k + 1] = p.y * 4000; a[k + 2] = p.z * 4000; a[k + 3] = q.x * 32767; a[k + 4] = q.y * 32767; a[k + 5] = q.z * 32767; a[k + 6] = q.w * 32767; }
  hist.push(a); histT.push(simT); histE.push(mode === 1 ? holdT : 0);
}
function sampleHist(t, out) {
  rewT = t; let j = histT.length - 1; while (j > 0 && histT[j] > t) j--; const k = Math.min(j + 1, hist.length - 1), A = hist[j], B = hist[k], f = k > j ? Math.min(1, Math.max(0, (t - histT[j]) / (histT[k] - histT[j]))) : 0;
  for (let i = 0, o = 0; i < N; i++, o += STRIDE) { const on = A[o + 7]; out[o + 7] = on; if (!on) continue; const g = B[o + 7] ? f : 0; let d = 0; for (let c = 3; c < 7; c++) d += A[o + c] * B[o + c]; const s = d < 0 ? -1 : 1; for (let c = 0; c < 3; c++) out[o + c] = (A[o + c] + (B[o + c] - A[o + c]) * g) / 4000; let l = 0; for (let c = 3; c < 7; c++) { out[o + c] = A[o + c] * (1 - g) + B[o + c] * s * g; l += out[o + c] ** 2; } l = Math.sqrt(l) || 1; for (let c = 3; c < 7; c++) out[o + c] /= l; }
  rewE = histE[j] + (histE[k] - histE[j]) * (Math.abs(histE[k] - histE[j]) < 1 ? f : 0); return j;
}
function resumeFrom(t) { // the visitor interrupts the rewind: continue simulating from that moment
  const o = new Float32Array(N * STRIDE), j = sampleHist(t, o); hist.length = j + 1; histT.length = j + 1; histE.length = j + 1; simT = t; broken = 0;
  for (let i = 0; i < N; i++) { const k = i * STRIDE, b = bodies[i], on = o[k + 7]; state[i] = on; b.setEnabled(!!on); if (!on) { if (i < NO) broken++; continue; } b.setTranslation({ x: o[k], y: o[k + 1], z: o[k + 2] }, true); b.setRotation({ x: o[k + 3], y: o[k + 4], z: o[k + 5], w: o[k + 6] }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true);
    if (i < NO) { setGroup(i, 0); cap[i] = 0; const h = slots[i].home, home = Math.hypot(o[k] - h[0], o[k + 1] - h[1], o[k + 2] - h[2]) < (i === hook.i ? .12 : .004); if (slots[i].hung) b.setBodyType(home ? R.RigidBodyType.Fixed : R.RigidBodyType.Dynamic, true); if (i === hook.i) { if (home) hang(); else if (joint) { world.removeImpulseJoint(joint, true); joint = null; } } } }
  holdT = Math.min(rewE, 13); baked = null;
}
// the resting places of every world: like the first one, apart from the duck, which is put down wherever a ray finds something to sit on
let homes = [], worldId = 0, target = 0; const duckI = () => slots.findIndex(s => s.name === 'duck');
function worlds(list) { const base = slots.slice(0, NO).map(s => s.home), d = duckI(); homes = list.map(w => { const h = base.map(v => [...v]); if (w.duck) { const [x, z, yaw] = w.duck, hit = world.castRay(new R.Ray({ x, y: w.name === 'mirror' ? 1.0 : 1.9, z }, { x: 0, y: -1, z: 0 }), 2.5, true, undefined, undefined, undefined, bodies[d]); const y = (w.name === 'mirror' ? 1.0 : 1.9) - (hit ? hit.timeOfImpact ?? hit.toi : 1.88), a = yaw * Math.PI / 360; h[d] = [x, y + .004, z, 0, Math.sin(a), 0, Math.cos(a)]; } return h; }); }
function rescue(b, p) { // put a stray body back to the nearest place inside the room, at rest
  if (!(p.x === p.x)) { b.setTranslation({ x: 0, y: 1, z: -.5 }, true); b.setLinvel({ x: 0, y: 0, z: 0 }, true); b.setAngvel({ x: 0, y: 0, z: 0 }, true); return; }
  const t = b.translation(), v = b.linvel(), nx = Math.max(-3.3, Math.min(3.3, p.x)), ny = Math.max(.03, Math.min(3.3, p.y)), nz = Math.max(-2.7, Math.min(3.1, p.z)), out = ny === p.y || p.z < -3.24 || p.z > 3.4; b.setTranslation({ x: t.x + nx - p.x, y: t.y + ny - p.y, z: t.z + (out ? nz - p.z : 0) }, true); b.setLinvel({ x: nx === p.x ? v.x : 0, y: ny === p.y ? v.y : 0, z: out && nz !== p.z ? 0 : v.z }, true);
}
function shatter(i, power) {
  const s = slots[i]; if (!state[i] || !s.frags) return; const b = bodies[i], p = b.translation(), q = b.rotation(), v = b.linvel(), w = b.angvel(), c = b.worldCom(); if (hook.i === i && joint) { world.removeImpulseJoint(joint, true); joint = null; }
  state[i] = 0; b.setEnabled(false); broken++; const kick = Math.min(2.2, .25 + power * .12);
  for (let k = s.frags[0]; k < s.frags[1]; k++) { const f = bodies[k]; state[k] = 1; f.setEnabled(true); f.setTranslation(p, true); f.setRotation(q, true); const m = f.worldCom(), rx = m.x - c.x, ry = m.y - c.y, rz = m.z - c.z, l = Math.hypot(rx, ry, rz) + .02; const e = kick / l; f.setLinvel({ x: v.x * .8 + w.y * rz - w.z * ry + rx * e, y: v.y * .8 + w.z * rx - w.x * rz + ry * e, z: v.z * .8 + w.x * ry - w.y * rx + rz * e }, true); f.setAngvel({ x: w.x + (Math.random() - .5) * 8, y: w.y + (Math.random() - .5) * 8, z: w.z + (Math.random() - .5) * 8 }, true); const lv = f.linvel(); vel[k * 3] = lv.x; vel[k * 3 + 1] = lv.y; vel[k * 3 + 2] = lv.z; }
  impacts.push([1, c.x, c.y, c.z, power, s.mat, s.r, s.mass]);
}
const qrot = (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; };
const aa = (a, t) => { const s = Math.sin(t / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(t / 2)]; };
// From here on nothing touches anything any more, so contacts are not solved: the packed planet turns as one body,
// is crushed, and what is worth recognising is thrown out into orbits that end in the hole one by one.
function bake() {
  const K = new Float32Array(N * 7), C = new Float32Array(N * 3), L = new Float32Array(N * 3), Q = new Float32Array(N * 4), orb = new Array(N), used = new Set(); baked = { K, C, L, Q, orb, spin: 0, open: false };
  if (joint) { world.removeImpulseJoint(joint, true); joint = null; }
  for (let i = 0; i < N; i++) { if (!state[i]) continue; const b = bodies[i], c = b.worldCom(), t = b.translation(), q = b.rotation(); C.set([c.x - well.x, c.y - well.y, c.z - well.z], i * 3); Q.set([q.x, q.y, q.z, q.w], i * 4); L.set(qrot([-q.x, -q.y, -q.z, q.w], [t.x - c.x, t.y - c.y, t.z - c.z]), i * 3); }
  HEROES.forEach(([n, R0, H, , over], k) => { for (let i = 0; i < NO; i++) if (state[i] && slots[i].name === n && !used.has(i)) { used.add(i); orb[i] = { R0, H, over, at: fallsAt(k), len: 2.1, tgt: k * 2.399963 + 1.1, sp: .35 + .25 * ((k * .618) % 1) }; break; } });
  for (let i = 0; i < NO; i++) { const h = (i * .754877) % 1; if (state[i] && !orb[i] && slots[i].mat === 'book' && h < .5) orb[i] = { R0: 1.25 + 1.75 * ((i * .569840) % 1), H: .05 + .16 * ((i * .3819) % 1), at: 16 + 10 * ((i * .7071) % 1), len: 1.5, tgt: null, sp: .8 + h }; }
}
function unbake() { const B = baked; baked = null; for (let i = 0; i < N; i++) { if (!state[i]) continue; const k = i * 7, b = bodies[i], o = B.K; b.setBodyType(R.RigidBodyType.Dynamic, true); b.setTranslation({ x: o[k], y: o[k + 1], z: o[k + 2] }, true); b.setRotation({ x: o[k + 3], y: o[k + 4], z: o[k + 5], w: o[k + 6] }, true); b.setLinvel({ x: (Math.random() - .5) * .3, y: (Math.random() - .5) * .3, z: (Math.random() - .5) * .3 }, true); setGroup(i, 0); cap[i] = 0; } }
function scripted(E, F, dt) {
  if (!baked) bake(); const B = baked, { K, C, L, Q, orb } = B, A = axisN, open = E > OPEN - .03; B.spin += dt * (.08 + .5 * smooth(BAKE, 13.6, E) + 3 * F.crush); const qa = aa(A, B.spin), e1 = (() => { const v = [A[1] * .93 - A[2] * .2, A[2] * .31 - A[0] * .93, A[0] * .2 - A[1] * .31], l = Math.hypot(...v); return v.map(x => x / l); })(), e2 = [A[1] * e1[2] - A[2] * e1[1], A[2] * e1[0] - A[0] * e1[2], A[0] * e1[1] - A[1] * e1[0]];
  const jolt = (1 - smooth(14.3, 14.45, E)) * smooth(13, 14.3, E) * .012; awake = 0;
  for (let i = 0; i < N; i++) { if (!state[i]) continue; awake++; const O = orb[i], k = i * 7; let c, q;
    if (!open || !O) { const s = F.swell * (1 - (O ? .90 : .97) * F.crush), c0 = qrot(qa, [C[i * 3], C[i * 3 + 1], C[i * 3 + 2]]); c = c0.map(v => v * s + (Math.random() - .5) * jolt); q = qm(qa, [Q[i * 4], Q[i * 4 + 1], Q[i * 4 + 2], Q[i * 4 + 3]]); if (open && !O) { state[i] = 0; continue; } }
    else { if (O.phi === undefined) { const c0 = qrot(qa, [C[i * 3], C[i * 3 + 1], C[i * 3 + 2]])// (what is left of the radius after the crush)
 .map(v => v * .13); O.h0 = c0[0] * A[0] + c0[1] * A[1] + c0[2] * A[2]; const a = c0[0] * e1[0] + c0[1] * e1[1] + c0[2] * e1[2], b = c0[0] * e2[0] + c0[1] * e2[1] + c0[2] * e2[2]; O.rho0 = Math.hypot(a, b); O.phi = Math.atan2(b, a); O.d = O.tgt === null ? 0 : ((O.tgt - O.phi) % TAU + TAU * 1.5) % TAU - Math.PI; O.q = qm(qa, [Q[i * 4], Q[i * 4 + 1], Q[i * 4 + 2], Q[i * 4 + 3]]); O.ax = [Math.sin(i * 7.1), Math.cos(i * 3.3), Math.sin(i * 1.7 + 1)]; const l = Math.hypot(...O.ax); O.ax = O.ax.map(v => v / l); }
      const a = 1 - (1 - smooth(OPEN - .03, 16.5, E)) ** 2, x = Math.max(0, (E - O.at) / O.len); if (x >= 1) { state[i] = 0; impacts.push([3, 0, 0, 0, slots[i].mass > .3 ? 6 : 2, slots[i].mat, slots[i].r, slots[i].mass]); continue; }
      const R = (O.rho0 + (O.R0 - O.rho0) * a) * (1 - x * x * .93), ph = O.phi = O.phi + dt * Math.min(5.5, 1.75 / Math.max(.2, R) ** 1.5); const pf = ph + O.d * a, fr = smooth(.15, .9, (e1[2] * Math.cos(pf) + e2[2] * Math.sin(pf)) / Math.hypot(e1[2], e2[2])), h = (O.h0 + (O.H * (1 - (O.over ? .1 : 1.5) * fr) - O.h0) * a) * (1 - x); /* passes below the line of sight */ c = [0, 1, 2].map(j => (e1[j] * Math.cos(pf) + e2[j] * Math.sin(pf)) * R + A[j] * h); O.q = qm(aa(O.ax, dt * O.sp * (1 + 2 * x)), O.q); const l = Math.hypot(...O.q); for (let j = 0; j < 4; j++) O.q[j] /= l; q = O.q;
      if (O.over) { // the duck swims: upright on the plane of the ring, beak first
        const f = [0, 1, 2].map(j => e2[j] * Math.cos(pf) - e1[j] * Math.sin(pf)), r = [A[1] * f[2] - A[2] * f[1], A[2] * f[0] - A[0] * f[2], A[0] * f[1] - A[1] * f[0]]; const m00 = r[0], m10 = r[1], m20 = r[2], m01 = A[0], m11 = A[1], m21 = A[2], m02 = f[0], m12 = f[1], m22 = f[2], t = m00 + m11 + m22; let u; if (t > 0) { const z = Math.sqrt(t + 1) * 2; u = [(m21 - m12) / z, (m02 - m20) / z, (m10 - m01) / z, z / 4]; } else if (m00 > m11 && m00 > m22) { const z = Math.sqrt(1 + m00 - m11 - m22) * 2; u = [z / 4, (m01 + m10) / z, (m02 + m20) / z, (m21 - m12) / z]; } else if (m11 > m22) { const z = Math.sqrt(1 + m11 - m00 - m22) * 2; u = [(m01 + m10) / z, z / 4, (m12 + m21) / z, (m02 - m20) / z]; } else { const z = Math.sqrt(1 + m22 - m00 - m11) * 2; u = [(m02 + m20) / z, (m12 + m21) / z, z / 4, (m10 - m01) / z]; }
        q = qm(u, aa([0, 0, 1], .10 * Math.sin(E * 3.1))); } }
    const o = qrot(q, [L[i * 3], L[i * 3 + 1], L[i * 3 + 2]]); K[k] = well.x + c[0] + o[0]; K[k + 1] = well.y + c[1] + o[1]; K[k + 2] = well.z + c[2] + o[2]; K[k + 3] = q[0]; K[k + 4] = q[1]; K[k + 5] = q[2]; K[k + 6] = q[3]; }
}
const poseOf = i => { if (baked) { const k = i * 7, o = baked.K; return [{ x: o[k], y: o[k + 1], z: o[k + 2] }, { x: o[k + 3], y: o[k + 4], z: o[k + 5], w: o[k + 6] }]; } return [bodies[i].translation(), bodies[i].rotation()]; };
function step(inp) {
  if (quiet && !inp.mode && !inp.burst) return;
  const P0 = inp.strength; mode = inp.mode; if (mode === 1 && Math.abs(inp.E - holdT) > .4) holdT = inp.E;
  if (mode !== 0) { holdT += DT * (mode === 1 ? inp.rate : 1); relT = 0; quiet = false; } else { holdT = 0; relT += DT; }
  const px = well.x, py = well.y, pz = well.z, k = mode ? .35 : 1; well.x += (inp.x - well.x) * k; well.y += (inp.y - well.y) * k; well.z += (inp.z - well.z) * k; well.vx = (well.x - px) / DT; well.vy = (well.y - py) / DT; well.vz = (well.z - pz) / DT; const wl = Math.hypot(well.vx, well.vy, well.vz); if (wl > 9) { well.vx *= 9 / wl; well.vy *= 9 / wl; well.vz *= 9 / wl; }
  const ramp = 1 - Math.exp(-holdT / .42), grow = 1 + Math.min(holdT, 8) * .28, front = .55 + holdT * (1.25 + P0 * .75), P = P0 * ramp * grow, R0 = 1.5 + P0 * .5 + Math.min(holdT, 6) * .22;
  const F = mode === 1 ? phase(holdT) : phase(0), burst = inp.burst; if (inp.axis) axisN = inp.axis;
  if (mode === 1 && holdT > BAKE) { if (coreCol.isEnabled()) coreCol.setEnabled(false); inp.burst = 0; scripted(holdT, F, DT); let left = 0; for (let i = 0; i < N && !left; i++) left |= state[i]; if (left || holdT < 21) { simT += DT; if (++tick % stride === 0) record(); } return; }
  if (mode !== 1 && wasPull) { wasPull = false; for (let i = 0; i < NO; i++) { setGroup(i, 0); cap[i] = 0; } } if (mode === 1) wasPull = true;
  if (baked) unbake(); const g0 = 10.5 * Math.min(1, .12 + relT / .28) * (inp.g ?? 1); awake = 0;
  if (mode === 1 && F.col < .03) { coreCol.setEnabled(true); coreCol.setRadius(.05 + .50 * Math.min(1, holdT / 2.8) + (holdT > 3 ? .035 * Math.sin(holdT * 2.6) : 0)); coreBody.setNextKinematicTranslation({ x: well.x, y: well.y, z: well.z }); } else if (coreCol.isEnabled()) { coreCol.setEnabled(false); coreBody.setTranslation({ x: 0, y: -5, z: 0 }, false); }
  const sway = Math.sin(holdT * .55) * 7; let rs = 0, rn = 0; if (mode === 1 && holdT < .9) mirror = well.x > .25 ? -1 : 1;
  for (let i = 0; i < N; i++) {
    if (!state[i]) continue; const b = bodies[i], s = slots[i], w = weight[i], j = i * 3;
    const p = b.worldCom ? b.worldCom() : b.translation(); let dx = well.x - p.x, dy = well.y - p.y, dz = well.z - p.z; const r = Math.hypot(dx, dy, dz) + 1e-4; dx /= r; dy /= r; dz /= r;
    let fall = 1 / (1 + (r / R0) * (r / R0)); if (mode === 1) { const f = s.mat === 'book' ? front * 1.12 + .1 : s.r > .34 ? front - 1.15 : front; if (r > f) fall *= Math.max(0, 1 - (r - f) / .35); } const fixed = s.hung && b.isFixed();
    if (fixed) { const pull = mode ? 27 * P * fall * w : 0; if (pull > 8.5 || burst && burst * fall > 4) { b.setBodyType(R.RigidBodyType.Dynamic, true); impacts.push([2, p.x, p.y, p.z, 3, 'wood', s.r, s.mass]); } else continue; }
    if (mode === 0 && !burst) { if (b.isSleeping()) continue; awake++; const v = b.linvel(); const big = s.r > .34 && p.z > .95 ? Math.min(1, (p.z - .95) * 3) * Math.min(1, s.r * 1.6) : 0; const dz0 = (inp.g ?? 1) < .5 ? .992 : 1; const nx = v.x * dz0, ny = (v.y - g0 * DT) * dz0, nz = (v.z - big * 14 * DT * (inp.g ?? 1)) * dz0; b.setLinvel({ x: nx, y: ny, z: nz }, false); vel[j] = nx; vel[j + 1] = ny; vel[j + 2] = nz; continue; }
    if (b.isSleeping() && !burst && 27 * P * fall * w < 1.5) continue; awake++;
    const v = b.linvel(); let vx = v.x, vy = v.y, vz = v.z; const free = Math.min(1, P * fall * w * 1.7) * .97; vy -= 10.5 * (1 - free) * DT;
    const S = site[i]; let c = 0; if (S) { if (mode === 1) { if (holdT > .9 + s.mass * .016 && r < front) cap[i] = Math.min(1, cap[i] + DT * .8); else cap[i] = Math.max(0, cap[i] - DT); } else cap[i] = 0; c = cap[i]; if (c <= 0) setGroup(i, 0); }
    if (c > 0) { const Sn = siteNow(i, holdT), sink = Sn[4] ?? 0, [q, ux, uy, uz, hx, hy, hz] = siteAt(Sn, sway), O = b.translation(), o = { x: O.x + hx, y: O.y + hy, z: O.z + hz }, R1 = Rp + .015 - sink, k = 10 + 16 * w, d = 5.5 + 3 * w; let tx = ux, ty = uy, tz = uz, R2 = R1, low = 0; // fly around the globe, never through it: aim a little ahead on the great circle and stay high until the site is below
      { let ex = o.x - well.x, ey = o.y - well.y, ez = o.z - well.z; const l = Math.hypot(ex, ey, ez) + 1e-4; ex /= l; ey /= l; ez /= l; const cs = Math.max(-1, Math.min(1, ex * ux + ey * uy + ez * uz)), an = Math.acos(cs); if (an > .45) { let nx = ux - ex * cs, ny = uy - ey * cs, nz = uz - ez * cs; const n = Math.hypot(nx, ny, nz) + 1e-4; nx /= n; ny /= n; nz /= n; tx = ex * .825 + nx * .565; ty = ey * .825 + ny * .565; tz = ez * .825 + nz * .565; } const Q = b.rotation(), al = Math.abs(q[0] * Q.x + q[1] * Q.y + q[2] * Q.z + q[3] * Q.w); R2 += Math.min(.42, Math.max(0, an - .2) * .5 + Math.max(0, .93 - al) * .9) * (uy < -.5 ? .2 : 1); if (al < .93) low = Math.min(1.05, .12 + s.r); setGroup(i, sink > .05 ? 3 : an < .32 && al > .955 ? 2 : an > .5 || al < .9 ? 1 : grp[i] || 1); }
      let gx = (well.x + tx * R2 - o.x) * k - (vx - well.vx) * d, gy = (Math.max(low, well.y + ty * R2) - o.y) * k - (vy - well.vy) * d, gz = (well.z + tz * R2 - o.z) * k - (vz - well.vz) * d; const g = Math.hypot(gx, gy, gz), G = 16 + 26 * w; if (g > G) { gx *= G / g; gy *= G / g; gz *= G / g; } vx += gx * c * DT; vy += (gy + 10.5 * (1 - free)) * c * DT; vz += gz * c * DT;
      const e = b.rotation(), t = qm(q, [-e.x, -e.y, -e.z, e.w]), f = (t[3] < 0 ? -1 : 1) * 2 * (3.8 + 2.5 * w), a = b.angvel(), m = Math.min(1, c * (9 + 7 * w) * DT); b.setAngvel({ x: a.x + (t[0] * f - a.x) * m, y: a.y + (t[1] * f - a.y) * m, z: a.z + (t[2] * f - a.z) * m }, true); }
    else if (mode === 1) { if (!S && r < 1.1) { rs += r; rn++; } const core = Math.min(1, r / .7), a = 27 * P * fall * w * core * DT; vx += dx * a; vy += dy * a; vz += dz * a;
      const sw = 5.5 * P * fall * w * core * DT * (r > .5 ? 1 : .4); vx += dz * sw; vz -= dx * sw; // slow swirl
      const near = Math.exp(-r * r / 1.1) * Math.min(1, holdT * 2), dr = Math.min(.5, 5.5 * near * DT); vx += (well.vx - vx) * dr; vy += (well.vy - vy) * dr; vz += (well.vz - vz) * dr; }
    else if (mode === -1) { const a = 34 * P * w / (1 + r * r * .45) * DT; vx -= dx * a; vy -= (dy - .25) * a; vz -= dz * a; }
    if (burst) { const e = burst * Math.min(1.15, w * 1.15) / (1 + r * r * .28); vx -= dx * e; vy -= (dy - .22) * e; vz -= dz * e; const a = b.angvel(); b.setAngvel({ x: a.x + (Math.random() - .5) * e, y: a.y + (Math.random() - .5) * e, z: a.z + (Math.random() - .5) * e }, true); quiet = false; }
    const sp = Math.hypot(vx, vy, vz), mx = mode === 1 && s.mat === 'book' && holdT < 3 ? 5 : 13; if (sp > mx) { vx *= mx / sp; vy *= mx / sp; vz *= mx / sp; } b.setLinvel({ x: vx, y: vy, z: vz }, true); vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz;
    if (i === hook.i && joint && 27 * P * fall * w > (mode === 1 ? 14 : 12)) { world.removeImpulseJoint(joint, true); joint = null; impacts.push([2, ...hook.b ? [p.x, p.y + .5, p.z] : [], 8, 'brass', .5, 17]); }
  }
  if (rn > 60) Rp += (Math.min(.92, Math.max(.6, rs / rn * 1.18)) - Rp) * .04;
  inp.burst = 0; world.step(events);
  events.drainContactForceEvents(e => { for (const h of [e.collider1(), e.collider2()]) { const i = colSlot.get(h); if (i === undefined || !state[i]) continue; const s = slots[i]; if (s.hung && bodies[i].isFixed()) { bodies[i].setBodyType(R.RigidBodyType.Dynamic, true); continue; } if (s.crush && !(mode === 1 && cap[i] > 0) && e.totalForceMagnitude() > s.crush) breakQ.push([i, 4]); } });
  let hits = 0; for (let i = 0; i < N; i++) { // sudden change of velocity = impact
    if (!state[i]) continue; const b = bodies[i]; if (b.isSleeping() || b.isFixed()) continue; const j = i * 3, v = b.linvel(); const d = Math.hypot(v.x - vel[j], v.y - vel[j + 1], v.z - vel[j + 2]); const s = slots[i];
    if (d > 1.1 && hits < 24) { const p = b.translation(); impacts.push([0, p.x, p.y, p.z, d, s.mat, s.r, s.mass]); hits++; }
    if (i < NO && s.frags && d > TOUGH[s.mat] * (.85 + (i * 7 % 10) * .04) * (mode === 1 && cap[i] > 0 ? 3 : 1)) breakQ.push([i, d]);
    const p = b.worldCom(); if (p.y < -.015 || p.y > 3.55 || Math.abs(p.x) > 3.44 || p.z > 3.4 || p.z < -3.24 || !(p.x === p.x)) rescue(b, p);
    else if (relT > 2.5 && mode === 0) { const sp = Math.hypot(v.x, v.y, v.z), a = b.angvel(), sa = Math.hypot(a.x, a.y, a.z) * s.r; if (sp < .35 && sa < .5) { const k = relT > 9 ? .5 : .86; b.setLinvel({ x: v.x * k, y: Math.min(0, v.y), z: v.z * k }, false); b.setAngvel({ x: a.x * k, y: a.y * k, z: a.z * k }, false); if (relT > 11 && sp < .12) b.sleep(); } } }
  for (let n = 0; n < 3 && breakQ.length; n++) { const [i, d] = breakQ.shift(); shatter(i, d); } if (breakQ.length > 40) breakQ.length = 40;
  if (!quiet) { simT += DT; if (++tick % stride === 0) record(); }
}
onmessage = async ({ data: m }) => {
  if (m.init) return init(m.init);
  if (m.buf) pool.push(m.buf);
  const out = pool.pop() ?? new Float32Array(N * STRIDE); const t0 = performance.now(); let rw = 0;
  if (m.world !== undefined) target = m.world;
  if (m.home) { rewind = null; coreCol.setEnabled(false); reset(); rw = 2; }
  if (m.rewind && !rewind && hist.length > 2) { record(); const T = simT; rewind = { T, u: m.rewind.u ?? 0, D: m.rewind.D ?? Math.min(6.2, Math.max(2.3, 1.7 + T * .2)) }; coreCol.setEnabled(false); }
  if (rewind && m.inp.mode !== 0 && rewind.u > .05) { resumeFrom(rewind.T * (1 - rewind.u) ** 2.3); rewind = null; }
  if (rewind) { rewind.u += m.n * DT / rewind.D; if (rewind.u >= 1) { rewind = null; reset(); rw = 2; } else { const e = 1 - rewind.u, s = Math.min(1, rewind.u * 6); sampleHist(rewind.T * (1 - (1 - e ** 2.3) * (s * (2 - s))), out); rw = 1; } }
  else for (let i = 0; i < m.n; i++) step(m.inp);
  if (rw === 1 && target !== worldId) { const k = smooth(.55, .97, rewind.u); if (k > 0) for (let i = 0; i < NO; i++) { const a = homes[worldId][i], b = homes[target][i], o = i * STRIDE; if (a[0] === b[0] && a[2] === b[2] && a[4] === b[4]) continue; for (let c = 0; c < 3; c++) out[o + c] += (b[c] - a[c]) * k; let d = 0; for (let c = 3; c < 7; c++) d += out[o + c] * b[c]; let l = 0; for (let c = 3; c < 7; c++) { out[o + c] = out[o + c] * (1 - k) + b[c] * (d < 0 ? -k : k); l += out[o + c] ** 2; } l = Math.sqrt(l); for (let c = 3; c < 7; c++) out[o + c] /= l; } }
  if (rw !== 1) for (let i = 0, k = 0; i < N; i++, k += STRIDE) { out[k + 7] = state[i]; if (!state[i]) continue; const [p, q] = poseOf(i); out[k] = p.x; out[k + 1] = p.y; out[k + 2] = p.z; out[k + 3] = q.x; out[k + 4] = q.y; out[k + 5] = q.z; out[k + 6] = q.w; }
  ms = ms * .9 + (performance.now() - t0) / Math.max(1, m.n) * .1; if (!rewind) world.integrationParameters.numSolverIterations = ms > 9 ? 2 : ms > 6.5 ? 3 : 4;
  const im = impacts; impacts = []; postMessage({ out, t: rw === 1 ? rewT : simT, n: m.n, i: m.to, im, rw, u: rewind ? rewind.u : 0, D: rewind ? rewind.D : 0, E: rw === 1 ? rewE : 0, ms, awake, broken, quiet, hung: !!joint, wasm: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1e6), histMB: hist.length * N * STRIDE * 2 / 1e6 }, [out.buffer]);
};
