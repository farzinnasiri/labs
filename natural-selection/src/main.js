import * as THREE from 'three';
import { World, DT, LIMITS } from './sim/world.js';
import { X_MIN, X_MAX, Z_MIN } from './sim/terrain.js';
import { Creatures, Body, legOf } from './render/creatures.js';
import { Land, Flora } from './render/land.js';
import { View } from './render/view.js';
import { U } from './render/glsl.js';
import { Hand } from './hand.js';
import { Voice, nameOf } from './voice.js';
import { RULES, kindred, choose, ready, broken } from './story.js';
import { Sparks } from './render/sparks.js';
import { Sound } from './sound.js';
import { Quality } from './quality.js';
import { Spring, Clock, clamp, mix, ease, smooth, wrap } from './motion.js';

const q = new URLSearchParams(location.search), num = (k, d) => (q.has(k) ? +q.get(k) : d);
const view = new View(document.getElementById('c'), num('dpr', Math.min(devicePixelRatio, 1.5))), { scene, camera } = view;
const world = new World({ seed: num('seed', (Math.random() * 1e6) | 0) });
world.moved = 0; world.struck = false;
const land = new Land(scene, world.terrain), flora = new Flora(scene, world, land, 1), herd = new Creatures(scene);
const voice = new Voice(), sparks = new Sparks(scene), sound = new Sound();
const bodies = new Map(), fossils = []; let dying = [], figures = [];
const HOME = { y: 4.7, z: 21.5, ty: 3.25, tz: -7 };
const app = { fossils, world, view, camera, land, flora, herd, bodies, voice, sound, sparks, cam: { x: num('x', 1), zoom: 1, px: 0, py: 0, own: false }, fam: null, look: null, night: 0, deep: 0, stars: 0, wantDeep: false, auto: 0, time: 0, hover: null, ending: false };
const eye = ['x', 'y', 'z', 'lx', 'ly', 'lz'].reduce((o, k) => (o[k] = new Spring(), o), {}), lens = { fov: new Spring(27), blur: new Spring(0.5), focus: new Spring(8), gy: new Spring(0), clear: new Spring(1.5) }, stage = new Spring(0);
let intro = null, acc = 0, last = performance.now(), chop = 0, shake = 0, stone = null, wave = null, slow = 0, prevSea = world.env.sea, flash = 0, settled = false;
const h = (x, z) => land.at(x, z), top = (x, z) => Math.max(land.at(x, z), world.env.sea - 0.2);

const C = (r, g, b) => new THREE.Color(r, g, b), set = (o, base, ...steps) => { o.copy(base); for (const [c, t] of steps) o.lerp(c, t); };
const K = {
  sun: C(2.75, 1.98, 1.22), sunC: C(1.5, 1.42, 1.5), sunH: C(2.55, 1.72, 0.95), sunA: C(0.6, 0.18, 0.06),
  top: C(0.035, 0.125, 0.29), topC: C(0.15, 0.24, 0.37), topH: C(0.21, 0.29, 0.31), topA: C(0.05, 0.03, 0.028),
  low: C(0.52, 0.285, 0.18), lowC: C(0.40, 0.46, 0.55), lowH: C(0.60, 0.35, 0.17), lowA: C(0.36, 0.11, 0.045),
  bn: C(0.075, 0.075, 0.075), bnC: C(0.23, 0.27, 0.34), bnH: C(0.11, 0.075, 0.045), bnA: C(0.04, 0.015, 0.01), topN: C(0.004, 0.007, 0.019), lowN: C(0.012, 0.016, 0.032),
};
function climate(dt) {
  const e = world.env, t = e.temp, cold = clamp((12 - t) / 24, 0, 1), hot = clamp((t - 20) / 20, 0, 1), ash = world.ash;
  // The sun's height is the thermostat; the moon's nearness is the weight of the world.
  const n = smooth(0, 1, app.night), el = 0.160 + (t - 15) * 0.0022 - 0.47 * n, az = -0.24;
  view.uSunDisc.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
  U.uGlow.value.copy(view.uSunDisc.value);
  const sl = clamp(0.50 + (t - 15) * 0.014, 0.24, 1.05); U.uSun.value.set(-0.74 * Math.cos(sl), Math.sin(sl), 0.30 * Math.cos(sl)).normalize();
  const mg = (e.gravity - LIMITS.gravity[0]) / (LIMITS.gravity[1] - LIMITS.gravity[0]), ma = 0.26, me = 0.20 - 0.09 * mg;
  view.uMoon.value.set(Math.sin(ma) * Math.cos(me), Math.sin(me), -Math.cos(ma) * Math.cos(me), 0.018 + 0.1 * mg ** 1.25);
  set(U.uSunCol.value, K.sun, [K.sunC, cold], [K.sunH, hot], [K.sunA, ash * 0.92]); set(U.uSkyTop.value, K.top, [K.topC, cold], [K.topH, hot], [K.topA, ash]);
  set(U.uSkyLow.value, K.low, [K.lowC, cold], [K.lowH, hot], [K.lowA, ash]); set(U.uBounce.value, K.bn, [K.bnC, cold], [K.bnH, hot], [K.bnA, ash]);
  const day = (1 - n) ** 1.6; U.uSunCol.value.multiplyScalar(day); U.uSkyTop.value.lerp(K.topN, 1 - day); U.uSkyLow.value.lerp(K.lowN, 1 - day); U.uBounce.value.multiplyScalar(day); U.uNight.value = n; U.uStars.value = app.stars;
  U.uSnow.value = clamp((5 - t) / 16, 0, 1); U.uDry.value = hot; U.uAsh.value = ash; U.uTemp.value = t; U.uSea.value = e.sea;
  const moved = Math.abs(e.sea - prevSea) / Math.max(dt, 1e-3); prevSea = e.sea; chop += (clamp(moved * 0.12, 0, 0.8) - chop) * ease(dt, 1.6); U.uChop.value = chop;
}


