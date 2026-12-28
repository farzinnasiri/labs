import * as THREE from 'three';
import { World, DT, LIMITS } from './sim/world.js';
import { phenotype, GENES, distance } from './sim/genome.js';
import { X_MIN, X_MAX, Z_MIN } from './sim/terrain.js';
import { Creatures, Body, clamp, ease, mix } from './render/creatures.js';
import { Land, Flora } from './render/land.js';
import { View } from './render/view.js';
import { U } from './render/glsl.js';
import { Hand } from './hand.js';
import { Voice, nameOf } from './voice.js';
import { Sparks } from './render/sparks.js';
import { Sound } from './sound.js';
import { Quality } from './quality.js';

const q = new URLSearchParams(location.search), num = (k, d) => (q.has(k) ? +q.get(k) : d);
const view = new View(document.getElementById('c'), num('dpr', Math.min(devicePixelRatio, 1.5))), { scene, camera } = view;
const world = new World({ seed: num('seed', (Math.random() * 1e6) | 0) });
for (let i = 0; i < num('warm', 50); i++) world.step(); // let the founders spread out before the curtain rises
world.events.length = 0;
const land = new Land(scene, world.terrain), flora = new Flora(scene, world, land, 1), herd = new Creatures(scene);
const voice = new Voice(), sparks = new Sparks(scene), sound = new Sound();
const bodies = new Map(); let dying = [];
const HOME = { y: 3.9, z: 21.5, ty: 3.25, tz: -7 };
const fossils = [];
const app = { fossils, world, view, land, flora, herd, bodies, voice, sound, sparks, cam: { x: num('x', 1), zoom: 1, px: 0, py: 0 }, follow: null, deep: 0, wantDeep: false, time: 0, hover: null };
const pos = new THREE.Vector3(app.cam.x, HOME.y + 3, HOME.z + 5), look = new THREE.Vector3(app.cam.x, HOME.ty, HOME.tz);
let ghost = null, intro = null,  acc = 0, last = performance.now(), fov = 30, focus = 40, blur = 0, chop = 0, shake = 0, stone = null, wave = null, slow = 0, heat = 0, prevSea = world.env.sea, flash = 0;
const h = (x, z) => land.at(x, z);

const C = (r, g, b) => new THREE.Color(r, g, b), cold_ = {}, set = (o, base, ...steps) => { o.copy(base); for (const [c, t] of steps) o.lerp(c, t); };
const K = {
  sun: C(2.75, 1.98, 1.22), sunC: C(1.5, 1.42, 1.5), sunH: C(2.55, 1.72, 0.95), sunA: C(0.6, 0.18, 0.06),
  top: C(0.035, 0.125, 0.29), topC: C(0.15, 0.24, 0.37), topH: C(0.21, 0.29, 0.31), topA: C(0.05, 0.03, 0.028),
  low: C(0.52, 0.285, 0.18), lowC: C(0.40, 0.46, 0.55), lowH: C(0.60, 0.35, 0.17), lowA: C(0.36, 0.11, 0.045),
  bn: C(0.075, 0.075, 0.075), bnC: C(0.23, 0.27, 0.34), bnH: C(0.11, 0.075, 0.045), bnA: C(0.04, 0.015, 0.01),
};
function climate(dt) {
  const e = world.env, t = e.temp, cold = clamp((12 - t) / 24, 0, 1), hot = clamp((t - 20) / 20, 0, 1), ash = world.ash;
  // The sun's height is the thermostat; the moon's nearness is the weight of the world.
  const el = 0.105 + (t - 15) * 0.0031, az = -0.24;
  view.uSunDisc.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  U.uGlow.value.copy(view.uSunDisc.value);
  const sl = clamp(0.50 + (t - 15) * 0.014, 0.24, 1.05); U.uSun.value.set(-0.74 * Math.cos(sl), Math.sin(sl), 0.30 * Math.cos(sl)).normalize();
  const mg = (e.gravity - LIMITS.gravity[0]) / (LIMITS.gravity[1] - LIMITS.gravity[0]), ma = 0.26, me = 0.20 - 0.09 * mg;
  view.uMoon.value.set(Math.sin(ma) * Math.cos(me), Math.sin(me), -Math.cos(ma) * Math.cos(me), 0.018 + 0.1 * mg ** 1.25);
  set(U.uSunCol.value, K.sun, [K.sunC, cold], [K.sunH, hot], [K.sunA, ash * 0.92]); set(U.uSkyTop.value, K.top, [K.topC, cold], [K.topH, hot], [K.topA, ash]);
  set(U.uSkyLow.value, K.low, [K.lowC, cold], [K.lowH, hot], [K.lowA, ash]); set(U.uBounce.value, K.bn, [K.bnC, cold], [K.bnH, hot], [K.bnA, ash]);
  U.uSnow.value = clamp((5 - t) / 16, 0, 1); U.uDry.value = hot; U.uAsh.value = ash; U.uTemp.value = t; U.uSea.value = e.sea; U.uRush.value = app.deep;
  const moved = Math.abs(e.sea - prevSea) / Math.max(dt, 1e-3); prevSea = e.sea; chop += (clamp(moved * 0.12, 0, 0.8) - chop) * ease(dt, 1.6); U.uChop.value = chop;
}

