import * as T from 'three';
import { LCD, W, H } from './lcd.js';
import { Snake, Bricks } from './games.js';
import { makePhone, parse, scratchTexture } from './phone.js';
import { makeRoom, projector, SHOT, HERO } from './room.js';
import { World, SZ } from './world.js';
import { Post } from './post.js';
import { Sound, LINES, MOM, loadMom, tuneRooms } from './audio.js';
import { tip } from './tips.js';
import { CODEC, SKY } from './glsl.js';
import { HOURS, PHONE_CROP } from './hours.js';

const Q = new URLSearchParams(location.search), FILM = Q.has('film'), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.querySelector('canvas'), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, smooth = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), v1 = V(), v2 = V(), v3 = V(), q1 = new T.Quaternion();
const r = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); r.setClearColor(0, 1); r.autoClear = false; r.info.autoReset = false; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(), cam = new T.PerspectiveCamera(40, 1, 1, 9000), lcd = new LCD(), sound = new Sound(), coarse = matchMedia('(pointer: coarse)').matches;
const u = v => ({ value: v });
const U = { pano: u(null), pano2: u(null), skyMix: u(0), toRoom: u(new T.Matrix3()), sunRoom: u(V()), sunW: u(V()), sunC: u(V()), ambC: u(V()), glowCol: u(V(.27, .56, .055)), back: u(1), rise: u(0), time: u(0), night: u(0), lampOn: u(0), glow: u([0, 1, 2].map(() => new T.Vector4(0, 0, 0, 0))), lcdT: u(null), hmap: u(null), camW: u(V()), wallH: u(4.5), glass: u(1), inOn: u(0), scrT: u(null), sunOut: u(1), focusZ: u(1), resY: u(1), lift: u(0), deskC: u(V()), plate: u(null), plate2: u(null), bare: u(null), hero: u(null), hero2: u(null), bakeT: u(null), bakeT2: u(null), bakeM: u(new T.Matrix4()), bakeE: u(V()), bakeC: u(new T.Vector4(...PHONE_CROP)), bakeW: u(1), mixT: u(0), lcdGlow: u(V()), sunk: u(0), fr: u(0), w2l: u(new T.Matrix4()) };
const post = new Post(r, U);

