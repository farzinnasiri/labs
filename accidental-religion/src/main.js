import * as THREE from 'three';
import { buildWorld, clamp, mix, smooth, CHUTE } from './world.js';
import { Sim, S, P, RITES, RITE_POSE } from './sim.js';
import { U } from './render/common.js';
import { buildSky, buildTerrain, buildWater, buildHouses, buildTrees, buildCrops, buildProps } from './render/land.js';
import { People } from './render/people.js';
import { GodCursor, Monuments, Particles, Bolt, LightMap, Shaft, Loaves, Birds, Rock } from './render/things.js';
import { Post } from './render/post.js';
import { Sound } from './audio.js';
import { Story } from './story.js';
import { Sight, post_, house } from './sight.js';

const q = new URLSearchParams(location.search), $ = (s) => document.querySelector(s), canvas = $('#c');
if (!document.createElement('canvas').getContext('webgl2')) { $('#line').textContent = 'This world needs WebGL 2, which this browser does not offer.'; $('#line').classList.add('on'); throw new Error('WebGL 2 unavailable'); }
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let lastFlash = -9;
const R = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
R.outputColorSpace = THREE.LinearSRGBColorSpace; R.autoClear = false; R.toneMapping = THREE.NoToneMapping; R.info.autoReset = false;

const world = buildWorld(7), sim = new Sim(world, { n: +(q.get('n') || 3000), seed: +(q.get('seed') || 1 + Math.floor(Math.random() * 9999)) });
const direct = q.has('nointro') || q.has('t');
sim.t = +(q.get('t') || (direct ? 0.062 : 0.588));
// Half a minute of ordinary life first, so that the paths are already trodden when you arrive.
sim.wearRate = 0.9; const t0 = sim.t; for (let i = 0; i < 500; i++) { sim.step(1 / 20); sim.t = t0; } sim.wearRate = 0.05; sim.events.length = 0; sim.time = 0;
const stage3 = new THREE.Scene(); stage3.matrixWorldAutoUpdate = true;
const cam = new THREE.PerspectiveCamera(30, 1, 2, 2600);
const land = buildTerrain(world), houses = buildHouses(world), trees = buildTrees(world), crops = buildCrops(world), props = buildProps(world);
const people = new People(sim), cursor = new GodCursor(), stones = new Monuments(sim), parts = new Particles(), bolt = new Bolt(), shaft = new Shaft(), loaves = new Loaves(), birds = new Birds(), lights = new LightMap(), rock = new Rock(CHUTE.slice(0, 2), CHUTE.slice(2), world.heightFar); U.uTrail.value.set(...CHUTE);
const casters = [houses.mesh, ...trees, props, people.mesh, stones.mesh, stones.ropes.mesh, stones.poles.mesh, loaves.mesh, rock.mesh, rock.rubble];
const everything = [buildSky(), land.mesh, buildWater(), crops.mesh, ...casters, cursor.mesh, birds.mesh, shaft.mesh, parts.mesh, bolt.mesh];
stage3.add(...everything); people.snapshot(sim);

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
  U.uShadowMap.value = null; R.setRenderTarget(shadowRT); R.clear(); R.render(stage3, sunCam); U.uShadowMap.value = shadowRT.depthTexture;
  everything.forEach((m, i) => { m.visible = vis[i]; }); casters.forEach((m) => { m.material = m.userData.lit; });
}

// ---- light of day
const KEY = [ // t, sun, skyTop, skyHorizon, glow, ambUp, ambDown, exposure
  [0.00, [2.6, 1.25, 0.55], [0.16, 0.24, 0.42], [0.86, 0.55, 0.38], [1.5, 0.7, 0.3], [0.30, 0.32, 0.42], [0.16, 0.12, 0.10], 1.05],
  [0.12, [5.0, 3.1, 1.55], [0.14, 0.27, 0.54], [0.80, 0.56, 0.42], [1.5, 0.75, 0.30], [0.20, 0.28, 0.46], [0.17, 0.13, 0.09], 1.08],
  [0.30, [5.6, 4.2, 2.7], [0.075, 0.21, 0.52], [0.52, 0.62, 0.72], [0.9, 0.6, 0.3], [0.20, 0.29, 0.46], [0.19, 0.16, 0.11], 1.02],
  [0.48, [4.9, 3.0, 1.5], [0.15, 0.26, 0.50], [0.88, 0.62, 0.40], [1.3, 0.7, 0.3], [0.34, 0.36, 0.46], [0.21, 0.15, 0.11], 1.0],
  [0.585, [3.3, 1.15, 0.36], [0.12, 0.15, 0.34], [0.92, 0.40, 0.20], [2.0, 0.6, 0.18], [0.22, 0.21, 0.33], [0.13, 0.09, 0.09], 1.08],
  [0.622, [0.35, 0.10, 0.03], [0.040, 0.060, 0.20], [0.66, 0.27, 0.17], [2.3, 0.62, 0.18], [0.17, 0.22, 0.43], [0.075, 0.060, 0.095], 1.22],
  [0.640, [0.0, 0.0, 0.0], [0.026, 0.045, 0.165], [0.44, 0.17, 0.15], [2.0, 0.50, 0.16], [0.17, 0.23, 0.46], [0.075, 0.064, 0.105], 1.28],
  [0.662, [0.0, 0.0, 0.0], [0.018, 0.034, 0.125], [0.21, 0.095, 0.13], [1.1, 0.27, 0.13], [0.125, 0.17, 0.36], [0.055, 0.050, 0.086], 1.33],
  [0.690, [0.20, 0.30, 0.56], [0.012, 0.022, 0.065], [0.045, 0.065, 0.13], [0.1, 0.12, 0.2], [0.048, 0.068, 0.14], [0.022, 0.026, 0.042], 1.4],
  [0.93, [0.23, 0.33, 0.56], [0.012, 0.022, 0.065], [0.055, 0.075, 0.14], [0.1, 0.12, 0.2], [0.048, 0.068, 0.14], [0.022, 0.026, 0.042], 1.4],
  [0.975, [0.0, 0.0, 0.0], [0.06, 0.09, 0.21], [0.46, 0.26, 0.24], [0.8, 0.35, 0.2], [0.13, 0.15, 0.25], [0.07, 0.06, 0.07], 1.2],
  [1.00, [2.6, 1.25, 0.55], [0.16, 0.24, 0.42], [0.86, 0.55, 0.38], [1.5, 0.7, 0.3], [0.30, 0.32, 0.42], [0.16, 0.12, 0.10], 1.05],
];
const SLOT = [null, U.uSunCol, U.uSkyTop, U.uSkyHor, U.uGlow, U.uAmbUp, U.uAmbDn]; let night = 0;
function daylight(t) {
  let i = 0; while (i < KEY.length - 2 && KEY[i + 1][0] < t) i++; const a = KEY[i], b = KEY[i + 1], f = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
  for (let k = 1; k < 7; k++) SLOT[k].value.set(mix(a[k][0], b[k][0], f), mix(a[k][1], b[k][1], f), mix(a[k][2], b[k][2], f)); post.fin.uniforms.uExp.value = mix(a[7], b[7], f);
  if (t > 0.662 && t < 0.975) U.uSunDir.value.set(0.42, 0.74, -0.5).normalize(); else { const tt = t >= 0.975 ? t - 1 : t, an = clamp((tt + 0.05) / 0.70, 0.02, 0.98) * Math.PI; const low = smooth(0.44, 0.58, t); U.uSunDir.value.set(mix(Math.cos(an), 0.10, low), mix(0.09 + 0.37 * Math.sin(an), 0.115 - 0.09 * smooth(0.57, 0.64, t), low), -0.52 - 0.5 * low).normalize(); }
  night = smooth(0.57, 0.66, t) * (1 - smooth(0.95, 0.995, t)); U.uNight.value = night;
}

// ---- quality
const post = new Post(R); let W = 0, H = 0, top_ = devicePixelRatio > 1.25 ? 2 : 3, level = +(q.get('q') || top_); /* dense screens start, and stay, one step lower: smooth beats sharp */ const TIERS = [{ px: 0.62, ms: 0, sh: 1536 }, { px: 0.8, ms: 2, sh: 2048 }, { px: 1, ms: 4, sh: 3072 }, { px: 1.5, ms: 4, sh: 4096 }];
function resize() { post.vol = post.vols[level]; const t = TIERS[level], dpr = Math.min(devicePixelRatio || 1, t.px), s = Math.min(1, Math.sqrt(2.1e6 / (innerWidth * innerHeight * dpr * dpr))) * dpr; W = Math.max(2, Math.round(innerWidth * s)); H = Math.max(2, Math.round(innerHeight * s)); R.setPixelRatio(1); R.setSize(W, H, false); post.resize(W, H, t.ms); if (shadowRT?.width !== t.sh) makeShadow(t.sh); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); const th = Math.tan(cam.fov * Math.PI / 360); post.ao.uniforms.uP.value.set(th * cam.aspect, th); }
addEventListener('resize', resize); addEventListener('visibilitychange', () => snd.pause(document.hidden)); resize();