// Presentation only: animals standing between the lens and the followed one, or on the stage of a comparison, are drawn
// a little to the side of where the simulation has them.
function aside(b, c, x, z) {
  const F = app.follow?.body || intro; if (!F || b === F || app.deep > 0.5) return [x, z]; const p = camera.position, vx = p.x - F.x, vz = p.z - F.z, L = Math.hypot(vx, vz) || 1, ux = vx / L, uz = vz / L;
  const dx = x - F.x, dz = z - F.z, u = dx * ux + dz * uz, w = -dx * uz + dz * ux, g = ghost && ghost.grow > 0, half = b.p.half * b.grow + (g ? 0.8 + ghost.gap * 0.5 + Math.max(ghost.p.half, F.p.half) : F.p.half + 0.5 + (intro ? b.p.neck * 0.8 + 0.4 : 0)), mid = g ? -(-(ghost.x - F.x) * uz + (ghost.z - F.z) * ux) * -0.5 : 0, q = w - mid;
  if (u > (g ? -5.5 : 0.2) && u < L && Math.abs(q) < half) { const push = (Math.sign(q || 1) * half - q) * Math.min(1, (u + (g ? 5.5 : 0)) / 1.2); x += -uz * push; z += ux * push; }
  return [clamp(x, X_MIN + 1, X_MAX - 1), clamp(z, Z_MIN + 0.5, -0.6)];
}
// Presentation only: bodies that would be drawn inside one another are eased apart, by at most 2.6 units.
function spread(dt) {
  const L = [...bodies.values()], k = ease(dt, 5), back = 1 - ease(dt, 0.7); for (const b of L) { b.ox = (b.ox || 0) * back; b.oz = (b.oz || 0) * back; b.fx = Math.abs(Math.cos(b.dir)); b.sz = b.p.half * b.grow; b.wd = b.p.rad * b.grow; }
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (a.live.prey === b.live || b.live.prey === a.live) continue;
    const X = (a.sz + b.sz) * 0.9 + 0.3, dx = a.live.x + a.ox - b.live.x - b.ox; if (dx > X || dx < -X) continue; const Z = (a.wd + b.wd) * 1.5 + 0.35 + 0.35 * (a.sz * (1 - a.fx) + b.sz * (1 - b.fx)), dz = a.live.z + a.oz - b.live.z - b.oz; if (dz > Z || dz < -Z) continue;
    const q = Math.hypot(dx / X, dz / Z); if (q >= 1) continue; const s = (1 - q) * k * 0.5, w = b.sz / (a.sz + b.sz), ux = (dx || 0.01) / X / (q || 0.1) * X, uz = (dz || (a.seed - b.seed) * 0.01) / Z / (q || 0.1) * Z; a.ox += ux * s * w; a.oz += uz * s * w; b.ox -= ux * s * (1 - w); b.oz -= uz * s * (1 - w); }
  for (const b of L) { const m = Math.hypot(b.ox, b.oz); if (m > 2.6) { b.ox *= 2.6 / m; b.oz *= 2.6 / m; } b.oz = clamp(b.live.z + b.oz, Z_MIN + 0.5, -0.55) - b.live.z; }
}
// Each drawn body belongs to one living animal. When time runs fast, a body whose owner dies is handed to a living
// relative nearby and its shape flows from the old genes to the new ones, so a line of descent reads as one changing animal.
// Attention: an animal lifts its head and looks at something: you, a newborn, a fallen relative, a light in the sky.
function notice(b, target, secs) { b.target = target; b.gaze = secs; }
function lookAround(b, dt) {
  let T = null; if (stone) T = stone.p; else if ((b.gaze = (b.gaze || 0) - dt) > 0) T = b.target === 'you' ? camera.position : b.target;
  else if (b.live.grow > 0.6 && !app.deep && Math.random() < dt * 0.05 && Math.hypot(b.x - camera.position.x, b.z - camera.position.z) < 30) notice(b, 'you', 1.6 + Math.random() * 2);
  let want = 0; if (T && b.swim < 0.6) { const dx = T.x - b.x, dz = T.z - b.z, f = dx * Math.cos(b.dir) + dz * Math.sin(b.dir), r = -dx * Math.sin(b.dir) + dz * Math.cos(b.dir); want = clamp(Math.atan2(r, f), -1.35, 1.35); }
  b.look = (b.look || 0) + (want - (b.look || 0)) * ease(dt, 5); b.alert = (b.alert || 0) + ((T ? 1 : 0) - (b.alert || 0)) * ease(dt, 5); b.lookUp = stone ? 0.5 : 0;
}
function drive(b, dt) {
  const c = b.live, fast = app.deep; if (b.morph < 1) {
    b.morph = Math.min(1, b.morph + dt * 1.4); const k = b.morph < 1 ? ease(dt, 3.4) : 1;
    for (let i = 0; i < GENES; i++) { let d = c.genes[i] - b.genes[i]; if (i === 15 || i === 20) d -= Math.round(d); b.genes[i] += d * k; } b.p = phenotype(b.genes);
  }
  const p = b.p, k = ease(dt, mix(7, 1.8, fast)), ox = b.x, oz = b.z; const [sx, sz] = aside(b, c, c.x + (b.ox || 0), c.z + (b.oz || 0)); b.x += (sx - b.x) * k; b.z += (sz - b.z) * k;
  const vx = b.x - ox, vz = b.z - oz, v = Math.min(6, Math.hypot(vx, vz) / Math.max(dt, 1e-3)); b.speed += (v - b.speed) * ease(dt, 6);
  let aim = fast > 0.3 && v > 0.4 ? Math.atan2(vz * 0.55, vx) : Math.atan2(Math.sin(c.dir) * 0.55, Math.cos(c.dir));
  // Cosmetic only: drawn headings lean towards profile, and an animal standing still settles into a three-quarter or side view. Its simulated heading is untouched.
  if ((v < 0.35 || c.eating) && c.act !== 'flee' && c.act !== 'hunt') { const s = (b.seed % 1) * 0.75 - 0.15; b.side ??= Math.cos(c.dir) >= 0 ? 1 : -1; aim = b.side > 0 ? s : Math.PI - s; } else b.side = undefined; if (b === intro) aim = Math.atan2(camera.position.z - b.z, camera.position.x - b.x) + 0.85; if (app.stage > 0.05 && ghost && b === app.follow?.body) { const m = camera.matrixWorld.elements; const sd = ghost.side || -1; aim = Math.atan2(m[2] * sd, m[0] * sd) - 0.12 * sd; } let t = aim - b.dir; t -= Math.round(t / 6.283185) * 6.283185;
  const turn = t * ease(dt, mix(5, 3, fast)); b.dir += turn; b.turn += (clamp(turn / Math.max(dt, 1e-3) * 0.25, -0.5, 0.5) - b.turn) * ease(dt, 4);
  b.grow += (Math.max(c.grow, fast * 0.85) - b.grow) * ease(dt, 3); b.pairs += (p.pairs - b.pairs) * ease(dt, 4);
  const leg = p.leg * b.grow, sl = leg * 1.35 + 0.1 * p.s; b.gait += Math.min(3.2 * dt, (b.speed * dt * 0.62) / Math.max(0.15, sl)); b.stride += (clamp(b.speed / 0.5, 0, 1) - b.stride) * ease(dt, 6);
  b.swim += ((c.mode === 'swim' ? 1 : 0) - b.swim) * ease(dt, 2.5);
  const g = h(b.x, b.z), sea = world.env.sea; let y = g;
  if (b.swim > 0.01) { const hip = leg * 0.93 + p.rad * b.grow * 0.35; let d = sea - p.rad * b.grow * 0.35 - hip * 0.8; if (p.afloat + p.waterLung > 0.6) d -= (0.5 + 0.5 * Math.sin(b.seed + app.time * 0.21)) * Math.max(0, sea - g) * 0.55; if (c.tired >= 1) d -= (1 - c.breath) * 3; y = g + (Math.max(g - hip * 0.5, d) - g) * b.swim; }
  b.y += (y - b.y) * ease(dt, b.swim > 0.3 ? 2.2 : 14);
  const sh = b.y + leg * 0.93 + p.rad * b.grow * 0.6, nl = Math.max(0.15, p.neck * b.grow); let e = 0.75;
  if (c.act === 'browse' && c.eating) e = clamp(Math.asin(clamp((c.eatY - sh) / nl, -1, 1)), 0.3, 1.35);
  else if (c.eating) e = c.act === 'hunt' ? -0.1 : clamp(Math.asin(clamp((h(b.x, b.z) + 0.15 - sh) / nl, -1, 0)), -1.25, -0.35);
  else if (c.act === 'flee' || c.act === 'hunt') e = 0.35;
  if (b.swim > 0.5) e = Math.min(e, 0.45); lookAround(b, dt); e = mix(e, Math.max(0.55, Math.min(e, 1)), b.alert); b.elev += (e - b.elev) * ease(dt, 4.5); b.headLift = b.alert * b.lookUp;
  b.nextBlink -= dt; if (b.nextBlink < 0) b.nextBlink = 1.5 + Math.random() * 5; b.blink = b.nextBlink < 0.14 && app.time > 6 ? 1 : 0;
  b.wet += ((c.depth > 0.4 ? 1 : 0) - b.wet) * ease(dt, c.depth > 0.4 ? 5 : 0.25); b.alpha = 1; b.rise = Math.min(1, (b.rise ?? 0) + dt * 1.8);
  const f = app.follow; b.kin += ((f && c.mark === f.id ? (b === f.body ? 0.5 : 0.22) : 0) - b.kin) * ease(dt, 3);
}

