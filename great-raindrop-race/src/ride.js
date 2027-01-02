// The street behind the glass: one film, its two halves one above the other, and how fast the car was going in it.
import data from './ride.json' with { type: 'json' };
const { rate, speed, length } = data, N = speed.length;
export const LENGTH = length;
export const wrap = (t) => ((t % length) + length) % length;
export const speedAt = (t) => { const x = wrap(t) * rate, i = Math.floor(x), f = x - i; return speed[i % N] * (1 - f) + speed[(i + 1) % N] * f; };
const way = [0]; for (let i = 0; i < N; i++) way.push(way[i] + speed[i] / rate);
export const wayAt = (t) => { const x = wrap(t) * rate, i = Math.floor(x), f = x - i; return way[i] * (1 - f) + way[Math.min(N, i + 1)] * f; };
// where somebody big passes close by, and where the road goes under a bridge
export const SPRAY = [0.9, 15.2, 33.4, 55.0], BRIDGE = [76.2, 79.0];
const ramp = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export const bridgeAt = (t) => { t = wrap(t); return ramp(BRIDGE[0] - 0.35, BRIDGE[0] + 0.15, t) * (1 - ramp(BRIDGE[1] - 0.15, BRIDGE[1] + 0.35, t)); };

export class Ride {
  constructor(start) { this.start = start; this.playing = false; const v = (this.v = document.createElement('video')); v.muted = true; v.playsInline = true; v.loop = true; v.preload = 'auto'; v.setAttribute('playsinline', ''); }
  async still() { const i = new Image(); i.src = 'still.jpg'; await i.decode(); return i; }
  async load(onProgress) {
    // the whole film at once: Safari will not play one from a server that cannot answer for a part of it
    const r = await fetch('ride.mp4'); if (!r.ok) throw new Error('film ' + r.status); this.v.src = URL.createObjectURL(await r.blob());
    await new Promise((ok, no) => { this.v.onloadeddata = ok; this.v.onerror = () => no(new Error('film')); this.v.load(); }); await this.seek(this.start);
  }
  seek(t) { return new Promise((ok) => { const v = this.v, done = () => { v.removeEventListener('seeked', done); ok(); }; v.addEventListener('seeked', done); v.currentTime = Math.min(length - 0.02, wrap(t)) + 0.001; }); }
  async play() { try { await this.v.play(); this.playing = true; } catch { this.playing = false; } return this.playing; }
  // the water keeps the time, the film follows
  follow(t) { const v = this.v; if (v.paused || v.seeking) return; let e = wrap(t) - v.currentTime; if (e > length / 2) e -= length; if (e < -length / 2) e += length; if (Math.abs(e) > 0.5) v.currentTime = wrap(t); else { const r = 1 + Math.max(-0.08, Math.min(0.08, Math.abs(e) < 0.03 ? 0 : e * 0.5)); if (Math.abs(v.playbackRate - r) > 0.01) v.playbackRate = r; } }
}