// ---------------------------------------------------------------- the living, by day
// By day time runs at one speed and a body belongs to one animal from birth to death. The simulation moves ten times a
// second; bodies follow the line between its last two positions through springs, and turn no faster than an animal can.
function notice(b, target, secs) { b.target = target; b.gaze = secs; }
function lookAround(b, dt) {
  let T = null; if (stone) T = stone.p; else if ((b.gaze = (b.gaze || 0) - dt) > 0) T = b.target === 'you' ? camera.position : b.target;
  else if (b.live.grow > 0.6 && Math.random() < dt * 0.04 && Math.hypot(b.x - camera.position.x, b.z - camera.position.z) < 30) notice(b, 'you', 1.8 + Math.random() * 2);
  let want = 0; if (T && b.swim < 0.6) { const dx = T.x - b.x, dz = T.z - b.z, f = dx * Math.cos(b.dir) + dz * Math.sin(b.dir), r = -dx * Math.sin(b.dir) + dz * Math.cos(b.dir); want = f < -0.6 * Math.abs(r) ? 0 : clamp(Math.atan2(r, f), -1.35, 1.35); }
  b.look = b.S.look.to(want, 0.55, dt, 2.2); b.alert = b.S.alert.to(T ? 1 : 0, 0.5, dt); b.headLift = b.S.lift.to(stone && T ? 0.5 : 0, 0.5, dt);
}
function born(c, risen) {
  const b = new Body(); b.reset(c); b.S = { x: new Spring(c.x), z: new Spring(c.z), y: new Spring(c.y), dir: new Spring(c.dir), elev: new Spring(0.75), look: new Spring(0), alert: new Spring(0), lift: new Spring(0), swim: new Spring(b.swim), turn: new Spring(0) };
  b.ox = b.oz = 0; b.vx = b.vz = 0; b.eatT = 0; b.wave = Math.random() * 9; b.pad = Math.random() * 9; b.kin = c.mark ? 0.16 : 0; b.rise = risen ? 1 : 0; b.dir = b.S.dir.x; b.z = b.S.z.set(Math.min(c.z, rim(b))); b.y = b.S.y.set(footing(b, c)); b.pairs = b.p.pairs; b.elev = 0.75; bodies.set(c.id, b); return b;
}
// How much room a body needs in front of it to stay behind the cut, whichever way it points.
function rim(b) { const p = b.p, g = b.grow, s = Math.sin(b.dir); return -(Math.max(0, s * (p.half + p.neck * 0.8 + p.s * 0.6), -s * (p.half + p.tail)) + Math.abs(Math.cos(b.dir)) * (p.rad * 1.35 + p.s * (0.12 + 0.35 * p.fin)) + (b.fall || 0) * legOf(p) * 0.9) * g - 0.12; }
function footing(b, c) {
  const p = b.p, g = h(b.x, b.z), sea = world.env.sea; if (b.swim < 0.01) return g; const leg = legOf(p) * b.grow, hip = leg * 0.93 + p.rad * b.grow * 0.35; let d = sea - p.rad * b.grow * 0.35 - hip * 0.8;
  if (p.afloat + p.waterLung > 0.6) d -= (0.5 + 0.5 * Math.sin(b.seed + app.time * 0.21)) * Math.max(0, sea - g) * 0.55; d -= (b.under = (b.under || 0) + ((c.tired >= 1 ? 1 - c.breath : 0) - (b.under || 0)) * 0.05) * 3; return g + (Math.max(g - hip * 0.5, d) - g) * b.swim;
}
// Presentation only: bodies that would be drawn inside one another drift apart, slowly and by at most 2.6 units.
function spread(dt) {
  const L = [...bodies.values()], k = ease(dt, 1.6), back = 1 - ease(dt, 0.25); for (const b of L) { b.ox *= back; b.oz *= back; b.fx = Math.abs(Math.cos(b.dir)); b.sz = b.p.half * b.grow; b.wd = b.p.rad * b.grow; }
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) { const a = L[i], b = L[j]; if (a.live.prey === b.live || b.live.prey === a.live) continue;
    const X = (a.sz + b.sz) * 0.95 + 0.3, dx = a.live.x + a.ox - b.live.x - b.ox; if (dx > X || dx < -X) continue; const Z = (a.wd + b.wd) * 1.5 + 0.35 + 0.5 * (a.sz * (1 - a.fx) + b.sz * (1 - b.fx)), dz = a.live.z + a.oz - b.live.z - b.oz; if (dz > Z || dz < -Z) continue;
    const d = Math.hypot(dx / X, dz / Z); if (d >= 1) continue; const s = (1 - d) * k * 0.5, w = b.sz / (a.sz + b.sz), u = Math.max(d, 0.15), ux = (dx || (a.seed - b.seed) * 0.01) / u, uz = (dz || (b.seed - a.seed) * 0.01) / u; a.ox += ux * s * w; a.oz += uz * s * w; b.ox -= ux * s * (1 - w); b.oz -= uz * s * (1 - w); }
  for (const b of L) { const m = Math.hypot(b.ox, b.oz); if (m > 2.6) { b.ox *= 2.6 / m; b.oz *= 2.6 / m; } b.oz = clamp(b.live.z + b.oz, Z_MIN + 0.5, -0.7) - b.live.z; b.ox = clamp(b.live.x + b.ox, X_MIN + 0.5, X_MAX - 0.5) - b.live.x; }
}
function drive(b, dt) {
  const c = b.live, p = b.p, S = b.S, a = clamp(acc / DT, 0, 1), sx = mix(c.px ?? c.x, c.x, a) + b.ox, sz = Math.min(mix(c.pz ?? c.z, c.z, a) + b.oz, rim(b)), far = b === intro ? 0 : Math.hypot(sx - b.x, sz - b.z);
  // Going somewhere: face that way first, then go. Standing: shift round towards a side view, but only a little.
  const going = b !== intro && (far > (b.going ? 0.10 : 0.30) || c.speed > 0.3); b.going = going; const way = far > 0.12 ? Math.atan2(sz - b.z, sx - b.x) : Math.atan2(b.vz, b.vx); let aim = b.dir;
  if (going) { aim = c.speed > 0.3 && Math.abs(wrap(c.dir - way)) < 1 ? c.dir : way; b.rest = undefined; }
  else if (b === intro) aim = Math.atan2(camera.position.z - b.z, camera.position.x - b.x) + 0.85;
  else { if (b.rest === undefined) { const side = Math.cos(b.dir) >= 0 ? 0 : Math.PI, to = side + ((b.seed % 1) - 0.4) * 0.6; b.rest = b.dir + clamp(wrap(to - b.dir), -0.7, 0.7); } aim = b.rest; }
  const quick = c.act === 'flee' || c.act === 'hunt' ? 1.6 : 1, d0 = b.dir; b.dir = S.dir.turn(aim, 0.55 / quick, dt, (going ? 1.7 : 0.6) * quick); b.turn = S.turn.to(clamp((b.dir - d0) / dt * 0.25, -0.45, 0.45), 0.3, dt);
  const face = going ? Math.max(0, Math.cos(wrap(way - b.dir))) : 1, cap = (0.25 + 0.75 * face) * (going ? clamp((c.maxSpeed || 1) * 1.35, 1.1, 6) : 0.5), x0 = b.x, z0 = b.z; if (b !== intro) { b.x = S.x.to(sx, 0.42, dt, cap * 0.8); b.z = S.z.to(sz, 0.42, dt, cap * 0.8); }
  b.vx = (b.x - x0) / dt; b.vz = (b.z - z0) / dt; b.speed += (Math.hypot(b.vx, b.vz) - b.speed) * ease(dt, 5); b.grow += (c.grow - b.grow) * ease(dt, 2);
  b.swim = S.swim.to(c.mode === 'swim' ? 1 : 0, 1.0, dt); if (Math.abs(b.swim) < 0.002) b.swim = 0; b.y = S.y.to(footing(b, c), mix(0.10, 0.7, b.swim), dt, 6);
  b.wave += dt * (1.6 + b.swim * 2.2 + Math.min(2, b.speed) * 0.8 * b.swim); b.pad += dt * (2 + Math.min(2, b.speed) * 2);
  if (c.eating && b !== intro) { b.eatT = 0.9; b.eatY = c.eatY; b.meal = c.act; } else b.eatT = Math.max(0, b.eatT - dt); b.chew = (b.chew || 0) + ((b.eatT > 0 ? 1 : 0) - (b.chew || 0)) * ease(dt, 4);
  const sh = b.y + legOf(p) * b.grow * 0.93 + p.rad * b.grow * 0.6, nl = Math.max(0.15, p.neck * b.grow); let e = 0.75;
  if (b.eatT > 0) e = b.meal === 'browse' ? clamp(Math.asin(clamp((b.eatY - sh) / nl, -1, 1)), 0.3, 1.35) : b.meal === 'hunt' ? -0.1 : clamp(Math.asin(clamp((h(b.x + Math.cos(b.dir) * (p.half * b.grow + nl * 0.8), b.z + Math.sin(b.dir) * (p.half * b.grow + nl * 0.8)) + 0.15 - sh) / nl, -1, 0)), -1.25, -0.30); else if (quick > 1) e = 0.35;
  if (b.swim > 0.5) e = Math.min(e, 0.45); lookAround(b, dt); b.elev = S.elev.to(mix(e, Math.max(0.55, Math.min(e, 1)), b.alert), 0.7, dt, 1.8);
  b.nextBlink -= dt; if (b.nextBlink < 0) b.nextBlink = 1.5 + Math.random() * 5; b.blink = b.nextBlink < 0.14 && app.time > 6 ? 1 : 0;
  b.wet += ((c.depth > 0.4 ? 1 : 0) - b.wet) * ease(dt, c.depth > 0.4 ? 3 : 0.25); b.alpha = 1; b.rise = Math.min(1, b.rise + dt * 0.38);
  b.kin += ((c.mark && !voice.told ? (b === app.fam?.body ? 0.42 : 0.24) : 0) - b.kin) * ease(dt, 1.5);
}
function die(b, dt) { // returns false once the ground has closed over it
  b.dead += dt; b.fall += (1 - b.fall) * ease(dt, 2.6); b.elev += (-0.3 - b.elev) * ease(dt, 2); b.alert *= 1 - ease(dt, 3); b.look *= 1 - ease(dt, 3); b.chew = 0; b.stride = 0; b.kin *= 1 - ease(dt, 0.5); b.grey = Math.min(0.55, b.dead * 0.12);
  if (!(b.lift > 0)) b.z += (Math.min(b.z, rim(b)) - b.z) * ease(dt, 3); b.vx *= 1 - ease(dt, 4); b.vz *= 1 - ease(dt, 4); b.sink = clamp((b.dead - 3.4) / 1.9, 0, 1) ** 2 * (b.p.rad * 2.6 + 0.6) * b.grow;
  if (b.lift > 0) { b.x += b.tx * dt; b.z = Math.min(-0.8, b.z + b.tz * dt); b.ty -= 17 * dt; b.lift = Math.max(0, b.lift + b.ty * dt); b.fall = 0.55; b.gait += dt * 1.7; b.stride = 1; b.dead = Math.min(b.dead, 1.5); b.y = h(b.x, b.z) + b.lift; b.grey = 0.3; b.tumble = Math.sin(Math.min(1.57, b.dead * 2 + b.lift * 0.12)) * (b.tx > 0 ? -1 : 1) * (0.5 + 0.5 * (b.seed % 1)); }
  else { if (b.tumble) b.tumble = Math.abs(b.tumble) < 0.02 ? 0 : b.tumble - b.tumble * ease(dt, 8); const g = h(b.x, b.z); if (b.swim > 0.3) b.y += (Math.max(g, b.y - 1) - b.y) * ease(dt, 0.8); else b.y += (g - b.y) * ease(dt, 10); }
  return b.dead < 5.4;
}

