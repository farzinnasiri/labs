import { Water, SETTINGS, STEP } from './water.js';
import { Hand } from './hand.js';
import { Renderer } from './render.js';
import { Ride, speedAt, wayAt, bridgeAt, wrap, SPRAY } from './ride.js';
import { Sound } from './sound.js';
import { Panel } from './panel.js';

const Q = new URLSearchParams(location.search), $ = (s) => document.querySelector(s), canvas = $('canvas');
const SHAPES = { '16:9': [1920, 1080], '9:16': [1080, 1920], '4:5': [1080, 1350] };
const capture = Q.has('capture') ? SHAPES[Q.get('capture')] || SHAPES['16:9'] : null, offline = Q.has('offline'), demo = Q.has('demo');
const seed = Q.has('seed') ? +Q.get('seed') : demo || capture ? 7 : (Math.random() * 1e6) | 0, start = Q.has('from') ? +Q.get('from') : demo || capture ? 50 : 12;

let draw; try { draw = new Renderer(canvas); } catch (e) { document.body.classList.add('no'); throw e; }
const ride = new Ride(start), sound = new Sound(), hand = new Hand(), settings = { ...SETTINGS, vehicle: 1 }, look = draw.look;
let water, size, scale = 1, running = false, film = false, rode = start, now = 0, debt = 0, used = false, show = null;
if (matchMedia('(prefers-reduced-motion: reduce)').matches) look.camera = 0.15;

// ---- the window: how much of it is in the picture, in mm
function frame(w, h) { const a = w / h, tall = a < 1 ? Math.min(145, 76 / a) : a > 2 ? 80 : 88; return { w, h, a, W: tall * a, H: tall, seal: tall * (a < 1 ? 0.95 : 0.935), zoom: a < 1 ? 1.16 + 0.5 * (1 - a) : 1, dist: tall / 2 / 0.31 }; }
const shape = () => (capture ? frame(...capture) : frame(innerWidth, innerHeight));
function build() { size = shape(); water = new Water({ width: size.W, height: size.seal, seed, settings }); water.start(); for (let i = 0; i < 120 * 5; i++) water.step(); water.hits.length = 0; draw.glass(size.W, size.seal); }
function fit() {
  const s = shape(); if (Math.abs(s.a - size.a) > 0.02) build(); else size = { ...size, w: s.w, h: s.h };
  const dpr = capture ? 1 : Math.min(devicePixelRatio || 1, 2), cap = capture ? 1 : Math.min(1, Math.sqrt(2.6e6 / (s.w * s.h * dpr * dpr))), k = dpr * cap * scale; draw.resize(Math.round(s.w * k), Math.round(s.h * k));
}

// ---- a hand holding a phone, in a car
const wave = (t, f, p) => Math.sin(t * f + p) * 0.6 + Math.sin(t * f * 1.71 + p * 2.3) * 0.3 + Math.sin(t * f * 2.93 + p * 4.1) * 0.15;
const speed = () => (film ? speedAt(rode) * settings.vehicle : 0);
function camera(t) {
  const c = look.camera, rough = c * (0.010 + 0.0052 * speed()) * (0.5 + 0.5 * Math.max(0, wave(t, 1.1, 5))), D = size.dist;
  const ex = c * 1.5 * wave(t, 0.37, 1), ey = c * 1.1 * wave(t, 0.43, 2) + rough * wave(t, 71, 3), tx = c * 0.0034 * wave(t, 0.29, 4) + rough * 0.006 * wave(t, 57, 1), ty = c * 0.0028 * wave(t, 0.33, 6) + rough * 0.012 * wave(t, 83, 2), z = 1 + c * 0.0025 * wave(t, 0.21, 3);
  const w = size.W * z, h = size.H * z; return { x: ex + tx * D - w / 2, y: size.H / 2 + ey + ty * D - h / 2, w, h, ex, ey: size.H / 2 + ey, tx: 0, ty: 0, dist: D };
}

// ---- time
function step() {
  const a = wrap(rode); if (film) rode += STEP; const b = wrap(rode); now += STEP; water.shelter = bridgeAt(rode); water.wind += (speed() / 12 - water.wind) * 0.01;
  for (const t of SPRAY) if (a < t && b >= t) for (let i = 0; i < 260; i++) water.land(water.x0 + water.random() * (water.x1 - water.x0), water.y1 * (0.25 + 0.75 * water.random()), 0.12 + 0.35 * water.random() ** 2);
  if (show) lead(); hand.step(STEP); water.step(hand.touching ? hand : null);
}
// nobody has touched it yet: somebody outside wipes it once, and that says what it is for
function lead() { const t = (show.t += STEP) - show.at, W = size.W * (size.a < 1 ? 0.30 : 0.24), x = size.W * (size.a < 1 ? 0 : -0.06), y = size.seal * 0.40; if (t < 0) return; const e = t < 2.9 ? t / 2.9 : 1, p = [x + W * Math.sin(e * 7.2 - 1.55), y + size.seal * (0.20 * e - 0.08) + 7 * Math.cos(e * 14)]; if (!show.on) { show.on = true; hand.press(...p); } else if (t < 2.9) hand.move(...p); else { hand.release(); show = demo ? { at: 17, t: 0 } : null; } }
function advance(dt) { debt = Math.min(debt + dt, 0.1); while (debt > STEP / 2) { debt -= STEP; step(); } }
function paint(dt) { const cam = camera(now), b = film ? bridgeAt(rode) : 0, way = wayAt(rode) / 26; draw.draw(water, hand, cam, { dt, time: now, width: size.W, height: size.seal, shade: 1 - 0.8 * b, lamp: (way % 1.5) * -1 + 0.75, frame: [size.a < 1 ? size.W / 2 + 40 : size.W / 2 - 4.5, size.seal, 0], zoom: size.zoom }); }

