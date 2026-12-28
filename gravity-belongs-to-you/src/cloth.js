// Four velvet drapes and the rug: Verlet cloth on coarse control grids. The renderer draws them as smooth B-spline surfaces.
import { WINDOWS, WY, X } from './room.js';
const TAU = Math.PI * 2, CW = 25, CH = 23, RW = 33, RH = 23;
export class Cloths {
  constructor() {
    this.c = []; let row = 0; const add = (W, H, mat, P, stiff, seed) => { const N = W * H, p = new Float32Array(N * 3); for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) p.set(P(i / (W - 1), j / (H - 1)), (j * W + i) * 3); const L = []; const link = (a, b, s) => L.push(a, b, Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]), s);
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (j + 1 < H) link(k, k + W, 1); if (i + 1 < W) link(k, k + 1, 1); if (i + 1 < W && j + 1 < H) { link(k, k + W + 1, .45); link(k + 1, k + W, .45); } if (i + 2 < W) link(k, k + 2, stiff); if (j + 2 < H) link(k, k + 2 * W, stiff); }
      this.c.push({ W, H, N, mat, row, p, o: p.slice(), h: p.slice(), v: 0, L: new Float32Array(L), seed, gone: false }); row += H; };
    let n = 0; for (const [a, b] of WINDOWS) for (const s of [0, 1]) { const w0 = .40, z0 = s ? b + .27 - w0 : a - .27, top = WY[1] + .19, len = top - .015; add(CW, CH, 10, (u, t) => [-X + .13 + Math.sin(u * TAU * 4) * .05 * (.75 + t * .5), top - len * t, z0 + w0 / 2 + (u - .5) * w0 * (1 - .1 * Math.sin(t * Math.PI))], .12, n++); }
    add(RW, RH, 6, (u, t) => [-1.95 + 3.9 * u, .015, -1.94 + 2.64 * t], .5, 9);
    this.rows = row; this.width = RW; this.buf = new Float32Array(RW * row * 4); this.write();
  }
  step(dt, t, s) { // s: { well, wellV, axis, mode, pow, E, col, hole, burst, rew (−1 or progress), quiet }
    const h = Math.min(dt, 1 / 40), w = s.well; if (h <= 0) return;
    for (const c of this.c) { const { p, o, L, W, H, N } = c, rug = c.mat === 6, tOff = rug ? 4.7 : 7 + c.seed * .4;
      if (s.rew >= 0) { const k = 1 - Math.exp(-h * (1.5 + 26 * Math.max(0, s.rew - .25))); for (let q = 0; q < N * 3; q++) { const x = p[q]; p[q] += (x - o[q]) * .8 * (1 - s.rew) + (c.h[q] - x) * k; o[q] = x; } c.gone = s.rew < (rug ? .16 : .42); c.free = 0; if (s.rew > .93) { p.set(c.h); o.set(c.h); } continue; }
      if (s.quiet) { c.free = 0; if (rug) { p.set(c.h); o.set(c.h); continue; } }
      const on = s.mode > 0; if (on && s.E > tOff) c.free = Math.min(1.01, (c.free || 0) + h / (rug ? .9 : .55)); const free = c.free || 0;
      const m = (Math.floor(H * .5) * W + (W >> 1)) * 3; let cx = p[m] - w[0], cy = p[m + 1] - w[1], cz = p[m + 2] - w[2]; const A = s.axis, hh = cx * A[0] + cy * A[1] + cz * A[2]; const damp = Math.exp(-h * (rug ? .9 : on ? 1.5 : .8));
      const R = (rug ? 2.47 : 2.44 + c.seed * .02) * (1 - .30 * s.col) - Math.max(0, s.E - 18 - c.seed) * .45 * s.col, ul = Math.hypot(cx, cy, cz) + .3; let ux = -cx / ul, uy = -cy / ul, uz = -cz / ul;
      for (let k = 0; k < N; k++) { const i = k % W, j = (k - i) / W, q = k * 3, col = i / (W - 1) - .5, t0 = j / (H - 1); const pinned = rug ? free <= 0 || (on && free < 1 && Math.hypot(col, t0 - .5) * 1.4 < .9 - free) : j === 0 && (i / (W - 1)) >= free * 1.2 - .1; if (pinned) { if (!rug || free <= 0) { for (let a = 0; a < 3; a++) { p[q + a] = c.h[q + a]; o[q + a] = c.h[q + a]; } continue; } }
        let ax = 0, ay = -9.8, az = 0; const rx = p[q] - w[0], ry = p[q + 1] - w[1], rz = p[q + 2] - w[2], r = Math.hypot(rx, ry, rz) + 1e-3;
        if (on && free > .98) { // orbit: steer the velocity towards the ring, with ripples running through the cloth
          const hv = rx * A[0] + ry * A[1] + rz * A[2]; let ex = rx - A[0] * hv, ey = ry - A[1] * hv, ez = rz - A[2] * hv; const rho = Math.hypot(ex, ey, ez) + 1e-3; ex /= rho; ey /= rho; ez /= rho; const tx = A[1] * ez - A[2] * ey, ty = A[2] * ex - A[0] * ez, tz = A[0] * ey - A[1] * ex, sp = 1.5 / Math.sqrt(Math.max(.25, R)) * (1 + .75 * s.col) * (1 + .05 * c.seed), pr = Math.max(-2.5, Math.min(2.5, (R + (rug ? 0 : 0) - rho) * 1.6)), ph = Math.max(-3.4, Math.min(3.4, hv * (rug ? 4 : 2.6))); const g = 6.5; const vx = (p[q] - o[q]) / h, vy = (p[q + 1] - o[q + 1]) / h, vz = (p[q + 2] - o[q + 2]) / h; ax = (tx * sp + ex * pr - A[0] * ph - vx) * g; ay = (ty * sp + ey * pr - A[1] * ph - vy) * g; az = (tz * sp + ez * pr - A[2] * ph - vz) * g;
          const f = Math.sin(t * 3.1 - j * .55 + col * 4 + c.seed) * (rug ? 2.2 : 5) + Math.sin(t * 5.3 + i * .5 - j * .2) * 1.6; ax += A[0] * f; ay += A[1] * f; az += A[2] * f; if (r < .98 && s.col < .1) { const u = (1 - r) * 90; ax += rx / r * u; ay += ry / r * u; az += rz / r * u; } }
        else if (rug) { if (on) { const u = Math.min(1, free * 1.6); ay = -9.8 + 17 * u * (.35 + Math.hypot(col, t0 - .5) * 1.5) + Math.sin(t * 6 + col * 9 + t0 * 5) * 6 * u; ax = rx * 1.5 * u; az = rz * 1.5 * u; } }
        else { ax = Math.sin(t * .9 + p[q + 1] * 1.3 + c.seed) * .10; az = Math.sin(t * .7 + p[q + 2] * 2 + c.seed) * .05; const a = s.mode ? s.mode * Math.min(15, 26 * s.pow / (1 + ul * ul * .2)) * (.35 + .65 * t0) : 0;
          if (a) { ax += ux * a; ay += uy * a * .8 + 2.5 * Math.abs(col) * Math.sign(col) * Math.abs(a) * .3 * t0; az += uz * a * .8; const f = (Math.sin(t * 6.5 - j * .62 + col * 3 + c.seed) * .34 + Math.sin(t * 10.7 - j * 1.05 - col * 6 + c.seed * 2) * .16) * Math.abs(a); ay += f * .9; az += f * .8; ax -= f * .25; } }
        if (s.burst) { const e = s.burst * .75 / (1 + r * r * .2); o[q] -= rx / r * e * h; o[q + 1] -= (ry / r + .2) * e * h; o[q + 2] -= rz / r * e * h; }
        for (let a = 0; a < 3; a++) { const x = p[q + a], v = Math.max(-.19, Math.min(.19, (x - o[q + a]) * damp + (a === 0 ? ax : a === 1 ? ay : az) * h * h)); o[q + a] = x; p[q + a] = x + v; } }
      const pin = k => rug ? free <= 0 : k < W && (k / (W - 1)) >= free * 1.2 - .1;
      for (let it = 0; it < 7; it++) for (let l = 0; l < L.length; l += 4) { const ka = L[l], kb = L[l + 1], a = ka * 3, b = kb * 3; let x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]; const d = Math.sqrt(x * x + y * y + z * z) + 1e-6, e = (d - L[l + 2]) / d * .5 * L[l + 3], pa = pin(ka), pb = pin(kb); if (pa && pb) continue; const fa = pa ? 0 : pb ? 2 : 1, fb = pb ? 0 : pa ? 2 : 1; x *= e; y *= e; z *= e; p[a] += x * fa; p[a + 1] += y * fa; p[a + 2] += z * fa; p[b] -= x * fb; p[b + 1] -= y * fb; p[b + 2] -= z * fb; }
      if (!on || s.E < 9) for (let k = 0; k < N; k++) { const q = k * 3; if (!rug && p[q] < -X + .035) p[q] = -X + .035; if (p[q + 1] < .013) { p[q + 1] = .013; o[q] += (p[q] - o[q]) * .5; o[q + 2] += (p[q + 2] - o[q + 2]) * .5; } if (!on) { p[q] = Math.max(-X + .03, Math.min(X - .03, p[q])); p[q + 2] = Math.max(-2.75, Math.min(3, p[q + 2])); p[q + 1] = Math.min(3.36, p[q + 1]); } }
      if (s.hole > .05 && Math.hypot(cx, cy, cz) < s.hole * 1.8) c.gone = true; }
    this.write();
  }
  write() { for (const c of this.c) for (let j = 0; j < c.H; j++) for (let i = 0; i < c.W; i++) { const d = ((c.row + j) * RW + i) * 4, q = (j * c.W + i) * 3; this.buf[d] = c.p[q]; this.buf[d + 1] = c.p[q + 1]; this.buf[d + 2] = c.p[q + 2]; } }
}
