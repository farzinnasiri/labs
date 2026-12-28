import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { loadMocap } from './figures.js';
import { reach, palm, curl } from './figures_ik.js';
import { newPose, stand, look } from './poses.js';
import { buildHall, makeInscription } from './room.js';
import { makePerson, makeDog, makeProp, setGobo } from './people.js';
import { Words, Tiles, makeGlass, makeWorld } from './glass.js';
import { Post } from './post.js';
import { COMMON, SUN, MOON } from './glsl.js';
import { Sound } from './sound.js';
import { Face, faceUniforms } from './face.js';
import { INSCRIPTION, ASK, tell, LOVE, MISS, ALL } from './story.js';
import WORLDS from './worlds.json';
import META from './hall.json';

const Q = new URLSearchParams(location.search), $ = (id) => document.getElementById(id), canvas = $('c'), line = $('line'), btn = $('go'), keys = $('keys');
const V3 = T.Vector3, v = (x = 0, y = 0, z = 0) => new V3(x, y, z), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, lerp = (a, b, k) => a + (b - a) * k, damp = (a, b, r, dt) => lerp(a, b, 1 - Math.exp(-r * dt));
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
let r; try { r = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' }); } catch { $('no').style.display = 'grid'; $('load').remove(); throw new Error('WebGL 2 unavailable'); }
r.outputColorSpace = T.LinearSRGBColorSpace; r.setClearColor(0, 1); r.info.autoReset = false;

const KEYS = ['umhlanga', 'spruit', 'stierberg', 'kiara'];
const PLACE = {
  umhlanga: { el: 1.93, yaw: 8, sun: [1.5, 0.78, 0.5], haze: [0.62, 0.42, 0.36], hk: 0.012, exp: 1.0, amb: 'sea', key: 0, grass: 0.032, far: 5.5, live: [0, -13, 1, 0], tint: [1.06, 1.0, 0.95] },
  spruit: { el: 7.91, yaw: 7, sun: [1.65, 1.08, 0.48], haze: [0.66, 0.50, 0.27], hk: 0.012, exp: 1.0, amb: 'birds', key: 3, grass: 0.13, far: 12, live: [14, 0, 0, 1], tint: [1.16, 1.0, 0.76] },
  stierberg: { el: 2.99, yaw: 7, sun: [1.5, 1.02, 0.66], haze: [0.55, 0.52, 0.5], hk: 0.016, exp: 0.95, amb: 'wind', key: -2, grass: 0.06, far: 10, live: [14, 0, 0, 0.5], tint: [1.05, 1.0, 0.97] },
  kiara: { el: 3.69, yaw: 8, sun: [1.65, 1.0, 0.42], haze: [0.5, 0.34, 0.17], hk: 0.015, exp: 1.2, amb: 'wind', key: 5, grass: 0.028, far: 3.4, live: [14, 0, 0, 0.45], tint: [1.12, 1.0, 0.86] },
};
const vec = (n) => ({ value: n }), white = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); white.needsUpdate = true;
const U = {
  uTime: vec(0), uMir: vec(1), uCam: vec(v()), uFlame: vec(v(0.4, 1.2, 7)), uFlameP: vec(v()), uCandle: vec(v()), uMoon: vec(v()), uGlow: vec(v()), uSunP: vec(v(0, 8, -30)), uSunC: vec(v(1, 0.8, 0.6)), uSunI: vec(0), uGoboVP: vec(new T.Matrix4()), tGobo: vec(white), uOpen: vec(1),
  tRefl: vec(white), tWords: vec(white), uWorld: vec(0), uDay: vec(0), uMist: vec(0), uMistC: vec(v(0.1, 0.12, 0.2)), uWordsA: vec(0), uPulse: vec(0), uVeil: vec(new T.Vector2(1.4, 1)), uTile: vec(Array.from({ length: 4 }, () => new T.Vector4())), tTile: vec(white), uZm: vec(v(0.5, 0.5, 1)), uHot: vec(new T.Vector4()), uRip: vec(Array.from({ length: 3 }, () => new T.Vector4(0, 0, 9, 0))),
  uInvVP: vec(new T.Matrix4()), uVSun: vec(v(1, 1, 1)), uVSunDir: vec(v(0, 0.1, -1)), uHaze: vec(v()), uHazeK: vec(0.01), uSH: vec(Array.from({ length: 9 }, () => v())), uSqueezeG: vec(new T.Vector2()), uDogLift: vec(0),
  tWorld: vec(white), uYaw: vec(6), uZoom: vec(1.3), uSunEl0: vec(4), uWExp: vec(1), uGrass: vec(0), uWTint: vec(v(1, 1, 1)), uLive: vec(new T.Vector4()), uFeet: vec(Array.from({ length: 8 }, () => v())),
};
const post = new Post(r, U); U.tRefl.value = post.refl.texture; const words = new Words(r), tiles = new Tiles(r); U.tTile.value = tiles.t.texture; U.tWords.value = words.t; const sound = new Sound(), face = new Face();
const gobo = new T.WebGLRenderTarget(1024, 1024, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, samples: 4 }); U.tGobo.value = gobo.texture;
const cam = new T.PerspectiveCamera(38, 1, 0.05, 400), gcam = new T.PerspectiveCamera(1.72, 1, 120, 260);
const handS = new T.Scene(), hallS = new T.Scene(), glassS = new T.Scene(), peopleS = new T.Scene();

// ---- loading: the hall first, whoever stands in the glass next, places and people while the visitor walks
const ld = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), tl = new T.TextureLoader(), A = import.meta.env.BASE_URL + 'a/';
const tx = (n) => new Promise((ok, no) => tl.load(A + n + '.webp', (t) => { t.colorSpace = T.NoColorSpace; ok(t); }, undefined, no));
const again = (f) => f().catch(() => new Promise((ok) => setTimeout(ok, 1500)).then(f));
const texN = ['floor', 'floor_n', 'wall', 'wall_n', 'trim', 'trim_n'], NAMES = ['woman', 'man', 'oldman', 'oldwoman', 'girl', 'boy', 'friend'], HEADS = 8;
const [hall, lm, tt] = await Promise.all([again(() => ld.loadAsync(A + 'hall.glb')), again(() => tx('lm')), Promise.all(texN.map((n) => again(() => tx(n)))), document.fonts.load('40px Uncial', 'A'), document.fonts.load('40px Fell', 'A'), document.fonts.load('italic 40px Fell', 'A')]);
lm.flipY = false; lm.needsUpdate = true; const tex = { lm }; texN.forEach((n, i) => { tex[n] = tt[i]; if (!n.endsWith('_n')) tex[n].colorSpace = T.SRGBColorSpace; tex[n].needsUpdate = true; });
hallS.add(buildHall(hall, tex, META, U)); const glass = makeGlass(U); glassS.add(glass); const world = makeWorld(U); peopleS.add(world); world.visible = false;
const insc = makeInscription(INSCRIPTION, letterAtlas(INSCRIPTION), U); hallS.add(insc.mesh);
const people = {}, wt = {}, got = {}; let mc, dog = null, lantern, lantern2, cup, ship; const FU = faceUniforms(), hq = new T.Quaternion(), one = v(1, 1, 1);
const person = async (n) => { const p = makePerson(await again(() => ld.loadAsync(A + n + '.glb')), mc, U, n[0] === 's' ? { donitz: 0x5a4636, ...(n === 's8' ? { skin: 0x100c0a, face: FU } : {}) } : {}); if (n[0] !== 's') p.far.value = 0.55, p.fill.value = 0.16; p.root.visible = false; peopleS.add(p.root); people[n] = p; return p; };
const rest = (async () => {
  mc = await again(() => loadMocap(A + 'mocap')); const lg = await again(() => ld.loadAsync(A + 'lantern.glb')), lm_ = meshes(lg.scene);
  lantern = makeProp(lm_, U); peopleS.add(lantern.root); lantern2 = makeProp(lm_, U, { uniforms: { uFlameP: vec(v()), uWorld: vec(0) } }); handS.add(lantern2.root);
  await person('s8'); become('s8'); got.you = true;
  await Promise.all(KEYS.map(async (n) => { const t = await again(() => tx(n)); t.wrapS = t.wrapT = T.ClampToEdgeWrapping; t.anisotropy = 4; wt[n] = t; })); got.place = true;
  await Promise.all([...Array(HEADS).keys()].map((i) => person('s' + i))); got.heads = true;
  await Promise.all([...NAMES.map(person), again(() => ld.loadAsync(A + 'dog.glb')).then((g) => { dog = people.dog = makeDog(g, U); dog.root.visible = false; peopleS.add(dog.root); })]); got.who = true;
  const th = meshes((await again(() => ld.loadAsync(A + 'things.glb'))).scene); cup = makeProp(th.filter((m) => /goblet/i.test(m.material.name)), U, { tint: 0xffd68a, uniforms: { uFar: vec(1) } }); ship = makeProp(th.filter((m) => /ship/i.test(m.material.name)), U, { uniforms: { uHazeK: vec(0.0042), uGrass: vec(-1e3), uFar: vec(0) } }); for (const p of [cup, ship]) { p.root.visible = false; peopleS.add(p.root); } got.thing = true; window.ready = 1;
})().catch((e) => console.error(e));
function meshes(s) { s.updateMatrixWorld(true); const l = []; s.traverse((o) => o.isMesh && l.push(o)); return l; }
function letterAtlas(text) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 128); x.fillStyle = '#fff'; x.font = '104px Uncial, Georgia, serif'; x.textBaseline = 'middle'; const g = {}; let p = 6;
  for (const ch of new Set(text)) { const w = ch === ' ' ? 34 : x.measureText(ch).width; x.fillText(ch, p + 4, 68); g[ch] = { w: (w + 8) / 128, u0: p / 2048, u1: (p + w + 8) / 2048 }; p += w + 16; } const t = new T.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 8; t.colorSpace = T.NoColorSpace; return { tex: t, g };
}

