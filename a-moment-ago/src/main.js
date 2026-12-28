import { context, kit } from './gl.js';
import * as G from './shaders.js';
import { Water, MAX } from './water.js';
import { Hand } from './hand.js';
import { Sound } from './sound.js';
import ROOM from './room.json';

const $ = (id) => document.getElementById(id), canvas = $('c'), Q = new URLSearchParams(location.search), clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt), lerp = (a, b, k) => a + (b - a) * k;
const gl = context(canvas); if (!gl) { $('no').style.display = 'grid'; throw new Error('no WebGL 2'); }
const K = kit(gl), P = { scene: K.program(G.SCENE), down: K.program(G.DOWN), up: K.program(G.UP), glass: K.program(G.GLASS), track: K.program(G.TRACK_F, G.TRACK_V), drop: K.program(G.DROP_F, G.DROP_V), grain: K.program(G.GRAIN), look: K.program(G.LOOK), keep: K.program('in vec2 u;out vec4 o;uniform sampler2D t;uniform float s;float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}void main(){vec3 c=texture(t,u).rgb;vec3 n=vec3(h(gl_FragCoord.xy+s),h(gl_FragCoord.xy+s+71.),h(gl_FragCoord.xy+s+37.))-.5;o=vec4(c+n*vec3(1./31.,1./63.,1./31.),1.);}'), small: K.program('in vec2 u;out vec4 o;uniform sampler2D t;void main(){vec3 c=vec3(0.);for(int i=0;i<36;i++)c+=texture(t,vec2(u.x,1.-u.y)+(vec2(float(i%6),float(i/6))-2.5)/6./vec2(80.,60.)).rgb;o=vec4(c/36.,1.);}'), take: K.program('precision highp sampler2DArray;in vec2 u;out vec4 o;uniform sampler2DArray t;uniform float a;void main(){o=vec4(texture(t,vec3(u,a)).rgb,1.);}') };

// ---- what is on the glass
const HOLD = Q.has('hold'), HMM = 230, water = new Water(), R = {}; let MM = [409, 230], quality = +(Q.get('q') || 1), T = 0;
const buf = (n) => { const v = gl.createVertexArray(), b = [0, 1].map(() => gl.createBuffer()); gl.bindVertexArray(v); b.forEach((q, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, n * 16, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(i, 1); }); return { v, b }; }, dropB = buf(MAX), trackB = buf(4096);
const send = (B, a, b, n) => { gl.bindVertexArray(B.v); [a, b].forEach((q, i) => { gl.bindBuffer(gl.ARRAY_BUFFER, B.b[i]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, q, 0, n * 4); }); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); };
R.grain = K.target(1024, 1024, { mips: true, wrap: true }); K.full(P.grain, { uN: 90 }, R.grain); K.mip(R.grain);
let vw = 1, vh = 1;
function resize() {
  const css = innerWidth * innerHeight, dpr = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.4e6 / css)) * quality; vw = Math.max(2, Math.round(innerWidth * dpr)); vh = Math.max(2, Math.round(innerHeight * dpr)); canvas.width = vw; canvas.height = vh; const asp = vw / vh; MM = [HMM * asp, HMM]; water.size(MM[0], MM[1]);
  for (const k of ['scene', 'drops', 'd0', 'd1', 'd2', 'd3', 'd4', 'u0', 'u1', 'u2', 'u3']) K.drop(R[k]); K.drop(R.now); const sh = Math.min(vh, 1080), sw = Math.round(sh * asp); R.scene = K.target(sw, sh, { mips: true }); R.now = K.target(sw >> 1, sh >> 1, { mips: true }); R.drops = K.target(vw, vh, { mips: true });
  for (let i = 0; i < 5; i++) { const w = Math.max(2, Math.round((160 * Math.sqrt(asp)) / 2 ** i)), h = Math.max(2, Math.round(160 / Math.sqrt(asp) / 2 ** i)); R['d' + i] = K.target(w, h); if (i < 4) R['u' + i] = K.target(w, h); }
  const gw = Math.round(Math.min(MM[0] * 3.6, 1800)), gh = Math.round((gw / MM[0]) * MM[1]), old = R.g0; if (!old || old.w !== gw || old.h !== gh) { const a = K.target(gw, gh), b = K.target(gw, gh); if (old) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, a.f); gl.blitFramebuffer(0, 0, old.w, old.h, 0, 0, gw, gh, gl.COLOR_BUFFER_BIT, gl.LINEAR); K.drop(R.g0); K.drop(R.g1); } else K.full(P.glass, { t: b, uMM: MM, dt: 0, uSteam: 0, uDry: 0, uTime: 0, uReset: 0.93, uN: 0, uSeg: new Float32Array(32), uSeg2: new Float32Array(32) }, a); R.g0 = a; R.g1 = b; }
}

