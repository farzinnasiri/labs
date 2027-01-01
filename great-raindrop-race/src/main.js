import { SETTINGS } from './sim.js';
import { World, frame as framing } from './world.js';
import { Renderer, LOOK } from './render.js';
import { Ride, wayAt, bridgeAt, wrap } from './ride.js';
import { Sound } from './sound.js';
import { Panel } from './panel.js';

const Q = new URLSearchParams(location.search), $ = (s) => document.querySelector(s), canvas = $('canvas'), line = $('#line'), menu = $('#menu');
const SHAPES = { '16:9': [1920, 1080], '9:16': [1080, 1920], '4:5': [1080, 1350] };
const capture = Q.has('capture') ? SHAPES[Q.get('capture')] || SHAPES['16:9'] : null, offline = Q.has('offline'), demo = Q.has('demo');
const seed = Q.has('seed') ? +Q.get('seed') : demo || capture ? ({ '9:16': 27, '4:5': 12 }[Q.get('capture')] ?? 64) : (Math.random() * 1e6) | 0, start = Q.has('from') ? +Q.get('from') : demo || capture ? 52 : 12;

let draw; try { draw = new Renderer(canvas); } catch (e) { document.body.classList.add('no'); throw e; }
const ride = new Ride(start), sound = new Sound(), settings = { ...SETTINGS, vehicle: 1 }, look = draw.look;
let world, sim, game, size, scale = 1, running = false, film = false, mode = 'classic', stroke = null, held = false;

// ---- the window: how much of it is in the picture
const shape = () => { const w = capture ? capture[0] : innerWidth, h = capture ? capture[1] : innerHeight; return { w, h, ...framing(w, h) }; };
function build() {
  size = shape(); world = new World({ seed, size, from: world ? world.rode : start, settings, demo, rolling: film || offline || demo, before: capture || demo ? 14 : 9, players: mode === 'two' ? 2 : 1 }); world.onSpray = () => sound.splash(); ({ sim, game } = world);
}
function fit() {
  const s = shape(); if (Math.abs(s.a - size.a) > 0.02) build(); else size = { ...size, w: s.w, h: s.h };
  const dpr = capture ? 1 : Math.min(devicePixelRatio || 1, 2), cap = capture ? 1 : Math.min(1, Math.sqrt(2.3e6 / (s.w * s.h * dpr * dpr))), k = dpr * cap * scale; draw.resize(Math.round(s.w * k), Math.round(s.h * k));
}

// ---- a hand holding a phone, in a car
const wave = (t, f, p) => Math.sin(t * f + p) * 0.6 + Math.sin(t * f * 1.71 + p * 2.3) * 0.3 + Math.sin(t * f * 2.93 + p * 4.1) * 0.15;
function camera(t) {
  const c = look.camera, v = world.speed, rough = c * (0.010 + 0.0052 * v) * (0.5 + 0.5 * Math.max(0, wave(t, 1.1, 5))), D = size.dist;
  const ex = c * 1.5 * wave(t, 0.37, 1), ey = c * 1.1 * wave(t, 0.43, 2) + rough * wave(t, 71, 3), tx = c * 0.0034 * wave(t, 0.29, 4) + rough * 0.006 * wave(t, 57, 1), ty = c * 0.0028 * wave(t, 0.33, 6) + rough * 0.012 * wave(t, 83, 2), z = 1 + c * 0.0025 * wave(t, 0.21, 3);
  const w = size.W * z, h = size.H * z; return { x: ex + tx * D - w / 2, y: size.H / 2 + ey + ty * D - h / 2, w, h, ex, ey: size.H / 2 + ey, tx: 0, ty: 0, dist: D };
}

