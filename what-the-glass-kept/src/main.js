import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadMocap } from './figures.js';
import { reach, palm, curl } from './figures_ik.js';
import { newPose, stand, look } from './poses.js';
import { buildRoom } from './room.js';
import { makePerson, makeDog, setGobo } from './people.js';
import { Mask, makeGlass, makeWorld, quad } from './glass.js';
import { Post } from './post.js';
import { COMMON, SUN } from './glsl.js';
import { Sound } from './sound.js';
import SCRIPT from './script.json';
import WORLDS from './worlds.json';
import META from './attic.json';

const Q = new URLSearchParams(location.search), canvas = document.getElementById('c'), away = document.getElementById('away'), sr = document.getElementById('sr');
const V3 = T.Vector3, v = (x = 0, y = 0, z = 0) => new V3(x, y, z), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, lerp = (a, b, k) => a + (b - a) * k, damp = (a, b, r, dt) => lerp(a, b, 1 - Math.exp(-r * dt));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let r; try { r = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }); } catch { document.getElementById('no').style.display = 'grid'; throw new Error('WebGL 2 unavailable'); }
r.autoClear = true; r.outputColorSpace = T.LinearSRGBColorSpace; r.setClearColor(0, 1); r.info.autoReset = false;

const KEYS = ['umhlanga', 'spruit', 'stierberg', 'kiara'];
const PLACE = {
  umhlanga: { el: 1.93, yaw: 7, sun: [1.5, 0.78, 0.5], haze: [0.62, 0.42, 0.36], hk: 0.012, exp: 1.0, amb: 'sea', key: 0, grass: 0.032, far: 6, name: 'sea', live: [0, -13, 1, 0], tint: [1.06, 1.0, 0.95] },
  spruit: { el: 7.91, yaw: 6, sun: [1.65, 1.08, 0.48], haze: [0.66, 0.50, 0.27], hk: 0.012, exp: 1.0, amb: 'birds', key: 3, grass: 0.13, far: 14, name: 'morning', live: [14, 0, 0, 1], tint: [1.16, 1.0, 0.76] },
  stierberg: { el: 2.99, yaw: 6, sun: [1.5, 1.02, 0.66], haze: [0.55, 0.52, 0.5], hk: 0.016, exp: 0.95, amb: 'wind', key: -2, grass: 0.06, far: 11, name: 'winter', live: [14, 0, 0, 0.5], tint: [1.05, 1.0, 0.97] },
  kiara: { el: 3.69, yaw: 7, sun: [1.65, 1.0, 0.42], haze: [0.5, 0.34, 0.17], hk: 0.015, exp: 1.2, amb: 'wind', key: 5, grass: 0.028, far: 3.2, name: 'valley', live: [14, 0, 0, 0.45], tint: [1.12, 1.0, 0.86] },
};

const vec = (n) => ({ value: n }), white = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); white.needsUpdate = true;
const U = {
  uTime: vec(0), uMir: vec(1), uCam: vec(v()), uFlame: vec(v(...META.flame)), uCandle: vec(v()), uMoon: vec(v()), uGlow: vec(v()), uSunP: vec(v(0, 8, -30)), uSunC: vec(v(1, 0.8, 0.6)), uSunI: vec(0), uGoboVP: vec(new T.Matrix4()), tGobo: vec(white), tMask: vec(white), uFogA: vec(0), uFogF: vec(0), uDust: vec(1), uHint: vec(0), uBreath: vec(0),
  tRefl: vec(white), uWorld: vec(0), uBulb: vec(Array.from({ length: 4 }, () => new T.Vector4())), uInvVP: vec(new T.Matrix4()), uVSun: vec(v(1, 1, 1)), uVSunDir: vec(v(0, 0.1, -1)), uHaze: vec(v()), uHazeK: vec(0.01), uSH: vec(Array.from({ length: 9 }, () => v())), uSqueezeG: vec(new T.Vector2()), uDogLift: vec(0),
  tWorld: vec(white), uYaw: vec(6), uZoom: vec(1.3), uSunEl0: vec(4), uWExp: vec(1), uSnow: vec(0), uGrass: vec(0), uWTint: vec(v(1, 1, 1)), uLive: vec(new T.Vector4()), uFace: vec(new T.Vector4()), uBehind: vec(new T.Vector3()), uFeet: vec(Array.from({ length: 8 }, () => v())),
};
const post = new Post(r, U); U.tRefl.value = post.refl.texture;
const mask = new Mask(r), sound = new Sound();
const gobo = new T.WebGLRenderTarget(1024, 1024, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, samples: 4 }); U.tGobo.value = gobo.texture;
const cam = new T.PerspectiveCamera(36, 1, 0.05, 400), gcam = new T.PerspectiveCamera(1.72, 1, 120, 260);
const roomS = new T.Scene(), glassS = new T.Scene(), reflS = new T.Scene(), peopleS = new T.Scene();

// ---- loading
const ld = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), tl = new T.TextureLoader(), A = import.meta.env.BASE_URL + 'a/';
const tx = (n, mip = true) => new Promise((ok, no) => tl.load(A + n + '.webp', (t) => { t.colorSpace = T.NoColorSpace; t.generateMipmaps = mip; if (!mip) t.minFilter = T.LinearFilter; ok(t); }, undefined, no));
const NAMES = ['woman', 'man', 'oldman', 'oldwoman', 'girl', 'boy', 'friend'];
const texN = ['floor', 'floor_n', 'plaster', 'plaster_n', 'roof', 'roof_n', 'beam'];
// Shaders work in linear light; the packed textures are sRGB.
ld.register(() => ({ name: 'srgb' }));
const people = {}; let things, room, dog = null, mc;
const again = (f) => f().catch(() => new Promise((ok) => setTimeout(ok, 1500)).then(f)); // one retry for a dropped connection
// First the room and the dusty glass; whoever stands in it, the places and the people arrive while the visitor wipes.
const [attic, lm, tt] = await Promise.all([ld.loadAsync(A + 'attic.glb'), tx('lm'), Promise.all(texN.map((n) => tx(n)))]);
lm.flipY = false; lm.needsUpdate = true;
const tex = { lm }; texN.forEach((n, i) => { tex[n] = tt[i]; if (!n.endsWith('_n')) tex[n].colorSpace = T.SRGBColorSpace; tex[n].needsUpdate = true; });
room = buildRoom(attic, tex, META, U); things = room.things; roomS.add(room.group);
const wt = KEYS.map(() => white), glass = makeGlass(U, wt); glassS.add(glass);
const world = makeWorld(U); peopleS.add(world); world.visible = false;
// Eight guesses at the visitor. The mirror starts with any of them and tries another when it is wiped again.
const SELVES = 8; let self = Q.has('me') ? +Q.get('me') % SELVES : Math.floor(Math.random() * SELVES); const got = { selves: false, places: false, people: false };
const addPerson = async (key, file, tint) => { const g = await again(() => ld.loadAsync(A + file + '.glb')); const p = makePerson(g, mc, U, tint); p.root.visible = false; peopleS.add(p.root); people[key] = p; return p; };
const SELF_TINT = { skin: 0x4a3a32 };
function become(k) { for (let i = 0; i < SELVES; i++) if (people['s' + i]) people['s' + i].root.visible = false; self = k; people.you = people['s' + k]; people.you.root.visible = true; }
const rest = (async () => {
  mc = await again(() => loadMocap(A + 'mocap')); await addPerson('s' + self, 's' + self, SELF_TINT); become(self); got.selves = true;
  await Promise.all(KEYS.map(async (n, i) => { const t = await again(() => tx(n)); t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.anisotropy = 4; wt[i] = t; glass.material.uniforms['w' + i].value = t; })); got.places = true;
  await Promise.all([...Array(SELVES).keys()].filter((i) => i !== self).map((i) => addPerson('s' + i, 's' + i, SELF_TINT))); got.guesses = true;
  await Promise.all([...NAMES.map((n) => addPerson(n, n, {})), ld.loadAsync(A + 'dog.glb').then((g) => { dog = makeDog(g, U); dog.root.visible = false; peopleS.add(dog.root); })]); got.people = true;
  roomS.add(buildRoom(await ld.loadAsync(A + 'attic2.glb'), tex, META, U, true).group); window.ready = 1;
})().catch((e) => { console.error(e); });

