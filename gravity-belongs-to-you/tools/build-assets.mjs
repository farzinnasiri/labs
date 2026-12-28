// raw glTF -> one geometry blob + texture-array layers + convex hulls + pre-fractured pieces.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import sharp from 'sharp'; import earcut from 'earcut';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier as MS } from 'meshoptimizer'; import { ConvexHull } from 'three/addons/math/ConvexHull.js'; import { Vector3 } from 'three';
import PROPS from './props.mjs';
await MS.ready; const io = new NodeIO().registerExtensions(ALL_EXTENSIONS); const L = 1024; const OUT = 'public/assets'; fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync('raw/work', { recursive: true });
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const docs = {}; const tiles = new Map(); const props = {};
const GLASSCOL = { wine_bottles_01_glass_orange: [18, 30, 14], wine_bottles_01_glass_yellow: [78, 82, 26], wine_bottles_01_glass_clear: [22, 34, 18], wine_bottles_01_glass_green: [14, 28, 16] };

for (const [id, [src, o]] of Object.entries(PROPS)) {
  const doc = docs[src] ??= await io.read(`raw/${src}/model.gltf`);
  const pos = [], nor = [], uv = [], mat = [], idx = [], flames = [];
  let nodes = doc.getRoot().listNodes().filter(n => n.getMesh() && (!o.only || o.only.test(n.getName())));
  let total = 0; for (const n of nodes) for (const p of n.getMesh().listPrimitives()) total += p.getIndices().getCount() / 3;
  for (const n of nodes) { const M = n.getWorldMatrix();
    for (const p of n.getMesh().listPrimitives()) { const m = p.getMaterial(), mn = m.getName(); if (/flame/.test(mn)) { const P = p.getAttribute('POSITION'), a = []; for (let i = 0; i < P.getCount(); i++) { P.getElement(i, a); const q = [0, 1, 2].map(k => M[k] * a[0] + M[4 + k] * a[1] + M[8 + k] * a[2] + M[12 + k]); let f = flames.find(f => Math.hypot(f[0] / f[3] - q[0], f[2] / f[3] - q[2]) < .035); if (!f) flames.push(f = [0, 0, 0, 0]); for (let k = 0; k < 3; k++) f[k] += q[k]; f[3]++; } }
      if (o.skip?.test(mn) || /glass$/i.test(mn) && !/wine/.test(mn) || o.skip?.test(n.getName())) continue;
      const P = p.getAttribute('POSITION'), N = p.getAttribute('NORMAL'), U = p.getAttribute('TEXCOORD_0'), I = p.getIndices().getArray(); const nv = P.getCount();
      const V = new Float32Array(nv * 8), a = []; let shifted = 0;
      for (let i = 0; i < nv; i++) { P.getElement(i, a); const [x, y, z] = a; for (let k = 0; k < 3; k++) V[i * 8 + k] = M[k] * x + M[4 + k] * y + M[8 + k] * z + M[12 + k];
        N.getElement(i, a); const [q, r, s] = a; const t = [0, 1, 2].map(k => M[k] * q + M[4 + k] * r + M[8 + k] * s), l = Math.hypot(...t) || 1; for (let k = 0; k < 3; k++) V[i * 8 + 3 + k] = t[k] / l; U.getElement(i, a); V[i * 8 + 6] = a[0]; V[i * 8 + 7] = a[1]; if (a[0] < -.01 || a[0] > 1.01 || a[1] < -.01 || a[1] > 1.01) shifted++; }
      if (shifted) for (let i = 0; i < nv; i++) for (const k of [6, 7]) { const v = V[i * 8 + k]; V[i * 8 + k] = v - Math.floor(Math.min(v, v)); }
      const target = Math.max(12, Math.floor(o.tris * (I.length / 3) / total)) * 3; let ind = new Uint32Array(I); const AT = new Float32Array(V.length); AT.set(V.subarray(3));
      if (ind.length > target) { const [r] = MS.simplifyWithAttributes(ind, V, 8, AT, 8, [.6, .6, .6, .4, .4], null, target, 0.03, []); ind = r;
        if (ind.length > target * 1.7) { const [r2] = MS.simplifyWithAttributes(ind, V, 8, AT, 8, [.2, .2, .2, .1, .1], null, target, 0.2, ['Permissive']); ind = r2; } }
      const key = src + '/' + mn; const sz = Math.max(256, o.tex >> (I.length / 3 / total < 0.02 && !/canvas|art/.test(mn) ? 1 : 0)); const T = tiles.get(key); if (!T) tiles.set(key, { m, size: /canvas/.test(mn) ? 1024 : sz, mn }); else T.size = Math.max(T.size, sz);
      const map = new Map(); for (const i of ind) { let j = map.get(i); if (j === undefined) { j = pos.length / 3; map.set(i, j); pos.push(V[i * 8], V[i * 8 + 1], V[i * 8 + 2]); nor.push(V[i * 8 + 3], V[i * 8 + 4], V[i * 8 + 5]); uv.push(V[i * 8 + 6], V[i * 8 + 7]); mat.push(key); } idx.push(j); }
    } }
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; const used = new Set(idx); for (const i of used) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i * 3 + k]); hi[k] = Math.max(hi[k], pos[i * 3 + k]); }
  const S = [].concat(o.scale ?? 1); while (S.length < 3) S.push(S[0]); const off = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
  for (let i = 0; i < pos.length; i++) pos[i] = (pos[i] - off[i % 3]) * S[i % 3];
  props[id] = { o, flames: flames.map(f => [0, 1, 2].map(k => +((f[k] / f[3] - off[k]) * S[k]).toFixed(4))), pos, nor, uv, mat, idx, size: [0, 1, 2].map(k => (hi[k] - lo[k]) * S[k]) };
}