// ---- cold glass and a warm finger
const mist = document.createElement('canvas'), fogged = mist.getContext('2d'); mist.width = 512; mist.height = 288; let stale = true;
function fog(a) { fogged.globalCompositeOperation = 'source-over'; const g = fogged.createLinearGradient(0, 0, 0, 288); g.addColorStop(0, `rgba(25,0,0,${a})`); g.addColorStop(0.35, `rgba(120,0,0,${a})`); g.addColorStop(1, `rgba(225,0,0,${a})`); fogged.fillStyle = mode === 'playground' ? g : `rgba(0,0,0,${a})`; fogged.fillRect(0, 0, 512, 288); stale = true; }
function wipe(a, b) { const k = 512 / size.W, r = 7.5; for (const [w, o] of [[r * 1.25, 0.35], [r, 0.6], [r * 0.7, 1]]) { fogged.strokeStyle = `rgba(0,255,0,${o})`; fogged.lineWidth = w * k; fogged.lineCap = 'round'; fogged.beginPath(); fogged.moveTo((a.x + size.W / 2) * k, a.y / size.seal * 288); fogged.lineTo((b.x + size.W / 2) * k + 0.01, b.y / size.seal * 288); fogged.stroke(); } stale = true; }

// ---- time
let said = null;
function speak() { const w = game.words(); if (w === said) return; said = w; if (w) line.textContent = w; line.classList.toggle('on', !!w); }
function paint(dt) {
  if (stale) { draw.setMist(mist); stale = false; } const cam = camera(world.now), b = world.rolling ? bridgeAt(world.rode) : 0, way = wayAt(world.rode) / 26;
  draw.draw(sim, cam, { dt, time: world.now, width: size.W, height: size.seal, shade: 1 - 0.80 * b, lamp: (way * 1.0) % 1.5 * -1 + 0.75, marks: game.marks().flat(), frame: [size.a < 1 ? size.W / 2 + 40 : size.W / 2 - 4.5, size.seal, 0], zoom: size.zoom }); speak();
}

// ---- keeping up
// A second of frames at a time, without the few worst: one hiccup is not a slow machine. Down when it is slow, and up again when it has been well for a while.
let slow = 16, span = [], well = 0, patience = 3;
function pace(ms) {
  if (capture || ms > 200) return; slow += (ms - slow) * 0.05; if (span.push(ms) < 60) return; const mean = span.sort((a, b) => a - b).slice(0, 54).reduce((a, b) => a + b) / 54; span = [];
  if (mean > 21) { well = 0; if (scale > 0.62) { scale *= 0.86; patience = Math.min(20, patience * 1.6); fit(); } } else if (scale < 1 && ++well >= patience) { well = 0; scale = Math.min(1, scale / 0.86); fit(); }
}
let before = 0, ticks = 0, lastFilm = -1;
function frame(ms) {
  requestAnimationFrame(frame); if (!running) return; const dt = Math.min(0.1, (ms - before) / 1000 || 0.016); pace(ms - before); before = ms;
  world.advance(dt); if (film) { ride.follow(world.rode); const v = ride.v; if (v.readyState > 1 && v.currentTime !== lastFilm) { lastFilm = v.currentTime; draw.street(v); } }
  if (mode === 'playground' && ++ticks % 20 === 0) fog(0.012); paint(dt); sound.tick({ dt, speed: world.speed, rain: settings.rain * sim.pour, bridge: sim.shelter, ride: wrap(world.rode) });
}