// ---- camera
const HOME = { x: 4, z: 6, dist: 116, pitch: 0.62, y: 0, fov: 40 }, view = { ...HOME }, want = { ...HOME }, vel = { x: 0, z: 0, dist: 0, pitch: 0, y: 0, fov: 0 }; let shake = 0, lastTouch = -99, intro = !direct, pull = 1, dark = 0, darkTo = 0;
if (q.has('view')) { const [x, z, d, p, f] = q.get('view').split(',').map(Number); Object.assign(want, { x, z, dist: d, pitch: p, fov: f || 34 }); Object.assign(view, want); }
let fov = 0, rise = 0, climb = 0, riotCam = -1, riotShown = -1, crisp = 0;
// How steeply you look down, and how wide, for every distance. Never so flat that the sky is under the pointer.
const lean = (d) => mix(0.47, HOME.pitch, smooth(20, 95, d)), lens = (d) => mix(30, HOME.fov, smooth(30, 110, d)), DUSK = { x: 0, z: 40, dist: 112, pitch: 0.86, y: 0, fov: 42 };
function clearView(p, i = friend, d = want.dist) {
  const fx = sim.x[i], fz = sim.z[i], fy = sim.y[i] + 1.4, dy = Math.sin(p) * d, dz = Math.cos(p) * d;
  for (const h of world.houses) { if (Math.abs(h.x - fx) > h.rad + 1 || h.z < fz - h.rad || h.z > fz + dz + h.rad) continue; const top = h.y + h.h * (h.floors === 2 ? 1.75 : 1) + h.w * 0.62, r = h.rad * 0.85; if (Math.abs(h.x - fx) > r) continue; for (const o of [-r, 0, r]) { const t = (h.z + o - fz) / dz; if (t > 0 && t <= 1.05 && fy + dy * t < top + 0.4) return false; } }
  return true;
}
function moveCam(dt, time) {
  if (friend >= 0 && sim.state[friend] === S.DEAD) { friend = -1; follow = false; }
  if (follow) { if (sim.hidden[friend]) { if (!indoors) say(`${sim.name(friend)} has gone indoors.`); indoors = true; } else { indoors = false; want.x = sim.x[friend]; want.z = sim.z[friend]; } }
  const eye = story ? story.eye : scene ? scene.who : -1; attention += ((eye >= 0 ? 0.8 : follow && !indoors ? smooth(48, 30, view.dist) : 0) - attention) * Math.min(1, dt * 3); if (eye >= 0) U.uFriend.value.set(sim.x[eye], sim.z[eye], attention); else if (friend >= 0 && !story) U.uFriend.value.set(sim.x[friend], sim.z[friend], attention); else U.uFriend.value.z = attention;
  // A riot is worth looking at. Unless you are steering, go down there: their faces in front, your monument behind.
  if (!story && !scene) {
    const rv = sim.v.find((v) => v.riot > 0);
    if (rv && riotCam < 0 && riotShown !== rv.riotAt && !follow && !M.down && time - lastTouch > 2.5 && !sim.scorch.some((s) => sim.time - s.t < 1.4)) { riotCam = rv.id; riotShown = rv.riotAt; Object.assign(want, { x: rv.site.x, z: rv.site.z + 17, dist: 50, pitch: 0.36, y: 3, fov: 36 }); pull = 0.9; }
    else if (riotCam >= 0 && !sim.v[riotCam].riot) { riotCam = -1; Object.assign(want, HOME); pull = 0.7; }
  }
  crisp += ((riotCam >= 0 ? 1 : 0) - crisp) * Math.min(1, dt * 1.5);
  // Following somebody into an alley: climb until the roofs are out of the way.
  if (follow && frames % 6 === 0) { rise = 0; for (let p = 0; p < 1.0; p += 0.09) { if (clearView(want.pitch + p)) { rise = p; break; } rise = 0.95; } } else if (!follow) rise = 0;
  climb += (rise - climb) * (1 - Math.exp(-dt * 3));
  // A critically damped spring: every move starts and ends gently.
  const w = time - lastTouch < 2 ? 9 : pull * 2.4, h = Math.min(dt, 0.034); for (const a in vel) { if (!w) { view[a] = want[a]; vel[a] = 0; continue; } vel[a] += ((want[a] - view[a]) * w * w - 2 * w * vel[a]) * h; view[a] += vel[a] * h; }
  if (Math.abs(fov - view.fov) > 0.003 || !fov) { fov = cam.fov = view.fov; cam.updateProjectionMatrix(); const th = Math.tan(fov * Math.PI / 360); post.ao.uniforms.uP.value.set(th * cam.aspect, th); }
  const wide = clamp(1.7 / cam.aspect, 1, 1.75), d = view.dist * mix(1, wide, intro ? 0 : 0.8), y = 3 + view.y, s = shake * shake, j = (f) => Math.sin(time * f) * s; shake = Math.max(0, shake - dt * 1.5);
  cam.position.set(view.x + j(71) * 1.2, y + Math.sin(view.pitch + climb) * d + j(57), view.z + Math.cos(view.pitch + climb) * d + j(63) * 0.6); cam.position.y = Math.max(cam.position.y, world.heightFar(cam.position.x, cam.position.z) + (intro ? 1.75 : 3));
  if (!story) for (const h of world.houses) { const e = Math.hypot(h.x - cam.position.x, h.z - cam.position.z); if (e < h.rad + 9) cam.position.y = Math.max(cam.position.y, mix(h.y, h.y + h.h * (h.floors === 2 ? 1.75 : 1) + h.w * 0.8 + 3.5, smooth(h.rad + 9, h.rad + 2, e))); } // over the roofs, never through them
  cam.lookAt(view.x + j(63) * 0.6, y, view.z); cam.updateMatrixWorld(); U.uCam.value.copy(cam.position);
  dark += (darkTo - dark) * Math.min(1, dt * 7);
}

