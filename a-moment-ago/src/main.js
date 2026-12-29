import { context, kit } from './gl.js';
import * as G from './shaders.js';
import { Water, MAX } from './water.js';
import { Finder, Tracks, outline, sweep, PARTS } from './hands.js';
import { Sound } from './sound.js';
import ROOM from './room.json';

const $ = (id) => document.getElementById(id), canvas = $('c'), Q = new URLSearchParams(location.search), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt), lerp = (a, b, k) => a + (b - a) * k;
const gl = context(canvas); if (!gl) { $('no').style.display = 'grid'; throw new Error('no WebGL 2'); }
const K = kit(gl), P = { scene: K.program(G.SCENE), down: K.program(G.DOWN), up: K.program(G.UP), glass: K.program(G.GLASS), track: K.program(G.TRACK_F, G.TRACK_V), drop: K.program(G.DROP_F, G.DROP_V), grain: K.program(G.GRAIN), look: K.program(G.LOOK), keep: K.program('in vec2 u;out vec4 o;uniform sampler2D t;uniform float s;float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}void main(){vec3 c=texture(t,u).rgb;vec3 n=vec3(h(gl_FragCoord.xy+s),h(gl_FragCoord.xy+s+71.),h(gl_FragCoord.xy+s+37.))-.5;o=vec4(c+n*vec3(1./31.,1./63.,1./31.),1.);}'), touch: K.program(G.TOUCH_F, G.TOUCH_V), take: K.program('precision highp sampler2DArray;in vec2 u;out vec4 o;uniform sampler2DArray t;uniform float a;void main(){o=vec4(texture(t,vec3(u,a)).rgb,1.);}') };

// ---- what is on the glass
const HOLD = Q.has('hold'), HMM = 230, water = new Water(), R = {}; let MM = [409, 230], quality = +(Q.get('q') || 1), T = 0;
const buf = (n, k = 2) => { const v = gl.createVertexArray(), b = Array.from({ length: k }, () => gl.createBuffer()); gl.bindVertexArray(v); b.forEach((q, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, n * 16, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(i, 1); }); return { v, b }; }, dropB = buf(MAX), trackB = buf(4096), touchB = buf(1024, 3);
const send = (B, l, n) => { gl.bindVertexArray(B.v); l.forEach((q, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, B.b[i]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, q, 0, n * 4); }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); };
R.grain = K.target(1024, 1024, { mips: true, wrap: true }); K.full(P.grain, { uN: 90 }, R.grain); K.mip(R.grain);
let vw = 1, vh = 1;
function resize() {
  const css = innerWidth * innerHeight, dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.4e6 / css)) * quality; vw = Math.max(2, Math.round(innerWidth * dpr)); vh = Math.max(2, Math.round(innerHeight * dpr)); canvas.width = vw; canvas.height = vh; const asp = vw / vh; MM = [HMM * asp, HMM]; water.size(MM[0], MM[1]);
  for (const k of ['scene', 'drops', 'd0', 'd1', 'd2', 'd3', 'd4', 'u0', 'u1', 'u2', 'u3']) K.drop(R[k]); const sh = Math.min(vh, 1080), sw = Math.round(sh * asp); R.scene = K.target(sw, sh, { mips: true }); R.drops = K.target(vw, vh, { mips: true });
  for (let i = 0; i < 5; i++) { const w = Math.max(2, Math.round((160 * Math.sqrt(asp)) / 2 ** i)), h = Math.max(2, Math.round(160 / Math.sqrt(asp) / 2 ** i)); R['d' + i] = K.target(w, h); if (i < 4) R['u' + i] = K.target(w, h); }
  const gw = Math.round(Math.min(MM[0] * 3.6, 1800)), gh = Math.round((gw / MM[0]) * MM[1]), old = R.g0; if (!old || old.w !== gw || old.h !== gh) { const a = K.target(gw, gh), b = K.target(gw, gh); if (old) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, a.f); gl.blitFramebuffer(0, 0, old.w, old.h, 0, 0, gw, gh, gl.COLOR_BUFFER_BIT, gl.LINEAR); K.drop(R.g0); K.drop(R.g1); } else K.full(P.glass, { t: b, uMM: MM, dt: 0, uSteam: 0, uDry: 0, uTime: 0, uReset: 0.93 }, a); R.g0 = a; R.g1 = b; K.drop(R.touch); R.touch = K.target(gw >> 1, gh >> 1); }
}