// ---- books: 16 cloth-bound designs on one 1024 layer
const BC = ['#5b1a1c', '#1d3a4a', '#23442f', '#6b4a1f', '#2a2434', '#7a2f1c', '#d8c9a6', '#14282c', '#8a6a2c', '#3d1626', '#31506b', '#4c5a34', '#b9502b', '#e3d8c0', '#20201f', '#6d2a3f'];
{ let g = ''; BC.forEach((c, i) => { const x = (i & 3) * 256, y = (i >> 2) * 256, light = i === 6 || i === 13, k = light ? '#5a2f1e' : '#cda24e'; const B = [30, 44, 188, 214, 226].map((q, j) => (i * 7 + j * 3) % 4 ? `<rect x="${x + 3}" y="${y + q + i % 5 * 3}" width="58" height="${j % 2 ? 2 : 4}" fill="${k}"/>` : '').join('');
  const words = 2 + i % 3; let w = ''; for (let j = 0; j < words; j++) { const ww = 22 + (i * 13 + j * 17) % 24; w += `<rect x="${x + 32 - ww / 2}" y="${y + 72 + j * 14}" width="${ww}" height="6" fill="${k}" opacity=".9"/>`; }
  const plate = i % 3 === 1 ? `<rect x="${x + 5}" y="${y + 62}" width="54" height="${words * 14 + 12}" fill="${light ? '#8a3a22' : '#15100c'}"/>` : '';
  g += `<rect x="${x}" y="${y}" width="256" height="256" fill="${c}"/>${B}${plate}${w}<rect x="${x + 82}" y="${y + 14}" width="156" height="228" fill="none" stroke="${k}" stroke-width="2" opacity=".75"/><rect x="${x + 88}" y="${y + 20}" width="144" height="216" fill="none" stroke="${k}" stroke-width="1" opacity=".5"/><circle cx="${x + 160}" cy="${y + 128}" r="${14 + i % 4 * 5}" fill="none" stroke="${k}" stroke-width="3" opacity=".8"/><path d="M${x + 160} ${y + 104 - i % 3 * 6} l12 24 l-12 24 l-12 -24z" fill="${k}" opacity=".8"/>`; });
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">${g}</svg>`)).png().toBuffer();
  tiles.set('books', { size: 1024, png }); tiles.set('paper', { size: 256 });
  for (let i = 0; i < 16; i++) { const t = [.030, .042, .024, .052, .036, .046, .028, .038, .056, .026, .034, .044, .03, .04, .05, .032][i], h = .19 + (i * 5 % 8) * .012, d = .135 + (i * 3 % 5) * .009, pos = [], nor = [], uv = [], mat = [], idx = []; const ox = (i & 3) / 4, oy = (i >> 2) / 4;
    const quad = (P, n, U, m) => { const b = pos.length / 3; for (let k = 0; k < 4; k++) { pos.push(...P[k]); nor.push(...(n[0].length ? n[k] : n)); uv.push(...U[k]); mat.push(m); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    const bx = (x0, x1, y0, y1, z0, z1, U, m) => { const F = [[[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1]], [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1]], [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0]], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0]], [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0]], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0]]]; for (const f of F) quad(f.slice(0, 4), f[4], U, m); };
    const W = (a, b, c, e) => [[ox + a / 4, oy + e / 4], [ox + b / 4, oy + e / 4], [ox + b / 4, oy + c / 4], [ox + a / 4, oy + c / 4]]; const bd = .0028; // spine at +z
    bx(-t / 2, -t / 2 + bd, 0, h, -d / 2, d / 2 - .004, W(.28, .98, .02, .98), 'books'); bx(t / 2 - bd, t / 2, 0, h, -d / 2, d / 2 - .004, W(.28, .98, .02, .98), 'books');
    const n = 6; for (let k = 0; k < n; k++) { const a = k / n, b = (k + 1) / n, z = u => d / 2 - .004 + Math.sin(u * Math.PI) * t * .2, X = u => -t / 2 + u * t, N = u => { const q = Math.cos(u * Math.PI) * Math.PI * .2; const l = Math.hypot(q, 1); return [-q / l, 0, 1 / l]; }; quad([[X(a), 0, z(a)], [X(b), 0, z(b)], [X(b), h, z(b)], [X(a), h, z(a)]], [N(a), N(b), N(b), N(a)], W(a * .24 + .005, b * .24 + .005, .02, .98), 'books'); }
    bx(-t / 2 + bd, t / 2 - bd, .004, h - .004, -d / 2 + .004, d / 2 - .001, [[0, 0], [1, 0], [1, 1], [0, 1]], 'paper');
    props['book' + i] = { o: { mass: +(t * h * d * 620).toFixed(3), mat: 'book', hulls: 1 }, pos, nor, uv, mat, idx, size: [t, h, d], cub: true }; } }

