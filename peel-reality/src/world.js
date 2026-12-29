// The world. Every surface in it is a function S(u, v) from the unit square to space.
// This file only evaluates those functions on grids; nothing here was modelled or scanned.
import { PATCHES, POINTS } from './teapot.js';
import { add, sub, mul, dot, cross, norm } from './gl.js';
import { SUN } from './light.js';

export const MAT = { table: 0, wall: 1, teapot: 2, cup: 3, tea: 4, lemon: 5, flesh: 6, vase: 7, bract: 8, leaf: 9, stem: 10, curtain: 11, sea: 12, island: 13, flower: 14, sill: 15 };
export const EQ = { glass: 11, star: 12, loose: 13, bezier: 0, revolve: 1, lemon: 2, curtain: 3, sea: 4, tube: 5, petal: 6, plane: 7, arch: 8, island: 9, disc: 10 };

const { sin, cos, PI, abs, pow, sqrt, exp, min, max } = Math;
const TAU = 2 * PI, GOLDEN = PI * (3 - sqrt(5));
const mix = (a, b, t) => a + (b - a) * t, mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const smooth = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export function rng(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// The window behind the curtain
export const PANE = { x0: -4.75, x1: -2.12, y0: 0.75, y1: 5.1 };
// Half the width of a bougainvillea bract of length s
export const bract = (s, v) => 0.5 * s * pow(sin(PI * pow(v, 0.6)), 1.15) + 0.003;
// A tulip-shaped tea glass; h runs from 0 at the foot to 1 at the rim
export const GLASS = { o: [1.0, 0.002, 0.95], H: 1.0, T: 0.032, floor: 0.1, level: 0.72 };
export const glassRadius = (h) => 0.355 + 0.055 * sin(5.2 * h - 0.35) + 0.12 * pow(h, 6);

// Curtain, also evaluated in GLSL (see curtain() in world.vert) with t running.
export const CURTAIN = { x: -5.0, w: 3.75, top: 6.4, bottom: 0.04, z: -2.3 };
export function curtain(u, v, t = 0) {
  const loose = 1 - v, C = CURTAIN;
  const gather = 1 - 0.1 * sin(PI * v) - 0.05 * v;
  const wind = loose * loose * (0.55 + 0.45 * sin(0.7 * t)) * 0.55;
  const fold = 0.17 * sin(44 * u + 1.1 * sin(3 * v)) + 0.07 * sin(83 * u + 2 + 2 * v) + 0.12 * loose * sin(17 * u - 1.3 * t + 3 * v);
  return [C.x + C.w * u * gather + 0.35 * wind * u + 0.03 * cos(44 * u), mix(C.bottom, C.top, v) + 0.05 * wind, C.z + fold * (0.75 + 0.4 * loose) + wind * (0.35 + u) * sin(1.9 * loose + 0.9)];
}

const bern = (t) => { const s = 1 - t; return [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]; };
export function bezierPatch(P) {
  return (u, v) => {
    const a = bern(u), b = bern(v), o = [0, 0, 0];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const w = a[i] * b[j], p = P[i * 4 + j]; o[0] += w * p[0]; o[1] += w * p[1]; o[2] += w * p[2]; }
    return o;
  };
}
// Catmull-Rom through profile points [r, y]
const profile = (pts) => (v) => {
  const n = pts.length - 1, x = min(v * n, n - 1e-6), i = Math.floor(x), t = x - i, p = (k) => pts[min(n, max(0, k))];
  return [0, 1].map((c) => { const a = p(i - 1)[c], b = p(i)[c], d = p(i + 1)[c], e = p(i + 2)[c]; return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); });
};
const revolve = (o, prof, scale = 1) => (u, v) => { const [r, y] = prof(v); return [o[0] + scale * r * cos(TAU * u), o[1] + scale * y, o[2] - scale * r * sin(TAU * u)]; };
const curve = (P) => (t) => { const b = bern(t), o = [0, 0, 0]; for (let i = 0; i < 4; i++) for (let c = 0; c < 3; c++) o[c] += b[i] * P[i][c]; return o; };
const frameAt = (C, t) => { const T = norm(sub(C(min(1, t + 1e-3)), C(max(0, t - 1e-3)))), N = norm(cross(abs(T[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], T)); return [T, N, cross(T, N)]; };
const tube = (C, r) => (u, v) => { const [, N, B] = frameAt(C, u), rho = typeof r === 'function' ? r(u) : r, a = TAU * v; return add(C(u), add(mul(N, rho * cos(a)), mul(B, rho * sin(a)))); };
const basis = (o, X, Y, Z) => (p) => add(o, add(mul(X, p[0]), add(mul(Y, p[1]), mul(Z, p[2]))));

export function surfaces() {
  const list = [], rand = rng(11);
  const put = (mat, eq, S, nu, nv, lw, lh, extra) => list.push({ mat, eq, S, nu, nv, lw, lh, ...extra });

  // Table and the wall with its arch
  put(MAT.table, EQ.plane, (u, v) => [mix(-14, 14, u), 0, mix(6.5, -2.93, v)], 110, 40, 460, 160, { ext: [28, 9.4] });
  const A = { x: 0.95, r: 2.75, spring: 1.75, z: -2.9, back: -3.75 };
  const archPoint = (u) => { // walks the opening: up the right side, over, down the left
    const side = A.spring, arc = PI * A.r, L = 2 * side + arc, s = u * L;
    if (s < side) return [A.x + A.r, s]; if (s > side + arc) return [A.x - A.r, L - s];
    const a = (s - side) / A.r; return [A.x + A.r * cos(a), A.spring + A.r * sin(a)];
  };
  const outer = (u) => { // the same walk on the wall's outer rectangle
    const [px, py] = archPoint(u), dx = px - A.x, dy = max(0, py - A.spring), W = 14, H = 7.5;
    const reach = dx < 0 ? A.x - PANE.x1 : W, k = dy > 0 ? min(reach / max(abs(dx), 1e-6), H / dy) : reach / abs(dx);
    return [A.x + dx * k, dy > 0 ? A.spring + dy * k : py];
  };
  const lip = 0.09;
  put(MAT.wall, EQ.arch, (u, v) => { const a = archPoint(u), b = outer(u), w = pow(v, 1.5), d = sqrt((a[0] - A.x) ** 2 + max(0, a[1] - A.spring) ** 2), o = [(a[0] - A.x) / d, max(0, a[1] - A.spring) / d]; return [mix(a[0] + o[0] * lip, b[0], w), mix(a[1] + o[1] * lip, b[1], w), A.z]; }, 96, 20, 256, 128, { ext: [12, 5] });
  put(MAT.wall, EQ.arch, (u, v) => { const a = archPoint(u), d = sqrt((a[0] - A.x) ** 2 + max(0, a[1] - A.spring) ** 2), o = [(a[0] - A.x) / d, max(0, a[1] - A.spring) / d], q = v * (PI / 2 + 1.2), c = min(q, PI / 2), e = max(0, q - PI / 2) / 1.2; return [a[0] + o[0] * lip * (1 - sin(c)), a[1] + o[1] * lip * (1 - sin(c)), mix(A.z - lip * (1 - cos(c)), A.back, e)]; }, 72, 10, 256, 48, { ext: [12, 1] });
  const { x0, x1, y0, y1 } = PANE, flat = (ax, ay, bx, by, nu, nv, lw, lh) => put(MAT.wall, EQ.plane, (u, v) => [mix(ax, bx, u), mix(ay, by, v), A.z], nu, nv, lw, lh, { ext: [bx - ax, by - ay] });
  flat(x0, 0, x1, y0, 12, 4, 64, 20); flat(x0, y1, x1, 9.25, 12, 12, 64, 80); flat(-14, 0, x0, 9.25, 20, 20, 128, 128);
  const reveal = (a, b) => put(MAT.wall, EQ.plane, (u, v) => [mix(a[0], b[0], u), mix(a[1], b[1], u), A.z - 0.7 * v], 12, 3, 48, 12, { ext: [3, 0.7] });
  reveal([x0, y0], [x1, y0]); reveal([x0, y1], [x1, y1]); reveal([x0, y0], [x0, y1]); reveal([x1, y0], [x1, y1]);
  const bar = (ax, ay, bx, by) => put(MAT.sill, EQ.plane, (u, v) => [mix(ax, bx, u), mix(ay, by, v), A.z - 0.35], 2, 2, 12, 12, { ext: [1, 1] }), mx = (x0 + x1) / 2;
  bar(mx - 0.05, y0, mx + 0.05, y1); for (const t of [0.34, 0.67]) bar(x0, mix(y0, y1, t) - 0.04, x1, mix(y0, y1, t) + 0.04);
  put(MAT.sill, EQ.plane, (u, v) => [mix(A.x - A.r, A.x + A.r, u), -0.003, mix(-2.9, A.back - 0.12, v)], 24, 5, 96, 24, { ext: [5.5, 1] });
  put(MAT.sill, EQ.plane, (u, v) => [mix(A.x - A.r, A.x + A.r, u), -0.5 * v, A.back - 0.12], 24, 2, 96, 12, { ext: [5.5, 0.5] });

  // Teapot: Newell's control points, turned upright and placed
  const T = { o: [-1.05, 0.012, 0.25], s: 0.52, a: -0.32 };
  const place = (p) => { const x = p[0] * T.s, y = p[2] * T.s, z = -p[1] * T.s; return [T.o[0] + x * cos(T.a) - z * sin(T.a), T.o[1] + y, T.o[2] + x * sin(T.a) + z * cos(T.a)]; };
  for (let i = 0; i < 32; i++) {
    const P = PATCHES.slice(i * 16, i * 16 + 16).map((k) => place(POINTS.slice(k * 3, k * 3 + 3)));
    const n = i < 4 ? [10, 4] : i < 12 ? [11, 9] : i < 16 ? [9, 8] : i < 20 ? [9, 8] : i < 28 ? [10, 7] : [10, 4];
    put(MAT.teapot, EQ.bezier, bezierPatch(P), n[1], n[0], 40, 40, { P, ext: [0.8, 0.8] });
  }

  // Tea glass: the radius is one formula, which the shader also marches rays through
  const cup = GLASS.o, turn = (r, h) => (u, v) => { const R = r(v); return [cup[0] + R * cos(TAU * u), cup[1] + GLASS.H * h(v), cup[2] - R * sin(TAU * u)]; };
  const { T: thick, floor: base, level } = GLASS, blown = { late: 1, ext: [2.4, 1] };
  put(MAT.cup, EQ.glass, turn((v) => glassRadius(v), (v) => v), 64, 34, 96, 48, blown);
  put(MAT.cup, EQ.glass, turn((v) => mix(glassRadius(1), glassRadius(1) - thick, v), (v) => 1 + 0.012 * sin(PI * v)), 64, 3, 48, 4, blown);
  put(MAT.cup, EQ.glass, turn((v) => glassRadius(mix(1, base, v)) - thick, (v) => mix(1, base, v)), 64, 30, 96, 48, blown);
  put(MAT.tea, EQ.disc, turn((v) => (glassRadius(level) - thick) * v, () => level), 48, 6, 32, 16, blown);

  // Lemons
  const lemonAt = (c, axis, R, cut) => {
    const Z = norm(axis), X = norm(cross([0.1, 1, 0.2], Z)), Y = cross(Z, X), at = basis(c, X, Y, Z);
    const S = (u, v) => { const f = (cut ? 0.5 : 1) * PI * v, r = R * sin(f) * (1 + 0.012 * sin(5 * TAU * u)); return at([r * cos(TAU * u), r * sin(TAU * u), R * (1.18 * cos(f) + 0.2 * pow(cos(f), 9))]); };
    put(MAT.lemon, EQ.lemon, S, 38, cut ? 14 : 27, 64, cut ? 32 : 56, { ext: [2.6, 1.6] });
    if (cut) put(MAT.flesh, EQ.disc, (u, v) => at([R * v * cos(TAU * u), -R * v * sin(TAU * u), 0]), 28, 5, 48, 32, { ext: [1, 0.5] });
  };
  lemonAt([-3.3, 0.47, 0.55], [1, 0.12, 0.45], 0.48);
  lemonAt([-3.0, 0.44, 1.75], [0.55, -0.1, -0.8], 0.45);
  lemonAt([-2.02, 0.4, 2.3], [0.62, 0.16, -0.95], 0.43, true);

  // Vase
  const vase = [2.75, 0, -0.75];
  put(MAT.vase, EQ.revolve, revolve(vase, profile([[0, 0.02], [0.3, 0], [0.42, 0.03], [0.62, 0.38], [0.7, 0.85], [0.56, 1.35], [0.3, 1.72], [0.25, 1.98], [0.34, 2.2], [0.35, 2.23], [0.31, 2.22], [0.2, 1.95], [0.2, 1.6]])), 56, 46, 144, 112, { ext: [3.6, 3] });

  // Bougainvillea: bracts in threes, placed along each branch at the golden angle
  const up = [0, 1, 0];
  const branch = (P, n0, flowers, leaves, r0) => {
    const C = curve(P);
    put(MAT.stem, EQ.tube, tube(C, (u) => r0 * (1 - 0.75 * u)), 22, 6, 48, 8, { ext: [3, 0.15], sway: 1, side: -1 });
    for (let k = 0; k < flowers + leaves; k++) {
      const isLeaf = k >= flowers, t = isLeaf ? mix(0.12, 0.8, (k - flowers + rand() * 0.6) / leaves) : mix(0.38, 1, pow((k + 0.5) / flowers, 0.8));
      const [Tn, N, B] = frameAt(C, t), a = (n0 + k) * GOLDEN, out = norm(add(add(mul(N, cos(a)), mul(B, sin(a))), mul(Tn, 0.35)));
      const base = add(C(t), mul(out, 0.02));
      if (isLeaf) {
        const X = norm(cross(out, up)), nrm = cross(X, out), L = mix(0.3, 0.46, rand()), at = basis(base, X, out, nrm), bend = mix(0.1, 0.35, rand());
        put(MAT.leaf, EQ.petal, (u, v) => { const w = 0.52 * 0.58 * L * pow(sin(PI * pow(v, 0.72)), 0.8) + 0.004, x = 2 * u - 1; return at([w * x, L * (v + 0.15), L * (0.22 * x * x * w / L * 3 - bend * v * v)]); }, 4, 6, 12, 14, { ext: [0.2, 0.4], sway: 1 });
      } else {
        const c = add(base, mul(out, mix(0.03, 0.4, rand()))), size = mix(0.26, 0.44, rand()) * (1.15 - 0.45 * t), spin = rand() * TAU;
        const dir = norm(add(out, [0.5 * (rand() - 0.5), 0.15, 0.35])), E1 = norm(cross(up, dir)), E2 = cross(dir, E1);
        for (let j = 0; j < 3; j++) {
          const q = spin + (j * TAU) / 3 + 0.35 * (rand() - 0.5), lean = mix(0.5, 0.95, rand()), rise = mix(0.75, 0.45, rand()), side = add(mul(E1, cos(q)), mul(E2, sin(q))), tang = add(mul(E1, -sin(q)), mul(E2, cos(q))), at = basis(c, tang, side, dir);
          put(MAT.bract, EQ.petal, (u, v) => { const w = bract(size, v), x = 2 * u - 1; return at([w * x, size * (lean * v + 0.02), size * (rise * sqrt(v) * (1 - 0.3 * v) + 0.3 * x * x * sin(PI * v) + 0.09 * x * sin(9 * v + 9 * q) * v - 0.09 * exp(-50 * x * x) * v * (1 - v) * 3 - 0.16 * v * v * v)]); }, 6, 7, 10, 10, { ext: [0.3, 0.3], sway: 1 });
        }
        if (rand() < 0.55) put(MAT.flower, EQ.star, (u, v) => { const R = v < 0.5 ? 0.012 : 0.01 + 0.066 * (v - 0.5) * (0.75 + 0.25 * cos(5 * TAU * u)), h = size * 0.62 * min(1, v * 2); return add(c, add(mul(dir, h + 0.01 * (v > 0.5 ? 1 : 0)), add(mul(E1, R * cos(TAU * u)), mul(E2, R * sin(TAU * u))))); }, 10, 4, 6, 6, { ext: [0.1, 0.1], sway: 1 });
      }
    }
  };
  const m = add(vase, [0, 2.05, 0]);
  branch([m, add(m, [-0.25, 1.25, 0.1]), add(m, [-1.1, 2.15, 0.3]), add(m, [-2.35, 1.75, 0.45])], 0, 40, 15, 0.04);
  branch([m, add(m, [0.15, 1.2, 0.2]), add(m, [0.55, 2.0, 0.3]), add(m, [1.55, 2.0, 0.5])], 70, 34, 13, 0.036);
  branch([m, add(m, [-0.1, 0.9, 0.35]), add(m, [-0.55, 1.35, 0.9]), add(m, [-1.15, 0.75, 1.25])], 130, 26, 11, 0.032);
  branch([m, add(m, [0.3, 0.8, 0.3]), add(m, [1.0, 1.0, 0.7]), add(m, [1.45, 0.1, 0.9])], 180, 24, 11, 0.032);
  // Fallen bracts on the table
  for (let k = 0; k < 9; k++) {
    const a = k * GOLDEN, r = 0.75 + 0.27 * k, o = [vase[0] - 0.4 + r * cos(a) * 0.9, 0.015, 0.95 + r * sin(a) * 0.55], q = rand() * TAU, s = mix(0.24, 0.34, rand());
    if (Math.hypot(o[0] - cup[0], o[2] - cup[2]) < 1.05) continue;
    put(MAT.bract, EQ.petal, (u, v) => { const w = bract(s, v), x = 2 * u - 1, y = s * v; return [o[0] + w * x * cos(q) - y * sin(q), o[1] + s * (0.3 * x * x * sin(PI * v) + 0.25 * v * v), o[2] + w * x * sin(q) + y * cos(q)]; }, 8, 8, 12, 12, { ext: [0.3, 0.3] });
  }

  put(MAT.curtain, EQ.curtain, (u, v) => curtain(u, v), 110, 52, 160, 160, { ext: [4, 6.4], curtain: 1 });

  // A palm outside the window. It is never seen in the picture, only its shadow on the curtain.
  const frond = (hit, far, dir, L, droop) => {
    const a = add(hit, mul(SUN, far)), d = norm(dir), C = curve([a, add(a, mul(d, L * 0.35)), add(add(a, mul(d, L * 0.7)), [0, -droop * 0.4, 0]), add(add(a, mul(d, L)), [0, -droop, 0])]);
    put(MAT.stem, EQ.tube, tube(C, (u) => 0.03 * (1 - 0.8 * u)), 14, 4, 0, 0, { ext: [3, 0.1], sway: 1 });
    for (let k = 0; k < 34; k++) for (const s of [-1, 1]) {
      const t = 0.08 + 0.9 * (k / 34), [Tn] = frameAt(C, t), face = norm(sub(SUN, mul(Tn, dot(SUN, Tn)))), side = mul(cross(Tn, face), s), out = norm(add(add(side, mul(Tn, 0.75)), mul(face, -0.25))), X = cross(out, face), len = 1.35 * pow(sin(PI * (0.12 + 0.82 * t)), 0.7), o = C(t);
      put(MAT.leaf, EQ.petal, (u, v) => { const w = 0.052 * pow(sin(PI * pow(v, 0.72)), 0.8) + 0.003; return add(o, add(mul(out, len * v), add(mul(X, w * (2 * u - 1)), mul(face, -0.25 * len * v * v)))); }, 1, 5, 0, 0, { ext: [0.1, 1], sway: 1 });
    }
  };
  frond([-2.7, 4.75, -2.3], 2.6, [-1, -0.42, 0], 2.7, 1.1);
  frond([-4.9, 3.1, -2.3], 3.2, [1, 0.12, 0], 2.3, 0.9);

  // Petals the wind can take. Stored around the origin; the vertex shader flies them (see loose() in shaders.js).
  for (let k = 0; k < 46; k++) { const z = mix(0.24, 0.36, rand()), f = rand(); put(MAT.bract, EQ.loose, (u, v) => { const w = bract(z, v), x = 2 * u - 1; return [w * x, z * (v - 0.5), z * (0.3 * x * x * sin(PI * v) + 0.3 * (v - 0.4) ** 2 + 0.08 * x * sin(9 * v + 6 * f))]; }, 6, 7, 0, 0, { ext: [0.3, 0.3], sway: 2 + k + 0.98 * f, late: 2 }); }

  // Outside: sea and two headlands. Not lightmapped, not traced.
  const SEA = -16;
  put(MAT.sea, EQ.sea, (u, v) => { const d = 6 * pow(420, v); return [(2 * u - 1) * (4 + d * 0.75) + 2, SEA, -d]; }, 120, 90, 0, 0, { ext: [1, 1], outside: 1 });
  const ridge = (x0, x1, z, h, seed) => put(MAT.island, EQ.island, (u, v) => {
    const x = mix(x0, x1, u), e = sin(PI * u) ** 0.7, w = 1 - v; let n = 0, a = 0.5, f = 3;
    for (let k = 0; k < 5; k++) { n += a * sqrt(sin(f * u + seed * (k + 1) + 1.7 * k + (k % 2 ? 2.6 : -1.9) * w) ** 2 + 0.03); a *= 0.52; f *= 2.03; }
    const top = h * e * (0.35 + 0.8 * n); return [x, SEA + top * sin(v * PI / 2), z + h * 1.4 * cos(v * PI / 2) * (0.6 + 0.4 * n) + 6 * n * (1 - v)];
  }, 220, 26, 0, 0, { ext: [1, 1], outside: 1 });
  ridge(-420, 190, -1500, 118, 2.2);
  ridge(20, 560, -900, 62, 5.1);
  return list;
}

export const ATLAS = 1024;
// Tessellates every surface into plain triangles. Vertex layout: position, normal, (u, v, surface extent), lightmap uv, (material, equation, sway, surface id).
export function tessellate() {
  const list = surfaces();
  // Shelf packing for lightmap charts
  const order = list.filter((s) => s.lw).sort((a, b) => b.lh - a.lh);
  let x = 1, y = 1, shelf = 0;
  for (const s of order) { if (x + s.lw + 2 > ATLAS) { x = 1; y += shelf + 2; shelf = 0; } s.lx = x; s.ly = y; x += s.lw + 2; shelf = max(shelf, s.lh); if (y + shelf > ATLAS) throw new Error('lightmap atlas is full'); }
  const used = y + shelf, height = Math.ceil(used / 4) * 4;
  list.sort((a, b) => (a.outside || 0) * 9 + (a.late || 0) - (b.outside || 0) * 9 - (b.late || 0)); // room, glass, loose petals, outside
  let tris = 0; for (const s of list) tris += s.nu * s.nv * 2;
  const n = tris * 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 4), lm = new Float32Array(n * 2), info = new Float32Array(n * 4);
  const verts = [], idx = new Uint32Array(n), one = { uv: [], lm: [], info: [], pos: [], nor: [] }; let base = 0, k = 0, inside = 0, solid = 0, loose = 0;
  list.forEach((s, id) => {
    if (s.late === 1 && !solid) solid = k; if (s.late === 2 && !inside) inside = k; if (s.outside && !loose) loose = k;
    const { S, nu, nv } = s, row = nu + 1, P = [], N = [], e = 1e-3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = S(u, v);
      const d = (uu, vv) => cross(sub(S(min(1, uu + e), vv), S(max(0, uu - e), vv)), sub(S(uu, min(1, vv + e)), S(uu, max(0, vv - e))));
      let c = d(u, v); if (Math.hypot(...c) < 1e-9) c = d(u, v < 0.5 ? v + 0.02 : v - 0.02);
      if (Math.hypot(...c) < 1e-9) c = d(u < 0.5 ? u + 0.02 : u - 0.02, v);
      P.push(p); N.push(norm(c)); one.pos.push(...p); one.nor.push(...N[N.length - 1]); one.uv.push(u, v, s.ext[0], s.ext[1]); one.lm.push(s.lw ? (s.lx + 0.5 + u * (s.lw - 1)) / ATLAS : 0, s.lw ? (s.ly + 0.5 + v * (s.lh - 1)) / height : 0); one.info.push(s.mat, s.eq, s.sway || 0, id); verts.push(p[0], p[1], p[2], s.mat, u, v, s.sway || 0, id, ...N[N.length - 1]);
    }
    const emit = (q) => {
      const i = q % row, j = (q / row) | 0, u = i / nu, v = j / nv;
      pos.set(P[q], k * 3); nor.set(N[q], k * 3); uv.set([u, v, s.ext[0], s.ext[1]], k * 4);
      if (s.lw) lm.set([(s.lx + 0.5 + u * (s.lw - 1)) / ATLAS, (s.ly + 0.5 + v * (s.lh - 1)) / height], k * 2);
      info.set([s.mat, s.eq, s.sway || 0, id], k * 4); idx[k] = base + q; k++;
    };
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * row + i, b = a + 1, c = a + row, d = c + 1; emit(a); emit(b); emit(d); emit(d); emit(c); emit(a); }
    base += P.length;
  });
  return { pos, nor, uv, lm, info, count: n, solid, inside, loose, tris, // vertex ranges: [0 solid glass inside petals loose outside count]
    surfaces: list, idx, one, verts: new Float32Array(verts), height };
}