// ---- the pointer
const M = { x: innerWidth * 0.5, y: innerHeight * 0.45, seen: false, down: false, t: 0, person: -1, moved: 0, mode: '', vx: 0, vy: 0, button: 0 };
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Vector3(), tip = new THREE.Vector3(), prevG = new THREE.Vector3(), gv = new THREE.Vector3();
// What is under the mouse: a person, a tree, a roof, a bridge or the ground, whichever the eye meets first.
// The tip of the pointer stands on exactly that, and that is what will be hit. There is no other rule.
const floorY = (x, z) => (Math.abs(x) < 198 && Math.abs(z) < 198 ? world.walkY(x, z) : world.heightFar(x, z)), hitP = new THREE.Vector3();
let hover = -1, friend = -1, follow = false, indoors = false, attention = 0, onLand = true;
function trace(px, py, out) {
  ndc.set((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2); ray.setFromCamera(ndc, cam); const o = ray.ray.origin, d = ray.ray.direction; let t = 2, best = 1e9, who = -1;
  for (let i = 0; i < 420 && t < 1500; i++) { const h = o.y + d.y * t - floorY(o.x + d.x * t, o.z + d.z * t); if (h < 0.02) { best = t; break; } t += Math.max(0.04, h * 0.5); }
  onLand = best < 1500; const pxw = Math.tan(cam.fov * Math.PI / 360) * 2 / innerHeight; let gx = o.x + d.x * best, gz = o.z + d.z * best;
  for (const h of world.houses) { const q = (h.x - o.x) * d.x + (h.z - o.z) * d.z, l = d.x * d.x + d.z * d.z, e = q / l; if ((o.x + d.x * e - h.x) ** 2 + (o.z + d.z * e - h.z) ** 2 > (h.rad + 1.2) ** 2) continue; const t = house(o, d, h); if (t < best) { best = t; gx = o.x + d.x * t; gz = o.z + d.z * t; } }
  for (const v of sim.v) if (v.mon.built > 20) { const t = post_(o.x, o.y, o.z, d.x, d.y, d.z, v.site.x, v.mon.blocks[0].y - 1.5, v.site.z - 1.5, 3.4, v.mon.blocks[v.mon.built - 1].y - v.mon.blocks[0].y + 2); if (t < best) { best = t; gx = v.site.x; gz = v.site.z - 1.5; } }
  for (const w of world.trees) { const t = post_(o.x, o.y, o.z, d.x, d.y, d.z, w.x, w.y + (w.kind === 1 ? 0 : 2 * w.s), w.z, (w.kind === 1 ? 0.8 : 1.9) * w.s, (w.kind === 1 ? 8 : 4.6) * w.s); if (t < best) { best = t; gx = w.x; gz = w.z; } }
  if (view.dist < 135) for (let i = 0; i < sim.n; i++) { if (sim.hidden[i] || sim.state[i] === S.DEAD || i === sim.god.held) continue; const ex = sim.x[i] - o.x, ey = sim.y[i] + 1 - o.y, ez = sim.z[i] - o.z, q = ex * d.x + ey * d.y + ez * d.z; if (q < 3 || q > best + 6) continue; const rr = Math.max(0.42, q * pxw * 5); const lx = ex - d.x * q, lz = ez - d.z * q; if (lx * lx + lz * lz > (rr + 2.5) ** 2) continue; const t = post_(o.x, o.y, o.z, d.x, d.y, d.z, sim.x[i], sim.y[i], sim.z[i], rr, 2.3 * sim.size[i]); if (t < best) { best = t; who = i; gx = sim.x[i]; gz = sim.z[i]; } }
  out.copy(o).addScaledVector(d, Math.min(best, 900)); ground.set(gx, floorY(gx, gz), gz); return who;
}
function aim(dt) {
  const who = trace(M.x, M.y, tip); if (M.mode !== 'lift') hover = M.seen && onLand && !intro ? who : -1;
  if (M.mode === 'lift') { // Somebody hangs from the tip, some metres up. The ring on the ground is where they would come down.
    const o = ray.ray.origin, d = ray.ray.direction, H = clamp(view.dist * 0.11, 4, 9); let t = o.distanceTo(tip); for (let i = 0; i < 60; i++) { const x = o.x + d.x * t, z = o.z + d.z * t, e = o.y + d.y * t - floorY(x, z) - H; if (Math.abs(e) < 0.04 || t < 8) break; t += e / Math.max(0.3, -d.y) * 0.8; } tip.copy(o).addScaledVector(d, t); tip.x = clamp(tip.x, -185, 185); tip.z = clamp(tip.z, -185, 145); ground.set(tip.x, floorY(tip.x, tip.z), tip.z); }
  if (arrival < 1) { const k = smooth(0, 1, arrival), d1 = tip.distanceTo(cam.position); ndc.set(mix(mix(0.53, M.x / innerWidth, 0.12), M.x / innerWidth, k) * 2 - 1, 1 - mix(0.13, M.y / innerHeight, k) * 2); ray.setFromCamera(ndc, cam); tip.copy(ray.ray.origin).addScaledVector(ray.ray.direction, 235 * Math.pow(d1 / 235, k)); }
  if (dt > 0) gv.lerp(tmp.subVectors(ground, prevG).divideScalar(dt), Math.min(1, dt * 14)); prevG.copy(ground);
}
const tmp = new THREE.Vector3(), pv = new THREE.Vector3();

const LEAN = +(q.get('lean') || -0.45); let arrival = direct ? 1 : 0, godF = 0.27, travel = 0, busy = 0, aside = 1;
const snd = new Sound(), touches = new Map(); let pinch = null;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') { if (!touches.has(e.pointerId)) return; touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size >= 2) { twoFinger(); return; } }
  const dx = e.clientX - M.x, dy = e.clientY - M.y; M.seen = true; travel += Math.abs(dx) + Math.abs(dy); M.touch = e.pointerType === 'touch'; M.x = e.clientX; M.y = e.clientY; M.moved += Math.abs(dx) + Math.abs(dy);
  if (M.button === 2 && !story) { follow = false; const s = view.dist * 0.00062 * (900 / innerHeight); want.x = clamp(want.x - dx * s, -95, 105); want.z = clamp(want.z - dy * s * 1.5, -150, 70); view.x = want.x; view.z = want.z; touchCam(); }
});
const touchCam = () => { lastTouch = clock; if (scene) scene.back = null; homeward = null; riotCam = -1; want.y = 0; want.pitch = lean(want.dist); want.fov = lens(want.dist); };
function twoFinger() { if (story) return; const [a, b] = [...touches.values()], c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.hypot(a[0] - b[0], a[1] - b[1])]; if (pinch) { const s = view.dist * 0.0009; want.x = clamp(want.x - (c[0] - pinch[0]) * s, -95, 105); want.z = clamp(want.z - (c[1] - pinch[1]) * s * 1.5, -150, 70); want.dist = clamp(want.dist * (pinch[2] / c[2]), 16, HOME.dist); touchCam(); } pinch = c; }
canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId); snd.start(); M.x = e.clientX; M.y = e.clientY; M.seen = true; M.touch = e.pointerType === 'touch';
  if (e.pointerType === 'touch') { touches.set(e.pointerId, [e.clientX, e.clientY]); if (touches.size === 2) { cancel(); pinch = null; twoFinger(); return; } if (touches.size > 2) return; }
  if (e.button === 2 || e.button === 1) { M.button = 2; return; } M.button = 0; M.down = true; M.t = 0; M.moved = 0; M.mode = ''; aim(0); M.person = hover; M.spent = false; if (scene) { if (scene.free) cede(); else { M.spent = true; if (scene.L[1] && !scene.k && scene.t > 0.7) second(); else poke(); } }
});
function cancel() { if (M.mode === 'give') sim.stopGiving(); if (M.mode === 'lift') sim.release(0, 0); M.down = false; M.mode = ''; }
const up = (e) => {
  if (e.pointerType === 'touch') { touches.delete(e.pointerId); pinch = null; } if (M.button === 2) { M.button = 0; return; } if (!M.down) return;
  if (M.mode === 'give') { if (story && M.t < 1.5) crumbs = 1.5 - M.t; else { sim.stopGiving(); follow_('give', ground.x, ground.z); } } else if (M.mode === 'lift') sim.release(gv.x, gv.z); else if (e.type === 'pointerup') { if (M.spent); else if (!story) smite(); else if (['strike', 'any', 'move'].includes(story.asked)) smite(); else if (story.asked === 'give') { M.mode = 'give'; crumbs = 1.5; } else poke(); } M.down = false; M.mode = '';
};
canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('pointerleave', (e) => { if (e.pointerType !== 'touch') M.seen = false; }); canvas.addEventListener('pointerenter', () => { M.seen = true; });
canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (story) return; used.add('wheel'); const f = Math.exp(clamp(e.deltaY, -160, 160) * 0.0016), d = clamp(want.dist * f, 16, HOME.dist), k = 1 - d / want.dist; if (k > 0) { want.x += (ground.x - want.x) * k; want.z += (ground.z - want.z) * k; } else { const b = clamp(-k, 0, 1) * 0.6; want.x += (HOME.x - want.x) * b; want.z += (HOME.z - want.z) * b; } if (d >= HOME.dist) { want.x = HOME.x; want.z = HOME.z; } want.dist = d;
  // Lean in on somebody and you stay with them, wherever their day goes.
  if (d < 34 && k > 0 && !follow) { const i = hover >= 0 ? hover : friend >= 0 && Math.hypot(sim.x[friend] - ground.x, sim.z[friend] - ground.z) < 9 ? friend : -1; if (i >= 0) { friend = i; follow = true; sim.notice(i); } } if (d > 46) follow = false; touchCam(); }, { passive: false });
const keys = new Set(); addEventListener('keydown', (e) => { if (e.key === ' ') e.preventDefault(); keys.add(e.key.toLowerCase()); if (e.key === 'm') snd.mute(); }); addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase())); addEventListener('blur', () => { keys.clear(); cancel(); });

sim.god.look = new THREE.Vector3();
let hush = 0, crumbs = 0; const doom = { x: 0, z: 0, on: false, p: new THREE.Vector3() }, RING = { strike: 4.4, give: 5.5 };
function smite() { if (!onLand) return; if (doom.on) sim.strike(doom.x, doom.z); doom.x = ground.x; doom.z = ground.z; doom.p.copy(tip); doom.on = true; hush = 0.13; snd.event('hush'); }
// While they are busy, so is the pointer. Every desktop has taught you what that means.
function poke() { if (story?.lost || story?.asked) return; busy = 1; for (let i = 0; i < sim.n; i++) if (Math.hypot(sim.x[i] - ground.x, sim.z[i] - ground.z) < 3 && sim.time - sim.jump[i] > 0.6) sim.jump[i] = sim.time; }

