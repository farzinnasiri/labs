// All the sound, as one signal chain with no dependencies: ninety-six throats, feet, fire, wind, stone and weather.
// Runs in an AudioWorklet, and in Node for measuring and for rendering the clip in sync.
const TAU = 6.283185307, clamp = (x, a, b) => (x < a ? a : x > b ? b : x), mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const VOW = { // formant frequencies of an average man, and how loud each one is
  a: [730, 1090, 2440, 3400, 1, 0.62, 0.22, 0.12], o: [500, 860, 2410, 3300, 1, 0.42, 0.09, 0.06], u: [320, 800, 2240, 3200, 1, 0.22, 0.04, 0.03],
  e: [530, 1840, 2480, 3500, 1, 0.45, 0.30, 0.12], i: [280, 2250, 2950, 3600, 1, 0.28, 0.26, 0.12], m: [240, 1050, 2150, 3000, 1, 0.07, 0.025, 0.01],
};
const TALK = ['a', 'e', 'o', 'i', 'u', 'a', 'e', 'o'];
// Four parts and a tune for each god. The arrow is stark, the hand is warm, the hourglass only hums.
const HYMN = [
  { beat: 1.42, vow: 'aaoaaaoa', parts: [[38, 57, 62, 69], [36, 55, 64, 67], [43, 55, 62, 70], [38, 57, 62, 69], [41, 57, 65, 72], [36, 55, 64, 72], [43, 58, 62, 70], [45, 57, 61, 69]], tune: [69, 67, 67, 64, 67, 70, 69, 0, 72, 69, 67, 64, 62, 67, 64, 61] },
  { beat: 1.62, vow: 'ooaoouao', parts: [[41, 57, 60, 65], [38, 57, 62, 65], [46, 58, 62, 65], [41, 57, 60, 69], [43, 58, 62, 67], [36, 55, 64, 70], [41, 60, 65, 69], [46, 58, 65, 74]], tune: [65, 67, 69, 0, 70, 69, 65, 60, 62, 67, 67, 64, 65, 0, 65, 62] },
  { beat: 3.1, vow: 'mmmmmmmm', parts: [[38, 45, 57, 62], [38, 45, 58, 62], [38, 45, 57, 64], [38, 45, 55, 62], [38, 45, 57, 62], [38, 46, 58, 65], [38, 45, 57, 64], [38, 45, 57, 62]], tune: [62, 0, 62, 0, 64, 62, 0, 0, 62, 0, 65, 0, 64, 0, 62, 0] },
];