// ---------------------------------------------------------------- the dead, in the rock
// Some of the animals that die near the cut are kept in the rock, at the layer being laid down when they died.
const FS = 0.72; // fossils are drawn at 72 % of life size so that several layers fit in one view
function entomb(c) {
  if (c.grow < 0.9 || c.z < -15 || c.x < X_MIN + 3 || c.x > X_MAX - 3) return; const p = c.p, long = (p.half + p.tail * 0.5 + p.neck * 0.5) * FS + 0.35, tall = Math.min(4.5, p.leg + p.rad * 2 + p.neck * 0.45) * FS + 0.12;
  for (const f of fossils) if (Math.abs(f.x - c.x) < (long + f.long) * 0.86 && (land.layer - f.layer) / 22 < (tall + f.tall) * 0.5) return;
  const f = new Body(); f.reset(c); f.z = 0.02; f.dir = Math.cos(c.dir) > 0 ? 0 : Math.PI; f.grow = 1; f.stride = 0.35; f.gait = Math.random(); f.elev = 0.5; f.kind = 1; f.alpha = 0; f.long = long; f.tall = tall; f.layer = land.layer; f.kin = c.mark ? 1 : 0; f.live = null; fossils.push(f); if (fossils.length > 120) fossils.shift();
}
function drawFossils(dt) {
  for (let i = fossils.length - 1; i >= 0; i--) { const f = fossils[i], d = (land.layer - f.layer) / 22 + 0.18 + f.tall; if (d > 13) { fossils.splice(i, 1); continue; } f.alpha = Math.min(1, f.alpha + dt * 0.7); if (Math.abs(f.x - camera.position.x) > 30) continue;
    f.y = h(f.x, 0) - d; f.wet = d; if (!f.rows) { herd.put(f, dt, f.seed, -99, () => f.y, true); herd.freeze(f, FS); } else herd.put(f); }
}

