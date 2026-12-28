// Land surface. The simulated region is X_MIN..X_MAX by Z_MIN..0, z = 0 being the cut face towards the viewer.
export const X_MIN = -64, X_MAX = 64, Z_MIN = -20, Z_MAX = 0;
export const NX = 257, NZ = 41, STEP = 0.5;

function hash(x, y, s) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let u = x - xi, v = y - yi;
  u = u * u * u * (u * (u * 6 - 15) + 10); v = v * v * v * (v * (v * 6 - 15) + 10);
  const a = hash(xi, yi, s), b = hash(xi + 1, yi, s), c = hash(xi, yi + 1, s), d = hash(xi + 1, yi + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, s, oct = 4) {
  let a = 0.5, f = 0;
  for (let i = 0; i < oct; i++) { f += a * (noise(x, y, s + i) * 2 - 1); x *= 2.03; y *= 2.03; a *= 0.5; }
  return f;
}
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };

// Rest shape: two lakes and two uplands along a valley, open country behind.
export function baseHeight(x, z, seed) {
  const near = smooth(-14, -2, z);
  let h = 1.7 + 2.5 * fbm(x * 0.03, z * 0.034, seed, 4) + 0.45 * fbm(x * 0.13, z * 0.13, seed + 9, 3);
  h -= (6.6 - near) * Math.exp(-(((x + 15) / (9.5 + 0.10 * Math.min(60, -z))) ** 2));
  h -= 5.6 * Math.exp(-(((x - 52) / 9) ** 2));
  h += 3.0 * Math.exp(-(((x - 25) / 9) ** 2)) + 4.2 * Math.exp(-(((x + 46) / 10) ** 2));
  const back = smooth(-22, -66, z), side = 1 - Math.exp(-(((x + 15) / 22) ** 2));
  h += back * side * (2.2 + 9 * Math.abs(fbm(x * 0.021, z * 0.026, seed + 31, 4)));
  return h;
}

export class Terrain {
  constructor(seed) {
    this.seed = seed;
    this.h = new Float32Array(NX * NZ);
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) this.h[j * NX + i] = baseHeight(X_MIN + i * STEP, Z_MIN + j * STEP, seed);
    this.version = 1;
  }
  at(x, z) {
    let u = (x - X_MIN) / STEP, v = (z - Z_MIN) / STEP;
    u = u < 0 ? 0 : u > NX - 1.001 ? NX - 1.001 : u; v = v < 0 ? 0 : v > NZ - 1.001 ? NZ - 1.001 : v;
    const i = u | 0, j = v | 0, k = j * NX + i, h = this.h;
    u -= i; v -= j;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + NX] * (1 - u) + h[k + NX + 1] * u) * v;
  }
  pull(x, z, amount, radius) {
    const r2 = radius * radius * 6;
    for (let j = 0; j < NZ; j++) {
      const dz = Z_MIN + j * STEP - z;
      for (let i = 0; i < NX; i++) {
        const dx = X_MIN + i * STEP - x, d2 = dx * dx + dz * dz;
        if (d2 > r2) continue;
        const k = j * NX + i;
        this.h[k] = Math.min(17, Math.max(-9, this.h[k] + amount * Math.exp(-d2 / (radius * radius))));
      }
    }
    this.version++;
  }
  crater(x, z, r) {
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const d = Math.hypot(X_MIN + i * STEP - x, Z_MIN + j * STEP - z) / r;
      if (d > 2.2) continue;
      const k = j * NX + i;
      this.h[k] += d < 1 ? -r * 0.42 * (1 - d * d) + r * 0.13 * d * d : r * 0.13 * Math.exp(-(d - 1) * 3.5);
      this.h[k] = Math.max(-9, this.h[k]);
    }
    this.version++;
  }
}