// ---- who stands before it
const cam = { on: false, el: null, stream: null, tracks: [], fresh: false, w: 640, h: 480, tex: K.picture(), next: K.picture(), gain: 1, level: 0.4, lag: 0, seen: 0 }, sound = new Sound(), tracks_ = new Tracks();
// The camera shows a little more than the glass does, so that a hand is still seen whole when it reaches the edge of the screen.
const ZOOM = 0.86;
const black = K.picture(), room = K.picture(1, 1, new Uint8Array([90, 90, 86, 255]));
const LOOK_ = +(Q.get('look') || 4), STEAM_ = +(Q.get('steam') || 1), LEN = 10.5, NF = Math.min(300, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)), GAP = LEN / NF - 0.004; let mem = null;
function memory() { // the last seconds, in graphics memory only
  if (mem) return; const h = innerWidth * (devicePixelRatio || 1) < 900 ? 360 : 432, w = Math.round((h * cam.w) / cam.h / 2) * 2, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGB565, w, h, NF); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, a, b); mem = { t, w, h, f: gl.createFramebuffer(), out: K.target(w, h, { half: false }) };
}
function forget() { if (!mem) return; gl.deleteTexture(mem.t); gl.deleteFramebuffer(mem.f); K.drop(mem.out); mem = null; }
function keep(i) { gl.bindFramebuffer(gl.FRAMEBUFFER, mem.f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, mem.t, 0, i); gl.viewport(0, 0, mem.w, mem.h); K.set(P.keep, { t: cam.tex, s: i * 1.7 }); gl.bindVertexArray(K.none); gl.drawArrays(gl.TRIANGLES, 0, 3); }
function take(t) { let a = 0; while (a < S.frames - 1 && S.times[a + 1] <= t) a++; K.into(mem.out); gl.useProgram(P.take.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, mem.t); gl.uniform1i(P.take.loc.t.l, 0); gl.uniform1f(P.take.loc.a.l, a); gl.bindVertexArray(K.none); gl.drawArrays(gl.TRIANGLES, 0, 3); }
const cover = (a, z = 1, x = 0.5, y = 0.5) => { const s = vw / vh; let w = 1, h = 1; if (s > a) h = a / s; else w = s / a; w *= z; h *= z; return [(1 - w) * x, (1 - h) * y, w, h]; };