// ---- keeping up
// A second of frames at a time, without the few worst: one hiccup is not a slow machine. Down when it is slow, and up again when it has been well for a while.
let slow = 16, span = [], well = 0, patience = 3;
function pace(ms) {
  if (capture || ms > 200) return; slow += (ms - slow) * 0.05; if (span.push(ms) < 60) return; const mean = span.sort((a, b) => a - b).slice(0, 54).reduce((a, b) => a + b) / 54; span = [];
  if (mean > 21) { well = 0; if (scale > 0.62) { scale *= 0.86; patience = Math.min(20, patience * 1.6); fit(); } } else if (scale < 1 && ++well >= patience) { well = 0; scale = Math.min(1, scale / 0.86); fit(); }
}
let before = 0, lastFilm = -1;
function loop(ms) {
  requestAnimationFrame(loop); if (!running) return; const dt = Math.min(0.1, (ms - before) / 1000 || 0.016); pace(ms - before); before = ms;
  advance(dt); if (film) { ride.follow(rode); const v = ride.v; if (v.readyState > 1 && v.currentTime !== lastFilm) { lastFilm = v.currentTime; draw.street(v); } }
  paint(dt); sound.tick({ dt, rain: settings.rain * (1 - water.shelter), hits: water.hits, width: size.W, hand }); water.hits.length = 0;
}

// ---- the pointer
const point = (e) => { const r = canvas.getBoundingClientRect(), c = camera(now); return [c.x + ((e.clientX - r.left) / r.width) * c.w, c.y + ((e.clientY - r.top) / r.height) * c.h]; };
canvas.addEventListener('pointerdown', (e) => { sound.start(); used = true; show = null; if (film && !ride.playing) ride.play(); hand.press(...point(e)); try { canvas.setPointerCapture(e.pointerId); } catch {} });
canvas.addEventListener('pointermove', (e) => { if (hand.down && !show) hand.move(...point(e)); });
for (const k of ['pointerup', 'pointercancel']) canvas.addEventListener(k, () => { if (!show) hand.release(); });
addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.target.tagName === 'INPUT') return; if (e.key === 'd') panel.toggle(); if (e.key === 'r') record(); if (e.key === 'm') { sound.start(); sound.mute(!sound.muted); } });
document.addEventListener('visibilitychange', () => { if (offline) return; running = !document.hidden; before = performance.now(); sound.pause(document.hidden); if (film) document.hidden ? ride.v.pause() : ride.play(); });
addEventListener('resize', fit);

// ---- a film of the film
let tape = null;
function record() {
  if (tape) { tape.stop(); tape = null; return; } sound.start(); const s = canvas.captureStream(60), a = sound.stream(); if (a) a.getAudioTracks().forEach((t) => s.addTrack(t)); const type = ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)), parts = [];
  tape = new MediaRecorder(s, { mimeType: type, videoBitsPerSecond: 28e6 }); tape.ondataavailable = (e) => parts.push(e.data); tape.onstop = () => { const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob(parts, { type })); l.download = `raindrops-${seed}.${type.includes('mp4') ? 'mp4' : 'webm'}`; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 9e3); }; tape.start(1000);
}
const panel = new Panel({ settings, look, seed, shapes: SHAPES, record, info: () => `${draw.w}×${draw.h}, ${(1000 / Math.max(1, slow)).toFixed(0)} fps, ${water.n} parcels, ${water.b.n - water.b.free.length} beads, ${wrap(rode).toFixed(1)} s` });

// ---- go
document.body.classList.toggle('capture', !!capture); if (capture) canvas.style.aspectRatio = `${capture[0]}/${capture[1]}`;
build(); fit(); show = { at: demo ? 3.5 : 6, t: 0 }; if (Q.has('still')) show = null;
const palm = new Image(); palm.src = 'hand.webp'; const held = palm.decode().then(() => draw.setHand(palm));
if (!offline) ride.still().then((i) => { if (!draw.seen) draw.street(i); running = true; before = performance.now(); document.body.classList.add('on'); }).catch(() => {});
requestAnimationFrame(loop);
const ready = Promise.all([held, ride.load()]).then(async () => { film = true; draw.street(ride.v); document.body.classList.add('on'); if (!offline) { running = true; before = performance.now(); await ride.play(); } });
ready.catch((e) => console.error(e));
// for tools: the same window, one picture at a time
window.rain = { ready, get water() { return water; }, get size() { return size; }, get rode() { return rode; }, hand, ride, draw, sound, settings, look, quiet() { show = null; }, async step(dt, see = true) { advance(dt); if (see) { await ride.seek(rode); draw.street(ride.v); } paint(dt); } };