// ---------------------------------------------------------------- one family
// Whoever is met first stands for a family (src/story.js says who belongs to it).
// The simulation only carries the mark from parent to young; it changes nothing about how they live.
app.adopt = (c) => {
  for (const o of world.all) o.mark = 0; for (const o of kindred(world, c)) o.mark = c.id; const K = world.all.filter((o) => o.mark);
  app.fam = { id: c.id, c, name: nameOf(c.id, world.seed), gen0: K.reduce((s, o) => s + o.gen, 0) / K.length, gens: 0, size: K.length, kin: K.length, gone: false, cause: '', body: bodies.get(c.id), album: [{ gen: 0, genes: Float32Array.from(c.genes) }], fore: world.ancestry(c.id).slice(1, 6).map((r) => ({ gen: r.gen - c.gen, genes: Float32Array.from(r.genes) })) };
};
function typical(K) { const m = new Float32Array(K[0].genes.length); for (const c of K) for (let i = 0; i < 15; i++) m[i] += c.genes[i] / K.length; let best = 1e9, to = K[0]; for (const c of K) { if (c.grow < 0.8 && K.length > 4) continue; let d = 0; for (let i = 0; i < 15; i++) d += (c.genes[i] - m[i]) ** 2; if (d < best) { best = d; to = c; } } return to; }
function family() { // called after every step of the simulation, so that the album misses nobody
  const f = app.fam; if (!f || f.gone) return; let n = 0, g = 0; for (const c of world.all) if (c.mark) { n++; g += c.gen; }
  f.kin = n; if (!n) { f.gone = true; f.goneAt = app.time; f.world = { ...world.env }; if (f.last) f.album.push({ gen: f.gens, genes: Float32Array.from(f.last.genes), last: true }); return; }
  const now = Math.floor(g / n - f.gen0 + 0.5); if (now > f.gens) { f.gens = now; const c = typical(world.all.filter((c) => c.mark)); f.album.push({ gen: now, genes: Float32Array.from(c.genes) }); }
}
function densest(list) { let bx = null, bs = 0; for (let x = X_MIN + 14; x <= X_MAX - 14; x += 3) { let s = 0; for (const c of list) { const d = (c.x - x) / 8; if (d * d < 4) s += c.grow * Math.exp(-d * d) * (1 + (c.z + 20) / 14); } s /= 1 + 0.10 * Math.abs(h(x + 9, 0) - h(x - 9, 0)); if (s > bs) { bs = s; bx = x; } } return bx; }

function settle() {
  const orphans = [], day = app.night < 0.98;
  for (const e of world.events) {
    if (e.type === 'death') { entomb(e.c); if (e.c.mark && app.fam) { app.fam.last = e.c; app.fam.cause = e.cause; } const b = bodies.get(e.c.id); if (b) { bodies.delete(e.c.id); b.cause = e.cause; orphans.push(b); } }
    else if (e.type === 'impact') { flash = 1; shake = 2.2; world.struck = true; wave = { t: 0, x: e.x, y: top(e.x, e.z), z: e.z }; slow = 1; sparks.blast(e.x, top(e.x, e.z), e.z); sound.boom(); }
  }
  world.events.length = 0; if (!day) { if (bodies.size) { bodies.clear(); dying = []; } return; }
  const f = app.fam; for (const b of orphans) { b.dead = 0; dying.push(b); if (b === app.look) app.look = null; if (f && b === f.body) { f.body = null; f.fate = b.cause; } }
  const fresh = !bodies.size; for (const c of world.all) if (!bodies.has(c.id)) { const b = born(c, fresh || app.time < 0.4); if (!fresh) { const m = bodies.get(c.momId); if (m) { notice(m, b, 3.5); notice(b, m, 3); } } }
  if (!wave) for (const b of orphans) for (const o of [...bodies.values()].filter((o) => o.live.line === b.live.line && Math.hypot(o.x - b.x, o.z - b.z) < 7).slice(0, 3)) notice(o, b, 3 + Math.random());
  if (f && !f.gone && !f.body) f.body = bodies.get(f.c.id) || null;
}