// ---- the story. steam: closed glass, waiting. open: somebody wipes or looks. close: the steam returns. past: the glass is wiped again, by who was here. end: over, camera off
const S = { name: 'steam', s: 0, idle: 99, steam: 0.02, dry: 0, t0: 0, w0: 0, news: 0, marks: [], wait: 0, frames: 0, times: [], kept: -1, pastK: 0, room: 1, roomT: 1, hour: 0.6, focus: 0, exp: 1.3, pt: 0, rounds: 0, at: 0, warm: 0 };
const strokes = new Map(), queue = [], line = $('line'), card = $('card'); const say = (t, low) => { if (t && line.textContent !== t) line.textContent = t; if (t) line.classList.toggle('low', !!low); line.classList.toggle('show', !!t); };
const go = (n) => { S.name = n; S.s = 0; S.at = 0; note('-> ' + n); };
// What happened and what held it up, in words: no pictures, no positions, and it goes nowhere. ?log shows it
const LOG = [], note = (t) => { LOG.push(T.toFixed(1).padStart(6) + '  ' + t); if (LOG.length > 900) LOG.splice(0, 200); }, told = { t: 0, frames: 0, moved: 0, fresh: 0, seen: 0, slow: 0 };
function report(dt) {
  told.frames++; told.slow = Math.max(told.slow, dt); if (S.name === 'steam' && !cam.on || S.name === 'end') { told.t = T; return; } if (T - told.t < 1) return;
  if (cam.on) note(`${S.name} ${S.s.toFixed(0)} s | cleared ${(water.cleaned() * 100).toFixed(0)} %, steam now ${(water.mean() * 100).toFixed(0)} % | newly cleared ${told.fresh} | rest ${S.idle.toFixed(1)} of ${patience().toFixed(1)} s${S.thin ? ', waiting for a hand' : ''} | hands ${tracks_.t.length}${told.moved ? ' moving' : ''} | finder ${finder.kind || 'none'} ${(cam.ms || 0).toFixed(0)} ms${cam.busy && T - cam.since > 0.3 ? `, silent for ${(T - cam.since).toFixed(1)} s` : ''} | ${(told.frames / (T - told.t)).toFixed(0)} fps`);
  told.t = T; told.frames = told.moved = told.fresh = told.slow = 0;
}
const CARD = {
  ask: ['This is a mirror.', 'It needs your camera to see you. The picture stays on this device, and nothing is saved.', 'Turn on my camera'],
  wait: ['Your browser is asking you now.', 'Choose \u201cAllow\u201d, and the mirror can see you.', ''],
  refused: ['The mirror cannot see you.', 'The camera is not allowed for this page. Select the symbol beside the address at the top, allow the camera, then try again.', 'Try again'],
  none: ['There is no camera here.', 'Connect one, or open this page on a phone or laptop that has one.', 'Try again'],
  busy: ['Your camera did not start.', 'Another program may be using it. Close that program, then try again.', 'Try again'],
  unable: ['This browser cannot open a camera here.', 'Open the page in a current browser, at an address that begins with https.', ''],
  lost: ['The camera is gone.', 'It was disconnected or switched off. Nothing was kept.', 'Try again'],
  off: ['Your camera is off.', 'Nothing was kept.', 'Look again'],
  unseen: ['That was you, a moment ago.', 'Your camera was already off. If you look again, hold your open hand up to the mirror: it wipes the glass.', 'Look again'],
  done: ['That was you, a moment ago.', 'Your camera was already off.', 'Look again'],
};
function show(k) { document.body.dataset.card = k || ''; card.classList.toggle('show', !!k); if (!k) { $('yes').blur(); return; } const [h, p, b] = CARD[k]; $('head').textContent = h; $('text').textContent = p; $('yes').textContent = b; $('yes').hidden = !b; if (b) setTimeout(() => $('yes').focus({ preventScroll: true }), 60); }
// The seconds that will come back: they begin with the first stroke. If those did not uncover the middle of the glass and the hand is still busy, they begin again.
function record() { S.w0 = T; S.marks = []; S.frames = 0; S.times = []; water.seen.fill(0); }
function begin() { go('open'); S.t0 = T; S.thin = false; S.wait = S.idle = S.stall = S.again = 0; water.done.fill(0); water.fresh = S.fresh = 0; memory(); record(); say(''); }
// How long nothing new may be cleared before the steam returns. Whoever has cleared most of the glass is done and only looks; whoever has hardly begun gets more time
const patience = () => { const k = water.cleaned(); return LOOK_ * (S.thin ? 1 : k > 0.62 ? 1 : k < 0.06 ? 2.4 : 1.8); };
const middle = () => { let a = 0, n = 0; for (let j = Math.floor(water.GH * 0.3); j < water.GH * 0.88; j++) for (let i = Math.floor(water.GW * 0.32); i < water.GW * 0.68; i++) { n++; a += water.seen[j * water.GW + i]; } return a / n; };
// parts of a hand on the glass: into the picture, into the water, into the ear
function press(L, H, inside) {
  queue.push([L, H]); const took = water.sweep(L, inside); for (const h of H) { const id = (inside ? 'i' : 'h') + h.slot; let k = strokes.get(id); if (!k) strokes.set(id, (k = { w: {}, sum: 0 })); k.sum += h.len; k.x = h.x; k.y = h.y; k.t = T; if (!inside) { water.leave(h.x - h.dx, h.y - h.dy, h.x, h.y, h.r, k.w, took / H.length); water.stand(h.x, h.y, h.dx, h.dy, h.r, k.w); k.lift = [h.x, h.y, h.ux, h.uy, h.r]; } }
}
// what the finder saw in one picture
function hands(list, at = T) {
  const c = cover(cam.w / cam.h, ZOOM), m = { x: (x) => ((1 - x - c[0]) / c[2]) * MM[0], y: (y) => ((1 - y - c[1]) / c[3]) * MM[1] }, { out } = tracks_.step(list.map((h) => outline(h, m)), at); if (tracks_.t.some((t) => t.sure)) S.sawHand = true; if (!out.length || !['steam', 'open', 'close'].includes(S.name)) return;
  if (S.name === 'steam') { if (S.room > 0.5) return; begin(); } told.moved++; const weak = S.name === 'close' ? 1 - ss(2.5, 6, S.s) : 1; if (weak < 0.1) return;
  const L = [], H = []; for (const o of out) {
    const t = o.t, a = o.a, b = o.b, dx = b.cx - a.cx, dy = b.cy - a.cy, len = Math.hypot(dx, dy), k = Math.min(1, len / 9); if (t.way === undefined) { t.ux = 1; t.uy = 0; t.nx = 0; t.ny = 1; t.way = water.rnd() * 900; } if (len > 0.5) { t.ux = lerp(t.ux, dx / len, k); t.uy = lerp(t.uy, dy / len, k); const q = Math.hypot(t.ux, t.uy) || 1; t.ux /= q; t.uy /= q; let nx = -t.uy, ny = t.ux; if (nx * t.nx + ny * t.ny < 0) { nx = -nx; ny = -ny; } const g = Math.min(1, len / 26); t.nx = lerp(t.nx, nx, g); t.ny = lerp(t.ny, ny, g); const h = Math.hypot(t.nx, t.ny) || 1; t.nx /= h; t.ny /= h; } t.way += len;
    sweep(a, b, L, t.slot); H.push({ slot: t.slot, x: b.cx, y: b.cy, dx, dy, ux: t.ux, uy: t.uy, nx: t.nx, ny: t.ny, r: 0.055 * b.scale, way: t.way, len, light: clamp((Math.hypot(t.vx, t.vy) / b.scale - 0.5) * 0.7) });
  }
  if (weak < 1) for (let i = 0; i < L.length; i += 12) { L[i + 8] *= weak; L[i + 9] *= weak; }
  press(L, H, false); if (S.name === 'open' && T - S.w0 < LEN - 0.2) S.marks.push([T - S.w0, L, H]);
  // What counts is glass that was steamed and is cleared for the first time. There is only so much of it, so the return always comes, whatever hands do over clear glass
  told.fresh += water.fresh; S.fresh += water.fresh; water.fresh = 0; if (S.fresh > 5) {
    S.fresh = 0; S.idle = 0; if (S.thin) { S.thin = false; record(); say(''); } if (S.name === 'close' && S.s < 5 && S.again < 3 && water.cleaned() < 0.62) { S.again++; note('wiping goes on'); go('open'); }
  }
}

