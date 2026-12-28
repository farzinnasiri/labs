// Everything synthesised. Starts on the first press, never needed to understand what is happening.
export class Sound {
  start() {
    if (this.ac) return;
    const ac = (this.ac = new AudioContext()), out = (this.out = ac.createGain()), comp = ac.createDynamicsCompressor();
    out.gain.value = 0.42; out.connect(comp).connect(ac.destination);
    const len = ac.sampleRate * 3, buf = (this.buf = ac.createBuffer(1, len, ac.sampleRate)), d = buf.getChannelData(0); let b = 0;
    for (let i = 0; i < len; i++) { b = b * 0.985 + (Math.random() * 2 - 1) * 0.06; d[i] = b * 2 + (Math.random() * 2 - 1) * 0.12; }
    const ir = ac.createBuffer(2, ac.sampleRate * 3.2, ac.sampleRate); for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * (1 - i / q.length) ** 3.2; }
    this.rev = ac.createConvolver(); this.rev.buffer = ir; const rg = ac.createGain(); rg.gain.value = 0.45; this.rev.connect(rg).connect(out);
    this.wind = this.noise('lowpass', 420, 0.5, 0.05); this.crowd = this.noise('bandpass', 620, 1.4, 0);
    const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 0.13; lg.gain.value = 180; l.connect(lg).connect(this.crowd.f.frequency); l.start();
    this.choir = [110, 164.8, 220, 277.2, 329.6].map((f, i) => { const g = ac.createGain(); g.gain.value = 0; for (const dt of [-5, 4]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = dt + i; const v = ac.createBiquadFilter(); v.type = 'bandpass'; v.frequency.value = 640 + i * 70; v.Q.value = 2.2; o.connect(v).connect(g); o.start(); } g.connect(this.rev); g.connect(out); return g; });
  }
  noise(type, f, q, g) { const { ac } = this, s = ac.createBufferSource(); s.buffer = this.buf; s.loop = true; const fl = ac.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gn = ac.createGain(); gn.gain.value = g; s.connect(fl).connect(gn).connect(this.out); s.start(); return { f: fl, g: gn }; }
  update(near, rite, fear) { if (!this.ac) return; const t = this.ac.currentTime; this.crowd.g.gain.setTargetAtTime(Math.min(0.5, near * 0.0045), t, 0.4); this.crowd.f.Q.setTargetAtTime(1.2 + fear * 3, t, 0.5); this.choir.forEach((g, i) => g.gain.setTargetAtTime(rite * (0.05 - i * 0.006), t, 1.4)); }
  hit(type, f0, f1, dur, gain, q = 0.7) { if (!this.ac) return; const { ac } = this, t = ac.currentTime, s = ac.createBufferSource(); s.buffer = this.buf; const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); const g = ac.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); s.connect(f).connect(g); g.connect(this.out); g.connect(this.rev); s.start(t, Math.random() * 1.5); s.stop(t + dur); }
  tone(f, dur, gain, type = 'sine', to = f) { if (!this.ac) return; const { ac } = this, t = ac.currentTime, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(g); g.connect(this.out); g.connect(this.rev); o.start(t); o.stop(t + dur); }
  thunder() { this.hit('highpass', 2600, 700, 0.16, 1.1); this.hit('lowpass', 900, 45, 3.6, 2.6); this.tone(62, 1.1, 0.8, 'sine', 28); }
  bell(k = 0) { for (const [m, g] of [[1, 0.16], [2.76, 0.07], [5.4, 0.035]]) this.tone(330 * 2 ** (k / 12) * m, 3.5, g); }
  yelp(up = 1) { this.tone(720 + Math.random() * 260, 0.35, 0.09, 'triangle', up > 0 ? 1350 : 380); }
  roar() { this.hit('bandpass', 420, 760, 4.5, 1.5, 1.6); this.hit('bandpass', 900, 600, 3.8, 0.8, 2.2); }
  thud() { this.hit('lowpass', 300, 50, 0.5, 1.3); }
}
