// Finding the way: a clearance grid for "can I just walk there", and A* on 2 m cells for when you cannot.
import { riverDist, HALF } from './world.js';

const N = HALF * 2 + 1, M = HALF;

export class Nav {
  constructor(w) {
    this.c = new Float32Array(N * N);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i - HALF, z = j - HALF;
      let c = w.obstacle(x, z);
      const b = w.bridges.find((q) => Math.abs(z - q.z) < 3.2 && Math.abs(x - q.x) < q.half);
      if (b) c = Math.abs(z - b.z) < 1.7 ? 2 : -1; else c = Math.min(c, riverDist(x, z) - 0.4);
      this.c[j * N + i] = c;
    }
    this.free = new Uint8Array(M * M);
    for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) this.free[j * M + i] = this.at(i * 2 - HALF + 1, j * 2 - HALF + 1) > 0.4 ? 1 : 0;
    // Make sure every bridge has a lane, whatever the cell alignment.
    for (const b of w.bridges) { const j = Math.floor((b.z + HALF) / 2); for (let x = b.x - b.half - 2; x <= b.x + b.half + 2; x += 1) this.free[j * M + Math.floor((x + HALF) / 2)] = 1; }
    this.g = new Float32Array(M * M); this.from = new Int32Array(M * M); this.seen = new Uint32Array(M * M); this.done = new Uint32Array(M * M); this.gen = 0;
    this.heap = new Int32Array(M * M * 4); this.key = new Float32Array(M * M * 4); this.bridges = w.bridges;
  }
  at(x, z) { const i = Math.round(x + HALF), j = Math.round(z + HALF); return i < 0 || j < 0 || i >= N || j >= N ? -1 : this.c[j * N + i]; }
  clear(x0, z0, x1, z1) {
    const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.9);
    for (let k = 1; k < n; k++) { const t = k / n; if (this.at(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t) < 0.3 && t * d > 0.8 && (1 - t) * d > 0.8) return false; }
    return true;
  }
  cell(x, z) {
    const i = Math.floor((x + HALF) / 2), j = Math.floor((z + HALF) / 2);
    let b = -1, bd = 99;
    for (let q = -2; q <= 2; q++) for (let p = -2; p <= 2; p++) { const a = i + p, c = j + q; if (a < 0 || c < 0 || a >= M || c >= M || !this.free[c * M + a]) continue; const d = p * p + q * q; if (d < bd) { bd = d; b = c * M + a; } }
    return b;
  }
  find(x0, z0, x1, z1) {
    const s = this.cell(x0, z0), e = this.cell(x1, z1); if (s < 0 || e < 0) return null;
    const { g, from, seen, done, heap, key, free } = this, gen = ++this.gen, ex = e % M, ez = (e / M) | 0; let n = 0;
    const h = (c) => { const a = Math.abs((c % M) - ex), b = Math.abs(((c / M) | 0) - ez); return (a > b ? a + 0.414 * b : b + 0.414 * a) * 1.15; };
    const push = (c, k) => { let i = n++; while (i > 0) { const p = (i - 1) >> 1; if (key[p] <= k) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = c; key[i] = k; };
    const pop = () => { const r = heap[0], c = heap[--n], k = key[n]; let i = 0; for (;;) { let q = i * 2 + 1; if (q >= n) break; if (q + 1 < n && key[q + 1] < key[q]) q++; if (key[q] >= k) break; heap[i] = heap[q]; key[i] = key[q]; i = q; } heap[i] = c; key[i] = k; return r; };
    g[s] = 0; seen[s] = gen; from[s] = -1; push(s, h(s));
    let it = 0;
    while (n > 0 && it++ < 9000) {
      const c = pop(); if (done[c] === gen) continue; done[c] = gen; if (c === e) break;
      const cx = c % M, cz = (c / M) | 0;
      for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (!a && !b) continue; const x = cx + a, z = cz + b; if (x < 0 || z < 0 || x >= M || z >= M) continue; const q = z * M + x; if (!free[q] || done[q] === gen) continue;
        if (a && b && (!free[cz * M + x] || !free[z * M + cx])) continue;
        const v = g[c] + (a && b ? 1.414 : 1); if (seen[q] !== gen || v < g[q]) { seen[q] = gen; g[q] = v; from[q] = c; push(q, v + h(q)); }
      }
    }
    if (done[e] !== gen) return null;
    const p = []; for (let c = e; c >= 0; c = from[c]) p.push((c % M) * 2 - HALF + 1, ((c / M) | 0) * 2 - HALF + 1);
    // String pulling, from the walker outwards. Result is stored reversed so that pop() gives the next corner.
    const out = [x1, z1]; let ax = x1, az = z1, k = 0; const L = p.length / 2;
    while (k < L - 1) { let j = Math.min(L - 1, k + 40); while (j > k + 1 && !this.clear(ax, az, p[j * 2], p[j * 2 + 1])) j--; ax = p[j * 2]; az = p[j * 2 + 1]; if (j < L - 1) out.push(ax, az); k = j; }
    return out;
  }
}