// ---- candle flame + dust in the air
const flame = new T.Mesh(new T.PlaneGeometry(0.052, 0.088), new T.ShaderMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, uniforms: { ...U, k: vec(1) }, vertexShader: 'attribute vec4 o;varying vec2 u;uniform vec3 uCam;uniform float uMir,uTime;void main(){u=uv;vec3 c=o.xyz;c.z*=uMir;vec3 f=normalize(vec3(uCam.x-c.x,0.,uCam.z-c.z));vec3 s=vec3(f.z,0.,-f.x);float b=uv.y*uv.y;vec3 p=c+s*(position.x+b*.006*sin(uTime*5.1+o.w*3.+sin(uTime*2.3+o.w)*2.))+vec3(0.,position.y+.004,0.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}', fragmentShader: 'varying vec2 u;uniform float k,uTime;void main(){vec2 p=(u-.5)*vec2(2.,2.);float y=p.y*.5+.5;float w=.36*sqrt(max(y-.12,0.))*(1.-smoothstep(.25,.95,y))*2.1;float d=abs(p.x)-w*.62;float f=smoothstep(.07,-.16,d)*smoothstep(.10,.24,y);vec3 c=mix(vec3(9.,3.1,.7),vec3(16.,10.,4.2),smoothstep(.0,-.2,d))*f;c=mix(c,vec3(.25,.5,1.6)*f,smoothstep(.34,.14,y));gl_FragColor=vec4(c*k,1.);}' }));
flame.geometry = (() => { const g = new T.InstancedBufferGeometry(); g.index = flame.geometry.index; g.attributes = flame.geometry.attributes; const o = []; META.tips.forEach((t, i) => o.push(t[0], t[1] + 0.024, t[2], i * 1.7)); g.setAttribute('o', new T.InstancedBufferAttribute(new Float32Array(o), 4)); g.instanceCount = META.tips.length; return g; })();
flame.frustumCulled = false; flame.renderOrder = 5; roomS.add(flame);
const N = 900, mg = new T.BufferGeometry(), mp = new Float32Array(N * 3), ms = new Float32Array(N); for (let i = 0; i < N; i++) { mp.set([(Math.random() - 0.5) * 4.4, Math.random() * 2.9, Math.random() * 5.6 + 0.1], i * 3); ms[i] = Math.random(); }
mg.setAttribute('position', new T.BufferAttribute(mp, 3)); mg.setAttribute('s', new T.BufferAttribute(ms, 1));
const motes = new T.Points(mg, new T.ShaderMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, uniforms: { ...U, uPx: vec(900) }, vertexShader: `${COMMON}${SUN}attribute float s;uniform float uTime,uPx;uniform vec3 uFlame,uCandle,uMoon;varying vec3 c;void main(){vec3 p=position;float t=uTime*(.02+.03*s);p+=vec3(sin(t*3.+s*40.),sin(t*2.1+s*70.),cos(t*2.6+s*20.))*.16;p.y=mod(p.y-uTime*.006*(s+.3),2.9);float d=distance(p,uFlame);float m=sunMask(p);vec3 a=normalize(vec3(-.50,.62,-1.));float ml=length(cross(p-vec3(-1.98,1.92,-.16),a));c=uCandle*.010/(d*d+.10)+uSunC*uSunI*m*.55*(.3+s)+uMoon*.10*smoothstep(.36,.26,ml);vec4 q=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=clamp(uPx*(.0016+.0030*s*s)/-q.z,1.,7.);}`, fragmentShader: 'varying vec3 c;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(c*smoothstep(.5,.1,d),1.);}' })); motes.frustumCulled = false; roomS.add(motes);

// ---- input
const ptr = { x: 0, y: 0, nx: 0, ny: 0, gx: 0, gy: 1.3, on: false, down: false, moved: 0, touch: false, inGlass: false, lx: null, ly: null }; const ray = new T.Raycaster(), P0 = new T.Plane(v(0, 0, 1), 0), hit = v();
const inside = (x, y, m = 0) => { const a = Math.abs(x) - 0.75, b = 0.32 - y; let d = Math.max(a, b); if (y > 1.72) d = (Math.hypot(x / 0.75, (y - 1.72) / 0.82) - 1) * 0.75; return d < -m; };
function locate(e) {
  ptr.x = e.clientX; ptr.y = e.clientY; ptr.nx = (e.clientX / innerWidth) * 2 - 1; ptr.ny = 1 - (e.clientY / innerHeight) * 2; ptr.touch = e.pointerType === 'touch'; ptr.on = true; ptr.moved = S.t;
  ray.setFromCamera({ x: ptr.nx, y: ptr.ny }, cam); if (ray.ray.intersectPlane(P0, hit)) { ptr.gx = hit.x; ptr.gy = hit.y; ptr.inGlass = inside(hit.x, hit.y); }
}
canvas.addEventListener('pointermove', (e) => { for (const q of e.getCoalescedEvents?.() || [e]) { locate(q); onMove(); } });
canvas.addEventListener('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); locate(e); ptr.down = true; ptr.lx = null; sound.start(); onDown(); onMove(); });
const up = () => { if (!ptr.down) return; ptr.down = false; ptr.lx = null; onUp(); }; canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up); canvas.addEventListener('lostpointercapture', up);
canvas.addEventListener('pointerleave', () => { if (!ptr.down) { ptr.on = false; ptr.lx = null; } });
away.addEventListener('click', () => { if (S.name === 'vision') go('turn'); else if (S.name === 'after') go('restart'); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.name === 'vision') go('turn'); });

// ---- state
const S = { name: 'dust', t: 0, s: 0, wiped: 0, cells: new Set(), text: [], place: null, thing: null, strokes: [], cur: null, bulbs: [1, 1, 1, 1], hoverThing: null, cast: [], idle: 0, note: '' };
let quality = +(Q.get('q') || 1), T_ = 0;
const L = { candle: 1, candleT: 1, moon: 1, sun: 0, sunT: 0, fogA: 0, fogAT: 0, fogF: 0, fogFT: 0, dust: 1, dustT: 1, exp: 1, fade: 1 };
const C = { pos: v(-0.34, 1.36, 1.30), look: v(-0.36, 1.37, 0), tp: v(0.0, 1.45, 4.1), tl: v(0, 1.33, 0), rate: 0.5, yaw: 0, yawT: 0 };
const say = (t) => { sr.textContent = t; };
function button(t) { if (t) away.textContent = t; away.classList.toggle('show', !!t); away.tabIndex = t ? 0 : -1; }

// Finger writing: single-stroke Hershey letters, written into the fog at the speed of a hand.
function write(lines, y, size, ch = 2, rad = 0.0085, speed = 1.7, delay = 0) {
  const sc = size / 21; let t = T_ + delay; say(lines.join(' '));
  lines.forEach((ln, k) => {
    let w = 0; for (const c of ln) { const g = SCRIPT[c] || SCRIPT[' ']; w += g[1] - g[0]; } let x = -w * sc / 2; const by = y - k * size * 1.75;
    for (const c of ln) {
      const g = SCRIPT[c] || SCRIPT[' ']; x -= g[0] * sc;
      for (const st of g[2]) for (let i = 1; i < st.length; i++) { const a = st[i - 1], b = st[i], sl = 0.12; const n = 1; const jx = Math.sin(x * 40 + k) * 0.002; const X0 = x + (a[0] - a[1] * sl) * sc, Y0 = by - a[1] * sc + jx, X1 = x + (b[0] - b[1] * sl) * sc, Y1 = by - b[1] * sc + jx; const d = Math.hypot(X1 - X0, Y1 - Y0); S.text.push({ t, a: [X0, Y0, X1, Y1], rad, ch }); t += (d / speed) / n; }
      t += 0.016; x += g[1] * sc;
    }
    t += 0.12;
  }); S.textEnd = t; return t - T_;
}
const drips = []; const fadeText = () => { S.text.length = 0; S.fadeB = 1.6; };

