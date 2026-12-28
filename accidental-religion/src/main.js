import * as THREE from 'three';
import { buildWorld, clamp, mix, smooth } from './world.js';
import { Sim, S, P, RITES } from './sim.js';
import { U } from './render/common.js';
import { buildSky, buildTerrain, buildWater, buildHouses, buildTrees, buildCrops, buildProps } from './render/land.js';
import { People } from './render/people.js';
import { GodCursor, Monuments, Particles, Bolt, LightMap, Shaft, Loaves } from './render/things.js';
import { Post } from './render/post.js';
import { Sound } from './audio.js';

const q = new URLSearchParams(location.search), $ = (s) => document.querySelector(s), canvas = $('#c');
if (!document.createElement('canvas').getContext('webgl2')) { $('#line').textContent = 'This world needs WebGL 2, which this browser does not offer.'; $('#line').classList.add('on'); throw new Error('WebGL 2 unavailable'); }
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let lastFlash = -9;
const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
R.outputColorSpace = THREE.LinearSRGBColorSpace; R.autoClear = false; R.toneMapping = THREE.NoToneMapping; R.info.autoReset = false;

const world = buildWorld(7), sim = new Sim(world, { n: +(q.get('n') || 3000), seed: +(q.get('seed') || 1 + Math.floor(Math.random() * 9999)) });
sim.t = +(q.get('t') || 0.062);
// Half a minute of ordinary life first, so that the paths are already trodden when you arrive.
sim.wearRate = 0.9; const t0 = sim.t; for (let i = 0; i < 500; i++) { sim.step(1 / 20); sim.t = t0; } sim.wearRate = 0.05; sim.events.length = 0; sim.time = 0;
// The first shot is arranged: nobody blocks the lens, and a handful of people happen to stand where their faces can be seen.
if (!q.has('nointro')) {
  const spot = [[-36.6, 20.4], [-29.0, 20.8], [-39.6, 18.2], [-26.2, 18.0], [-33.6, 17.2], [-37.4, 16.0], [-30.6, 16.2], [-28.0, 14.4], [-35.0, 14.2], [-40.8, 14.4], [-24.4, 14.8], [-32.4, 13.0], [-38.2, 12.4], [-29.6, 11.6], [-35.8, 11.0], [-26.4, 11.4]]; let k = 0;
  for (let i = 0; i < sim.n; i++) { if (sim.hidden[i] || Math.abs(sim.x[i] + 33) > 15 || sim.z[i] < 8 || sim.z[i] > 36) continue; let x, z; const bare = Math.floor(sim.sense[i] * 4) !== 1; if (k < 7 ? bare && sim.sense[i] > 0.4 && sim.nameSeed[i] % 3 : k < spot.length) { [x, z] = spot[k++]; } else { x = -33 + (sim.sense[i] - 0.5) * 40; z = -9 + ((sim.nameSeed[i] % 997) / 997) * 15; } sim.x[i] = x; sim.z[i] = z; sim.y[i] = world.walkY(x, z); sim.head[i] = (sim.sense[i] - 0.5) * 1.6; sim.go(i, x, z, S.CHAT, 5); }
}

const scene = new THREE.Scene(); scene.matrixWorldAutoUpdate = true;
const cam = new THREE.PerspectiveCamera(30, 1, 2, 2600);
const land = buildTerrain(world), houses = buildHouses(world), trees = buildTrees(world), crops = buildCrops(world), props = buildProps(world);
const people = new People(sim), cursor = new GodCursor(), stones = new Monuments(sim), parts = new Particles(), bolt = new Bolt(), shaft = new Shaft(), loaves = new Loaves(), lights = new LightMap();
const casters = [houses.mesh, ...trees, props, people.mesh, cursor.mesh, stones.mesh, stones.ropes.mesh, stones.poles.mesh, loaves.mesh];
const everything = [buildSky(), land.mesh, buildWater(), crops.mesh, ...casters, shaft.mesh, parts.mesh, bolt.mesh];
scene.add(...everything); people.snapshot(sim);

const wearTex = new THREE.DataTexture(new Uint8Array(400 * 400), 400, 400, THREE.RedFormat); wearTex.minFilter = wearTex.magFilter = THREE.LinearFilter; wearTex.unpackAlignment = 1; U.uWear.value = wearTex; land.uni.uWear.value = wearTex;
const pushWear = () => { const d = wearTex.image.data, w = sim.wear; for (let i = 0; i < d.length; i++) d[i] = Math.min(255, w[i] * 255); wearTex.needsUpdate = true; }; pushWear();

// ---- shadows: one map fitted to what the camera is looking at
const sunCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 700); let shadowRT;
function makeShadow(size) { shadowRT?.dispose(); const d = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; shadowRT = new THREE.WebGLRenderTarget(size, size, { depthTexture: d, depthBuffer: true }); U.uShadowMap.value = d; }
function renderShadow() {
  const size = shadowRT.width, r = clamp(view.dist * 0.72, 26, 150), c = new THREE.Vector3(view.x, 3, view.z - view.dist * 0.12), D = U.uSunDir.value;
  sunCam.left = sunCam.bottom = -r; sunCam.right = sunCam.top = r; sunCam.up.set(0, 0, -1); sunCam.position.copy(c).addScaledVector(D, 320); sunCam.lookAt(c); sunCam.updateMatrixWorld();
  // Snap to texels so that shadows do not crawl while the camera moves.
  const tx = (2 * r) / size, o = c.clone().applyMatrix4(sunCam.matrixWorldInverse.copy(sunCam.matrixWorld).invert()); const w = new THREE.Vector3(0, 0, 0).applyMatrix4(sunCam.matrixWorldInverse); const sx = w.x % tx, sy = w.y % tx; sunCam.position.addScaledVector(new THREE.Vector3().setFromMatrixColumn(sunCam.matrixWorld, 0), sx).addScaledVector(new THREE.Vector3().setFromMatrixColumn(sunCam.matrixWorld, 1), sy);
  sunCam.updateMatrixWorld(); sunCam.updateProjectionMatrix(); U.uShadowMat.value.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse); U.uShadowTexel.value = tx;
  const vis = everything.map((m) => m.visible); everything.forEach((m) => { if (!casters.includes(m)) m.visible = false; }); casters.forEach((m) => { m.material = m.userData.depth; });
  U.uShadowMap.value = null; R.setRenderTarget(shadowRT); R.clear(); R.render(scene, sunCam); U.uShadowMap.value = shadowRT.depthTexture;
  everything.forEach((m, i) => { m.visible = vis[i]; }); casters.forEach((m) => { m.material = m.userData.lit; });
}

