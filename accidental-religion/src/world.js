// The land: heightfield, river, villages, fields. Pure data, shared by the simulation and the renderer.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const hash = (x, y) => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
export function noise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  return mix(mix(hash(xi, yi), hash(xi + 1, yi), fx), mix(hash(xi, yi + 1), hash(xi + 1, yi + 1), fx), fy);
}
export function fbm(x, y, o = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < o; i++) {
    s += a * noise(x, y);
    n += a;
    a *= 0.5;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 9.7;
  }
  return s / n;
}

export const HALF = 200;
const CELL = 0.5;
const GN = (HALF * 2) / CELL + 1;

export const riverX = (z) => 4 + 15 * Math.sin(z * 0.024 + 0.4) + 5 * Math.sin(z * 0.061 + 2);
export const riverHalf = (z) => 5.2 + 1.3 * Math.sin(z * 0.047 + 1);
const riverSlope = (z) => (riverX(z + 0.5) - riverX(z - 0.5));
export const riverDist = (x, z) => Math.abs(x - riverX(z)) / Math.hypot(1, riverSlope(z)) - riverHalf(z);
export const riverSide = (x, z) => (x < riverX(z) ? -1 : 1);

export const VILLAGES = [
  { name: 'Oum', x: -34, z: 6, r: 25, level: 2.2, houses: 74, share: 0.4, arc: [2.05, 5.3], quarry: [-14, -44], style: 0 },
  { name: 'Tesh', x: 45, z: -4, r: 25, level: 2.6, houses: 74, share: 0.4, arc: [4.1, 7.35], quarry: [34, -52], style: 1 },
  { name: 'Ilva', x: -52, z: -112, r: 16, level: 8, houses: 40, share: 0.2, arc: [2.0, 6.0], quarry: [-22, -92], style: 2 },
];
// Where those who disagree with their village go to say so.
const GROUNDS = [[-1, 27], [28, 37], [-36, -84]];
const BRIDGE_Z = [1, -52, 62];

function rawHeight(x, z) {
  const n = fbm(x * 0.018 + 5, z * 0.018 + 3, 4);
  let h = 1.2 + n * 5.5;
  const r = Math.hypot(x * 0.92, Math.min(z, 0) * 0.98 + Math.max(z, 0) * 0.62);
  const rim = smooth(105, 330, r);
  const ridge = 1 - Math.abs(fbm(x * 0.011 + 40, z * 0.011 + 11, 5) * 2 - 1);
  h += rim * (26 + 95 * ridge * ridge) * (0.5 + 0.7 * smooth(80, -200, z));
  const far = smooth(260, 800, r);
  h += far * 120 * ridge;
  return h;
}

function height0(x, z) {
  let h = rawHeight(x, z);
  for (const v of VILLAGES) {
    const d = Math.hypot(x - v.x, z - v.z);
    h = mix(h, v.level, smooth(v.r * 2.7, v.r * 1.05, d) * 0.96);
  }
  const rd = riverDist(x, z);
  const bank = smooth(16, 1.5, rd);
  h = mix(h, 1.35, bank * 0.85);
  h -= smooth(1.6, -3.5, rd) * 3.1;
  return h;
}