// ---- in the open valley every act is followed down to one person it happened to
let scene = null, homeward = null, chain = 0; const sight = new Sight(world, sim);
function follow_(kind, x, z, names = []) {
  if (story || scene && !scene.free) return; const g = sim.god, L = [], nm = (i) => sim.name(i); let who = -1, rite = -1, next = -1, f = null, kin = null;
  chain = scene || homeward ? chain + 1 : 0; const near = !scene && !homeward && Math.hypot(view.x - x, view.z - z) < 30 && view.dist < 46, back = homeward ? homeward.want : scene ? scene.back : near ? null : { ...want }; if (scene) leave(); homeward = null;
  const wide = mix(1, clamp(1.7 / cam.aspect, 1, 1.75), 0.8);
  if (names.length) {
    const a = names[0], k = sim.kin[a], n = names.length; L.push(`You killed ${nm(a)}${n > 2 ? ` and ${n - 1} others` : n > 1 ? ` and ${nm(names[1])}` : ''}.`); who = next = a; f = sight.frame(x, z, sim.x[a], sim.z[a], 1.25, wide);
    if (k !== a && !names.includes(k) && !sim.hidden[k] && sim.state[k] === S.MOURN && (kin = sight.mourn(sim.x[a], sim.z[a], wide))) { L.push(`${nm(k)} lived with ${nm(a)}. ${nm(k)} hates you now.`); next = k; }
  } else {
    const q = g.sees && sight.witness(g.sees, x, z, wide);
    if (q) {
      const i = (who = next = q.i), rt = (rite = q.rt); f = q.f; if (sim.state[i] !== S.AIR) sim.cast(i, sim.x[i], sim.z[i], RITE_POSE[rt], { god: false, lx: x, lz: z });
      L.push(kind === 'give' ? `Bread! ${nm(i)} was ${RITES[rt]}.` : `It missed ${nm(i)}. ${nm(i)} was ${RITES[rt]}.`); let c = 0; for (let j = 0; j < sim.n; j++) if (sim.vil[j] === sim.vil[i] && sim.rite[j] === rt && sim.riteW[j] > 0.3) c++; L.push(c > 3 ? `${nm(i)} thinks that is why. So do ${c - 1} others.` : `${nm(i)} thinks that is why.`);
      // Room round the one it is about, so that the label belongs to somebody.
      sim.stage = { x: sim.x[i], z: sim.z[i], r: 2.7 }; for (let j = 0; j < sim.n; j++) if (j !== i && !sim.hidden[j] && sim.busy(j) && Math.hypot(sim.x[j] - sim.x[i], sim.z[j] - sim.z[i]) < 2.7) sim.go(j, sim.x[j], sim.z[j], S.FOLLOW, 3);
    } else L.push(kind === 'give' ? 'Nobody was there. It is bread all the same.' : 'Nobody saw that.');
  }
  scene = { t: 0, x, z, who, rite, next, kin, L, back, k: 0, at: 0, free: false }; T.p = 0; show(L[0], '', '', 1e9); follow = false;
  if (!near) { pull = 1.15; Object.assign(want, { x, z: z - 1, dist: 29, pitch: 0.52, y: 0, fov: 32 }, f || {}, chain > 1 ? { dist: 50, pitch: 0.74, fov: 36 } : {}); } // one act after another: stay high enough to see where they all are
}
// The second line is what the act led to. It comes by itself, or as soon as you press again.
function second() {
  const s = scene; if (!s.L[1] && !fresh() || s.k) return; s.k = 1; s.at = s.t;
  if (s.rite >= 0) { // the nearest dozen come back, and copy
    const i = s.who, l = []; for (let j = 0; j < sim.n; j++) if (j !== i && sim.vil[j] === sim.vil[i] && !sim.hidden[j] && (sim.busy(j) || sim.state[j] === S.FLEE)) l.push([Math.hypot(sim.x[j] - sim.x[i], sim.z[j] - sim.z[i]), j]); l.sort((a, b) => a[0] - b[0]);
    l.slice(0, 14).forEach(([, j], k) => { const a = -2.9 + k * 0.42, r = 3 + (k % 3) * 1.3; sim.rite[j] = s.rite; sim.riteW[j] = Math.max(sim.riteW[j], 0.6); sim.cast(j, sim.x[i] + Math.cos(a) * r * 1.2, sim.z[i] + Math.sin(a) * r, RITE_POSE[s.rite], { run: true, god: false, lx: sim.x[i], lz: sim.z[i] + 6 }); });
  } else if (s.kin) { const k = s.next, q = s.kin; if (q.from && Math.hypot(sim.x[k] - s.x, sim.z[k] - s.z) > 15) { sim.x[k] = q.from[0]; sim.z[k] = q.from[1]; } sim.go(k, q.x, q.z, S.MOURN, 14); if (s.back) Object.assign(want, q.f); }
  s.who = s.next; const n = fresh();
  if (n) { news.delete(n.v); s.L[1] = n.s; s.who = -1; const v = sim.v[n.v]; if (!s.back) s.back = { ...want }; Object.assign(want, { x: v.x, z: v.z + 4, dist: 66, pitch: 0.56, y: 0, fov: 38 }); pull = 1.0; }
  show(s.L[1], '', '', 1e9);
}
function scene_(dt) {
  if (homeward && clock - homeward.t > 1.6 && !M.down && !doom.on) { if (riotCam < 0) { Object.assign(want, homeward.want); pull = 0.95; } homeward = null; }
  if (!scene) { if (news.size && !story && T.t > 3.5) tell_(); return; } const s = scene; s.t += dt; if (s.t > 3.2) second();
  if (s.who >= 0 && sim.hidden[s.who]) s.who = -1; const read = s.k ? s.t - s.at : s.L[1] || fresh() ? -1 : s.t; s.free = read > 1.1; if (read > (s.k ? 4.2 : 3)) endScene();
}
const leave = () => { sim.stage = null; for (let i = 0; i < sim.n; i++) if (sim.state[i] === S.CAST) sim.routine(i); scene = null; last_ = clock; };
function endScene() { const b = scene.back; leave(); if (b) { Object.assign(want, b); pull = 0.95; } T.life = 0; T.p = 0; tell_(); }
// Acting again before the camera has gone home: act from here, and go home after that.
function cede() { homeward = { want: scene.back, t: clock }; if (!homeward.want) homeward = null; leave(); T.life = T.t + 1.2; }

// ---- words. One place, one line at a time, and underneath it the one thing to do.
const lineEl = $('#line'), sayEl = $('#line p'), doEl = $('#line b'), whoEl = $('#who'), skipEl = $('#skip'), used = new Set(), T = { line: '', what: '', act: '', next: null, t: 0, life: 0, since: 0 }; let last_ = -99; const tipped = {};
function show(line, what = '', act = '', life = 1e9) { if (line === T.line && what === T.what) { T.life = life; T.t = 0; return; } T.next = { line, what, act, life }; }
// One entry per village, so that two villages changing their minds at once are both reported.
const news = new Map(), report = (v, s, ok) => { if (story) return; news.delete(v); news.set(v, { v, s, ok, t: clock }); if (!scene) tell_(); };
const fresh = () => { for (const [v, n] of news) { if (clock - n.t < 25 && n.ok()) return n; news.delete(v); } return null; };
function tell_() { const n = fresh(); if (!n) return; if (T.p >= 5 && T.t < 3.5) return; news.delete(n.v); say(n.s, { p: 5 }); }
const say = (s, { p = 1 } = {}) => { if (story || scene || p <= (T.p || 0) && T.t < 3.5) return; T.p = p; last_ = clock; show(s, '', '', Math.max(4.2, s.length * 0.075)); };
function words(dt) {
  T.t += dt; if (T.next && (T.off === undefined || T.off <= 0)) { if (T.line || T.what) { T.off = 0.24; lineEl.classList.remove('on'); T.line = T.what = ''; } else { Object.assign(T, T.next); T.next = null; T.t = 0; sayEl.textContent = T.line; doEl.textContent = T.what; lineEl.dataset.act = T.act; lineEl.classList.toggle('on', !!(T.line || T.what)); } } if (T.off > 0) T.off -= dt;
  if (T.t > T.life && (T.line || T.what)) { T.line = T.what = ''; T.p = 0; lineEl.classList.remove('on'); }
  if (!story && !scene && !T.line && !T.what && !T.next && clock - last_ > 7 && !sim.v.some((v) => v.riot)) { // the open valley: one more thing you can do, until you have done it
    const o = M.touch ? [['strike', 'They carry on by themselves now.', 'Tap: lightning. Hold: bread', 'any'], ['wheel', 'Every one of them has a name.', 'Pinch, to come closer', 'wheel'], ['lift', 'You can pick them up.', 'Drag somebody, then let go gently', 'lift']] : [['strike', 'They carry on by themselves now.', 'Click: lightning. Hold: bread', 'any'], ['wheel', 'Every one of them has a name.', 'Scroll, to come closer', 'wheel'], ['lift', 'You can pick them up.', 'Drag somebody, then let go gently', 'lift'], ['space', 'You have seen a day of it.', 'Hold space, to let time run', 'key']], n = o.find((k) => !used.has(k[0]) && (tipped[k[0]] || 0) < 2);
    if (n && !(n[0] === 'lift' && view.dist > 60)) { last_ = clock + 16; tipped[n[0]] = (tipped[n[0]] || 0) + 1; show(n[1], n[2], n[3], 8); } }
}
let whoI = -1, whoN = 0;
function who() {
  const tagged = story ? story.tag : scene ? (sim.state[scene.who] === S.DEAD ? -1 : scene.who) : -1, i = tagged >= 0 ? tagged : story || scene ? -1 : sim.god.held >= 0 ? sim.god.held : !M.down && riotCam < 0 ? (view.dist < 74 && hover >= 0 && !(follow && !indoors) ? hover : friend >= 0 && !sim.hidden[friend] ? friend : -1) : -1; whoEl.classList.toggle('on', i >= 0); const tag = i === tagged || i === friend && sim.god.held < 0; whoEl.classList.toggle('tag', tag); whoEl.classList.toggle('far', tag && (!!story || !!scene || view.dist >= 46)); if (i < 0) { whoI = -1; return; }
  if (i !== whoI || whoN++ % 30 === 0) { const d = sim.describe(i), [b, it, sp, em] = whoEl.children; b.textContent = story || scene ? sim.name(i) : d.who; it.textContent = d.kin; sp.textContent = d.believe; em.textContent = d.heart; whoI = i; }
  let X = M.x + 66, Y = M.y + 26; if (tag) { pv.set(sim.x[i], sim.y[i] + 2.7 * sim.size[i], sim.z[i]).project(cam); if (Math.abs(pv.x) > 1 || Math.abs(pv.y) > 1) { whoEl.classList.remove('on'); return; } whoEl.style.textAlign = 'left'; whoEl.style.transform = `translate(${(pv.x * 0.5 + 0.5) * innerWidth}px, ${Math.max(150, (0.5 - pv.y * 0.5) * innerHeight)}px) translateY(-100%)`; return; }
  const left = X > innerWidth - 390; whoEl.style.transform = `translate(${left ? `calc(${X - 96}px - 100%)` : `${X + 30}px`}, ${clamp(Y, 10, innerHeight - 150)}px)`; whoEl.style.textAlign = left ? 'right' : 'left';
}
const vn = (v) => sim.v[v].name;
const GOD = ['an arrow', 'a hand', 'an hourglass'], WHY = ['because of the lightning', 'because of the bread', 'because you waited'];