function brush(rad, ch, v1 = 1) { if (ptr.lx === null) { ptr.lx = ptr.gx; ptr.ly = ptr.gy; } mask.add(ptr.lx, ptr.ly, ptr.gx, ptr.gy, rad, ch, v1); ptr.lx = ptr.gx; ptr.ly = ptr.gy; }
function onMove() {
  if (S.name === 'dust' && ptr.inGlass && (ptr.down || !ptr.touch)) {
    const x0 = ptr.lx ?? ptr.gx, y0 = ptr.ly ?? ptr.gy, n = Math.ceil(Math.hypot(ptr.gx - x0, ptr.gy - y0) / 0.04) + 1; brush(0.115, 0); S.wiping = T_;
    for (let i = 0; i <= n; i++) { const x = lerp(x0, ptr.gx, i / n), y = lerp(y0, ptr.gy, i / n); for (const [dx, dy] of [[0, 0], [0.06, 0], [-0.06, 0], [0, 0.06], [0, -0.06]]) if (inside(x + dx, y + dy)) S.cells.add(Math.round((x + dx) / 0.1) + ',' + Math.round((y + dy) / 0.1)); }
    sound.wipe();
  } else if (S.name === 'lines' && ptr.down && S.cur && ptr.gy > 0.3) {
    ptr.gx = clamp(ptr.gx, -0.72, 0.72); ptr.gy = clamp(ptr.gy, 0.34, 2.45);
    const last = S.cur[S.cur.length - 1]; if (Math.hypot(ptr.gx - last[0], ptr.gy - last[1]) > 0.006) { brush(0.019, 1); S.cur.push([ptr.gx, ptr.gy]); S.idle = 0; sound.wipe(0.5); }
  } else if (S.name === 'who' && S.s > 1.2 && ptr.inGlass && (ptr.down || !ptr.touch)) {
    const d = Math.hypot(ptr.gx - (ptr.lx ?? ptr.gx), ptr.gy - (ptr.ly ?? ptr.gy)); brush(0.13, 1); S.path += Math.min(d, 0.3); if (d > 0.01) S.idle = 0; S.wiping = T_; sound.wipe(0.8);
  } else if (S.name === 'reflect' && ptr.inGlass) ptr.lx = null;
}
function onDown() {
  if (S.name === 'lights' && S.s > 1.2) { let b = -1, bd = 0.2; U.uBulb.value.forEach((q, i) => { const d = Math.hypot(ptr.gx - q.x, ptr.gy - q.y); if (S.bulbs[i] > 0 && d < bd) { bd = d; b = i; } }); if (b >= 0 && S.bulbs.filter((x) => x > 0).length > 1) { S.bulbs[b] = 0; sound.note(PLACE[KEYS[b]].key - 12, 0.25); const left = S.bulbs.map((x, i) => (x > 0 ? i : -1)).filter((i) => i >= 0); if (left.length === 1) { S.place = KEYS[left[0]]; S.lit = T_; sound.key(PLACE[S.place].key); sound.note(PLACE[S.place].key, 0.5); } } }
  if (S.name === 'things' && S.s > 0.8) { const k = pick(); if (k) { S.thing = k; sound.note(PLACE[S.place].key + 7, 0.5); S.s = 100; } }
  if (S.name === 'lines' && S.s > 1 && ptr.gy > 0.25 && Math.abs(ptr.gx) < 0.8 && S.strokes.length < 5) { ptr.gx = clamp(ptr.gx, -0.72, 0.72); S.cur = [[ptr.gx, ptr.gy]]; brush(0.019, 1); S.idle = 0; }
}
function onUp() {
  if (S.name === 'lines' && S.cur) {
    const p = S.cur, ys = p.map((q) => q[1]), xs = p.map((q) => q[0]); const h = Math.max(...ys) - Math.min(...ys), w = Math.max(...xs) - Math.min(...xs); let len = 0, turn = 0; for (let i = 1; i < p.length; i++) { len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); }
    S.cur = null; S.idle = 0; if (len < 0.05) return; const m = xs.reduce((a, b) => a + b, 0) / xs.length; S.strokes.push({ x: m, h: Math.max(h, w * 0.6), top: Math.max(...ys), bot: Math.min(...ys), wave: len / Math.max(0.05, Math.hypot(p[p.length - 1][0] - p[0][0], p[p.length - 1][1] - p[0][1])) }); drips.push({ x: p.reduce((a, b) => (b[1] < a[1] ? b : a))[0], y: Math.min(...ys), v: 0.02 + Math.random() * 0.05, l: 0.05 + Math.random() * 0.14 }); sound.note(PLACE[S.place].key + [0, 4, 7, 11, 14][S.strokes.length - 1], 0.45);
  }
}
const _r = new T.Raycaster();
function pick() { _r.setFromCamera({ x: ptr.nx, y: ptr.ny }, cam); let best = null, bd = 1e9; for (const k in things) { const b = things[k].box.clone().expandByScalar(ptr.touch ? 0.09 : 0.035); if (_r.ray.intersectBox(b, hit)) { const d = hit.distanceTo(cam.position); if (d < bd) { bd = d; best = k; } } } return best; }

// ---- who comes
const you = { x: 0, z: 0.62, yaw: Math.PI, lookX: 0, lookY: 0, wR: 0, wL: 0, hand: v(0.2, 1.3, 0.05), turn: 0, walk: 0 };
const IDLE = ['111_28', '113_21', '77_02', '82_08']; const orig = {};
function idleLayer(clip, t, w = 1) { const c = mc.clips[clip]; orig[clip] ||= [mc.data[c.off] / 4000, mc.data[c.off + 2] / 4000]; return { clip, t, w, loop: 'pingpong', yaw: -c.face, origin: orig[clip] }; }
function gait(clip, t, w = 1) { const c = mc.clips[clip], [s, l] = c.loop; const f = (t * 30) % l, i = c.off + s * mc.stride, e = c.off + (s + l) * mc.stride; const k = f / l, X = lerp(mc.data[i], mc.data[e], k) / 4000, Z = lerp(mc.data[i + 2], mc.data[e + 2], k) / 4000; return { clip, t: (s + f) / 30, w, yaw: -c.dir, origin: [X, Z] }; }
const VCAM = { x: 0, y: 1.45, z: 3.0 }; let YZ = 1.6;
const WIDE = { adult: 0.27, elder: 0.27, child: 0.20, dog: 0.25 };
function castFrom() {
  const cast = [], pool = { child: ['girl', 'boy'], elder: ['oldman', 'oldwoman'], adult: ['woman', 'man', 'friend'] }, used = new Set(); YZ = 1.6 + 0.24 * Math.max(0, S.strokes.length - 1);
  const yh = 1.66 * VCAM.z / (VCAM.z + 1.6), take = (k) => { for (const q of [k, 'adult', 'elder', 'child']) for (const n of pool[q]) if (!used.has(n)) { used.add(n); return n; } };
  for (const s of S.strokes) {
    const f = s.h / yh, dg = f < 0.36 && dog && !used.has('dog'), who = dg ? 'dog' : f < 0.74 ? take('child') : take(s.wave > 1.16 ? 'elder' : 'adult'); if (dg) used.add('dog');
    if (who) cast.push({ who, x: s.x * 1.4, kind: dg ? 'dog' : pool.child.includes(who) ? 'child' : pool.elder.includes(who) ? 'elder' : 'adult' });
  }
  // They keep the order and roughly the gaps you drew. You take the widest place left between them.
  const xs = cast.map((c) => c.x); let bx = 0, best = -1; for (let x = -0.7; x <= 0.71; x += 0.05) { const d = Math.min(9, ...xs.map((q) => Math.abs(q - x))) - Math.abs(x) * 0.3; if (d > best) { best = d; bx = x; } }
  const row = [{ x: cast.length ? bx : 0, me: 1, kind: 'adult' }, ...cast].sort((p, q) => p.x - q.x); let x = 0, prev = row[0].x; const open = S.thing === 'ukulele' ? 1.10 : 0.86;
  row.forEach((p, i) => { const raw = p.x; if (i) { const m = (WIDE[row[i - 1].kind] + WIDE[p.kind]) * open; x += clamp(raw - prev, m, m + 0.09); } p.x = x; prev = raw; }); const mid = x / 2;
  for (const p of row) { p.x -= mid; if (p.me) S.youX = p.x; } S.row = row; S.half = mid; YZ = Math.max(YZ, VCAM.z * ((mid + 0.24) / 0.70 - 1)); return cast; // far enough back for everyone to fit the glass
}
const keep = {};
function keepsake() {
  for (const k in keep) keep[k].visible = false; const k = S.thing; if (k !== 'ship') return;
  if (!keep[k]) {
    const g = new T.Group(), b = things[k].box, c = b.getCenter(v()); for (const m of things[k].meshes) { const map = m.material.uniforms.map.value, base = people.you.meshes[people.you.meshes.length - 1].userData.mat; const mat = new T.ShaderMaterial({ defines: map ? { MAP: 1 } : {}, uniforms: { ...U, map: { value: map }, tint: { value: new T.Color(0xffffff) }, uHair: { value: 0 }, uSkin: { value: 0 }, uSqueeze: { value: new T.Vector2() }, ...(k === 'ship' ? { uHazeK: { value: 0.0042 }, uGrass: { value: -1e3 } } : {}) }, vertexShader: base.vertexShader, fragmentShader: base.fragmentShader, side: T.DoubleSide }); const o = new T.Mesh(m.geometry, mat); o.matrixAutoUpdate = false; o.matrix.makeTranslation(-c.x, -b.min.y, -c.z).multiply(m.matrixWorld); o.frustumCulled = false; g.add(o); }
    keep[k] = g; peopleS.add(g);
  }
  const g = keep[k]; g.visible = true;
  if (k === 'ship') { g.scale.setScalar(34); return; }
}