// ---- the camera
const finder = new Finder(import.meta.env.BASE_URL + 'hand/worker.js'); let asking = 0;
async function startCam() {
  if (cam.on || document.body.dataset.card === 'wait') return; sound.start(); if (!navigator.mediaDevices?.getUserMedia) return show('unable'); const me = ++asking; show('wait');
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60, min: 15 } }, audio: false }); if (me !== asking) { s.getTracks().forEach((t) => t.stop()); return; }
    cam.stream = s; cam.tracks = s.getTracks(); const v = document.createElement('video'); v.muted = v.playsInline = true; v.srcObject = s; cam.tracks.forEach((t) => t.addEventListener('ended', () => { if (cam.stream === s) leave('lost'); })); await v.play(); if (me !== asking) return; wire(v);
  } catch (e) { if (me !== asking) return; release(); show(e.name === 'NotAllowedError' || e.name === 'SecurityError' ? 'refused' : e.name === 'NotFoundError' || e.name === 'OverconstrainedError' ? 'none' : 'busy'); }
}
function wire(v) {
  cam.el = v; cam.w = v.videoWidth || v.width; cam.h = v.videoHeight || v.height; cam.on = cam.fresh = true; cam.res = null; cam.busy = false; cam.epoch = (cam.epoch || 0) + 1; tracks_.reset(); forget(); S.pastK = 0; S.roomT = 0; S.wait = 0; S.hint = 0; S.sawHand = false; if (S.name !== 'steam') go('steam'); show(''); document.body.classList.add('cam'); say(finder.ready ? 'Raise your hand and wipe the glass.' : 'One moment.'); if (finder.ready) S.hint = 1;
  if (v.requestVideoFrameCallback) { const f = (now, meta) => { cam.fresh = true; cam.came = now; cam.shot = meta.captureTime ?? meta.receiveTime; if (cam.on && cam.el === v) v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); } else cam.poll = true;
}
// Lets go of the camera and makes sure of it. The last picture stays on the glass until something else has taken its place.
function release() { const s = cam.stream; cam.stream = null; if (s) s.getTracks().forEach((t) => t.stop()); if (cam.el?.srcObject) cam.el.srcObject = null; cam.el = null; cam.on = cam.busy = false; cam.res = null; tracks_.reset(); document.body.classList.remove('cam'); return cam.tracks.every((t) => t.readyState === 'ended'); }
function leave(why = 'off') { asking++; const was = cam.on || cam.stream; release(); for (const k of [...strokes.keys()]) strokes.delete(k); say(''); S.roomT = 1; S.thin = false; S.marks = []; if (S.name !== 'steam') go('steam'); show(was ? why : 'ask'); }
$('yes').onclick = startCam; $('stop').onclick = () => leave('off'); addEventListener('keydown', (e) => { if (e.key === 'Escape' && (cam.on || document.body.dataset.card === 'wait')) leave('off'); }); addEventListener('pagehide', () => { asking++; release(); });
// One picture is taken, the hands are looked for in exactly this picture, and then both appear together: hand and wiped glass cannot drift apart. If looking takes
// longer than the camera, the picture no longer waits, and the hands are carried forward by the time that was lost.
function seeCam() {
  if (cam.res) { const r = cam.res; cam.res = null; cam.busy = false; if (!cam.loose && !cam.passed) { [cam.tex, cam.next] = [cam.next, cam.tex]; cam.seen++; } cam.level = r.level ?? cam.level; const lag = (performance.now() - r.t0) / 1000; cam.lag = lerp(cam.lag || lag, lag, 0.08); cam.ms = lerp(cam.ms || r.ms || 0, r.ms || 0, 0.08); cam.log?.push([r.shot, r.came, r.t0, performance.now(), r.ms, r.hands?.length || 0, T, S.name, S.idle, (r.hands || []).map((h) => [h.p[18], h.p[19], h.p[0], h.p[1]].map((v) => +v.toFixed(2)).join(' ')), tracks_.t.map((t) => +((t.speed || 0) / t.b.scale).toFixed(2)), cam.loose]); if (!HOLD) cam.loose = cam.loose ? cam.lag > 0.030 : cam.lag > 0.045 && cam.seen > 40; if (r.hands) hands(r.hands, r.at); }
  if (!cam.on) return; if (cam.poll) cam.fresh = true; if (!cam.fresh || (cam.el.readyState ?? 4) < 2) return; const mute = cam.busy ? T - cam.since : 0; if (mute > 6) { note('finder silent, replaced'); finder.revive(); cam.busy = false; cam.epoch++; } if (cam.busy && !cam.loose && mute < 0.25) return; cam.fresh = false; const el = cam.el;
  if (cam.loose || !finder.ready || cam.busy) { K.load(cam.tex, el); cam.seen++; cam.passed = true; if (!finder.ready || cam.busy) return; } else K.load(cam.next, el);
  cam.passed = cam.loose; cam.busy = true; cam.since = T; const me = cam.epoch, at = T, t0 = performance.now(), came = cam.came, shot = cam.shot, w = 640, h = Math.round((w * cam.h) / cam.w / 2) * 2; createImageBitmap(el, { resizeWidth: w, resizeHeight: h, resizeQuality: 'low' }).then((b) => finder.look(b, HOLD ? T * 1000 + 1 : t0)).then((r) => { if (me === cam.epoch && cam.on) cam.res = { ...(r || {}), at, t0, came, shot }; }, () => { if (me === cam.epoch) cam.busy = false; });
}