function events() {
  for (const e of sim.events) {
    const T = e.type;
    if (T === 'strike') {
      used.add('strike'); shake = calm ? 0 : 1; flash = calm || clock - lastFlash < 0.45 ? 0.25 : 1; if (flash === 1) lastFlash = clock; const y = floorY(e.x, e.z), foot = doom.x === e.x && doom.z === e.z ? doom.p.clone() : new THREE.Vector3(e.x, y, e.z); story?.did('strike', e.x, e.z); bolt.fire(new THREE.Vector3(e.x + (Math.random() - 0.5) * 20, Math.max(96, cam.position.y + 30), e.z - 26), foot); slow_ = calm ? 0 : 1; shockT = 0; boltAt.set(e.x, y, e.z); snd.event('strike', { v: 1 });
      for (let i = 0; i < 260; i++) { const a = Math.random() * 6.28, s = 3 + Math.random() * 24; parts.add(e.x, y + 0.4, e.z, Math.cos(a) * s, 4 + Math.random() * 13, Math.sin(a) * s, 0.5 + Math.random() * 0.9, 0.11 + Math.random() * 0.12, 0, 9, 4.6, 1.4, 1.4, 1, 24); }
      for (let i = 0; i < 44; i++) { const a = (i / 44) * 6.28, s = 9 + Math.random() * 7; parts.add(e.x + Math.cos(a), y + 0.3, e.z + Math.sin(a), Math.cos(a) * s, 0.7 + Math.random() * 1.6, Math.sin(a) * s, 1.8 + Math.random() * 1.2, 0.8, 1.7, 0.6, 0.5, 0.38, 0.42); }
      for (let i = 0; i < 12; i++) parts.add(e.x, y + 0.6, e.z, (Math.random() - 0.5) * 3, 3 + Math.random() * 5, (Math.random() - 0.5) * 3, 3.5, 1, 1.4, 0.1, 0.09, 0.09, 0.5);
      follow_('strike', e.x, e.z, e.names);
    } else if (T === 'gift') { used.add('gift'); story?.did('give', e.x, e.z); snd.event('bell', { k: 0 }); } else if (T === 'lift') { used.add('lift'); snd.event('gasp'); } else if (T === 'flung') snd.event('gasp'); else if (T === 'splat') { parts.dust(e.x, world.walkY(e.x, e.z), e.z, 18); snd.event('thud', { v: 0.6 }); shake = Math.max(shake, 0.4); } else if (T === 'splash') { for (let i = 0; i < 40; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 4; parts.add(e.x, 0.6, e.z, Math.cos(a) * s, 4 + Math.random() * 6, Math.sin(a) * s, 0.9, 0.16, 0.2, 0.8, 0.9, 1, 0.8, 0, 16); } snd.event('thud', { v: 0.25 }); } else if (T === 'stone') { const i = e.i, dx = tip.x - sim.x[i], dy = tip.y - sim.y[i] - 1.5, dz = tip.z - sim.z[i], f = 0.75; parts.add(sim.x[i], sim.y[i] + 2, sim.z[i], dx / f, dy / f + 8 * f, dz / f, 1.5, 0.17, 0, 0.35, 0.33, 0.3, 2.2, 0, 16); } else if (T === 'prophet') { say(`You put ${sim.name(e.i)} down gently. ${sim.name(e.i)} will never stop talking about it.`, { p: 3 }); snd.event('bell', { k: 12 }); } else if (T === 'doctrine' || T === 'reformation') { report(e.v, `${vn(e.v)} ${T === 'doctrine' ? 'now believes' : 'has changed its mind. It believes'} in ${GOD[e.creed]}, ${WHY[e.creed]}.`, () => sim.v[e.v].doctrine === e.creed); if (!story) snd.event('bell', { k: T === 'doctrine' ? 3 : -4 }); } else if (T === 'assembly') { const v = sim.v[e.v]; say(`${v.name} is standing in your shape${v.riteShare > 0.3 ? `, ${RITES[v.rite]}` : ''}.`); } else if (T === 'monument') { say(`${vn(e.v)} has built you in stone.`, { p: 2 }); snd.event('bell', { k: 5 }); } else if (T === 'riot') { const v = sim.v[e.v], k = sim.slain[e.v]; report(e.v, `${k ? `You have killed ${k} ${k > 1 ? 'people' : 'person'} in ${v.name}. ` : ''}${v.name} is ${v.mon.built > 20 ? 'pulling you down' : 'burning you in straw'}.`, () => v.riot > 0); } else if (T === 'apostasy') say(`${e.count} people of ${vn(e.v)} have stopped believing in you.`, { p: 4 });
    else if (T === 'descend') { if (!story) { say('Dusk. They stand in the shape of what they saw.', { p: 2 }); if (want.dist > 85) { Object.assign(want, DUSK); pull = 0.7; } } } else if (T === 'home') { if (want.dist > 85) { Object.assign(want, HOME); pull = 0.7; } }
    else if (T === 'hurl') { const i = e.i, f = 0.95; parts.add(sim.x[i], sim.y[i] + 2, sim.z[i], (e.x - sim.x[i]) / f, (e.y - sim.y[i] - 2) / f + 8 * f, (e.z - sim.z[i]) / f, 1.0, 0.24, 0, 0.3, 0.28, 0.25, 2.8, 0, 16); } else if (T === 'feud') { say('Oum and Tesh have met at the bridge again, to discuss you.', { p: 2 }); } else if (T === 'pebble') { const i = e.i, j = e.j, f = 1.0, r = Math.random() - 0.5; parts.add(sim.x[i], sim.y[i] + 2, sim.z[i], (sim.x[j] - sim.x[i]) / f, 7.6 + r, (sim.z[j] - sim.z[i]) / f + r * 3, 1.1, 0.17, 0, 0.3, 0.28, 0.25, 2.6, 0, 16); } else if (T === 'topple' || T === 'blast') { const n = T === 'blast' ? e.lost : e.count; if (n) if (T === 'topple' && e.why === 'riot') { stones.fell(e.v, n); const v = sim.v[e.v]; for (let k = 0; k < 40; k++) parts.dust(v.site.x + (Math.random() - 0.5) * 16, world.height(v.site.x, v.site.z), v.site.z + Math.random() * 12, 1); } else stones.burst(e.v, T === 'blast' ? e.from : 0, n, T === 'blast' ? 26 : 7); shake = Math.max(shake, 0.6); snd.event('stones'); if (T === 'blast') say('That was your own temple.', { p: 3 }); }
  }
  sim.events.length = 0;
}