// ---------------------------------------------------------------- night: the generations go by
// Time only runs fast in the dark, when the living cannot be seen. What passes instead is the family itself: one real
// member of every generation, in order, walking along the edge of the land while its dead settle into the lit rock.
function figure(genes, x, face, alpha = 0) {
  const b = new Body(); b.reset({ genes, p: { pairs: 0 }, x, z: -0.35, y: 0, dir: face, grow: 1, mode: 'walk' }); b.pairs = b.p.pairs; b.live = null; b.kind = 2; b.alpha = alpha; b.grey = 0; b.elev = 0.7; b.wave = Math.random() * 9; b.pad = 0; b.vx = b.vz = 0; b.long = b.p.half + Math.max(b.p.tail, 0.3); b.front = b.p.half + b.p.neck * 0.7 + b.p.s * 0.5; b.nextBlink = 2 + Math.random() * 3; b.age = 0; figures.push(b); return b;
}
function march(dt, run) {
  const f = app.fam; if (f && run && app.lead && !app.ending) { app.lead = false; const back = f.album.slice(0, app.shown + 1).reverse(), line = [...back, ...f.fore].slice(0, 5); let x = stage.x + app.span * 0.12; for (const e of line) { const b = figure(e.genes, 0, Math.PI); x -= 0; b.x = x - b.long * 0; x = b.x - b.front - 0.9; const r = new Body(); r.reset({ genes: (line[line.indexOf(e) + 1] || e).genes, p: { pairs: 0 }, x: 0, z: 0, y: 0, dir: 0, grow: 1 }); x -= r.p.half + Math.max(r.p.tail, 0.3); figures.pop(); figures.unshift(b); if (x < stage.x - app.span * 0.5) break; } app.shown++; }
  if (f && run) { const last = figures.at(-1), next = f.album[app.shown]; if (next && !app.ending) { const x0 = stage.x + app.span * 0.30, b = last && !last.leaving ? last : null; const need = b ? b.x + b.long + 0.9 : -1e9; const room = new Body(); room.reset({ genes: next.genes, p: { pairs: 0 }, x: 0, z: 0, y: 0, dir: 0, grow: 1 }); if (need + room.p.half + room.p.neck * 0.7 + room.p.s * 0.5 < x0 || !b) { figure(next.genes, x0, Math.PI).gen = next.gen; app.shown++; } } }
  const pace = app.pace.to(run || !app.ending ? 2.7 : 0, 0.8, dt);
  for (let i = figures.length - 1; i >= 0; i--) { const b = figures[i]; b.age += dt;
    if (b.stand === undefined) { b.vx = -pace; b.x -= pace * dt; const edge = smooth(-app.span * 0.52, -app.span * 0.38, b.x - stage.x); b.alpha += ((run ? edge : 0) - b.alpha) * ease(dt, run ? 1.8 : 5); b.grey = clamp((stage.x + app.span * 0.2 - b.x) / app.span, 0, 1) * 0.8; if ((!run && b.alpha < 0.02) || b.x < stage.x - app.span * 0.6) { figures.splice(i, 1); continue; } }
    else { b.vx = 0; const on = b.age > b.stand ? 1 : 0; b.alpha += ((app.ending ? on * (1 - 0.90 * (b.dim || 0)) : 0) - b.alpha) * ease(dt, app.ending ? 1.6 : 5); const T = camera.position, dx = T.x - b.x, dz = T.z - b.z; b.look = clamp(wrap(Math.atan2(dz, dx) - b.dir), -1.3, 1.3) * smooth(b.stand + 0.6, b.stand + 1.8, b.age); b.alert = 1;
      if (app.fam?.gone) { const t = b.age - app.rowEnd; if (b.lastOne) { const k = smooth(0.4, 2.6, t); b.elev = mix(0.7, -0.75, k); b.look *= 1 - k; b.dim = smooth(1.8, 4.2, t); } else b.grey = smooth(0.6, 3.5, t) * 0.55; } if (!app.ending && b.alpha < 0.02) { figures.splice(i, 1); continue; } }
    b.nextBlink -= dt; if (b.nextBlink < 0) b.nextBlink = 2 + Math.random() * 4; b.blink = b.nextBlink < 0.14 ? 1 : 0; b.wave += dt * 1.6; const g = h(b.x, b.z), hip = b.p.leg * 0.93 + b.p.rad * 0.35, deep = smooth(hip * 0.7, hip * 1.3, world.env.sea - g), y = g + (Math.max(g, world.env.sea - b.p.rad * 0.2 - hip * 0.85) - g) * deep; b.swim += (deep - b.swim) * ease(dt, 3); b.y = b.placed ? b.y + (y - b.y) * ease(dt, 6) : y; b.placed = true; herd.put(b, dt, app.time, -99, h, true); }
}
// The driest, most level stretch of the edge near x.
function level(x, W, far) { let at = x, bs = 1e9; for (let c = X_MIN + 18; c <= X_MAX - 18; c += 2) { let s = Math.abs(c - x) * far; for (let i = -5; i <= 5; i++) { const y = h(c + i / 5 * W * 0.5, 0); s += Math.max(0, world.env.sea + 0.3 - y) * 3 + Math.abs(y - h(c, 0)) * 0.35; } if (s < bs) { bs = s; at = c; } } return at; }
const WIDE = 1.38; // the lens steps back for the closing picture
// The closing picture: the first of the family, some of those between, and the last, side by side.
function gather() {
  const A = app.fam.album, room = app.span * WIDE * 0.88; let pick = [], W = 0; const size = (e) => { const b = new Body(); b.reset({ genes: e.genes, p: { pairs: 0 }, x: 0, z: 0, y: 0, dir: 0, grow: 1 }); return b.p.half * 2 + b.p.neck * 0.7 + b.p.s * 0.5 + Math.max(b.p.tail, 0.3) * 0.8 + 0.7; };
  for (let n = Math.min(7, A.length); n >= 1; n--) { pick = Array.from({ length: n }, (_, i) => A[n === 1 ? 0 : Math.round(i * (A.length - 1) / (n - 1))]); W = pick.reduce((s, e) => s + size(e), 0); if (W < room) break; }
  for (const b of figures) if (b.stand === undefined) b.leaving = true; const at = level(app.cam.x, W, 0.12); app.cam.x = at; let x = at - W / 2; pick.forEach((e, i) => { const w = size(e), b = figure(e.genes, 0, 0.16); b.x = x + 0.7 / 2 + Math.max(b.p.tail, 0.3) * 0.8 + b.p.half; b.stand = 1.2 + i * 0.55; b.lastOne = i === pick.length - 1; x += w; }); app.rowEnd = 1.2 + pick.length * 0.55 + 1;
}
app.free = () => { app.ending = false; voice.free = true; app.lastEnd = app.time; voice.endBox.classList.remove('on'); voice.go('free'); if (app.fam?.gone) { app.fam = null; } };
function nightfall(dt) {
  const f = app.fam, dark = app.night >= 1; if (!app.ending && f && app.run && (f.gone || (broken(f) && app.nightT > 4) || f.gens - app.from >= (app.auto || RULES.night) || app.nightT > 13)) { app.stop = true; }
  if (!app.wantDeep) app.stop = app.stop && app.run; const ask = (app.wantDeep || app.auto > 0) && !app.stop && !stone && !(wave && wave.t < 5) && !app.ending;
  if (ask && !app.run) { app.run = true; app.lead = !figures.length; app.from = f ? f.gens : 0; if (f) f.dusk = f.kin; app.nightT = 0; app.shown = f ? f.album.length - 1 : 0; intro = null; app.look = null; app.was = voice.phase; app.counted = false; voice.go('night'); }
  if (app.run && dark && !app.counted) { app.counted = true; voice.nights++; }
  if (app.run && !ask) { app.run = false; app.auto = 0; const over = f && voice.phase !== 'free' && !voice.told && (f.gone || (f.gens >= RULES.span && dark)); if (over && voice.phase === 'night' && !voice.free) { app.ending = true; gather(); voice.go('end'); app.endT = 0; } else voice.go(voice.free ? 'free' : app.counted ? 'dawn' : app.was); app.cam.own = false; }
  // A family can also end in broad daylight. Give the moment its time, then let the night come and tell it.
  if (f?.gone && !app.ending && !app.run && !voice.told && !voice.free && app.time - f.goneAt > 4.5 && !(wave && wave.t < 7)) { app.ending = true; app.endT = 0; app.shown = f.album.length; gather(); voice.go('end'); for (const b of figures) b.age = -1.6; }
  if (voice.free && f?.gone && !app.run && app.time - f.goneAt > 5) app.fam = null;
  if (app.ending && dark && (app.endT += dt) > app.rowEnd + (f.gone ? 3.6 : 0.4) && !app.said) { app.said = true; voice.tellEnd(f, world); } if (!app.ending) app.said = false;
  // The light only returns once the last of the remembered has faded, so none of them is ever seen against the day.
  const up = app.run || app.ending || (app.night > 0.9 && figures.length > 0); app.night = clamp(app.night + dt * (up ? 1 / 1.5 : -1 / 2.4), 0, 1); app.deep = smooth(0.2, 1, app.night); app.stars += dt * (dark ? (app.ending ? 0.02 : 0.20) : 0.02); if (dark) app.nightT = (app.nightT || 0) + dt;
}

