// The whole sound of the piece, computed sample by sample. Runs in an AudioWorklet on the page and in Node for measurements.
// Peeling is stick and slip: every bond that breaks in the solver becomes a crack, coloured by the material it breaks in.
const TAU = Math.PI * 2, D = [293.66, 329.63, 369.99, 440, 493.88]; // D major pentatonic: wherever a layer has a pitch, it is one of these
//            crack: low, high, resonance, seconds, level | body: hiss centre, its rise with speed, level | bonds per crack
const STUFF = [
  { lo: 500, hi: 3400, q: 1.6, t: 0.011, g: 0.5, hiss: 1300, up: 900, air: 0.2, per: 2.6 }, // vinyl
  { lo: 170, hi: 1500, q: 2.4, t: 0.03, g: 0.85, hiss: 480, up: 260, air: 0.17, per: 4.5 }, // plaster
  { lo: 2400, hi: 9500, q: 3.2, t: 0.009, g: 0.42, hiss: 5200, up: 1600, air: 0.1, per: 1.6 }, // foil
  { lo: 700, hi: 2600, q: 5, t: 0.02, g: 0.3, hiss: 900, up: 500, air: 0.1, per: 5 }, // net
  { lo: 3800, hi: 11000, q: 1.1, t: 0.004, g: 0.3, hiss: 6800, up: 1400, air: 0.13, per: 1.1 }, // film
  { lo: 900, hi: 5200, q: 1.2, t: 0.013, g: 0.42, hiss: 2300, up: 1300, air: 0.2, per: 2.2 }, // vellum
  { lo: 700, hi: 4200, q: 1, t: 0.008, g: 0.4, hiss: 1700, up: 900, air: 0.12, per: 3 }, // tape
];
const VOICES = 110;