export class Engine {
  constructor(sr, seed = 5) {
    this.sr = sr; let s = seed; this.R = () => { s = (Math.imul(s, 1664525) + 1013904223) | 0; return (s >>> 0) / 4294967296; };
    this.p = { talk: 0, hymn: 0, creed: 0, run: 0, fear: 0, rage: 0, gift: 0, move: 0, fire: 0, wind: 0.4, near: 0, pan: 0, held: 0, gain: 1 }; this.q = { ...this.p };
    this.t = 0; this.beat = 0; this.choir = 0; this.duck = 1; this.N = 96; this.k = 0; const N = this.N, f = (n = N) => new Float64Array(n), R = this.R;
    Object.assign(this, { ph: f(), f0: f().fill(140), ft: f().fill(140), amp: f(), at: f(), eff: f(), br: f(), vib: f(), y1: f(N * 4), y2: f(N * 4), a1: f(N * 4), a2: f(N * 4), g: f(N * 4), F: f(N * 4), G: f(N * 4), tilt: f(), pl: f(), pr: f(), snd: f(), size: f(), mode: new Uint8Array(N), next: f(), left: f(), base: f(), det: f(), lag: f(), order: f(), scr: f().fill(9), vow: new Array(N).fill('a') });
    for (let i = 0; i < N; i++) {
      const kind = i % 8, man = kind < 4, kid = kind === 7; this.size[i] = (man ? 1 : kid ? 1.36 : 1.17) * (0.96 + R() * 0.08); this.base[i] = man ? 98 + R() * 42 : kid ? 270 + R() * 60 : 185 + R() * 45;
      const pan = i === 0 ? 0 : (R() * 2 - 1) * 0.92, d = i === 0 ? 0.25 : 0.25 + 0.75 * R(); this.pl[i] = Math.cos((pan + 1) * 0.7854) * (1.15 - d * 0.7); this.pr[i] = Math.sin((pan + 1) * 0.7854) * (1.15 - d * 0.7); this.snd[i] = 0.25 + d * 0.6; this.det[i] = (R() + R() - 1) * 13; this.lag[i] = R() * 0.17; this.vib[i] = R() * TAU; this.order[i] = i === 0 ? 0 : (i + R() * 6) / N; this.next[i] = R() * 3; this.setV(i, 'a', 1);
    }
    // Valley: four echoes off the cliffs, then an eight-line diffuse tail that darkens as it goes.
    const L = [1423, 1777, 2137, 2539, 2963, 3461, 3989, 4637]; this.dl = L.map((n) => new Float64Array(Math.round((n * sr) / 44100 * 1.35))); this.di = new Int32Array(8); this.lp = f(8);
    this.pre = new Float64Array(Math.round(sr * 1.3)); this.pi = 0; this.tap = [0.021, 0.19, 0.37, 0.71].map((x) => Math.round(x * sr)); this.el = 0; this.er = 0;
    this.noise = 0; this.pk = f(3); this.w1 = f(2); this.w2 = f(2); this.b1 = f(8); this.b2 = f(8); this.dr = 0; this.boom = []; this.bells = []; this.lo1 = f(4); this.fly = 0; this.dcx = f(2); this.dcy = f(2);
    this.la = Math.round(sr * 0.006); this.lb = [new Float64Array(this.la), new Float64Array(this.la)]; this.li = 0; this.lg = 1; this.hold = 0; this.lt = 1;
  }
  setV(i, v, k) { const V = VOW[v]; for (let j = 0; j < 4; j++) { const o = i * 4 + j; this.F[o] += (V[j] * this.size[i] - this.F[o]) * k; this.G[o] += (V[j + 4] - this.G[o]) * k; } }
  set(m) { Object.assign(this.p, m); }
  event(type, d = {}) {
    const { R, sr } = this;
    if (type === 'hush') this.duckT = 0.02;
    if (type === 'strike') {
      this.duckT = 1; this.duck = 0.02; const v = d.v ?? 1; for (let k = 0; k < 5; k++) this.boom.push({ k: 'crack', t: -k * (0.008 + R() * 0.022), a: v * (k ? 0.34 + R() * 0.3 : 0.9), d: 0.018 + R() * 0.03, p: R() * 1.2 - 0.6 });
      this.boom.push({ k: 'sub', t: 0, a: 0.95 * v, f0: 84, f1: 27, d: 1.5, ph: 0 }); const bumps = []; for (let k = 0; k < 9; k++) bumps.push([0.05 + R() * R() * 5, 0.12 + R() * 0.5, 0.4 + R() * 0.6]); this.boom.push({ k: 'roll', t: 0, a: 0.75 * v, bumps, y: 0, y2: 0 });
      if (d.scream !== 0) for (let i = 1; i < this.N; i++) if (R() < 0.72) this.scr[i] = -(0.16 + R() * 0.75); this.choir = 0;
    }
    if (type === 'gasp') for (let i = 0; i < this.N; i++) this.scr[i] = 100 - (0.02 + R() * 0.5);
    if (type === 'land') { this.boom.push({ k: 'sub', t: 0, a: 0.8, f0: 52, f1: 24, d: 2.4, ph: 0 }); this.boom.push({ k: 'roll', t: 0, a: 0.28, bumps: [[0.1, 0.4, 1], [0.9, 0.7, 0.4]], y: 0, y2: 0 }); }
    if (type === 'fall') this.fly = 2.0;
    if (type === 'stones') for (let k = 0; k < 26; k++) this.boom.push({ k: 'thud', t: -(0.5 + R() * R() * 2.6), a: 0.12 + R() * 0.3, f: 55 + R() * 130, d: 0.12 + R() * 0.2, ph: 0, p: R() * 1.4 - 0.7 });
    if (type === 'thud') this.boom.push({ k: 'thud', t: 0, a: d.v ?? 0.4, f: 70, d: 0.2, ph: 0, p: 0 });
    if (type === 'bell') this.bell(mtof(74 + (d.k || 0)), 0.05, 3.5);
  }
  bell(f, a, d, p = 0) { if (this.bells.length < 15) this.bells.push({ f, a, d, t: 0, x: this.R() * TAU, p }); }