// Some of the animals that die near the cut are kept in the rock, at the layer being laid down when they died.
const FS = 0.72; // fossils are drawn at 72 % of life size so that several layers fit in one view
function entomb(b, force) {
  if (b.live.grow < 0.9 || (!force && b.z < -15) || b.x < X_MIN + 3 || b.x > X_MAX - 3) return false; const long = (b.p.half + b.p.tail * 0.5 + b.p.neck * 0.5) * FS + 0.35, tall = Math.min(4.5, b.p.leg + b.p.rad * 2 + b.p.neck * 0.45) * FS + 0.12;
  for (const f of fossils) { const d = (land.layer - f.layer) / 22; if (Math.abs(f.x - b.x) < (long + f.long) * 0.86 && d < (tall + f.tall) * 0.5) return false; }
  const f = new Body(); f.reset({ ...b.live, genes: b.genes, p: b.p }); f.genes = Float32Array.from(b.genes); f.p = b.p; f.x = b.x; f.z = 0.02; f.dir = Math.cos(b.dir) > 0 ? 0 : Math.PI; f.grow = 1; f.stride = 0.35; f.gait = Math.random(); f.swim = b.swim > 0.5 ? 1 : 0; f.elev = 0.5; f.kind = 1; f.alpha = 1; f.long = long; f.tall = tall; f.layer = land.layer; f.gen = b.live.gen; f.line = b.live.line; f.live = null;
  fossils.push(f); if (fossils.length > 120) fossils.shift(); return true;
}
function drawFossils(dt) {
  for (let i = fossils.length - 1; i >= 0; i--) { const f = fossils[i], d = (land.layer - f.layer) / 22 + 0.18 + f.tall; if (d > 13) { fossils.splice(i, 1); continue; } if (Math.abs(f.x - camera.position.x) > 26) continue;
    f.y = h(f.x, 0) - d; f.alpha = 1; f.wet = d; if (!f.rows) { herd.put(f, dt, f.seed, -99, () => f.y, true); herd.freeze(f, FS); } else herd.put(f); }
}
// When time stops, the ancestor you first chose stands beside its descendant for a moment.
function recall(dt) {
  const f = app.follow; const met = f && f.body && f.elder; if (met || (app.wasDeep && !app.wantDeep && f && f.body && f.c.gen - f.gen0 >= 3)) { const genes = met ? f.elder.genes : f.genes; ghost = new Body(); ghost.reset({ ...f.c, genes, p: phenotype(genes), grow: 1, mode: 'walk' }); ghost.kind = 2; ghost.age = 0; ghost.gap = 3; ghost.side = 0; ghost.pairs = ghost.p.pairs; app.stage = 1; voice.beside(f, met ? f.c.gen - f.elder.gen : 0); f.elder = null; } app.wasDeep = app.wantDeep;
  if (!ghost) return; ghost.age += dt; if (!f || !f.body || ghost.age > 9 || app.wantDeep) { ghost = null; return; }
  const b = f.body, up = Math.min(1, ghost.age / 0.7, (9 - ghost.age) / 0.7), cx = camera.matrixWorld.elements, front = (p) => p.half + p.neck * 0.62 + p.s * 0.45, gap = ghost.gap = front(b.p) + front(ghost.p) + 0.35;
  if (!ghost.side) { const cost = (s) => { const x = b.x + cx[0] * gap * s, z = Math.min(-0.9, b.z + cx[2] * gap * s), y = h(x, z); return Math.max(0, world.env.sea + 0.25 - y) * 6 + Math.abs(y - b.y) + (Math.abs(x) > X_MAX - 2 ? 50 : 0); }; ghost.side = cost(1) < cost(-1) - 0.6 ? 1 : -1; }
  const sd = ghost.side, tx = b.x + cx[0] * gap * sd, tz = Math.min(-0.9, b.z + cx[2] * gap * sd), k = ghost.age < dt * 2 ? 1 : ease(dt, 3); ghost.x += (tx - ghost.x) * k; ghost.z += (tz - ghost.z) * k; ghost.y = Math.max(h(ghost.x, ghost.z), world.env.sea - 0.6); ghost.elev = 0.6; ghost.alpha = 1; ghost.dir = Math.atan2(-cx[2] * sd, -cx[0] * sd) + 0.12 * sd; ghost.grow = up * up * (3 - 2 * up); ghost.swim = b.swim; ghost.nextBlink = 1; if (ghost.grow < 0.02) return;
  herd.put(ghost, dt, app.time, -99, h, true);
}