// ---- small things that glow

const flameMat = (mir) => new T.ShaderMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, uniforms: { ...U, k: vec(1), at: vec(v()) }, vertexShader: `varying vec2 u;uniform vec3 at,uCam;uniform float uTime;void main(){u=uv;vec3 c=at;c.z*=${mir}.;vec3 f=normalize(vec3(uCam.x-c.x,0.,uCam.z-c.z));vec3 s=vec3(f.z,0.,-f.x);vec3 p=c+f*.02+s*(position.x+uv.y*uv.y*.008*sin(uTime*5.1+sin(uTime*2.3)*2.))+vec3(0.,position.y,0.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, fragmentShader: 'varying vec2 u;uniform float k;void main(){vec2 p=(u-.5)*2.;float y=p.y*.5+.5;float w=.36*sqrt(max(y-.12,0.))*(1.-smoothstep(.25,.95,y))*2.1;float d=abs(p.x)-w*.62;float f=smoothstep(.07,-.16,d)*smoothstep(.10,.24,y);vec3 c=mix(vec3(7.,2.6,.6),vec3(13.,8.,3.4),smoothstep(.0,-.2,d))*f+vec3(.9,.36,.09)*exp(-dot(p,p)*3.);gl_FragColor=vec4(c*k,1.);}' });
const flame = new T.Mesh(new T.PlaneGeometry(0.07, 0.11), flameMat(1)), flameR = new T.Mesh(flame.geometry, flameMat(-1)); for (const f of [flame, flameR]) { f.frustumCulled = false; f.renderOrder = 7; } handS.add(flame); peopleS.add(flameR);
const N = 1100, mg = new T.BufferGeometry(), mp = new Float32Array(N * 3), ms = new Float32Array(N); for (let i = 0; i < N; i++) { mp.set([(Math.random() - 0.5) * 7, Math.random() * 4.6, Math.random() * 10 - 0.9], i * 3); ms[i] = Math.random(); }
mg.setAttribute('position', new T.BufferAttribute(mp, 3)); mg.setAttribute('s', new T.BufferAttribute(ms, 1));
const motes = new T.Points(mg, new T.ShaderMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, uniforms: { ...U, uPx: vec(900) }, vertexShader: `${COMMON}${SUN}${MOON}attribute float s;uniform float uTime,uPx;uniform vec3 uFlame,uCandle,uMoon;varying vec3 c;void main(){vec3 p=position;float t=uTime*(.02+.03*s);p+=vec3(sin(t*3.+s*40.),sin(t*2.1+s*70.),cos(t*2.6+s*20.))*.2;p.y=mod(p.y-uTime*.006*(s+.3),4.6);float d=distance(p,uFlame);c=uCandle*.0035/(d*d+.12)+uSunC*uSunI*sunMask(p)*.5*(.3+s)+uMoon*.16*moonMask(p);vec4 q=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*q;gl_PointSize=clamp(uPx*(.0016+.0032*s*s)/-q.z,1.,7.);}`, fragmentShader: 'varying vec3 c;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(c*smoothstep(.5,.1,d),1.);}' })); motes.frustumCulled = false; hallS.add(motes);
// The house: it stands on a rise that takes its ground from the photograph behind it.
const house = (() => {
  const g = new T.Group(), P = [], tag = [], add = (geo, x, y, z, k = 0, ry = 0) => { geo = geo.clone(); if (geo.index) geo = geo.toNonIndexed(); geo.applyMatrix4(new T.Matrix4().makeRotationY(ry).setPosition(x, y, z)); P.push(geo.attributes.position.array); for (let i = 0; i < geo.attributes.position.count; i++) tag.push(k); };
  const roof = (w, h, d, x, y, z, ry = Math.PI / 2) => { const s = new T.Shape([[-d / 2, 0], [d / 2, 0], [0, h]].map((p) => new T.Vector2(...p))), e = new T.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }); e.translate(0, 0, -w / 2); add(e, x, y, z, 1, ry); };
  add(new T.BoxGeometry(5.2, 3, 4), 0, 1.4, 0); add(new T.BoxGeometry(2.6, 2.3, 3), 3.7, 1.05, 0.3); roof(5.9, 2.5, 4.8, 0, 2.85, 0); roof(3.1, 1.6, 3.7, 3.8, 2.15, 0.3); add(new T.BoxGeometry(1.5, 1.3, 1.6), 0.1, 3.6, -1.4); roof(1.9, 0.9, 1.9, 0.1, 4.2, -1.4, 0); add(new T.BoxGeometry(0.62, 1.9, 0.62), -1.6, 5.0, 0.2, 1); add(new T.BoxGeometry(0.8, 0.16, 0.8), -1.6, 5.95, 0.2, 1);
  add(new T.BoxGeometry(2.1, 0.14, 1.5), 0.2, 2.45, -2.6, 1); for (const x of [-0.75, 1.15]) add(new T.BoxGeometry(0.11, 2.5, 0.11), x, 1.2, -3.2); add(new T.BoxGeometry(2.1, 0.3, 1.5), 0.2, 0.0, -2.6);
  const join = (l) => { const a = new Float32Array(l.reduce((n, b) => n + b.length, 0)); let o = 0; for (const b of l) { a.set(b, o); o += b.length; } return a; }, geo = new T.BufferGeometry(); geo.setAttribute('position', new T.BufferAttribute(join(P), 3)); geo.setAttribute('k', new T.BufferAttribute(new Float32Array(tag), 1)); geo.computeVertexNormals();
  const fade = vec(1), un = { ...U, uFade: fade }, vs = 'attribute float k;varying vec3 vP,vW,vN;varying float vK;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=position;vK=k;vN=mat3(modelMatrix)*normal;vN.z=-vN.z;w.z=-w.z;vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}';
  const shade = 'vec3 night(vec3 c){float l=dot(c,vec3(.3,.6,.1));return mix(mix(c,vec3(l),.45)*vec3(.62,.74,1.)*.30,c,uDay);}';
  const body = new T.Mesh(geo, new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, uniforms: un, vertexShader: vs, fragmentShader: `${COMMON}uniform vec3 uHaze,uVSun,uCam;uniform float uDay,uFade;varying vec3 vP,vW,vN;varying float vK;${shade}void main(){vec3 n=normalize(vN);if(dot(n,uCam-vW)<0.)n=-n;float bo=smoothstep(.0,.10,abs(fract(vP.y*3.2)-.5));vec3 a=vK>.5?vec3(.085,.075,.075)*(.8+.4*vnoise(vec2(vP.x*7.,vP.y*13.))):vec3(.30,.27,.24)*(.86+.14*bo);vec3 c=a*(uHaze*(.62+.75*max(n.y,0.)+.25*max(-n.x,0.))+uVSun*max(dot(n,normalize(vec3(-.72,.42,-.35))),0.)*.42);c+=vec3(1.,.50,.16)*a*1.5*exp(-length((vP-vec3(.2,1.1,-2.7))*vec3(.8,.9,.7))*1.1);c=mix(c,uHaze*.85,.20);gl_FragColor=vec4(night(c),uFade);}` })); body.renderOrder = -6;
  const wg = [], win = (x, y, w, h, z = -2.03) => { const q = new T.PlaneGeometry(w, h).toNonIndexed(); q.translate(x, y, z); wg.push(q.attributes.position.array); }; win(-1.75, 1.4, 0.85, 1.1); win(0.2, 1.1, 0.8, 1.95); win(1.85, 1.4, 0.85, 1.1); win(3.8, 1.25, 1.0, 0.95, -1.23); win(0.1, 3.75, 0.72, 0.8, -2.23);
  const w2 = new T.BufferGeometry(); w2.setAttribute('position', new T.BufferAttribute(join(wg), 3)); const lit = new T.Mesh(w2, new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, depthTest: false, uniforms: un, vertexShader: vs, fragmentShader: 'uniform float uFade,uTime;varying vec3 vP;void main(){float m=step(.05,abs(fract(vP.x*2.5+.5)-.5))*step(.06,abs(fract(vP.y*1.9)-.5));gl_FragColor=vec4(vec3(4.6,2.15,.62)*(.40+.60*m)*(.8+.25*sin(vP.x*3.+vP.y*2.))*(1.+.04*sin(uTime*7.+vP.x)),uFade);}' })); lit.renderOrder = -5;
  // the rise, sunk into the ground; whatever lies below the ground is not drawn
  const hg = new T.SphereGeometry(1, 72, 28, 0, Math.PI * 2, 0, Math.PI / 2); hg.scale(30, 6.4, 24); hg.translate(15, -5.72, 1);
  const hill = new T.Mesh(hg, new T.ShaderMaterial({ transparent: true, uniforms: un, vertexShader: vs, fragmentShader: `${COMMON}uniform sampler2D tWorld;uniform vec3 uHaze,uVSun,uWTint;uniform float uDay,uFade,uWExp;varying vec3 vP,vW,vN;varying float vK;${shade}void main(){float e=vW.y-.10*fbm(vW.xz*.9);if(e<0.)discard;vec3 n=normalize(vN);float r=fbm(vP.xz*vec2(1.1,2.2)+vP.y);vec2 q=vec2(vP.x*1.1+r*2.,-13.-6.*fract(.5+.045*vP.z)-3.*vP.y);vec3 a=pow(textureLod(tWorld,vec2(q.x/88.+.5,(q.y+40.)/80.),1.5).rgb,vec3(2.2))*4.*uWTint*uWExp;float l=max(dot(n,normalize(vec3(-.62,.55,-.3))),0.);vec3 c=a*(.50+.75*l)*(.80+.4*r);c*=.55+.45*smoothstep(0.,.5,e);float d=length((vP.xz-vec2(.2,-4.6))*vec2(.62,.34));c+=vec3(1.,.50,.15)*(.10+a)*1.1*exp(-d*d*1.1);c*=1.-.45*exp(-pow(length((vP.xz-vec2(1.2,0.))*vec2(.26,.40)),4.));c=mix(c,uHaze*.9,.16);gl_FragColor=vec4(night(c),uFade*smoothstep(0.,1.9,e+.35*(r-.5)));}` })); hill.renderOrder = -7;
  const smoke = new T.Mesh(new T.PlaneGeometry(4.2, 5.5), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: un, vertexShader: 'varying vec2 u;void main(){u=uv;vec4 w=modelMatrix*vec4(position,1.);w.z=-w.z;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: `${COMMON}uniform vec3 uHaze;uniform float uDay,uFade,uTime;varying vec2 u;void main(){float y=u.y;float x=(u.x-.30)*4.2-y*y*1.7-.35*(fbm(vec2(y*3.-uTime*.18,3.))-.5)*y*4.;float w=.10+.55*y;float a=smoothstep(w,0.,abs(x))*smoothstep(0.,.06,y)*pow(clamp(1.-y,0.,1.),1.4)*(.45+.9*fbm(vec2(x*2.2,y*5.-uTime*.35)));gl_FragColor=vec4(uHaze*mix(.35,1.35,uDay),clamp(a*.62*uFade,0.,1.));}` })); smoke.position.set(-0.75, 8.7, 0.2); smoke.renderOrder = -4;
  for (const m of [hill, body, lit, smoke]) { m.frustumCulled = false; g.add(m); } g.visible = false; peopleS.add(g); return { root: g, fade, body, lit, extra: [hill, smoke] };
})();

// ---- state
const S = { name: 'far', s: 0, vt: 0, ask: null, place: null, who: null, thing: null, pick: null, cast: [], crowd: [], youX: 0, near: null, half: 0.3, idle: 0, hot: -1, lit: true, told: 0, opened: false, wall: false, loveI: 0, missI: 0, head: Math.floor(Math.random() * HEADS) };
let T_ = 0, quality = +(Q.get('q') || 1);
const L = { candle: 1, candleT: 1, day: 0, dayT: 0, world: 0, worldT: 0, mist: 0, mistT: 0, open: 1, sun: 0, sunT: 0, words: 0, wordsT: 0, exp: 1.5, fade: 1, fadeT: 1 };
const C = { pos: v(0.55, 1.55, 9.6), look: v(0, 2.15, 0), tp: v(0, 1.75, 8.6), tl: v(0, 2.1, 0), rate: 0.35, yaw: 0, yawT: 0 };
const say = (t) => { if (t) line.textContent = t; line.classList.toggle('show', !!t); };
const button = (t) => { if (t) btn.textContent = t; btn.classList.toggle('show', !!t); btn.tabIndex = t ? 0 : -1; S.btn = t || null; };
const ripple = (x, y, k = 1) => { const a = U.uRip.value; a.unshift(a.pop()); a[0].set(x, y, 0, k); };
let rows = [];
let hasCam = false; navigator.mediaDevices?.enumerateDevices?.().then((l) => { hasCam = !!navigator.mediaDevices.getUserMedia && l.some((d) => d.kind === 'videoinput'); }).catch(() => {});
addEventListener('pagehide', () => face.stop());
function ask(k) {
  S.ask = k; const q = k === 'see' && !hasCam ? { ...ASK.see, a: ASK.see.a.filter((x) => x[0] !== 'camera') } : ASK[k], pics = !!q.need, L_ = []; let y = q.q.length > 1 ? 2.93 : 2.80; for (const t of q.q) { L_.push({ t, y, s: 0.150 }); y -= 0.165; }
  if (pics) { const n = q.a.length, gap = n > 3 ? 0.418 : 0.50; paint(k); rows = q.a.map(([id, t], i) => { const x = (i - (n - 1) / 2) * gap; t.split('|').forEach((w, j) => L_.push({ t: w, x, y: 2.045 - j * 0.088, s: 0.086, it: true, max: gap - 0.02 })); return { id, t: t.replace('|', ' '), x, y: 2.34, pic: true, w: gap }; }); }
  else { y = 2.42; rows = q.a.map(([id, t], i) => { const l = { t, y: y - i * 0.205, s: 0.142, it: true, id, x: 0 }; L_.push(l); return l; }); }
  words.draw(L_); U.uVeil.value.set(1.4, 1); L.wordsT = 1; S.idle = 0; S.hot = -1; S.pics = pics; U.uTile.value.forEach((t, i) => t.set(rows[i]?.x || 0, 2.34, pics && rows[i] ? 0.165 : 0, 0));
  keys.replaceChildren(Object.assign(document.createElement('p'), { textContent: q.q.join(' ') }), ...rows.map((w, i) => { const b = document.createElement('button'); b.textContent = w.t; b.onfocus = () => { S.kb = i; }; b.onblur = () => { S.kb = -1; }; b.onclick = () => { sound.start(); choose(i); }; return b; }));
}
// Paint the little windows from the models themselves.
function paint(k) {
  if (k === 'place') return tiles.make(KEYS.map((n) => ({ world: wt[n], tint: PLACE[n].tint, el: PLACE[n].el })));
  const only = (list, f) => { const keep = peopleS.children.map((o) => [o, o.visible]); for (const o of peopleS.children) o.visible = list.includes(o); f(); for (const [o, was] of keep) o.visible = was; };
  if (k === 'who') {
    const group = (list, h, y) => ({ h, y, draw(r, c) { const fs = list.map(([n]) => people[n]), was = fs.map((f) => [f.root.position.clone(), f.root.rotation.y, f.fade.value]); list.forEach(([n, x], i) => { const f = people[n]; put(f, x, 0, Math.PI); f.fade.value = 1; if (!f.dog) { const p = newPose(); stand(p, { c: i % 2 ? 0.5 : -0.5 }); look(f.extra, x === 0 ? 0 : 0.3 * Math.sign(x), 0, 0.1 * Math.sign(x)); f.pose([breath(i)], { auth: p }); } upd(f); setGobo(f, true); }); only(fs.map((f) => f.root), () => r.render(peopleS, c)); fs.forEach((f, i) => { setGobo(f, false); f.root.position.copy(was[i][0]); f.root.rotation.y = was[i][1]; f.fade.value = was[i][2]; }); } });
    return tiles.make([group([['man', -0.24], ['woman', 0.22]], 2.15, 0.92), group([['oldwoman', 0]], 3.1, 1.25), group([['oldman', -0.78], ['woman', -0.36], ['girl', 0], ['friend', 0.38], ['boy', 0.76]], 2.5, 1.05), { h: 2, y: 1, draw(r, c) { only([], () => r.render(peopleS, c)); } }]);
  }
  const shape = (p, h, y, gold, x = 0, ry = 0) => ({ h, y, x, gold, draw(r, c) { const o = p.root, was = [o.position.clone(), o.rotation.clone(), o.scale.clone()]; o.position.set(0, 0, 0); o.rotation.set(0, ry, 0); o.scale.setScalar(1); upd(p); only([o], () => { peopleS.overrideMaterial = tiles.shape; if (p === house) { house.lit.visible = false; for (const e of house.extra) e.visible = false; } r.render(peopleS, c); if (p === house) { house.lit.visible = true; house.body.visible = false; peopleS.overrideMaterial = tiles.lit; r.render(peopleS, c); house.body.visible = true; for (const e of house.extra) e.visible = true; } peopleS.overrideMaterial = null; }); o.position.copy(was[0]); o.rotation.copy(was[1]); o.scale.copy(was[2]); upd(p); } });
  tiles.make([shape(cup, 0.30, 0.10, 1), shape(house, 11.5, 2.6, 0, 1.2, Math.PI), shape(ship, 0.86, 0.33, 0)]);
}
// The mirror speaks where it asked: two short lines in the sky.
function tellLine(t) { const w = t.split(' '); let a = '', best = 1e9, cut = w.length; for (let i = 1; i < w.length; i++) { const d = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length); if (d < best) { best = d; cut = i; } } const L_ = t.length > 17 ? [w.slice(0, cut).join(' '), w.slice(cut).join(' ')] : [t]; S.pics = false; U.uVeil.value.set(2.34, 0.95); words.draw(L_.map((q, i) => ({ t: q, y: 2.86 - i * 0.17, s: 0.150, max: i || L_.length < 2 ? 1.35 : 1.02 }))); L.wordsT = 1; line.textContent = t; }
const hush = () => { S.ask = null; rows = []; L.wordsT = 0; keys.replaceChildren(); S.kb = -1; };
// The glass clouds over, something changes behind the cloud, and it opens again from the middle.
function cloud(c, change, hold = 0.75) { L.mistT = 1; S.cloud = { t: 0, hold, change, col: c }; }

function choose(i) {
  if (!S.ask || L.words < 0.35 || !rows[i]) return; const k = S.ask, id = rows[i].id; ripple(ptr.on && !rows[i].pic ? clamp(ptr.gx, -0.85, 0.85) : rows[i].x, rows[i].y, 1); sound.note([0, 4, 7, 11][i] + (S.place ? PLACE[S.place].key : 0), 0.5); S.taught = true; if (S.hinted) { S.hinted = false; say(''); } hush();
  if (k === 'see') { if (id === 'camera') return useCamera(); if (id === 'stay') return next('place', 0.9); const f = () => { become('s' + S.head); }; if (!got.heads) { S.wait = { need: 'heads', f: () => cloud('cold', f) }; } else cloud('cold', f); return next('me', 2.6); }
  if (k === 'me') { if (id === 'yes') return next('place', 0.7); S.head = (S.head + 1) % HEADS; cloud('cold', () => become('s' + S.head), 0.45); return next('me', 1.9); }
  if (k === 'place') { S.place = id; const f = () => { setPlace(id); L.world = L.worldT = 1; L.dayT = L.day = 0.16; world.visible = true; }; S.wait = { need: 'place', f: () => { cloud('warm', f); sound.key?.(PLACE[id].key); next('who', 4.6); } }; return; }
  if (k === 'who') { S.who = id; S.wait = { need: 'who', f: () => { cloud('warm', () => { castWho(); }); next(id === 'love' || id === 'miss' ? 'them' : 'thing', 4.4); } }; return; }
  if (k === 'them') { if (id === 'yes') return next('thing', 0.7); S[S.who === 'love' ? 'loveI' : 'missI']++; cloud('warm', () => castWho(), 0.45); return next('them', 2.5); }
  if (k === 'out') return go('dawn'); if (k === 'after') return go('again');
  if (k === 'thing') { S.thing = id; S.wait = { need: 'thing', f: () => { cloud('warm', () => { showThing(); }); go('dim'); } }; }
}
const next = (k, t) => { S.next = { k, t: T_ + t }; };
async function useCamera() {
  S.camWait = true; S.camOff = false; S.camAt = T_; say('Your browser will ask first. The picture never leaves this device.');
  try { await face.start(A + 'facefinder'); if (S.camOff) return face.stop(); S.camWait = false; button(''); FU.tFace.value = face.tex; say('Look into the glass.'); S.camT = T_; } catch (e) { if (S.camOff) return; button(''); say('No camera, then. Your hood will do.'); S.camWait = false; next('place', 2.4); setTimeout(() => say(''), 2200); }
}
function become(k) { for (let i = 0; i <= 8; i++) if (people['s' + i]) people['s' + i].root.visible = false; people.you = people[k]; people.you.root.visible = true; people.you.fade.value = 1; people.you.fill.value = 0.16; }

function setPlace(k) { const p = PLACE[k]; U.tWorld.value = wt[k]; WORLDS[k].sh.forEach((c, j) => U.uSH.value[j].set(...c)); U.uYaw.value = -p.yaw; U.uSunEl0.value = p.el; U.uVSun.value.set(...p.sun).multiplyScalar(1.5); U.uHaze.value.set(...p.haze); U.uHazeK.value = p.hk; U.uWExp.value = p.exp; U.uGrass.value = p.grass; U.uWTint.value.set(...p.tint); U.uLive.value.set(...p.live); U.uSunC.value.set(...p.sun); const a = U.uYaw.value * Math.PI / 180, e = (p.el / 1.3 + 4) * Math.PI / 180; U.uVSunDir.value.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); }

// ---- who stands there
const YH = 1.6, YZ = 2.0, you = { x: 0, z: YH, yaw: Math.PI, lookX: 0, lookY: 0, lookR: 0, lean: 0, c: 0.4, auth: newPose(), arm: 1, hand: v(0.42, 1.0, 1.8) };
const KIND = { woman: 'adult', man: 'adult', friend: 'adult', oldman: 'elder', oldwoman: 'elder', girl: 'child', boy: 'child', dog: 'dog' }, WIDE = { adult: 0.26, elder: 0.26, child: 0.20, dog: 0.26 };
function castWho() {
  for (const c of [...S.cast, ...S.crowd]) c.f.root.visible = false; S.cast = []; S.crowd = []; S.row = [{ me: 1, kind: 'adult', x: 0 }]; S.youX = 0; S.half = 0.3; if (S.who === 'none') return;
  const names = S.who === 'love' ? [LOVE[S.loveI % LOVE.length]] : S.who === 'miss' ? [MISS[S.missI % MISS.length]] : ALL; const at = names.length > 1 ? [names[0], names[1], 'me', ...names.slice(2)] : ['me', names[0]]; let x = 0, pk = null;
  S.row = at.map((n) => { const kind = n === 'me' ? 'adult' : KIND[n]; if (pk) x += (WIDE[pk] + WIDE[kind]) * (names.length > 1 ? 0.92 : 0.84); pk = kind; return n === 'me' ? { me: 1, kind, x } : { who: n, kind, x }; }); const mid = x / 2; S.half = mid; let i = 0;
  for (const p of S.row) { p.x -= mid; if (p.me) { S.youX = p.x; continue; } const f = people[p.who]; Object.assign(p, { f, i, auth: newPose(), arr: 0, side: i % 2 ? -0.7 : 0.7, z: YZ + (p.kind === 'child' || p.kind === 'dog' ? -0.10 : 0.14 + (i % 2) * 0.10), ct: i * 0.37 }); p.px = p.x * (names.length > 1 ? 1.35 : 1.1) + Math.sign(p.x - S.youX) * (names.length > 1 ? 0.35 : 0.25); p.pz = YZ + (names.length > 1 ? 3.6 + (i * 1.31) % 2.0 : 2.0); f.root.visible = true; f.fade.value = 0; S.cast.push(p); i++; }
  for (const c of S.cast) { const d = Math.abs(c.x - S.youX) + (c.kind === 'dog' ? 0.15 : 0); if (!S.near || !S.cast.includes(S.near) || d < Math.abs(S.near.x - S.youX)) S.near = c; }
}
function showThing() {
  cup.root.visible = S.thing === 'cup'; house.root.visible = S.thing === 'key'; ship.root.visible = S.thing === 'ship'; cup.fade.value = ship.fade.value = house.fade.value = 0;
  if (S.thing === 'cup' && S.who !== 'none') { const free = NAMES.filter((n) => !S.cast.some((c) => c.who === n)); S.crowd = free.map((n, i) => { const f = people[n], k = free.length > 1 ? i / (free.length - 1) * 2 - 1 : 0; f.root.visible = true; f.fade.value = 0; return { f, who: n, kind: KIND[n], i, auth: newPose(), x: k * 1.45 + (Math.abs(k) < 0.2 ? 0.5 : 0), z: YZ + 4.4 - Math.abs(k) * 1.1 + (i % 2) * 0.5, side: i % 2 ? -0.6 : 0.6 }; }); }
}

// ---- input
const ptr = { nx: 0, ny: 0, gx: 0, gy: 1.6, on: false, touch: false, inGlass: false }, ray = new T.Raycaster(), P0 = new T.Plane(v(0, 0, 1), 0), hit = v();
const inside = (x, y) => (y > 2.1 ? Math.hypot(Math.abs(x) + 0.3226, y - 2.1) < 1.2426 : Math.abs(x) < 0.92 && y > 0.52);
function locate(e) { ptr.nx = (e.clientX / innerWidth) * 2 - 1; ptr.ny = 1 - (e.clientY / innerHeight) * 2; ptr.touch = e.pointerType === 'touch'; ptr.on = true; ray.setFromCamera({ x: ptr.nx, y: ptr.ny }, cam); if (ray.ray.intersectPlane(P0, hit)) { ptr.gx = hit.x; ptr.gy = hit.y; ptr.inGlass = inside(hit.x, hit.y); } }
const rowAt = () => { if (!S.ask) return -1; let b = -1, d = 0.125; rows.forEach((w, i) => { if (w.pic) { if (ptr.gy > 1.90 && ptr.gy < 2.62 && Math.abs(ptr.gx - w.x) < w.w / 2) b = i; return; } const q = Math.abs(ptr.gy - w.y); if (q < d && Math.abs(ptr.gx) < Math.max(w.w / 2, 0.5) + 0.18) { d = q; b = i; } }); return b; };
canvas.addEventListener('pointermove', locate); canvas.addEventListener('pointerleave', () => { ptr.on = false; });
canvas.addEventListener('pointerdown', (e) => {
  sound.start(); locate(e); const i = rowAt(); if (i >= 0) return choose(i); if (S.ask && rows.length === 1) return choose(0);
  if (S.name === 'far') return go('walk'); 
  if (ptr.inGlass) { ripple(ptr.gx, ptr.gy, 0.8); sound.note(-5 + Math.floor(ptr.gy * 3), 0.16); } if (S.ask) { S.nudge = T_; S.idle = Math.max(S.idle, 3.5); }
});
const press = () => { sound.start(); const n = S.name; if (S.camWait) { S.camWait = S.camSkip = false; S.camOff = true; button(''); say(''); return next('place', 0.8); } if (n === 'far') go('walk'); else if (n === 'dawn') go('turn'); };
btn.addEventListener('click', press); addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.name === 'dawn' && S.vt > 3) go('turn'); });

// ---- the order of things
function go(n) {
  S.name = n; S.s = 0; S.idle = 0; button('');
  if (n === 'far') { C.pos.set(0.75, 1.15, 9.0); C.tp.set(0, 1.45, 6.9); C.tl.set(0, 2.25, 0); C.look.set(0, 2.45, 0); C.rate = 0.42; }
  if (n === 'walk') { say('What you most desire looks back.'); C.tp.set(0, 1.72, 4.75); C.tl.set(0, 1.93, 0); C.rate = 0.62; }
  if (n === 'talk') { C.rate = 0.6; if (S.again) next('place', 0.4); else S.wait = { need: 'you', f: () => next('see', 0.2) }; }
  if (n === 'out') next('out', 0);
  if (n === 'dawn') { S.vt = 0; L.candleT = 0; sound.blow(); C.tp.set(0, 1.76, 4.70); C.rate = 0.28; for (const c of S.cast) c.arr = 0; }
  if (n === 'turn') { hush(); say(''); C.yawT = Math.PI; sound.turn(); }
  if (n === 'back') { C.yawT = 0; }
  if (n === 'after') { if (face.on) { face.stop(); S.usedCam = true; } C.tp.set(0, 1.72, 4.75); next('after', 0.6); }
  if (n === 'again') { L.wordsT = 0; S.again = true; S.place = S.who = S.thing = null; S.name = 'talk'; next(S.usedCam ? 'see' : 'place', 1.0); S.usedCam = false; }
}
function flow(dt) {
  S.s += dt; S.idle += dt; const s = S.s;
  if (S.wait && got[S.wait.need]) { const f = S.wait.f; S.wait = null; if (S.slow) { say(''); S.slow = false; } f(); } else if (S.wait) { S.waitT = (S.waitT || 0) + dt; if (S.waitT > 1.5 && !S.slow) { S.slow = true; say('It is remembering.'); } } else S.waitT = 0;
  if (S.next && T_ > S.next.t && !S.wait) { const k = S.next.k; S.next = null; S.wait = { need: ASK[k].need || 'you', f: () => ask(k) }; }
  if (S.camT) { if (face.k > 0.8 && T_ - S.camT > 1.5) { S.camT = 0; S.faceTill = T_ + 3.8; say('There you are.'); setTimeout(() => say(''), 3800); next('place', 4.6); } else if (T_ - S.camT > 14) { S.camT = 0; say('It cannot find your face. Your hood will do.'); face.stop(); next('place', 2.6); setTimeout(() => say(''), 2600); } }
  if (S.camWait && !S.btn && T_ - S.camAt > 6) button('Go on without it');
  if (S.cloud) { const c = S.cloud; c.t += dt; if (!c.done) { L.open = 0; if (c.t > c.hold) { c.change(); c.done = true; } } else { const k = (c.t - c.hold) / 2.0; L.open = ss(0, 1, k); if (k > 1) { S.cloud = null; L.mistT = 0; L.mist = 0; L.open = 1; } } }
  switch (S.name) {
    case 'far': if (s > 1.6 && !S.btn) button('Step closer'); if (s > 9) go('walk'); break;
    case 'walk': if (s > 4.6) { say(''); go('talk'); } break;
    case 'dim': if (s > 4.3) { go('out'); } break;
    case 'out': break;
    case 'dawn': { S.vt += dt; L.sunT = s > 1.3 ? 1 : 0; L.dayT = s > 1.3 ? 1 : 0.10; if (s > 1.3 && !S.opened) { S.opened = true; sound.open(PLACE[S.place], S.thing); } const t = tell(S), n = [7.4, 10.6, 13.8].filter((q) => s > q).length; if (n !== S.told && S.told < 9) { S.told = n; if (n) { L.wordsT = 0; S.tellAt = s + 0.55; S.tellT = t[n - 1]; } } if (S.tellAt && s > S.tellAt) { S.tellAt = 0; tellLine(S.tellT); } if (s > 17.0 && S.told < 9) { S.told = 9; L.wordsT = 0; } if (s > 20 && !S.btn) button('Look away'); if (s > 80) go('turn'); break; }
    case 'turn': S.vt += dt; if (s > 2.6 && !S.wall) { S.wall = true; say('The hall is empty.'); } if (s > 6.5 && S.wall === true) { S.wall = 2; say('But the light was real.'); } if (s > 9.2) { L.sunT = 0; } if (s > 10.6) say(''); if (s > 12.6) { clear(); go('back'); } break;
    case 'back': L.candleT = 1; if (s > 3.4) go('after'); break;
    case 'after': break;
  }
}
function clear() { for (const c of [...S.cast, ...S.crowd]) c.f.root.visible = false; S.cast = []; S.crowd = []; S.near = null; S.youX = 0; S.opened = false; S.told = 0; S.wall = false; S.vt = 0; cup.root.visible = ship.root.visible = house.root.visible = false; world.visible = false; Object.assign(L, { world: 0, worldT: 0, day: 0, dayT: 0, sun: 0, sunT: 0, open: 1, mist: 0, mistT: 0 }); U.uSqueezeG.value.set(0, 0); U.uDogLift.value = 0; you.x = 0; you.z = YH; }

// ---- figures, every frame. Everything in peopleS is written as if it stood in the hall; the shaders mirror it.
const orig = {}, IDLE = ['111_28', '113_21', '77_02', '82_08'], tmp = v(), tmp2 = v(), HP = v(), ay = v(0, 1, 0), FWD = v(0, 0, -1);
const idle = (k, t, w = 1) => { const c = mc.clips[k]; orig[k] ||= [mc.data[c.off] / 4000, mc.data[c.off + 2] / 4000]; return { clip: k, t, w, loop: 'pingpong', yaw: -c.face, origin: orig[k] }; }, breath = (i = 0) => idle(IDLE[i % 4], T_ * 0.6 + i * 2.1);
function gait(clip, t, w = 1) { const c = mc.clips[clip], [s, l] = c.loop, f = (t * 30) % l, i = c.off + s * mc.stride, e = c.off + (s + l) * mc.stride, k = f / l; return { clip, t: (s + f) / 30, w, yaw: -c.dir, origin: [lerp(mc.data[i], mc.data[e], k) / 4000, lerp(mc.data[i + 2], mc.data[e + 2], k) / 4000] }; }
const toward = (yaw, dx) => (dx * Math.cos(yaw) > 0 ? 'Left' : 'Right'), STRIDE = () => { const c = mc.clips['37_01']; return c.stride / (c.loop[1] / 30) * 0.98; };
const put = (f, x, z, yaw) => { f.root.position.set(x, 0, z); f.root.rotation.y = yaw; }, upd = (f) => f.root.updateMatrixWorld(true);
const BOARD = 11, going = () => S.thing === 'ship' && S.name === 'dawn' && S.vt > BOARD - 1.6;
const lanP = v(), camL = v(), at = (l, p) => { for (const m of l.root.children) m.material.uniforms.uAt.value.copy(p); };
function moveYou(dt) {
  if (!people.you) return; const f = people.you, V = L.world > 0.5, vt = S.vt, dawn = S.name === 'dawn', still = S.name === 'turn'; let layers = [breath(0)], walk = 0; const aX = ptr.on ? clamp(ptr.gx, -1.1, 1.1) : Math.sin(T_ * 0.23) * 0.15, aY = ptr.on ? clamp(ptr.gy, 0.4, 2.6) : 1.6;
  you.auth.w = 1; const turn = going() ? ss(BOARD - 1.6, BOARD + 0.4, vt) : 0; you.yaw = Math.PI * (1 - turn);
  if (going() && vt > BOARD) walk = ss(0, 1.4, vt - BOARD) * ss(0, 1.1, PLACE[S.place].far + YZ - you.z);
  if (still) { you.x = S.youX; you.z = YZ; } else if (walk > 0) you.z += walk * dt * STRIDE() * f.hipH * 0.9; else { you.x = damp(you.x, V ? S.youX : clamp(aX * 0.22, -0.18, 0.18), 1.6, dt); you.z = damp(you.z, V ? YZ : S.name === 'far' || S.name === 'walk' ? 3.4 - 1.35 * ss(0, 4, S.name === 'walk' ? S.s : 0) : YH, 1.4, dt); }
  const live = V ? 0.35 : 1; you.lean = damp(you.lean, clamp((aX - you.x) * 8, -7, 7) * live, 2.4, dt); you.c = damp(you.c, clamp((aX - you.x) * 1.1, -0.8, 0.8) * live + (V ? 0.35 : 0), 1.8, dt); stand(you.auth, { c: -you.c, lean: -you.lean, l: 78, r: 78 }); you.auth.w = 1 - walk; if (walk > 0) layers = [{ ...breath(0), w: Math.max(0.001, 1 - walk) }, { ...gait('37_01', vt * 0.9), w: walk }];
  const alone = S.who === 'none', arms = dawn && alone && S.thing === 'ship' ? ss(0, 3, vt - BOARD - 5.5) : dawn && alone && S.thing === 'key' ? 0 : 0; if (arms > 0) stand(you.auth, { c: 0.3, l: lerp(78, -14, arms), r: lerp(78, -14, arms), fl: -6 * arms, fr: -6 * arms, el: 10, er: 10, stoop: 2 - 6 * arms });
  const fc = Math.cos(you.yaw); let ly = clamp((aX - you.x) * 0.6, -0.65, 0.65) * fc, lp = clamp((1.6 - aY) * 0.45, -0.35, 0.45), lr = 0; if (dawn || still) { ly *= 0.15; lp *= 0.15; const n = S.near; if (n) { const k = still ? 1 : ss(0.4, 2.2, n.arr) * (1 - 0.55 * ss(7, 10, n.arr)) * (1 - turn), low = n.kind === 'child' || n.kind === 'dog', d = Math.sign(n.px - you.x); ly = lerp(ly, d * fc * (low ? 0.6 : 0.68), k); lp = lerp(lp, low ? 0.40 : 0.05, k); lr = d * -fc * 0.12 * k; } else if (S.thing === 'cup') lp = -0.28 * ss(3, 6, vt); }
  if (face.on) { ly *= 0.35; lp *= 0.4; } you.lookX = damp(you.lookX, ly, 3, dt); you.lookY = damp(you.lookY, lp, 3, dt); you.lookR = damp(you.lookR, lr, 2, dt); look(f.extra, you.lookX, you.lookY, you.lookR); put(f, you.x, you.z, you.yaw); f.pose(layers, { auth: you.auth }); upd(f);
  // lantern on the right hand of the glass, as it is on the right hand of the visitor
  const near = S.near, hold = near && near.kind === 'child' && near.arr > 1 ? 1 : 0; you.arm = damp(you.arm, S.lit && !still ? 1 : 0, 2.2, dt); if (you.arm > 0.01) { tmp.set(you.x + 0.40, 1.02 + 0.02 * Math.sin(T_ * 1.3), you.z - 0.26); reach(f, 'Right', tmp, you.arm); upd(f); palm(f, 'Right', tmp2.set(0, -1, -0.2), HP.set(-1, 0, 0), you.arm); upd(f); curl(f, 'Right', 1.0, you.arm); upd(f); }
  f.by.RightHand.o.getWorldPosition(lanP); lanP.y -= 0.41; lantern.root.position.lerpVectors(lanP, tmp.set(you.x + 0.5, 0, you.z - 0.1), 1 - ss(0, 0.6, you.arm)); lantern.root.rotation.y = 0.4 + Math.sin(T_ * 0.9) * 0.08; lantern.root.visible = you.arm > 0.12; U.uFlameP.value.copy(lantern.root.position); U.uFlameP.value.y += 0.15; flameR.material.uniforms.at.value.copy(U.uFlameP.value); at(lantern, tmp2.set(U.uFlameP.value.x, U.uFlameP.value.y, -U.uFlameP.value.z));
  if (cup?.root.visible) { const up = dawn || still ? ss(3.2, 5.6, still ? 9 : vt) : 0, side = 'Left'; tmp.set(you.x - lerp(0.22, 0.30, up), lerp(1.16, 1.93, up), you.z - lerp(0.30, 0.16, up)); reach(f, side, tmp, 1); upd(f); palm(f, side, tmp2.set(0.6, 0.25, -0.5), HP.set(0, 0.2, -1), 0.9); upd(f); curl(f, side, 0.9, 1); upd(f); f.by.LeftHand.o.getWorldPosition(tmp); cup.root.position.set(tmp.x + 0.02, tmp.y + 0.03, tmp.z - 0.05); cup.root.scale.setScalar(1.35); }
  if (still && !S.cast.length && S.thing !== 'cup') { const w = ss(2.6, 4.2, S.s) * (1 - ss(8.6, 9.6, S.s)); if (w > 0) { reach(f, 'Left', tmp.set(you.x - 0.40 + 0.05 * Math.sin(S.s * 4.2), 1.74, you.z - 0.05), w); upd(f); palm(f, 'Left', tmp.set(-0.12 + 0.22 * Math.sin(S.s * 4.2), 1, 0), FWD, w); upd(f); } }
  U.uFeet.value[0].set(you.x, -you.z, 1);
  if (face.on) { try { face.tick(dt); } catch (e) { console.warn('face', e.message); face.stop(); } f.by.Head.o.getWorldPosition(tmp); FU.uHeadM.value.compose(tmp, hq.setFromAxisAngle(ay, you.yaw).multiply(f.by.Head.dq), one).invert(); FU.uBox.value.set(...face.box, face.asp || 1.33); } FU.uFaceK.value = face.k;
}
function moveCast(dt) {
  const vt = S.vt, dawn = S.name === 'dawn', still = S.name === 'turn', turn = going() ? ss(BOARD - 1.6, BOARD + 0.4, vt) : 0; for (let i = 1; i < 8; i++) U.uFeet.value[i].set(0, 0, 0);
  for (const c of S.cast) {
    const f = c.f, i = c.i; let layers, walk = 0, yaw = Math.PI; f.fade.value = damp(f.fade.value, 1, 1.6, dt); c.auth.w = 1; const come = dawn && vt > 2.4 + i * 0.35 && !turn;
    if (still) { c.px = c.x; c.pz = c.z; c.arr = 9; layers = [breath(i + 1)]; stand(c.auth, { c: c.side, stoop: c.kind === 'elder' ? 7 : 2 }); }
    else if (turn) { walk = vt > BOARD ? ss(0, 1.4, vt - BOARD) * ss(0, 1.1, PLACE[S.place].far + YZ - you.z) : 0; c.pz = c.z + you.z - YZ; c.px = damp(c.px, c.x, 2, dt); yaw = Math.PI * (1 - turn); layers = [{ ...breath(i + 1), w: 1.001 - walk }]; if (walk > 0 && !f.dog) layers.push({ ...gait('37_01', vt * 0.9 * (c.kind === 'child' ? 1.35 : 1) + (i + 1) * 0.67), w: walk }); stand(c.auth, { c: c.side, stoop: c.kind === 'elder' ? 7 : 2 }); c.auth.w = 1 - walk; c.arr += dt; }
    else {
      const dx = c.x - c.px, dz = c.z - c.pz, d = Math.hypot(dx, dz); walk = come ? ss(0, 0.55, d) * ss(0, 0.7, vt - 2.4 - i * 0.35) : 0; const sp = (c.kind === 'child' ? 1.85 : c.kind === 'elder' ? 1.15 : 1.3) * Math.max(0.12, walk); if (come && d > 0.004) { const m = Math.min(d, sp * dt); c.px += dx / d * m; c.pz += dz / d * m; } else if (come) c.arr += dt; yaw = Math.PI + clamp(Math.atan2(-dx, -dz), -0.5, 0.5) * walk;
      const k = c.kind === 'child' ? '35_17' : i % 2 ? '08_04' : '37_01', cl = mc.clips[k], cad = sp / (cl.stride / (cl.loop[1] / 30) * (f.hipH || 0.5)); layers = [{ ...breath(i + 1), w: 1.001 - walk }]; if (walk > 0 && !f.dog) layers.push({ ...gait(k, (c.ct += dt * cad)), w: walk }); stand(c.auth, { c: c.side * (c.x > S.youX ? -1 : 1), stoop: c.kind === 'elder' ? 7 : 2 }); c.auth.w = 1 - walk;
    }
    if (!turn) yaw += Math.sign(c.px - S.youX) * (c === S.near ? 0.26 : 0.17) * (1 - walk) * ss(0, 1.5, c.arr); c.yaw = yaw; put(f, c.px, c.pz, yaw);
    if (f.dog) { const w = walk > 0.25, a = f.act[w ? 'Walk' : 'Idle_2'] || f.act.Idle; if (f.cur !== a) { a.reset().fadeIn(0.5).play(); f.cur?.fadeOut(0.5); f.cur = a; } f.root.rotation.y = yaw + (w ? 0 : (c.x > S.youX ? 0.75 : -0.75) * (turn ? -1 : 1)); f.mixer.update(dt * (w ? 1.2 : 0.8)); f.after(T_); }
    else { const fc = Math.cos(yaw), dir = Math.sign(S.youX - c.px), near = c === S.near, lay = near && c.kind !== 'child' && !turn ? ss(4.5, 7.5, c.arr) : 0, k = ss(0.6, 2.4, c.arr) * (lay > 0 ? 1 : 1 - 0.6 * ss(9, 12, c.arr)) * (near ? 1 : 0.55) * (1 - turn); if (lay > 0) stand(c.auth, { c: lerp(c.side * (c.x > S.youX ? -1 : 1), -dir * fc * 0.7, lay), lean: -dir * fc * 5 * lay, stoop: 2 }); look(f.extra, dir * fc * 0.62 * k * (1 - 0.7 * lay), (c.kind === 'child' ? -0.30 : 0.10) * k, -dir * fc * (c.kind === 'child' ? 0 : near ? 0.13 + 0.32 * lay : 0.10) * k); f.pose(layers, { auth: c.auth }); }
    upd(f); U.uFeet.value[i + 1].set(c.px, -c.pz, f.dog ? 0.9 : c.kind === 'child' ? 0.75 : 1);
  }
  for (const c of S.crowd) { const f = c.f, up = dawn ? ss(4.6 + c.i * 0.35, 6.2 + c.i * 0.35, vt) * (0.88 + 0.12 * Math.sin(vt * 2.6 + c.i * 1.7)) : 0; f.fade.value = damp(f.fade.value, 1, 1.2, dt); const one = c.i % 2; stand(c.auth, { c: c.side * Math.cos(T_ * 0.5 + c.i), stoop: 2 - 4 * up }); put(f, c.x, c.z, Math.PI + c.x * 0.13); look(f.extra, 0, -0.1 * up, 0); f.pose([breath(c.i)], { auth: c.auth }); upd(f); if (up > 0) { f.by.Head.o.getWorldPosition(tmp2); const hh = tmp2.y, w = Math.min(1, up * 1.1); for (const [sd, d] of one ? [['Left', -1]] : [['Left', -1], ['Right', 1]]) { reach(f, sd, tmp.set(tmp2.x + d * hh * 0.15, hh * (1.24 + 0.03 * Math.sin(vt * 3 + c.i)), tmp2.z - 0.05), w); upd(f); palm(f, sd, tmp.set(d * 0.15, 1, 0), FWD, w); upd(f); } } }
  // hands and shoulders
  const me = people.you, get = (p) => (p.me ? { f: me, x: you.x, z: you.z, yaw: you.yaw, kind: 'adult' } : { f: p.f, x: p.px, z: p.pz, yaw: p.yaw, kind: p.kind, arr: p.arr }), E = S.row || [];
  for (let i = 0; i + 1 < E.length; i++) {
    const p = E[i], q = E[i + 1]; if (p.kind === 'dog' || q.kind === 'dog') continue; const a = get(p), b = get(q), kid = a.kind === 'child' || b.kind === 'child', arr = Math.min(a.arr ?? 99, b.arr ?? 99); if (S.thing === 'cup' && q.me) continue; const w = kid || p.me || q.me ? Math.max(ss(0.5, 2.2, arr), turn) : 0; if (w <= 0) continue;
    tmp2.set((a.x + b.x) / 2, kid ? 0.74 : 0.81, (a.z + b.z) / 2 + (Math.cos(a.yaw) < 0 ? -0.03 : 0.03)); for (const [o, d] of [[a, 1], [b, -1]]) { const c = kid && o.kind === 'child', sd = toward(o.yaw, d); tmp.copy(tmp2); tmp.x -= d * (c ? 0.058 : 0.004); tmp.y += c ? 0.066 : 0.062; reach(o.f, sd, tmp, w); upd(o.f); palm(o.f, sd, tmp.set(d * (c ? 1 : 0.12), c ? 0.35 : -1, 0), HP.set(d, 0, 0), w * 0.95); upd(o.f); curl(o.f, sd, c ? 0.5 : 1.05, w); upd(o.f); }
  }
}
function moveThings(dt) {
  for (const p of [cup, ship, house]) if (p?.root.visible) p.fade.value = damp(p.fade.value, 1, 1.4, dt);
  if (ship?.root.visible) { const sea = S.place === 'umhlanga', t = T_; ship.root.scale.setScalar(36); ship.root.position.set(11.5 - S.vt * 0.08, sea ? -0.8 : 7.0 + Math.sin(t * 0.33) * 0.35, 118); ship.root.rotation.set(Math.sin(t * 0.31) * 0.015, 0.75, Math.sin(t * 0.42) * 0.028); }
  if (house.root.visible) { house.root.position.set(2.9, 2.75, 50); house.root.scale.setScalar(1.0); house.root.rotation.y = -0.30; }
}

// ---- frame
function frame(dt) {
  T_ += dt; U.uTime.value = T_ % 1000; flow(dt); for (const q of U.uRip.value) q.z += dt;
  for (const [k, q] of [['candle', S.name === 'dawn' ? 5 : 1.2], ['day', 0.55], ['world', 2], ['mist', L.mistT ? 5 : 3], ['sun', S.name === 'turn' ? 1.1 : 0.5], ['words', L.wordsT ? 2.6 : 5], ['fade', 2]]) L[k] = damp(L[k], L[k + 'T'], q, dt);
  S.lit = L.candle > 0.3; const fl = 1 + 0.07 * Math.sin(T_ * 9.1) * Math.sin(T_ * 5.3) + 0.05 * Math.sin(T_ * 23) * Math.sin(T_ * 1.7), ck = L.candle * fl; U.uCandle.value.set(1, 0.50, 0.19).multiplyScalar(20 * ck);
  flame.material.uniforms.k.value = flameR.material.uniforms.k.value = clamp(L.candle * 1.3) * fl; flame.visible = flameR.visible = L.candle > 0.03;
  U.uWorld.value = L.world; U.uDay.value = L.day; U.uMist.value = L.mist; U.uOpen.value = S.cloud ? L.open : 1; U.uWordsA.value = L.words; const warm = S.cloud?.col === 'warm'; U.uMistC.value.lerp(tmp.set(...(warm ? [0.42, 0.25, 0.10] : [0.11, 0.15, 0.25])), 1 - Math.exp(-4 * dt));
  U.uPulse.value = S.ask ? Math.max(0, Math.sin(T_ * 2.6)) * ss(5, 8, S.idle) + Math.exp(-(T_ - (S.nudge ?? -9)) * 3) * 1.6 : 0;
  const bright = S.name === 'dawn' || S.name === 'turn' ? L.sun : 0; U.uMoon.value.set(0.32, 0.47, 0.80).multiplyScalar(1.5 * (1 - 0.45 * bright));
  const p = S.place && PLACE[S.place]; U.uSunI.value = 7.5 * L.sun; if (p && L.world > 0.01) U.uGlow.value.set(...p.haze).multiplyScalar(5.0 * L.day * L.world).add(tmp.set(...p.sun).multiplyScalar(0.8 * L.day * L.world)); else U.uGlow.value.set(1, 0.62, 0.27).multiplyScalar((S.name === 'far' ? 1.7 : 0.7) * (0.9 + 0.1 * Math.sin(T_ * 1.1))); if (S.cloud) U.uGlow.value.addScaledVector(U.uMistC.value, 1.8 * L.mist);
  const low = S.name === 'turn' ? ss(0, 3, S.s) : 0, el = lerp(13, 2.0, low) * Math.PI / 180, az = U.uYaw.value * 1.5 * (1 - low * 0.8) * Math.PI / 180; const sd = S.name === 'turn' ? 17 : 200, sy = S.name === 'turn' ? lerp(1.55, 1.02, low) - 1.9 : Math.sin(el) * 200; U.uSunP.value.set(Math.sin(az) * Math.cos(el) * sd, 1.9 + sy, -Math.cos(az) * Math.cos(el) * sd);
  if (S.name === 'turn') { const k = ss(0, 2, S.s); U.uSqueezeG.value.set(-k * clamp(1 - 0.74 / Math.max(S.half + 0.2, 0.74), 0, 0.42), 0); U.uDogLift.value = k * 0.22; }
  // camera
  const kk = reduce ? 3 : C.rate; for (const a of ['x', 'y', 'z']) C.pos[a] = damp(C.pos[a], C.tp[a], kk, dt); C.look.lerp(C.tl, 1 - Math.exp(-kk * dt)); C.yaw = damp(C.yaw, C.yawT, 1.35, dt);
  const asp = innerWidth / innerHeight, por = clamp((1.15 - asp) / 0.65); S.vast = damp(S.vast ?? 1, S.name === 'far' ? 1 : 0, 0.7, dt); cam.fov = lerp(39, 60, por) + 9 * S.vast * (1 - por); const m = S.ask ? 0.035 : 0.10; you.cx = damp(you.cx || 0, (ptr.on && !ptr.touch ? ptr.nx : 0) * m, 2, dt); you.cy = damp(you.cy || 0, (ptr.on && !ptr.touch ? ptr.ny : 0) * m * 0.45, 2, dt); const step = S.name === 'walk' ? Math.sin(Math.PI * clamp(S.s / 4.2)) : 0;
  cam.position.set(C.pos.x + you.cx + Math.sin(T_ * 0.31) * 0.012 + Math.sin(S.s * 5.2) * 0.012 * step, C.pos.y + you.cy + Math.sin(T_ * 0.43) * 0.010 - Math.abs(Math.sin(S.s * 5.2)) * 0.022 * step, C.pos.z); tmp.copy(C.look).sub(cam.position); tmp.applyAxisAngle(ay, -C.yaw); const ty = ss(0, Math.PI, C.yaw); if (ty > 0.001) { cam.position.z = lerp(cam.position.z, 3.4, ty); tmp.y = lerp(tmp.y, 0.46, ty); } cam.lookAt(tmp.add(cam.position)); cam.updateProjectionMatrix(); cam.updateMatrixWorld(); tmp.set(0, 0.62, 0).project(cam); { const fit = L.world > 0.5 ? clamp(0.92 * (C.pos.z + YZ) / C.pos.z / ((S.half || 0.3) + 0.30), 0.80, 1.24) : 1.24; S.zm = damp(S.zm || 1.24, S.ask && S.pics ? Math.min(1.04, fit) : S.name === 'dawn' && S.thing === 'key' ? Math.min(1.06, fit) : fit, 1.6, dt); S.fz = damp(S.fz || 0, S.faceTill > T_ ? 1 : 0, 1.7, dt); if (people.you && S.fz > 0.002) { people.you.by.Head.o.getWorldPosition(tmp2); tmp2.y += 0.03; tmp2.z = -tmp2.z; tmp2.project(cam); tmp.lerp(tmp2, S.fz); } S.zoom = [tmp.x, tmp.y, lerp(S.zm, 3.1, S.fz)]; } U.uCam.value.copy(cam.position); U.uInvVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
  // the lantern in the visitor's own hand
  if (lantern2) { const hw = Math.tan(cam.fov * Math.PI / 360) * asp; camL.set(hw * 1.25 * 0.80, -0.27 - 0.13 * por, -1.25); camL.y += Math.sin(T_ * 1.3) * 0.006 - (1 - L.candle) * 0.35; camL.applyMatrix4(cam.matrixWorld); lantern2.root.scale.setScalar(0.92); lantern2.root.position.set(camL.x, camL.y - 0.13, -camL.z); lantern2.root.rotation.y = 0.5 + Math.sin(T_ * 0.8) * 0.06; U.uFlame.value.set(camL.x, camL.y + 0.0, camL.z); flame.material.uniforms.at.value.copy(U.uFlame.value); at(lantern2, U.uFlame.value); lantern2.root.children[0] && lantern2.root.traverse((o) => o.material && o.material.uniforms.uFlameP.value.set(camL.x - 0.5, camL.y + 0.25, -camL.z - 0.35)); lantern2.root.visible = L.candle > 0.02; }
  // inscription: letters turn round one after another as you come near
  const tn = S.name === 'far' ? ss(2.2, 6, S.s) * 0.35 : 1; insc.items.forEach((q, i) => { const t = S.name === 'far' ? S.s - 2.0 - i * 0.16 : 99; const goal = t > 0 ? 1 : 0; const was = q.turn; q.turn = damp(q.turn, goal, 3.2, dt); q.heat = damp(q.heat, q.turn > 0.03 && q.turn < 0.97 ? 1 : bright * 0.25 + (S.cloud ? 0.35 : 0.10), 2.2, dt); }); insc.set();
  // which words are under the hand
  S.hot = S.ask ? (S.kb >= 0 ? S.kb : ptr.on ? rowAt() : -1) : -1; const real = S.hot; if (S.ask && S.hot < 0 && S.idle > 3.5) S.hot = Math.floor((S.idle - 3.5) / 0.95) % rows.length; if (S.ask && real < 0 && S.idle > 7 && !S.taught && !S.hinted) { S.hinted = true; say('Touch an answer in the glass.'); } const h = U.uHot.value; if (S.hot >= 0) { h.x = rows[S.hot].y; h.y = 0.105; h.w = rows[S.hot].pic ? S.hot : -1; } for (const t of U.uTile.value) t.w = S.pics && t.z ? ss(0.2, 0.9, L.words) : 0; h.z = damp(h.z, real >= 0 ? 1 : S.hot >= 0 ? 0.75 : 0, 10, dt); canvas.style.cursor = real >= 0 || (S.ask && rows.length === 1) || S.name === 'far' || S.name === 'out' ? 'pointer' : 'default';
  if (people.you) { moveYou(dt); moveCast(dt); moveThings(dt); } sound.tick(L, S); L.exp = damp(L.exp, bright > 0.05 ? 1.12 : 1.55, 1, dt); post.f.u.uExp.value = L.exp; post.f.u.uFade.value = L.fade; motes.material.uniforms.uPx.value = post.main.height;
}
function render() {
  r.info.reset(); const looking = C.yaw < 1.6;
  if (L.sun > 0.002 && people.you) { gcam.position.copy(U.uSunP.value); { const d = gcam.position.length(); gcam.fov = 2 * Math.atan(3.0 / d) * 180 / Math.PI; gcam.near = Math.max(1, d - 70); gcam.far = d + 30; gcam.updateProjectionMatrix(); } gcam.lookAt(0, 1.9, 0); gcam.updateMatrixWorld(); U.uGoboVP.value.multiplyMatrices(gcam.projectionMatrix, gcam.matrixWorldInverse); const fs = [people.you, ...S.cast.map((c) => c.f)], hid = [world, lantern.root, flameR, cup?.root, ship?.root, house.root, ...S.crowd.map((c) => c.f.root)].filter((o) => o?.visible); fs.forEach((f) => setGobo(f, true)); hid.forEach((o) => { o.visible = false; }); r.setRenderTarget(gobo); r.setClearColor(0, 0); r.autoClear = true; r.render(peopleS, gcam); r.setClearColor(0, 1); fs.forEach((f) => setGobo(f, false)); hid.forEach((o) => { o.visible = true; }); }
  r.autoClear = false; if (looking) { const e = cam.projectionMatrix.elements, keep = e.slice(), inv = U.uInvVP.value.clone(), [px, py, z] = S.zoom || [0, 0, 1]; for (let c = 0; c < 16; c += 4) { e[c] = z * e[c] + (1 - z) * px * e[c + 3]; e[c + 1] = z * e[c + 1] + (1 - z) * py * e[c + 3]; } U.uInvVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert(); r.setRenderTarget(post.refl); r.clear(); if (L.world < 0.995) { U.uMir.value = -1; motes.visible = insc.mesh.visible = false; r.render(hallS, cam); motes.visible = insc.mesh.visible = true; U.uMir.value = 1; } r.render(peopleS, cam); keep.forEach((q, i) => { e[i] = q; }); U.uInvVP.value.copy(inv); }
  r.setRenderTarget(post.main); r.clear(); r.render(hallS, cam); if (looking) r.render(glassS, cam); r.render(handS, cam); r.autoClear = true; post.run();
}
// ---- size, quality, loop
function resize() { const dpr = Math.min(devicePixelRatio || 1, 1.5) * quality, w = Math.max(2, Math.round(innerWidth * dpr)), h = Math.max(2, Math.round(innerHeight * dpr)); r.setPixelRatio(1); r.setSize(w, h, false); post.size(w, h, dpr > 1.2 ? 0.8 : dpr < 0.7 ? 0.7 : 1); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();
let last = 0, slow = 0, cpu = 0; const auto = !Q.has('q');
function loop(t) {
  requestAnimationFrame(loop); if (document.hidden) { last = t; return; } const raw = (t - last) / 1000; last = t; const a = performance.now(); frame(clamp(raw, 0.001, 0.05)); render(); cpu = lerp(cpu, performance.now() - a, 0.05);
  if (auto && T_ > 4 && raw < 0.2) { slow = raw > 0.0215 ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 50 && quality > 0.45) { quality = Math.max(0.45, quality * 0.84); slow = 0; post.pr.u.uSteps.value = quality < 0.7 ? 16 : 22; resize(); } }
}
document.addEventListener('visibilitychange', () => sound.pause(document.hidden));
window.__m = { gobo, sound, V3, cam, S, L, C, U, you, frame, render, go, r, post, people, face, choose, ptr, got, rest, become, get rows() { return rows; }, get cpu() { return cpu; }, get quality() { return quality; }, clear };
window.__m.bench = (n = 60) => { const gl = r.getContext(), px = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); sync(); const a = []; for (let i = 0; i < n; i++) { const t = performance.now(); render(); sync(); a.push(performance.now() - t); } a.sort((x, y) => x - y); return { median: +a[n >> 1].toFixed(2), p95: +a[Math.floor(n * 0.95)].toFixed(2) }; };
go('far'); frame(0.016); render(); document.body.classList.add('on'); if (Q.has('hold')) window.done = 1; else requestAnimationFrame((t) => { last = t; loop(t); });