// ---------------------------------------------------------------- a stone from the sky
function blown(x, z) { for (const b of bodies.values()) { const d = Math.hypot(b.x - x, b.z - z); if (d < 13) { const s = 17 / (1 + d * 0.12); b.tx = (b.x - x) / (d + 0.4) * s; b.tz = (b.z - z) / (d + 0.4) * s * 0.5; b.ty = 7 + 60 / (d + 6); b.lift = 0.01; } } }
app.throwStone = (from, x, z) => { if (stone || app.night > 0.2) return; const r = hand.ray(from.sx, from.sy), o = r.o.clone().addScaledVector(r.d, 95); stone = { p: o, a: o.clone(), b: new THREE.Vector3(x, top(x, z), z), t: 0 }; sound.fall(); };
function fall(dt) {
  view.shade += (0 - view.shade) * ease(dt, stone ? 0 : 0.35); slow *= Math.exp(-dt * 0.9);
  if (wave) { sparks.smoulder(wave.x, h(wave.x, wave.z), wave.z, dt, wave.t); wave.t += dt; const s = hand.screen(wave.x, wave.y + 1, wave.z), k = Math.exp(-wave.t * 1.15), u = view.final.uniforms.uWave.value; u.set(s.x / view.w, 1 - s.y / view.h, wave.t * 0.62, k); U.uFire.value.set(wave.x, wave.y + 2 + wave.t * 2, wave.z, 60 * Math.exp(-wave.t * 1.6)); U.uBlast.value.set(wave.x, wave.z, wave.t * 17, Math.exp(-wave.t * 0.7)); if (wave.t > 9) { wave = null; u.w = 0; U.uFire.value.w = 0; U.uBlast.value.w = 0; } }
  if (!stone) return; stone.t += dt / 1.5; const k = Math.min(1, stone.t) ** 1.7, was = stone.p.clone(); stone.p.lerpVectors(stone.a, stone.b, k); sparks.trail(was, stone.p, dt); U.uFire.value.set(stone.p.x, stone.p.y, stone.p.z, 5 + 60 * k); view.shade = 0.75 * k;
  if (stone.t >= 1) { const { x, z } = stone.b; stone = null; world.impact(x, z); blown(x, z); world.all = world.all.filter((c) => c.alive); family(); }
}