function settle() {
  const orphans = [];
  for (const e of world.events) {
    if (e.type === 'death') { const b = bodies.get(e.c.id); if (b) { bodies.delete(e.c.id); b.cause = e.cause; entomb(b); orphans.push(b); } }
    else if (e.type === 'ended' && !app.quietEnds) voice.ended(e.gen, world.lines.filter((l) => l.now).length, world.lines[e.line]);
    else if (e.type === 'impact') { flash = 1; shake = 2.2; wave = { t: 0, x: e.x, y: Math.max(h(e.x, e.z), world.env.sea), z: e.z }; slow = 1; sparks.blast(e.x, Math.max(h(e.x, e.z), world.env.sea), e.z); sound.boom(); }
  }
  world.events.length = 0;
  const free = world.all.filter((c) => !bodies.has(c.id));
  const f = app.follow;
  if (app.deep > 0.35 || orphans.length > 25) {
    if (f && orphans.includes(f.body)) { orphans.splice(orphans.indexOf(f.body), 1); orphans.unshift(f.body); }
    for (const b of orphans) {
      const old = b.live; let best = 1e9, at = -1;
      for (let i = 0; i < free.length; i++) { const c = free[i]; if (c.line !== old.line || (f && b === f.body && c.mark !== f.id)) continue; const s = Math.hypot(c.x - b.x, c.z - b.z) + 14 * distance(c.genes, b.genes); if (s < best) { best = s; at = i; } }
      if (at >= 0 && best < 40) { const c = free.splice(at, 1)[0]; b.live = c; b.morph = 0; bodies.set(c.id, b); if (f && b === f.body) f.c = c; }
      else if (f && b === f.body && !heir(f, b)) { b.dead = 0; dying.push(b); }
      else if (!(f && b === f.body)) { b.dead = app.deep > 0.35 ? 2.2 : 0; b.quick = app.deep > 0.35; dying.push(b); }
    }
  } else for (const b of orphans) { b.dead = 0; dying.push(b); }
  if (dying.length > 45) dying = dying.slice(-45);
  for (const c of free) if (!bodies.has(c.id)) { const b = new Body(); b.reset(c); b.kin = 0; b.morph = 1; b.rise = app.time < 0.2 ? 1 : 0; bodies.set(c.id, b); if (!app.deep) { const m = bodies.get(c.momId); if (m) { notice(m, b, 3.5); notice(b, m, 3); } } }
  if (!app.deep && !wave) for (const b of orphans) if (dying.includes(b)) { const near = [...bodies.values()].filter((o) => o.live.line === b.live.line && Math.hypot(o.x - b.x, o.z - b.z) < 7).sort((p, q) => Math.hypot(p.x - b.x, p.z - b.z) - Math.hypot(q.x - b.x, q.z - b.z)).slice(0, 3); for (const o of near) notice(o, b, 3 + Math.random()); }
}
// The followed body is gone but its family is not: move to the closest living descendant.
function heir(f, from) {
  let best = 1e9, to = null; for (const c of world.all) if (c.mark === f.id && c.alive) { const d = Math.hypot(c.x - from.x, c.z - from.z); if (d < best) { best = d; to = c; } }
  if (!to) return false; f.c = to; f.body = bodies.get(to.id) || null; return true;
}