export function buildWorld(seed = 7) {
  const R = rng(seed);
  const grid = new Float32Array(GN * GN);
  for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) grid[j * GN + i] = height0(i * CELL - HALF, j * CELL - HALF);

  const height = (x, z) => {
    const u = clamp((x + HALF) / CELL, 0, GN - 1.001), v = clamp((z + HALF) / CELL, 0, GN - 1.001);
    const i = u | 0, j = v | 0, fx = u - i, fy = v - j, k = j * GN + i;
    return (grid[k] * (1 - fx) + grid[k + 1] * fx) * (1 - fy) + (grid[k + GN] * (1 - fx) + grid[k + GN + 1] * fx) * fy;
  };
  const heightFar = (x, z) => (Math.abs(x) < HALF - 1 && Math.abs(z) < HALF - 1 ? height(x, z) : height0(x, z));

  const bridges = BRIDGE_Z.map((z) => {
    const x = riverX(z), half = riverHalf(z) + 3.4;
    return { x, z, half, w: 2.1, deck: 2.15 };
  });
  const onBridge = (x, z) => {
    for (const b of bridges) if (Math.abs(z - b.z) < b.w && Math.abs(x - b.x) < b.half) return b;
    return null;
  };
  const walkY = (x, z) => {
    const h = height(x, z);
    if (Math.abs(x - riverX(z)) < 12) {
      const b = onBridge(x, z);
      if (b) {
        const t = (x - b.x) / b.half;
        return Math.max(h, b.deck + 0.9 * (1 - t * t) - 0.25);
      }
    }
    return h;
  };

  const houses = [], fields = [], trees = [], villages = [];
  const clearOf = (x, z, r) => {
    for (const g of GROUNDS) if (Math.abs(x - g[0]) < 7 + r && Math.abs(z - g[1]) < 11 + r) return false;
    for (const h of houses) if (Math.hypot(h.x - x, h.z - z) < h.rad + r) return false;
    for (const f of fields) {
      const c = Math.cos(f.a), s = Math.sin(f.a), dx = x - f.x, dz = z - f.z;
      if (Math.abs(dx * c + dz * s) < f.w / 2 + r && Math.abs(-dx * s + dz * c) < f.l / 2 + r) return false;
    }
    for (const b of bridges) if (Math.abs(z - b.z) < 4 + r && Math.abs(x - b.x) < b.half + 5 + r) return false;
    return riverDist(x, z) > r + 2;
  };

  VILLAGES.forEach((d, vi) => {
    const v = { ...d, ground: { x: GROUNDS[vi][0], z: GROUNDS[vi][1] }, id: vi, houseIds: [], fieldIds: [], fires: [], plaza: null };
    const mid = (d.arc[0] + d.arc[1]) / 2;
    v.plaza = { x: d.x + Math.cos(mid) * (d.r + 17), z: d.z + Math.sin(mid) * (d.r + 17), r: 8 };
    // The monument stands at the far edge of the open ground so that it faces the sky-watcher.
    v.site = { x: d.x, z: d.z - d.r * 0.74 };
    let tries = 0;
    while (v.houseIds.length < d.houses && tries++ < 9000) {
      const a = mix(d.arc[0], d.arc[1], R());
      const rr = d.r + 5 + Math.pow(R(), 0.8) * (d.r * 1.55);
      const x = d.x + Math.cos(a) * rr, z = d.z + Math.sin(a) * rr;
      const w = 4 + R() * 2.6, l = 4 + R() * 2.2, rad = Math.hypot(w, l) / 2;
      if (Math.hypot(x - v.plaza.x, z - v.plaza.z) < v.plaza.r + rad) continue;
      if (Math.abs(x - v.site.x) < 7 && z < v.site.z + 2 && z > v.site.z - 9) continue;
      if (riverDist(x, z) < 8) continue;
      let ok = true;
      for (const w2 of VILLAGES) if (Math.hypot(x - w2.x, z - w2.z) < w2.r + 2 + rad * 0.6) ok = false;
      for (const h of houses) if (Math.hypot(h.x - x, h.z - z) < h.rad + rad + (R() < 0.55 ? -0.7 : 1.5)) { ok = false; break; }
      if (!ok || !clearOf(x, z, 0)) continue;
      const face = Math.atan2(d.z - z, d.x - x);
      const ang = -face + Math.PI / 2 + (R() - 0.5) * 0.35;
      const doorX = x + Math.cos(face) * (l / 2 + 1), doorZ = z + Math.sin(face) * (l / 2 + 1);
      v.houseIds.push(houses.length);
      houses.push({ id: houses.length, v: vi, x, z, w, l, h: 2.7 + R() * 0.9, floors: R() < 0.24 ? 2 : 1, a: ang, rad, doorX, doorZ, y: height(x, z), kind: R(), seed: R(), burn: 0, fall: 0 });
    }
    tries = 0;
    const want = vi === 2 ? 11 : 17;
    while (v.fieldIds.length < want && tries++ < 6000) {
      const a = R() * Math.PI * 2, rr = d.r + 8 + R() * (vi === 2 ? 46 : 78);
      const x = d.x + Math.cos(a) * rr, z = d.z + Math.sin(a) * rr * 0.95;
      if (Math.abs(x) > 165 || z > 128 || z < -178) continue;
      if (riverSide(x, z) !== riverSide(d.x, d.z)) continue;
      const w = 9 + R() * 9, l = 12 + R() * 12;
      const ang = Math.atan2(riverSlope(z), 1) + (R() - 0.5) * 0.3 + (R() < 0.35 ? Math.PI / 2 : 0);
      const rad = Math.hypot(w, l) / 2;
      const hs = [height(x, z), height(x + 7, z), height(x - 7, z), height(x, z + 7), height(x, z - 7)];
      if (Math.max(...hs) - Math.min(...hs) > 3.6) continue;
      if (Math.hypot(x - d.quarry[0], z - d.quarry[1]) < rad + 8) continue;
      let ok = riverDist(x, z) > rad * 0.8 + 2;
      for (const w2 of VILLAGES) if (Math.hypot(x - w2.x, z - w2.z) < w2.r + rad * 0.85) ok = false;
      for (const f of fields) if (Math.hypot(f.x - x, f.z - z) < (f.rad + rad) * 0.8) { ok = false; break; }
      if (!ok || !clearOf(x, z, rad * 0.72)) continue;
      v.fieldIds.push(fields.length);
      const k = R();
      fields.push({ id: fields.length, v: vi, x, z, w, l, a: ang, rad, kind: k < 0.5 ? 0 : k < 0.75 ? 1 : k < 0.9 ? 2 : 3 });
    }
    const spots = [[v.plaza.x, v.plaza.z + 4], [d.x + d.r * 0.72, d.z + d.r * 0.55], [d.x - d.r * 0.72, d.z + d.r * 0.55], [d.x - 9, d.z - d.r * 0.62], [d.x + 9, d.z - d.r * 0.62], [GROUNDS[vi][0] + (vi ? 8 : -8), GROUNDS[vi][1] - 6]];
    for (const [x, z] of spots) v.fires.push({ x, z, y: height(x, z), lit: 0 });
    v.well = { x: v.plaza.x, z: v.plaza.z - 2.5 };
    villages.push(v);
  });

  const tree = (x, z, kind, s) => trees.push({ x, z, y: height(x, z), kind, s, r: R() });
  for (let i = 0; i < 9000 && trees.length < 640; i++) {
    const x = (R() - 0.5) * 380, z = (R() - 0.5) * 380;
    let bad = false;
    for (const v of VILLAGES) if (Math.hypot(x - v.x, z - v.z) < v.r + 3) bad = true;
    for (const v of villages) if (Math.hypot(x - v.plaza.x, z - v.plaza.z) < v.plaza.r || Math.hypot(x - v.quarry[0], z - v.quarry[1]) < 8) bad = true;
    if (bad || !clearOf(x, z, 1.2)) continue;
    const grove = fbm(x * 0.035 + 70, z * 0.035 + 20, 3), rd = riverDist(x, z);
    if (R() > (rd < 14 ? 0.5 : smooth(0.48, 0.66, grove) * 0.85 + 0.035)) continue;
    // Nothing tall between the watcher and the squares.
    if (VILLAGES.some((v) => Math.abs(x - v.x) < v.r * 0.95 && z > v.z && z < v.z + v.r * 2.1)) continue;
    let kind = grove > 0.6 ? 0 : R() < 0.42 ? 1 : 0;
    if (rd < 14 && R() < 0.5) kind = 2;
    tree(x, z, kind, 0.75 + R() * 0.6);
  }
  // A few cypress avenues, because long thin shadows are what make low sun legible from above.
  for (const v of villages) {
    for (let i = 0; i < 9; i++) for (const s of [-1, 1]) {
      const x = v.site.x + s * (8 + i * 2.7), z = v.site.z - 3.5 - i * 0.3;
      if (clearOf(x, z, 0.8)) tree(x, z, 1, 0.85 + R() * 0.3);
    }
  }

  // Signed distance to buildings on a 1 m grid, for steering.
  const SN = HALF * 2 + 1, sdf = new Float32Array(SN * SN).fill(9);
  for (const h of houses) {
    const c = Math.cos(h.a), s = Math.sin(h.a), R0 = Math.ceil(h.rad + 5);
    for (let dz = -R0; dz <= R0; dz++) for (let dx = -R0; dx <= R0; dx++) {
      const gx = Math.round(h.x + HALF) + dx, gz = Math.round(h.z + HALF) + dz;
      if (gx < 0 || gz < 0 || gx >= SN || gz >= SN) continue;
      const px = gx - HALF - h.x, pz = gz - HALF - h.z;
      const qx = Math.abs(px * c - pz * s) - h.w / 2, qz = Math.abs(px * s + pz * c) - h.l / 2;
      const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0);
      const k = gz * SN + gx;
      if (d < sdf[k]) sdf[k] = d;
    }
  }
  const obstacle = (x, z) => {
    const u = clamp(x + HALF, 0, SN - 1.001), v = clamp(z + HALF, 0, SN - 1.001);
    const i = u | 0, j = v | 0, fx = u - i, fy = v - j, k = j * SN + i;
    return (sdf[k] * (1 - fx) + sdf[k + 1] * fx) * (1 - fy) + (sdf[k + SN] * (1 - fx) + sdf[k + SN + 1] * fx) * fy;
  };

  // What is a given spot? Used for superstition ("it struck him by the well").
  const placeOf = (x, z) => {
    for (const v of villages) {
      if (Math.hypot(x - v.well.x, z - v.well.z) < 6) return 1;
      if (Math.hypot(x - v.x, z - v.z) < v.r) return 4;
    }
    for (const f of fields) if (Math.hypot(f.x - x, f.z - z) < f.rad * 0.85) return 0;
    if (riverDist(x, z) < 5) return 2;
    for (const h of houses) if (Math.hypot(h.x - x, h.z - z) < h.rad + 2) return 3;
    return 5;
  };

  return { seed, height, heightFar, walkY, bridges, onBridge, houses, fields, trees, villages, obstacle, placeOf, grid, GN, CELL };
}
