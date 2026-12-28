// Verlet curtains: four velvet drapes that hang from the rods and get dragged towards the well.
import { WINDOWS, WY, X } from './room.js';
const W = 33, H = 27, N = W * H;
export class Curtains {
  constructor() {
    this.c = []; for (const [a, b] of WINDOWS) for (const s of [0, 1]) { const w0 = .40, z0 = s ? b + .27 - w0 : a - .27, top = WY[1] + .19, len = top - .015, p = new Float32Array(N * 3), rest = 0; const zz = [], xx = [];
      for (let i = 0; i < W; i++) { zz[i] = z0 + w0 * i / (W - 1); xx[i] = -X + .13 + Math.sin(i / (W - 1) * Math.PI * 8) * .045; }
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 3, t = j / (H - 1); const pinch = 1 - .1 * Math.sin(t * Math.PI); p[k] = -X + .13 + (xx[i] + X - .13) * (.75 + t * .5); p[k + 1] = top - len * t; p[k + 2] = z0 + w0 / 2 + (zz[i] - z0 - w0 / 2) * pinch; }
      const L = []; const link = (a, b, s) => { const d = Math.hypot(p[a * 3] - p[b * 3], p[a * 3 + 1] - p[b * 3 + 1], p[a * 3 + 2] - p[b * 3 + 2]); L.push(a, b, d, s); };
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i; if (j + 1 < H) link(k, k + W, 1); if (i + 1 < W) link(k, k + 1, .8); if (i + 2 < W) link(k, k + 2, .3); if (i + 8 < W && j > 2) link(k, k + 8, .06); if (i + 1 < W && j + 1 < H) link(k, k + W + 1, .3); }
      this.c.push({ p, o: p.slice(), h: p.slice(), L: new Float32Array(L), seed: a * 3 + s }); }
    this.count = N * 4; this.buf = new ArrayBuffer(this.count * 20); this.f = new Float32Array(this.buf); this.b = new Int8Array(this.buf); this.active = 1; const idx = []; for (let c = 0; c < 4; c++) for (let j = 0; j + 1 < H; j++) for (let i = 0; i + 1 < W; i++) { const k = c * N + j * W + i; idx.push(k, k + W, k + 1, k + 1, k + W, k + W + 1); } this.idx = new Uint32Array(idx); this.write();
  }
  step(dt, t, w, mode, pow, rew) {
    const h = Math.min(dt, 1 / 40), damp = rew ? .86 : mode ? .972 : .985;
    for (const c of this.c) { const { p, o, L } = c; const m = (Math.floor(H * .55) * W + (W >> 1)) * 3; let ux = w[0] - p[m], uy = w[1] - p[m + 1], uz = w[2] - p[m + 2]; const ul = Math.hypot(ux, uy, uz) + .3; ux /= ul; uy /= ul; uz /= ul; // one pull direction per drape keeps its full width
      for (let k = W; k < N; k++) { const q = k * 3; let ax = Math.sin(t * .9 + p[q + 1] * 1.3 + c.seed) * .10, ay = -9.8, az = Math.sin(t * .7 + p[q + 2] * 2 + c.seed) * .05; const dx = w[0] - p[q], dy = w[1] - p[q + 1], dz = w[2] - p[q + 2], r2 = dx * dx + dy * dy + dz * dz, r = Math.sqrt(r2) + .05;
        const row = Math.floor(k / W), t0 = row / (H - 1), col = (k % W) / (W - 1) - .5; // a gale towards the well, not a rope: capped, spread across the width, with waves running down the cloth
        const a = mode ? mode * Math.min(12.5, 30 * pow / (1 + ul * ul * .22)) * (.3 + .7 * t0) : 0, n = mode ? 0 : .9 / (1 + r2 * 2.5); ax += ux * a + dx / r * n; ay += uy * a * .75 + dy / r * n; az += uz * a * .6 + dz / r * n; ay += col * Math.abs(a) * 1.5 * t0; const lag = mode ? (1 - Math.abs(col) * 1.2) * Math.abs(a) * .35 * t0 : 0; ay -= lag;
        if (mode) { const f = Math.sin(t * 7.5 - row * .42 + col * 2.6 + c.seed) * Math.abs(a) * .55, g = Math.sin(t * 11.3 - row * .7 - col * 5 + c.seed * 2) * Math.abs(a) * .2; ay += (f + g) * .9; az += f * .55; ax -= f * .3; }
        for (let i = 0; i < 3; i++) { const x = p[q + i], v = (x - o[q + i]) * damp + [ax, ay, az][i] * h * h; o[q + i] = x; p[q + i] = x + Math.max(-.2, Math.min(.2, v)); if (rew) p[q + i] += (c.h[q + i] - p[q + i]) * .06; } }
      for (let it = 0; it < 5; it++) for (let l = 0; l < L.length; l += 4) { const a = L[l] * 3, b = L[l + 1] * 3; let x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2]; const d = Math.sqrt(x * x + y * y + z * z) + 1e-6, e = (d - L[l + 2]) / d * .5 * L[l + 3]; x *= e; y *= e; z *= e; if (L[l] >= W) { p[a] += x; p[a + 1] += y; p[a + 2] += z; } else { x *= 2; y *= 2; z *= 2; } if (L[l + 1] >= W) { p[b] -= x; p[b + 1] -= y; p[b + 2] -= z; } }
      for (let k = W; k < N; k++) { const q = k * 3; if (p[q] < -X + .035) p[q] = -X + .035; if (p[q + 1] < .012) p[q + 1] = .012; } }
    this.write();
  }
  write() { const { f, b } = this; this.c.forEach((c, ci) => { const p = c.p; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i, a = (j * W + Math.max(0, i - 1)) * 3, d = (j * W + Math.min(W - 1, i + 1)) * 3, u = (Math.max(0, j - 1) * W + i) * 3, v = (Math.min(H - 1, j + 1) * W + i) * 3; const ex = p[d] - p[a], ey = p[d + 1] - p[a + 1], ez = p[d + 2] - p[a + 2], fx = p[v] - p[u], fy = p[v + 1] - p[u + 1], fz = p[v + 2] - p[u + 2]; let nx = fy * ez - fz * ey, ny = fz * ex - fx * ez, nz = fx * ey - fy * ex; const l = Math.hypot(nx, ny, nz) || 1; const o = ci * N + k; f[o * 5] = p[k * 3]; f[o * 5 + 1] = p[k * 3 + 1]; f[o * 5 + 2] = p[k * 3 + 2]; b[o * 20 + 12] = -nx / l * 127; b[o * 20 + 13] = -ny / l * 127; b[o * 20 + 14] = -nz / l * 127; b[o * 20 + 15] = 110; } }); }
}