app.choose = (c) => {
  for (const o of world.all) o.mark = 0;
  if (!c) { app.follow = null; voice.leave(); return; }
  c.mark = c.id; for (const o of world.all) if (o !== c && world.ancestry(o.id).some((r) => r.id === c.id)) o.mark = c.id;
  sound.call(c.p); app.follow = { genes: Float32Array.from(c.genes), id: c.id, c, body: bodies.get(c.id), name: nameOf(c.id, world.seed), gen0: c.gen, lost: 0, peak: 1 }; const first = world.ancestry(c.id).at(-1); if (first && c.gen - first.gen >= 4) app.follow.elder = first; voice.meet(app.follow);
};
// Bodies caught by the blast are thrown, not deleted.
function blown(x, z) { for (const b of bodies.values()) { const d = Math.hypot(b.x - x, b.z - z); if (d < 13) { const s = 17 / (1 + d * 0.12); b.vx = (b.x - x) / (d + 0.4) * s; b.vz = (b.z - z) / (d + 0.4) * s * 0.5; b.vy = 7 + 60 / (d + 6); b.lift = 0.01; } } }
app.throwStone = (from, x, z) => {
  if (stone) return; const r = hand.ray(from.sx, from.sy), o = r.o.clone().addScaledVector(r.d, 95); stone = { p: o, a: o.clone(), b: new THREE.Vector3(x, Math.max(h(x, z), world.env.sea), z), t: 0 }; sound.fall();
};
function fall(dt) {
  view.shade += (0 - view.shade) * ease(dt, stone ? 0 : 0.35); slow *= Math.exp(-dt * 0.9);
  if (wave) { sparks.smoulder(wave.x, h(wave.x, wave.z), wave.z, dt, wave.t); wave.t += dt; const s = hand.screen(wave.x, wave.y + 1, wave.z), k = Math.exp(-wave.t * 1.15), u = view.final.uniforms.uWave.value; u.set(s.x / view.w, 1 - s.y / view.h, wave.t * 0.62, k); U.uFire.value.set(wave.x, wave.y + 2 + wave.t * 2, wave.z, 60 * Math.exp(-wave.t * 1.6)); U.uBlast.value.set(wave.x, wave.z, wave.t * 17, Math.exp(-wave.t * 0.7)); if (wave.t > 9) { wave = null; u.w = 0; U.uFire.value.w = 0; U.uBlast.value.w = 0; } }
  if (!stone) return; stone.t += dt / 1.5; const k = Math.min(1, stone.t) ** 1.7, was = stone.p.clone(); stone.p.lerpVectors(stone.a, stone.b, k); sparks.trail(was, stone.p, dt); U.uFire.value.set(stone.p.x, stone.p.y, stone.p.z, 5 + 60 * k); view.shade = 0.75 * k;
  if (stone.t >= 1) { const n = world.all.length; const { x, z } = stone.b; stone = null; world.impact(x, z); blown(x, z); world.all = world.all.filter((c) => c.alive); world.fallen = n - world.all.length; }
}
function attend(dt) {
  const f = app.follow; if (!f) return; const kin = world.all.reduce((n, c) => n + (c.mark === f.id), 0); f.kin = kin; f.peak = Math.max(f.peak, kin);
  if (f.body && !bodies.has(f.c.id)) {
    if (!f.lost) { f.lost = 0.001; voice.died(f, f.body.cause, kin); }
    f.lost += dt; if (f.lost > 3.2) { f.lost = 0; if (heir(f, f.body)) voice.meet(f, true); else { app.follow = null; voice.leave(6); } }
  } else if (!f.body) f.body = bodies.get(f.c.id);
  voice.watch(f, kin);
}

