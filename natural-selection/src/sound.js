// Everything heard is synthesised here. Nothing plays before the first touch.
export class Sound {
  // The audio engine is made while loading, suspended and silent: making it on the first touch would freeze the picture.
  constructor() { try { this.idle = new AudioContext(); this.idle.suspend(); } catch {} const d = this.raw = new Float32Array(48000 * 4); let b = 0; for (let i = 0; i < d.length; i++) { b = (b + 0.03 * (Math.random() * 2 - 1)) / 1.03; d[i] = b * 9; } } // made while loading, not on the first touch
  start() {
    if (this.ctx || !(globalThis.AudioContext)) return; const x = this.ctx = this.idle || new AudioContext(); x.resume(); const out = this.out = x.createGain(); out.gain.value = 0; out.gain.linearRampToValueAtTime(this.off ? 0 : 0.55, x.currentTime + 2);
    const lim = x.createDynamicsCompressor(); out.connect(lim).connect(x.destination);
    const buf = this.noise = x.createBuffer(1, this.raw.length, 48000); buf.copyToChannel(this.raw, 0);
    const bed = (type, f, q) => { const s = x.createBufferSource(), fl = x.createBiquadFilter(), g = x.createGain(); s.buffer = buf; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; s.connect(fl).connect(g).connect(out); s.start(0, Math.random() * 3); return { fl, g }; };
    this.wind = bed('bandpass', 420, 0.8); this.sea = bed('lowpass', 520, 0.3); this.rush = bed('bandpass', 180, 2.5);
    this.pad = x.createGain(); this.pad.gain.value = 0; this.pad.connect(out); this.osc = [55, 82.5, 110.3, 165.4].map((f, i) => { const o = x.createOscillator(), g = x.createGain(); o.type = i < 2 ? 'triangle' : 'sine'; o.frequency.value = f; g.gain.value = 0.16 / (i + 1); o.connect(g).connect(this.pad); o.start(); return { o, f }; });
  }
  mute() { this.off = !this.off; this.out?.gain.setTargetAtTime(this.off ? 0 : 0.55, this.ctx.currentTime, 0.1); }
  env(node, peak, t, a, d) { node.gain.setValueAtTime(0.0001, t); node.gain.exponentialRampToValueAtTime(peak, t + a); node.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  // A voice from the body: pitch from mass, resonance from neck length.
  call(p) { const x = this.ctx; if (!x) return; const t = x.currentTime + 0.05, o = x.createOscillator(), l = x.createOscillator(), lg = x.createGain(), f = x.createBiquadFilter(), g = x.createGain(), f0 = 430 / (p.mass ** 0.36); o.type = 'sawtooth'; o.frequency.setValueAtTime(f0 * 0.85, t); o.frequency.linearRampToValueAtTime(f0 * 1.25, t + 0.18); o.frequency.exponentialRampToValueAtTime(f0 * 0.7, t + 0.85); l.frequency.value = 17; lg.gain.value = f0 * 0.03; l.connect(lg).connect(o.frequency); f.type = 'bandpass'; f.frequency.value = 900 / (0.6 + p.neck * 0.5); f.Q.value = 2.2; this.env(g, 0.28, t, 0.09, 0.9); o.connect(f).connect(g).connect(this.out); o.start(t); l.start(t); o.stop(t + 1.2); l.stop(t + 1.2); }
  burst(peak, a, d, from, to) { const x = this.ctx; if (!x) return; const t = x.currentTime, s = x.createBufferSource(), f = x.createBiquadFilter(), g = x.createGain(); s.buffer = this.noise; s.loop = true; f.type = 'lowpass'; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + a + d); this.env(g, peak, t, a, d); s.connect(f).connect(g).connect(this.out); s.start(t); s.stop(t + a + d + 0.1); }
  fall() { this.burst(0.6, 1.1, 0.2, 200, 3800); }
  boom() { this.burst(2.6, 0.02, 4.5, 1400, 50); const x = this.ctx; if (!x) return; const o = x.createOscillator(), g = x.createGain(), t = x.currentTime; o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(24, t + 2.5); this.env(g, 1.2, t, 0.01, 3); o.connect(g).connect(this.out); o.start(t); o.stop(t + 3.2); }
  update(dt, app, chop) {
    const x = this.ctx; if (!x) return; const e = app.world.env, t = x.currentTime, s = (p, v) => p.setTargetAtTime(v, t, 0.25); const cold = Math.max(0, (8 - e.temp) / 25);
    s(this.wind.g.gain, 0.05 + 0.13 * cold + 0.03 * Math.sin(app.time * 0.37)); s(this.wind.fl.frequency, 380 + 260 * cold + 90 * Math.sin(app.time * 0.23)); s(this.sea.g.gain, Math.max(0.01, 0.07 + e.sea * 0.012 + 0.03 * Math.sin(app.time * 0.55)) + chop * 0.6); s(this.sea.fl.frequency, 480 + chop * 900);
    s(this.rush.g.gain, app.deep * 0.16); s(this.pad.gain, app.deep * 0.6); for (const { o, f } of this.osc) s(o.frequency, f * (0.75 + 0.25 * app.deep) * (1.12 - 0.12 * e.gravity));
  }
}