function setPlace(k) { const p = PLACE[k], i = KEYS.indexOf(k); U.tWorld.value = wt[i]; WORLDS[k].sh.forEach((c, j) => U.uSH.value[j].set(...c)); U.uYaw.value = p.yaw * (S.strokes.reduce((a, s) => a + s.x, 0) > 0 ? -1 : 1); U.uSunEl0.value = p.el; U.uVSun.value.set(...p.sun).multiplyScalar(1.5); U.uHaze.value.set(...p.haze); U.uHazeK.value = p.hk; U.uWExp.value = p.exp; U.uGrass.value = p.grass; U.uWTint.value.set(...p.tint); U.uLive.value.set(...p.live); U.uSunC.value.set(...p.sun); const a = U.uYaw.value * Math.PI / 180, e = (p.el / 1.3 + 4) * Math.PI / 180; U.uVSunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); }

function go(n) {
  S.name = n; S.s = 0; S.idle = 0; ptr.lx = null;
  if (n === 'reflect') { L.dustT = 0.05; sound.bed(1); }
  if (n === 'who') { L.fogAT = 1; L.fogFT = 1; S.path = 0; S.wrote = false; S.swapped = false; mask.u.clr.value = 1; mask.flush(); }
  if (n === 'lights') { L.fogAT = 1; L.fogFT = 1; S.bulbs = [1, 1, 1, 1]; S.lit = 0; C.tp.set(0, 1.43, 3.35); C.tl.set(0, 1.38, 0); C.rate = 0.6; U.uBulb.value.forEach((b, i) => { b.set([-0.40, -0.14, 0.15, 0.42][i], [1.18, 0.86, 1.22, 0.90][i], 0, 0); }); S.wrote = false; mask.u.clr.value = 1; mask.flush(); }
  if (n === 'things') { fadeText(); C.tp.set(0.0, 1.52, 4.15); C.tl.set(0, 1.02, 0); C.rate = 0.7; S.wrote = false; }
  if (n === 'lines') { fadeText(); C.tp.set(VCAM.x, VCAM.y, VCAM.z); C.tl.set(0, 1.36, 0); C.rate = 0.7; S.wrote = false; S.strokes = []; }
  if (n === 'dark') { S.vt = 0; U.uBulb.value.forEach((b) => { b.z = b.w = 0; }); fadeText(); L.candleT = 0; sound.blow(); S.cast = castFrom(); setPlace(S.place); you.x = S.youX; you.z = YZ; keepsake(); prepare(); }
  if (n === 'open') { U.uWorld.value = 1; world.visible = true; L.sunT = 1; C.tp.set(0.0, 1.50, 3.75); C.tl.set(0, 1.20, 0); C.rate = 0.35; sound.open(PLACE[S.place], S.thing); say(''); }
  if (n === 'vision') { button(''); }
  if (n === 'turn') { button(''); C.yawT = Math.PI; sound.turn(); }
  if (n === 'back') { C.yawT = 0; }
  if (n === 'after') { C.tp.set(0, 1.44, 3.1); C.tl.set(0, 1.38, 0); C.rate = 0.6; const k = S.strokes.length, num = ['no', 'one', 'two', 'three', 'four', 'five'][k]; const small = S.cast.filter((c) => c.kind === 'child' || c.kind === 'dog').length; const l = k === 0 ? [`The whole ${PLACE[S.place].name}`, 'was yours.'] : [`You drew ${num} line${k > 1 ? 's' : ''}.`]; if (k === 1 && small) l.push('A small one.'); else if (small) l.push(small === k ? 'All of them small.' : small === 1 ? 'One of them was small.' : `${['', '', 'Two', 'Three', 'Four'][small]} of them were small.`); mask.u.clr.value = 1; mask.flush(); L.fogAT = 1; L.fogFT = 1; S.note = l; S.wrote = false; }
  if (n === 'restart') { button(''); L.fadeT = 0; }
}
function prepare() {
  for (const k of NAMES) people[k].root.visible = false; if (dog) dog.root.visible = false; U.uFeet.value.forEach((f) => f.set(0, 0, 0));
  you.auth ||= newPose(); you.go = 0; you.yaw = Math.PI; you.hold = 0;
  S.cast.forEach((c, i) => {
    const f = c.f = c.who === 'dog' ? dog : people[c.who]; f.root.visible = true; c.auth = newPose(); c.i = i; c.z = YZ + (c.kind === 'child' || c.kind === 'dog' ? -0.10 : S.thing === 'ukulele' ? 0.08 : 0.17 + (i % 2) * 0.12); c.arr = 0; c.px = c.x; c.pz = c.z; c.yaw = Math.PI; c.lookK = 0;
    c.side = i % 2 ? -0.7 : 0.7; if (S.thing === 'suitcase') { c.pz = c.z + 9 + i * 1.6; c.px = c.x * 1.5 + (c.x >= S.youX ? 0.35 : -0.35); }
  });
}

// ---- figures, every frame
const tmp = v(), tmp2 = v(), ay = v(0, 1, 0), UP = v(0, 1, 0), FWD = v(0, 0, -1); you.auth = newPose(); you.lean = 0; you.c = 0.4;
const HP = v(), toward = (yaw, dx) => (dx * Math.cos(yaw) > 0 ? 'Left' : 'Right');
const breath = (i = 0) => idleLayer(IDLE[i % 4], T_ * 0.6 + i * 2.1);
const STRIDE = () => { const c = mc.clips['37_01']; return c.stride / (c.loop[1] / 30) * 0.98; };
function swayPose(p, kind, t, k) { const w = Math.sin(t * 1.72), a = kind === 'child' ? 1.35 : kind === 'elder' ? 0.7 : 1; stand(p, { c: w * 0.95 * a * k, lean: -w * 3.6 * a * k, el: 12, er: 12, stoop: kind === 'elder' ? 6 : 2, s: 2.6 }); p.hip.y += Math.abs(Math.cos(t * 1.72)) * 0.006 * k; }
function place(f, x, z, yaw) { f.root.position.set(x, 0, z); f.root.rotation.y = yaw; }