// ---- atlas: power-of-two tiles in 1024 layers
const layers = []; const alloc = size => { for (let l = 0; ; l++) { layers[l] ??= new Uint8Array(16); const n = size / 256; for (let y = 0; y + n <= 4; y += n) for (let x = 0; x + n <= 4; x += n) { let ok = true; for (let j = 0; j < n && ok; j++) for (let i = 0; i < n; i++) if (layers[l][(y + j) * 4 + x + i]) { ok = false; break; } if (ok) { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) layers[l][(y + j) * 4 + x + i] = 1; return { l, x: x * 256, y: y * 256, size }; } } } };
tiles.set('swatch', { size: 256 }); const SW = { wood: [150, 98, 58], ceramic: [226, 220, 208], stone: [205, 200, 192], cloth: [196, 142, 84], glass: [40, 70, 44], brass: [140, 100, 50], rubber: [90, 80, 70], fruit: [230, 200, 120] }; const SWK = Object.keys(SW);
for (const t of [...tiles.values()].sort((a, b) => b.size - a.size)) t.at = alloc(t.size);
const A = layers.map(() => Buffer.alloc(L * L * 3)), Nn = layers.map(() => Buffer.alloc(L * L * 3));
const raw = async (tex, s, ch = 4) => tex ? (await sharp(Buffer.from(tex.getImage())).resize(s, s, { kernel: 'lanczos3', fit: 'fill' }).ensureAlpha().raw().toBuffer()) : null;
for (const [key, t] of tiles) { const s = t.size, { l, x, y } = t.at; let d, n, r, f = [1, 1, 1, 1], rf = 1, mf = 1, alpha = false, solid = null;
  if (t.m) { const m = t.m; d = await raw(m.getBaseColorTexture(), s); n = await raw(m.getNormalTexture(), s); r = await raw(m.getMetallicRoughnessTexture(), s); f = m.getBaseColorFactor(); rf = m.getRoughnessFactor(); mf = m.getMetallicFactor(); alpha = m.getAlphaMode() !== 'OPAQUE'; solid = GLASSCOL[t.mn]; }
  const glassy = !!solid; if (t.png) d = await sharp(t.png).ensureAlpha().raw().toBuffer();
  for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) { const a = (j * s + i) * 4, b = ((y + j) * L + x + i) * 3; let c, ro, me, nx = 128, ny = 128;
    if (key === 'swatch') { const q = SWK[(i >> 6) + ((j >> 7) << 2)] ?? 'wood'; const v = 1 + (rnd() - .5) * .12 + (q === 'wood' ? Math.sin(j * 1.7) * .08 : 0); c = SW[q].map(z => z * v); ro = q === 'glass' ? .08 : q === 'ceramic' ? .75 : .85; me = 0; }
    else if (key === 'paper') { const v = 208 + ((i * 7) % 5) * 4 - ((i % 23) < 2 ? 22 : 0) + rnd() * 8; c = [v, v * .93, v * .78]; ro = .95; me = 0; }
    else if (key === 'books') { const v = .86 + rnd() * .2; c = [d[a] * v, d[a + 1] * v, d[a + 2] * v]; const gold = d[a] > 170 && d[a + 2] < 110; ro = gold ? .32 : .78; me = gold ? 1 : 0; nx = 128 + (rnd() - .5) * 16; ny = 128 + (rnd() - .5) * 16; }
    else { const ao = r ? .45 + .55 * r[a] / 255 : 1; c = solid ?? (d ? [d[a] * ao, d[a + 1] * ao, d[a + 2] * ao] : f.slice(0, 3).map(v => 255 * v ** .4545)); ro = glassy ? .07 : r ? r[a + 1] / 255 * rf : rf; me = glassy ? 0 : r ? r[a + 2] / 255 * mf : 0; if (n) { nx = Math.max(40, n[a]); ny = Math.max(2, n[a + 1]); } if (alpha && d && d[a + 3] < 110) nx = 0; }
    A[l][b] = Math.min(255, c[0]); A[l][b + 1] = Math.min(255, c[1]); A[l][b + 2] = Math.min(255, c[2]); Nn[l][b] = nx; Nn[l][b + 1] = ny; Nn[l][b + 2] = Math.round(me > .5 ? 255 - ro * 126 : ro * 126); } }
