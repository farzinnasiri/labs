// All sound is synthesized here. Two places exist: the bedroom (dry, small speaker) and inside the glass (huge, wet).
const P = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24, 27];
// The phrase everybody knows, from Francisco Tárrega's Gran Vals (1902): [semitones from A5, eighths]
const TUNE = [[7, 1], [5, 1], [-3, 2], [-1, 2], [4, 1], [2, 1], [-7, 2], [-5, 2], [2, 1], [0, 1], [-8, 2], [-5, 2], [0, 4], [null, 3]];
const RATE = 48000, ROOMS = {};
// the echoes take a moment to work out, so it happens while the page loads and not on the first key press
const echo = (len, dec, lp) => { const k = RATE * len | 0, r = new AudioBuffer({ length: k, numberOfChannels: 2, sampleRate: RATE }); for (let ch = 0; ch < 2; ch++) { const a = r.getChannelData(ch); let y = 0, e = 1; const f = Math.exp(-dec / RATE); for (let i = 0; i < k; i++) { e *= f; y += (Math.random() * 2 - 1 - y) * (lp * e + .05); a[i] = y * e * Math.min(1, i / 300); } } return r; };
export const tuneRooms = () => { ROOMS.room ??= echo(.5, 11, .5); ROOMS.glass ??= echo(3.6, 1.7, .75); };
export class Sound {
  on = true; depth = 0;
  start() {
    if (this.c) { this.c.resume(); return; } const c = this.c = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive', sampleRate: RATE });
    this.master = c.createGain(); this.master.gain.value = this.on ? .9 : 0; const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 9; lim.attack.value = .003; lim.release.value = .18; this.master.connect(lim).connect(c.destination);
    const n = c.sampleRate * 2, b = this.noise = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    tuneRooms(); const ir = b => { const v = c.createConvolver(); v.buffer = b; return v; }; this.room = c.createGain(); const rr = ir(ROOMS.room), rg = c.createGain(); rg.gain.value = .5; this.roomLP = c.createBiquadFilter(); this.roomLP.type = 'lowpass'; this.roomLP.frequency.value = 18000; this.room.connect(this.roomLP).connect(this.master); this.roomLP.connect(rr).connect(rg).connect(this.master);
    this.glass = c.createGain(); this.glass.gain.value = 0; const gr = ir(ROOMS.glass), gg = c.createGain(); gg.gain.value = .9; this.glass.connect(this.master); this.glass.connect(gr).connect(gg).connect(this.master);
    this.ambience(); this.clock = setInterval(() => this.tick(), 60);
  }
  get t() { return this.c.currentTime; }
  mute(v) { this.on = !v; if (this.c) this.master.gain.setTargetAtTime(v ? 0 : .9, this.t, .03); }
  env(g, t, a, peak, d) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(1e-4, t + a + d); }
  osc(type, f, t, d, peak, out, { a = .002, to, det = 0 } = {}) { const o = this.c.createOscillator(), g = this.c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d); o.detune.value = det; this.env(g, t, a, peak, d); o.connect(g).connect(out); o.start(t); o.stop(t + a + d + .05); return g; }
  hiss(t, d, peak, out, { type = 'bandpass', f = 2000, to, q = 1, a = .001 } = {}) { const s = this.c.createBufferSource(), b = this.c.createBiquadFilter(), g = this.c.createGain(); s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + d); b.Q.value = q; this.env(g, t, a, peak, d); s.connect(b).connect(g).connect(out); s.start(t, Math.random()); s.stop(t + a + d + .05); }
  // inside/outside crossfade; 0 is the bedroom, 1 is under the glass
  setDepth(d) { if (!this.c || Math.abs(d - this.depth) < .004) return; this.depth = d; const t = this.t; this.roomLP.frequency.setTargetAtTime(18000 * Math.pow(.016, d), t, .05); this.room.gain.setTargetAtTime(1 - .35 * d, t, .05); this.glass.gain.setTargetAtTime(d, t, .05); this.hum.gain.setTargetAtTime(.05 * d, t, .1); }
  ambience() {
    const c = this.c, air = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); air.buffer = this.noise; air.loop = true; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = .03; air.connect(f).connect(g).connect(this.room); air.start();
    this.hum = c.createGain(); this.hum.gain.value = 0; for (const [fr, a] of [[55, .5], [110.4, .35], [164.6, .16], [220.9, .1], [659.6, .018], [988, .010]]) { const o = c.createOscillator(), q = c.createGain(), l = c.createOscillator(), m = c.createGain(); o.frequency.value = fr; q.gain.value = a; l.frequency.value = .05 + Math.random() * .13; m.gain.value = a * .6; l.connect(m).connect(q.gain); o.connect(q).connect(this.hum); o.start(); l.start(); } const gr = c.createConvolver(); this.hum.connect(this.master);
    this.next = this.t + .3; this.bird = this.t + 1; this.sec = 0;
  }
  // room life: a wall clock, birds by day, crickets by night
  tick() {
    const t = this.t; if (document.hidden) return; if (t > this.next - .1) { const a = this.next; this.hiss(a, .018, this.sec++ & 1 ? .16 : .22, this.room, { f: this.sec & 1 ? 3100 : 2500, q: 5 }); this.osc('sine', this.sec & 1 ? 1900 : 1550, a, .02, .012, this.room); this.next = Math.max(a + 1, t); }
    if (t > this.bird) { const n = this.late; if (n > 1.5) { for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) this.osc('sine', 4300 + 40 * k, t + .05 + i * .075, .035, .006, this.room); this.bird = t + .9 + Math.random() * .6; } else { const f = 2500 + Math.random() * 1700, k = 2 + Math.random() * 5 | 0; for (let i = 0; i < k; i++) { const a = t + .05 + i * (.09 + Math.random() * .05); this.osc('sine', f * (1 + Math.random() * .35), a, .07, .010 * (1 - .5 * (n || 0)), this.room, { to: f * (.75 + Math.random() * .6), a: .012 }); } this.bird = t + 1.5 + Math.random() * (4 + (n || 0) * 5); } }
    if (this.ringing && t > this.rt - .12) this.ring();
  }
  key(down, big) { if (!this.c) return; const t = this.t; this.hiss(t, down ? .022 : .014, down ? 2.8 : 1.1, this.room, { f: down ? 1500 : 2600, q: 1.1 }); this.osc('sine', down ? (big ? 150 : 185) : 260, t, .045, down ? .8 : .22, this.room, { to: 80 }); if (down) this.hiss(t + .012, .012, 1.5, this.room, { f: 4200, q: 2 }); }
  beep(f = 1480, d = .05, g = .045) { if (!this.c) return; this.speaker(f, this.t, d, g); }
  speaker(f, t, d, g, out = this.room) { const c = this.c, o = c.createOscillator(), h = c.createBiquadFilter(), b = c.createBiquadFilter(), v = c.createGain(); o.type = 'square'; o.frequency.value = f; h.type = 'highpass'; h.frequency.value = 900; b.type = 'peaking'; b.frequency.value = 2900; b.gain.value = 9; b.Q.value = 1.6; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(g, t + .004); v.gain.setValueAtTime(g, t + d - .008); v.gain.linearRampToValueAtTime(0, t + d); o.connect(h).connect(b).connect(v).connect(out); o.start(t); o.stop(t + d + .02); }
  lift() { if (this.c) { this.hiss(this.t, .09, .07, this.room, { f: 900, q: .8, a: .02 }); } }
  land() { if (!this.c) return; const t = this.t; this.osc('sine', 130, t, .11, .8, this.room, { to: 62 }); this.hiss(t, .03, 1.3, this.room, { f: 1100, q: .8 }); this.hiss(t + .045, .02, .5, this.room, { f: 1900, q: 1.5 }); }
  dive(out) {
    if (!this.c) return; const t = this.t, d = out ? .85 : 2.1; this.hiss(t, d, out ? .9 : .30, this.master, { f: out ? 2400 : 160, to: out ? 130 : 3600, q: .7, a: out ? .02 : d * .72 }); this.osc('sine', out ? 190 : 42, t, d, .34, this.master, { to: out ? 36 : 170, a: out ? .02 : d * .6 });
    if (!out) { const k = t + d * .80; this.osc('sine', 70, k, 1.5, .75, this.master, { to: 31 }); this.hiss(k, .5, .22, this.glass, { type: 'highpass', f: 3800 }); for (let i = 0; i < 9; i++) this.osc('sine', 880 * 2 ** (P[i % 12] / 12) * (1 + Math.random() * .002), k + .02 + i * .035, 1.6, .045, this.glass); }
  }
  step(i) { if (!this.c) return; const t = this.t, f = 330 * 2 ** (P[[0, 3, 1, 4, 2, 5, 3, 1][i % 8]] / 12); if (this.depth > .3) { this.osc('sine', f, t, .18, .13, this.glass); this.osc('sine', f * 2.76, t, .05, .025, this.glass); this.hiss(t, .012, .05, this.glass, { f: 5200, q: 2 }); } }
  eat(n) { if (!this.c) return; const t = this.t; this.speaker(1560 + n * 70, t, .05, .035 * (1 - this.depth * .7)); this.speaker(2080 + n * 90, t + .055, .07, .035 * (1 - this.depth * .7)); const g = this.glass; for (let i = 0; i < 5; i++) { const f = 440 * 2 ** (P[(n + i * 2) % 12] / 12); this.osc('sine', f, t + i * .048, 1.3 - i * .1, .12, g); this.osc('sine', f * 2.76, t + i * .048, .5, .03, g); this.osc('sine', f * 5.4, t + i * .048, .2, .012, g); } this.osc('sine', 120, t, .35, .45, g, { to: 48 }); }
  raise() { if (!this.c) return; const t = this.t; this.osc('sine', 48, t, .9, .9, this.glass, { to: 92, a: .05 }); this.hiss(t, .5, .22, this.glass, { f: 240, to: 1500, q: .8, a: .12 }); for (let i = 0; i < 7; i++) { this.osc('triangle', 130 * 2 ** (P[i % 12] / 12), t + i * .045, .4, .12, this.glass); this.hiss(t + i * .045, .02, .3, this.glass, { f: 900 + i * 160, q: 1.4 }); } }
  bump() { if (!this.c) return; const t = this.t; this.osc('sine', 110, t, .28, .95, this.glass, { to: 40 }); this.shards(8, .09); this.speaker(240, t, .09, .04 * (1 - this.depth * .7)); }
  shards(n = 10, g = .07) { if (!this.c) return; const t = this.t; for (let i = 0; i < n; i++) { const f = 1700 + Math.random() * 5200, a = t + Math.random() * .22; this.osc('sine', f, a, .10 + Math.random() * .35, g * (.3 + Math.random() * .7) * .95, this.glass); } this.hiss(t, .09, g * 1.6, this.glass, { type: 'highpass', f: 4200 }); }
  smash(n) { if (!this.c) return; const t = this.t; this.shards(Math.min(16, 5 + n), .085); this.osc('triangle', 196 * 2 ** (P[(this.sm = ((this.sm ?? 0) + 1) % 11)] / 12), t, .7, .26, this.glass); this.osc('sine', 95, t, .22, .8, this.glass, { to: 45 }); this.speaker(1900, t, .02, .03 * (1 - this.depth)); }
  tap(f = 520) { if (!this.c) return; const t = this.t; this.osc('sine', f, t, .25, .15, this.glass); this.osc('sine', f * 2.7, t, .09, .05, this.glass); this.hiss(t, .01, .08, this.glass, { f: 3000, q: 1 }); this.speaker(f * 2, t, .02, .025 * (1 - this.depth)); }
  // the call, heard from inside: the same tune, slowed until the phone is the size of a cathedral
  giant() { if (!this.c) return; const t = this.t; let a = t + .05; for (const [s, l] of TUNE.slice(0, 4)) { if (s !== null) { const f = 165 * 2 ** (s / 12); for (const [m, g] of [[1, .22], [2, .11], [3, .06], [.5, .16]]) this.osc(m === .5 ? 'sine' : 'square', f * m, a, l * .22 + .25, g * .55, this.glass, { a: .01, det: Math.random() * 8 }); } a += l * .27; } this.quake(1.7); }
  quake(d) { const c = this.c, t = this.t, o = c.createOscillator(), g = c.createGain(), m = c.createOscillator(), k = c.createGain(); o.type = 'sawtooth'; o.frequency.value = 38; m.type = 'square'; m.frequency.value = 13; k.gain.value = .22; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.36, t + .3); g.gain.setValueAtTime(.36, t + d); g.gain.linearRampToValueAtTime(0, t + d + .3); m.connect(k).connect(g.gain); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 190; o.connect(lp).connect(g).connect(this.glass); o.start(t); m.start(t); o.stop(t + d + .4); m.stop(t + d + .4); }
  startRing(who) { if (!this.c) return; this.ringing = true; this.who = who; this.rt = this.t + .05; }
  stopRing() { this.ringing = false; }
  ring() { let a = this.rt; const s0 = .142, up = this.who === 'Dad' ? -5 : 0; for (const [s, l] of TUNE) { if (s !== null) this.speaker(880 * 2 ** ((s + up) / 12), a, l * s0 * .92, .085); a += l * s0; } this.buzz(this.rt, 1.1); this.buzz(this.rt + 1.9, 1.1); this.rt = a; }
  buzz(t, d) { const c = this.c, o = c.createOscillator(), b = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(120, t); o.frequency.linearRampToValueAtTime(162, t + .08); b.type = 'lowpass'; b.frequency.value = 700; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.30, t + .05); g.gain.setValueAtTime(.30, t + d); g.gain.linearRampToValueAtTime(0, t + d + .07); o.connect(b).connect(g).connect(this.room); o.start(t); o.stop(t + d + .1); for (let i = 0; i < d * 27; i++) this.hiss(t + i / 27 + Math.random() * .006, .012, .10 + Math.random() * .09, this.room, { f: 700 + Math.random() * 900, q: 1.6 }); (this.buzzes ??= []).push([t, t + d]); if (this.buzzes.length > 4) this.buzzes.shift(); }
  // refused: two short falling notes
  decline() { if (!this.c) return; const t = this.t; this.speaker(980, t, .09, .05); this.speaker(620, t + .11, .16, .05); }
  get shaking() { return this.ringing && !!this.buzzes?.some(([a, b]) => this.t > a && this.t < b); }
  // Mom, the way a small loudspeaker in the hand gives her back
  mom() {
    if (!this.c || !MOM.buffer) return false; const c = this.c, s = c.createBufferSource(), F = (type, f, q, g = 0) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; }, sh = c.createWaveShaper(), g = c.createGain(), cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 1.8); sh.curve = cv; g.gain.value = .8;
    s.buffer = MOM.buffer; [F('highpass', 330, .8), F('peaking', 1900, .9, 5), sh, F('lowpass', 4200, .7), g, this.room].reduce((a, b) => a.connect(b), s); s.start(this.t); this.hiss(this.t, MOM.length, .012, this.room, { f: 2400, q: .5, a: .05 }); return true;
  }
  // a parent heard through a tiny earpiece. syllables: [vowel, semitones, length]
  voice(syl, base) {
    if (!this.c) return 0; const c = this.c, V = { i: [300, 2300, 3000], I: [400, 1950, 2550], e: [560, 1800, 2500], a: [780, 1250, 2550], A: [680, 1100, 2500], o: [500, 880, 2450], u: [340, 900, 2250], '@': [500, 1450, 2450] }; let t = this.t + .12; const t0 = t;
    const src = c.createOscillator(), out = c.createGain(), hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), sh = c.createWaveShaper(); src.type = 'sawtooth'; const cv = new Float32Array(257); for (let i = 0; i < 257; i++) cv[i] = Math.tanh((i / 128 - 1) * 2.6); sh.curve = cv; hp.type = 'highpass'; hp.frequency.value = 420; hp.Q.value = .9; lp.type = 'lowpass'; lp.frequency.value = 3100; const amp = c.createGain(); amp.gain.value = 0;
    const fm = [0, 1, 2].map(k => { const b = c.createBiquadFilter(), g = c.createGain(); b.type = 'bandpass'; b.Q.value = [6, 11, 13][k]; g.gain.value = [1, .7, .35][k]; src.connect(b).connect(g).connect(amp); return b; }); amp.connect(sh).connect(hp).connect(lp).connect(out).connect(this.room); out.gain.value = .30;
    const vib = c.createOscillator(), vg = c.createGain(); vib.frequency.value = 5.3; vg.gain.value = base * .012; vib.connect(vg).connect(src.frequency); vib.start(t); src.frequency.setValueAtTime(base, t);
    for (const [v, s, l, stop] of syl) { if (v) { const f = V[v]; fm.forEach((b, k) => b.frequency.setTargetAtTime(f[k] * (base < 160 ? .88 : 1.06), t, .022)); src.frequency.setTargetAtTime(base * 2 ** (s / 12), t, .035); amp.gain.setTargetAtTime(.9, t, .012); amp.gain.setTargetAtTime(stop ? 0 : .3, t + l * .78, .018); if (stop) this.hiss(t + l * .86, .022, .03, this.room, { f: 2600, q: 1 }); } else amp.gain.setTargetAtTime(0, t, .02); t += l; }
    amp.gain.setTargetAtTime(0, t, .03); src.start(t0); src.stop(t + .3); vib.stop(t + .3); return t - this.t;
  }
}
// her real line: when each part starts, in seconds
export const MOM = { buffer: null, length: 4.65, dinner: .85, okay: 2.86 };
export const loadMom = async p => { try { MOM.buffer = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await p); MOM.length = MOM.buffer.duration; } catch { /* the built-in voice speaks instead */ } };
// "Dinner's ready! Come down now." / "Right. Now." as vowels and melody
export const LINES = {
  Mom: { syl: [['I', 7, .15], ['@', 2, .16], ['e', 9, .2, 1], ['i', 4, .36], [0, 0, .28], ['A', 2, .16], ['a', 6, .24], [0, 0, .05], ['a', 3, .2], ['u', -2, .32]], base: 205 },
  Dad: { syl: [['a', 0, .24, 1], [0, 0, .25], ['a', -2, .2], ['u', -5, .34], [0, 0, .2], ['i', 1, .12], ['@', 0, .1], ['o', -3, .4]], base: 104 } };