// ---------------------------------------------------------------- the lens
function meet() { const c = choose(world, app.cam.x); return (c && bodies.get(c.id)) || null; }
function shoot(dt, cut) {
  const cam = app.cam, f = app.fam, dusk = smooth(0.1, 0.9, app.night); let x, y, z, lx, ly, lz, wf = 30, wb = 0, T = 1.3, clear = 0.01;
  if (app.time < 0.05 && !intro && !q.has('nointro')) { intro = meet(); if (intro) { app.adopt(intro.live); intro.kin = 0; notice(intro, 'you', 7); intro.S.dir.set(intro.dir = 2.2); intro.S.z.set(intro.z = Math.min(intro.z, rim(intro))); intro.S.y.set(intro.y = footing(intro, intro.live)); intro.S.look.set(intro.look = -0.85); intro.S.alert.set(intro.alert = 1); for (const o of bodies.values()) if (o !== intro && Math.hypot(o.x - intro.x, o.z - intro.z) < 9) notice(o, 'you', 3 + Math.random() * 4); } }
  if (!f && !intro && world.all.length && (app.time < 0.1 || (voice.phase === 'free' && app.night < 0.02))) { const c = [...world.all].filter((c) => c.grow > 0.9).sort((a, b) => Math.abs(a.x - cam.x) - Math.abs(b.x - cam.x))[0] || world.all[0]; app.adopt(c); if (voice.phase === 'free') voice.meet(app.fam); }
  if (intro && (app.time > 5.2 || (hand.held && app.time > 1) || app.run || !bodies.has(intro.live.id))) { app.leaving = 3; cam.x = intro.x; intro = null; }
  // where the family is; the visitor can pan away and keeps that until the next dawn
  if (f && !hand.dragging() && !cam.own && !intro) { if ((app.scan = (app.scan || 0) - dt) <= 0) { app.scan = 0.5; const fx = f.gone ? null : f.body && app.night < 0.5 ? f.body.x : densest(world.all.filter((c) => c.mark)), at = fx === null ? null : app.night > 0.05 && app.run ? level(cam.x, app.span * 0.8, 0.45) : fx; if (at !== null && Math.abs(at - cam.x) > (app.night > 0.9 ? 5 : 3.5)) app.seek = at; } if (app.seek !== undefined && !app.ending) cam.x += clamp(app.seek - cam.x, -1, 1) * Math.min(1, Math.abs(app.seek - cam.x)) * ease(dt, 1) * 2.2; }
  cam.x = clamp(cam.x, X_MIN + 14, X_MAX - 14); app.leaving = Math.max(0, (app.leaving || 0) - dt);
  if (intro) {
    const b = intro, s = b.p.s, hx = (intro.fx0 ??= b.hx ?? b.x), hy = (intro.fy0 ??= b.hy ?? b.y + 1), hz = (intro.fz0 ??= b.hz ?? b.z), d = 2.5 + 3.2 * s - Math.min(5, app.time) * 0.16; lx = hx + 0.35 * s; ly = hy - 0.12 * s; lz = hz; x = hx + 0.8 * s; y = Math.max(hy + 0.25, h(hx, Math.min(-0.1, hz + d)) + 0.7); z = hz + d; wf = 27; wb = 0.5; clear = 1.5; T = 0.9;
  } else {
    const wide = Math.max(1, 1.45 / Math.max(0.5, camera.aspect)), gy = lens.gy.to(Math.max(h(cam.x, -3), world.env.sea) - 1.2, 1.6, dt), d = (HOME.z - HOME.tz) / cam.zoom * Math.min(1.6, wide) * (1 - 0.10 * smooth(5, 12, app.time)) * (app.ending ? WIDE : 1); lx = cam.x + cam.px * 1.2 * (1 - dusk); ly = HOME.ty + gy * 0.8 - 1.0 * dusk; lz = HOME.tz; x = cam.x - cam.px * 1.6 * (1 - dusk); y = HOME.y + gy * 0.8 - cam.py * 0.8 * (1 - dusk); z = HOME.tz + d; T = app.leaving > 0 ? 1.9 : 1.1;
    const b = app.look; if (b && dusk < 0.05) { const s = b.p.s, tall = clamp((b.top || b.y + 1) - b.y, 0.8, 5), D = 9 + 4.2 * s + tall * 1.6; lx = b.x; ly = b.y + tall * 0.42; lz = b.z; x = b.x + cam.px * 1.5; z = b.z + D; y = Math.max(b.y + tall * 0.8 + 1.4 - cam.py, z < 0.5 ? h(x, z) + 0.9 : -99); if (z > 0) { const t0 = -b.z / (z - b.z); if (t0 > 0.05) y = Math.max(y, b.y + 0.25 + (h(b.x, 0) + 0.45 - b.y - 0.25) / t0); } y = Math.min(y, b.y + 8); wf = 27; wb = 0.26; clear = 1 + 0.95 * b.p.half; T = 1.2; }
  }
  const E = eye, go = (s, v, top) => (cut ? s.set(v) : s.to(v, T, dt, top)); camera.position.set(go(E.x, x, 13), go(E.y, y, 9), go(E.z, z, 13)); const L = [go(E.lx, lx, 13), go(E.ly, ly, 9), go(E.lz, lz, 13)];
  camera.fov = go(lens.fov, wf, 20); const F = lens.focus, near = intro || app.look; go(F, near ? Math.hypot(x - lx, y - ly, z - lz) : z - lz - 4, 30); go(lens.blur, wb, 1); go(lens.clear, clear, 4);
  if (shake > 0.01) { shake *= Math.exp(-dt * 2.2); const t = app.time * 30; camera.position.x += Math.sin(t) * shake * 0.14; camera.position.y += Math.sin(t * 1.31 + 1) * shake * 0.17; } camera.lookAt(L[0], L[1], L[2]); camera.updateMatrixWorld();
  U.uClear.value.set(L[0], L[1], L[2], lens.clear.x < 0.05 ? 0 : lens.clear.x); view.final.uniforms.uFocus.value.set(F.x, Math.max(0, lens.blur.x), 0, 0); view.shadowSpan = mix(27, 15, clamp(lens.blur.x / 0.34, 0, 1)); app.target = L;
  app.span = 2 * Math.tan(camera.fov * Math.PI / 360) * (camera.position.z + 1.5) * camera.aspect; if (app.night < 0.4) stage.set(camera.position.x); else stage.to(camera.position.x, 1.2, dt, 6);
}

