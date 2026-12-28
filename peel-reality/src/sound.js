// Everything heard is synthesised here. Starts on the first grab; the piece works without it.
let ac, out, noise, peel, peelGain, peelFilter, sea;
const VOICE = [[1900, 1.2], [700, 0.8], [4200, 2.2], [1200, 5], [5200, 1], [2600, 0.7], [3100, 1.6]];
export function start() {
  if (ac) { ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC(); out = ac.createDynamicsCompressor(); const master = ac.createGain(); master.gain.value = 0.7; out.connect(master).connect(ac.destination);
  noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const loop = (rate = 1) => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
  peelFilter = ac.createBiquadFilter(); peelFilter.type = 'bandpass'; peelGain = ac.createGain(); peelGain.gain.value = 0; peel = loop(); peel.connect(peelFilter).connect(peelGain).connect(out);
  const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420; sea = ac.createGain(); sea.gain.value = 0; const lfo = ac.createOscillator(), depth = ac.createGain(); lfo.frequency.value = 0.11; depth.gain.value = 0.018; lfo.connect(depth).connect(sea.gain); lfo.start(); loop(0.5).connect(f).connect(sea).connect(out);
}
const tick = (freq, q, gain, len, delay = 0) => { const s = ac.createBufferSource(); s.buffer = noise; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q; const g = ac.createGain(), t = ac.currentTime + delay; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(1e-4, t + len); s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 2.5, len + 0.02); };
export function update(kind, broke, speed, depth) {
  if (!ac) return; const [f, q] = VOICE[kind] || VOICE[0], t = ac.currentTime;
  peelFilter.frequency.setTargetAtTime(f * (0.8 + 0.25 * Math.min(speed, 3)), t, 0.03); peelFilter.Q.setTargetAtTime(q, t, 0.05); peelGain.gain.setTargetAtTime(Math.min(0.2, broke * 0.005) * (0.25 + 1.5 * Math.random() ** 2), t, broke ? 0.006 : 0.04);
  sea.gain.setTargetAtTime(depth < 0 ? 0 : 0.055 * Math.max(0, 1 - depth / 5), t, 0.4);
  // Each frame's broken bonds become a few separate cracks: many small, a few loud
  for (let i = 0; i < Math.min(5, broke / 4); i++) tick(f * (0.6 + Math.random() * 1.6), q * 2.5, 0.12 + 1.1 * Math.random() ** 4, 0.004 + 0.022 * Math.random() ** 2, Math.random() * 0.016);
}
export function snap(kind) { if (!ac) return; const [f] = VOICE[kind]; tick(f * 0.5, 0.8, 0.9, 0.16); tick(160, 1.5, 0.9, 0.12); }
export function silence() { if (ac) { sea.gain.cancelScheduledValues(0); sea.gain.setTargetAtTime(0, ac.currentTime, 0.05); peelGain.gain.setTargetAtTime(0, ac.currentTime, 0.02); setTimeout(() => ac.state === 'running' && ac.suspend(), 600); } }
export function bloom() { if (!ac) return; ac.resume(); const t = ac.currentTime; [110, 165, 220, 277.2, 330, 440, 554.4].forEach((f, i) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = f; g.gain.setValueAtTime(0, t + i * 0.42); g.gain.linearRampToValueAtTime(0.06, t + i * 0.42 + 0.3); g.gain.exponentialRampToValueAtTime(1e-4, t + 6.5); o.connect(g).connect(out); o.start(t + i * 0.42); o.stop(t + 6.6); }); }
