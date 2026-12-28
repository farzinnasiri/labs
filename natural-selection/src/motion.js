// Continuous motion for everything that is drawn. The simulation decides ten times a second; what is seen in between is
// interpolated, and every change passes through a critically damped spring, so nothing can jump or reverse in one frame.
// The spring is solved exactly, which makes the result independent of how evenly the frames arrive.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t, ease = (dt, k) => 1 - Math.exp(-dt * k);
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const TAU = Math.PI * 2; export const wrap = (a) => a - Math.round(a / TAU) * TAU;

export class Spring {
  constructor(x = 0) { this.x = x; this.v = 0; }
  set(x) { this.x = x; this.v = 0; return x; }
  // `time` is roughly how long it takes to catch up; `top` limits the speed.
  to(target, time, dt, top = Infinity) {
    const w = 2 / Math.max(1e-3, time), e = Math.exp(-w * dt); let d = this.x - target; const far = top * time; if (d > far) d = far; else if (d < -far) d = -far;
    const goal = this.x - d, t = (this.v + w * d) * dt; this.v = (this.v - w * t) * e; this.x = goal + (d + t) * e; return this.x;
  }
  turn(target, time, dt, top) { return this.to(this.x + wrap(target - this.x), time, dt, top); }
}

// Small wobble in frame times is noise and is evened out, with the difference paid back later. A frame that really took
// longer is taken at its word: the picture was on screen that long, so everything has to move that far.
export class Clock {
  constructor() { this.h = []; this.debt = 0; }
  tick(raw) { if (raw > 0.25 || raw <= 0) return 1 / 60; const H = this.h; H.push(raw); if (H.length > 9) H.shift(); const m = [...H].sort((a, b) => a - b)[H.length >> 1]; if (Math.abs(raw - m) > 0.003) return Math.min(0.1, raw); this.debt += raw - m; const pay = this.debt * 0.1; this.debt -= pay; return m + pay; }
}

// Feet that stay where they are put. A foot leaves the ground only when its body has moved on, and only while its
// neighbours are standing.
export function walk(b, dt, home, n, legLen, scale, vx, vz) {
  const F = b.feet ||= []; const speed = Math.hypot(vx, vz), reach = Math.max(0.05, Math.min(legLen * 0.42 + 0.06 * scale, (b.p.half * b.grow * 1.5) / Math.max(1, n - 0.4))), T = clamp(reach * 1.1 / Math.max(speed, 0.2), 0.11, 0.34);
  for (let l = 0; l < n * 2; l++) { const f = F[l] ||= { x: NaN, z: 0, t: 1, ax: 0, az: 0, T: 0.2 }; const [hx, hz] = home(l);
    if (!(Math.abs(f.x - hx) + Math.abs(f.z - hz) < legLen * 2.6 + scale)) { const o = ((l * 0.37 + (l & 1) * 0.5) % 1 - 0.5) * reach * Math.min(1, speed); f.x = hx + (speed > 0.05 ? vx / speed * o : 0); f.z = hz + (speed > 0.05 ? vz / speed * o : 0); f.t = 1; f.lift = 0; continue; }
    const lead = f.T * 0.5 + 0.55 * reach / Math.max(speed, 0.4), tx = hx + vx * lead * 0.8, tz = hz + vz * lead * 0.8;
    if (f.t < 1) { f.t = Math.min(1, f.t + dt / f.T); const k = f.t * f.t * (3 - 2 * f.t); f.x = f.ax + (tx - f.ax) * k; f.z = f.az + (tz - f.az) * k; f.lift = Math.sin(Math.PI * f.t) * Math.min(0.22 * legLen, 0.10 * legLen + 0.12 * Math.hypot(tx - f.ax, tz - f.az)); }
    else { f.lift = 0; const off = Math.hypot(f.x - hx, f.z - hz), busy = (i) => i >= 0 && i < n * 2 && F[i] && F[i].t < 1; if (off > reach * 0.62 && (off > reach * 1.5 || !(busy(l ^ 1) || busy(l - 2) || busy(l + 2)))) { f.t = 0; f.ax = f.x; f.az = f.z; f.T = T; } } }
  return F;
}