// ---- who stands before it
const cam = { on: false, el: null, stream: null, fresh: false, w: 640, h: 480, tex: K.picture(), gain: 1, share: 0 }, hand = new Hand(), sound = new Sound();
const black = K.picture(), room = K.picture(1, 1, new Uint8Array([90, 90, 86, 255]));
const LOOK_ = +(Q.get('look') || 5), STEAM_ = +(Q.get('steam') || 1), LEN = 10.5, NF = Math.min(300, gl.getParameter(gl.MAX_ARRAY_TEXTURE_LAYERS)), GAP = LEN / NF - 0.004; let mem = null;
function memory() { // the last seconds, in graphics memory only
  if (mem) return; const h = innerWidth * (devicePixelRatio || 1) < 900 ? 360 : 432, w = Math.round((h * cam.w) / cam.h / 2) * 2, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGB565, w, h, NF); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, a, b); mem = { t, w, h, f: gl.createFramebuffer(), out: K.target(w, h, { half: false }) };
}
function forget() { if (!mem) return; gl.deleteTexture(mem.t); gl.deleteFramebuffer(mem.f); K.drop(mem.out); mem = null; }
function keep(i) { gl.bindFramebuffer(gl.FRAMEBUFFER, mem.f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, mem.t, 0, i); gl.viewport(0, 0, mem.w, mem.h); K.set(P.keep, { t: cam.tex, s: i * 1.7 }); gl.bindVertexArray(K.none); gl.drawArrays(gl.TRIANGLES, 0, 3); }
function take(t) { let a = 0; while (a < S.frames - 1 && S.times[a + 1] <= t) a++; K.into(mem.out); gl.useProgram(P.take.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, mem.t); gl.uniform1i(P.take.loc.t.l, 0); gl.uniform1f(P.take.loc.a.l, a); gl.bindVertexArray(K.none); gl.drawArrays(gl.TRIANGLES, 0, 3); }
const cover = (a, z = 1, x = 0.5, y = 0.5) => { const s = vw / vh; let w = 1, h = 1; if (s > a) h = a / s; else w = s / a; w *= z; h *= z; return [(1 - w) * x, (1 - h) * y, w, h]; };