function moveYou(dt) {
  if (!people.you) return; const f = people.you, V = U.uWorld.value > 0.5, vt = S.vt, alone = V && !S.cast.length, still = S.name === 'turn' && S.s > 1, th = still ? 'still' : S.thing; let layers = [breath(0)], walk = 0;
  const aX = ptr.on ? clamp(ptr.gx, -1.1, 1.1) : Math.sin(T_ * 0.23) * 0.12, aY = ptr.on ? clamp(ptr.gy, 0.4, 2.4) : 1.45; you.auth.w = 1;
  if (!V) {
    const near = S.name === 'dust', refl = S.name === 'reflect' || S.name === 'who', tz = near ? 0.50 : refl ? (S.s > 3 || S.guess ? 0.80 : 0.50) : 1.6, tx = near || refl ? clamp(aX * 0.34 - 0.06, -0.30, 0.24) : S.name === 'dark' ? S.youX : clamp(aX * 0.12, -0.1, 0.1);
    you.x = damp(you.x, tx, 1.5, dt); you.z = damp(you.z, tz, 1.1, dt); you.yaw = Math.PI; you.lean = damp(you.lean, clamp((aX - you.x) * 9, -7, 7), 2.4, dt); you.c = damp(you.c, clamp((aX - you.x) * 1.1, -0.8, 0.8), 1.8, dt);
    stand(you.auth, { c: -you.c, lean: -you.lean, stoop: 2 + clamp((1.35 - aY) * 5, -1, 5) });
  } else if (still) { you.x = S.youX; you.z = YZ; you.yaw = Math.PI; stand(you.auth, { c: 0.5 }); }
  else if (th === 'ship' || (alone && th === 'suitcase')) {
    const turn = ss(alone ? 3.5 : 2.5, alone ? 6.5 : 5, vt); you.yaw = alone ? Math.PI * (1 - turn) : 0; const st = alone ? 6 : 8.5; if (vt > st) walk = ss(0, 1.4, vt - st) * ss(0, 1.1, PLACE[S.place].far + YZ - you.z);
    you.z += walk * dt * STRIDE() * f.hipH * 0.9; stand(you.auth, { c: 0.5, el: 10, er: 10 }); you.auth.w = 1 - walk; if (walk > 0) layers = [{ ...breath(0), w: Math.max(0.001, 1 - walk) }, { ...gait('37_01', vt * 0.9), w: walk }]; you.lean = 0;
    if (alone && th === 'ship') { const o = ss(0, 3, vt - st - 9); if (o > 0) stand(you.auth, { c: 0.3, l: lerp(76, -14, o), r: lerp(76, -14, o), fl: -6 * o, fr: -6 * o, el: lerp(13, 9, o), er: lerp(13, 9, o), stoop: 2 - 6 * o }); }
  } else if (th === 'ukulele') {
    if (alone) { const d = ss(2, 6, vt) * (1 - 0.8 * ss(34, 40, vt)), w = Math.sin(vt * 1.25), o = ss(4, 9, vt) * (1 - ss(32, 38, vt)); you.yaw = Math.PI + ss(7, 30, vt) * Math.PI * 2; stand(you.auth, { c: w * 0.95 * d, lean: -w * 4 * d, l: lerp(76, 44 + w * 10, o), r: lerp(76, 44 - w * 10, o), fl: -6 * o, fr: -6 * o, el: 13 + 12 * o, er: 13 + 12 * o, stoop: 2 - 4 * o, s: 2.6 }); }
    else swayPose(you.auth, 'adult', vt, ss(1, 4, vt) * 0.95 + 0.05);
  } else stand(you.auth, { c: 0.55 });
  // where the eyes go
  const fc = Math.cos(you.yaw); let ly = clamp((aX - you.x) * 0.5, -0.6, 0.6) * fc, lp = clamp((1.5 - aY) * 0.4, -0.35, 0.45), lr = 0;
  if (V) { ly *= 0.25; lp *= 0.2; const n = S.near; if (n) { const k = still ? 1 : th === 'suitcase' ? ss(0.6, 2.4, n.arr) * (1 - 0.6 * ss(11, 14, n.arr)) : ss(8, 10.5, vt) * (1 - ss(17, 20, vt)), low = n.kind === 'child' || n.kind === 'dog'; ly = lerp(ly, Math.sign(n.px - you.x) * fc * (low ? 0.62 : 0.72), k); lp = lerp(lp, low ? 0.42 : 0.06, k); lr = Math.sign(n.px - you.x) * -fc * 0.10 * k; } if (alone && th !== 'ukulele') lp = -0.10 * ss(6, 10, vt); }
  you.lookX = damp(you.lookX, ly, 2.6, dt); you.lookY = damp(you.lookY, lp, 2.6, dt); you.lookR = damp(you.lookR || 0, lr, 2, dt); look(f.extra, you.lookX, you.lookY, you.lookR);
  place(f, you.x, you.z, you.yaw); f.pose(layers, { auth: you.auth }); f.root.updateMatrixWorld(true);
  if (!V) { // his palm comes to the glass exactly where yours is
    const touch = ptr.on && ptr.inGlass && (((S.name === 'dust' || S.name === 'who') && T_ - (S.wiping ?? -9) < 0.7) || (S.name === 'reflect' && (S.s < 3.2 || ptr.down))), right = ptr.gx > you.x + (you.wR > you.wL ? -0.14 : 0.14);
    you.wR = damp(you.wR, touch && right ? 1 : 0, touch ? 7 : 2.2, dt); you.wL = damp(you.wL, touch && !right ? 1 : 0, touch ? 7 : 2.2, dt); you.hand.lerp(tmp.set(ptr.gx, clamp(ptr.gy - 0.10, 0.75, 2.05), 0.035), 1 - Math.exp(-18 * dt));
    for (const [sd, w] of [['Right', you.wR], ['Left', you.wL]]) if (w > 0.002) { reach(f, sd, you.hand, w); f.root.updateMatrixWorld(true); palm(f, sd, tmp.set(sd === 'Right' ? -0.12 : 0.12, 1, 0), FWD, w); f.root.updateMatrixWorld(true); }
  }
  if (still && alone) { const w = ss(3.4, 5.2, S.s) * (1 - ss(7.6, 8.8, S.s)); if (w > 0) { reach(f, 'Right', tmp.set(you.x - 0.40 + 0.05 * Math.sin(S.s * 4.2), 1.74, you.z - 0.05), w); f.root.updateMatrixWorld(true); palm(f, 'Right', tmp.set(-0.12 + 0.22 * Math.sin(S.s * 4.2), 1, 0), FWD, w); f.root.updateMatrixWorld(true); } }
  U.uFeet.value[0].set(you.x, -you.z, 1);
}
function moveCast(dt) {
  const vt = S.vt, still = S.name === 'turn' && S.s > 1, th = still ? 'still' : S.thing; let nd = 1e9; S.near = null; for (const c of S.cast) { const d = Math.abs(c.x - S.youX) + (c.kind === 'dog' ? 0.15 : 0); if (d < nd) { nd = d; S.near = c; } }
  for (const c of S.cast) {
    const f = c.f, i = c.i; let layers, walk = 0, yaw = Math.PI; c.auth.w = 1;
    if (still) { c.px = c.x; c.pz = c.z; c.arr = 9; layers = [breath(i + 1)]; stand(c.auth, { c: c.side * (c.x > S.youX ? -1 : 1), stoop: c.kind === 'elder' ? 7 : 2 }); }
    else if (th === 'suitcase') {
      const dx = c.x - c.px, dz = c.z - c.pz, d = Math.hypot(dx, dz); walk = ss(0.0, 0.55, d); const sp = (c.kind === 'child' ? 1.75 : 1.18) * lerp(0.3, 1, walk); if (vt > 0 && d > 0.004) { const m = Math.min(d, sp * dt); c.px += dx / d * m; c.pz += dz / d * m; } else c.arr += dt; yaw = Math.PI + clamp(Math.atan2(-dx, -dz), -0.5, 0.5) * walk;
      const k = c.kind === 'child' ? '35_17' : i % 2 ? '08_04' : '37_01', cl = mc.clips[k], cad = sp / (cl.stride / (cl.loop[1] / 30) * (f.hipH || 0.5)); layers = [{ ...breath(i + 1), w: 1.001 - walk }]; if (walk > 0 && !f.dog) layers.push({ ...gait(k, (c.ct = (c.ct ?? i * 0.37) + dt * cad)), w: walk }); stand(c.auth, { c: c.side * (c.x > S.youX ? -1 : 1), stoop: c.kind === 'elder' ? 7 : 2 }); c.auth.w = 1 - walk;
    } else if (th === 'ship') {
      yaw = 0; walk = vt > 8.5 ? ss(0, 1.4, vt - 8.5) * ss(0, 1.1, PLACE[S.place].far + YZ - you.z) : 0; c.pz = c.z + you.z - YZ; const k = c.kind === 'child' ? 1.35 : 1; layers = [{ ...breath(i + 1), w: 1.001 - walk }]; if (walk > 0 && !f.dog) layers.push({ ...gait('37_01', vt * 0.9 * k + (i + 1) * 0.67), w: walk }); stand(c.auth, { c: c.side, stoop: c.kind === 'elder' ? 7 : 2 }); c.auth.w = 1 - walk; c.arr = Math.max(0, vt - 8);
    } else { layers = [breath(i + 1)]; swayPose(c.auth, c.kind, vt, ss(1, 4, vt) * 0.95 + 0.05); c.arr = Math.max(0, vt - 8); }
    if (!f.dog && th !== 'ship') yaw += Math.sign(c.px - S.youX) * (c === S.near ? 0.24 : 0.15) * (1 - walk) * ss(0, 1.5, c.arr); c.yaw = yaw; place(f, c.px, c.pz, yaw); const near = c === S.near;
    if (f.dog) { const w = walk > 0.25, a = f.act[w ? 'Walk' : 'Idle_2'] || f.act.Idle; if (f.cur !== a) { a.reset().fadeIn(0.5).play(); f.cur?.fadeOut(0.5); f.cur = a; } f.root.rotation.y = yaw + (w ? 0 : (c.x > S.youX ? 0.75 : -0.75) * (th === 'ship' ? -1 : 1)); f.mixer.update(dt * (w ? 1.1 : 0.8)); f.after(T_); }
    else { const fc = Math.cos(yaw), dir = Math.sign(S.youX - c.px), lay = near && c.kind !== 'child' && th !== 'ship' ? ss(8.5, 12, c.arr) : 0, k = ss(1.4, 3.4, c.arr) * (lay > 0 ? 1 : 1 - 0.7 * ss(12, 15, c.arr)) * (near ? 1 : 0.55); if (lay > 0) { stand(c.auth, { c: -dir * fc * 0.7 * lerp(c.side * (c.x > S.youX ? -1 : 1) * -dir * fc, 1, lay), lean: -dir * fc * 5 * lay, stoop: 2 }); } look(f.extra, dir * fc * 0.62 * k * (1 - 0.75 * lay), (c.kind === 'child' ? -0.30 : c.kind === 'elder' ? 0.10 : 0.12) * k, -dir * fc * (c.kind === 'child' ? 0 : near ? 0.13 + 0.34 * lay : 0.10) * k); f.pose(layers, { auth: c.auth }); }
    f.root.updateMatrixWorld(true); U.uFeet.value[i + 1].set(c.px, -c.pz, f.dog ? 0.9 : c.kind === 'child' ? 0.75 : 1);
  }
  // hands
  const E = S.row, me = people.you, get = (p) => (p.me ? { f: me, x: you.x, z: you.z, yaw: you.yaw, kind: 'adult' } : { f: p.f, x: p.px, z: p.pz, yaw: p.yaw, kind: p.kind, arr: p.arr });
  for (let i = 0; i + 1 < E.length; i++) {
    const p = E[i], q = E[i + 1]; if (p.kind === 'dog' || q.kind === 'dog') continue; const a = get(p), b = get(q), kid = a.kind === 'child' || b.kind === 'child', mine = p.me || q.me, close = p === S.near || q === S.near; let w = 0;
    if (th === 'ukulele') w = ss(0, 0.8, vt); else if (th === 'ship') w = (mine && close) || kid ? 1 : 0; else if (kid || !mine) w = kid ? ss(1.2, 3, Math.min(a.arr ?? 99, b.arr ?? 99)) : 0;
    if (w > 0) { tmp2.set((a.x + b.x) / 2, kid ? 0.74 : 0.81, (a.z + b.z) / 2 + (Math.cos(a.yaw) < 0 ? -0.03 : 0.03)); if (th === 'ukulele') tmp2.y += 0.05 + 0.03 * Math.sin(vt * 3.44); for (const [o, d] of [[a, 1], [b, -1]]) { const c = kid && o.kind === 'child', sd = toward(o.yaw, d); tmp.copy(tmp2); tmp.x -= d * (c ? 0.058 : 0.004); tmp.y += c ? 0.066 : 0.062; reach(o.f, sd, tmp, w); o.f.root.updateMatrixWorld(true); palm(o.f, sd, tmp.set(d * (c ? 1 : 0.12), c ? 0.35 : -1, 0), HP.set(d, 0, 0), w * 0.95); o.f.root.updateMatrixWorld(true); curl(o.f, sd, c ? 0.5 : 1.05, w); o.f.root.updateMatrixWorld(true); } }
  }
  const n = S.near; if ((still || th === 'suitcase') && n && n.kind !== 'child' && n.kind !== 'dog') { const w = ss(1.6, 3.8, n.arr); if (w > 0) { const d = Math.sign(n.px - you.x); tmp.setFromMatrixPosition(me.by[toward(you.yaw, d) + 'Arm'].o.matrixWorld); tmp.y += 0.065; tmp.x += d * 0.015; tmp.z -= 0.02; tmp.x += d * 0.05; tmp.y += 0.015; reach(n.f, toward(n.yaw, -d), tmp, w); n.f.root.updateMatrixWorld(true); palm(n.f, toward(n.yaw, -d), tmp.set(-d, -0.42, still ? 0 : -0.25), tmp2.set(-d * 0.35, -1, 0), w); n.f.root.updateMatrixWorld(true); curl(n.f, toward(n.yaw, -d), 0.35, w); n.f.root.updateMatrixWorld(true); } }
}
function moveShip() { const g = keep.ship; if (!g?.visible) return; const sea = S.place === 'umhlanga', sg = -Math.sign(U.uYaw.value), t = S.vt; g.position.set(sg * (11 - t * 0.05), sea ? -0.8 : 6.2 + Math.sin(t * 0.33) * 0.35, 118); g.rotation.set(Math.sin(t * 0.31) * 0.015, sg * 0.75, Math.sin(t * 0.42) * 0.028); }

