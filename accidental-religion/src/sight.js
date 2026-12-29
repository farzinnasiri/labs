// What is in front of what: the shapes the pointer can land on, and whether the camera can see somebody. No rendering, runs in Node.
export function post_(ox, oy, oz, dx, dy, dz, x, y, z, r, h) { // ray against an upright post
  const a = dx * dx + dz * dz, ex = ox - x, ez = oz - z, b = ex * dx + ez * dz, c = ex * ex + ez * ez - r * r, D = b * b - a * c; if (D < 0) return 1e9; const s = Math.sqrt(D), t = (-b - s) / a, yy = oy + dy * t; if (t > 0 && yy >= y && yy <= y + h) return t;
  const u = (y + h - oy) / dy; if (u > 0) { const px = ex + dx * u, pz = ez + dz * u; if (px * px + pz * pz < r * r) return u; } return 1e9;
}
export function house(o, d, h) { // walls, then the two slopes of the roof
  const c = Math.cos(h.a), s = Math.sin(h.a), L = (x, z) => [x * c - z * s, x * s + z * c], [ox, oz] = L(o.x - h.x, o.z - h.z), [dx, dz] = L(d.x, d.z), oy = o.y - h.y + 0.4, H = h.h * (h.floors === 2 ? 1.75 : 1) + 0.4, rise = h.w * (0.62 + h.seed * 0.18), W = h.w / 2, Z = h.l / 2; let t0 = 0, t1 = 1e9;
  const slab = (n, v) => { if (v < -1e-9) t0 = Math.max(t0, -n / v); else if (v > 1e-9) t1 = Math.min(t1, -n / v); else if (n > 0) t1 = -1; }; // n + v t <= 0 is inside
  slab(ox - W - 0.4, dx); slab(-ox - W - 0.4, -dx); slab(oz - Z - 0.4, dz); slab(-oz - Z - 0.4, -dz); const k = rise / W; slab(oy + ox * k - H - rise - 0.3, d.y + dx * k); slab(oy - ox * k - H - rise - 0.3, d.y - dx * k); return t0 < t1 && t0 > 0 ? t0 : 1e9;
}

export class Sight {
  constructor(world, sim) { this.w = world; this.sim = sim; }
  // Where the camera ends up when it looks at (x, z). The same rule as moveCam in main.js, including staying above the roofs.
  eye(x, z, dist, pitch) {
    const { w } = this, e = { x, y: 3 + Math.sin(pitch) * dist, z: z + Math.cos(pitch) * dist }; e.y = Math.max(e.y, w.heightFar(e.x, e.z) + 3);
    for (const h of w.houses) { const q = Math.hypot(h.x - e.x, h.z - e.z); if (q < h.rad + 9) { const t = Math.min(1, Math.max(0, (h.rad + 9 - q) / 7)), k = t * t * (3 - 2 * t); e.y = Math.max(e.y, h.y + (h.h * (h.floors === 2 ? 1.75 : 1) + h.w * 0.8 + 3.5) * k); } }
    return e;
  }
  // Is anything solid between the eye and this point?
  blocked(e, x, y, z) {
    const { w, sim } = this, L = Math.hypot(x - e.x, y - e.y, z - e.z), d = { x: (x - e.x) / L, y: (y - e.y) / L, z: (z - e.z) / L }, far = L - 0.3, l = d.x * d.x + d.z * d.z;
    const off = (px, pz) => { const t = Math.max(0, ((px - e.x) * d.x + (pz - e.z) * d.z) / l); return Math.hypot(e.x + d.x * t - px, e.z + d.z * t - pz); };
    for (const h of w.houses) if (off(h.x, h.z) < h.rad + 1.2 && house(e, d, h) < far) return true;
    for (const t of w.trees) if (off(t.x, t.z) < 3 * t.s && post_(e.x, e.y, e.z, d.x, d.y, d.z, t.x, t.y + (t.kind === 1 ? 0 : 1.4 * t.s), t.z, (t.kind === 1 ? 1 : 2.5) * t.s, (t.kind === 1 ? 8.6 : 5.6) * t.s) < far) return true;
    for (const v of sim.v) if (v.mon.built) { const b = v.mon.blocks, z1 = v.site.z - 1.5, t = (z1 - e.z) / d.z; if (t > 0 && t < far && Math.abs(e.x + d.x * t - v.site.x) < 9.2) { const yy = e.y + d.y * t; if (yy > b[0].y - 2 && yy < b[v.mon.built - 1].y + 1) return true; } }
    return false;
  }
  // Head and chest both visible.
  sees(e, x, z) { const y = this.w.walkY(x, z); return !this.blocked(e, x, y + 1.6, z) && !this.blocked(e, x, y + 0.8, z); }
  // A place for the camera from which this person can be seen, with the place it happened in the picture as well. Null if there is none.
  frame(x, z, px, pz, steep = 1.25, scale = 1) {
    for (const dist of [29, 23]) for (let p = 0.52; p <= steep; p += 0.09) for (const k of [0.7, 1]) { const cx = x + (px - x) * k, cz = z + (pz - z) * k - 1; if (this.sees(this.eye(cx, cz, dist * scale, p), px, pz)) return { x: cx, z: cz, dist, pitch: p }; }
    return null;
  }
  // Of everybody it happened to: the nearest one who can be seen at an easy angle, or else at any angle.
  witness(list, x, z, scale = 1) {
    const { sim } = this, l = list.filter((q) => !sim.hidden[q.i]).sort((a, b) => a.d - b.d).slice(0, 60);
    for (const steep of [0.8, 1.25]) for (const q of l) { const f = this.frame(x, z, sim.x[q.i], sim.z[q.i], steep, scale); if (f) return { ...q, f }; }
    return l[0] || null;
  }
  // Somewhere to kneel beside the dead where the camera can see it, and somewhere to come running from.
  mourn(x, z, scale = 1) {
    const { sim, w } = this, ok = (a, b) => sim.nav.at(a, b) > 0.5; let spot = null;
    for (const r of [1.5, 2.3, 3.2]) { for (let k = 0; k < 12 && !spot; k++) { const a = 0.55 + k * 0.5236, sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r; if (!ok(sx, sz)) continue; const f = this.frame(x, z, sx, sz, 1.25, scale); if (f) spot = { x: sx, z: sz, f }; } if (spot) break; }
    if (!spot) return null;
    for (const r of [14, 11, 8, 5]) for (let k = 0; k < 16; k++) { const a = k * 2.4, fx = x + Math.cos(a) * r, fz = z + Math.sin(a) * r; if (ok(fx, fz) && sim.nav.clear(fx, fz, spot.x, spot.z)) return { ...spot, from: [fx, fz] }; }
    return { ...spot, from: null };
  }
}
