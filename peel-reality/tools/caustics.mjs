// Sends sunlight through the tea glass, one ray at a time, and collects it on the table.
// Output: light on the table relative to open sun, 256x384 RGB, square root encoded over 0..8.
import { writeFileSync } from 'node:fs';
import { GLASS as G, glassRadius } from '../src/world.js';
import { SUN } from '../src/light.js';
export const RECT = [G.o[0] - 0.6, G.o[2] - 0.45, 2.7, 3.3]; // x, z, width, depth
const W = 256, H = 384, N = 1800, sum = new Float64Array(W * H * 3), { hypot, sqrt, exp, max, min, abs } = Math;
const R = (y) => glassRadius(min(1, max(0, y / G.H)));
const outer = (x, y, z) => max(hypot(x, z) - R(y), -y, y - G.H), cavity = (x, y, z) => max(hypot(x, z) - R(y) + G.T, G.floor * G.H - y);
const region = (x, y, z) => (outer(x, y, z) > 0 ? 0 : cavity(x, y, z) > 0 ? 1 : y < G.level * G.H ? 2 : 3); // outside, glass, tea, air above the tea
const grad = (f, p) => { const e = 1e-4, g = [0, 1, 2].map((i) => { const a = [...p], b = [...p]; a[i] += e; b[i] -= e; return f(...a) - f(...b); }), l = hypot(...g); return g.map((v) => v / l); };
const TEA = [0.5, 2.3, 9]; // absorption per unit length
const L = SUN.map((x) => -x), up = [0, 1, 0]; let ex = [L[2], 0, -L[0]]; { const l = hypot(...ex); ex = ex.map((x) => x / l); } const ey = [L[1] * ex[2] - L[2] * ex[1], L[2] * ex[0] - L[0] * ex[2], L[0] * ex[1] - L[1] * ex[0]];
const half = 0.78, mid = [0, G.H / 2, 0], cell = (2 * half / N) ** 2 / SUN[1], texel = (RECT[2] / W) * (RECT[3] / H); let hits = 0;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const a = ((i + Math.random()) / N - 0.5) * 2 * half, b = ((j + Math.random()) / N - 0.5) * 2 * half, c = (i + j) % 3, nG = [1.505, 1.515, 1.53][c], ior = [1, nG, 1.335, 1];
  let p = [0, 1, 2].map((k) => mid[k] + ex[k] * a + ey[k] * b - L[k] * 1.6), d = [...L], T = [1, 1, 1], reg = 0, inside = false, out = false;
  for (let s = 0; s < 260; s++) {
    if (p[1] <= 0 && !(reg && outer(...p) <= 0)) { out = true; break; }
    const o = outer(...p), k = cavity(...p); let st = max(0.0015, 0.6 * (reg === 0 ? o : reg === 1 ? min(-o, k) : min(-k, abs(p[1] - G.level * G.H))));
    if (reg === 0 && d[1] < 0) st = min(st, max(1e-5, -p[1] / d[1])); if (reg === 0 && o > 2.5) break;
    p = p.map((x, q) => x + d[q] * st); if (reg === 2) T = T.map((x, q) => x * exp(-TEA[q] * st));
    const r = region(...p); if (r === reg) continue;
    if (p[1] <= 0.0005) { out = true; break; }
    let n = reg === 0 || r === 0 ? grad(outer, p) : (reg === 2 && r === 3) || (reg === 3 && r === 2) ? up : grad(cavity, p), dn = d[0] * n[0] + d[1] * n[1] + d[2] * n[2]; if (dn > 0) { n = n.map((x) => -x); dn = -dn; }
    const eta = ior[reg] / ior[r], q = 1 - eta * eta * (1 - dn * dn), f0 = ((ior[reg] - ior[r]) / (ior[reg] + ior[r])) ** 2;
    if (q < 0) { d = d.map((x, m) => x - 2 * dn * n[m]); p = p.map((x, m) => x + d[m] * 0.003); reg = region(...p); }
    else { const F = f0 + (1 - f0) * (1 + dn) ** 5; T = T.map((x) => x * (1 - F)); d = d.map((x, m) => eta * x - (eta * dn + sqrt(q)) * n[m]); reg = r; }
  }
  if (!out) continue; const x = ((p[0] + G.o[0] - RECT[0]) / RECT[2]) * W - 0.5, y = ((p[2] + G.o[2] - RECT[1]) / RECT[3]) * H - 0.5, x0 = Math.floor(x), y0 = Math.floor(y); if (x0 < 0 || y0 < 0 || x0 >= W - 1 || y0 >= H - 1) continue; hits++;
  for (const [dx, dy, w] of [[0, 0, (1 - x + x0) * (1 - y + y0)], [1, 0, (x - x0) * (1 - y + y0)], [0, 1, (1 - x + x0) * (y - y0)], [1, 1, (x - x0) * (y - y0)]]) sum[((y0 + dy) * W + x0 + dx) * 3 + c] += 3 * w * T[c] * cell / texel;
}
// Light that never met the glass was not sent; restore it outside the launch window's shadow
const covered = (x, z) => { const q = [x - G.o[0], -mid[1], z - G.o[2]], a = q[0] * ex[0] + q[1] * ex[1] + q[2] * ex[2], b = q[0] * ey[0] + q[1] * ey[1] + q[2] * ey[2]; return abs(a) < half && abs(b) < half; };
const out8 = new Uint8Array(W * H * 3);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let cov = 0, ws = 0; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const k = (1 - abs(a) / 4) * (1 - abs(b) / 4); ws += k; if (covered(RECT[0] + ((x + 0.5 + a / 4) / W) * RECT[2], RECT[1] + ((y + 0.5 + b / 4) / H) * RECT[3])) cov += k; } cov /= ws; for (let c = 0; c < 3; c++) { const v = sum[(y * W + x) * 3 + c] + 1 - cov; out8[(y * W + x) * 3 + c] = Math.round(255 * sqrt(min(8, v) / 8)); } }
writeFileSync(new URL('../public/caustics.bin', import.meta.url), out8);
let mx = 0; for (const v of sum) mx = max(mx, v); console.log(`caustics: ${(N * N / 1e6).toFixed(1)}M rays, ${(hits / 1e6).toFixed(1)}M reached the table, brightest ${mx.toFixed(1)}x sun`);