// ---- flow
function flow(dt) {
  S.s += dt; S.idle += dt; const s = S.s;
  switch (S.name) {
    case 'dust': { const k = S.cells.size / 235; S.wiped = k; if (s > 3.4 && S.cells.size < 3 && !S.hinted) { S.hinted = 1; write(['wipe me'], 1.84, 0.15, 0, 0.011, 0.9); } if (k > 0.5 && got.selves) go('reflect'); break; }
    case 'reflect': if (s > (S.guess ? 4.2 : 5.5)) go('who'); break;
    case 'who': S.path = Math.max(0, S.path - dt * 0.12); if (s > 1.4 && !S.wrote) { S.wrote = true; write(['Not you?', 'Wipe again'], 2.12, 0.115); }
      if (S.puff > 0) { S.puff -= dt; mask.u.decay.value.y = dt * 9; }
      if (!S.swapped && S.path > 0.4 && got.guesses) { S.swapped = true; S.puff = 0.25; S.guess = (S.guess || 0) + 1; become((self + 1) % SELVES); you.wR = you.wL = 0; sound.note([0, 4, 7, 11, 9, 5, 2, -1][S.guess % 8], 0.3); }
      if (S.swapped && S.path > 1.7) { fadeText(); L.fogAT = 0; L.fogFT = 0; go('reflect'); }
      if (s > 8 && S.idle > 3.5 && got.places) go('lights'); break;
    case 'lights': if (s > 1.6 && !S.wrote) { S.wrote = true; write(['Leave one', 'light on'], 1.98, 0.125); } U.uBulb.value.forEach((b, i) => { b.z = damp(b.z, S.bulbs[i] * ss(1.2 + i * 0.35, 2.6 + i * 0.35, s) * (S.lit ? 1.5 : 1), S.bulbs[i] ? 1.6 : 4, dt); b.w = damp(b.w, S.bulbs[i] && Math.hypot(ptr.gx - b.x, ptr.gy - b.y) < 0.15 && ptr.on ? 1 : 0, 6, dt); }); if (S.lit && T_ - S.lit > 2.4) go('things'); break;
    case 'things': U.uBulb.value.forEach((b) => { b.z = damp(b.z, 0, 0.9, dt); }); if (s > 1.5 && !S.wrote) { S.wrote = true; write(['One of these', 'was yours'], 1.92, 0.118); } if (s > 101.6) go('lines'); break;
    case 'lines': if (s > 1.5 && !S.wrote) { S.wrote = true; write(['Draw a line for', 'each person you', 'want beside you'], 2.12, 0.088, 2, 0.0068, 2.0); } if (S.strokes.length && !ptr.down && S.idle > (S.strokes.length >= 5 ? 1.6 : 3.6)) go('hold'); if (!S.strokes.length && !S.cur && s > 18 && !S.none) { S.none = 1; fadeText(); write(['It can be', 'just you'], 1.98, 0.12, 2, 0.0085, 1.6, 1.6); S.noneT = s; } if (S.none && !S.strokes.length && !S.cur && s > (S.noneT || 0) + 8) { mask.add(0, 0.95, 0, 1.0, 0.03, 1); go('hold'); } break;
    case 'dark': if (s > 2.4) go('open'); break;
    case 'hold': if (got.people) go('dark'); break;
    case 'open': S.vt = s; mask.u.grow.value = s > 0.9 ? lerp(0.006, 0.020, ss(1, 6, s)) * Math.min(2, dt * 60) : 0; L.fogAT = s > 4.5 ? 0 : 1; if (s > 7) go('vision'); break;
    case 'vision': S.vt = s + 7; if (s > 9 && !away.classList.contains('show')) button('look away'); if (s > 6) { C.tp.set(0, 1.45, 3.0); C.tl.set(0, 1.30, 0); C.rate = 0.10; } if (s > 75) go('turn'); break;
    case 'turn': S.vt += dt; if (s > 7) L.sunT = 0; { const h = S.half + 0.2; const k = ss(0, 2, s), q = S.cast.length ? 0.80 : 1; U.uDogLift.value = k * 0.2; U.uSqueezeG.value.set(-k * clamp(1 - 0.62 / Math.max(h * q, 0.62), 0, 0.36), -k * (1 - Math.min(q, 0.62 / 0.64 / h))); } if (s > 10.5) { U.uSqueezeG.value.set(0, 0); U.uDogLift.value = 0; U.uWorld.value = 0; world.visible = false; for (const c of S.cast) c.f.root.visible = false; for (const k in keep) keep[k].visible = false; you.x = 0; you.z = YZ; L.candleT = 0.5; go('back'); } break;
    case 'back': if (s > 3.2) go('after'); break;
    case 'after': if (s > 3 && !S.wrote) { S.wrote = true; write(S.note, 1.72, S.note.join().length > 26 ? 0.095 : 0.11); } if (s > 9 && !away.classList.contains('show')) button('begin again'); break;
    case 'restart': L.fade = damp(L.fade, 0, 3, dt); if (s > 1.6) reset(); break;
  }
}
function reset() { mask.u.clr.value = 1; mask.flush(); Object.assign(S, { name: 'dust', s: 0, wiped: 0, text: [], place: null, thing: null, strokes: [], cast: [], cur: null, hinted: 0, none: 0, lit: 0, idle: 0, guess: 0, puff: 0 }); S.cells.clear(); drips.length = 0; Object.assign(L, { candle: 1, candleT: 1, sun: 0, sunT: 0, fogA: 0, fogAT: 0, fogF: 0, fogFT: 0, dust: 1, dustT: 1, fade: 1 }); C.pos.set(-0.34, 1.36, 1.30); C.look.set(-0.36, 1.37, 0); C.yaw = C.yawT = 0; C.tp.set(0, 1.45, 4.1); C.tl.set(0, 1.33, 0); C.rate = 0.5; you.z = 0.62; preWipe(); }
// Someone was here before: a hand in the dust, and a smaller one beside it.
function handprint(x, y, k, side, tilt) {
  const c = Math.cos(tilt), n = Math.sin(tilt), P = (u, w) => [x + (u * side * c - w * n) * k, y + (u * side * n + w * c) * k], seg = (a, b, r, v0) => mask.add(...P(...a), ...P(...b), r * k, 0, v0);
  seg([-0.018, -0.030], [0.022, -0.026], 0.046, 0.93); seg([-0.022, 0.012], [0.030, 0.014], 0.040, 0.95);
  for (const [a, b, r] of [[[-0.040, 0.062], [-0.052, 0.128], 0.0165], [[-0.013, 0.070], [-0.016, 0.152], 0.0175], [[0.016, 0.068], [0.021, 0.142], 0.0168], [[0.043, 0.056], [0.058, 0.112], 0.0145], [[-0.066, -0.006], [-0.104, 0.044], 0.0175]]) { const m = [(a[0] + b[0]) / 2 - 0.0, (a[1] + b[1]) / 2]; seg(a, [lerp(a[0], m[0], 0.75), lerp(a[1], m[1], 0.75)], r, 0.9); seg([lerp(m[0], b[0], 0.2), lerp(m[1], b[1], 0.2)], b, r * 1.04, 0.98); }
}
const preWipe = () => { handprint(-0.21, 1.36, 1.12, 1, 0.10); handprint(0.055, 1.16, 0.62, -1, -0.16); };