function frame(dt) {
  T += dt; S.s += dt; { // while the finder is silent nobody can be seen wiping. That is forgiven for six seconds in one visit, not more
    if (cam.on && cam.busy && T - cam.since > 0.25 && S.stall < 6) S.stall += dt; else S.idle += dt; S.fresh *= Math.exp(-dt / 4); }
  seeCam(); report(dt); const s = S.s, fog = water.mean(); let steam = 0.012; for (const [id, k] of strokes) if (T - k.t > 0.35) { if (k.lift && id[0] === 'h') water.lift(...k.lift, k.w); strokes.delete(id); }
  cam.gain = damp(cam.gain, clamp(0.34 / (cam.level + 0.05), 0.9, 1.7), 1.2, dt);
  switch (S.name) {
    case 'steam': steam = fog < 0.9 ? 0.10 : 0.016; if (!cam.on) break; S.wait += dt; if (!finder.ready && !finder.failed && S.wait < 60) { if (S.wait > 2.5) say(`The mirror is still loading. ${Math.round(finder.load * 100)} %`); break; }
      if (S.hint < 1) { S.hint = 1; S.wait = 0; say(finder.ready ? 'Raise your hand and wipe the glass.' : ''); } if (S.hint === 1 && S.wait > 8 && !S.sawHand && finder.ready) { S.hint = 2; say('Hold your open hand up to the mirror, and move it across.'); }
      // nobody has to do anything: after a while the glass clears by itself, and whoever was not found can see where their hand is
      if (S.wait > (finder.ready ? 18 : 3)) { begin(); S.thin = true; } break;
    // as long as steamed glass is being cleared, nothing comes back. Once nothing new has been cleared for a few seconds, the steam does, whatever the hands do
    case 'open': { const p = patience(); steam = 0.05 * ss(p * 0.6, p, S.idle); if (S.thin) { if (s < 9) S.idle = 0; if (s > 3 && S.hint < 3) { S.hint = 3; say(!finder.ready ? 'The mirror cannot find hands here, so it clears by itself.' : cam.level < 0.09 ? 'It is too dark to see your hand. A light in front of you will help.' : S.sawHand ? '' : 'Your hand is not found yet. Hold it up, open, until you see all of it here.', 1); } }
      if (!S.thin && S.idle < 1 && T - S.w0 >= LEN && middle() < 0.45) record(); if (S.idle > p) { go('close'); say(''); } break; }
    case 'close': steam = (0.05 + 0.23 * ss(0, 3.5, s)) * STEAM_; if ((fog > 0.93 && s > 4) || s > 13) { S.at ||= s; if (s - S.at > 1.4) { // from here on the camera is not needed any more, and it goes off now
        note('camera off: ' + release()); say(''); go('past'); S.pt = -1.9; S.mark = 0; S.poor = S.thin || middle() < 0.40; S.dur = Math.min(LEN - 0.2, Math.max(S.poor ? 9 : 7, (S.marks[S.marks.length - 1]?.[0] ?? 0) + 5)); } } break;
    case 'past': S.pt += dt; steam = S.pt > S.dur - 5 ? 0.16 : 0.003; while (S.mark < S.marks.length && S.marks[S.mark][0] <= S.pt) { const [t, L, H] = S.marks[S.mark++], k = 1 - ss(S.dur - 3.6, S.dur - 1.8, t); if (k > 0.1) { const M = k < 1 ? L.map((v, i) => (i % 12 === 8 || i % 12 === 9 ? v * k : v)) : L; press(M, H, true); } } if (S.pt > S.dur && (fog > 0.90 || S.pt > S.dur + 6)) { go('end'); S.roomT = 1; S.rounds++; } break;
    case 'end': steam = fog < 0.92 ? 0.12 : 0.016; if (s > 1.4 && !S.at) { S.at = 1; if (cam.tracks.every((t) => t.readyState === 'ended')) show(S.sawHand || !finder.ready ? 'done' : 'unseen'); } break;
  }
  S.steam = damp(S.steam, steam, S.name === 'open' && S.idle < 1 ? 12 : 1.5, dt); { const t = S.name === 'open' && S.thin ? s : S.name === 'past' && S.poor ? S.pt : -1; S.warm = t > 0 && t < 4 ? 0.75 * ss(0, 1.2, t) : 0; if (S.warm) water.warm(MM[0] / 2, MM[1] * 0.56, Math.min(MM[0] * 0.42, 95), S.warm * dt); } water.step(Math.min(dt, 0.034), S.steam, S.dry);
  if (S.name === 'open' && cam.on && mem && T - S.w0 < LEN && cam.seen !== S.kept && S.frames < NF && (!S.frames || T - S.w0 - S.times[S.frames - 1] >= GAP)) { S.kept = cam.seen; S.times[S.frames] = T - S.w0; keep(S.frames++); }
  S.pastK = damp(S.pastK, S.name === 'past' || S.name === 'end' ? 1 : 0, 2.2, dt); S.room = damp(S.room, S.roomT, 1.6, dt); if (S.room < 0.004) S.room = 0;
  if (S.room > 0.996 && S.roomT === 1) { S.room = 1; if (!S.blank && !cam.on) { S.blank = true; forget(); S.frames = 0; S.marks = []; S.pastK = 0; K.blank(cam.tex); K.blank(cam.next); } } else S.blank = false;
  S.exp = lerp(1.0, 1.28, S.room); S.focus = damp(S.focus, clamp((1 - fog) * 2.3) * 0.85, 1.1, dt); if (water.dripped) { sound.drip(water.dripped); water.dripped = 0; } sound.tick(dt, strokes, S, fog);
}
const W10 = new Float32Array(10); function light(h) { W10.fill(0); W10[0] = 1.35; W10[1] = 1.5; const k = clamp(h, 0, 6.999), i = Math.floor(k); W10[2 + i] += (1 - (k - i)) * 1.25; W10[3 + i] += (k - i) * 1.25; for (let j = 0; j < 10; j++) W10[j] *= ROOM.scale[j]; return W10; }
function tracks() {
  const tr = water.tracks; if (tr.length) { const N = tr.length / 8; for (let o = 0; o < N; o += 4096) { const n = Math.min(4096, N - o), a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { a[i * 4 + j] = tr[(o + i) * 8 + j]; b[i * 4 + j] = tr[(o + i) * 8 + 4 + j]; } K.into(R.g0); gl.enable(gl.BLEND); gl.blendEquation(gl.MIN); K.set(P.track, { uMM: MM }); send(trackB, [a, b], n); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); } tr.length = 0; }
}
// the outline of the hands since the last picture, as a map of how deep inside it each point lies
const uH = new Float32Array(8), uH2 = new Float32Array(8);
function touch() {
  uH.fill(0); uH2.fill(0); if (!queue.length) return; const L = [], done = queue.splice(0); for (const [l, H] of done) { for (let i = 0; i < l.length; i++) L.push(l[i]); for (const h of H) { uH.set([h.x, h.y, h.nx, h.ny], h.slot * 4); uH2.set([h.r, h.way, 1, h.light], h.slot * 4); } } const n = Math.min(1024, L.length / 12), a = new Float32Array(n * 4), b = new Float32Array(n * 4), c = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { a[i * 4 + j] = L[i * 12 + j]; b[i * 4 + j] = L[i * 12 + 4 + j]; c[i * 4 + j] = L[i * 12 + 8 + j]; }
  K.into(R.touch); gl.clearColor(-60, -60, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); K.set(P.touch, { uMM: MM }); send(touchB, [a, b, c], n); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND);
}
const glass = (dt, un) => { K.full(P.glass, { t: R.g0, tTouch: R.touch, uMM: MM, dt, uReset: -1, uCreep: 1, uH, uH2, ...un }, R.g1); [R.g0, R.g1] = [R.g1, R.g0]; };
function render(dt = 1 / 60) {
  touch(); glass(dt, { uSteam: S.steam, uDry: S.dry, uTime: T, uCreep: S.name === 'open' ? ss(patience() * 0.6, patience(), S.idle) : 1, uWarm: [MM[0] / 2, MM[1] * 0.56, Math.min(MM[0] * 0.42, 95), S.warm] });
  tracks();
  K.into(R.drops); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); K.set(P.drop, { uMM: MM, uPx: vh / MM[1] }); { const n = water.pack(); send(dropB, [water.a, water.b], n); }; gl.disable(gl.BLEND); K.mip(R.drops);
  // what stands before it
  const inMem = S.pastK > 0 && mem && S.frames > 2; if (inMem) take(Math.max(0, S.pt)); const por = clamp((1.2 - vw / vh) / 0.6), crop = cover(cam.w / cam.h, ZOOM), now = R.scene;
  K.full(P.scene, { tRoom: room, tLive: S.room < 1 ? cam.tex : black, tPast: inMem ? mem.out : black, uRoom: S.room, uPast: inMem ? S.pastK : 0, uTime: T, uGain: cam.gain, uDim: 1, uCropL: crop, uCropP: crop, uCropR: cover(ROOM.w / ROOM.h, 0.93, lerp(0.94, 0.42, por), 0.52), uGrid: [ROOM.cols, ROOM.rows], uW: light(S.hour), uAir: 1 }, R.scene); K.mip(R.scene);
  K.full(P.down, { t: now, px: [2 / R.d0.w, 2 / R.d0.h] }, R.d0); for (let i = 1; i < 5; i++) K.full(P.down, { t: R['d' + (i - 1)], px: [1 / R['d' + (i - 1)].w, 1 / R['d' + (i - 1)].h] }, R['d' + i]); for (let i = 3; i >= 0; i--) { const b = i === 3 ? R.d4 : R['u' + (i + 1)]; K.full(P.up, { t: R['d' + i], t2: b, px: [1 / b.w, 1 / b.h], k: [0.70, 0.86, 0.94, 0.97][i] }, R['u' + i]); }
  K.full(P.look, { tS: R.scene, tNow: now, tB1: R.u0, tB2: R.u2, tB3: R.u3, tG: R.g0, tW: R.drops, tN: R.grain, uMM: MM, uPxS: [1 / vw, 1 / vh], uTime: T, uFocus: S.focus, uExp: S.exp, uAsp: vw / vh, uGrainK: 900 / vh * 1.25, uMmPx: MM[1] / vh }, null);
}
addEventListener('resize', resize); resize();
// the glass has been steaming for a while: let that time pass now, with the paths the water has cut
S.steam = 0.03; for (let k = 0; k < 40; k++) { for (let i = 0; i < 45; i++) water.step(1 / 30, k < 34 ? 0.10 : 0.03, 0); tracks(); glass(0.9, { uSteam: 0.055, uDry: 0, uTime: k, uWarm: [0, 0, 1, 0] }); }
const im = new Image(); im.src = import.meta.env.BASE_URL + 'a/room.webp'; const ready = im.decode().then(() => { K.load(room, im); window.ready = 1; document.body.classList.add('on'); requestAnimationFrame(() => setTimeout(() => finder.begin(), 60)); show(navigator.mediaDevices?.getUserMedia ? 'ask' : 'unable'); });
let last = 0, slow = 0, cpu = 0; function loop(t) { requestAnimationFrame(loop); if (document.hidden) { last = t; return; } const raw = (t - last) / 1000, a = performance.now(); last = t; const dt = clamp(raw, 0.001, 0.05); frame(dt); render(dt); cpu = lerp(cpu, performance.now() - a, 0.05); if (!Q.has('q') && T > 3 && raw < 0.2) { slow = raw > 0.0215 || (cam.on && finder.kind === 'gpu' && cam.lag > 0.045 && quality > 0.8) ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 45 && quality > 0.45) { quality *= 0.85; slow = 0; resize(); } } }
let away = 0; document.addEventListener('visibilitychange', () => { sound.pause(document.hidden); clearTimeout(away); if (document.hidden && cam.on) away = setTimeout(() => leave('off'), 20000); });
sound.clock = () => T; setTimeout(() => sound.prepare(), 900);
window.__log = () => ['A Moment Ago, log. No pictures, no positions; nothing is sent.', `${innerWidth}x${innerHeight} @${devicePixelRatio}, quality ${quality.toFixed(2)}, finder ${finder.kind}, ready after ${(finder.took || 0).toFixed(0)} ms, ${finder.failed || 'no failure'}`, navigator.userAgent, ...LOG].join('\n');
if (Q.has('log')) { const b = document.createElement('button'); b.textContent = 'Copy the log'; b.style.cssText = 'position:fixed;left:12px;top:12px;font-size:15px;background:#1a1c1bcc;border:1px solid #fff6;border-radius:10px;padding:8px 14px;z-index:9'; b.onclick = async () => { try { await navigator.clipboard.writeText(__log()); b.textContent = 'Copied'; } catch { const t = document.createElement('textarea'); t.value = __log(); t.style.cssText = 'position:fixed;inset:60px 12px 12px;z-index:9;font:12px monospace;user-select:text'; document.body.append(t); t.select(); } setTimeout(() => { b.textContent = 'Copy the log'; }, 1500); }; document.body.append(b); }
window.__m = { Sound, S, water, cam, finder, tracks_, hands, middle, frame, render, resize, go, wire, release, leave, show, startCam, sound, strokes, gl, K, R, settle: async () => { while (cam.busy && !cam.res) await new Promise((r) => setTimeout(r, 1)); }, get MM() { return MM; }, get T() { return T; }, get cpu() { return cpu; }, get quality() { return quality; }, bench(n = 40) { const px = new Uint8Array(4), a = []; for (let i = 0; i < n; i++) { const t = performance.now(); frame(1 / 60); render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t); } a.sort((x, y) => x - y); return { median: +a[n >> 1].toFixed(2), p95: +a[Math.floor(n * 0.95)].toFixed(2) }; } };
ready.then(() => { frame(0.016); render(); if (Q.has('hold')) window.done = 1; else requestAnimationFrame((t) => { last = t; loop(t); }); });
