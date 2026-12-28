// Path traces sky light and bounced light into the lightmap atlas. Direct sun is excluded: the page computes that live.
// node tools/bake.mjs [samples] [threads]
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { tessellate, ATLAS, MAT, rng } from '../src/world.js';
import { SUN, SUN_COLOR, sky, ALBEDO } from '../src/light.js';
import { buildBVH } from '../src/bvh.js';
import { sub, cross, norm } from '../src/gl.js';

const SPP = +(process.argv[2] || 64), THREADS = +(process.argv[3] || 4);
const W = tessellate(), H = W.height;

if (isMainThread) {
  const t0 = Date.now(), sab = new SharedArrayBuffer(ATLAS * H * 16), next = new SharedArrayBuffer(4), out = new Float32Array(sab);
  let rays = 0;
  await Promise.all(Array.from({ length: THREADS }, (_, i) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { sab, next, i }, argv: process.argv.slice(2) }).on('message', (n) => (rays += n)).on('error', no).on('exit', ok))));
  // Smooth inside each chart, then dilate two texels past its border
  let img = out;
  for (const step of [1, 2, 1]) {
    const o = new Float32Array(img);
    for (const s of W.surfaces) if (s.lw) for (let y = 0; y < s.lh; y++) for (let x = 0; x < s.lw; x++) {
      const at = (X, Y) => ((s.ly + Y) * ATLAS + s.lx + X) * 4, c = at(x, y), a = [0, 0, 0]; let w = 0;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const X = x + i * step, Y = y + j * step; if (X < 0 || Y < 0 || X >= s.lw || Y >= s.lh) continue;
        const q = at(X, Y), d = Math.abs(Math.log((img[q + 1] + 0.02) / (img[c + 1] + 0.02))), k = Math.exp(-d * 5) * (i ? 1 : 2) * (j ? 1 : 2);
        for (let n = 0; n < 3; n++) a[n] += img[q + n] * k; w += k;
      }
      for (let n = 0; n < 3; n++) o[c + n] = a[n] / w;
    }
    img = o;
  }
  for (const s of W.surfaces) if (s.lw) for (let y = -1; y <= s.lh; y++) for (let x = -1; x <= s.lw; x++) {
    const X = Math.min(s.lw - 1, Math.max(0, x)), Y = Math.min(s.lh - 1, Math.max(0, y)); if (X === x && Y === y) continue;
    for (let n = 0; n < 3; n++) img[((s.ly + y) * ATLAS + s.lx + x) * 4 + n] = img[((s.ly + Y) * ATLAS + s.lx + X) * 4 + n];
  }
  const packed = new Uint32Array(ATLAS * H); // RGB9E5
  for (let i = 0; i < packed.length; i++) {
    const c = [0, 1, 2].map((n) => Math.min(65408, Math.max(0, img[i * 4 + n] || 0))), m = Math.max(...c);
    const e = Math.max(-16, Math.floor(Math.log2(m || 1e-9))) + 16, q = 2 ** (e - 15 - 9);
    const [r, g, b] = c.map((v) => Math.min(511, Math.round(v / q)));
    packed[i] = ((e << 27) | (b << 18) | (g << 9) | r) >>> 0;
  }
  writeFileSync(new URL('../public/light.bin', import.meta.url), Buffer.from(packed.buffer));
  console.log(`${ATLAS}x${H}, ${SPP} paths per texel, ${(rays / 1e6).toFixed(0)}M rays, ${THREADS} threads, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
} else {
  const P = W.pos, { ids, box: BB, node: ND } = buildBVH(W), stack = new Int32Array(64);
  let rays = 0, ht = 0, hi = 0;
  const trace = (ox, oy, oz, dx, dy, dz, any) => {
    rays++; ht = 1e9; hi = -1; const ix = 1 / dx, iy = 1 / dy, iz = 1 / dz; let sp = 1; stack[0] = 0;
    while (sp) {
      const k = stack[--sp], q = k * 6;
      const x0 = (BB[q] - ox) * ix, x1 = (BB[q + 3] - ox) * ix, y0 = (BB[q + 1] - oy) * iy, y1 = (BB[q + 4] - oy) * iy, z0 = (BB[q + 2] - oz) * iz, z1 = (BB[q + 5] - oz) * iz;
      const a = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0), b = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), ht);
      if (!(a <= b)) continue;
      const cnt = ND[k * 2 + 1];
      if (!cnt) { stack[sp++] = ND[k * 2]; stack[sp++] = k + 1; continue; }
      for (let i = 0, f = ND[k * 2]; i < cnt; i++) {
        const t = ids[f + i] * 9, ax = P[t], ay = P[t + 1], az = P[t + 2], e1x = P[t + 3] - ax, e1y = P[t + 4] - ay, e1z = P[t + 5] - az, e2x = P[t + 6] - ax, e2y = P[t + 7] - ay, e2z = P[t + 8] - az;
        const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
        const inv = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az, u = (tx * px + ty * py + tz * pz) * inv; if (u < 0 || u > 1) continue;
        const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dy * qy + dz * qz) * inv; if (v < 0 || u + v > 1) continue;
        const h = (e2x * qx + e2y * qy + e2z * qz) * inv; if (h > 1e-4 && h < ht) { ht = h; hi = ids[f + i]; if (any) return true; }
      }
    }
    return hi >= 0;
  };
  const rand = rng(7919 * (workerData.i + 1)), thin = new Set([MAT.curtain, MAT.bract, MAT.leaf]);
  const cosDir = (N) => { const r = Math.sqrt(rand()), f = 2 * Math.PI * rand(), z = Math.sqrt(1 - r * r), a = Math.abs(N[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], X = norm(cross(a, N)), Y = cross(N, X), x = r * Math.cos(f), y = r * Math.sin(f); return [0, 1, 2].map((i) => X[i] * x + Y[i] * y + N[i] * z); };
  const path = (p, N, acc) => {
    let t = [1, 1, 1], o = p, n0 = N;
    for (let b = 0; b < 4; b++) {
      const d = cosDir(n0);
      if (!trace(o[0], o[1], o[2], d[0], d[1], d[2])) { const s = sky(d); for (let c = 0; c < 3; c++) acc[c] += t[c] * Math.min(s[c], 6); return; }
      const T = hi, h = ht, A = ALBEDO[W.info[T * 12]]; let g = norm(cross(sub([P[T * 9 + 3], P[T * 9 + 4], P[T * 9 + 5]], [P[T * 9], P[T * 9 + 1], P[T * 9 + 2]]), sub([P[T * 9 + 6], P[T * 9 + 7], P[T * 9 + 8]], [P[T * 9], P[T * 9 + 1], P[T * 9 + 2]])));
      if (g[0] * d[0] + g[1] * d[1] + g[2] * d[2] > 0) g = [-g[0], -g[1], -g[2]];
      o = [0, 1, 2].map((c) => o[c] + d[c] * h + g[c] * 2e-3); n0 = g; t = t.map((x, c) => x * A[c]);
      const nl = g[0] * SUN[0] + g[1] * SUN[1] + g[2] * SUN[2];
      if (nl > 0 && !trace(o[0], o[1], o[2], SUN[0], SUN[1], SUN[2], true)) for (let c = 0; c < 3; c++) acc[c] += t[c] * SUN_COLOR[c] * nl;
      else if (nl < 0 && thin.has(W.info[T * 12]) && !trace(o[0] - g[0] * 4e-3, o[1] - g[1] * 4e-3, o[2] - g[2] * 4e-3, SUN[0], SUN[1], SUN[2], true)) for (let c = 0; c < 3; c++) acc[c] -= t[c] * SUN_COLOR[c] * nl * 0.35;
    }
  };
  const out = new Float32Array(workerData.sab), next = new Int32Array(workerData.next), e = 1e-3;
  const lit = W.surfaces.filter((s) => s.lw);
  for (let k; (k = Atomics.add(next, 0, 1)) < lit.length * 8; ) {
    const s = lit[(k / 8) | 0], part = k % 8, S = s.S;
    const at = (u, v) => {
      const d = (uu, vv) => cross(sub(S(Math.min(1, uu + e), vv), S(Math.max(0, uu - e), vv)), sub(S(uu, Math.min(1, vv + e)), S(uu, Math.max(0, vv - e))));
      let c = d(u, v); if (Math.hypot(...c) < 1e-9) c = d(u, v < 0.5 ? v + 0.02 : v - 0.02); if (Math.hypot(...c) < 1e-9) c = d(u < 0.5 ? u + 0.02 : u - 0.02, v); return [S(u, v), norm(c)];
    };
    // Which side of this surface faces open air?
    // Closed solids: the side whose rays escape. Open sheets of wall, table and fruit: the side the camera sees.
    let vote = 0; const two = thin.has(s.mat), eyed = [MAT.table, MAT.wall, MAT.sill, MAT.tea, MAT.flesh].includes(s.mat);
    if (!two) for (let i = 0; i < 240; i++) {
      const [p, N] = at(((i % 16) + 0.5) / 16, (((i / 16) | 0) + 0.5) / 15);
      if (eyed) { const c = sub([0.05, 2.75, 10], p); vote += Math.sign(N[0] * c[0] + N[1] * c[1] + N[2] * c[2]); continue; }
      for (const q of [1, -1]) { const n1 = N.map((x) => x * q), d = cosDir(n1); if (!trace(...p.map((x, c) => x + n1[c] * 6e-3), ...d)) vote += q; }
    }
    for (let y = part; y < s.lh; y += 8) for (let x = 0; x < s.lw; x++) {
      const acc = [0, 0, 0], [p, N] = at(Math.min(0.999, Math.max(0.001, x / (s.lw - 1))), Math.min(0.999, Math.max(0.001, y / (s.lh - 1)))), f = vote < 0 ? -1 : 1;
      for (let i = 0; i < SPP; i++) { const q = two && i & 1 ? -f : f, n1 = N.map((c) => c * q); path(p.map((c, j) => c + n1[j] * 5e-3), n1, acc); }
      out.set(acc.map((c) => c / SPP), ((s.ly + y) * ATLAS + s.lx + x) * 4);
    }
  }
  parentPort.postMessage(rays);
}