// ---- the story. steam: closed glass, waiting. open: somebody is wiping or looking. close: the steam returns. past: the glass is wiped again, by who was here. dry: it clears
const S = { name: 'steam', s: 0, idle: 99, steam: 0.02, dry: 0, t0: 0, marks: [], wait: 0, frames: 0, times: [], kept: 0, pastK: 0, room: 1, roomT: 1, hour: 0.6, hourK: 0, hours: [], focus: 0, exp: 1.3, pt: 0, rounds: 0, at: 0, touched: 0 };
const segs = [], strokes = new Map(), line = $('line'); const say = (t) => { if (t) line.textContent = t; line.classList.toggle('show', !!t); };
const go = (n) => { S.name = n; S.s = 0; S.at = 0; };
function begin() { if (S.name === 'past') return; go('open'); S.t0 = T; S.late = S.thin = false; S.wait = 0; S.marks = []; S.frames = 0; S.hours = []; S.camPast = cam.on; if (cam.on) memory(); say(''); document.body.classList.add('used'); }
// one stretch of a stroke, from either side of the glass
function rub(id, x, y, r, inside = false, end = false) {
  // there comes a point where the steam is stronger than any hand, or whatever is taken for one: the story goes on for everybody
  if (!inside && S.name === 'close' && S.late) { r *= 1 - ss(0, 1.8, S.s); if (r < 4) end = true; }
  let k = strokes.get(id); if (!k) { if (end) return; k = { x, y, ux: 1, uy: 0, way: 0, w: {}, off: water.rnd() * 900, nx: 0, ny: 1 }; strokes.set(id, k); k.x -= 0.01; if (!inside) { if (S.name === 'steam' || (S.name === 'dry' && S.s > 10) || (S.name === 'close' && !S.late && water.mean() > 0.80)) begin(); else if (S.name === 'close' && !S.late) go('open'); } }
  const dx = x - k.x, dy = y - k.y, L = Math.hypot(dx, dy); if (L > 0.4 || !k.way) { const m = Math.min(1, L / 9); k.ux = lerp(k.ux, dx / (L || 1), m); k.uy = lerp(k.uy, dy / (L || 1), m); const q = Math.hypot(k.ux, k.uy) || 1; k.ux /= q; k.uy /= q; { const g = k.way ? Math.min(1, L / 26) : 1; let nx = -k.uy, ny = k.ux; if (k.way && nx * k.nx + ny * k.ny < 0) { nx = -nx; ny = -ny; } k.nx = lerp(k.nx, nx, g); k.ny = lerp(k.ny, ny, g); const h = Math.hypot(k.nx, k.ny) || 1; k.nx /= h; k.ny /= h; } segs.push([k.x, k.y, x, y, r, k.off + k.way, k.nx, k.ny]); if (inside) water.clear(k.x, k.y, x, y, r); else water.wipe(k.x, k.y, x, y, r, k.w); k.way += L; k.sum = (k.sum || 0) + L; k.x = x; k.y = y; k.r = r; }
  if (!inside) { S.idle = 0; if (T - S.t0 < LEN - 0.3 && S.name === 'open') S.marks.push([T - S.t0, id, x, y, r, end]); }
  if (end) { if (!inside && k.way > 12) water.lift(k.x, k.y, k.ux, k.uy, k.r || r, k.w); strokes.delete(id); }
}
const mm = (e) => [(e.clientX / innerWidth) * MM[0], (1 - e.clientY / innerHeight) * MM[1]], size = (e) => (e.pointerType === 'touch' ? clamp((MM[0] / innerWidth) * 30, 10, 24) : 24);
const ptr = new Map(); canvas.addEventListener('pointerdown', (e) => { sound.start(); canvas.setPointerCapture?.(e.pointerId); ptr.set(e.pointerId, e.pointerType); const [x, y] = mm(e); rub('p' + e.pointerId, x, y, size(e)); });
canvas.addEventListener('pointermove', (e) => { if (!ptr.has(e.pointerId)) return; for (const q of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) { const [x, y] = mm(q); rub('p' + e.pointerId, x, y, size(e)); } });
for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(n, (e) => { if (!ptr.delete(e.pointerId)) return; const [x, y] = mm(e); rub('p' + e.pointerId, x, y, size(e), false, true); });
// keys wipe too: every press of the space bar or an arrow draws one stroke across
let auto = null; addEventListener('keydown', (e) => { if (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return; if (e.key === 'Escape') return stopCam(); if (/^(Arrow|[ ]$|Enter)/.test(e.key) && !auto) { e.preventDefault(); sound.start(); const y = MM[1] * (0.35 + 0.3 * Math.random()); auto = { t: 0, y, d: Math.random() < 0.5 ? 1 : -1 }; } });

// ---- the camera
const offer = $('offer'), stopB = $('stop');
async function startCam() {
  sound.start(); offer.classList.add('wait'); try { const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }, audio: false }); if (cam.off) { s.getTracks().forEach((t) => t.stop()); return; } const v = document.createElement('video'); v.muted = v.playsInline = true; v.srcObject = s; cam.stream = s; s.getTracks().forEach((t) => t.addEventListener('ended', stopCam)); await v.play(); wire(v); } catch (e) { offer.classList.remove('wait'); document.body.classList.add('used'); say(e.name === 'NotAllowedError' ? 'Wipe the glass.' : 'No camera here. Wipe the glass.'); setTimeout(() => S.name === 'steam' && say(''), 5000); }
}
function wire(v) { cam.el = v; cam.w = v.videoWidth || v.width; cam.h = v.videoHeight || v.height; cam.on = true; cam.fresh = true; hand.reset(); forget(); S.roomT = 0; if (S.name !== 'steam') { S.name = 'close'; S.s = 0; S.skip = true; } document.body.classList.add('used', 'cam'); S.wait = 0; say('Raise your hand and wipe the glass.'); if (v.requestVideoFrameCallback) { const f = () => { cam.fresh = true; if (cam.on && cam.el === v) v.requestVideoFrameCallback(f); }; v.requestVideoFrameCallback(f); } else cam.poll = true; }
function stopCam() { cam.off = offer.classList.contains('wait') && !cam.on; if (cam.stream) cam.stream.getTracks().forEach((t) => t.stop()); cam.stream = null; if (cam.el?.srcObject) cam.el.srcObject = null; if (cam.on) { cam.on = false; cam.gone = 1.2; hand.reset(); strokes.delete('hand'); S.roomT = 1; S.frames = 0; if (S.name !== 'steam') { go('close'); S.skip = true; } } document.body.classList.remove('cam'); offer.classList.remove('wait'); }
$('yes').onclick = startCam; $('nope').onclick = () => { sound.start(); if (offer.classList.contains('wait')) stopCam(); document.body.classList.add('used'); say('Wipe the glass.'); }; stopB.onclick = stopCam; $('again').onclick = startCam; addEventListener('pagehide', stopCam);
function seeCam(dt) {
  if (!cam.on) return; fetchSmall(); if (cam.poll) cam.fresh = true; cam.age = (cam.age || 0) + dt; if (!cam.fresh || (cam.el.readyState ?? 4) < 2) { coast(dt); return; } cam.fresh = false; cam.seen = (cam.seen || 0) + 1; K.load(cam.tex, cam.el); shrink(); coast(dt);
}
// The small grey picture the hand is looked for in is made on the graphics card and fetched when it is ready, so nothing ever waits for it.
const small = K.target(80, 60, { half: false }), px80 = new Uint8Array(80 * 60 * 4), pbo = gl.createBuffer(); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, px80.length, gl.STREAM_READ); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); let fence = null, asked = 0;
function shrink() {
  if (fence) return; K.full(P.small, { t: cam.tex }, small); if (HOLD) { gl.readPixels(0, 0, 80, 60, gl.RGBA, gl.UNSIGNED_BYTE, px80); found(1 / 30); return; }
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.bufferData(gl.PIXEL_PACK_BUFFER, px80.length, gl.STREAM_READ); gl.readPixels(0, 0, 80, 60, gl.RGBA, gl.UNSIGNED_BYTE, 0); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); cam.took = T;
}
function fetchSmall() { if (!fence) return; const s = gl.clientWaitSync(fence, 0, 0); if (s === gl.TIMEOUT_EXPIRED) return; gl.deleteSync(fence); fence = null; if (!cam.on || s === gl.WAIT_FAILED) return; gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pbo); gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, px80); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); found(clamp(cam.took - asked, 0.012, 0.1)); asked = cam.took; }
function found(dt) {
  const h = hand.look(px80, dt); cam.gain = damp(cam.gain, clamp(0.34 / (hand.level + 0.05), 0.9, 1.7), 1.2, 1 / 30);
  if (h && S.name !== 'past') { const c = cover(cam.w / cam.h), x = ((1 - h.x - c[0]) / c[2]) * MM[0], y = ((1 - h.y - c[1]) / c[3]) * MM[1]; cam.goal = { x, y, r: clamp(h.s * 92, 18, 36), t: T }; if (!cam.at) cam.at = { ...cam.goal }; }
}
function coast(dt) { // the camera sees 30 times a second, the glass moves 120 times
  const g = cam.goal, a = cam.at; if (!a) return; if (!g || T - g.t > 0.20) { rub('hand', a.x, a.y, a.r, false, true); cam.at = cam.goal = null; return; } a.x = damp(a.x, g.x, 17, dt); a.y = damp(a.y, g.y, 17, dt); a.r = damp(a.r, g.r, 6, dt); if (strokes.has('hand') || Math.hypot(g.x - a.x, g.y - a.y) > 5) rub('hand', a.x, a.y, a.r);
}