// ---- light of day
const KEY = [ // t, sun, skyTop, skyHorizon, glow, ambUp, ambDown, exposure
  [0.00, [2.6, 1.25, 0.55], [0.16, 0.24, 0.42], [0.86, 0.55, 0.38], [1.5, 0.7, 0.3], [0.30, 0.32, 0.42], [0.16, 0.12, 0.10], 1.05],
  [0.12, [5.0, 3.1, 1.55], [0.14, 0.27, 0.54], [0.86, 0.66, 0.46], [1.3, 0.75, 0.34], [0.30, 0.36, 0.50], [0.22, 0.18, 0.13], 1.0],
  [0.30, [5.2, 3.95, 2.6], [0.13, 0.29, 0.60], [0.70, 0.70, 0.66], [0.8, 0.55, 0.3], [0.32, 0.40, 0.54], [0.25, 0.20, 0.14], 0.96],
  [0.48, [4.9, 3.0, 1.5], [0.15, 0.26, 0.50], [0.88, 0.62, 0.40], [1.3, 0.7, 0.3], [0.34, 0.36, 0.46], [0.21, 0.15, 0.11], 1.0],
  [0.585, [3.3, 1.15, 0.36], [0.12, 0.15, 0.34], [0.92, 0.40, 0.20], [2.0, 0.6, 0.18], [0.22, 0.21, 0.33], [0.13, 0.09, 0.09], 1.08],
  [0.64, [0.0, 0.0, 0.0], [0.045, 0.065, 0.17], [0.42, 0.18, 0.17], [0.9, 0.25, 0.12], [0.105, 0.115, 0.215], [0.05, 0.045, 0.065], 1.25],
  [0.72, [0.23, 0.33, 0.56], [0.012, 0.022, 0.065], [0.045, 0.065, 0.13], [0.1, 0.12, 0.2], [0.048, 0.068, 0.14], [0.022, 0.026, 0.042], 1.4],
  [0.93, [0.23, 0.33, 0.56], [0.012, 0.022, 0.065], [0.055, 0.075, 0.14], [0.1, 0.12, 0.2], [0.048, 0.068, 0.14], [0.022, 0.026, 0.042], 1.4],
  [0.975, [0.0, 0.0, 0.0], [0.06, 0.09, 0.21], [0.46, 0.26, 0.24], [0.8, 0.35, 0.2], [0.13, 0.15, 0.25], [0.07, 0.06, 0.07], 1.2],
  [1.00, [2.6, 1.25, 0.55], [0.16, 0.24, 0.42], [0.86, 0.55, 0.38], [1.5, 0.7, 0.3], [0.30, 0.32, 0.42], [0.16, 0.12, 0.10], 1.05],
];
const SLOT = [null, U.uSunCol, U.uSkyTop, U.uSkyHor, U.uGlow, U.uAmbUp, U.uAmbDn]; let night = 0;
function daylight(t) {
  let i = 0; while (i < KEY.length - 2 && KEY[i + 1][0] < t) i++; const a = KEY[i], b = KEY[i + 1], f = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  for (let k = 1; k < 7; k++) SLOT[k].value.set(mix(a[k][0], b[k][0], f), mix(a[k][1], b[k][1], f), mix(a[k][2], b[k][2], f)); post.fin.uniforms.uExp.value = mix(a[7], b[7], f);
  if (t > 0.64 && t < 0.975) U.uSunDir.value.set(0.42, 0.74, -0.5).normalize(); else { const tt = t >= 0.975 ? t - 1 : t, an = clamp((tt + 0.05) / 0.70, 0.02, 0.98) * Math.PI; U.uSunDir.value.set(Math.cos(an), 0.09 + 0.37 * Math.sin(an), -0.52).normalize(); }
  night = smooth(0.57, 0.66, t) * (1 - smooth(0.95, 0.995, t)); U.uNight.value = night;
}

// ---- quality
const post = new Post(R); let W = 0, H = 0, level = +(q.get('q') || 3); const TIERS = [{ px: 0.62, ms: 0, sh: 1536 }, { px: 0.8, ms: 2, sh: 2048 }, { px: 1, ms: 4, sh: 3072 }, { px: 1.5, ms: 4, sh: 4096 }];
function resize() { const t = TIERS[level], dpr = Math.min(devicePixelRatio || 1, t.px), s = Math.min(1, Math.sqrt(3.2e6 / (innerWidth * innerHeight * dpr * dpr))) * dpr; W = Math.max(2, Math.round(innerWidth * s)); H = Math.max(2, Math.round(innerHeight * s)); R.setPixelRatio(1); R.setSize(W, H, false); post.resize(W, H, t.ms); if (shadowRT?.width !== t.sh) makeShadow(t.sh); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); const th = Math.tan(cam.fov * Math.PI / 360); post.ao.uniforms.uP.value.set(th * cam.aspect, th); }
addEventListener('resize', resize); resize();