// ---- hands
const point = (e) => { const r = canvas.getBoundingClientRect(), c = camera(world.now); return { x: c.x + ((e.clientX - r.left) / r.width) * c.w, y: c.y + ((e.clientY - r.top) / r.height) * c.h }; };
canvas.addEventListener('pointerdown', (e) => { sound.start(); if (!ride.playing && film) ride.play(); const p = point(e); stroke = { a: p, moved: 0, touch: e.pointerType !== 'mouse' }; try { canvas.setPointerCapture(e.pointerId); } catch {} });
canvas.addEventListener('pointermove', (e) => { wake(); if (!stroke) { if (e.pointerType === 'mouse') canvas.style.cursor = (game.phase === 'watch' || game.phase === 'second') && game.find(...Object.values(point(e)), 2.5) ? 'pointer' : 'default'; return; } const p = point(e), q = Math.hypot(p.x - stroke.a.x, p.y - stroke.a.y); stroke.moved += q; if (mode === 'playground' && stroke.moved > 2.5) { wipe(stroke.a, p); sound.rub(q); } if (q > 0.6) stroke.a = p; });
canvas.addEventListener('pointerup', (e) => { const s = stroke; stroke = null; if (!s || s.moved > 5) return; const p = point(e); if (game.pick(p.x, p.y, s.touch ? 7 : 5)) return; if (mode === 'playground') { sim.tap(p.x, p.y); sound.knock(p.x / size.W); } });
canvas.addEventListener('pointercancel', () => (stroke = null));
let sleep = 0; function wake() { if (capture) return; menu.classList.add('on'); clearTimeout(sleep); sleep = setTimeout(() => menu.classList.remove('on'), 3200); }
addEventListener('pointerdown', wake);
function setMode(m) { mode = m; for (const b of menu.querySelectorAll('[data-mode]')) b.setAttribute('aria-pressed', b.dataset.mode === m); game.players = m === 'two' ? 2 : 1; if (game.phase !== 'watch') game.clear(); game.again = false; game.t = 2.5; fog(1); }
menu.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.mode) setMode(b.dataset.mode); else { sound.start(); sound.mute(!sound.muted); b.textContent = sound.muted ? 'Sound off' : 'Sound on'; } });
addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.target.tagName === 'INPUT') return; if (e.key === 'd') panel.toggle(); if (e.key === 'r') record(); if (e.key === ' ' && game.phase === 'watch') { e.preventDefault(); game.self(); } });
document.addEventListener('visibilitychange', () => { if (offline) return; running = !document.hidden; before = performance.now(); sound.pause(document.hidden); if (film) document.hidden ? ride.v.pause() : ride.play(); });
addEventListener('resize', fit);

// ---- a film of the film
let tape = null;
function record() {
  if (tape) { tape.stop(); tape = null; return; } sound.start(); const s = canvas.captureStream(60), a = sound.stream(); if (a) a.getAudioTracks().forEach((t) => s.addTrack(t)); const type = ['video/mp4;codecs=avc1.640033,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)), parts = [];
  tape = new MediaRecorder(s, { mimeType: type, videoBitsPerSecond: 28e6 }); tape.ondataavailable = (e) => parts.push(e.data); tape.onstop = () => { const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob(parts, { type })); l.download = `great-raindrop-race-${seed}.${type.includes('mp4') ? 'mp4' : 'webm'}`; l.click(); setTimeout(() => URL.revokeObjectURL(l.href), 9e3); }; tape.start(1000); if (game.phase === 'watch') game.self();
}
const panel = new Panel({ settings, look, seed, shapes: SHAPES, record, info: () => `${draw.w}×${draw.h}, ${(1000 / Math.max(1, slow)).toFixed(0)} fps, ${sim.drops.length} drops, ${sim.bead.top - sim.bead.free.length} beads, ${wrap(world.rode).toFixed(1)} s, ${world.speed.toFixed(1)} m/s` });

// ---- go
if (matchMedia('(prefers-reduced-motion: reduce)').matches) look.camera = 0.15;
document.body.classList.toggle('capture', !!capture); if (capture) canvas.style.aspectRatio = `${capture[0]}/${capture[1]}`;
build(); fit();
if (!offline && !demo) ride.still().then((i) => { if (!draw.seen) draw.street(i); running = true; before = performance.now(); document.body.classList.add('on'); }).catch(() => {});
requestAnimationFrame(frame);
const ready = ride.load().then(async () => { film = true; world.rolling = true; draw.street(ride.v); if (!offline) { running = true; before = performance.now(); document.body.classList.add('on'); await ride.play(); } else document.body.classList.add('on'); });
ready.catch((e) => console.error(e));
// for tools: the same game, one picture at a time
window.race = { ready, get world() { return world; }, get sim() { return sim; }, get game() { return game; }, ride, draw, sound, settings, look, build, setMode, wipe, async step(dt, show = true) { world.advance(dt); if (show) { await ride.seek(world.rode); draw.street(ride.v); paint(dt); } } };