for (let l = 0; l < layers.length; l++) { const im = b => sharp(b, { raw: { width: L, height: L, channels: 3 } }); await im(A[l]).webp({ quality: 86 }).toFile(`${OUT}/a${l}.webp`); await im(Nn[l]).avif({ quality: 68, chromaSubsampling: '4:4:4', effort: 3 }).toFile(`${OUT}/n${l}.avif`); }
console.log('layers', layers.length);

// ---- room shell textures (albedo + roughness in alpha, normals)
const shell = ['herringbone_parquet', 'dark_wood', 'velour_velvet', 'plastered_wall'];
for (let i = 0; i < shell.length; i++) { const f = k => sharp(`raw/tex/${shell[i]}_${k}.jpg`).resize(L, L); await f('diff').webp({ quality: 88 }).toFile(`${OUT}/s${i}.webp`); const n = await f('nor').removeAlpha().raw().toBuffer(), r = await f('rough').greyscale().raw().toBuffer(); for (let q = 0; q < L * L; q++) n[q * 3 + 2] = r[q]; await sharp(n, { raw: { width: L, height: L, channels: 3 } }).avif({ quality: 66, chromaSubsampling: '4:4:4', effort: 3 }).toFile(`${OUT}/sn${i}.avif`); }
{ // rug: procedural Persian design, four-fold symmetric
  const C = { r: [112, 22, 24], n: [20, 34, 58], c: [214, 190, 146], g: [170, 112, 44], t: [44, 84, 82], d: [62, 14, 20] }, b = Buffer.alloc(L * L * 3), nb = Buffer.alloc(L * L * 3); const A = 4 / 2.7;
  for (let y = 0; y < L; y++) for (let x = 0; x < L; x++) { const u = Math.abs((x >> 1) * 2 + 1 - L / 2) / (L / 2) * A, v = Math.abs((y >> 1) * 2 + 1 - L / 2) / (L / 2); const e = Math.min(A - u, 1 - v); let c; const fl = (px, pz, s, k, r0) => { const a = Math.atan2(pz, px), r = Math.hypot(px, pz) / s; return r < r0 + .35 * Math.cos(a * k); };
    const cell = (q, s) => ((q % s) + s) % s - s / 2;
    if (e < .018) c = C.d; else if (e < .035) c = C.g; else if (e < .05) c = C.n;
    else if (e < .25) { const along = (A - u < 1 - v) ? v : u, w = e - .15, p = cell(along + .06, .12); c = C.n; if (Math.abs(w + Math.sin(along * 26.2) * .045) < .006) c = C.g; if (fl(p, w, .05, 6, .62)) c = C.r; if (fl(p, w, .032, 6, .6)) c = C.c; if (Math.hypot(p, w) < .009) c = C.r; const p2 = cell(along, .12); if (Math.abs(p2) + Math.abs(w) * .6 < .022) c = C.t; if (Math.abs(p2) + Math.abs(w) * .6 < .01) c = C.c; }
    else if (e < .262) c = C.g; else if (e < .29) c = ((u + v) * 40 | 0) % 2 ? C.c : C.r; else if (e < .302) c = C.g;
    else { c = C.r; const R = Math.hypot(u * .86, v * 1.15), a = Math.atan2(v * 1.15, u * .86); const med = R + .035 * Math.cos(a * 12); const cx = cell(u + v * .5, .17), cy = cell(v, .15); if (fl(cx, cy, .034, 5, .6)) c = C.g; if (fl(cx, cy, .02, 5, .6)) c = C.n; if (Math.abs(Math.sin((u * 1.3 + Math.sin(v * 17) * .06) * 22)) < .05) c = C.d; const co = Math.hypot((A - .3 - u), (.7 - v) * 1.1) + .025 * Math.cos(Math.atan2(.7 - v, A - .3 - u) * 10); if (co < .36) { c = C.n; if (fl(cell(u, .1), cell(v, .1), .03, 6, .6)) c = C.c; } if (Math.abs(co - .36) < .009) c = C.c;
      if (med < .46) c = C.n; if (Math.abs(med - .46) < .011) c = C.c; if (med < .4 && Math.sin(a * 16) * Math.sin(R * 60) > .35) c = C.g; if (med < .27) c = C.c; if (med < .255) c = C.r; if (med < .24 && fl(cell(a * .2, .1047), R - .19, .035, 6, .6)) c = C.c; if (med < .13) c = C.g; if (med < .118) c = C.n; if (R < .07 + .02 * Math.cos(a * 8)) c = C.c; }
    const o = (y * L + x) * 3, kn = .72 + .3 * rnd() + (((x >> 1) + (y >> 1)) & 1) * .06; for (let k = 0; k < 3; k++) b[o + k] = Math.min(255, c[k] * kn); nb[o] = 128 + (rnd() - .5) * 90; nb[o + 1] = 128 + (rnd() - .5) * 90; nb[o + 2] = 245; }
  await sharp(b, { raw: { width: L, height: L, channels: 3 } }).webp({ quality: 88 }).toFile(`${OUT}/s4.webp`); await sharp(nb, { raw: { width: L, height: L, channels: 3 } }).blur(.6).avif({ quality: 60, chromaSubsampling: '4:4:4', effort: 3 }).toFile(`${OUT}/sn4.avif`); }