// ---- frame
let clock = 0, last = 0, acc = 0, flash = 0, wearT = 0, press = 0, gift = 0, shockT = 99, frames = 0; const boltAt = new THREE.Vector3(), DT = 1 / 30, perf = { cpu: 0, list: [] }, manual = q.has('manual');
const TL = [[0.36, 0.24, 0.13], [0.32, 0.10, 0.018], [0.15, 0.085, 0.33], [0.30, 0.125, 0.034]];
function splats(time) {
  const L = lights, n = night, fl = (s) => 0.86 + 0.14 * Math.sin(time * 9 + s) * Math.sin(time * 5.3 + s * 2); L.begin();
  if (n > 0.02) for (const v of sim.v) for (const f of v.fires) { const k = n * fl(f.x); L.add(f.x, f.z, 19, 3.6 * k, 1.35 * k, 0.32 * k); }
  if (n > 0.02) for (const h of world.houses) if (h.seed < 0.8 && !(h.char > 0.5)) L.add(h.doorX, h.doorZ, 6.5, 0.55 * n, 0.24 * n, 0.07 * n);
  for (const v of sim.v) if (v.effigy) { const a = sim.time - v.riotAt, k = clamp((a - 10.5) / 2, 0, 1) * clamp((25 - a) / 5, 0, 1) * fl(v.x); if (k > 0) L.add(v.site.x, v.site.z + 3, 30, 6 * k, 2 * k, 0.4 * k); }
  for (const h of world.houses) if (h.burn > 0) { const k = Math.min(1, h.burn * 0.3) * fl(h.id); L.add(h.x, h.z, 26, 5 * k, 1.6 * k, 0.3 * k); }
  const tk = 1 / (1 + people.nt / 1300);
  for (let i = 0; i < people.nt; i++) { const o = i * 4, k = people.torches[o + 2] * (0.06 + 0.94 * n) * fl(i * 1.7); const s = people.torches[o + 3]; L.add(people.torches[o], people.torches[o + 1], 5.2 * s, TL[people.tc[i]][0] * k * s * tk, TL[people.tc[i]][1] * k * s * tk, TL[people.tc[i]][2] * k * s * tk); }
  if (M.seen && !story?.lost) { const g = 0.20 + n * 0.55 + press * 0.5; const c = [mix(1.0, 2.6, gift), mix(0.92, 1.7, gift), mix(0.72, 0.55, gift)]; L.add(ground.x, ground.z, mix(12, sim.vigil ? 40 : 17, gift), c[0] * g * 1.7, c[1] * g * 1.7, c[2] * g * 1.7); }
  if (shockT < 6) { const k = Math.exp(-shockT * 0.8); L.add(boltAt.x, boltAt.z, 16, 7 * k, 1.6 * k, 0.25 * k); }
  if (flash > 0.02) L.add(boltAt.x, boltAt.z, 90, 9 * flash, 11 * flash, 16 * flash); L.render(R);
}
function ambientFx(dt) {
  const r = Math.random; for (const v of sim.v) for (const f of v.fires) if (night > 0.15 && r() < dt * 34) { parts.add(f.x + (r() - 0.5) * 0.9, f.y + 0.5, f.z + (r() - 0.5) * 0.9, (r() - 0.5) * 0.7, 2.4 + r() * 2, (r() - 0.5) * 0.7, 0.5 + r() * 0.5, 0.55, -0.3, 5, 1.6, 0.3, 0.9, 1); if (r() < 0.12) parts.add(f.x, f.y + 1, f.z, (r() - 0.5) * 1.5, 3.5 + r() * 3, (r() - 0.5) * 1.5, 2.4, 0.06, 0, 9, 3.4, 0.7, 1.5, 1, -0.5); }
  for (let k = 0; k < 2; k++) if (r() < dt * 24) { const h = world.houses[(r() * world.houses.length) | 0]; if (h.kind > 0.25) parts.add(h.x, h.y + h.h * (h.floors === 2 ? 1.75 : 1) + h.w * 0.9, h.z, 0.8, 1.1, 0.1, 6, 0.35, 0.42, 0.62, 0.62, 0.64, 0.15); }
  for (const h of world.houses) if (h.burn > 0) for (let k = 0; k < 3; k++) if (r() < dt * 40) { const x = h.x + (r() - 0.5) * h.w, z = h.z + (r() - 0.5) * h.l, y = h.y + h.h * (0.7 + r() * 0.9); parts.add(x, y, z, (r() - 0.5), 3 + r() * 3, (r() - 0.5), 0.7 + r() * 0.5, 1.1, -0.5, 6, 1.7, 0.25, 0.85, 1); if (r() < 0.35) parts.add(x, y + 2, z, 1.2, 3 + r() * 2, 0.2, 5, 1, 1.1, 0.07, 0.06, 0.06, 0.5); }
  for (const v of sim.v) if (v.effigy) { const a = sim.time - v.riotAt, up = clamp((a - 10) / 6, 0, 1), k = clamp((25 - a) / 5, 0, 1); if (up > 0 && k > 0) for (let j = 0; j < 5; j++) if (r() < dt * 30 * k) { const x = v.site.x + (r() - 0.5) * 6.5, y = v.effigy.blocks[0].y + r() * 10 * up, z = v.site.z + 1.4; parts.add(x, y, z, (r() - 0.5) * 1.2, 3.5 + r() * 4, r(), 0.6 + r() * 0.5, 1.2, -0.7, 5, 1.5, 0.22, 0.8, 1); if (r() < 0.25) parts.add(x, y + 4, z, 1, 4 + r() * 2, 0.2, 5, 1.1, 1.2, 0.07, 0.06, 0.06, 0.45); if (r() < 0.3) parts.add(x, y, z, (r() - 0.5) * 4, 6 + r() * 5, r() * 3, 2, 0.07, 0, 9, 3.4, 0.7, 1.5, 1, 1); } }
  if (sim.god.giving) for (let k = 0; k < 6; k++) if (r() < dt * 60) { const a = r() * 6.28, d = Math.sqrt(r()) * 4; parts.add(tip.x + Math.cos(a) * d * 0.4, tip.y, tip.z + Math.sin(a) * d * 0.4, Math.cos(a) * d * 0.5, -1, Math.sin(a) * d * 0.5, 1.1, 0.10 + r() * 0.08, 0, 5, 3.0, 0.8, 1.2, 1, 9); }
}
function frame(dt) {
  const c0 = performance.now(); clock += dt; snd.clock = clock; frames++; const g = sim.god; press += ((M.down ? 1 : 0) - press) * Math.min(1, dt * 12); flash *= Math.exp(-dt * 5.2); if (flash < 0.004) flash = 0;
  const ks = view.dist * 0.75 * dt, kx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0), kz = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0); if (kx || kz) { follow = false; want.x = clamp(want.x + kx * ks, -95, 105); want.z = clamp(want.z + kz * ks, -150, 70); touchCam(); }
  if (crumbs > 0 && (crumbs -= dt) <= 0 && M.mode !== 'give') sim.stopGiving();
  if (doom.on && (hush -= dt) <= 0) { doom.on = false; sim.strike(doom.x, doom.z); }
  if (story) { story.step(dt * (keys.has(' ') ? 2.5 : 1)); if (story?.over) story = null; } scene_(dt); moveCam(dt, clock); aim(dt);
  if (M.down && !M.spent) { M.t += dt; if (!M.mode) { if (!story && !scene && M.person >= 0 && M.moved > 9) { if (sim.grab(M.person)) M.mode = 'lift'; else M.person = -1; } else if (M.t > 0.28 && !scene && (!story || story.asked === 'give' || story.asked === 'any')) M.mode = 'give'; } }
  hoverT = clamp(hoverT + (hover >= 0 && view.dist < 60 && !intro && g.speed < 9 ? dt : -dt * 0.7), 0, 0.5); if (hoverT > 0.42) g.hover = true; else if (hoverT < 0.05) g.hover = false; g.wait = !story && g.still > 6; const fastT = keys.has(' ') && !story; if (fastT) used.add('space'); warp += ((fastT ? 9 : sim.t > 0.86 && sim.t < 0.995 ? 3 : 1) - warp) * Math.min(1, dt * 5); slow_ = Math.max(0, slow_ - dt * 0.75); const night_ = warp * (1 - 0.72 * smooth(0, 0.7, slow_)); acc += Math.min(dt, 0.1) * night_; let n = 0;
  while (acc >= DT && n++ < 10) { people.snapshot(sim); g.near = !story && view.dist < 27; g.watching = riotCam >= 0; g.look.copy(tip); if (g.watching) g.look.copy(cam.position); else if (arrival < 1) g.look.y -= sc * 6; else g.look.y += 1.5; g.ex = cam.position.x; g.ez = cam.position.z; g.friend = follow ? friend : -1; sim.upright = (x) => Math.atan((cam.position.x - x) * Math.cos(view.pitch) / view.dist); sim.setGod(ground.x, ground.z, there(), DT); if (M.mode === 'give' || crumbs > 0) sim.give(ground.x, ground.z, DT); if (M.mode === 'lift') sim.carry(tip.x, tip.y - 2.2, tip.z); sim.step(DT); acc -= DT; } if (n >= 10) acc = 0; events();
  daylight(sim.t); U.uTime.value = clock; U.uFlash.value = flash * mix(0.22, 0.50, night); people.update(sim, clock, dt, acc / DT, night, hover, { x: view.x, z: view.z, dist: view.dist, cx: cam.position.x, cz: cam.position.z, friend, follow: follow && !indoors ? friend : -1, sky: intro, lx: g.near ? cam.position.x : g.look.x, ly: g.near ? cam.position.y : g.look.y, lz: g.near ? cam.position.z : g.look.z, clear: (view.dist * (story || scene ? 0.24 : riotCam >= 0 ? 0.36 : mix(0.76, 0.52, smooth(26, 50, view.dist)))) ** 2 }); if (g.held >= 0) { const k = people.map[g.held]; if (k >= 0) people.A.setXYZ(k, tip.x, tip.y - 2.2, tip.z); }
  if (!direct) for (const [t, k] of [[0.02, 'fall'], [1.75, 'land'], [1.95, 'gasp']]) if (clock >= t && !cued.has(k)) { cued.add(k); snd.event(k); }
  const fall = direct ? 1 : 1 - Math.pow(1 - clamp(clock / 2.1, 0, 1), 2.2); if (intro && clock > 3.6) intro = false; if (clock > 3.3) arrival = Math.min(1, arrival + dt / 1.5);
  // Its tip is where you point. The rest leans out of the ground towards you, as large as fits.
  godF += (mix(0.25, 0.31, smooth(40, 100, view.dist)) - godF) * Math.min(1, dt * 2); const th0 = Math.tan(cam.fov * Math.PI / 360), k0 = smooth(0, 1, arrival); cursor.up = mix(-0.08, LEAN, k0); U.uOver.value = arrival > 0.02 ? 1 : 0; if (story ? story.asked : !scene || scene.free) busy = 0; // an hourglass until a press counts again
  if (fall < 1) tip.y += (1 - fall) * 120; const far = Math.max(5, tmp.subVectors(tip, cam.position).dot(cam.getWorldDirection(pv))); let hush_ = scene ? 0.55 : 1; if (scene?.who >= 0) { pv.set(sim.x[scene.who], sim.y[scene.who] + 1, sim.z[scene.who]).project(cam); const ax = (pv.x * 0.5 + 0.5) * innerWidth - M.x, ay = (0.5 - pv.y * 0.5) * innerHeight - M.y; if (ax > -0.02 * innerHeight && ay > -0.03 * innerHeight && ax < 0.17 * innerHeight && ay < 0.24 * innerHeight) hush_ = 0.16; } aside += (hush_ - aside) * Math.min(1, dt * 5); sc = far * mix(0.56, godF, k0) * aside * th0 * 0.1053; vRight.setFromMatrixColumn(cam.matrixWorld, 0); const up_ = there();
  cursor.update(tip, sc, busy > 0 ? 2 : g.shape, cam, Math.min(dt, 0.033), clock, gv.dot(vRight) * 60 / view.dist, press, 1 - night); cursor.mesh.visible = up_; birds.mesh.visible = arrival < 1 || view.dist > 85; birds.u.value.set(tip.x + sc * 5, tip.y - sc * 9, tip.z, sc * 13); canvas.classList.toggle('plain', !!story?.lost);
  // The ring: everybody inside it will be hit.
  { const A = U.uAim.value, act = M.mode === 'give' || crumbs > 0 || story?.asked === 'give' ? 'give' : 'strike', quiet = story ? !['strike', 'give', 'any', 'tell'].includes(story.asked) && !doom.on : !!scene && !scene.free, tell = story?.asked === 'tell', r = tell ? 3.2 : M.mode === 'lift' ? 1.6 : RING[act]; A.x = ground.x; A.y = ground.z; A.z += (r - A.z) * Math.min(1, dt * 10); A.w += ((up_ && arrival >= 1 && onLand && riotCam < 0 ? (quiet ? 0 : 1) : 0) - A.w) * Math.min(1, dt * 8); const w = act === 'give' ? 1 : 0, C = U.uAimCol.value, k = 0.55 + 0.45 * (1 - night) + press * 0.6; C.lerp(tmp.set(1.5, mix(1.35, 1.0, w), mix(1.15, 0.28, w)).multiplyScalar(k), Math.min(1, dt * 8)); }
  // Its shadow by day, its light by night, and the hole it leaves in the clouds.
  { const fl = sim.vigil ? sim.vigil.f[sim.vigil.act] : null, vs = fl ? fl.s : 0, G = U.uGod.value, on = up_ ? 1 : 0, e = Math.min(1, dt * 12), sd = U.uSunDir.value, sl = Math.hypot(sd.x, sd.z) || 1; if (fl) { G.x += (fl.x - G.x) * e; G.y += (fl.z - G.y) * e; } else { G.x = ground.x; G.y = ground.z; } if (fl) U.uGodRot.value.set(Math.cos(fl.rot || 0), Math.sin(fl.rot || 0)); else U.uGodRot.value.set(-sd.z / sl, -sd.x / sl); U.uGodAsp.value = fl ? 1.45 : clamp(sl / Math.max(0.2, sd.y), 0.5, 1.6); G.z += ((vs || sc) - G.z) * Math.min(1, dt * 6); G.w += (on * (fl ? 0.8 : 0.42) - G.w) * Math.min(1, dt * 3);
    const gm = U.uGodMix.value, sh = sim.vigil ? sim.vigil.shape : g.shape, me = Math.min(1, dt * 7); gm.x += ((sh === 0) - gm.x) * me; gm.y += ((sh === 1) - gm.y) * me; gm.z += ((sh === 2) - gm.z) * me;
    const gl = on * (sim.vigil ? 0.35 : 0.10 + 0.25 * night), wm = g.giving ? 1 : 0; gift += (wm - gift) * Math.min(1, dt * 4); U.uGodLit.value.set(0.7 * mix(0.42, 1.5, gift) * gl, 0.7 * mix(0.54, 0.86, gift) * gl, 0.7 * mix(0.80, 0.30, gift) * gl);
    const V = post.vu, th = Math.tan(cam.fov * Math.PI / 360); cam.getWorldDirection(V.uFwd.value); V.uRt.value.setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(th * cam.aspect); V.uUp.value.setFromMatrixColumn(cam.matrixWorld, 1).multiplyScalar(th); V.uGodY.value = tip.y; shockT += dt; V.uShock.value.set(boltAt.x, boltAt.z, shockT * 62, Math.max(0, 1 - shockT / 2.1) * (shockT < 9 ? 1 : 0)); V.uBolt.value.copy(boltAt).setY(60); V.uShadowMap.value = null;
    const dusk = smooth(0.42, 0.58, sim.t) * (1 - night * 0.72), dawn = 1 - smooth(0.05, 0.2, sim.t); const thin = intro ? 0.8 : mix(0.5, 0.22, smooth(40, 110, view.dist)); V.uMist.value.set((0.0010 + 0.0044 * Math.max(dusk, dawn)) * thin, 0.085, (0.00005 + 0.00028 * dusk + 0.00010 * dawn) * thin, 0); V.uCl.value.set(92, 66, mix(0.585, 0.545, Math.max(dusk, night)), on * Math.max(0, 1 - arrival * 0.5)); }
  stones.update(dt, night, parts); loaves.update(sim); rock.update(sim.rock); U.uTrailT.value.set(sim.rock?.u ?? 0, sim.rock ? 1 : 0); ambientFx(dt); parts.update(dt); bolt.update(dt); shaft.update(sim.god.giving, ground, dt); wearT += dt; if (wearT > 1.5) { wearT = 0; pushWear(); }
  const ht = houses.tex.image.data; for (const h of world.houses) { ht[h.id * 4] = clamp(h.burn * 0.3, 0, 1); ht[h.id * 4 + 1] = clamp(h.char || 0, 0, 1); } houses.tex.needsUpdate = true;
  land.uni.uScorch.value.forEach((v, i) => { const s = sim.scorch[i]; if (s) v.set(s.x, s.z, Math.exp(-(sim.time - s.t) * 0.5), clamp(1 - (sim.time - s.t) / 500, 0, 1)); else v.w = 0; }); crops.uGod.value.set(ground.x, ground.z, up_ ? 0.5 + press * 0.5 : 0, 0);
  words(dt); if (frames % 2 === 0) who(); if (frames % 6 === 0) listen(dt);
  R.info.reset(); stage3.updateMatrixWorld(); renderShadow(); post.vu.uShadowMap = U.uShadowMap; splats(clock); post.pre.uniforms.uFocus.value.set(focalDepth(dt), (intro ? 0 : Math.min(0.30, view.dist * mix(0.0060, 0.0014, smooth(45, 95, view.dist)))) * (1 - 0.72 * crisp)); post.fin.uniforms.uTime.value = clock % 10; post.fin.uniforms.uFade.value = mix(0.45, 1, smooth(0, 0.3, clock)) * (doom.on ? 0.55 : 1) * (1 - dark);
  post.vol = post.vols[intro ? 0 : level]; // the sunset fills the screen with cloud: fewer steps through it from the first frame
  R.setRenderTarget(post.main); R.clear(); R.render(stage3, cam); post.render(); perf.cpu = performance.now() - c0;
}
// What a person standing where the camera is would hear.
function listen() {
  let near = 0, rite = 0, fear = 0, run = 0, rage = 0, all = 0; const c = [0, 0, 0], X = cam.position.x, Z = cam.position.z, reach = 30 + view.dist * 0.9;
  for (let i = 0; i < sim.n; i += 2) { if (sim.hidden[i]) continue; const w = 1 / (1 + ((sim.x[i] - X) ** 2 + (sim.z[i] - Z) ** 2) / (reach * reach)), st = sim.state[i]; all += w; near += w; if (st === S.RITE || st === S.SWARM && sim.vigil?.t > 3.4 && sim.speed[i] < 9) { rite += w; if (st === S.SWARM) c[Math.max(0, sim.vigil.fl[i])] += w; else if (sim.creed[i] < 3) c[sim.creed[i]] += w; } if (st === S.FLEE) fear += w; if (sim.speed[i] > 3) run += w; if (st === S.RIOT) rage += w; }
  const a = all || 1; let k = 0; for (const f of world.houses) if (f.burn > 0) k += 0.4;
  snd.set({ talk: clamp(near / 500, 0, 0.85) * (rite / a > 0.4 ? 0.25 : 1), hymn: clamp((rite / a - 0.12) * 1.7, 0, 1), creed: c.indexOf(Math.max(...c)), run: clamp(run / 420, 0, 1), fear: clamp(fear / a * 2, 0, 1), rage: clamp(rage / a * 2.2, 0, 1), gift: sim.god.giving ? 1 : 0, fire: clamp(night * 0.4 + people.nt / 5000 + k, 0, 1), near: there() ? (intro ? 1 : 0.45) : 0, move: M.seen ? clamp(sim.god.speed / 70, 0, 1) : 0, held: sim.god.held >= 0 ? 1 : 0, wind: 0.35 + 0.25 * smooth(60, 160, view.dist) });
}
function focalDepth(dt) {
  if (story || scene) { focus.lerp(tmp.set(view.x, 2.5, view.z), Math.min(1, dt * 6)); return Math.max(8, tmp.copy(focus).sub(cam.position).dot(cam.getWorldDirection(pv))); }
  if (riotCam >= 0) { focus.lerp(tmp.set(view.x, 4, view.z + 4), Math.min(1, dt * 3)); return Math.max(8, tmp.copy(focus).sub(cam.position).dot(cam.getWorldDirection(pv))); }
  const g = sim.god, i = g.held, k = view.dist < 70 ? smooth(view.dist * 0.75, view.dist * 0.3, Math.hypot(ground.x - view.x, ground.z - view.z)) : 0.5; if (i >= 0) tmp.copy(tip); else if (view.dist < 60 && (follow || hover >= 0)) { const j = follow ? friend : hover; tmp.set(sim.x[j], sim.y[j] + 1.4, sim.z[j]); } else tmp.set(mix(view.x, ground.x, k), 2.5, mix(view.z, ground.z, k));
  focus.lerp(tmp, Math.min(1, dt * 5)); return Math.max(8, tmp.copy(focus).sub(cam.position).dot(cam.getWorldDirection(pv)));
}
const vRight = new THREE.Vector3(), focus = new THREE.Vector3(view.x, 2, view.z); const cued = new Set(); let slow_ = 0; let hoverT = 0, warp = 1, slow = 0, fast = 0, raised = -99, locked = false;
// A fast display (100 Hz and more) gets every second refresh: an even 60 looks smoother than a 120 that is sometimes missed.
let tick0 = 0, skip = false; const beats = []; const perfT = [];
function loop(now) {
  requestAnimationFrame(loop); if (document.hidden) { last = tick0 = now; return; }
  const beat = now - tick0; tick0 = now; if (beat > 2 && beat < 60) { beats.push(beat); if (beats.length > 41) beats.shift(); } const hz = beats.length > 9 ? 1000 / [...beats].sort((a, b) => a - b)[beats.length >> 2] : 60; const every = hz > 100 ? Math.round(hz / 60) : 1; perf.hz = hz;
  if (every > 1 && now - last < (every - 0.5) * 1000 / hz) return;
  const ms = now - last, dt = Math.min(0.05, ms / 1000 || 0.016); last = now; perf.list.push(ms); if (perf.list.length > 240) perf.list.shift(); frame(dt);
  if (!q.has('q')) { slow = ms > 21 ? slow + 1 : Math.max(0, slow - 0.2); if (slow > 24 && level > 0 && clock > 0.7) { if (clock - raised < 12) locked = true; level--; slow = fast = 0; resize(); }
    // A busy moment on somebody's laptop should not cost them the picture for good.
    fast = ms < 18.5 ? fast + 1 : Math.max(0, fast - 6); if (fast > 1200 && level < top_ && !locked) { level++; fast = 0; raised = clock; resize(); } }
}
// ---- the opening act
const there = () => (M.seen || !!story || arrival < 1) && !story?.lost;
let story = null, sc = 2; if (!direct) { story = new Story({ sim, snd, get ground() { return ground; }, cam(o, p) { Object.assign(want, o); pull = p; if (!p) { Object.assign(view, want); for (const a in vel) vel[a] = 0; } }, landed: () => clock > 2.1, moved: () => travel, touch: () => M.touch || matchMedia('(hover: none)').matches, say: show, free() { Object.assign(want, HOME); pull = 0.8; skipEl.classList.remove('on'); last_ = clock; show('From here they carry on by themselves.', 'Do what you like', '', 6.5); }, dark(v) { darkTo = v; }, bread(x, z, n) { for (let k = 0; k < n; k++) { const a = sim.R() * 6.28, r = Math.sqrt(sim.R()) * 2.6; sim.grain.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, t: 2 + sim.R() * 1.2 }); } }, rumble(v) { if (!calm) shake = Math.max(shake, v); }, dust(x, z, n) { parts.dust(x, floorY(x, z), z, n); }, parts, floorY }); people.snapshot(sim); setTimeout(() => story && skipEl.classList.add('on'), 6000); }
skipEl.addEventListener('click', () => { if (story) { story.finish(); story = null; } });
for (const m of everything) { const v = m.visible; m.visible = true; m.userData.v0 = v; } R.compile(stage3, cam); for (const m of everything) m.visible = m.userData.v0;
window.__god = { U, scene: stage3, snd, hold: touchCam, sim, view, want, perf, M, R, world, parts, stones, post, frame, get level() { return level; }, get friend() { return friend; }, get attention() { return attention; }, get caption() { return [T.line, T.what]; }, get story() { return story; }, get tip() { return tip; }, get hover() { return hover; }, get onLand() { return onLand; }, get following() { return !!scene; }, cursorMesh: cursor.mesh, lastBolt: doom.p, trace: (x, y) => { const o = new THREE.Vector3(), w = trace(x, y, o); return { who: w, x: ground.x, z: ground.z, hit: [o.x, o.y, o.z] }; }, cam, set friend(i) { friend = i; follow = true; }, get night() { return night; }, get ground() { return ground; }, project: (x, y, z) => { const p = new THREE.Vector3(x, y, z).project(cam); return [(p.x * 0.5 + 0.5) * innerWidth, (0.5 - p.y * 0.5) * innerHeight]; } };
if (!manual) requestAnimationFrame((n) => { last = n; loop(n); });
