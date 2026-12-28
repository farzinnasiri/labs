// The silhouette of the god as a distance field, and tileable 3D noise. Both are computed at start-up.
import * as THREE from 'three';
import { ICONS } from '../icons.js';
import { rng } from '../world.js';

export const HOT = [[0, 0], [5.5, 0], [6, 20]];
const N = 128, LO = -28, SPAN = 64;

export function iconField() {
  const data = new Uint8Array(N * N * 4);
  ICONS.forEach((ic, k) => {
    const has = new Set(ic.cells.map((c) => c.y * 64 + c.x)), on = (x, y) => x >= 0 && y >= 0 && x < 64 && has.has(y * 64 + x);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = LO + ((i + 0.5) / N) * SPAN + HOT[k][0] + 0.5, y = LO + ((j + 0.5) / N) * SPAN + HOT[k][1] + 0.5, inside = on(Math.floor(x), Math.floor(y));
      let d = 6;
      for (let b = -6; b <= 6; b++) for (let a = -6; a <= 6; a++) {
        const cx = Math.floor(x) + a, cy = Math.floor(y) + b; if (on(cx, cy) === inside) continue;
        d = Math.min(d, Math.hypot(Math.max(cx - x, 0, x - cx - 1), Math.max(cy - y, 0, y - cy - 1)));
      }
      data[(j * N + i) * 4 + k] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + (inside ? d : -d) / 12)));
    }
  });
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

// r: smooth billows, g: cellular detail. Tiles in all directions.
export function noise3() {
  const M = 48, d = new Uint8Array(M * M * M * 2), R = rng(99), lat = [6, 12, 24].map((n) => Float32Array.from({ length: n * n * n }, R));
  const val = (g, n, x, y, z) => { const i = x | 0, j = y | 0, k = z | 0; let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w); const q = (a, b, c) => g[((k + c) % n) * n * n + ((j + b) % n) * n + ((i + a) % n)], l = (a, b, t) => a + (b - a) * t; return l(l(l(q(0, 0, 0), q(1, 0, 0), u), l(q(0, 1, 0), q(1, 1, 0), u), v), l(l(q(0, 0, 1), q(1, 0, 1), u), l(q(0, 1, 1), q(1, 1, 1), u), v), w); };
  const C = 6, pts = Float32Array.from({ length: C * C * C * 3 }, R);
  for (let k = 0, o = 0; k < M; k++) for (let j = 0; j < M; j++) for (let i = 0; i < M; i++, o += 2) {
    let f = 0, a = 0.55; [6, 12, 24].forEach((n, q) => { f += a * val(lat[q], n, (i / M) * n, (j / M) * n, (k / M) * n); a *= 0.5; });
    const x = (i / M) * C, y = (j / M) * C, z = (k / M) * C, X = x | 0, Y = y | 0, Z = z | 0; let m = 9;
    for (let c = -1; c < 2; c++) for (let b = -1; b < 2; b++) for (let e = -1; e < 2; e++) { const p = (((Z + c + C) % C) * C * C + ((Y + b + C) % C) * C + ((X + e + C) % C)) * 3; const q = (X + e + pts[p] - x) ** 2 + (Y + b + pts[p + 1] - y) ** 2 + (Z + c + pts[p + 2] - z) ** 2; if (q < m) m = q; }
    d[o] = Math.min(255, f * 262); d[o + 1] = 255 * Math.max(0, 1 - Math.sqrt(m));
  }
  const t = new THREE.Data3DTexture(d, M, M, M); t.format = THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