function frame(dt) {
  T += dt; S.s += dt; S.idle += dt; const s = S.s, fog = water.mean();
  if (auto) { auto.t += dt; const k = auto.t / 1.5, w = MM[0] * 0.30 * (auto.d * (1 - 2 * ss(0, 1, k))); rub('key', MM[0] / 2 + w, auto.y + Math.sin(k * 5) * 14, 24, false, k >= 1); if (k >= 1) auto = null; }
  seeCam(dt); if (cam.gone > 0) cam.gone -= dt; const busy = strokes.size > 0; let steam = 0.012, dry = 0;
  switch (S.name) {
    case 'steam': steam = fog < 0.9 ? 0.10 : 0.016; if (!document.body.classList.contains('used')) break; S.wait += dt;
      if (S.wait > 9 && !S.hint) { S.hint = 1; if (!S.rounds) say(cam.on ? 'Your hand in the air is enough.' : 'With a finger, or the mouse.'); }
      // nobody has to do anything: after a while the glass clears by itself, as it does, and all that follows still follows
      if (S.wait > 20 && !busy) { begin(); S.thin = true; S.idle = 0; } break;
    case 'open': steam = 0.004 + 0.05 * ss(LOOK_ * 0.5, LOOK_, S.idle); if ((S.idle > LOOK_ && !busy) || T - S.t0 > 14) { S.late = busy; go('close'); } if (S.thin && s < 4) S.idle = 0; break;
    case 'close': steam = (0.05 + 0.15 * ss(0, 4, s)) * (S.late ? 1.7 : 1) * STEAM_; if ((fog > 0.93 && s > 4) || s > 15) { S.at ||= s; if (S.skip) { S.skip = false; go('steam'); } else if (s - S.at > 2.2 && (S.marks.length > 3 || S.thin)) { go('past'); S.pt = -1.6; S.mark = 0; { let way = 0; for (let i = 1; i < S.marks.length; i++) if (S.marks[i][1] === S.marks[i - 1][1]) way += Math.hypot(S.marks[i][2] - S.marks[i - 1][2], S.marks[i][3] - S.marks[i - 1][3]); S.wide = lerp(1.55, 1.05, clamp(way / 420)); } S.dur = Math.min(LEN - 0.2, Math.max(S.thin ? 9 : 7, (S.marks[S.marks.length - 1]?.[0] ?? 0) + 5)); } else if (s - S.at > 6) go('steam'); } break;
    case 'past': S.pt += dt; steam = S.pt > S.dur - 5 ? 0.16 : 0.003; while (S.mark < S.marks.length && S.marks[S.mark][0] <= S.pt) { const [, id, x, y, r, e] = S.marks[S.mark++]; rub('i' + id, x, y, r * S.wide, true, e); } if (S.pt > S.dur && (fog > 0.90 || S.pt > S.dur + 6)) { for (const k of [...strokes.keys()]) if (k[0] === 'i') strokes.delete(k); go('dry'); S.rounds++; } break;
    case 'dry': if (s > 10 && busy) { begin(); break; } if (s < 3) steam = 0.05; else { steam = 0; dry = 0.02 + 0.10 * ss(3, 8, s); } if (s > 3.4 && s < 9 && !S.told) { S.told = 1; say(S.camPast ? 'That was you, a moment ago.' : 'That was a moment ago.'); } if (s > 9.5 && S.told === 1) { S.told = 2; say(''); } if (s > 30) { go('steam'); S.told = 0; } break;
  }
  if (S.name !== 'dry') S.told = 0; S.steam = damp(S.steam, steam, 1.5, dt); { const t = !S.thin ? -1 : S.name === 'open' ? s : S.name === 'past' ? S.pt : -1; S.warm = t > 0 && t < 4 ? 0.75 * ss(0, 1.2, t) : 0; if (S.warm) water.warm(MM[0] / 2, MM[1] * 0.56, Math.min(MM[0] * 0.42, 95), S.warm * dt); } S.dry = damp(S.dry, dry, 1, dt); water.step(Math.min(dt, 0.034), S.steam, S.dry);
  // the hour in the room runs a little with every look
  const past = S.name === 'past'; if (S.name === 'open' || S.name === 'close') S.hour = Math.min(8.4, S.hour + dt * 0.42); else if (S.name === 'steam' && !busy) S.hour = damp(S.hour, 0.6, S.rounds ? 0.25 : 0, dt);
  if (S.name === 'open' && T - S.t0 < LEN) { S.hours.push([T - S.t0, S.hour]); if (S.camPast && cam.on && mem && cam.seen !== S.kept && S.frames < NF && (!S.frames || T - S.t0 - S.times[S.frames - 1] >= GAP)) { S.kept = cam.seen; S.times[S.frames] = T - S.t0; keep(S.frames++); } }
  S.pastK = damp(S.pastK, past ? 1 : 0, 2.2, dt); if (!past && S.pastK < 0.01) { S.pastK = 0; if (S.name === 'dry' && mem) { forget(); S.frames = 0; } } S.room = damp(S.room, S.roomT, 1.6, dt); if (S.room < 0.004) S.room = 0; if (S.room > 0.996) { S.room = 1; if (!cam.on && !past) forget(); }
  S.exp = lerp(1.0, 1.28, S.room); S.focus = damp(S.focus, clamp((1 - fog) * 2.3) * 0.85, 1.1, dt); if (water.dripped) { sound.drip(water.dripped); water.dripped = 0; } sound.tick(dt, strokes, S, fog);
}
function wash(name, n = 8) { const a = new Float32Array(32), b = new Float32Array(32), l = segs.splice(0, n); l.forEach((q, i) => { a.set(q.slice(0, 4), i * 4); b.set(q.slice(4), i * 4); }); return { uSeg: a, uSeg2: b, uN: l.length }; }
const W10 = new Float32Array(10); function light(h) { W10.fill(0); const day = 1 - ss(4.6, 8.2, h); W10[0] = lerp(0.20, 1.35, day); W10[1] = lerp(2.6, 1.5, day); const k = clamp(h, 0, 6.999), i = Math.floor(k), sun = (1 - ss(4.2, 6.4, h)) * 1.25; W10[2 + i] += (1 - (k - i)) * sun; W10[3 + i] += (k - i) * sun; for (let j = 0; j < 10; j++) W10[j] *= ROOM.scale[j]; return W10; }
function tracks() {
  const tr = water.tracks; if (tr.length) { const N = tr.length / 8; for (let o = 0; o < N; o += 4096) { const n = Math.min(4096, N - o), a = new Float32Array(n * 4), b = new Float32Array(n * 4); for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { a[i * 4 + j] = tr[(o + i) * 8 + j]; b[i * 4 + j] = tr[(o + i) * 8 + 4 + j]; } K.into(R.g0); gl.enable(gl.BLEND); gl.blendEquation(gl.MIN); K.set(P.track, { uMM: MM }); send(trackB, a, b, n); gl.blendEquation(gl.FUNC_ADD); gl.disable(gl.BLEND); } tr.length = 0; }
}
let gdt = 0; function render(dt = 1 / 60) {
  // glass
  do { K.full(P.glass, { t: R.g0, uMM: MM, dt: gdt ? 0 : dt, uSteam: S.steam, uDry: S.dry, uTime: T, uReset: -1, uWarm: [MM[0] / 2, MM[1] * 0.56, Math.min(MM[0] * 0.42, 95), gdt ? 0 : S.warm || 0], ...wash() }, R.g1); [R.g0, R.g1] = [R.g1, R.g0]; gdt = 1; } while (segs.length); gdt = 0;
  tracks();
  K.into(R.drops); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); K.set(P.drop, { uMM: MM, uPx: vh / MM[1] }); send(dropB, water.a, water.b, water.pack()); gl.disable(gl.BLEND); K.mip(R.drops);
  // what stands before it
  const past = S.pastK > 0, inMem = past && mem && S.camPast && S.frames > 2; if (inMem) take(Math.max(0, S.pt)); let h = S.hour; if (past && S.hours.length && !S.camPast) { const t = clamp(S.pt, 0, S.dur || 9); let i = S.hours.findIndex((q) => q[0] >= t); if (i < 0) i = S.hours.length - 1; h = lerp(S.hour, S.hours[i][1], S.pastK); }
  const por = clamp((1.2 - vw / vh) / 0.6), c = cover(ROOM.w / ROOM.h, 0.93, lerp(0.94, 0.42, por), 0.52); const seen = (pk, hh, to) => { K.full(P.scene, { tRoom: room, tLive: cam.on || cam.gone > 0 ? cam.tex : black, tPast: inMem ? mem.out : black, uRoom: S.room, uPast: inMem ? pk : 0, uTime: T, uGain: cam.gain, uDim: 1, uCropL: cover(cam.w / cam.h), uCropP: cover(cam.w / cam.h), uCropR: c, uGrid: [ROOM.cols, ROOM.rows], uW: light(hh), uAir: 1 }, to); K.mip(to); };
  // Behind the clear glass, then. In the steam and in the drops, always now: whoever sits here still throws the shadow.
  seen(S.pastK, h, R.scene); if (past) seen(0, S.hour, R.now); const now = past ? R.now : R.scene;
  K.full(P.down, { t: now, px: [2 / R.d0.w, 2 / R.d0.h] }, R.d0); for (let i = 1; i < 5; i++) K.full(P.down, { t: R['d' + (i - 1)], px: [1 / R['d' + (i - 1)].w, 1 / R['d' + (i - 1)].h] }, R['d' + i]); for (let i = 3; i >= 0; i--) { const b = i === 3 ? R.d4 : R['u' + (i + 1)]; K.full(P.up, { t: R['d' + i], t2: b, px: [1 / b.w, 1 / b.h], k: [0.70, 0.86, 0.94, 0.97][i] }, R['u' + i]); }
  K.full(P.look, { tS: R.scene, tNow: now, tB1: R.u0, tB2: R.u2, tB3: R.u3, tG: R.g0, tW: R.drops, tN: R.grain, uMM: MM, uPxS: [1 / vw, 1 / vh], uTime: T, uFocus: S.focus, uExp: S.exp, uAsp: vw / vh, uGrainK: 900 / vh * 1.25, uMmPx: MM[1] / vh }, null);
}
addEventListener('resize', resize); resize();
// the glass has been steaming for a while: let that time pass now, with the paths the water has cut
S.steam = 0.03; for (let k = 0; k < 40; k++) { for (let i = 0; i < 45; i++) water.step(1 / 30, k < 34 ? 0.10 : 0.03, 0); tracks(); K.full(P.glass, { t: R.g0, uMM: MM, dt: 0.9, uSteam: 0.055, uDry: 0, uTime: k, uReset: -1, ...wash() }, R.g1); [R.g0, R.g1] = [R.g1, R.g0]; }
const im = new Image(); im.src = import.meta.env.BASE_URL + 'a/room.webp'; const ready = im.decode().then(() => { K.load(room, im); window.ready = 1; document.body.classList.add('on'); });
const alone = () => { document.body.classList.add('nocam', 'used'); if (S.name === 'steam') say('Wipe the glass.'); };
if (!navigator.mediaDevices?.getUserMedia) alone(); else navigator.mediaDevices.enumerateDevices?.().then((l) => { if (!l.some((d) => d.kind === 'videoinput')) alone(); }).catch(() => {});
let last = 0, slow = 0, cpu = 0; function loop(t) { requestAnimationFrame(loop); if (document.hidden) { last = t; return; } const raw = (t - last) / 1000, a = performance.now(); last = t; const dt = clamp(raw, 0.001, 0.05); frame(dt); render(dt); cpu = lerp(cpu, performance.now() - a, 0.05); if (!Q.has('q') && T > 3 && raw < 0.2) { slow = raw > 0.0215 ? slow + 1 : Math.max(0, slow - 0.5); if (slow > 45 && quality > 0.45) { quality *= 0.85; slow = 0; resize(); } } }
document.addEventListener('visibilitychange', () => sound.pause(document.hidden));
sound.clock = () => T; setTimeout(() => sound.prepare(), 900);
window.__m = { Sound, S, water, cam, hand, frame, render, resize, rub, go, wire, stopCam, sound, strokes, gl, K, R, get MM() { return MM; }, get T() { return T; }, get cpu() { return cpu; }, get quality() { return quality; }, bench(n = 40) { const px = new Uint8Array(4), a = []; for (let i = 0; i < n; i++) { const t = performance.now(); frame(1 / 60); render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); a.push(performance.now() - t); } a.sort((x, y) => x - y); return { median: +a[n >> 1].toFixed(2), p95: +a[Math.floor(n * 0.95)].toFixed(2) }; } };
ready.then(() => { frame(0.016); render(); if (Q.has('hold')) window.done = 1; else requestAnimationFrame((t) => { last = t; loop(t); }); });
