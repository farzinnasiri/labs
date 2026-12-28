// Path traces sky light and bounced light into the lightmap atlas. Direct sun is excluded: the page computes that live.
// node tools/bake.mjs [samples] [threads]     needs clang++ or g++; the tracing itself is tools/trace.cpp
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { tessellate, ATLAS, MAT } from '../src/world.js';
import { SUN, SUN_COLOR, ALBEDO } from '../src/light.js';
import { sub, cross, norm } from '../src/gl.js';

const SPP = +(process.argv[2] || 512), THREADS = +(process.argv[3] || 6), t0 = Date.now();
const W = tessellate(), H = W.height, dir = mkdtempSync(tmpdir() + '/peel-bake-'), e = 1e-3;
{
  const n = W.solid / 3, tri = new Float32Array(n * 10); for (let t = 0; t < n; t++) { tri.set(W.pos.subarray(t * 9, t * 9 + 9), t * 10); tri[t * 10 + 9] = W.info[t * 12]; } // glass lets light through, so it is left out
  const thin = new Set([MAT.curtain, MAT.bract, MAT.leaf]), tex = [], where = []; let pot;
  for (const s of W.surfaces) if (s.lw) {
    const { S } = s, at = (u, v) => {
      const d = (uu, vv) => cross(sub(S(Math.min(1, uu + e), vv), S(Math.max(0, uu - e), vv)), sub(S(uu, Math.min(1, vv + e)), S(uu, Math.max(0, vv - e))));
      let c = d(u, v); if (Math.hypot(...c) < 1e-9) c = d(u, v < 0.5 ? v + 0.02 : v - 0.02); if (Math.hypot(...c) < 1e-9) c = d(u < 0.5 ? u + 0.02 : u - 0.02, v); return [S(u, v), norm(c)];
    };
    // Which side is lit? Solids: the one facing away from their middle. Open sheets: the one the camera sees.
    let vote = 0; const eyed = [MAT.table, MAT.wall, MAT.sill, MAT.tea, MAT.flesh].includes(s.mat), pts = []; for (let i = 0; i < 160; i++) pts.push(at(((i % 16) + 0.5) / 16, (((i / 16) | 0) + 0.5) / 10));
    const mid = pts.reduce((a, [p]) => a.map((x, i) => x + p[i] / 160), [0, 0, 0]);
    if (!s.side) for (const [p, N] of pts) { const c = sub(eyed ? [0.05, 2.75, 10] : p, eyed ? p : mid); vote += Math.sign(N[0] * c[0] + N[1] * c[1] + N[2] * c[2]); }
    if (s.mat === MAT.teapot) { pot ??= pts.reduce((a, [p, N]) => a + (p[0] + 1.05) * N[0] + (p[2] - 0.25) * N[2], 0) < 0 ? 1 : -1; vote = pot; } // Newell's patches all face the same way
    if (s.side) vote = s.side; const f = vote < 0 ? -1 : 1, two = thin.has(s.mat) ? 1 : 0;
    for (let y = 0; y < s.lh; y++) for (let x = 0; x < s.lw; x++) { const [p, N] = at(Math.min(0.999, Math.max(0.001, x / (s.lw - 1))), Math.min(0.999, Math.max(0.001, y / (s.lh - 1)))); if (s.mat === MAT.wall) p[1] = Math.max(p[1], 0.03); if (s.mat === MAT.table) p[2] = Math.max(p[2], -2.86); tex.push(...p, ...N.map((c) => c * f), two); where.push(((s.ly + y) * ATLAS + s.lx + x) * 4); }
  }
  writeFileSync(dir + '/in', Buffer.concat([new Int32Array([n, where.length]), new Float32Array([...SUN, ...SUN_COLOR, ...ALBEDO.flat()]), tri, new Float32Array(tex)].map((a) => Buffer.from(a.buffer))));
  execFileSync('clang++', ['-O3', '-march=native', '-ffast-math', '-std=c++20', '-w', fileURLToPath(new URL('./trace.cpp', import.meta.url)), '-o', dir + '/trace']);
  console.log(execFileSync(dir + '/trace', [dir + '/in', dir + '/out', SPP, THREADS]).toString().trim());
  var out = new Float32Array(ATLAS * H * 4), res = new Float32Array(readFileSync(dir + '/out').buffer); where.forEach((w, i) => out.set(res.subarray(i * 3, i * 3 + 3), w)); rmSync(dir, { recursive: true });
}
// Smooth inside each chart, then dilate two texels past its border
let img = out;
for (const step of [1, 1, 2, 3]) {
  const o = new Float32Array(img);
  for (const s of W.surfaces) if (s.lw && (step === 1 || s.mat === MAT.curtain)) for (let y = 0; y < s.lh; y++) for (let x = 0; x < s.lw; x++) {
    const at = (X, Y) => ((s.ly + Y) * ATLAS + s.lx + X) * 4, c = at(x, y), a = [0, 0, 0]; let w = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const X = x + i * step, Y = y + j * step; if (X < 0 || Y < 0 || X >= s.lw || Y >= s.lh) continue;
      const q = at(X, Y), d = Math.abs(Math.log((img[q + 1] + 0.02) / (img[c + 1] + 0.02))), k = Math.exp(-d * (s.mat === MAT.curtain ? 0 : 5)) * (i ? 1 : 2) * (j ? 1 : 2);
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
if (process.argv[4]) await import('./caustics.mjs');
console.log(`${ATLAS}x${H}, ${SPP} paths per texel, ${THREADS} threads, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