// ---- camera
const HOME = { x: 5, z: -5, dist: 142, pitch: 0.44, y: 0 }, view = { x: -33, z: 4, dist: 37, pitch: 0.25, y: 0 }, want = { ...view }; let shake = 0, lastTouch = -99, intro = !q.has('nointro');
if (!intro) { Object.assign(want, HOME); Object.assign(view, HOME); }
if (q.has('view')) { const [x, z, d, p] = q.get('view').split(',').map(Number); Object.assign(want, { x, z, dist: d, pitch: p }); Object.assign(view, want); intro = false; }
let rise = 0, climb = 0, riotCam = -1, riotShown = -1, crisp = 0;
function clearView(p) {
  const fx = sim.x[friend], fz = sim.z[friend], fy = sim.y[friend] + 1.4, d = want.dist, dy = Math.sin(p) * d, dz = Math.cos(p) * d;
  for (const h of world.houses) { if (Math.abs(h.x - fx) > h.rad + 1 || h.z < fz - h.rad || h.z > fz + dz + h.rad) continue; const top = h.y + h.h * (h.floors === 2 ? 1.75 : 1) + h.w * 0.62, r = h.rad * 0.85; if (Math.abs(h.x - fx) > r) continue; for (const o of [-r, 0, r]) { const t = (h.z + o - fz) / dz; if (t > 0 && t <= 1.05 && fy + dy * t < top + 0.4) return false; } }
  return true;
}
function moveCam(dt, time) {
  if (friend >= 0 && sim.state[friend] === S.DEAD) { friend = -1; follow = false; }
  if (follow) { if (sim.hidden[friend]) { if (!indoors) say(`${sim.name(friend)} has gone indoors.`, { p: 1 }); indoors = true; } else { indoors = false; want.x = sim.x[friend]; want.z = sim.z[friend]; } }
  attention += ((follow && !indoors ? smooth(48, 30, view.dist) : 0) - attention) * Math.min(1, dt * 2.5); if (friend >= 0) U.uFriend.value.set(sim.x[friend], sim.z[friend], attention); else U.uFriend.value.z = attention;
  // A riot is worth looking at. Unless you are steering, go down there: their faces in front, your monument behind.
  const rv = sim.v.find((v) => v.riot > 0);
  if (rv && riotCam < 0 && riotShown !== rv.riotAt && !intro && !follow && !M.down && time - lastTouch > 2.5 && !sim.scorch.some((s) => sim.time - s.t < 1.4)) { riotCam = rv.id; riotShown = rv.riotAt; Object.assign(want, { x: rv.site.x, z: rv.site.z + 19, dist: 49, pitch: 0.09, y: 7.6 }); }
  else if (riotCam >= 0 && !sim.v[riotCam].riot) { riotCam = -1; Object.assign(want, HOME); }
  crisp += ((riotCam >= 0 ? 1 : 0) - crisp) * Math.min(1, dt * 1.5);
  if (intro && time > 5.5) { intro = false; Object.assign(want, HOME); }
  // At dusk, unless you are steering, lean over to see what they are standing in.
  if (!intro && time - lastTouch > 12 && Math.abs(want.dist - HOME.dist) < 1) want.pitch = sim.v.some((v) => v.assembly) && sim.t < 0.84 ? 0.64 : HOME.pitch;
  // Following somebody into an alley: climb until the roofs are out of the way.
  if (follow && frames % 6 === 0) { rise = 0; for (let p = 0; p < 1.0; p += 0.09) { if (clearView(want.pitch + p)) { rise = p; break; } rise = 0.95; } } else if (!follow) rise = 0;
  climb += (rise - climb) * (1 - Math.exp(-dt * 3));
  const wide = clamp(1.7 / cam.aspect, 1, 1.9), k = 1 - Math.exp(-dt * (time - lastTouch < 2 ? 7 : 1.1)); for (const a of ['x', 'z', 'dist', 'pitch', 'y']) view[a] += (want[a] - view[a]) * k;
  const d = view.dist * (view.dist > 90 ? wide : 1), y = 2.5 + smooth(60, 20, d) * 0.5 + view.y, s = shake * shake, j = (f) => Math.sin(time * f) * s; shake = Math.max(0, shake - dt * 1.5);
  cam.position.set(view.x + j(71) * 1.2, y + Math.sin(view.pitch + climb) * d + j(57), view.z + Math.cos(view.pitch + climb) * d + j(63) * 0.6); cam.position.y = Math.max(cam.position.y, world.heightFar(cam.position.x, cam.position.z) + 3); cam.lookAt(view.x + j(63) * 0.6, y, view.z); cam.updateMatrixWorld(); U.uCam.value.copy(cam.position);
}

// ---- the pointer
const M = { x: innerWidth * 0.5, y: innerHeight * 0.45, seen: false, down: false, t: 0, person: -1, moved: 0, mode: '', vx: 0, vy: 0, button: 0 };
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Vector3(), tip = new THREE.Vector3(), prevG = new THREE.Vector3(), gv = new THREE.Vector3(); let hover = -1, friend = -1, follow = false, indoors = false, attention = 0;
function aim(dt) {
  ndc.set((M.x / innerWidth) * 2 - 1, 1 - (M.y / innerHeight) * 2); ray.setFromCamera(ndc, cam); const o = ray.ray.origin, d = ray.ray.direction; let t = 2, hit = 900;
  for (let i = 0; i < 260 && t < 900; i++) { const h = o.y + d.y * t - world.heightFar(o.x + d.x * t, o.z + d.z * t); if (h < 0.03) { hit = t; break; } t += Math.max(0.05, h * 0.55); }
  ground.copy(o).addScaledVector(d, Math.min(hit, 420)); ground.x = clamp(ground.x, -185, 185); ground.z = clamp(ground.z, -185, 140);
  const lift = (1.4 + view.dist * 0.088) * (M.mode === 'lift' ? 1.25 : M.down ? 0.9 : 1); tip.copy(ground).addScaledVector(d, -Math.min(lift / Math.max(0.2, -d.y), hit * (M.mode === 'lift' ? mix(0.16, 0.5, smooth(20, 80, view.dist)) : 0.4)));
  if (dt > 0) gv.lerp(tmp.subVectors(ground, prevG).divideScalar(dt), Math.min(1, dt * 14)); prevG.copy(ground);
}
const tmp = new THREE.Vector3(), pv = new THREE.Vector3();
function pick(px) { let b = -1, bd = px * px; for (let i = 0; i < sim.n; i++) { if (sim.hidden[i] || sim.state[i] === S.DEAD) continue; if (Math.abs(sim.x[i] - ground.x) > 12 || Math.abs(sim.z[i] - ground.z) > 12) continue; pv.set(sim.x[i], sim.y[i] + 1.1, sim.z[i]).project(cam); const dx = (pv.x * 0.5 + 0.5) * innerWidth - M.x, dy = (0.5 - pv.y * 0.5) * innerHeight - M.y, d = dx * dx + dy * dy * 0.6; if (d < bd) { bd = d; b = i; } } return b; }