function shoot(dt) {
  const cam = app.cam, f = app.follow, k = ease(dt, f ? 2.2 : 2.6), want = new THREE.Vector3(), at = new THREE.Vector3(); let wf = 30, wb = 0;
  if (!f && (app.deep > 0.2 || app.time < 1) && !hand.dragging()) { // while time runs, drift to where the living are
    let bx = cam.x, bs = 0; for (let x = X_MIN + 16; x <= X_MAX - 16; x += 4) { let s = 0; for (const c of world.all) { const d = (c.x - x) / 9; if (d * d < 4) s += c.grow * Math.exp(-d * d) * (1 + (c.z + 20) / 14); } const tilt = Math.abs(h(x + 9, 0) - h(x - 9, 0)); s *= Math.exp(-Math.abs(x - cam.x) / 40) / (1 + 0.16 * tilt); if (Math.abs(x - (app.seek ?? cam.x)) < 3) s *= 2; if (s > bs) { bs = s; bx = x; } }
    app.seek = bx; const go = clamp(bx - 1.5 - cam.x, -14, 14); cam.x += go * ease(dt, 1.3);
  }
  cam.x = clamp(cam.x, X_MIN + 14, X_MAX - 14);
  if (app.time < 0.1 && !q.has('nointro')) { let bs = -1e9; for (const b of bodies.values()) { const c = b.live; if (c.grow < 0.95 || b.z < -12 || c.mode === 'swim' || h(b.x, b.z) < 0.4) continue; let s = b.z * 0.25 - Math.abs(b.x - cam.x) * 0.12 + Math.min(1.5, b.p.neck) - Math.abs(b.p.s - 1.1) * 2 - (b.p.carn > 0.38 ? 1 : 0); for (const o of bodies.values()) if (o !== b && o.z > b.z - 0.6 && Math.abs(o.x - b.x) < 1.6 + o.p.half + o.p.neck) s -= 1.5; if (s > bs) { bs = s; intro = b; } } if (intro) { notice(intro, 'you', 4.5); Object.assign(intro, { dir: 2.2, look: -0.85, alert: 1, elev: 0.75, turn: 0 }); for (const o of bodies.values()) if (o !== intro && Math.hypot(o.x - intro.x, o.z - intro.z) < 9) notice(o, 'you', 3 + Math.random() * 4); } }
  if (intro && (app.time > 3.1 || hand.held || f || !bodies.has(intro.live.id))) { notice(intro, 'you', 2.5); intro = null; app.leaving = 1; }
  app.leaving = Math.max(0, (app.leaving || 0) - dt / 3); let kk = k;
  if (intro) {
    const b = intro, s = b.p.s, hx = b.hx ?? b.x, hy = b.hy ?? b.y + 1, hz = b.hz ?? b.z, d = 2.5 + 3.2 * s - app.time * 0.22; at.set(hx + 0.35 * s, hy - 0.12 * s, hz); want.set(hx + 0.8 * s, Math.max(hy + 0.25, h(hx, Math.min(-0.1, hz + d)) + 0.7), hz + d); wf = 27; wb = 0.5; focus = want.distanceTo(new THREE.Vector3(hx, hy, hz)); if (app.time < 0.2) { pos.copy(want); look.copy(at); fov = wf; blur = wb; } kk = ease(dt, 3);
  } else if (f && f.body) {
    const b = f.body, s = b.p.s * (0.5 + 0.5 * b.grow), tall = clamp((b.top || b.y + 1) - b.y, 0.8, 5), d = (8.5 + 4.6 * s + tall * 1.8) / cam.zoom;
    if ((app.scan = (app.scan || 0) - dt) <= 0) { app.scan = 0.7; let best = 1e9; for (let i = -4; i <= 4; i++) { const t = i * 0.26, sx = Math.sin(t), cz = Math.cos(t); let n = Math.abs(t - (app.angle ?? 0.2)) * 0.5 + Math.abs(t) * 0.35 + 0.9 * Math.abs(Math.sin(b.dir) * cz + Math.cos(b.dir) * sx); for (const o of bodies.values()) if (o !== b) { const u = (o.x - b.x) * sx + (o.z - b.z) * cz; if (u > 0.3 && u < d) { const q = Math.abs((o.x - b.x) * cz - (o.z - b.z) * sx), r = o.p.half * o.grow + 0.8; if (q < r) n += (1 - q / r) * (0.5 + o.p.s * o.grow); } } if (n < best) { best = n; app.angleTo = t; } } }
    app.angle = (app.angle ?? 0.2) + ((app.angleTo ?? 0.2) - (app.angle ?? 0.2)) * ease(dt, 1.3); const a = app.angle + cam.px * 0.35; const pair = ghost ? Math.min(1, ghost.age * 0.8, (9 - ghost.age) * 0.8) : 0; const mx = b.x + (ghost ? (ghost.x - b.x) * 0.5 * pair : 0), mz = b.z + (ghost ? (ghost.z - b.z) * 0.5 * pair : 0), D = mix(d, clamp((ghost?.gap || 3) * 3.9, 7.5, 20) * Math.max(1, 1.6 / camera.aspect), pair); at.set(mx, b.y + tall * 0.42, mz); want.set(mx + Math.sin(a) * D, 0, mz + Math.cos(a) * D);
    want.y = Math.max(b.y + tall * 0.75 + 1.5 - cam.py * 1.2, (want.z < 0.5 ? h(want.x, want.z) : -99) + 0.9); if (want.y < world.env.sea + 0.5 && b.swim < 0.6) want.y = world.env.sea + 0.5;
    // High enough to see the feet over any rise, or over the edge of the cut, between the lens and the animal.
    let clear = want.y; for (const o of ghost ? [b, ghost] : [b]) { const y0 = o.y + 0.25; for (let i = 2; i <= 12; i++) { const t = i / 12, z = o.z + (want.z - o.z) * t; if (z > 0) break; clear = Math.max(clear, y0 + (h(o.x + (want.x - o.x) * t, z) + 0.3 - y0) / t); } const t0 = o.z / (o.z - want.z); if (t0 > 0.05 && t0 < 1) clear = Math.max(clear, y0 + (h(o.x + (want.x - o.x) * t0, 0) + 0.45 - y0) / t0); }
    want.y = Math.min(clear, b.y + 9);
    // Keep the lens out of other animals: rise and pull back when someone stands in the way.
    let block = 0; for (const o of bodies.values()) { if (o === b) continue; const vx = want.x - b.x, vz = want.z - b.z, L = vx * vx + vz * vz, u = clamp(((o.x - b.x) * vx + (o.z - b.z) * vz) / L, 0, 1.15); if (u < 0.3) continue; const q = Math.hypot(o.x - b.x - vx * u, o.z - b.z - vz * u), r = o.p.half * o.grow + 1.1; if (q < r) block = Math.max(block, ((o.top ?? o.y + 1) - Math.min(o.y, b.y)) * (0.4 + 0.6 * u)); }
    app.rise = (app.rise || 0) + (block - (app.rise || 0)) * ease(dt, 1.8); want.y += app.rise * 1.15;
    wf = 25; wb = 0.30; focus += (want.distanceTo(at) - focus) * ease(dt, 4);
  } else {
    const wide = Math.max(1, 1.45 / Math.max(0.5, camera.aspect)), gy = Math.max(h(cam.x, -3), world.env.sea) - 1.2; app.gy = (app.gy ?? gy) + (gy - (app.gy ?? gy)) * ease(dt, 0.8); const d = (HOME.z - HOME.tz) / cam.zoom * Math.min(1.6, wide) * (1 - 0.13 * (app.near = (app.near || 0) + ((app.deep > 0.3 || app.time > 12 ? 1 : 0) - (app.near || 0)) * ease(dt, 0.8))); at.set(cam.x + cam.px * 1.2, HOME.ty + app.gy * 0.8 - 1.1 * app.deep, HOME.tz); want.set(cam.x - cam.px * 1.6, HOME.y + app.gy * 0.8 - cam.py * 0.8, HOME.tz + d); focus += (d - 4 - focus) * ease(dt, 3);
  }
  if (app.leaving > 0 && !f) kk = ease(dt, 1.35); pos.lerp(want, kk); look.lerp(at, app.leaving > 0 && !f ? ease(dt, 1.5) : ease(dt, f ? 3.4 : 2.8)); fov += (wf - fov) * kk; blur += (wb - blur) * kk;
  camera.position.copy(pos); camera.fov = fov; if (shake > 0.01) { shake *= Math.exp(-dt * 2.2); const t = app.time * 38; camera.position.x += Math.sin(t) * shake * 0.16; camera.position.y += Math.sin(t * 1.31 + 1) * shake * 0.2; } camera.lookAt(look); camera.updateMatrixWorld();
  U.uClear.value.set(look.x, look.y, look.z, (intro ? 1 : clamp(blur / 0.30, 0, 1)) * (f && f.body ? 1.0 + 0.95 * f.body.p.half * f.body.grow + 0.25 * ((f.body.top || 0) - f.body.y) + (ghost ? 1.6 * Math.min(1, ghost.age) : 0) : intro ? 1.5 : 0)); view.final.uniforms.uFocus.value.set(focus, blur, 0, 0); view.shadowSpan = mix(27, 15, clamp(blur / 0.34, 0, 1));
}