// ---- hulls
const dirs = Array.from({ length: 40 }, (_, i) => { const y = 1 - 2 * (i + .5) / 40, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r]; });
for (const k of [0, 1, 2]) for (const s of [1, -1]) { const d = [0, 0, 0]; d[k] = s; dirs.push(d); } for (let i = 0; i < 8; i++) dirs.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]);
const sup = (pts, d) => { let b = -1e9, p; for (const q of pts) { const v = q[0] * d[0] + q[1] * d[1] + q[2] * d[2]; if (v > b + 1e-7) { b = v; p = q; } } return [b, p]; };
const fdirs = [...dirs, ...Array.from({ length: 24 }, (_, i) => [-1, 1].flatMap(y => [[Math.cos(i * .2618) * .5, y, Math.sin(i * .2618) * .5]])).flat()].map(d => { const l = Math.hypot(...d); return d.map(v => v / l); });
// greedy hull reduction: keep adding the point that closes the largest gap to the true support function
const extreme = (pts, max = 40) => { const full = fdirs.map(d => sup(pts, d)), sel = new Map(), cur = fdirs.map(() => -1e9); while (sel.size < max) { let g = 6e-4, k = -1; full.forEach((f, i) => { const e = Math.min(f[0] - cur[i], 9) * (Math.abs(fdirs[i][1]) > .99 ? 4 : 1); if (e > g) { g = e; k = i; } }); if (k < 0) break; const p = full[k][1].map(v => +v.toFixed(4)); sel.set(p.join(), p); fdirs.forEach((d, i) => { cur[i] = Math.max(cur[i], p[0] * d[0] + p[1] * d[1] + p[2] * d[2] + 1e-4); }); } return [...sel.values()]; };
for (const [id, p] of Object.entries(props)) if (p.o.hulls > 1) { const f = `raw/work/${id}.json`, s = JSON.stringify({ v: p.pos.map(v => +v.toFixed(5)), i: p.idx, n: p.o.hulls }); if (!fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== s) { fs.writeFileSync(f, s); fs.rmSync(`raw/work/${id}.hulls.json`, { force: true }); } }
execFileSync(process.env.PYTHON || 'python3', ['tools/hulls.py'], { stdio: 'inherit' });

