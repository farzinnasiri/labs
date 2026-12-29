// A tiled room, a tap that is not quite shut, a hand on wet glass. All of it computed, no recordings. Every sound is an event with a time,
// so the same score can also be rendered offline (Sound.render) and measured.
const SR = 48000; let seed = 5; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const buf = (sec, ch, f) => Array.from({ length: ch }, (_, c) => { const a = new Float32Array(Math.round(sec * SR)); f(a, c); return a; }), loopy = (o, x = 0.5) => o.map((c) => { const m = Math.round(x * SR), n = c.length - m, r = c.slice(0, n); for (let i = 0; i < m; i++) { const k = i / m; r[i] = c[i] * Math.sqrt(k) + c[n + i] * Math.sqrt(1 - k); } return r; });
const MAKE = {
  pink: () => loopy(buf(6.5, 2, (a) => { const b = [0, 0, 0, 0, 0]; for (let i = 0; i < a.length; i++) { const w = rnd() * 2 - 1; b[0] = 0.99886 * b[0] + w * 0.0555; b[1] = 0.99332 * b[1] + w * 0.075; b[2] = 0.969 * b[2] + w * 0.1538; b[3] = 0.8665 * b[3] + w * 0.3105; b[4] = 0.55 * b[4] + w * 0.533; a[i] = (b[0] + b[1] + b[2] + b[3] + b[4] + w * 0.18) * 0.12; } })),
  // skin that sticks and gives on wet glass: thousands of tiny releases a second
  skin: () => loopy(buf(4.5, 2, (a) => { let y = 0, y2 = 0, e = 0; for (let i = 0; i < a.length; i++) { if (rnd() < 0.055) e = (rnd() * 2 - 1) * (0.3 + rnd()); e *= 0.80; y += (e - y) * 0.42; y2 += (y - y2) * 0.035; a[i] = (y - y2) * 0.9; } })),
  // a small hard room: dense early reflections, a second of bright tail
  room: () => buf(1.5, 2, (a, c) => { for (let k = 0; k < 90; k++) { const t = 0.0025 + 0.060 * rnd() ** 1.3, i = Math.round(t * SR); a[i] += (rnd() > 0.5 ? 1 : -1) * 0.30 * Math.exp(-t * 26); } let l = 0, m = 0; for (let i = 0; i < a.length; i++) { const t = i / SR, w = rnd() * 2 - 1; l += (w - l) * 0.55; m += (w - m) * 0.10; a[i] += (l * 0.6 * Math.exp(-t * 8.5) + m * 1.2 * Math.exp(-t * 6)) * 0.040 * Math.min(1, t / 0.02); } }),
};
export class Sound {
  constructor() { this.b = {}; this.rec = null; this.v = new Map(); this.next = 3; }
  prepare() { for (const k in MAKE) this.b[k] ||= MAKE[k](); }
  start() { if (this.c) { if (this.c.state === 'suspended') this.c.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (C) this.init(new C({ latencyHint: 'interactive' })); }
  pause(h) { if (this.c) h ? this.c.suspend() : this.c.resume(); }
  g(v, ...to) { const n = this.c.createGain(); n.gain.value = v; to.forEach((t) => n.connect(t)); return n; }
  f(type, fr, q = 0.7) { const n = this.c.createBiquadFilter(); n.type = type; n.frequency.value = fr; n.Q.value = q; return n; }
  loop(k, rate = 1) { const s = this.c.createBufferSource(); s.buffer = this.B[k]; s.loop = true; s.playbackRate.value = rate; s.start(this.c.currentTime, rnd() * 3); return s; }
  init(c) {
    this.c = c; this.prepare(); this.B = {}; for (const k in this.b) { const d = this.b[k], a = c.createBuffer(2, d[0].length, SR); d.forEach((x, i) => a.copyToChannel(x, i)); this.B[k] = a; }
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6; lim.attack.value = 0.004; lim.release.value = 0.2; lim.connect(this.g(1.0, c.destination)); this.out = this.g(1.35, lim); const rv = c.createConvolver(); rv.normalize = false; rv.buffer = this.B.room; rv.connect(this.g(1, this.out)); this.wet = rv;
    const t = c.currentTime, p = this.loop('pink'), lo = this.f('lowpass', 190, 0.5), hp = this.f('highpass', 55, 0.5), mid = this.f('bandpass', 620, 0.6); this.airG = this.g(0, this.out); p.connect(lo); lo.connect(hp); hp.connect(this.g(0.75, this.airG)); p.connect(mid); mid.connect(this.g(0.10, this.airG)); this.airG.gain.setTargetAtTime(0.42, t, 1.2);
    const h = this.loop('pink'), hh = this.f('highpass', 3600, 0.4); this.steamG = this.g(0, this.out); h.connect(hh); hh.connect(this.steamG);
  }
  ev(n, ...a) { if (this.rec) this.rec.push([this.clock(), n, a]); if (this.c && !this.off) this[n](this.c.currentTime + 0.003, ...a); }
  // a hand on the glass, v in mm per second. From the other side of it: duller, nearer, and without the room
  hand(t, id, v, x, far) {
    let h = this.v.get(id); if (!h) { const s = this.loop('skin', far ? 0.7 : 0.95 + 0.1 * rnd()), body = this.loop('pink', 0.8), b1 = this.f('bandpass', 1500, 0.8), b2 = this.f('bandpass', 260, 0.7), lp = this.f('lowpass', far ? 620 : 5200, 0.5), G = this.g(0), p = this.c.createStereoPanner(); s.connect(b1); b1.connect(this.g(1, G)); body.connect(b2); b2.connect(this.g(far ? 1.3 : 0.55, G)); G.connect(lp); lp.connect(p); p.connect(this.g(far ? 1.25 : 0.9, this.out)); p.connect(this.g(far ? 0.25 : 0.8, this.wet)); this.v.set(id, (h = { s, body, b1, G, p })); }
    const k = Math.min(1, v / 750); h.G.gain.setTargetAtTime(0.60 * k ** 0.8, t, 0.035); h.b1.frequency.setTargetAtTime(700 + 1500 * k, t, 0.05); h.s.playbackRate.setTargetAtTime((far ? 0.62 : 0.82) + 0.45 * k, t, 0.05); h.p.pan.setTargetAtTime((x - 0.5) * 0.9, t, 0.05);
    // now and then wet skin grips and sings
    if (!far && k > 0.25 && rnd() < 0.05) { const o = this.c.createOscillator(), G = this.g(0, this.out, this.g(0.8, this.wet)), f = 520 + 520 * k + 140 * rnd(); o.type = 'triangle'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (0.86 + 0.34 * rnd()), t + 0.09); o.connect(G); G.gain.setValueAtTime(0, t); G.gain.linearRampToValueAtTime(0.016 + 0.018 * rnd(), t + 0.02); G.gain.setTargetAtTime(0, t + 0.05, 0.022); o.start(t); o.stop(t + 0.3); }
  }
  lift(t, id) { const h = this.v.get(id); if (!h) return; this.v.delete(id); h.G.gain.setTargetAtTime(0, t, 0.05); h.s.stop(t + 0.5); h.body.stop(t + 0.5); }
  drop(t, r, x) { const f = 1500 / Math.max(0.7, r) ** 0.8 * (0.85 + 0.3 * rnd()), p = this.c.createStereoPanner(); p.pan.value = x; p.connect(this.g(0.35, this.out)); p.connect(this.g(1.0, this.wet)); for (const [d, k, a, tau] of [[0, 1, 0.20, 0.020], [0.012, 1.7, 0.06, 0.010]]) { const o = this.c.createOscillator(), G = this.g(0, p); o.frequency.setValueAtTime(f * k, t + d); o.frequency.exponentialRampToValueAtTime(f * k * 1.65, t + d + tau * 3); o.connect(G); G.gain.setValueAtTime(0, t + d); G.gain.linearRampToValueAtTime(a, t + d + 0.0015); G.gain.setTargetAtTime(0, t + d + 0.003, tau); o.start(t + d); o.stop(t + d + tau * 12); } }
  air(t, a, h) { this.airG.gain.setTargetAtTime(a, t, 0.9); this.steamG.gain.setTargetAtTime(h, t, 0.6); }
  drip(r) { this.ev('drop', 0.5 + r * 0.4, (rnd() - 0.5) * 0.8); }
  tick(dt, strokes, S, fog) {
    this.n = (this.n || 0) + 1; this.t = (this.t || 0) + dt; const now = new Set(); for (const [id, k] of strokes) { const v = (k.sum || 0) / dt; k.sum = 0; k.sp = (k.sp || 0) + (v - (k.sp || 0)) * Math.min(1, dt * 14); now.add(id); if (this.n % 3 === 0) this.ev('hand', id, Math.round(k.sp), +(k.x / 400).toFixed(2), id[0] === 'i'); } for (const id of this.had || []) if (!now.has(id)) this.ev('lift', id); this.had = now;
    // when the past is at the glass, the room holds still
    if (this.n % 12 === 0) this.ev('air', S.name === 'past' ? 0.13 : 0.42, S.name === 'past' ? 0 : 0.010 + S.steam * 0.09); if (S.name !== 'past' && (this.next -= dt) < 0) { this.next = 3.4 + rnd() * 5; this.ev('drop', 1.5 + rnd(), 0.35); }
  }
  static async render(rec, dur) { const c = new OfflineAudioContext(2, Math.ceil(dur * SR), SR), s = new Sound(); s.off = true; const by = {}; s.init(c); s.B = s.B; for (const [t, n, a] of rec) if (t < dur) s[n](Math.max(0, t), ...a); return c.startRendering(); }
}