// ---------------------------------------------------------------- loading
const file = (p, as) => fetch(new URL(p, document.baseURI)).then(x => { if (!x.ok) throw Error(p); return x[as](); });
async function texture(p, { mip = true, wrap = false, aniso = 4, half = 0 } = {}) { const b = await createImageBitmap(await p, { imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none', ...(half && coarse ? { resizeWidth: half, resizeQuality: 'medium' } : {}) }); const t = new T.Texture(b); t.flipY = false; t.colorSpace = T.NoColorSpace; t.generateMipmaps = mip; t.minFilter = mip ? T.LinearMipmapLinearFilter : T.LinearFilter; t.anisotropy = aniso; if (wrap) t.wrapS = T.RepeatWrapping; t.needsUpdate = true; return t; }
const hours = [], rest = ms => new Promise(k => setTimeout(k, ms)), PICS = { hero: { half: 1600 }, bake: {}, plate: { half: 1088 }, bare: { mip: false } };
// later hours arrive one picture at a time, so nobody feels them land
// the sky and its reflections for every hour are made behind the poster, because building them takes a few frames
const skies = HOURS.map(async o => { const h = { ...o }; h.pano = await texture(file(`./${h.name}-pano.avif`, 'blob'), { wrap: true }); prepare(h); return h; });
const loadHour = (i, gentle) => hours[i] ??= (async () => { const h = await skies[i], get = Object.fromEntries(Object.keys(PICS).map(k => [k, file(`./${h.name}-${k}.avif`, 'blob')])); if (gentle) { await Promise.all(Object.values(get)); for (const k in PICS) { h[k] = await texture(get[k], PICS[k]); await rest(90); r.initTexture(h[k]); await rest(90); } } else await Promise.all(Object.keys(PICS).map(async k => { h[k] = await texture(get[k], PICS[k]); })); return hours[i].ready = h; })();
const pm = new T.PMREMGenerator(r), eq = new T.WebGLRenderTarget(1024, 512, { type: T.HalfFloatType, depthBuffer: false }), one = new T.WebGLRenderTarget(1, 1, { type: T.FloatType, depthBuffer: false });
const mEq = new T.ShaderMaterial({ depthTest: false, uniforms: { pano: u(null), pano2: u(null), skyMix: u(0), toRoom: u(new T.Matrix3()), n: u(V()) }, vertexShader: 'varying vec2 u_;void main(){u_=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: `precision highp float;varying vec2 u_;uniform vec3 n;${CODEC}${SKY}
void main(){if(dot(n,n)>.5){vec3 c=vec3(0);float w=0.;for(int i=0;i<256;i++){float y=1.-(float(i)+.5)/128.,a=float(i)*2.39996;vec3 d=vec3(cos(a)*sqrt(1.-y*y),y,sin(a)*sqrt(1.-y*y));float k=max(0.,dot(d,n));c+=sky(d,5.)*k;w+=k;}gl_FragColor=vec4(c/w,1.);}else{float p=(u_.x-.5)*6.2831853,t=(u_.y-.5)*3.14159265;gl_FragColor=vec4(sky(vec3(cos(p)*cos(t),sin(t),sin(p)*cos(t)),1.),1.);}}` });
function prepare(h) { const m = mEq.uniforms, px = new Float32Array(4), avg = n => { m.n.value.copy(n); post.pass(mEq, one); r.readRenderTargetPixels(one, 0, 0, 1, 1, px); return V(px[0], px[1], px[2]); }; m.pano.value = m.pano2.value = h.pano; if (h.amb) { h.amb = V(...h.amb); h.desk = V(...h.desk); } else { h.amb = avg(v1.set(0, .95, .3).normalize()); h.desk = avg(v1.set(0, -1, 0)); console.info(h.name, 'amb', h.amb.toArray().map(x => +x.toFixed(3)), 'desk', h.desk.toArray().map(x => +x.toFixed(3))); } m.n.value.set(0, 0, 0); post.pass(mEq, eq); eq.texture.mapping = T.EquirectangularReflectionMapping; h.env = pm.fromEquirectangular(eq.texture).texture; r.setRenderTarget(null); h.sun = V(...h.sun); h.sunC = V(...h.sunC); }

// ---------------------------------------------------------------- stage
const sun = new T.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); Object.assign(sun.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 10, far: 600 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = .12; sun.shadow.radius = 2.5; scene.add(sun, sun.target);
let phone, room, world, dome;
const REST = { p: V(0, 24.5, 0), q: new T.Quaternion().setFromEuler(new T.Euler(-Math.PI / 2 + Math.PI / 10, 0, 0)).premultiply(new T.Quaternion().setFromAxisAngle(V(0, 1, 0), -Math.PI / 20)) };
const held = { on: false, amt: 0, v: 0, rx: 0, ry: 0, tx: 0, ty: 0 };
const PICKUP = .6;   // a breath of line noise before anybody speaks
let said = false, dawn = 0, late = 2;   // starting over runs the evening backwards, from `late` to the afternoon
let hour = 0, hourT = 0, state = 'menu', game = null, round = 0, dive = 0, want = 0, since = 0, caller = 'Mom', auto = FILM, light = 1, lightOff = 1e9, quake = 0, now = 0, cy = Math.PI, flash = 0, dip = 0, started = false, hintT = 0;
const mouse = { x: 0, y: 0, sx: 0, sy: 0 }, kick = { x: 0, y: 0, vx: 0, vy: 0 }, turnKeys = { t: -9, from: 0 }; let hover = null, touch = coarse; const shown = {};
const ROUNDS = [() => new Snake(fx, { speed: 5, wallsAt: 2, goal: 4 }), () => new Bricks(fx), () => new Snake(fx, { speed: 6.2, maze: true, goal: 10 })];

const fx = {
  step: () => sound.step((fx.n = (fx.n ?? 0) + 1)),
  eat: (x, y, n) => { sound.eat(n); world.wave(3.5 + x * 4, 11.5 + y * 4, 2.6); flash = Math.max(flash, .05); buzzPhone(18); },
  bump: (x, y) => { sound.bump(); quake = .5; world.wave(3.5 + x * 4, 11.5 + y * 4, 1.6, 50); buzzPhone(40); },
  shatter: (x, y, n) => { const a = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) a.push([x + i, y + j, 2], [x + i, y + j, 2]); world.burst(a, { power: 1.2 }); },
  raise: px => { sound.raise(); quake = .7; for (const [x, y] of px) if ((x + y) % 2) world.wave(3.5 + x * 4, 11.5 + y * 4, 1.3, 40); buzzPhone(60); },
  wall: () => sound.tap(440), pad: () => sound.tap(660), miss: x => { sound.bump(); quake = .4; world.wave(x, 46, 1.8); },
  smash: (x, y, px, dx, dy) => { sound.smash(px.length); world.burst(px, { power: 1.1, dir: [dx * .9, dy * .9], drift: true }); world.wave(x, y, 1.1, 40); quake = Math.max(quake, .16); },
};
const buzzPhone = ms => { if (dive > .5) navigator.vibrate?.(ms); };

// ---------------------------------------------------------------- what the little chip draws
// a little snake after a crumb, 3 px thick like the one in the game
const coil = () => { for (const a of [[22, 29, 12, 3], [31, 17, 3, 15], [31, 17, 12, 3], [40, 17, 3, 15], [40, 29, 12, 3], [51, 28, 6, 5]]) lcd.rect(...a); lcd.px(54, 29, 0); lcd.px(58, 30); for (const [x, y] of [[63, 29], [62, 30], [64, 30], [63, 31]]) lcd.px(x, y); };
function screen() {
  if (state === 'play') { game.draw(lcd); if (now - hintT < 5 && game.kind === 'snake') hint(); return; }
  lcd.clear(); const mid = { align: .5 };
  if (state === 'menu') { lcd.text('Snake', 42, 2, { ...mid, bold: 1 }); coil(); if (now % 1.1 < .78) lcd.text('Play', 42, 38, { ...mid, bold: 1 }); for (let i = 0; i < 4; i++) { lcd.rect(1, 12 + i * 7, 2 + (3 - i), 5); lcd.rect(83 - (2 + (3 - i)), 12 + i * 7, 2 + (3 - i), 5); } }
  else if (state === 'call') {
    const w = Math.floor(now * 5) % 2; lcd.text(caller, 42, 1, { ...mid, bold: 1, tall: 7 }); lcd.text('calling', 42, 11, mid); for (const s of [-1, 1]) for (let k = 0; k < 2 + w; k++) for (let a = -3 - k; a <= 3 + k; a++) lcd.px(42 + s * (17 + k * 4 + 3 - Math.abs(a) * .5), 5 + a, 1);
    for (const [t, x, w, lit] of [['Decline', 1, 40, true], [caller === 'Dad' ? 'Coming!' : 'Answer', 43, 40, false]]) { lcd.rect(x, 26, w, 13, 1, 3); if (!lit) lcd.rect(x + 1, 27, w - 2, 11, 0); lcd.text(t, x + w / 2, 29, { align: .5, v: lit ? 0 : 1 }); }
    for (let a = 0; a < 4; a++) { lcd.rect(20 - a - 4, 41 + a, 1, 5 - a); lcd.rect(16 - a, 45, 1, 1); lcd.rect(60 - 3 + a, 41 + a, 7 - a * 2, 1); } }
  else if (state === 'sent') { if (caller === 'Dad') lcd.text('Nice try.', 42, 19, { ...mid, bold: 1 }); else { lcd.text('5 more', 42, 12, { ...mid, bold: 1 }); lcd.text('minutes!', 42, 25, { ...mid, bold: 1 }); } }
  else if (state === 'talk') { lcd.text(caller, 42, 4, { ...mid, bold: 1 }); lcd.text('00:0' + Math.min(9, Math.floor(since)), 42, 15, mid); const say = caller === 'Dad' ? since > 1 && ['Now.'] : since > PICKUP + MOM.okay ? ['Five more', 'minutes.'] : since > PICKUP + MOM.dinner && ["Dinner's", 'ready!']; if (say) say.forEach((s, i) => lcd.text(s, 42, 27 + i * 10, { ...mid, bold: 1 })); }
  else if (state === 'end') { lcd.text(HOURS[hour].clock, 82, 1, { align: 1 }); lcd.text('Pause saved', 42, 17, mid); lcd.text('Play again', 42, 34, { ...mid, bold: 1 }); }
}
function hint() { const [x, y] = game.body[0], d = game.dir, f = [[0, -1], [1, 0], [0, 1], [-1, 0]][d], s = [-f[1], f[0]], cx = 2 + x * 4 + 1 + f[0] * 5, cyy = 10 + y * 4 + 1 + f[1] * 5; if (now % .5 > .36) return; for (const k of [-1, 1]) for (let a = 0; a < 3; a++) for (const e of a ? [-1, 1] : [0]) { const o = (7 - a) * k; const X = cx + s[0] * o + f[0] * e * a, Y = cyy + s[1] * o + f[1] * e * a; if (X > 1 && X < 82 && Y > 9 && Y < 46) lcd.px(X, Y, 1, 0); } }

// ---------------------------------------------------------------- story
function begin() { if (state !== 'menu' && state !== 'end') return; if (state === 'end') { round = 0; dawn = 1; late = hour; toHour(0); } sound.beep(1180, .06); play(); }
function play() { game = ROUNDS[round](); world.debris.length = 0; world.h.fill(0); world.letters = null; state = 'play'; since = 0; want = 0; hintT = now + 1.6; cy = Math.PI; lightUp(); loadHour(Math.min(2, round + 1)); }
function ring() { caller = round === 2 ? 'Dad' : 'Mom'; state = 'omen'; since = 0; if (dive > .5) { sound.giant(); spell(); } else outside(); }
function outside() { state = 'call'; since = 0; want = 0; if (dive > .3) { sound.dive(true); flash = .5; } const h = Math.min(2, round + 1); hour = h; hourT = 0; sound.startRing(caller); lightUp(); }
function spell() { const l = new LCD(), n = l.text(caller, 0, 0, { bold: 1 }) - 2, cells = []; for (let y = 0; y < 8; y++) for (let x = 0; x < W; x++) if (l.on[y * W + x]) cells.push([x - n / 2, 4 - y]); const s = 1.3 * Math.min(1, cam.aspect / 1.15); world.letterQ = [0, 1, 0, 0]; world.spell(cells, s); letterTo(); }
// her name hangs in front of the window, wherever the camera is
function letterTo() { const c = U.camW.value; world.letterAt = [c.x, c.y + (game?.kind === 'bricks' ? 4.8 : 7.2), c.z - 34]; world.letterGlow = clamp((sound.late - 1.05) * 1.3, 0, .8); }
function choose(yes) { if (state !== 'call' || since < .25) return; sound.stopRing(); navigator.vibrate?.(yes ? 25 : [25, 50, 25]); tip(null); since = 0; if (yes) talk(); else { state = 'sent'; sound.decline(); } }
function talk() { state = 'talk'; since = 0; said = false; }
function end() { state = 'end'; since = 0; game = null; lightOff = now + 3.5; sound.beep(740, .09); }
function toHour(h) { hour = h; hourT = 0; }
function lightUp() { light = 1; lightOff = 1e9; }

// ---------------------------------------------------------------- hands
const ray = new T.Raycaster(), pt = new T.Vector2(), ptrs = new Map(); let down = null;
function pick(e) { pt.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(pt, cam); const h = ray.intersectObjects([phone.body, ...Object.values(phone.keys)], false)[0]; if (!h) return null; const p = phone.worldToLocal(h.point.clone()); return { key: h.object.userData.name, p, lcd: !h.object.userData.name && Math.abs(p.x) < 17.5 && p.y > 2.8 && p.y < 27 }; }
function press(name, hold = .11) { const k = phone.keys[name]; if (!k) return; k.userData.held = now + hold; const c = k.userData.c; kick.vx -= (c[1] + 8) * .0022; kick.vy += c[0] * .0050; sound.key(true, name === 'navi'); setTimeout(() => sound.key(false), hold * 1000); if (state !== 'end') lightUp(); setTimeout(() => act(name), 40); }
function act(k) {
  if (state === 'menu' || (state === 'end' && since > .6)) return begin();
  if (state === 'call') { if (k === 'navi') choose(true); else if (k === 'c') choose(false); return; }
  if (state === 'play') { if (k === 'navi') want = 1; if (k === 'c') want = 0; const d = { 2: 0, 6: 1, 8: 2, 4: 3 }[k]; if (d !== undefined) steer(d); }
}
// Inside, keys mean what they mean on screen. Left then back is a hairpin, left then forward is a step to the side,
// and back alone turns round. 'From' is the way you faced when this flurry of keys began.
function steer(d) {
  fx.used = (fx.used ?? 0) + 1; if (game.kind === 'bricks') { if (d & 1) game.move(game.to + (d === 1 ? 9 : -9)); return; } hintT = Math.min(hintT, now - 3.2); if (dive < .5) return game.aim(d);
  if (now - turnKeys.t > .6) turnKeys.from = game.heading; turnKeys.t = now; const off = (game.heading - turnKeys.from + 4) % 4, side = off === 1 ? 1 : off === 3 ? -1 : 0;
  if (d & 1) game.turn(d === 1 ? 1 : -1); else if (d === 2) side ? game.turn(side) : off === 0 && game.about(); else if (side) game.turn(-side);
}
function zoom(i) { if (state !== 'play' || since < 1) return; if (want !== i) { want = i; sound.dive(!i); } }
addEventListener('pointerdown', e => {
  if (e.target.closest?.('button')) return; touch = e.pointerType !== 'mouse'; sound.start(); if (FILM) return film.heard ? 0 : (film.heard = 1, rewind()); auto = false; ptrs.set(e.pointerId, e); if (ptrs.size > 1) { down = null; zoom(dive > .5 ? 0 : 1); return; } if (!phone) return;
  if (dive > .6) { down = { x: e.clientX, y: e.clientY, in: true, t: now }; if (game?.kind === 'bricks') padTo(e); else if (state === 'play' && e.pointerType === 'mouse') steer(e.clientX > innerWidth / 2 ? 1 : 3), down.used = true; return; }
  const h = pick(e); down = { x: e.clientX, y: e.clientY, h, t: now, rx: held.tx, ry: held.ty }; if (h?.key) { press(h.key, .16); down.key = true; }
});
addEventListener('pointermove', e => {
  mouse.x = e.clientX / innerWidth * 2 - 1; mouse.y = e.clientY / innerHeight * 2 - 1; if (dive > .6) { if (game?.kind === 'bricks') padTo(e); if (down?.in && !down.used && game?.kind === 'snake' && Math.abs(e.clientX - down.x) > 26) { steer(e.clientX > down.x ? 1 : 3); down.used = true; } return; }
  if (down && !down.key && !down.in) { const dx = e.clientX - down.x, dy = e.clientY - down.y; if (!held.on && down.h && Math.hypot(dx, dy) > 7 && state !== 'play') { held.on = true; sound.lift(); } if (held.on) { held.ty = down.ry + dx * .0085; held.tx = down.rx + dy * .0085; } } else if (phone && e.pointerType === 'mouse') { const h = pick(e); hover = h?.key || null; canvas.style.cursor = h ? (h.key || h.lcd ? 'pointer' : 'grab') : 'default'; }
});
const up = e => { ptrs.delete(e.pointerId); const d = down; down = null; if (!d) return; if (held.on) { held.on = false; held.back = now + 1.1; return; } if (d.in) { if (!d.used && game?.kind === 'snake' && state === 'play') steer(e.clientX > innerWidth / 2 ? 1 : 3); return; } if (d.key || !d.h) return; if (state === 'call' && d.h.lcd) { const row = (15.3 + SZ / 2 * .375 - d.h.p.y) / .45; if (row > 21) press(d.h.p.x < 0 ? 'c' : 'navi'); return; } if (d.h.lcd && state === 'play') zoom(1); else if (d.h.lcd || state === 'menu') press('navi'); };
addEventListener('pointerup', up); addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); down = null; held.on = false; });
addEventListener('wheel', e => { e.preventDefault(); if (Math.abs(e.deltaY) > 6) zoom(e.deltaY < 0 ? 1 : 0); }, { passive: false });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || !phone) return; touch = false; sound.start(); if (FILM) return film.heard ? 0 : (film.heard = 1, rewind()); auto = false; const k = e.key.length === 1 ? e.key.toLowerCase() : e.key, a = { ArrowUp: 0, w: 0, ArrowRight: 1, d: 1, ArrowDown: 2, s: 2, ArrowLeft: 3, a: 3 }[k]; if (k === 'm') return toggle(); if (k === ' ' || a !== undefined) e.preventDefault(); if (e.repeat && !(a & 1 && game?.kind === 'bricks')) return;
  if (k === ' ' && state === 'play') return zoom(dive > .5 ? 0 : 1); if (k === 'Escape') return state === 'call' ? press('c') : zoom(0);
  if (a !== undefined) { if (dive > .6 && state === 'play') return steer(a); return press(['2', '6', '8', '4'][a]); }
  if (k === 'Enter' || k === ' ') return press('navi'); if (k === 'Backspace' || k === 'c') return press('c'); if (/^[0-9*#]$/.test(k)) press(k);
});
function padTo(e) { pt.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); pt.y = Math.min(pt.y, -.25); ray.setFromCamera(pt, cam); const g = world.group; v1.copy(ray.ray.origin); g.worldToLocal(v1); v2.copy(ray.ray.origin).add(ray.ray.direction); g.worldToLocal(v2).sub(v1); const k = (54 - v1.z) / (v2.z || -1e-6); if (k > 0) game.move(v1.x + v2.x * k); }
const snd = document.querySelector('#snd'); function toggle() { sound.mute(sound.on); snd.classList.toggle('off', !sound.on); snd.setAttribute('aria-pressed', String(!sound.on)); } snd.onclick = () => { sound.start(); toggle(); };

// ---------------------------------------------------------------- frame
let scale = 1, fast = 0, bad = 0, acc = 0, cnt = 0, fit = true; const BUDGET = coarse ? 1.5e6 : 2.5e6;
// the canvas only changes with the window; `scale` changes the buffers behind it
function resize() { const c = innerWidth * innerHeight, d = Math.min(devicePixelRatio, 2, Math.sqrt(5.2e6 / c)), W2 = Math.round(innerWidth * d), H2 = Math.round(innerHeight * d); if (canvas.width !== W2 || canvas.height !== H2) { r.setPixelRatio(1); r.setSize(W2, H2, false); } const k = Math.min(d, Math.sqrt(BUDGET / c)) * scale; post.size(Math.round(innerWidth * k), Math.round(innerHeight * k)); cam.aspect = innerWidth / innerHeight; U.resY.value = post.h; fit = false; }
addEventListener('resize', () => { fit = true; });
const pose = { p: V(), t: V(), up: V() };
function chase() { // camera inside, in display units
  const p = pose.p, t = pose.t, tall = cam.aspect < 1; if (game?.kind === 'bricks') { if (tall) { p.set(mix(42, game.pad, .8), 34, 60.4); t.set(mix(42, game.pad, .8), 0, 34); } else { const k = smooth(.80, 1, dive); p.set(mix(42, game.pad, .45), mix(12, 19, k), mix(40, 70, k)); t.set(mix(42, game.pad, .55), mix(3, 5, k), mix(12, 32, k)); } }   // in through the glass first, then back to where the paddle is in view
  else { const h = world.head || [39, 1, 40], s = Math.sin(cy), c = Math.cos(cy); const B = tall ? 19 : 15; p.set(h[0] - s * B, tall ? 13 : 10.2, h[2] - c * B); t.set(h[0] + s * 12, tall ? 3 : 5.7, h[2] + c * 12); p.x = clamp(p.x, -2.5, 86.5); p.z = clamp(p.z, 10.5, 60.200);
    // come and go through the glass, over the plastic rim, then settle in behind the snake
    const o = 1 - smooth(.5, 1, dive); p.y += 30 * o; p.z = mix(p.z, Math.min(p.z, 40), smooth(0, 1, o)); }
  if (state === 'omen') t.y += 7.5 * smooth(.15, 1.1, since);
  return pose;
}
function frame(dt) {
  if (fit) resize(); now += dt; since += dt; const g = world.group; if (FILM) film(); else tips();
  // story clock
  if (state === 'play') {
    if (since > 1.25 && !game.seen) { game.seen = true; want = 1; sound.dive(false); }
    const entering = want && dive < .9; if (!entering) game.update(game.seen || game.kind === 'bricks' ? dt : dt / 2, auto);   // it starts gently, then waits for you to arrive
    if (since > 4 && hours[Math.min(2, round + 1)]?.ready) { const p = game.kind === 'snake' ? game.eaten / game.goal : clamp((game.total - game.left) / (game.total * (1 - game.goalLeft))); hourT += (clamp(Math.max(p, since / 75) * 1.15 - .12) - hourT) * (1 - Math.exp(-dt * .7)); }
    if ((game.done && (game.kind === 'snake' ? game.time - game.born > .9 : since > (FILM ? 6 : 16))) || since > (FILM ? (round ? 7.5 : 8.7) : 80)) ring();
  } else if (state === 'omen') { game.update(dt * .25, true); if (since > 2.0) outside(); hourT = Math.min(1, hourT + dt); }
  else if (state === 'call' && since > 30) choose(false); else if (state === 'sent' && since > 1.15) { if (caller === 'Dad') talk(); else { sound.beep(880, .05); round++; play(); hintT = 0; } } else if (state === 'talk') { if (!said && since > PICKUP) { said = true; const L = LINES[caller]; if (caller === 'Dad' || !sound.mom()) sound.voice(L.syl, L.base); } if (since > (caller === 'Dad' ? 3.2 : PICKUP + MOM.length + .5)) end(); }
  if (now > lightOff) light = 0; screen(); lcd.step(dt);
  // dive
  const sp = want ? (calm ? 1.6 : .46) : (state === 'call' ? 1.25 : .8); dive = clamp(dive + (want ? dt : -dt) * sp); const d = dive * dive * (3 - 2 * dive); const rise = smooth(.42, .84, d), sunk = (game?.kind === 'bricks' ? cam.aspect < 1 ? 32 : 18 : 9.5) * smooth(.22, .68, d); U.rise.value = rise; U.sunk.value = sunk; U.wallH.value = 4.5 + sunk; world.sink(sunk); phone.plate.position.z = -sunk * .375;
  // time of day
  const a = hours[hour]?.ready || hours[0].ready, to = dawn > 0 ? late : Math.min(2, hour + 1), b = hours[to]?.ready || a, k = dawn > 0 ? smooth(0, 1, dawn) : hourT; dawn = Math.max(0, dawn - dt / 1.3); U.plate.value = a.plate; U.bare.value = a.bare; U.plate2.value = b.plate; U.hero.value = a.hero; U.hero2.value = b.hero; U.bakeT.value = a.bake; U.bakeT2.value = b.bake; U.pano.value = a.pano; U.pano2.value = b.pano; U.mixT.value = U.skyMix.value = a === b ? 0 : k; U.lampOn.value = smooth(.3, 1, mix(a.lamp || 0, b.lamp || 0, k)); sound.late = mix(hour, to, k);
  U.sunRoom.value.copy(a.sun).lerp(b.sun, k).normalize(); U.sunC.value.copy(a.sunC).lerp(b.sunC, k); U.ambC.value.copy(a.amb).lerp(b.amb, k); U.deskC.value.copy(a.desk).lerp(b.desk, k); scene.environment = k > .5 ? b.env : a.env; scene.environmentIntensity = 1 + .9 * clamp(held.amt); post.grade.exposure.value = mix(a.exposure, b.exposure, k); sun.position.copy(U.sunRoom.value).multiplyScalar(300); const m = Math.max(...U.sunC.value.toArray(), 1e-4); sun.color.setRGB(U.sunC.value.x / m, U.sunC.value.y / m, U.sunC.value.z / m); sun.intensity = m;
  U.back.value += ((light ? mix(a.back, b.back, k) : 0) - U.back.value) * (1 - Math.exp(-dt * 9)); U.time.value = now; const bk = U.back.value; U.lcdGlow.value.copy(U.glowCol.value).multiplyScalar(bk * .22);
  // phone in hand
  const hw = held.on || now < (held.back || 0) ? 1 : 0, was = held.amt; held.v += ((hw - held.amt) * 130 - held.v * 19) * dt; held.amt += held.v * dt; if (!hw && was > .05 && held.amt <= .05) sound.land(); if (!hw) { const e = Math.exp(-dt * 7); held.tx *= e; held.ty = ((held.ty + Math.PI * 9) % (Math.PI * 2) - Math.PI) * e; } held.rx += (held.tx - held.rx) * (1 - Math.exp(-dt * 16)); held.ry += (held.ty - held.ry) * (1 - Math.exp(-dt * 16));
  const L = clamp(held.amt, 0, 1.15); U.lift.value = clamp(held.amt); const ringOn = state === 'call' && (sound.c ? sound.shaking : since % 2.1 < .95), sh = ringOn && !calm ? 1 : 0; phone.position.copy(REST.p).add(v1.set(0, 34, 40).multiplyScalar(L)); q1.setFromEuler(new T.Euler(held.rx * L + L * .45, held.ry * L, 0)); phone.quaternion.copy(REST.q); if (L > .001) phone.quaternion.premultiply(q1);
  kick.vx += (-kick.x * 620 - kick.vx * 26) * dt; kick.vy += (-kick.y * 620 - kick.vy * 26) * dt; kick.x += kick.vx * dt; kick.y += kick.vy * dt; phone.quaternion.multiply(q1.setFromEuler(new T.Euler(kick.x, kick.y, 0)));
  U.bakeW.value = (1 - smooth(.02, .3, L)) * (1 - smooth(.08, .30, d)); { const on = state === 'call' && since > .5, p = on ? .65 + .35 * Math.sin(now * 7) : 0, k = mix(1.3, .42, clamp((sound.late ?? 0) / 2)); phone.keys.navi.userData.hot.set(.03, .85, .10).multiplyScalar(k * (p + (on && hover === 'navi' ? .7 : 0))); phone.keys.c.userData.hot.set(1, .05, .03).multiplyScalar(k * (on ? 1.3 - p + (hover === 'c' ? .7 : 0) : 0)); }
  if (sh) { navigator.vibrate?.(60); const w = now * 173; phone.position.x += Math.sin(w) * .34 + Math.sin(now * 5) * .5; phone.position.y += Math.abs(Math.sin(w * 1.13)) * .36; phone.position.z += Math.cos(w * .9) * .22; phone.quaternion.multiply(q1.setFromAxisAngle(v1.set(0, 0, 1), Math.sin(w * .97) * .0075 + Math.sin(now * 3.1) * .012)); }
  for (const o of Object.values(phone.keys)) { const q = o.userData, to = q.held > now ? -.62 : 0; q.v += ((to - q.down) * 2600 - q.v * 62) * dt; q.down += q.v * dt; o.position.z = q.down; }
  phone.updateMatrixWorld(true); const M = g.matrixWorld, e = M.elements; U.w2l.value.copy(M).invert(); U.toRoom.value.set(e[0] / .375, e[4] / .375, e[8] / .375, e[1] / .375, e[5] / .375, e[9] / .375, e[2] / .375, e[6] / .375, e[10] / .375); v1.copy(U.sunRoom.value); U.sunW.value.set(v1.x * e[0] + v1.y * e[1] + v1.z * e[2], v1.x * e[4] + v1.y * e[5] + v1.z * e[6], v1.x * e[8] + v1.y * e[9] + v1.z * e[10]).normalize();
  // world
  const omen = state === 'omen' ? smooth(0, .5, since) : 0; U.glass.value = 1 - .85 * omen; if (state === 'omen') letterTo(); world.update(dt, { rise, game, buzz: omen, t: now }); quake = Math.max(quake * Math.exp(-dt * 7), omen * .42);
  if (game?.kind === 'snake' && world.headYaw !== undefined && dive > .9) { const y = state === 'omen' ? Math.PI : [Math.PI, Math.PI / 2, 0, -Math.PI / 2][game.dir]; const dy = ((y - cy + Math.PI * 5) % (Math.PI * 2)) - Math.PI; cy += dy * (1 - Math.exp(-dt * (calm ? 2.6 : 5.6))); } else if (!want) cy += (((Math.PI - cy + Math.PI * 5) % (Math.PI * 2)) - Math.PI) * (1 - Math.exp(-dt * 5));   // straighten up on the way out
  // camera: one continuous move. Distance shrinks geometrically, so the approach feels steady all the way through the glass.
  const s1 = .05, mk = 1 - Math.exp(-dt * 4); mouse.sx += (mouse.x - mouse.sx) * mk; mouse.sy += (mouse.y - mouse.sy) * mk; const tall = cam.aspect < .8, hf = calm ? 0 : 1;
  const hp = v1.copy(SHOT.pos), ht = v2.copy(HERO.aim); hp.x += (mouse.sx * 5 + Math.sin(now * .31) * .8) * hf; hp.y += (-mouse.sy * 3 + Math.sin(now * .23) * .6) * hf; frame.n = (frame.n ?? 0) + ((state === 'menu' ? 0 : 1) - (frame.n ?? 0)) * (1 - Math.exp(-dt * 2.2));
  // closer while somebody is on the line, so the little screen can be read
  frame.l = (frame.l ?? 0) + (((state === 'call' || state === 'talk') && !tall && !held.on ? 1 : 0) - (frame.l ?? 0)) * (1 - Math.exp(-dt * 2.6)); ht.lerp(phone.localToWorld(v3.set(0, 7, 0)), frame.l * .8);
  chase(); const cp = pose.p.clone().applyMatrix4(M), ct = pose.t.clone().applyMatrix4(M), tk = smooth(0, .42, d), F = ht.clone().lerp(ct, tk); const o0 = hp.clone().sub(ht), o1 = cp.clone().sub(ct), l0 = o0.length() * (1 - .40 * frame.l), l1 = o1.length(), len = Math.exp(mix(Math.log(l0), Math.log(l1), d)); o0.normalize().lerp(o1.normalize(), smooth(.1, 1, d)).normalize(); cam.position.copy(F).addScaledVector(o0, len); const nrm = v3.set(e[4], e[5], e[6]).normalize(); cam.up.set(0, 1, 0).lerp(nrm, smooth(.3, .95, d)).normalize();
  const qk = quake * (calm ? .2 : 1) * len * .022; cam.position.x += (Math.random() - .5) * qk; cam.position.y += (Math.random() - .5) * qk; cam.lookAt(F); if (rise > .1 && game) cam.rotateZ((((Math.PI * 5 + [Math.PI, Math.PI / 2, 0, -Math.PI / 2][game.dir ?? 0] - cy) % (Math.PI * 2)) - Math.PI) * .07 * hf * (game.kind === 'snake' && state === 'play' ? 1 : 0));
  const f0 = Math.max(30, 2 * Math.atan(.185 / cam.aspect) * 57.3) * (state === 'menu' && FILM ? 1.1 - now * .05 : 1) * mix(1, .93, frame.n), f1 = tall ? 82 : 62; cam.fov = mix(f0, f1, smooth(.45, 1, d)) + quake * 2; cam.near = Math.max(.06, len * .03); cam.far = 9000; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); U.camW.value.copy(cam.position); g.worldToLocal(U.camW.value);
  const c = U.camW.value, inside = d > .4 && c.y < U.wallH.value + .35 && c.x > -4.4 && c.x < 88.4 && c.z > -3.4 && c.z < (game?.kind === 'bricks' ? 73 : 61); if (inside !== frame.in) { frame.in = inside; post.cut = 1; if (d > .4) flash = Math.max(flash, .10); } phone.body.visible = phone.plate.visible = phone.lens.visible = room.visible = !inside; for (const o of Object.values(phone.keys)) o.visible = !inside; U.inOn.value = inside ? 1 : 0; dome.visible = world.ceil.visible = world.motes.visible = inside; world.walls.visible = true; U.sunOut.value = 1;
  // focus
  const fz = inside || rise > .5 ? state === 'omen' && since > .5 ? 34 * .375 : v3.set(...(game?.kind === 'bricks' ? [42, 4, 32] : world.head || [42, 1, 30])).applyMatrix4(M).distanceTo(cam.position) : mix(phone.position.distanceTo(cam.position), len, smooth(0, .3, d)); frame.f = frame.f === undefined || Math.abs(Math.log(fz / frame.f)) > 1 ? fz : frame.f * Math.exp(Math.log(fz / frame.f) * (1 - Math.exp(-dt * 14))); post.lens.zf.value = U.focusZ.value = frame.f; post.lens.slab.value = mix(Math.min(62, len * .29), game?.kind === 'bricks' ? 3 : .9, smooth(.1, .8, d)); post.lens.ap.value = mix(1.5, game?.kind === 'bricks' ? .55 : .95, rise); flash *= Math.exp(-dt * 5.5); post.grade.flash.value = flash; dip = FILM && state === 'end' ? Math.min(1, dip + dt * .7) : dip * Math.exp(-dt * 2.6); post.grade.fade.value = 1 - dip; post.grade.ab.value = flash * .05 + omen * .006;
  sound.setDepth(smooth(.72, .95, d)); canvas.style.cursor = FILM || inside ? 'none' : canvas.style.cursor === 'none' ? 'default' : canvas.style.cursor; post.render(scene, cam, inside);
}
// A few words when you need them, once each.
function tips() {
  const say = (k, secs) => { if (shown[k]) return; shown[k] = 1; tip(k, touch, secs); }; if (!film.live) return;
  if (state === 'menu' && now > 3.5) say('start', 1e3); if (state === 'play') { if (shown.start === 1) { shown.start = 2; tip(null); } if (dive > .9 && want) say(game.kind, 5.5); if (since > 3 && !want && dive < .1) say('back', 5); if (shown.back === 1 && want) { shown.back = 2; tip(null); } } if (state === 'call' && since > .7) say('call', 1e3);
}
// the 30 second take: nobody at the controls
function film() { if (state === 'menu' && now > 1.6 && !film.a) { film.a = 1; press('navi', .2); } if (state === 'call' && since > 2.4 && round === 0 && !film.b) { film.b = 1; press('c', .2); } if (state === 'call' && since > 1.9 && round === 1 && !film.c) { film.c = 1; press('navi', .2); } }

function rewind() { now = 0; film.a = film.b = film.c = 0; state = 'menu'; round = 0; dive = want = 0; game = null; dip = 0; sound.stopRing(); toHour(0); lightUp(); }

let last = 0; function loop(t) { requestAnimationFrame(loop); const ms = t - last; last = t; if (document.hidden || ms > 400) return; frame(Math.min(ms / 1000, 1 / 20)); acc += ms; if (++cnt === 45) { const m = acc / cnt; acc = cnt = 0; if (!Q.has('fixed')) { bad = m > 27 ? bad + 1 : 0; if (bad > 1 && scale > .55) { bad = 0; scale = Math.max(.55, scale * .86); fit = true; } else if (m < 12 && scale < 1 && fast++ > 8) { fast = 0; scale = Math.min(1, scale * 1.08); fit = true; } } } }
// draw one frame of everything behind the still picture, so nothing has to be prepared in the middle of a move
function warm() { const px = new Uint8Array(4), gl = r.getContext(), h = now; for (const [i, d] of [[1, 1], [0, 1], [0, .6], [0, .3]]) { game = ROUNDS[i](); game.seen = true; state = 'play'; since = 2; want = 1; dive = d; frame(1 / 60); frame(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } rewind(); now = 0; world.h.fill(0); world.waves.length = world.debris.length = 0; frame.n = 0; frame.f = undefined; flash = quake = 0; post.cut = 2; lcd.level.fill(0); for (let k = 0; k < 12; k++) { screen(); lcd.step(.1); frame(0); } }
async function boot() {
  const [bin, n, m] = await Promise.all([file('scene.bin', 'blob').then(b => new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), texture(file('phone_n.webp', 'blob'), { aniso: 8 }), texture(file('phone_m.webp', 'blob'), { aniso: 8 }), loadHour(0)]);
  const geo = parse(bin), { room: rg, ...pg } = geo, scr = scratchTexture(); U.scrT.value = scr; phone = makePhone(pg, { n, m, scratch: scr }, U); room = makeRoom(rg, U); world = new World(U, lcd); phone.add(world.group); scene.add(phone, room); post.body = phone; phone.position.copy(REST.p); phone.quaternion.copy(REST.q); phone.updateMatrixWorld(true); U.bakeM.value.multiplyMatrices(projector(HERO), phone.matrixWorld); U.bakeE.value.copy(phone.worldToLocal(HERO.pos.clone()));
  dome = new T.Mesh(new T.SphereGeometry(3500, 32, 16), new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, uniforms: U, vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}', fragmentShader: `precision highp float;varying vec3 d;${CODEC}${SKY}void main(){vec3 k=normalize(d);vec2 uv=vec2(atan(k.x,-k.z)*.15915494+.5,asin(k.y)*.31830989+.5);vec3 c=dec(textureLod(pano,uv,.5).rgb);if(skyMix>0.)c=mix(c,dec(textureLod(pano2,uv,.5).rgb),skyMix);gl_FragColor=vec4(c,2400.);}` })); dome.frustumCulled = false; dome.renderOrder = -1; scene.add(dome);
  resize(); frame(0); tuneRooms(); if (Q.has('hour')) { for (let i = 0; i < 3; i++) await loadHour(i); toHour(+Q.get('hour')); } for (const o of scene.children) o.traverse(x => x.visible = true); await r.compileAsync(scene, cam); await Promise.all(skies); warm();
  window.five = { frame, get state() { return state; }, get dive() { return dive; }, get game() { return game; }, get now() { return now; }, get round() { return round; }, set round(v) { round = v; }, set auto(v) { auto = v; }, press, begin, ring, choose, steer, zoom, world, cam, U, post, lcd, held, sound, loadHour, toHour, get scale() { return scale; }, info: r.info };
  film.live = true; document.body.classList.add('live'); if (!Q.has('still')) requestAnimationFrame(t => { last = t; loop(t); }); loadMom(file('./mom.mp3', 'arrayBuffer')); setTimeout(() => loadHour(1, true).then(() => loadHour(2, true)), 1200);
}
boot().catch(e => { console.error(e); document.body.classList.add('fail'); });