const snd = new Sound(), touches = new Map(); let pinch = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') { if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size >= 2) { twoFinger(); return; } }
  const dx = e.clientX - M.x, dy = e.clientY - M.y; if (!M.seen) { M.seen = true; } M.x = e.clientX; M.y = e.clientY; M.moved += Math.abs(dx) + Math.abs(dy);
  if (M.button === 2) { follow = false; const s = view.dist * 0.00062 * (900 / innerHeight); want.x = clamp(want.x - dx * s, -95, 105); want.z = clamp(want.z - dy * s * 1.5, -150, 70); view.x = want.x; view.z = want.z; touchCam(); }
});
const touchCam = () => { lastTouch = clock; intro = false; riotCam = -1; want.y = 0; };
function twoFinger() { const [a, b] = [...touches.values()], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1])]; if (pinch) { const s = view.dist * 0.0009; want.x = clamp(want.x - (c[0] - pinch[0]) * s, -95, 105); want.z = clamp(want.z - (c[1] - pinch[1]) * s * 1.5, -150, 70); want.dist = clamp(want.dist * (pinch[2] / c[2]), 16, HOME.dist); want.pitch = mix(0.25, HOME.pitch, smooth(15, 85, want.dist)); touchCam(); } pinch = c; }
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId); snd.start(); M.x = e.clientX; M.y = e.clientY; M.seen = true;
  if (e.pointerType === 'touch') { touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size === 2) { cancel(); pinch = null; twoFinger(); return; } if (touches.size > 2) return; }
  if (e.button === 2 || e.button === 1) { M.button = 2; return; } M.button = 0; M.down = true; M.t = 0; M.moved = 0; M.mode = ''; aim(0); M.person = pick(clamp(900 / view.dist, 11, 34));
});
function cancel() { if (M.mode === 'give') sim.stopGiving(); if (M.mode === 'lift') sim.release(0, 0); M.down = false; M.mode = ''; }
const up = (e) => {
  if (e.pointerType === 'touch') { touches.delete(e.pointerId); pinch = null; } if (M.button === 2) { M.button = 0; return; } if (!M.down) return;
  if (M.mode === 'give') sim.stopGiving(); else if (M.mode === 'lift') { sim.release(gv.x, gv.z); snd.yelp(-1); } else if (e.type === 'pointerup') smite(); M.down = false; M.mode = '';
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') M.seen = false; }); canvas.addEventListener('pointerenter', () => { M.seen = true; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); const f = Math.exp(clamp(e.deltaY, -160, 160) * 0.0016), d = clamp(want.dist * f, 16, HOME.dist), k = 1 - d / want.dist; if (k > 0) { want.x += (ground.x - want.x) * k; want.z += (ground.z - want.z) * k; } else { const b = clamp(-k, 0, 1) * 0.6; want.x += (HOME.x - want.x) * b; want.z += (HOME.z - want.z) * b; } if (d >= HOME.dist) { want.x = HOME.x; want.z = HOME.z; } want.dist = d; want.pitch = mix(0.25, HOME.pitch, smooth(15, 85, d));
  // Lean in on somebody and you stay with them, wherever their day goes.
  if (d < 34 && k > 0 && !follow) { const i = hover >= 0 ? hover : friend >= 0 && Math.hypot(sim.x[friend] - ground.x, sim.z[friend] - ground.z) < 9 ? friend : pick(130); if (i >= 0) { friend = i; follow = true; sim.notice(i); } } if (d > 46) follow = false; touchCam(); }, { passive: false });
const keys = new Set(); addEventListener('keydown', (e) => { if (e.key === ' ') e.preventDefault(); keys.add(e.key.toLowerCase()); if (e.key === 'm' && snd.out) snd.out.gain.value = snd.out.gain.value ? 0 : 0.42; }); addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { keys.clear(); cancel(); });

sim.god.look = new THREE.Vector3();
function smite() { sim.strike(ground.x, ground.z); }

// ---- words, as few as possible
const lineEl = $('#line'), hintEl = $('#hint'), whoEl = $('#who'), lines = []; let lineT = 0, hintI = 0, hintT = 0; const used = new Set();
// A caption is about something you can see, now. When it stops being true it goes, and nothing waits long to be said.
const say = (s, { p = 2, v = -1, ok = null } = {}) => {
  if (v >= 0 && (!inView(sim.v[v].x, sim.v[v].z) || view.dist < 100 && sim.nearest(view.x, view.z) !== v)) return;
  const l = { s, p, ok, c: clock, t: sim.time }; if (!cur || p >= cur.p) { cur = l; lineT = 4.4; lines.length = 0; fresh = 0.35; } else { lines.length = 0; lines.push(l); }
};
let cur = null, fresh = 0, high = false; const stale = (l) => clock - l.c > 5 || sim.time - l.t > 14 || (l.ok && !l.ok());
const inView = (x, z) => { const p = new THREE.Vector3(x, 3, z).project(cam); return p.z < 1 && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.1; };
const vn = (v) => sim.v[v].name, cap = (s) => s[0].toUpperCase() + s.slice(1);
function words(dt) {
  lineT -= dt; fresh -= dt; if (cur && (lineT <= 0 || stale(cur))) { cur = null; lineT = 0; } if (!cur && lines.length) { const l = lines.shift(); if (!stale(l) && lineT < -0.5) { cur = l; lineT = 4.4; } else if (!stale(l)) lines.unshift(l); }
  if (cur && fresh <= 0) { if (lineEl.textContent !== cur.s) lineEl.textContent = cur.s; } lineEl.classList.toggle('on', !!cur && fresh <= 0);
  const low = M.y > innerHeight * 0.66 && Math.abs(M.x - innerWidth / 2) < innerWidth * 0.34; if (low !== high && !(cur && fresh <= 0)) { high = low; lineEl.classList.toggle('high', high); hintEl.classList.toggle('high', high); }
  const H_ = [['strike', 'Click to be noticed'], ['gift', 'Hold to be kind'], ['lift', 'Drag somebody into the sky'], ['wheel', 'Scroll to look one of them in the eye'], ['space', 'Hold space to let time pass']]; if (view.dist < 60) used.add('wheel');
  hintT += dt; while (hintI < H_.length && used.has(H_[hintI][0])) { hintI++; hintT = 0; } const on = hintI < H_.length && clock > 9 && hintT > 5 && hintT < 12 && !cur && lineT < -0.9 && !M.down && !sim.v.some((v) => v.riot); if (on) hintEl.textContent = H_[hintI][1]; hintEl.classList.toggle('on', on); if (hintT > 34) { hintT = 0; }
}
let whoI = -1, whoN = 0;
function who() {
  const i = sim.god.held >= 0 ? sim.god.held : !M.down && !intro && riotCam < 0 ? (view.dist < 74 && hover >= 0 && !(follow && !indoors) ? hover : friend >= 0 && !sim.hidden[friend] ? friend : -1) : -1; whoEl.classList.toggle('on', i >= 0); const tag = i === friend && sim.god.held < 0; whoEl.classList.toggle('tag', tag); whoEl.classList.toggle('far', tag && view.dist >= 46); if (i < 0) { whoI = -1; return; }
  if (i !== whoI || whoN++ % 30 === 0) { const d = sim.describe(i), [b, it, sp, em] = whoEl.children; b.textContent = d.who; it.textContent = d.kin; sp.textContent = d.believe; em.textContent = d.heart; whoI = i; }
  let X = M.x + 66, Y = M.y + 26; if (tag) { pv.set(sim.x[i], sim.y[i] + 2.6 * sim.size[i], sim.z[i]).project(cam); if (Math.abs(pv.x) > 1 || Math.abs(pv.y) > 1) { whoEl.classList.remove('on'); return; } whoEl.style.textAlign = 'left'; whoEl.style.transform = `translate(${(pv.x * 0.5 + 0.5) * innerWidth}px, ${Math.max(190, (0.5 - pv.y * 0.5) * innerHeight)}px) translateY(-100%)`; return; }
  const left = X > innerWidth - 390; whoEl.style.transform = `translate(${left ? `calc(${X - 96}px - 100%)` : `${X + 30}px`}, ${clamp(Y, 10, innerHeight - 150)}px)`; whoEl.style.textAlign = left ? 'right' : 'left';
}

