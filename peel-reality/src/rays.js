// Real paths of sunlight: in through the arch, then from surface to surface, losing colour to each one they touch.
import { SUN, ALBEDO } from './light.js';
import { add, sub, mul, dot, cross, norm } from './gl.js';
import { rng, MAT } from './world.js';
export function sunPaths(W, { ids, box, node }, count = 520) {
  const P = W.pos, rand = rng(5), a = [], b = [];
  const trace = (o, d) => {
    const inv = d.map((x) => 1 / x), st = [0]; let t = 1e9, hit = -1;
    while (st.length) {
      const k = st.pop(), q = k * 6; let lo = 0, hi = t; for (let c = 0; c < 3; c++) { const x = (box[q + c] - o[c]) * inv[c], y = (box[q + 3 + c] - o[c]) * inv[c]; lo = Math.max(lo, Math.min(x, y)); hi = Math.min(hi, Math.max(x, y)); } if (lo > hi) continue;
      const n = node[k * 2 + 1]; if (!n) { st.push(node[k * 2], k + 1); continue; }
      for (let i = 0; i < n; i++) { const T = ids[node[k * 2] + i], v = [0, 1, 2].map((c) => [...P.subarray(T * 9 + c * 3, T * 9 + c * 3 + 3)]), e1 = sub(v[1], v[0]), e2 = sub(v[2], v[0]), p = cross(d, e2), iv = 1 / dot(e1, p), s = sub(o, v[0]), u = dot(s, p) * iv, r = cross(s, e1), w = dot(d, r) * iv, h = dot(e2, r) * iv; if (u >= 0 && w >= 0 && u + w <= 1 && h > 1e-3 && h < t) { t = h; hit = T; } }
    }
    return [t, hit];
  };
  for (let i = 0; i < count; i++) {
    let x, y; do { x = -1.8 + 5.5 * rand(); y = 4.5 * rand(); } while (y > 1.75 && (x - 0.95) ** 2 + (y - 1.75) ** 2 > 7.2);
    let o = add([x, y, -2.9], mul(SUN, 5)), d = mul(SUN, -1), c = [1, 0.74, 0.42], len = 0; const seed = rand();
    for (let k = 0; k < 4; k++) {
      let [t, hit] = trace(o, d); if (hit < 0) { if (k < 1) break; t = 3; } const e = add(o, mul(d, t)), g = c.map((q) => q * (k ? 0.75 : 0.5));
      a.push(...o, len, ...e, len + t); b.push(...g, seed, ...g, seed); len += t; if (hit < 0) break;
      const v = [0, 1, 2].map((q) => [...P.subarray(hit * 9 + q * 3, hit * 9 + q * 3 + 3)]); let n = norm(cross(sub(v[1], v[0]), sub(v[2], v[0]))); if (dot(n, d) > 0) n = mul(n, -1);
      const m = W.info[hit * 12], r = Math.sqrt(rand()), f = 6.283 * rand(), X = norm(cross(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n)), Y = cross(n, X); d = norm(add(add(mul(X, r * Math.cos(f)), mul(Y, r * Math.sin(f))), mul(n, Math.sqrt(1 - r * r)))); c = c.map((q, j) => q * (0.35 + 0.65 * ALBEDO[m][j])); o = add(e, mul(n, 0.004)); if (m === MAT.sea) break;
    }
  }
  return [new Float32Array(a), new Float32Array(b)];
}