// ---- frame
function frame(dt) {
  T_ += dt; S.t = T_; U.uTime.value = T_ % 1000; flow(dt);
  while (S.text.length && S.text[0].t <= T_) { const q = S.text.shift(); mask.add(...q.a, q.rad, q.ch); }
  for (let i = drips.length - 1; i >= 0; i--) { const d = drips[i]; const m = d.v * dt * (0.4 + Math.random()); mask.add(d.x, d.y, d.x, d.y - m, 0.0065, 1); d.y -= m; d.l -= m; if (d.l < 0 || d.y < 0.33) drips.splice(i, 1); }
  if (S.fadeB > 0) { S.fadeB -= dt; mask.u.decay.value.z = dt * 0.9; } if (S.name === 'things') mask.u.decay.value.y = dt * 0.2;
  mask.flush(); U.tMask.value = mask.tex;
  for (const k of ['candle', 'dust', 'fogA', 'fogF', 'sun']) L[k] = damp(L[k], L[k + 'T'], { candle: S.name === 'dark' ? 6 : 1.2, dust: 0.9, fogA: S.name === 'open' || S.name === 'vision' ? 0.7 : 1.3, fogF: 0.7, sun: S.name === 'turn' ? 0.9 : 0.45 }[k], dt);
  const fl = 1 + 0.07 * Math.sin(T_ * 9.1) * Math.sin(T_ * 5.3) + 0.05 * Math.sin(T_ * 23) * Math.sin(T_ * 1.7), gut = S.name === 'dark' && S.s < 0.5 ? 0.5 + 0.5 * Math.sin(T_ * 60) : 1, ck = L.candle * fl * gut;
  U.uCandle.value.set(1, 0.50, 0.19).multiplyScalar(7.5 * ck); flame.material.uniforms.k.value = clamp(L.candle * 1.4) * gut * fl; flame.visible = L.candle > 0.03; U.uFogA.value = L.fogA; U.uFogF.value = L.fogF; U.uDust.value = L.dust;
  const dim = 1 - 0.55 * ss(0, 1, L.sun); U.uMoon.value.set(0.32, 0.47, 0.80).multiplyScalar(1.15 * dim);
  // light coming through the glass
  const place = S.place && PLACE[S.place]; const open = S.name === 'open' ? ss(1.2, 6.5, S.s) : U.uWorld.value > 0.5 ? 1 : 0; const br = L.sun * open; U.uSunI.value = 7.5 * L.sun * (S.name === 'open' ? ss(0.3, 3, S.s) : 1) * U.uWorld.value;
  U.uGlow.value.set(0, 0, 0); if (place && U.uWorld.value > 0.5) U.uGlow.value.set(...place.haze).multiplyScalar(2.6 * br).add(tmp.set(...place.sun).multiplyScalar(0.55 * br)); else if (S.name === 'lights' || S.name === 'things') { U.uBulb.value.forEach((b, i) => U.uGlow.value.addScaledVector(tmp.set(...PLACE[KEYS[i]].sun), 0.05 * b.z)); }
  const low = S.name === 'turn' ? ss(0, 3.5, S.s) : 0; const el = lerp(15, 2.2, low) * Math.PI / 180, az = U.uYaw.value * 1.5 * (1 - low * 0.75) * Math.PI / 180; U.uSunP.value.set(Math.sin(az) * Math.cos(el) * 200, 1.2 + Math.sin(el) * 200, -Math.cos(az) * Math.cos(el) * 200);
  // a small light that goes by behind the dust, and is gone once there is glass to look into
  const beh = (S.name === 'dust' ? 1 - ss(0.04, 0.22, S.wiped) : 0) * (0.82 + 0.18 * Math.sin(T_ * 7.3) * Math.sin(T_ * 3.1)); S.beh = damp(S.beh ?? 1, beh, 3, dt); U.uBehind.value.set(-0.10 + 0.27 * Math.sin(T_ * 0.62 - 0.9), 1.33 + 0.10 * Math.sin(T_ * 0.9 + 0.4), S.beh); if (S.beh > 0.01) U.uGlow.value.add(tmp.set(1, 0.52, 0.18).multiplyScalar(1.1 * S.beh));
  // camera
  const kk = reduce ? 3 : C.rate; C.pos.x = damp(C.pos.x, C.tp.x, kk, dt); C.pos.y = damp(C.pos.y, C.tp.y, kk, dt); C.pos.z = damp(C.pos.z, C.tp.z, kk, dt); C.look.lerp(C.tl, 1 - Math.exp(-kk * dt)); C.yaw = damp(C.yaw, C.yawT, 1.25, dt);
  const asp = innerWidth / innerHeight, por = clamp((1.15 - asp) / 0.65); S.wide = damp(S.wide || 0, S.name === 'things' ? 1 : 0, 1.4, dt); cam.fov = lerp(38, lerp(52, 80, S.wide), por); const drawing = S.name === 'lines' || S.name === 'lights'; const px = (ptr.on && !ptr.touch ? ptr.nx : 0) * (drawing ? 0.02 : 0.10), py = (ptr.on && !ptr.touch ? ptr.ny : 0) * (drawing ? 0.01 : 0.045); you.cx = damp(you.cx || 0, px, 2, dt); you.cy = damp(you.cy || 0, py, 2, dt);
  cam.position.set(C.pos.x + you.cx + Math.sin(T_ * 0.31) * 0.012, C.pos.y + you.cy + Math.sin(T_ * 0.43) * 0.010, C.pos.z + por * S.wide * 1.25); tmp.copy(C.look).sub(cam.position); tmp.applyAxisAngle(ay, -C.yaw); if (C.yaw > 0.01) { cam.position.z = lerp(cam.position.z, 1.9, ss(0, Math.PI, C.yaw)); tmp.y = lerp(tmp.y, -0.35, ss(0, Math.PI, C.yaw)); } cam.lookAt(tmp.add(cam.position)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); U.uCam.value.copy(cam.position); U.uInvVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
  // hover
  S.hoverThing = S.name === 'things' && S.s > 0.8 && S.s < 99 && ptr.on ? pick() : null; for (const k in things) for (const m of things[k].meshes) { const u = m.material.uniforms.uPick; const base = S.name === 'things' && S.s < 99 ? 0.035 + 0.025 * Math.sin(T_ * 2 + (k === 'ship' ? 2 : k === 'ukulele' ? 4 : 0)) : 0; u.value = damp(u.value, S.name === 'things' && S.thing === k ? 0.5 : S.hoverThing === k ? 0.32 : base, 5, dt); }
  canvas.style.cursor = S.hoverThing || (S.name === 'lights' && ptr.on && U.uBulb.value.some((b) => b.w > 0.3)) ? 'pointer' : S.name === 'lines' && ptr.inGlass ? 'crosshair' : 'default';
  moveYou(dt); if (people.you && U.uWorld.value < 0.5) { people.you.by.Head.o.getWorldPosition(tmp); const k = U.uCam.value.z / (U.uCam.value.z + tmp.z); U.uFace.value.set(lerp(U.uCam.value.x, tmp.x, k), lerp(U.uCam.value.y, tmp.y + 0.015, k), 0.062 * k, S.name === 'reflect' || S.name === 'dust' || S.name === 'who' ? 0.50 + 0.34 * Math.sin(T_ * 1.35) : 0); } else U.uFace.value.w = 0;
  if (U.uWorld.value > 0.5) { moveCast(dt); moveShip(); } sound.tick(L, S);
  L.exp = damp(L.exp, br > 0.02 ? 0.92 : 1.55, 1, dt); post.f.u.uExp.value = L.exp; post.f.u.uFade.value = L.fade; motes.material.uniforms.uPx.value = post.main.height;
}
function render() {
  r.info.reset(); const looking = C.yaw < 1.5;
  if (U.uWorld.value > 0.5) { gcam.position.copy(U.uSunP.value); gcam.lookAt(0, 1.25, 0); gcam.updateMatrixWorld(); U.uGoboVP.value.multiplyMatrices(gcam.projectionMatrix, gcam.matrixWorldInverse); const fs = [people.you, ...S.cast.map((c) => c.f)]; fs.forEach((f) => setGobo(f, true)); world.visible = false; const hid = []; for (const k in keep) if (keep[k].visible) { hid.push(keep[k]); keep[k].visible = false; } r.setRenderTarget(gobo); r.setClearColor(0, 0); r.render(peopleS, gcam); r.setClearColor(0, 1); fs.forEach((f) => setGobo(f, false)); hid.forEach((g) => { g.visible = true; }); world.visible = true; }
  if (looking) { r.setRenderTarget(post.refl); r.autoClear = false; r.clear(); if (U.uWorld.value < 0.5) { U.uMir.value = -1; motes.visible = false; r.render(roomS, cam); motes.visible = true; U.uMir.value = 1; } r.render(peopleS, cam); }
  r.setRenderTarget(post.main); r.autoClear = false; r.clear(); r.render(roomS, cam); if (looking) r.render(glassS, cam); r.autoClear = true; post.run();
}
// ---- size, quality, loop
let dpr = 1; function resize() { dpr = Math.min(devicePixelRatio || 1, 1.75) * quality; const w = Math.max(2, Math.round(innerWidth * dpr)), h = Math.max(2, Math.round(innerHeight * dpr)); r.setPixelRatio(1); r.setSize(w, h, false); post.size(w, h, quality < 0.7 ? 0.7 : 1); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = 0, slow = 0, fast = 0, cpu = 0; const auto = !Q.has('q');
function loop(t) { requestAnimationFrame(loop); if (document.hidden) { last = t; return; } const raw = (t - last) / 1000; last = t; const dt = clamp(raw, 0.001, 0.05); const a = performance.now(); frame(dt); render(); cpu = lerp(cpu, performance.now() - a, 0.05);
  if (auto && T_ > 4 && raw < 0.2) { slow = raw > 0.0215 ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 50 && quality > 0.45) { quality = Math.max(0.45, quality * 0.84); slow = 0; post.pr.u.uSteps.value = quality < 0.7 ? 16 : 22; resize(); } } }
document.addEventListener('visibilitychange', () => sound.pause(document.hidden));
preWipe(); mask.flush();
window.__m = { sound, V3, cam, things, S, L, C, U, you, frame, render, go, r, post, mask, people, mc, get cpu() { return cpu; }, get quality() { return quality; }, rest, ptr, got, become };
window.__m.bench = (n = 60) => { const gl = r.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); sync(); const a = []; for (let i = 0; i < n; i++) { const t = performance.now(); render(); sync(); a.push(performance.now() - t); } a.sort((x, y) => x - y); return { median: +a[n >> 1].toFixed(2), p95: +a[Math.floor(n * 0.95)].toFixed(2) }; };
frame(0.016); render(); document.body.classList.add('on'); if (Q.has('hold')) window.done = 1; else requestAnimationFrame((t) => { last = t; loop(t); });