function events() {
  for (const e of sim.events) {
    const T = e.type;
    if (T === 'strike') {
      used.add('strike'); shake = calm ? 0 : 1; flash = calm || clock - lastFlash < 0.45 ? 0.25 : 1; if (flash === 1) lastFlash = clock; const y = world.walkY(e.x, e.z); bolt.fire(new THREE.Vector3(e.x + (Math.random() - 0.5) * 26, y + 85, e.z - 16), new THREE.Vector3(e.x, y, e.z)); boltAt.set(e.x, y, e.z); snd.thunder();
      for (let i = 0; i < 90; i++) { const a = Math.random() * 6.28, s = 3 + Math.random() * 15; parts.add(e.x, y + 0.4, e.z, Math.cos(a) * s, 4 + Math.random() * 13, Math.sin(a) * s, 0.5 + Math.random() * 0.9, 0.11 + Math.random() * 0.12, 0, 9, 4.6, 1.4, 1.4, 1, 24); }
      for (let i = 0; i < 44; i++) { const a = (i / 44) * 6.28, s = 9 + Math.random() * 7; parts.add(e.x + Math.cos(a), y + 0.3, e.z + Math.sin(a), Math.cos(a) * s, 0.7 + Math.random() * 1.6, Math.sin(a) * s, 1.8 + Math.random() * 1.2, 0.8, 1.7, 0.6, 0.5, 0.38, 0.42); }
      for (let i = 0; i < 12; i++) parts.add(e.x, y + 0.6, e.z, (Math.random() - 0.5) * 3, 3 + Math.random() * 5, (Math.random() - 0.5) * 3, 3.5, 1, 1.4, 0.1, 0.09, 0.09, 0.5);
      if (e.dead) { const i = e.names[0], k = sim.kin[i], kin = k !== i && !sim.hidden[k] && sim.state[k] === S.MOURN ? ` ${sim.name(k)}, who shared the house, is on the way.` : ''; if (e.names.includes(friend)) say(`That was ${sim.name(friend)}. You had been watching.`, { p: 6 }); else say(e.dead === 1 ? `That was ${sim.name(i)}.${kin}` : `That was ${e.names.slice(0, 3).map((j) => sim.name(j)).join(', ').replace(/, ([^,]*)$/, ' and $1')}${e.dead > 3 ? ` and ${e.dead - 3} more` : ''}.`, { p: 3 }); } else if (cur && cur.p < 4) cur = null;
    } else if (T === 'dawn') {
      // The only scoreboard: what they call you.
      const n = sim.v.filter((v) => v.doctrine >= 0), by = {}; for (const v of n) (by[sim.epithet(v)] ||= []).push(v.name);
      const parts_ = Object.entries(by).map(([k, l]) => `${l.join(' and ')} ${l.length > 1 ? 'call' : 'calls'} you ${k}`); if (parts_.length) say(`${parts_.join('. ')}.`, { p: 3 });
    } else if (T === 'gift') { used.add('gift'); { const v = sim.v[sim.nearest(e.x, e.z)]; if (Math.hypot(v.x - e.x, v.z - e.z) < 46) v.fed = true; } if (cur && cur.p < 4) cur = null; snd.bell(0); snd.bell(7); } else if (T === 'lift') { used.add('lift'); snd.yelp(); } else if (T === 'flung') snd.yelp(-1); else if (T === 'splat') { parts.dust(e.x, world.walkY(e.x, e.z), e.z, 18); snd.thud(); shake = Math.max(shake, 0.4); } else if (T === 'splash') { for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 4; parts.add(e.x, 0.6, e.z, Math.cos(a) * s, 4 + Math.random() * 6, Math.sin(a) * s, 0.9, 0.16, 0.2, 0.8, 0.9, 1, 0.8, 0, 16); } snd.hit('bandpass', 1500, 400, 0.6, 0.7); } else if (T === 'stone') { const i = e.i, dx = tip.x - sim.x[i], dy = tip.y - sim.y[i] - 1.5, dz = tip.z - sim.z[i], f = 0.75; parts.add(sim.x[i], sim.y[i] + 2, sim.z[i], dx / f, dy / f + 8 * f, dz / f, 1.5, 0.17, 0, 0.35, 0.33, 0.3, 2.2, 0, 16); } else if (T === 'prophet') { say(`${sim.name(e.i)} has been held by you, and will now tell everyone.`, { p: 4 }); snd.bell(12); } else if (T === 'doctrine') { const v = sim.v[e.v]; say(e.saw < 0.06 ? `Almost nobody in ${v.name} has ever seen you. ${v.name} now believes in ${sim.epithet(v)}.` : `${v.name} has begun to believe in ${sim.epithet(v)}.`, { p: 2, v: e.v, ok: () => v.doctrine === e.creed && !v.riot && !v.assembly }); snd.bell(3); } else if (T === 'reformation') { say(`${vn(e.v)} has changed its mind. It is now ${sim.epithet(sim.v[e.v])}.`, { p: 3, v: e.v }); snd.bell(-4); } else if (T === 'assembly') { const v = sim.v[e.v]; if (v.riteShare > 0.3 && !v.told) { v.told = 1; say(!v.fed ? `${v.name} prays by ${RITES[v.rite]}. No bread ever fell there. They heard it works.` : `Bread fell on ${v.name} while some of them were ${RITES[v.rite].replace('running on the spot', 'running')}. So now they pray by ${RITES[v.rite]}.`, { p: 3, v: e.v, ok: () => v.assembly }); } else if (!v.met) { v.met = 1; say(`${v.formed} people of ${v.name} are going to stand in the shape of their god.`, { p: 2, v: e.v, ok: () => v.assembly }); } } else if (T === 'monument') { say(`${vn(e.v)} has finished building you.`, { p: 2, v: e.v, ok: () => sim.v[e.v].mon.done && !sim.v[e.v].riot }); snd.bell(5); } else if (T === 'riot') { say(`${vn(e.v)} has had enough of you.`, { p: 5, v: e.v, ok: () => sim.v[e.v].riot > 0 }); snd.roar(); } else if (T === 'apostasy') say(`${vn(e.v)} has decided that you do not exist.`.replace(/^(.*) has/, `${e.count} people of $1 have`), { p: 5, v: e.v, ok: () => sim.v[e.v].doctrine < 0 });
    else if (T === 'sect') { const v = sim.v[e.v]; if (!v.toldSect) say(`${e.count} people of ${v.name} saw it differently. They believe in ${['the Pointer', 'the Hand', 'the One Who Waits'][e.creed]}.`, { p: 1, v: e.v, ok: () => { const y = v.sect.creed === e.creed && !v.riot; if (y) v.toldSect = 1; return y; } }); }
    else if (T === 'hurl') { const i = e.i, f = 0.95; parts.add(sim.x[i], sim.y[i] + 2, sim.z[i], (e.x - sim.x[i]) / f, (e.y - sim.y[i] - 2) / f + 8 * f, (e.z - sim.z[i]) / f, 1.0, 0.24, 0, 0.3, 0.28, 0.25, 2.8, 0, 16); } else if (T === 'feud') { if (!used.has('feud')) say(sim.v[0].doctrine === sim.v[1].doctrine ? 'Oum and Tesh believe in the same thing, and cannot agree on what it wants.' : 'Oum and Tesh have met at the bridge to discuss you.', { p: 3 }); used.add('feud'); } else if (T === 'pebble') { const i = e.i, j = e.j, f = 1.0, r = Math.random() - 0.5; parts.add(sim.x[i], sim.y[i] + 2, sim.z[i], (sim.x[j] - sim.x[i]) / f, 7.6 + r, (sim.z[j] - sim.z[i]) / f + r * 3, 1.1, 0.17, 0, 0.3, 0.28, 0.25, 2.6, 0, 16); } else if (T === 'topple' || T === 'blast') { const n = T === 'blast' ? e.lost : e.count; if (n) if (T === 'topple' && e.why === 'riot') { stones.fell(e.v, n); const v = sim.v[e.v]; for (let k = 0; k < 40; k++) parts.dust(v.site.x + (Math.random() - 0.5) * 16, world.height(v.site.x, v.site.z), v.site.z + Math.random() * 12, 1); } else stones.burst(e.v, T === 'blast' ? e.from : 0, n, T === 'blast' ? 26 : 7); shake = Math.max(shake, 0.6); snd.thud(); snd.thud(); if (T === 'blast') say(`You have struck your own temple. ${vn(e.v)} is trying to work out why.`, { p: 4, v: e.v }); }
  }
  sim.events.length = 0;
}

