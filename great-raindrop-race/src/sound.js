// Inside a closed car in the rain. Two loops from tools/sound.py carry the rain and the road; what the car does in the picture is made here, and follows it.
const LOOPS = { cabin: 34, road: 38 }, LEVEL = 0.62;
const noise = (c, sec, f) => { const b = c.createBuffer(2, sec * c.sampleRate, c.sampleRate); for (let k = 0; k < 2; k++) f(b.getChannelData(k)); return b; };

export class Sound {
  constructor() { this.muted = false; this.click = 0; this.rattle = 2; this.pass = 9; }
  start() {
    if (this.c) { if (this.c.state === 'suspended' && !document.hidden) this.c.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; this.build(new C({ latencyHint: 'interactive' }));
  }
  gain(v, to) { const g = this.c.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }
  filter(type, f, q = 0.7, to) { const n = this.c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; if (to) n.connect(to); return n; }
  loop(buffer, to, from = 0, to_ = 0, at = 0) { const s = this.c.createBufferSource(); s.buffer = buffer; s.loop = true; if (to_) { s.loopStart = from; s.loopEnd = to_; } s.connect(to); s.start(0, at); return s; }
  async build(c) {
    this.c = c; const limit = c.createDynamicsCompressor(); limit.threshold.value = -14; limit.ratio.value = 12; limit.attack.value = 0.003; limit.release.value = 0.25; this.end = limit; this.main = this.gain(0, this.filter('highpass', 32, 0.6, limit)); limit.connect(c.destination); this.main.gain.setTargetAtTime(this.muted ? 0 : LEVEL, c.currentTime, 0.7);
    const pink = noise(c, 6, (a) => { let x = 0, y = 0, z = 0; for (let i = 0; i < a.length; i++) { const w = Math.random() * 2 - 1; x = 0.997 * x + w * 0.03; y = 0.96 * y + w * 0.11; z = 0.6 * z + w * 0.3; a[i] = (x + y + z) * 0.35; } const n = c.sampleRate / 2; for (let i = 0; i < n; i++) { const k = i / n, j = a.length - n + i; a[j] = a[j] * Math.sqrt(1 - k) + a[i] * Math.sqrt(k); } });
    this.pink = pink; const P = [0.5, 6];
    // rain on the roof and the glass, heard from inside
    this.rainG = this.gain(0, this.main); this.rainF = this.filter('lowpass', 5200, 0.5, this.rainG); this.roadG = this.gain(0, this.main); this.roadF = this.filter('lowpass', 2600, 0.5, this.roadG);
    // tyres on a wet street, the body of the car, and the engine in front of it
    this.hissG = this.gain(0, this.main); this.hissF = this.filter('bandpass', 700, 0.5, this.hissG); this.loop(pink, this.hissF, ...P); this.lowG = this.gain(0, this.main); this.lowF = this.filter('lowpass', 95, 0.9, this.lowG); this.loop(pink, this.lowF, ...P, 2);
    this.motorG = this.gain(0, this.main); const mf = this.filter('lowpass', 150, 0.8, this.motorG); this.motor = [[1, 0.5], [2, 0.28], [3, 0.12], [1.5, 0.1]].map(([k, a]) => { const o = c.createOscillator(); o.type = k === 1 ? 'triangle' : 'sine'; o.frequency.value = 27 * k; o.connect(this.gain(a, mf)); o.start(); return [o, k]; });
    // under a bridge everything comes back from the walls
    const ir = noise(c, 1.3, (a) => { for (let i = 0; i < a.length; i++) a[i] = (Math.random() * 2 - 1) * Math.exp(-i / c.sampleRate * 4.5) * 0.5; }); this.hall = c.createConvolver(); this.hall.buffer = ir; this.hallG = this.gain(0, this.main); this.hall.connect(this.filter('lowpass', 900, 0.5, this.hallG)); this.hissF.connect(this.hall); this.lowF.connect(this.hall);
    const load = async (n) => c.decodeAudioData(await (await fetch(`sound/${n}.m4a`)).arrayBuffer());
    for (const [n, to] of [['cabin', this.rainF], ['road', this.roadF]]) load(n).then((b) => this.loop(b, to, 0.2, 0.2 + LOOPS[n], 0.2 + Math.random() * 20)).catch(() => {}); load('pass').then((b) => (this.passing = b)).catch(() => {});
  }
  mute(m) { this.muted = m; if (this.c) this.main.gain.setTargetAtTime(m ? 0 : LEVEL, this.c.currentTime, 0.12); }
  pause(h) { if (this.c) h ? this.c.suspend() : this.c.resume(); }
  stream() { if (!this.c) return null; if (!this.out) { this.out = this.c.createMediaStreamDestination(); this.end.connect(this.out); } return this.out.stream; }
  set(p, v, t = 0.25) { p.setTargetAtTime(v, this.c.currentTime, t); }
  tick({ dt, speed, rain, bridge, ride }) {
    if (!this.c || !this.main) return; const v = Math.min(1, speed / 12), r = Math.min(1.6, Math.sqrt(rain)) * (1 - 0.93 * bridge);
    this.set(this.rainG.gain, 0.95 * r, 0.12); this.set(this.rainF.frequency, 3600 + 1600 * r, 0.2); this.set(this.roadG.gain, (0.10 + 0.55 * v) * (1 - 0.5 * bridge), 0.4);
    this.set(this.hissG.gain, 0.34 * v ** 1.3 * (1 + 0.5 * bridge)); this.set(this.hissF.frequency, 420 + 620 * v); this.set(this.lowG.gain, 0.10 + 0.38 * v); this.set(this.hallG.gain, 0.9 * bridge, 0.08);
    const f = 25 + ((speed * 3.1) % 14) + (speed > 0.3 ? 5 : 0); for (const [o, k] of this.motor) this.set(o.frequency, f * k, 0.3); this.set(this.motorG.gain, 0.07 + 0.04 * v);
    // the indicator, while the car waits to turn
    if (speed < 1.2 && ((ride > 13 && ride < 25) || ride > 82)) { this.click -= dt; if (this.click < 0) { this.click += 0.36; this.tock = !this.tock; this.tap(this.tock ? 1900 : 1450, 0.030, 0.006, -0.25, this.tock ? 320 : 250); } }
    if ((this.rattle -= dt * (0.15 + v)) < 0) { this.rattle = 0.6 + 3 * Math.random(); const n = 1 + (Math.random() * 4 | 0), p = Math.random() - 0.5; for (let i = 0; i < n; i++) this.tap(700 + 900 * Math.random(), 0.016 + 0.014 * Math.random(), 0.008, p, 180, i * (0.03 + 0.04 * Math.random())); }
    if ((this.pass -= dt) < 0) { this.pass = 11 + 14 * Math.random(); this.go(0.35); }
  }
  // one small dry knock: a click through a resonance, and a little body
  tap(f, a, tau, pan, low, late = 0) { const c = this.c, t = c.currentTime + 0.01 + late, p = c.createStereoPanner(); p.pan.value = pan; p.connect(this.main); const s = c.createBufferSource(); s.buffer = this.pink; const g = this.gain(0, p), b = this.filter('bandpass', f, 3.5, g); s.connect(b); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a * 9, t + 0.0012); g.gain.setTargetAtTime(0, t + 0.002, tau); s.start(t, Math.random() * 4, 0.15); const o = c.createOscillator(), h = this.gain(0, p); o.frequency.value = low; o.connect(h); h.gain.setValueAtTime(0, t); h.gain.linearRampToValueAtTime(a * 0.9, t + 0.002); h.gain.setTargetAtTime(0, t + 0.004, tau * 2); o.start(t); o.stop(t + 0.2); }
  go(a) { if (!this.passing) return; const c = this.c, s = c.createBufferSource(), p = c.createStereoPanner(), t = c.currentTime, g = this.gain(a, p), side = Math.random() < 0.5 ? 1 : -1; s.buffer = this.passing; s.playbackRate.value = 0.9 + 0.3 * Math.random(); p.pan.setValueAtTime(-0.7 * side, t); p.pan.linearRampToValueAtTime(0.7 * side, t + 12); s.connect(g); p.connect(this.main); s.start(); }
  splash() { if (!this.c || !this.pink) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), g = this.gain(0, this.main), f = this.filter('lowpass', 500, 0.6, g); s.buffer = this.pink; s.connect(f); f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(3400, t + 0.16); f.frequency.exponentialRampToValueAtTime(600, t + 1.3); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.85, t + 0.12); g.gain.setTargetAtTime(0, t + 0.2, 0.3); s.start(t, 1, 2.5); this.go(0.9); }
  rub(mm) { if (!this.c || !this.pink || this.c.currentTime < (this.rubbed || 0)) return; this.rubbed = this.c.currentTime + 0.05; const t = this.c.currentTime, s = this.c.createBufferSource(), g = this.gain(0, this.main), f = this.filter('bandpass', 900 + 90 * Math.min(8, mm), 1.6, g); s.buffer = this.pink; s.connect(f); g.gain.linearRampToValueAtTime(Math.min(0.16, 0.03 * mm), t + 0.03); g.gain.setTargetAtTime(0, t + 0.05, 0.04); s.start(t, Math.random() * 4, 0.3); }
  knock(x) { if (this.c && this.main) this.tap(480, 0.09, 0.014, Math.max(-0.8, Math.min(0.8, x * 1.4)), 140); }
}