// ---- fracture: Voronoi cells, triangle soup clipped plane by plane with caps
const lerpV = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const hash = p => Math.round(p[0] * 2e4) + ',' + Math.round(p[1] * 2e4) + ',' + Math.round(p[2] * 2e4);
function clip(soup, n, d, cap) { // keep n.x <= d; polygon verts: [x,y,z,nx,ny,nz,u,v,matKey]
  const out = [], segs = [];
  for (const T of soup) { const s = T.v.map(v => v[0] * n[0] + v[1] * n[1] + v[2] * n[2] - d); if (s.every(x => x <= 0)) { out.push(T); continue; } if (s.every(x => x > 0)) continue;
    const poly = [], cut = []; for (let i = 0; i < 3; i++) { const j = (i + 1) % 3; if (s[i] <= 0) poly.push(T.v[i]); if ((s[i] <= 0) !== (s[j] <= 0)) { const lo = s[i] <= 0; const c = lo ? lerpV(T.v[i], T.v[j], s[i] / (s[i] - s[j])) : lerpV(T.v[j], T.v[i], s[j] / (s[j] - s[i])); poly.push(c); cut.push(c); } }
    for (let i = 1; i + 1 < poly.length; i++) out.push({ v: [poly[0], poly[i], poly[i + 1]], m: T.m }); if (cut.length === 2) segs.push(cut); }
  if (!segs.length) return out;
  const adj = new Map(), P = new Map(); for (const [a, b] of segs) { const ha = hash(a), hb = hash(b); if (ha === hb) continue; P.set(ha, a); P.set(hb, b); (adj.get(ha) ?? adj.set(ha, new Set).get(ha)).add(hb); (adj.get(hb) ?? adj.set(hb, new Set).get(hb)).add(ha); }
  const loops = []; while (adj.size) { let h = [...adj].find(e => e[1].size === 1)?.[0] ?? adj.keys().next().value; const loop = [h]; while (true) { const s = adj.get(h); const nx = s && s.values().next().value; if (nx === undefined) break; s.delete(nx); if (!s.size) adj.delete(h); const t = adj.get(nx); if (t) { t.delete(h); if (!t.size) adj.delete(nx); } h = nx; if (h === loop[0]) break; loop.push(h); } if (!adj.get(loop[0])?.size) adj.delete(loop[0]); if (loop.length > 2) { const a = P.get(loop[0]), b = P.get(loop.at(-1)); const per = loop.reduce((s, h, i) => s + (i ? Math.hypot(...[0, 1, 2].map(k => P.get(h)[k] - P.get(loop[i - 1])[k])) : 0), 0); if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < per * .4) loops.push(loop.map(h => P.get(h))); } }
  const u = Math.abs(n[1]) < .9 ? [n[2], 0, -n[0]] : [0, -n[2], n[1]], ul = Math.hypot(...u); u.forEach((v, i) => u[i] = v / ul); const w = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const L2 = loops.map(lp => { const q = lp.map(p => [p[0] * u[0] + p[1] * u[1] + p[2] * u[2], p[0] * w[0] + p[1] * w[1] + p[2] * w[2]]); let a = 0; q.forEach((p, i) => { const r = q[(i + 1) % q.length]; a += p[0] * r[1] - r[0] * p[1]; }); return { q, a: Math.abs(a / 2), lp }; }).filter(l => l.a > 1e-7).sort((a, b) => b.a - a.a);
  const inside = (p, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > p[1]) !== (q[j][1] > p[1]) && p[0] < (q[j][0] - q[i][0]) * (p[1] - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; };
  L2.forEach((l, i) => { const par = L2.slice(0, i).filter(k => inside(l.q[0], k.q)); l.depth = par.length; l.par = par.at(-1); l.holes = []; if (l.depth & 1) l.par.holes.push(l); });
  for (const l of L2) if (!(l.depth & 1)) { const all = [l, ...l.holes], pts = all.flatMap(k => k.lp), flat = all.flatMap(k => k.q).flat(), hs = []; let c = l.q.length; for (const h of l.holes) { hs.push(c); c += h.q.length; }
    const t = earcut(flat, hs); for (let i = 0; i < t.length; i += 3) { const v = [0, 1, 2].map(k => { const p = pts[t[i + k]]; return [p[0], p[1], p[2], n[0], n[1], n[2], cap[0] + (rnd() - .5) * .1, cap[1] + (rnd() - .5) * .1]; }); const e1 = v[1].slice(0, 3).map((x, k) => x - v[0][k]), e2 = v[2].slice(0, 3).map((x, k) => x - v[0][k]); const g = (e1[1] * e2[2] - e1[2] * e2[1]) * n[0] + (e1[2] * e2[0] - e1[0] * e2[2]) * n[1] + (e1[0] * e2[1] - e1[1] * e2[0]) * n[2]; if (g < 0) v.reverse(); out.push({ v, m: 'swatch' }); } }
  return out;
}
const chunksV = [], chunksI = []; let vo = 0, io2 = 0; const manifest = { layers: layers.length, props: {} };
function emit(soup) { // -> {v0,vc,i0,ic}
  const map = new Map(), V = [], I = []; for (const T of soup) for (const v of T.v) { const k = v.map(x => Math.round(x * 1e4)).join() + T.m; let i = map.get(k); if (i === undefined) { i = V.length; map.set(k, i); V.push([v, T.m]); } I.push(i); }
  const b = Buffer.alloc(V.length * 20); V.forEach(([v, m], i) => { const { l, x, y, size } = tiles.get(m).at; const o = i * 20; b.writeFloatLE(v[0], o); b.writeFloatLE(v[1], o + 4); b.writeFloatLE(v[2], o + 8); const nl = Math.hypot(v[3], v[4], v[5]) || 1; for (let k = 0; k < 3; k++) b.writeInt8(Math.max(-127, Math.min(127, Math.round(v[3 + k] / nl * 127))), o + 12 + k); b.writeInt8(/^Chandelier_01\/lamps/.test(m) ? l + 64 : l, o + 15);
    const c = (t, p) => Math.max(0, Math.min(65535, Math.round((p + Math.max(.5, Math.min(size - .5, t * size))) / L * 65535))); b.writeUInt16LE(c(v[6], x), o + 16); b.writeUInt16LE(c(v[7], y), o + 18); });
  const ib = Buffer.from(new Uint32Array(I).buffer); const r = [vo, V.length, io2, I.length]; chunksV.push(b); chunksI.push(ib); vo += V.length; io2 += I.length; return r;
}
const hullMesh = pts => { const h = new ConvexHull().setFromPoints(pts.map(p => new Vector3(...p))); const ids = new Map(pts.map((p, i) => [p.join(), i])); const t = []; for (const f of h.faces) { const e = []; let q = f.edge; do { e.push(ids.get(q.head().point.toArray().join())); q = q.next; } while (q !== f.edge); for (let i = 1; i + 1 < e.length; i++) t.push(e[0], e[i], e[i + 1]); } return t; };
const packHull = pts => ({ p: pts.flat().map(v => +v.toFixed(4)), t: hullMesh(pts) });
let tt = 0, ft = 0;
for (const [id, p] of Object.entries(props)) { const { o } = p; const V = i => [p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2], p.nor[i * 3], p.nor[i * 3 + 1], p.nor[i * 3 + 2], p.uv[i * 2], p.uv[i * 2 + 1]]; const soup = []; for (let i = 0; i < p.idx.length; i += 3) soup.push({ v: [V(p.idx[i]), V(p.idx[i + 1]), V(p.idx[i + 2])], m: p.mat[p.idx[i]] });
  const e = manifest.props[id] = { size: p.size.map(v => +v.toFixed(4)), mass: o.mass, mat: o.mat, g: emit(soup), hulls: [], frags: [], flames: p.flames?.length ? p.flames : undefined }; tt += p.idx.length / 3;
  const all = []; const leafy = soup.filter(T => /leaves/.test(T.m)), body = soup.filter(T => !/leaves|rigging|sails/.test(T.m)); for (const T of (body.length ? body : soup)) for (const v of T.v) all.push(v.slice(0, 3));
  if (o.hulls > 1) e.hulls = JSON.parse(fs.readFileSync(`raw/work/${id}.hulls.json`)).map(h => extreme(h, 20)).filter(h => h.length > 3).map(packHull); else e.hulls = [packHull(extreme(all))]; if (p.cub) e.cub = true; if (o.ball) e.ball = p.size[1] / 2;
  if (o.top) { // tray tables: a solid slab at the visible surface, nothing collides with the rim
    const hs = []; for (let gx = -3; gx <= 3; gx++) for (let gz = -3; gz <= 3; gz++) { const x = gx / 3 * p.size[0] * .3 + .0013, z = gz / 3 * p.size[2] * .3 + .0017; let y = -1; for (const T of soup) { const [A, B, C] = T.v; const d = (B[2] - C[2]) * (A[0] - C[0]) + (C[0] - B[0]) * (A[2] - C[2]); if (Math.abs(d) < 1e-12) continue; const u = ((B[2] - C[2]) * (x - C[0]) + (C[0] - B[0]) * (z - C[2])) / d, v = ((C[2] - A[2]) * (x - C[0]) + (A[0] - C[0]) * (z - C[2])) / d; if (u >= 0 && v >= 0 && u + v <= 1) y = Math.max(y, u * A[1] + v * B[1] + (1 - u - v) * C[1]); } hs.push(y); }
    hs.sort((a, b) => a - b); const y = hs[hs.length >> 1], n = 16; e.top = +y.toFixed(4); e.hulls = e.hulls.map(h => { const q = []; for (let i = 0; i < h.p.length; i += 3) q.push([h.p[i], Math.min(h.p[i + 1], y - .004), h.p[i + 2]]); return extreme(q, 20); }).filter(h => Math.max(...h.map(v => v[1])) - Math.min(...h.map(v => v[1])) > .004).flatMap(h => { try { return [packHull(h)]; } catch { return []; } });
    const slab = []; for (let i = 0; i < n; i++) { const a = i / n * 6.28319 + .19635, sx = o.top === 'round' ? 1 : 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))); for (const v of [y, y - .03]) slab.push([Math.cos(a) * sx * p.size[0] * .485, v, Math.sin(a) * sx * p.size[2] * .485]); } if (o.top !== 'round') { slab.length = 0; for (const a of [-1, 1]) for (const c of [-1, 1]) for (const v of [y, y - .03]) slab.push([a * p.size[0] * .485, v, c * p.size[2] * .485]); } e.hulls.push(packHull(slab)); console.log(id, 'top', y.toFixed(3), 'of', p.size[1].toFixed(3)); }
  if (o.frac) { const si = p.size, m = Math.max(...si), seeds = []; const pick = () => { const T = soup[Math.floor(rnd() * soup.length)]; const c = [0, 1, 2].map(k => (T.v[0][k] + T.v[1][k] + T.v[2][k]) / 3); return c.map((v, k) => v * .92 + (k === 1 ? si[1] * .04 : 0) + (rnd() - .5) * m * .05); };
    while (seeds.length < o.frac) { let best, bd = -1; for (let c = 0; c < 6; c++) { const q = pick(); const d = seeds.length ? Math.min(...seeds.map(s => Math.hypot(...s.map((v, k) => v - q[k])))) : 1; if (d > bd) { bd = d; best = q; } } seeds.push(best); }
    const sw = SWK.indexOf(o.mat); const cap = [((sw & 3) + .5) / 4, ((sw >> 2) + .5) / 2].map((v, i) => v);
    for (const s of seeds) { let cell = soup; for (const q of seeds) { if (q === s) continue; const n = q.map((v, k) => v - s[k]), l = Math.hypot(...n); n.forEach((v, k) => n[k] = v / l); const mid = q.map((v, k) => (v + s[k]) / 2); const d = mid[0] * n[0] + mid[1] * n[1] + mid[2] * n[2]; cell = clip(cell, n, d, cap); if (!cell.length) break; }
      if (cell.length < 4) continue; const pts = extreme(cell.flatMap(T => T.v.map(v => v.slice(0, 3))), 16); if (pts.length < 5) continue; let h; try { h = packHull(pts); } catch { continue; } if (h.t.length < 12) continue; e.frags.push({ g: emit(cell), h }); ft += cell.length; } }
  if (process.env.V) console.log(id, p.idx.length / 3, p.size.map(v => v.toFixed(2)).join('x'), 'hulls', e.hulls.length, 'frags', e.frags.length);
}
manifest.vcount = vo; manifest.icount = io2; fs.writeFileSync(`${OUT}/geo.bin`, Buffer.concat([...chunksV, ...chunksI])); fs.writeFileSync(`${OUT}/props.json`, JSON.stringify(manifest));
console.log('tris', tt, 'frag tris', ft, 'verts', vo);