// ---- frame
let clock = 0, last = 0, acc = 0, flash = 0, wearT = 0, press = 0, frames = 0; const boltAt = new THREE.Vector3(), DT = 1 / 30, perf = { cpu: 0, list: [] }, manual = q.has('manual');
function splats(time) {
  const L = lights, n = night, fl = (s) => 0.86 + 0.14 * Math.sin(time * 9 + s) * Math.sin(time * 5.3 + s * 2); L.begin();
  if (n > 0.02) for (const v of sim.v) for (const f of v.fires) { const k = n * fl(f.x); L.add(f.x, f.z, 19, 3.6 * k, 1.35 * k, 0.32 * k); }
  if (n > 0.02) for (const h of world.houses) if (h.seed < 0.8 && !(h.char > 0.5)) L.add(h.doorX, h.doorZ, 6.5, 0.55 * n, 0.24 * n, 0.07 * n);
  for (const v of sim.v) if (v.effigy) { const a = sim.time - v.riotAt, k = clamp((a - 10.5) / 2, 0, 1) * clamp((25 - a) / 5, 0, 1) * fl(v.x); if (k > 0) L.add(v.site.x, v.site.z + 3, 30, 6 * k, 2 * k, 0.4 * k); }
  for (const h of world.houses) if (h.burn > 0) { const k = Math.min(1, h.burn * 0.3) * fl(h.id); L.add(h.x, h.z, 26, 5 * k, 1.6 * k, 0.3 * k); }
  for (let i = 0; i < people.nt; i++) { const o = i * 4, k = people.torches[o + 2] * (0.06 + 0.94 * n) * fl(i * 1.7); const s = people.torches[o + 3]; L.add(people.torches[o], people.torches[o + 1], 5.2 * s, 0.30 * k * s, 0.125 * k * s, 0.034 * k * s); }
  if (M.seen) { const g = 0.20 + n * 0.55 + press * 0.5; const c = sim.god.giving ? [2.6, 1.7, 0.55] : [1.0, 0.92, 0.72]; L.add(ground.x, ground.z, sim.god.giving ? 17 : 12, c[0] * g * 1.7, c[1] * g * 1.7, c[2] * g * 1.7); }
  if (flash > 0.02) L.add(boltAt.x, boltAt.z, 60, 9 * flash, 11 * flash, 16 * flash); L.render(R);
}
function ambientFx(dt) {
  const r = Math.random; for (const v of sim.v) for (const f of v.fires) if (night > 0.15 && r() < dt * 34) { parts.add(f.x + (r() - 0.5) * 0.9, f.y + 0.5, f.z + (r() - 0.5) * 0.9, (r() - 0.5) * 0.7, 2.4 + r() * 2, (r() - 0.5) * 0.7, 0.5 + r() * 0.5, 0.55, -0.3, 5, 1.6, 0.3, 0.9, 1); if (r() < 0.12) parts.add(f.x, f.y + 1, f.z, (r() - 0.5) * 1.5, 3.5 + r() * 3, (r() - 0.5) * 1.5, 2.4, 0.06, 0, 9, 3.4, 0.7, 1.5, 1, -0.5); }
  for (let k = 0; k < 2; k++) if (r() < dt * 24) { const h = world.houses[(r() * world.houses.length) | 0]; if (h.kind > 0.25) parts.add(h.x, h.y + h.h * (h.floors === 2 ? 1.75 : 1) + h.w * 0.9, h.z, 0.8, 1.1, 0.1, 6, 0.35, 0.42, 0.62, 0.62, 0.64, 0.15); }
  for (const h of world.houses) if (h.burn > 0) for (let k = 0; k < 3; k++) if (r() < dt * 40) { const x = h.x + (r() - 0.5) * h.w, z = h.z + (r() - 0.5) * h.l, y = h.y + h.h * (0.7 + r() * 0.9); parts.add(x, y, z, (r() - 0.5), 3 + r() * 3, (r() - 0.5), 0.7 + r() * 0.5, 1.1, -0.5, 6, 1.7, 0.25, 0.85, 1); if (r() < 0.35) parts.add(x, y + 2, z, 1.2, 3 + r() * 2, 0.2, 5, 1, 1.1, 0.07, 0.06, 0.06, 0.5); }
  for (const v of sim.v) if (v.effigy) { const a = sim.time - v.riotAt, up = clamp((a - 10) / 6, 0, 1), k = clamp((25 - a) / 5, 0, 1); if (up > 0 && k > 0) for (let j = 0; j < 5; j++) if (r() < dt * 30 * k) { const x = v.site.x + (r() - 0.5) * 6.5, y = v.effigy.blocks[0].y + r() * 10 * up, z = v.site.z + 1.4; parts.add(x, y, z, (r() - 0.5) * 1.2, 3.5 + r() * 4, r(), 0.6 + r() * 0.5, 1.2, -0.7, 5, 1.5, 0.22, 0.8, 1); if (r() < 0.25) parts.add(x, y + 4, z, 1, 4 + r() * 2, 0.2, 5, 1.1, 1.2, 0.07, 0.06, 0.06, 0.45); if (r() < 0.3) parts.add(x, y, z, (r() - 0.5) * 4, 6 + r() * 5, r() * 3, 2, 0.07, 0, 9, 3.4, 0.7, 1.5, 1, 1); } }
  if (sim.god.giving) for (let k = 0; k < 6; k++) if (r() < dt * 60) { const a = r() * 6.28, d = Math.sqrt(r()) * 4; parts.add(tip.x + Math.cos(a) * d * 0.4, tip.y, tip.z + Math.sin(a) * d * 0.4, Math.cos(a) * d * 0.5, -1, Math.sin(a) * d * 0.5, 1.1, 0.10 + r() * 0.08, 0, 5, 3.0, 0.8, 1.2, 1, 9); }
}
function frame(dt) {
  const c0 = performance.now(); clock += dt; frames++; const g = sim.god; press += ((M.down ? 1 : 0) - press) * Math.min(1, dt * 12); flash *= Math.exp(-dt * 5.2); if (flash < 0.004) flash = 0;
  const ks = view.dist * 0.75 * dt, kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0), kz = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0); if (kx || kz) { follow = false; want.x = clamp(want.x + kx * ks, -95, 105); want.z = clamp(want.z + kz * ks, -150, 70); touchCam(); }
  moveCam(dt, clock); aim(dt); if (frames % 3 === 0 && g.held < 0) hover = M.seen ? pick(clamp(900 / view.dist, 11, 34)) : -1;
  if (M.down) { M.t += dt; if (!M.mode) { if (M.person >= 0 && M.moved > 7) { if (sim.grab(M.person)) M.mode = 'lift'; else M.person = -1; } else if (M.t > 0.26) M.mode = 'give'; } }
  hoverT = clamp(hoverT + (hover >= 0 && view.dist < 60 && !intro && g.speed < 9 ? dt : -dt * 0.7), 0, 0.5); if (hoverT > 0.42) g.hover = true; else if (hoverT < 0.05) g.hover = false; const fastT = keys.has(' '); if (fastT) used.add('space'); warp += ((fastT ? 9 : sim.t > 0.86 && sim.t < 0.995 ? 3 : 1) - warp) * Math.min(1, dt * 5); const night_ = warp; acc += Math.min(dt, 0.1) * night_; let n = 0;
  while (acc >= DT && n++ < 10) { people.snapshot(sim); g.near = view.dist < 27; g.watching = riotCam >= 0; g.look.copy(tip).lerp(cam.position, g.watching ? 1 : view.dist < 60 ? 0.5 : 0); g.ex = cam.position.x; g.ez = cam.position.z; g.friend = follow ? friend : -1; sim.setGod(ground.x, ground.z, M.seen, DT); if (M.mode === 'give') sim.give(ground.x, ground.z, DT); if (M.mode === 'lift') sim.carry(tip.x, tip.y - 0.1, tip.z); sim.step(DT); acc -= DT; } if (n >= 10) acc = 0; events();
  daylight(sim.t); U.uTime.value = clock; U.uFlash.value = flash * 0.55; people.update(sim, clock, dt, acc / DT, night, hover, { x: view.x, z: view.z, dist: view.dist, cx: cam.position.x, cz: cam.position.z, friend, follow: follow && !indoors ? friend : -1, lx: g.near ? cam.position.x : g.look.x, ly: g.near ? cam.position.y : g.look.y, lz: g.near ? cam.position.z : g.look.z, clear: (view.dist * (riotCam >= 0 || intro ? 0.36 : mix(0.76, 0.52, smooth(26, 50, view.dist)))) ** 2 }); if (g.held >= 0) { const k = people.map[g.held]; if (k >= 0) people.A.setXYZ(k, tip.x, tip.y - 0.1, tip.z); }
  const sc = Math.max(view.dist * 0.0052, cam.position.distanceTo(tip) * 0.0064) * (M.seen ? 1 : 0.001); vRight.setFromMatrixColumn(cam.matrixWorld, 0); cursor.update(tip, sc, g.shape, cam, Math.min(dt, 0.033), clock, gv.dot(vRight) * 60 / view.dist, press, 1 - night); cursor.mesh.visible = M.seen;
  stones.update(dt, night, parts); loaves.update(sim); ambientFx(dt); parts.update(dt); bolt.update(dt); shaft.update(sim.god.giving, ground, dt); wearT += dt; if (wearT > 1.5) { wearT = 0; pushWear(); }
  const ht = houses.tex.image.data; for (const h of world.houses) { ht[h.id * 4] = clamp(h.burn * 0.3, 0, 1); ht[h.id * 4 + 1] = clamp(h.char || 0, 0, 1); } houses.tex.needsUpdate = true;
  land.uni.uScorch.value.forEach((v, i) => { const s = sim.scorch[i]; if (s) v.set(s.x, s.z, Math.exp(-(sim.time - s.t) * 0.5), clamp(1 - (sim.time - s.t) / 500, 0, 1)); else v.w = 0; }); crops.uGod.value.set(ground.x, ground.z, M.seen ? 0.5 + press * 0.5 : 0, 0);
  words(dt); if (frames % 2 === 0) who(); if (frames % 20 === 0) { let near = 0, rite = 0, fear = 0; for (let i = 0; i < sim.n; i += 3) if (Math.abs(sim.x[i] - view.x) < 40 && Math.abs(sim.z[i] - view.z) < 40 && !sim.hidden[i]) { near++; if (sim.state[i] === S.RITE) rite++; if (sim.state[i] === S.FLEE) fear++; } snd.update(near * 40 / view.dist, Math.min(1, rite / 120), Math.min(1, fear / 60)); }
  R.info.reset(); scene.updateMatrixWorld(); renderShadow(); splats(clock); post.pre.uniforms.uFocus.value.set(focalDepth(dt), Math.min(0.36, view.dist * (intro ? 0.0062 : 0.0095)) * (1 - 0.72 * crisp)); post.fin.uniforms.uTime.value = clock % 10; post.fin.uniforms.uFade.value = mix(0.45, 1, smooth(0, 0.3, clock));
  R.setRenderTarget(post.main); R.clear(); R.render(scene, cam); post.render(); perf.cpu = performance.now() - c0;
}
function focalDepth(dt) {
  if (intro) tmp.set(view.x, 3, 17.5);
  if (intro) { focus.lerp(tmp, Math.min(1, dt * 6)); return Math.max(8, tmp.copy(focus).sub(cam.position).dot(cam.getWorldDirection(pv))); }
  if (riotCam >= 0) { focus.lerp(tmp.set(view.x, 4, view.z + 4), Math.min(1, dt * 3)); return Math.max(8, tmp.copy(focus).sub(cam.position).dot(cam.getWorldDirection(pv))); }
  const g = sim.god, i = g.held, k = view.dist < 70 ? smooth(view.dist * 0.75, view.dist * 0.3, Math.hypot(ground.x - view.x, ground.z - view.z)) : 0.5; if (i >= 0) tmp.copy(tip); else if (view.dist < 60 && (follow || hover >= 0)) { const j = follow ? friend : hover; tmp.set(sim.x[j], sim.y[j] + 1.4, sim.z[j]); } else tmp.set(mix(view.x, ground.x, k), 2.5, mix(view.z, ground.z, k));
  focus.lerp(tmp, Math.min(1, dt * 5)); return Math.max(8, tmp.copy(focus).sub(cam.position).dot(cam.getWorldDirection(pv)));
}
const vRight = new THREE.Vector3(), focus = new THREE.Vector3(view.x, 2, view.z); let hoverT = 0, warp = 1, slow = 0, fast = 0, raised = -99, locked = false;
function loop(now) {
  requestAnimationFrame(loop); if (document.hidden) { last = now; return; } const ms = now - last, dt = Math.min(0.05, ms / 1000 || 0.016); last = now; perf.list.push(ms); if (perf.list.length > 240) perf.list.shift(); frame(dt);
  if (!q.has('q')) { slow = ms > 21 ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 70 && level > 0 && clock > 4) { if (clock - raised < 12) locked = true; level--; slow = fast = 0; resize(); }
    // A busy moment on somebody's laptop should not cost them the picture for good.
    fast = ms < 18.5 ? fast + 1 : Math.max(0, fast - 6); if (fast > 1200 && level < 3 && !locked) { level++; fast = 0; raised = clock; resize(); } }
}
window.__god = { hold: touchCam, sim, view, want, perf, M, R, world, parts, stones, post, frame, get level() { return level; }, get friend() { return friend; }, get attention() { return attention; }, get caption() { return cur?.s; }, set friend(i) { friend = i; follow = true; }, get night() { return night; }, get ground() { return ground; }, project: (x, y, z) => { const p = new THREE.Vector3(x, y, z).project(cam); return [(p.x * 0.5 + 0.5) * innerWidth, (0.5 - p.y * 0.5) * innerHeight]; } };
if (!manual) requestAnimationFrame((n) => { last = n; loop(n); });