function step(dt) {
  fall(dt); dt *= 1 - 0.72 * slow; // the instant of impact is stretched
  app.time += dt; U.uTime.value = app.time;
  app.deep += ((app.wantDeep ? 1 : 0) - app.deep) * ease(dt, app.wantDeep ? 1.8 : 3); if (app.deep < 0.002) app.deep = 0;
  const speed = ghost && !app.wantDeep ? 0.12 : 1 + 89 * app.deep ** 1.6; acc += dt * speed; const t0 = performance.now(); let n = 0;
  while (acc >= DT) { world.step(); acc -= DT; if (++n >= 90 || performance.now() - t0 > 8) { acc = 0; break; } }
  app.simMs = performance.now() - t0;
  world.haste = hand.held ? world.haste : 1; settle(); sparks.update(dt, world.env.gravity, h); hand.update(dt); climate(dt); land.sync(); land.feed(world); flora.sync(world.env.canopy, dt, ghost && app.follow?.body ? [app.follow.body, ghost, camera.position] : null); app.quiet = !!(stone || wave || world.ash > 0.5); land.sediment(dt * speed * 0.085, world.env, world.ash);
  attend(dt); shoot(dt);
  spread(dt); herd.begin(); const cp = camera.position;
  for (const b of bodies.values()) { drive(b, dt); herd.put(b, dt, app.time, world.env.sea, h, Math.hypot(b.x - cp.x, b.z - cp.z) < (app.follow ? 16 : 37)); }
  for (let i = dying.length - 1; i >= 0; i--) { const b = dying[i]; b.dead += dt; b.fall += (1 - b.fall) * ease(dt, b.quick ? 9 : 2.6); b.elev += (-0.3 - b.elev) * ease(dt, 2); b.alert = 0; b.look = (b.look || 0) * 0.95; b.stride *= 0.9; b.kin *= 0.97; b.grey = Math.min(0.55, b.dead * 0.12); b.sink = clamp((b.dead - 2.6) / 2.6, 0, 1) ** 2 * (b.p.rad * 2.4 + 0.5) * b.grow; if (b.lift > 0) { b.x += b.vx * dt; b.z = Math.min(-0.8, b.z + b.vz * dt); b.vy -= 17 * dt; b.lift += b.vy * dt; b.fall = 0.55; b.gait += dt * 1.7; b.stride = 1; b.dead = Math.min(b.dead, 1.5); if (b.lift <= 0) b.lift = 0; b.y = h(b.x, b.z) + Math.max(0, b.lift); b.grey = 0.3; b.tumble = Math.sin(Math.min(1.57, b.dead * 2 + b.lift * 0.12)) * (b.vx > 0 ? -1 : 1) * (0.5 + 0.5 * (b.seed % 1)); if (!b.lift) b.vx = b.vz = 0; } else if (b.tumble) b.tumble -= b.tumble * ease(dt, 8); b.alpha = 1; if (b.dead > 5.2) { dying.splice(i, 1); continue; } herd.put(b, dt, app.time, world.env.sea, h, true); }
  drawFossils(dt); recall(dt); herd.end(); view.final.uniforms.uFlash.value = flash; flash *= Math.exp(-dt * 14 / (1 - 0.72 * slow));
  voice.tell(world, dt, app); sound.update(dt, app, chop);
  view.render(app.follow ? look.x : app.cam.x, app.follow ? look.z : -8);
}
const hand = app.hand = new Hand(app);
const quality = app.quality = new Quality(app, num('quality', 0));
function frame(now) { if (!document.hidden && !q.has('fixed')) quality.frame(now - last); const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!document.hidden && !app.manual) { const t = performance.now(); step(dt); app.cpu = performance.now() - t; } requestAnimationFrame(frame); }
addEventListener('resize', () => view.resize());
step(1 / 60); step(1 / 60); // settle the first pose before anybody sees it
window.__ns = app; window.__pheno = phenotype; app.step = step;
requestAnimationFrame(frame);
