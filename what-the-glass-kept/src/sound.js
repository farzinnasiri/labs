// Everything heard is synthesised here. It only starts after the first press.
const hz = (n) => 220 * 2 ** (n / 12);
export class Sound {
  start() {
    if (this.c) { if (this.c.state === 'suspended') this.c.resume(); return; }
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const c = (this.c = new C()); this.out = c.createGain(); this.out.gain.value = 0.55; const lim = c.createDynamicsCompressor(); this.out.connect(lim).connect(c.destination);
    const n = c.sampleRate * 3.6, b = c.createBuffer(2, n, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let lp = 0; for (let i = 0; i < n; i++) { const a = 0.6 * (1 - i / n) ** 1.5 + 0.12; lp += ((Math.random() * 2 - 1) - lp) * a; d[i] = lp * (1 - i / n) ** 3; } }
    this.rev = c.createConvolver(); this.rev.buffer = b; const rg = c.createGain(); rg.gain.value = 0.9; this.rev.connect(rg).connect(this.out);
    const m = c.sampleRate * 4, w = c.createBuffer(1, m, c.sampleRate), d = w.getChannelData(0); let p = 0; for (let i = 0; i < m; i++) { p = 0.985 * p + (Math.random() * 2 - 1) * 0.09; d[i] = p; } for (let i = 0; i < 4000; i++) d[i] = d[i] * i / 4000 + d[m - 4000 + i] * (1 - i / 4000); this.nb = w;
    this.air = this.noise(260, 0.5); this.air.g.gain.setTargetAtTime(0.10, c.currentTime, 2); this.rub = this.noise(1500, 0.8); this.amb = this.noise(500, 0.4); this.k = 0; this.next = 0;
  }
  noise(f, q) { const c = this.c, s = c.createBufferSource(); s.buffer = this.nb; s.loop = true; const l = c.createBiquadFilter(); l.type = 'bandpass'; l.frequency.value = f; l.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(l).connect(g).connect(this.out); s.start(0, Math.random() * 3); return { g, l }; }
  pause(h) { if (this.c) h ? this.c.suspend() : this.c.resume(); }
  bed() {}
  key(k) { this.k = k; }
  wipe(v = 1) { if (!this.c) return; const t = this.c.currentTime; this.rub.g.gain.cancelScheduledValues(t); this.rub.g.gain.setTargetAtTime(0.16 * v, t, 0.03); this.rub.g.gain.setTargetAtTime(0, t + 0.09, 0.08); }
  note(n, v = 0.4, when = 0) { if (!this.c) return; const c = this.c, t = c.currentTime + when, f = hz(n + 12); for (const [m, a, d] of (this.pluck ? [[1, 1, 0.9], [2.003, 0.5, 0.5], [3.01, 0.32, 0.32], [4.02, 0.16, 0.2]] : [[1, 1, 2.8], [2.0, 0.28, 1.6], [3.01, 0.12, 0.8], [5.4, 0.05, 0.25]])) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * m; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * a * 0.16, t + 0.006); g.gain.exponentialRampToValueAtTime(1e-4, t + d); o.connect(g); g.connect(this.out); g.connect(this.rev); o.start(t); o.stop(t + d + 0.05); } }
  blow() { if (!this.c) return; const t = this.c.currentTime, n = this.noise(700, 0.6); n.g.gain.setTargetAtTime(0.5, t, 0.08); n.g.gain.setTargetAtTime(0, t + 0.35, 0.18); this.air.g.gain.setTargetAtTime(0.02, t, 0.4); }
  open(p, thing) {
    this.pluck = thing === 'ukulele';
    if (!this.c) return; const c = this.c, t = c.currentTime; this.k = p.key; this.amb.l.frequency.value = p.amb === 'sea' ? 420 : p.amb === 'birds' ? 900 : 300; this.ambK = p.amb; this.on = true; this.t0 = t;
    this.pad = c.createGain(); this.pad.gain.value = 0; this.pad.gain.setTargetAtTime(0.085, t + 0.8, 2.6); const l = c.createBiquadFilter(); l.type = 'lowpass'; l.frequency.setValueAtTime(260, t); l.frequency.setTargetAtTime(1500, t + 1, 4); this.pad.connect(l); l.connect(this.out); l.connect(this.rev);
    this.os = []; for (const n of [-24, -12, -5, 2, 4, 11]) for (const dt of [-5, 4]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = hz(n + p.key); o.detune.value = dt + Math.random() * 3; const g = c.createGain(); g.gain.value = n < -11 ? 0.5 : 0.3; o.connect(g).connect(this.pad); o.start(); this.os.push(o); }
    // A small tune that never quite comes home: it stops on the second, not the first.
    const M = [[2.6, 11], [3.4, 9], [4.2, 7], [5.8, 4], [7.4, 7], [8.2, 9], [9.0, 14], [11.4, 12], [12.2, 11], [13.0, 7], [14.6, 9], [17.0, 11], [17.8, 9], [18.6, 7], [20.2, 4], [21.8, 2], [23.4, 4], [24.2, 7], [25.8, 2]]; M.forEach(([a, n], i) => this.note(p.key + n, 0.42 - i * 0.008, a)); }
  turn() { if (!this.c || !this.pad) return; const t = this.c.currentTime; this.pad.gain.cancelScheduledValues(t); this.pad.gain.setTargetAtTime(0, t + 5, 1.4); this.os.forEach((o) => o.stop(t + 14)); this.on = false; this.air.g.gain.setTargetAtTime(0.09, t + 8, 2); }
  tick(L) { if (!this.c || !this.amb) return; const t = this.c.currentTime; const w = this.ambK === 'sea' ? 0.5 + 0.5 * Math.sin(t * 0.7) ** 3 : 0.6 + 0.3 * Math.sin(t * 0.37); this.amb.g.gain.setTargetAtTime(L.sun * w * (this.ambK === 'birds' ? 0.05 : 0.22), t, 0.4); }
}
