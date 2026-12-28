// Finds a moving hand as movement, nothing more: no face, no skeleton, no model of a person. The camera picture is reduced to 80 by 60 grey
// points; where many neighbouring points change quickly, something is being waved, and that place is wiped.
const W = 80, H = 60, N = W * H, LIMIT = 0.24;
export class Hand {
  constructor() { this.g = new Float32Array(N); this.p = new Float32Array(N); this.e = new Float32Array(N); this.q = new Float32Array(N); this.h = new Float32Array(N); this.v = new Float32Array(N); this.mark = new Int32Array(N); this.stack = new Int32Array(N); this.reset(); }
  reset() { this.n = 0; this.on = 0; this.px = this.py = null; this.level = 0.4; this.hold = 0; this.p.fill(0); this.e.fill(0); this.h.fill(0); this.age = 0; this.flow = 0; }
  // d: 80 by 60 points, four bytes each, top row first. Returns null, or { x, y, s } in the camera picture (0..1, y down) with s the size of what moves
  look(d, dt) {
    const { g, p, e } = this; let m = 0; for (let i = 0; i < N; i++) { g[i] = (d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11) / 255; m += g[i]; } m /= N; const dm = m - (this.last ?? m); this.last = m; this.level += (m - this.level) * Math.min(1, dt * 1.5);
    const q0 = this.q; if (this.n++ < 3) { p.set(g); q0.set(g); return null; }
    // change against a short memory, measured relative to how bright the room is, and with a change of the light as a whole taken out
    const k = 0.35 + this.level; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; let a = 0; for (const o of [0, 1, -1, W, -W]) a += g[i + o] - p[i + o] - dm; a = Math.abs(a) / 5 / k; e[i] += (a - e[i]) * 0.75; } for (let i = 0; i < N; i++) p[i] += (g[i] - p[i]) * 0.55;
    // what keeps moving in one place (a fan, a screen, a curtain) becomes part of the room: each point learns how much of the time it moves
    this.age += dt; const learn = this.age < 2, hb = this.h, a1 = Math.min(1, dt / (learn ? 1.2 : 7)); for (let i = 0; i < N; i++) { const busy = e[i] > 0.030 ? 1 : 0; hb[i] += (busy - hb[i]) * a1; const u = Math.min(1, Math.max(0, (hb[i] - 0.42) / 0.22)); this.v[i] = e[i] * (1 - u); }
    if (learn) return null;
    // the largest connected patch of change
    this.mark.fill(0); const v = this.v; let best = null, all = 0; const T = 0.040; for (let s = 0; s < N; s++) { if (this.mark[s] || v[s] < T) continue; let q = 0, n = 0, it = 0, gr = 0, sx = 0, sy = 0, sw = 0, sxx = 0; this.stack[q++] = s; this.mark[s] = 1; while (q) { const i = this.stack[--q], x = i % W, y = (i / W) | 0, w = Math.min(0.25, v[i]); n++; if (x > 0 && y > 0 && x < W - 1 && y < H - 1) { it += Math.max(0, Math.abs(g[i] - q0[i] - dm) - 0.006); gr += (Math.abs(g[i + 1] - g[i - 1]) + Math.abs(g[i + W] - g[i - W])) * 0.5; } sx += x * w; sy += y * w; sw += w; sxx += x * x * w; for (const o of [1, -1, W, -W, W + 1, W - 1, 1 - W, -W - 1, 2, -2]) { const j = i + o; if (j >= 0 && j < N && !this.mark[j] && v[j] >= T) { this.mark[j] = 1; this.stack[q++] = j; } } } all += n; if (!best || sw > best.sw) best = { n, fl: it / (gr + 0.02), sw, x: sx / sw / W, y: sy / sw / H }; }
    q0.set(g); // how fast that patch travels, in picture widths a second: a body sways, a hand wipes
    this.flow = (this.flow || 0) + ((best ? best.fl / W / Math.max(dt, 0.012) : 0) - (this.flow || 0)) * 0.4; const part = best ? best.n / N : 0, ok = best && part > 0.016 && part < 0.34 && all / N < 0.45 && best.sw / best.n > 0.062 && this.flow > (this.on > 0.07 ? 0.10 : LIMIT); this.part = part;
    if (!ok) { if ((this.hold -= dt) < 0) { this.on = 0; this.px = null; } return null; }
    const s = Math.sqrt(part); if (this.px === null) { this.px = best.x; this.py = best.y; this.on = 0; } const dx = best.x - this.px, dy = best.y - this.py; this.speed = Math.hypot(dx, dy) / Math.max(dt, 0.01); this.px += dx * 0.55; this.py += dy * 0.55; this.on += dt; this.hold = 0.18; if (this.on < 0.07) return null; return { x: this.px, y: this.py, s };
  }
}