const DAY = 0.5; // by day the simulation runs at half its own pace: these are heavy animals, and nobody should die in passing
const wideAt = (z) => Math.tan(camera.fov * Math.PI / 360) * camera.aspect * (camera.position.z - z) * 1.06 + Math.abs(app.target[0] - camera.position.x);
function update(dt, cut) {
  fall(dt); dt *= 1 - 0.72 * slow; // the instant of impact is stretched
  app.time += dt; U.uTime.value = app.time; nightfall(dt);
  const f = app.fam, dark = app.night >= 1, wait = f && app.shown < f.album.length - 2, speed = app.ending ? (app.night > 0.5 ? 0 : 1) : dark && app.run ? (f && broken(f) ? 0 : wait ? 5 : 26) : DAY; app.speed = speed; acc += dt * speed; const t0 = performance.now(); let n = 0;
  while (acc >= DT) { if (!dark) for (const c of world.all) { c.px = c.x; c.pz = c.z; } world.step(); for (const e of world.events) if (e.type === 'death' && e.c.mark && f) { f.last = e.c; f.cause = e.cause; } family(); acc -= DT; if (++n >= 40 || performance.now() - t0 > 7 || (dark && f && (f.gone || broken(f)))) { acc = Math.min(acc, DT * 0.99); break; } }
  world.haste = hand.held ? world.haste : 1; settle(); sparks.update(dt, world.env.gravity, h); hand.update(dt); climate(dt); land.sync(); const soft = dark ? 0.5 : ease(dt, 2); land.feed(world, soft); flora.sync(world.env.canopy, dark ? 0.3 : ease(dt, 6)); app.quiet = !!(stone || (wave && wave.t < 6)); land.sediment(dt * speed * 0.15, world.env, world.ash);
  shoot(dt, cut); herd.begin(); const cp = camera.position;
  if (app.night < 0.98) { spread(dt); for (const b of bodies.values()) { drive(b, dt); if (Math.abs(b.x - cp.x) < wideAt(b.z) + 3 + (b.p.half + b.p.neck + b.p.tail) * b.grow) herd.put(b, dt, app.time, world.env.sea, h, true); } dying = dying.filter((b) => { if (!die(b, dt)) return false; herd.put(b, dt, app.time, world.env.sea, h, true); return true; }); }
  land.tread(app.night < 0.98 ? [...bodies.values(), ...dying] : figures.filter((b) => b.alpha > 0.1), dt); flora.cull(cp.x, wideAt(-24)); drawFossils(dt); march(dt, app.run && dark); herd.end(); view.final.uniforms.uFlash.value = flash; flash *= Math.exp(-dt * 14 / (1 - 0.72 * slow)); voice.tell(world, dt, app); sound.update(dt, app, chop);
}
function step(dt) { update(dt); view.render(app.look && app.night < 0.1 ? app.target[0] : camera.position.x, intro || app.look ? app.target[2] : -8); }
// The story opens in a world that has already lived for a while. Whoever died in that time is in the rock from the start.
for (let i = 0; !ready(world, i) && (world.all.length || !i); i++) { world.step(); land.sediment(DT * 0.15, world.env, world.ash); for (const e of world.events) if (e.type === 'death') entomb(e.c); world.events.length = 0; } land.feed(world); for (const f of fossils) f.alpha = 1;
if (!world.all.length) { const u = new URL(location.href); u.searchParams.set('seed', world.seed + 1); location.replace(u.href); } // a world that died before anyone came
app.pace = new Spring(0); app.target = [app.cam.x, 0, 0]; app.span = 26; app.shown = 0;
const hand = app.hand = new Hand(app), quality = app.quality = new Quality(app, num('quality', 0)), clock = new Clock();
function frame(now) { requestAnimationFrame(frame); if (quality.skip()) return; const raw = (now - last) / 1000; last = now; if (!document.hidden && !app.manual) { if (!q.has('fixed')) quality.frame(raw * 1000); const t = performance.now(); step(clock.tick(raw)); app.cpu = performance.now() - t; } }
addEventListener('resize', () => view.resize());
// Settle every pose before anybody sees it, and draw each kind of thing once so that no shader is built in mid-story.
update(1 / 60, true); if (intro) intro.fx0 = intro.fy0 = intro.fz0 = undefined; for (let i = 0; i < 24; i++) { app.time = 0.06; update(1 / 60, true); } app.time = 0.06; voice.t = 0;
{ const B = herd.bones, S = sparks.mesh, b = B.visible, s = S.visible, n = B.geometry.instanceCount; B.visible = S.visible = true; B.geometry.instanceCount = 1; view.render(camera.position.x, -8); B.visible = b; S.visible = s; B.geometry.instanceCount = n; }
window.__ns = app; app.step = step;
requestAnimationFrame(frame);