  // Every 64 samples: what is everybody doing?
  control(dt) {
    const { p, q, R, N } = this; this.t += dt; for (const k in p) if (k !== 'creed') q[k] += (p[k] - q[k]) * Math.min(1, dt * (k === 'move' ? 5 : 2.2));
    this.duck += ((this.duckT ?? 1) - this.duck) * Math.min(1, dt * (this.duckT < 0.5 ? 70 : 0.62));
    const H = HYMN[p.creed] || HYMN[0]; this.crowdG = 0.95 - 0.60 * Math.min(1, this.choir * 1.15 + q.rage * 0.55); this.beat += dt / H.beat; const bar = Math.floor(this.beat / 2) % 8, half = Math.floor(this.beat) % 16, inBar = (this.beat / 2) % 1, inHalf = this.beat % 1;
    // A hymn starts with one voice. The others find it.
    this.choir += ((q.hymn > 0.02 ? q.hymn : 0) - this.choir) * Math.min(1, dt * (q.hymn > this.choir ? 0.17 : 0.9));
    const chant = 0.5 + 0.5 * Math.sin(this.t * 3.3), hey = Math.max(0, Math.sin(this.t * 3.3)) ** 3;
    for (let i = 0; i < N; i++) {
      const scr = (this.scr[i] += dt), man = i % 8 < 4; let A = 0, E = 0.3, B = 0.04, vow = this.vow[i], rate = 14, f = this.ft[i], glide = 18, vibA = 0;
      const solo = i === 0 && q.hymn > 0.02;
      if (scr > 0 && scr < 1.9) { // a scream: up fast, down slowly, breaking
        const u = scr / 1.9; A = Math.min(1, scr * 14) * (1 - u) ** 1.6 * 0.62; E = 0.95; B = 0.13; vow = u < 0.5 ? 'a' : 'e'; f = this.base[i] * (man ? 2.5 : 2.2) * (1.25 - u * 0.55) * (1 + 0.05 * Math.sin(this.t * 41 + i)); glide = 30; rate = 20;
      } else if (scr > 100 && scr < 101.1) { const u = scr - 100; A = u < 0.32 ? u * 1.1 : Math.max(0, 0.3 * (1 - (u - 0.32) / 0.75)); E = u < 0.32 ? 0 : 0.35; B = u < 0.32 ? 1 : 0.35; vow = u < 0.32 ? 'a' : 'o'; f = this.base[i] * (1.5 - u * 0.4); }
      else if (i === 1 && q.held > 0.05) { A = 0.5 * q.held; E = 0.8; B = 0.1; vow = 'a'; f = this.base[i] * (2.5 + 0.5 * Math.sin(this.t * 9) + 0.3 * Math.sin(this.t * 23.7)); }
      else if (q.rage > 0.05 && this.order[i] < q.rage * 1.3) { const off = i % 3 === 0; A = (off ? 0.35 * (0.4 + 0.6 * Math.sin(this.t * (5 + (i % 7)) + i) ** 2) : 0.62 * hey) * q.rage; E = 0.95; B = 0.1; vow = off ? TALK[(this.t * 3 + i) & 7] : 'e'; f = this.base[i] * (man ? 1.7 : 1.45) * (off ? 1 + 0.2 * Math.sin(this.t * 3.1 + i * 7) : 0.86 + 0.3 * chant); rate = 25; }
      else if (solo || this.order[i] < this.choir) {
        const part = i % 8 < 2 ? 0 : i % 8 < 4 ? 1 : i % 8 < 6 ? 2 : 3, lag = this.lag[i], n = solo ? H.tune[half] : H.parts[bar][part]; const pos = solo ? inHalf : inBar, len = (solo ? 1 : 2) * H.beat, tt = pos * len - lag;
        if (n && tt > 0) { const a = Math.min(1, tt / (solo ? 0.16 : 0.42)), rel = clamp((len - tt - lag) / 0.3, 0, 1); A = a * (0.55 + 0.45 * rel) * (0.78 + 0.22 * Math.sin(Math.PI * clamp(tt / len, 0, 1))) * (solo ? 0.62 : 0.40 * (0.55 + 0.45 * Math.sin(Math.PI * (((this.beat / 2) % 8) + 0.5) / 8.5) ** 2)); f = mtof(n + (i % 8 === 7 ? 12 : 0)) * 2 ** (this.det[i] / 1200); if (solo && !man) f *= 1; } else A = this.at[i] * 0.94;
        E = 0.34 + 0.32 * this.choir; B = 0.055; vow = H.vow[bar]; glide = 9; rate = 7; vibA = 0.0065 * Math.min(1, Math.max(0, tt - 0.35)); if (solo) f = Math.max(f, 170);
      } else if (this.order[i] < 0.15 + q.talk) { // ordinary talk: syllables that fall, then a breath
        this.next[i] -= dt; if (this.next[i] <= 0) { if (this.left[i] > 0) { this.left[i]--; this.next[i] = 0.09 + R() * 0.15; this.vow[i] = TALK[(R() * 8) | 0]; this.ft[i] = this.base[i] * (0.86 + 0.045 * this.left[i] + R() * 0.16) * (1 + q.fear * 0.5); } else { this.left[i] = 3 + R() * 9; this.next[i] = 0.4 + R() * 2.6; } }
        const u = this.next[i]; A = this.left[i] >= 1 && u < 0.24 ? (u > 0.035 ? 0.24 : 0.02) * Math.min(1, q.talk * 1.6) : 0; f = this.ft[i]; E = 0.22 + q.fear * 0.4; B = 0.07; rate = 22;
      }
      this.at[i] = A; const up = A > this.amp[i]; this.amp[i] += (A - this.amp[i]) * Math.min(1, dt * (up ? 26 : 11)); this.eff[i] += (E - this.eff[i]) * Math.min(1, dt * 9); this.br[i] += (B - this.br[i]) * Math.min(1, dt * 14); this.f0[i] += (f - this.f0[i]) * Math.min(1, dt * glide);
      this.vib[i] += dt * (30 + (i % 5) * 1.7); this.inc = 0; if (this.amp[i] < 0.0006) continue; this.setV(i, vow, Math.min(1, dt * rate));
      this.tilt[i] = this.f0[i] * (1 + vibA * Math.sin(this.vib[i]) + 0.004 * (R() - 0.5)) / this.sr;
      for (let j = 0; j < 4; j++) { const o = i * 4 + j, F = Math.min(this.F[o], this.sr * 0.42), r = Math.exp(-Math.PI * (55 + F * 0.032 + this.br[i] * 120) / this.sr), w = TAU * F / this.sr; this.a1[o] = 2 * r * Math.cos(w); this.a2[o] = -r * r; this.g[o] = (1 - r) * Math.sqrt(1 - 2 * r * Math.cos(2 * w) + r * r) * this.G[o] * (j & 1 ? -1 : 1) * 2.0; }
    }
    if (q.gift > 0.04 && R() < dt * 13 * q.gift) this.bell(mtof([77, 79, 81, 84, 86, 89, 91, 93][(R() * 8) | 0]), 0.012 + R() * 0.02, 1.6 + R() * 2, R() * 1.6 - 0.8);
    if (this.fly > 0) this.fly = Math.max(0, this.fly - dt);
  }

