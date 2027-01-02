// Rain, and nothing else. A loop of it on the roof and the glass (tools/sound.py), and a knock for every drop you can see land.
const LOOP = [0.2, 34.2], LEVEL = 0.8;
export class Sound {
  constructor() { this.muted = false; this.last = 0; }
  start() { if (this.c) { if (this.c.state === 'suspended' && !document.hidden) this.c.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (C) this.build(new C({ latencyHint: 'interactive' })); }
  gain(v, to) { const g = this.c.createGain(); g.gain.value = v; g.connect(to); return g; }
  filter(type, f, q, to) { const n = this.c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n; }
  async build(c) {
    this.c = c; const limit = c.createDynamicsCompressor(); limit.threshold.value = -10; limit.ratio.value = 12; limit.attack.value = 0.003; limit.release.value = 0.2; limit.connect(c.destination); this.end = limit; this.main = this.gain(0, limit); this.main.gain.setTargetAtTime(this.muted ? 0 : LEVEL, c.currentTime, 0.5);
    this.rainG = this.gain(0, this.main); this.rainF = this.filter('lowpass', 7500, 0.4, this.rainG);
    const n = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.white = n;
    try { const b = await c.decodeAudioData(await (await fetch('sound/rain.m4a')).arrayBuffer()), s = c.createBufferSource(); s.buffer = b; s.loop = true; [s.loopStart, s.loopEnd] = LOOP; s.connect(this.rainF); s.start(0, LOOP[0] + Math.random() * 30); } catch {}
  }
  mute(m) { this.muted = m; if (this.c) this.main.gain.setTargetAtTime(m ? 0 : LEVEL, this.c.currentTime, 0.1); }
  pause(h) { if (this.c) h ? this.c.suspend() : this.c.resume(); }
  stream() { if (!this.c) return null; if (!this.out) { this.out = this.c.createMediaStreamDestination(); this.end.connect(this.out); } return this.out.stream; }
  tick({ rain, hits, width, hand }) {
    if (!this.c || !this.white) return; const t = this.c.currentTime; this.rainG.gain.setTargetAtTime(Math.min(1.5, Math.sqrt(rain)), t, 0.15); this.rainF.frequency.setTargetAtTime(rain < 0.3 ? 1800 : 7500, t, 0.15);
    let n = 0; for (const h of hits) if (h.r > 0.75 && n < 4 && Math.abs(h.x) < width / 2) { n++; this.tap(h, width); }
    const v = Math.hypot(hand.vx, hand.vy); if (hand.touching && v > 25 && t > this.last) { this.last = t + 0.045; this.rub(Math.min(1, v / 500)); }
  }
  // the bigger the drop, the lower and the louder
  tap({ x, r }, width) { const c = this.c, t = c.currentTime + 0.005 + Math.random() * 0.016, p = c.createStereoPanner(), a = Math.min(0.11, 0.030 * r * r) * (0.6 + 0.8 * Math.random()), f = (900 / r) * (0.8 + 0.5 * Math.random()); p.pan.value = Math.max(-0.8, Math.min(0.8, (x / width) * 1.5)); p.connect(this.main); const o = c.createOscillator(), g = this.gain(0, p); o.frequency.setValueAtTime(f * 1.15, t); o.frequency.exponentialRampToValueAtTime(f * 0.8, t + 0.03); o.connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + 0.0006); g.gain.setTargetAtTime(0, t + 0.001, 0.007 + 0.004 * r); o.start(t); o.stop(t + 0.12); const s = c.createBufferSource(), e = this.gain(0, p); s.buffer = this.white; s.connect(this.filter('bandpass', 3200, 0.7, e)); e.gain.setValueAtTime(a * 1.6, t); e.gain.setTargetAtTime(0, t + 0.0005, 0.0018); s.start(t, Math.random() * 0.9, 0.03); }
  // skin on wet glass
  rub(k) { const c = this.c, t = c.currentTime, g = this.gain(0, this.main), s = c.createBufferSource(); s.buffer = this.white; s.connect(this.filter('bandpass', 420 + 700 * k, 1.4, g)); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.10 * k, t + 0.035); g.gain.setTargetAtTime(0, t + 0.045, 0.03); s.start(t, Math.random() * 0.8, 0.2); }
}