export class Synth {
  constructor(rate) {
    this.sr = rate; this.seed = 1; this.n = 0; this.v = Array.from({ length: VOICES }, () => ({ on: 0 })); this.next = 0; this.later = [];
    this.p = { kind: 0, broke: 0, speed: 0, tension: 0, pan: 0, depth: 0, gust: 0, flap: 0 }; this.s = { ...this.p }; this.due = 0;
    this.alive = 0; this.level = 0; this.noise = [0, 0]; this.brown = [0, 0]; this.f = Array.from({ length: 14 }, () => [0, 0]); this.slip = 0; this.slipEnv = 0; this.slipAmp = 1; this.gain = 1; this.mute = 0; this.tone = 0;
    const line = [1013, 1187, 1361, 1523, 1741, 1949, 2161, 2389]; this.fdn = line.map((l) => ({ b: new Float32Array(Math.round((l * rate) / 44100)), i: 0, lp: 0 })); this.wet = 0.2; this.look = [new Float32Array(256), new Float32Array(256)]; this.li = 0; this.dc = [0, 0, 0, 0];
  }
  rnd() { this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0; return (this.seed >>> 0) / 4294967296; }
  // One grain: a burst of filtered noise, or a decaying sine
  grain(type, freq, q, t, gain, pan = 0, delay = 0, bend = 0, attack = 0.0006) {
    if (delay > 0.004) { this.later.push([this.n + delay * this.sr, type, freq, q, t, gain, pan, bend, attack]); return; }
    let k = this.next; for (let i = 0; i < VOICES; i++) { const j = (this.next + i) % VOICES; if (!this.v[j].on) { k = j; break; } } const v = this.v[k]; if (v.on && v.e * v.g > gain) return; this.next = (k + 1) % VOICES;
    const a = (Math.max(-1, Math.min(1, pan)) + 1) * Math.PI / 4; Object.assign(v, { on: 1, type, w: Math.min(0.9, 2 * Math.sin((Math.PI * Math.min(freq, this.sr * 0.42)) / this.sr)), step: (TAU * freq) / this.sr, ph: 0, damp: 1 / q, e: 1, dec: Math.exp(-1 / (t * this.sr)), g: gain * (type ? 1 : Math.sqrt(q) * 1.5), l: Math.cos(a), r: Math.sin(a), lo: 0, bp: 0, bend: 1 + bend / this.sr, a: 0, at: 1 / Math.max(1, attack * this.sr) });
  }
  set(p) { Object.assign(this.p, p); this.due += p.broke || 0; }
  crack(kind, pan) {
    const m = STUFF[kind], r = this.rnd(), big = r * r * r * r, f = m.lo * Math.pow(m.hi / m.lo, this.rnd()) * (0.8 + 0.35 * this.s.tension), place = pan + 0.25 * (this.rnd() - 0.5), g = m.g * (0.06 + 0.62 * big), d = this.rnd() * 0.016;
    this.grain(0, f, m.q, m.t * (0.5 + 1.6 * big), g, place, d); if (kind === 0 && big > 0.25) this.grain(0, 210 + 90 * this.rnd(), 2, 0.03, 0.4 * big, place, d);
    if (kind === 1) { if (big > 0.12) this.grain(0, 120 + 80 * this.rnd(), 3, 0.05, 0.8 * big, place, d); if (this.rnd() < 0.4) this.grain(0, 2500 + 4500 * this.rnd(), 4, 0.006, 0.09, place, 0.15 + 0.5 * this.rnd()); } // crumbs land a moment later
    if (kind === 2 && this.rnd() < 0.35) this.grain(1, 3100 + 4200 * this.rnd(), 1, 0.03, 0.035, place, d);
    if (kind === 3 && this.rnd() < 0.5) this.grain(1, D[(this.rnd() * 5) | 0] * (this.rnd() < 0.5 ? 1 : 2) * (0.94 + 0.2 * this.s.tension), 1, 0.09, 0.07, place, d, -0.5); // threads twang, higher when stretched
    if (kind === 6 && this.rnd() < 0.5) this.key(place, 0.05 + 0.4 * this.rnd(), 0.08);
  }
  key(pan, delay, g) { this.grain(0, 1700 + 1500 * this.rnd(), 5, 0.005, g, pan, delay); this.grain(0, 320 + 120 * this.rnd(), 4, 0.012, g * 0.9, pan, delay + 0.003); }
  event(name, a) {
    const R = () => this.rnd();
    if (name === 'start') this.alive = 1;
    if (name === 'touch') { this.grain(0, 900, 1, 0.012, 0.12, a.pan); this.grain(0, 190, 2, 0.03, 0.16, a.pan); }
    if (name === 'roll') { const m = STUFF[a.kind]; for (let i = 0; i < 9; i++) { const t = i / 9, d = 0.7 * Math.pow(t, 0.75); this.grain(0, m.hiss * (0.5 + 0.7 * t), 0.9, 0.03, 0.17 * (1 - 0.4 * t) * (0.7 + 0.6 * R()), a.pan - 0.5 * t, d, 0, 0.012); } this.grain(0, 150, 2.4, 0.06, 0.5, a.pan - 0.5, 0.72, 0, 0.004); this.grain(0, m.hiss, 1, 0.02, 0.18, a.pan - 0.5, 0.72); }
    if (name === 'snap') { // the last bonds go together, and a large sheet pushes a lot of air
      const m = STUFF[a.kind]; this.grain(1, 118, 1, 0.09, 0.62, a.pan * 0.4, 0, -7, 0.002); this.grain(0, m.hi * 0.45, 0.8, 0.045, 0.7, a.pan); for (let i = 0; i < 14; i++) this.grain(0, m.lo * Math.pow(m.hi / m.lo, R()), m.q, m.t * 1.5, m.g * 0.5 * (1 - i / 16), a.pan + 0.5 * (R() - 0.5), 0.012 * i + 0.01 * R());
      for (let i = 0; i < 6; i++) this.grain(0, 260 + 90 * i + m.hiss * 0.12, 0.8, 0.09, 0.3 * (1 - i / 8), a.pan - 0.25 * i, 0.09 + 0.085 * i * (1 + 0.15 * R()), 0, 0.035); // it flaps away
    }
    if (name === 'gust') for (const [kind, x] of a.layers) this.pass(kind, x, 0.42 + (x + 1) * 0.62);
    if (name === 'ring') { const i = 6 - a.kind, f = [73.42, 110, 146.83, 220, 293.66, 369.99, 440][i]; for (const [h, g] of [[1, 1], [2, 0.34], [3, 0.16], [4.02, 0.07]]) this.grain(1, f * h, 1, 1.5 / Math.sqrt(h), 0.1 * g * (i ? 1 : 0.8), (i % 2 ? 0.35 : -0.35) * (i / 6), 0, 0, 0.09); this.pass(a.kind, 0, 0.25); }
    if (name === 'nothing') { this.later.length = 0; this.mute = 1; } // the room goes too
    if (name === 'return') { this.mute = 0; this.gain = 1; this.level = 0; }
  }
  // The gust reaches one layer: what that layer is made of answers
  pass(kind, x, at) {
    const was = this.grain, loud = 1.7; this.grain = (t, f, q, d, g, ...r) => was.call(this, t, f, q, d, g * loud, ...r); this.answer(kind, x, at); delete this.grain;
  }
  answer(kind, x, at) {
    const R = () => this.rnd(), bell = () => at + 0.42 * (R() + R() + R() - 1.5), p = () => x + 0.3 * (R() - 0.5);
    if (kind === 0) { for (let i = 0; i < 34; i++) this.grain(0, 2600 + 4200 * R(), 1.2, 0.02 + 0.03 * R(), 0.055 * (0.3 + R()), x + R() - 0.6, bell() * 1.0, 0, 0.008); for (let i = 0; i < 4; i++) this.grain(0, 130 + 50 * R(), 1.4, 0.07, 0.26 - 0.04 * i, x - 0.4, at - 0.2 + 0.19 * i, 0, 0.02); } // leaves, and the curtain
    if (kind === 1) for (let i = 0; i < 13; i++) { const f = D[(R() * 5) | 0] * [4, 4, 8][(R() * 3) | 0], t = bell(), q = p(); this.grain(1, f, 1, 0.55, 0.03, q, t, 0, 0.004); this.grain(1, f * 2.756, 1, 0.14, 0.012, q, t); } // light: glass
    if (kind === 2) for (let i = 0; i < 46; i++) { const t = i / 46; this.grain(0, 900 * Math.pow(6.5, t) * (0.94 + 0.12 * R()), 9, 0.008, 0.085 * Math.sin(Math.PI * t), x - 0.2 + 0.4 * t, at - 0.35 + 0.7 * t); } // a thumb along a comb
    if (kind === 3) for (let i = 0; i < 22; i++) { const f = D[(R() * 5) | 0] * (R() < 0.4 ? 4 : 2), t = bell(), q = p(), g = 0.055 * (0.3 + 0.7 * R()); for (const [h, k, d] of [[1, 1, 0.3], [2.71, 0.55, 0.16], [5.15, 0.3, 0.08]]) this.grain(1, f * h, 1, d, g * k, q, t); } // small steel triangles
    if (kind === 4) for (let i = 0; i < 120; i++) this.grain(0, 4200 + 7000 * R(), 2, 0.0025, 0.11 * (0.2 + R()), x + 0.7 * (R() - 0.5), at + 0.6 * (R() + R() - 1)); // sand
    if (kind === 5) for (let i = 0; i < 9; i++) { const t = at - 0.4 + i * 0.095 + 0.03 * R(); this.grain(0, 1900 + 1500 * R(), 1.5, 0.028, 0.16 * (0.5 + 0.5 * R()), p(), t, 0, 0.012); } // a pen, writing fast
    if (kind === 6) for (let i = 0; i < 17; i++) this.key(p(), at - 0.4 + 0.052 * i + 0.012 * R(), 0.12 * (0.5 + 0.5 * R())); // keys
  }
  svf(i, x, w, d) { const s = this.f[i]; s[0] += w * s[1]; const h = x - s[0] - d * s[1]; s[1] += w * h; return s[1]; }
  process(L, Rr) {
    const { s, p, sr, f } = this, N = L.length, k = 1 - Math.exp(-N / (sr * 0.02)), W = (hz) => Math.min(0.9, 2 * Math.sin((Math.PI * hz) / sr)); for (const n of ['speed', 'tension', 'pan', 'gust', 'depth', 'flap']) s[n] += (p[n] - s[n]) * (n === 'depth' ? k * 0.1 : k); s.kind = p.kind; const m = STUFF[s.kind];
    for (let i = this.later.length; i--; ) if (this.later[i][0] <= this.n + N) { const [, ...g] = this.later[i]; this.later[i] = this.later[this.later.length - 1]; this.later.pop(); this.grain(g[0], g[1], g[2], g[3], g[4], g[5], 0, g[6], g[7]); }
    const take = Math.min(this.due, Math.max(1, (this.due * N) / (sr * 0.022))); this.due -= take; let c = take / m.per; while (c > 0) { if (this.rnd() < c) this.crack(s.kind, s.pan); c--; }
    const t = this.n / sr, sp = Math.min(3, s.speed), outside = Math.max(0, 1 - s.depth / 4.5), rip = s.kind === 6 ? 1 : 0, live = Math.min(1, sp * 0.8) * (0.35 + 0.65 * s.tension), air = m.air * 0.6 * live, hz = (55 + 95 * sp) * (0.85 + 0.4 * s.tension);
    const swellA = 0.5 + 0.5 * Math.sin(t * TAU / 8.3), swellB = 0.5 + 0.5 * Math.sin(t * TAU / 11.9 + 2), pa = (Math.max(-1, Math.min(1, s.pan)) + 1) * Math.PI / 4, pl = Math.cos(pa) * 1.2, pr = Math.sin(pa) * 1.2, g = s.gust, sweep = Math.min(1, Math.max(0, p.age / 2.4 || 0)), wl = 1 - 0.55 * sweep, wr = 0.45 + 0.55 * sweep, wHiss = W(m.hiss + m.up * sp + 900 * s.tension), wWind = W(330 + 620 * g), wWhis = W(720 + 260 * g + 40 * Math.sin(t * 5)), wSea = W(300 + 420 * swellA), wSea2 = W(260 + 500 * swellB), wFoam = W(3000), wFlap = W(170 + 160 * sp), wRip = W(1500 + 500 * sp), wRip2 = W(420);
    for (let i = 0; i < N; i++) {
      const a = this.rnd() * 2 - 1, b = this.rnd() * 2 - 1; this.brown[0] = this.brown[0] * 0.985 + a * 0.12; this.brown[1] = this.brown[1] * 0.985 + b * 0.12; let l = 0, r = 0;
      // sea, far below the window
      const sea = outside * 0.05; l += sea * ((0.35 + 0.65 * swellA) * this.svf(0, this.brown[0], wSea, 1.3) * 1.5 + 0.09 * swellA * swellA * this.svf(1, a, wFoam, 1.4)); r += sea * ((0.35 + 0.65 * swellB) * this.svf(2, this.brown[1], wSea2, 1.3) * 1.5 + 0.09 * swellB * swellB * this.svf(3, b, wFoam, 1.4));
      // the wind itself
      if (g > 0.003) { const w1 = this.svf(4, this.brown[0], wWind, 0.7) * 0.42 * g * g, w2 = this.svf(5, a, wWhis, 0.07) * 0.012 * g * g; l += (w1 + w2) * wl; r += (this.svf(6, this.brown[1], wWind, 0.7) * 0.42 * g * g + w2) * wr; }
      // the sheet: glue hissing at the peel line, and the slow push of a big surface through air
      if (live > 0.002) { const h = this.svf(7, a, wHiss, 0.9) * air * (0.65 + 0.35 * this.brown[1]), fl = this.svf(8, this.brown[0], wFlap, 0.9) * 0.3 * live; let x = h + fl;
        if (rip) { this.slip += (hz / sr) * (1 + 0.5 * b); if (this.slip >= 1) { this.slip -= 1; this.slipEnv = 1; this.slipAmp = 0.35 + 0.65 * this.rnd(); } this.slipEnv *= 1 - (hz * 5.5) / sr; const e = b * this.slipEnv * this.slipAmp * live; x += this.svf(9, e, wRip, 0.6) * 0.62 + this.svf(10, e, wRip2, 0.5) * 0.5; }
        l += x * pl; r += x * pr; }
      this.noise[0] = l; this.noise[1] = r; L[i] = l; Rr[i] = r;
    }
    for (const v of this.v) { if (!v.on) continue; let { e, lo, bp, ph, a, step } = v; const { type, w, damp, dec, g: gg, l, r, at, bend } = v;
      for (let i = 0; i < N; i++) { let x; if (type) { ph += step; step *= bend; x = Math.sin(ph); } else { lo += w * bp; const h = this.rnd() * 2 - 1 - lo - damp * bp; bp += w * h; x = bp * damp; } if (a < 1) a = Math.min(1, a + at); x *= e * gg * a; e *= dec; L[i] += x * l; Rr[i] += x * r; }
      v.e = e; v.lo = lo; v.bp = bp; v.ph = ph % TAU; v.a = a; v.step = step; if (e < 0.0004) v.on = 0; }
    // A stone room for the picture; the further down, the less room there is, until text has none at all
    const wet = 0.3 * Math.max(0, 1 - s.depth / 6), fb = 0.80, fd = this.fdn, o = new Float64Array(8);
    const target = this.alive ? 1 : 0, rise = 1 - Math.exp(-1 / (sr * 0.5)), cut = 1 - Math.exp(-1 / (sr * 0.012));
    for (let i = 0; i < N; i++) {
      let sum = 0; for (let j = 0; j < 8; j++) { const d = fd[j]; d.lp += (d.b[d.i] - d.lp) * 0.42; o[j] = d.lp; sum += d.lp; } sum *= 0.25; const inn = (L[i] + Rr[i]) * 0.35; let wl2 = 0, wr2 = 0;
      for (let j = 0; j < 8; j++) { const d = fd[j]; d.b[d.i] = (o[j] - sum) * fb + (j & 1 ? inn : -inn); if (++d.i === d.b.length) d.i = 0; if (j & 1) wl2 += o[j]; else wr2 += o[j]; }
      this.level += (target - this.level) * rise; if (this.mute) this.gain -= this.gain * cut; const q = this.level * this.gain * 1.25; let l = (L[i] + wl2 * wet) * q, r = (Rr[i] + wr2 * wet) * q;
      const dc = this.dc; dc[0] = l - dc[1] + 0.993 * dc[0]; dc[1] = l; l = dc[0]; dc[2] = r - dc[3] + 0.993 * dc[2]; dc[3] = r; r = dc[2];
      // look-ahead limiter
      const [bl, br] = this.look, now = this.li, peak = Math.max(Math.abs(l), Math.abs(r)); bl[now] = l; br[now] = r; const want = peak > 0.64 ? 0.64 / peak : 1; if (want < (this.hold ?? 1)) { this.hold = want; this.keep = 220; } else if (--this.keep < 0) this.hold = Math.min(1, (this.hold ?? 1) + 0.00006); this.lim = (this.lim ?? 1) + ((this.hold ?? 1) - (this.lim ?? 1)) * 0.035; this.li = (now + 1) & 255; const y = (now + 256 - 200) & 255; l = bl[y] * this.lim; r = br[y] * this.lim;
      L[i] = Math.abs(l) > 0.7 ? Math.sign(l) * (0.7 + 0.08 * Math.tanh((Math.abs(l) - 0.7) / 0.08)) : l; Rr[i] = Math.abs(r) > 0.7 ? Math.sign(r) * (0.7 + 0.08 * Math.tanh((Math.abs(r) - 0.7) / 0.08)) : r;
    }
    if (this.mute && this.gain < 1e-4) { L.fill(0); Rr.fill(0); this.gain = 0; for (const v of this.v) v.on = 0; for (const d of fd) { d.b.fill(0); d.lp = 0; } for (const q of f) q[0] = q[1] = 0; this.look[0].fill(0); this.look[1].fill(0); this.dc.fill(0); }
    this.n += N;
  }
}
if (typeof registerProcessor !== 'undefined') registerProcessor('peel', class extends AudioWorkletProcessor {
  constructor() { super(); this.y = new Synth(sampleRate); this.port.onmessage = ({ data: [n, a] }) => (n === 'set' ? this.y.set(a) : this.y.event(n, a)); }
  process(_, [out]) { this.y.process(out[0], out[1] || new Float32Array(out[0].length)); return true; }
});