  process(L, Rr, n) {
    const { N, sr, q, R } = this, C = 64;
    for (let s = 0; s < n; s++) {
      if (this.k-- <= 0) { this.control(C / sr); this.k = C - 1; this.live = []; for (let i = 0; i < N; i++) if (this.amp[i] >= 0.0006) this.live.push(i); }
      const wn = R() * 2 - 1; let l = 0, r = 0, send = 0; const cg = this.duck;
      for (const i of this.live) {
        const inc = this.tilt[i]; let p = (this.ph[i] += inc); if (p >= 1) p = this.ph[i] -= 1;
        let saw = 2 * p - 1; if (p < inc) { const u = p / inc; saw -= u + u - u * u - 1; } else if (p > 1 - inc) { const u = (p - 1) / inc; saw -= u * u + u + u + 1; }
        const E = this.eff[i]; this.y0 = this.y0 || new Float64Array(N); const c = 0.05 + E * 0.38; this.y0[i] += (saw - this.y0[i]) * c; const br = this.br[i], x = this.y0[i] * (1 - br) * 0.9 + wn * (br * (0.35 + 0.65 * (p < 0.5 ? 1 : 0.3))) * 0.8; let y = 0;
        for (let j = i * 4, e = j + 4; j < e; j++) { const v = this.g[j] * x + this.a1[j] * this.y1[j] + this.a2[j] * this.y2[j]; this.y2[j] = this.y1[j]; this.y1[j] = v; y += v; }
        y *= this.amp[i] * 0.34 * this.crowdG; l += y * this.pl[i]; r += y * this.pr[i]; send += y * this.snd[i];
      }
      l *= cg; r *= cg; send *= 0.55 * (0.25 + 0.75 * cg);
      // wind, and the air pushed aside by something the size of a hill
      this.pk[0] = 0.997 * this.pk[0] + wn * 0.03; this.pk[1] = 0.96 * this.pk[1] + wn * 0.09; const pink = this.pk[0] + this.pk[1] * 0.4;
      const wf = 0.018 + 0.010 * Math.sin(this.t * 0.37) + 0.006 * Math.sin(this.t * 0.91 + 2); this.w1[0] += (pink - this.w1[0]) * wf; this.w1[1] += (this.w1[0] - this.w1[1]) * wf; const wd = this.w1[1] * q.wind * 0.55;
      const fl = this.fly > 0 ? Math.sin(Math.min(1, (2 - this.fly) / 1.7) * 1.5) * Math.min(1, this.fly * 6) : 0, mv = Math.min(1, q.move) * 0.55 + fl * 1.1, mc = 0.010 + 0.05 * mv * mv; this.w2[0] += (pink - this.w2[0]) * mc; this.w2[1] += (this.w2[0] - this.w2[1]) * mc; this.dr += (38 + 9 * mv) / sr; if (this.dr >= 1e6) this.dr = 0;
      const gd = this.w2[1] * mv * 1.5 + Math.sin(this.dr * TAU) * (0.018 * q.near + 0.09 * mv) + Math.sin(this.dr * 1.4983 * TAU) * (0.010 * q.near + 0.04 * mv);
      // feet, and fire
      let ft = R() < q.run * 170 / sr ? (R() - 0.35) * (0.4 + R()) : 0, fr = R() < q.fire * 26 / sr ? (R() * 2 - 1) * (R() < 0.1 ? 1.6 : 0.5) : 0;
      const v0 = ft + 1.968 * this.b1[0] - 0.9688 * this.b2[0]; this.b2[0] = this.b1[0]; this.b1[0] = v0; const v1 = ft + 1.90 * this.b1[1] - 0.9045 * this.b2[1]; this.b2[1] = this.b1[1]; this.b1[1] = v1; const v2 = fr + 1.28 * this.b1[2] - 0.72 * this.b2[2]; this.b2[2] = this.b1[2]; this.b1[2] = v2;
      const feet = (v0 * 0.0042 + v1 * 0.012) * 1.3, fire = v2 * 0.020 + this.pk[1] * 0.010 * q.fire;
      l += wd + gd + feet + fire; r += this.w1[0] * 0.25 * q.wind * 0.4 + wd * 0.75 + gd + feet * 0.9 + fire * 0.8; send += feet * 0.35 + gd * 0.2;
      for (let b = this.boom.length - 1; b >= 0; b--) {
        const e = this.boom[b]; e.t += 1 / sr; if (e.t < 0) continue; const t = e.t; let y = 0, pn = e.p || 0;
        if (e.k === 'crack') { e.y = (e.y || 0) + (Math.tanh(wn * 2.4) - (e.y || 0)) * 0.42; e.y2 = (e.y2 || 0) + (e.y - (e.y2 || 0)) * 0.42; y = e.y2 * Math.exp(-t / e.d) * e.a * 0.40 * Math.min(1, t * 700); if (t > e.d * 7) this.boom.splice(b, 1); send += y * 0.55; }
        else if (e.k === 'sub') { e.ph += (e.f1 + (e.f0 - e.f1) * Math.exp(-t * 3.4)) / sr; y = Math.tanh(Math.sin(e.ph * TAU) * 1.5) * Math.exp(-t / e.d * 2.4) * e.a * 0.56 * Math.min(1, t * 260); if (t > e.d * 4) this.boom.splice(b, 1); }
        else if (e.k === 'roll') { let en = Math.exp(-t * 1.6) * 0.9 * Math.min(1, t * 60); for (const [c, w, a] of e.bumps) { const u = (t - c) / w; en += a * Math.exp(-u * u) * Math.exp(-t * 0.34); } const c = 0.011 + 0.05 * Math.exp(-t * 2.2); e.y += (pink * 1.5 - e.y) * c; e.y2 += (e.y - e.y2) * c; y = Math.tanh(e.y2 * 3.2) * en * e.a * 0.62; send += y * 0.45; if (t > 9) this.boom.splice(b, 1); }
        else { e.ph += (e.f * (0.6 + 0.4 * Math.exp(-t * 30))) / sr; y = (Math.sin(e.ph * TAU) * 0.8 + wn * 0.25 * Math.exp(-t * 60)) * Math.exp(-t / e.d) * e.a * 0.5 * Math.min(1, t * 900); send += y * 0.3; if (t > e.d * 7) this.boom.splice(b, 1); }
        l += y * (1 - Math.max(0, pn) * 0.7); r += y * (1 + Math.min(0, pn) * 0.7);
      }
      for (let b = this.bells.length - 1; b >= 0; b--) { const e = this.bells[b], t = (e.t += 1 / sr), w = e.f * TAU * t; const y = (Math.sin(w + e.x) * Math.exp(-t / e.d * 3) + 0.30 * Math.sin(w * 2.003) * Math.exp(-t / e.d * 5) + 0.10 * Math.sin(w * 5.41) * Math.exp(-t / e.d * 16)) * e.a * Math.min(1, t * 160); l += y * (1 - Math.max(0, e.p)); r += y * (1 + Math.min(0, e.p)); send += y * 0.9; if (t > e.d * 2.6) this.bells.splice(b, 1); }
      // valley
      const P = this.pre, M = P.length; P[this.pi] = send; const tp = (k) => P[(this.pi - this.tap[k] + M) % M]; const e0 = tp(0), e1 = tp(1), e2 = tp(2), e3 = tp(3); this.pi = (this.pi + 1) % M; this.el += (e1 * 0.5 + e3 * 0.30 - this.el) * 0.22; this.er += (e2 * 0.42 + e3 * 0.16 - this.er) * 0.22;
      let sum = 0; const o = this.fo || (this.fo = new Float64Array(8)); for (let k = 0; k < 8; k++) { const d = this.dl[k]; this.lp[k] += (d[this.di[k]] - this.lp[k]) * 0.36; o[k] = this.lp[k]; sum += o[k]; } sum *= 0.25;
      for (let k = 0; k < 8; k++) { const d = this.dl[k]; d[this.di[k]] = (e0 + this.el * 0.4) * 0.42 + (o[k] - sum) * 0.905; if (++this.di[k] >= d.length) this.di[k] = 0; }
      l += (o[0] + o[2] - o[4] + o[6]) * 0.42 + this.el * 0.5; r += (o[1] - o[3] + o[5] + o[7]) * 0.42 + this.er * 0.5;
      // out: remove DC, soften, then look six milliseconds ahead so that nothing ever clips
      const hx = (x, c) => { const y = x - this.dcx[c] + 0.9965 * this.dcy[c]; this.dcx[c] = x; this.dcy[c] = y; return y; }; l = hx(l, 0) * 1.75 * q.gain; r = hx(r, 1) * 1.75 * q.gain; l = Math.abs(l) > 0.6 ? Math.sign(l) * (0.6 + 0.7 * Math.tanh((Math.abs(l) - 0.6) / 0.7)) : l; r = Math.abs(r) > 0.6 ? Math.sign(r) * (0.6 + 0.7 * Math.tanh((Math.abs(r) - 0.6) / 0.7)) : r;
      const pk = Math.max(Math.abs(l), Math.abs(r)), need = pk > 0.70 ? 0.70 / pk : 1; if (need < this.lt) { this.lt = need; this.hold = this.la * 3; } else if (this.hold > 0) this.hold--; else this.lt += (1 - this.lt) * (6 / sr); this.lg += (this.lt - this.lg) * (this.lt < this.lg ? 0.045 : 0.0005);
      const a = this.lb[0], b = this.lb[1], i = this.li; L[s] = a[i] * this.lg; Rr[s] = b[i] * this.lg; a[i] = l; b[i] = r; this.li = (i + 1) % this.la;
    }
  }
}

if (typeof registerProcessor !== 'undefined') registerProcessor('valley', class extends AudioWorkletProcessor {
  constructor() { super(); this.e = new Engine(sampleRate); this.port.onmessage = ({ data }) => (data[0] === 'set' ? this.e.set(data[1]) : this.e.event(data[0], data[1])); }
  process(_, [o]) { this.e.process(o[0], o[1] || o[0], o[0].length); return true; }
});
