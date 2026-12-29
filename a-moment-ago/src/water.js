// The water that is large enough to have a life of its own: drops grow, touch, become one, get too heavy, run, and leave small ones behind.
// Lengths in millimetres, y up.
export const MAX = 1700;
export class Water {
  constructor() { this.n = 0; const f = () => new Float32Array(MAX); this.x = f(); this.y = f(); this.r = f(); this.v = f(); this.run = f(); this.sd = f(); this.lim = f(); this.gap = f(); this.a = new Float32Array(MAX * 4); this.b = new Float32Array(MAX * 4); this.tracks = []; this.t = 0; this.seed = 9; this.GW = 48; this.GH = 30; this.fog = new Float32Array(48 * 30).fill(0.9); this.seen = new Uint8Array(48 * 30); this.done = new Uint8Array(48 * 30); this.fresh = 0; this.fell = 0; this.W = 500; this.H = 300; }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
  size(w, h) { const k = w / this.W; if (Math.abs(k - 1) > 0.001) for (let i = 0; i < this.n; i++) this.x[i] *= k; this.W = w; this.H = h; }
  add(x, y, r) { if (this.n >= MAX || r < 0.12) return -1; const i = this.n++; this.x[i] = x; this.y[i] = y; this.r[i] = r; this.v[i] = this.run[i] = 0; this.sd[i] = this.rnd(); this.lim[i] = 1.5 + 1.5 * this.rnd(); this.gap[i] = 2 + 5 * this.rnd(); return i; }
  del(i) { const j = --this.n; for (const k of ['x', 'y', 'r', 'v', 'run', 'sd', 'lim', 'gap']) this[k][i] = this[k][j]; }
  cell(x, y) { const i = Math.min(this.GW - 1, Math.max(0, Math.floor((x / this.W) * this.GW))), j = Math.min(this.GH - 1, Math.max(0, Math.floor((y / this.H) * this.GH))); return j * this.GW + i; }
  mean() { let s = 0; for (const q of this.fog) s += q; return s / this.fog.length; }
  noise(a, b) { const f = Math.floor(a), k = a - f, h = (q) => { const s = Math.sin(q * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); }, w = k * k * (3 - 2 * k); return h(f) * (1 - w) + h(f + 1) * w; }
  // how the steam feels to a drop; the picture has its own, finer version of this
  air(dt, steam, dry) { const F = this.fog; for (let j = 0; j < this.GH; j++) for (let i = 0; i < this.GW; i++) { const k = j * this.GW + i; F[k] = Math.min(1, Math.max(0, F[k] + steam * dt * 1.0 * (1.04 - F[k]) - dry * dt * (0.55 + 0.65 * F[k]))); } }
  step(dt, steam, dry) {
    this.t += dt; this.air(dt, steam, dry); const { x, y, r, v, run, W, H } = this; this.fell = 0;
    let born = dt * (5 + 210 * steam) * (W * H / 150000); while (born > 0 && this.n < MAX * 0.72) { if (born < 1 && this.rnd() > born) break; born--; let a = this.rnd() * W, b = this.rnd() * H; if (this.noise(a * 0.035, 3 + Math.floor(b / 23)) * 0.6 + this.noise(b * 0.05, 9) * 0.6 < 0.25 + 0.6 * this.rnd()) continue; if (this.rnd() < this.fog[this.cell(a, b)] ** 2) this.add(a, b, 0.22 + 0.3 * this.rnd()); }
    for (let i = 0; i < this.n; i++) {
      const f = this.fog[this.cell(x[i], y[i])]; if (!run[i]) r[i] += dt * ((0.010 + 0.20 * steam) * f * (0.18 + 2.1 * this.sd[i] ** 5) / (0.35 + r[i]) - dry * 0.05); if (r[i] < 0.13 || y[i] < -6) { if (y[i] < -6 && r[i] > 0.9) this.dripped = Math.max(this.dripped || 0, r[i]); this.del(i--); continue; }
      if (!run[i] && r[i] > this.lim[i]) { run[i] = 0.01; v[i] = 1; }
      if (run[i]) {
        // it clings, gives, clings: water on glass never falls evenly
        const cling = this.noise(y[i] * 0.13, this.sd[i] * 50), goal = Math.max(0, r[i] - 0.85) ** 1.5 * 58 * (0.12 + 1.5 * cling * cling); v[i] += (goal - v[i]) * Math.min(1, dt * (goal > v[i] ? 3.2 : 9)); run[i] = Math.min(1, run[i] + dt * 3); const st = v[i] * dt, x0 = x[i], y0 = y[i], bend = (this.noise(y[i] * 0.055, this.sd[i] * 91) - 0.5) * 1.1 + (this.noise(y[i] * 0.21, this.sd[i] * 17) - 0.5) * 0.7; y[i] -= st; x[i] += st * bend * 0.55;
        if (st > 0.004) { this.tracks.push(x0, y0, x[i], y[i], r[i], 1, 0, 0); this.gap[i] -= st; r[i] -= st * 0.0042 * r[i]; }
        if (this.gap[i] < 0) { const q = r[i] * (0.14 + 0.30 * this.rnd() ** 2); if (this.add(x[i] + (this.rnd() - 0.5) * r[i] * 0.5, y[i] + r[i] * 1.5, q) >= 0) r[i] = Math.cbrt(Math.max(0.1, r[i] ** 3 - q ** 3 * 0.8)); this.gap[i] = r[i] * (0.8 + 4.5 * this.rnd() ** 2); }
        if (v[i] < 0.6 && r[i] < 1.2) { run[i] = 0; v[i] = 0; this.lim[i] = r[i] + 0.7 + this.rnd(); }
      }
    }
    // touching drops become one
    const C = 7, nx = Math.ceil(W / C) + 2, ny = Math.ceil(H / C) + 4, need = nx * ny; if (!this.head || this.head.length < need) { this.head = new Int32Array(need); this.link = new Int32Array(MAX); } const { head, link } = this, cl = (v, m) => (v < 0 ? 0 : v > m ? m : v); head.fill(-1); for (let i = 0; i < this.n; i++) { const k = cl(Math.floor(y[i] / C) + 2, ny - 1) * nx + cl(Math.floor(x[i] / C) + 1, nx - 1); link[i] = head[k]; head[k] = i; } const dead = [];
    for (let i = 0; i < this.n; i++) { if (r[i] < 0) continue; const cx = Math.floor(x[i] / C) + 1, cy = Math.floor(y[i] / C) + 2; for (let b = cy - 1; b < cy + 2; b++) for (let a = cx - 1; a < cx + 2; a++) { if (a < 0 || b < 0 || a >= nx || b >= ny) continue; for (let j = head[b * nx + a]; j >= 0; j = link[j]) { if (j === i || r[j] < 0 || r[i] < 0 || r[j] > r[i]) continue; const dx = x[j] - x[i], dy = y[j] - y[i], s = (r[i] + r[j]) * 0.90; if (run[i] && dy > r[i] * 0.6) continue; if (dx * dx + dy * dy < s * s) { const vi = r[i] ** 3, vj = r[j] ** 3, m = vj / (vi + vj); x[i] += dx * m; y[i] += dy * m * 0.6; r[i] = Math.cbrt(vi + vj); r[j] = -1; dead.push(j); } } } }
    dead.sort((p, q) => q - p).forEach((j) => this.del(j));
  }
  // Parts of a hand on their way over the glass (see hands.js): they take the drops with them. inside: whoever wipes is not on this side, so only the steam goes
  sweep(L, inside) {
    const D = (px, py, o) => { let d = 1e9; for (let k = 0; k < 4; k++) { const a = o + k * 2, b = o + ((k + 1) % 4) * 2, r = k === 0 || k === 2 ? 0 : 0, dx = L[b] - L[a], dy = L[b + 1] - L[a + 1], q = Math.min(1, Math.max(0, ((px - L[a]) * dx + (py - L[a + 1]) * dy) / (dx * dx + dy * dy || 1e-6))); d = Math.min(d, Math.hypot(px - L[a] - dx * q, py - L[a + 1] - dy * q) + r); } let c = false; for (let k = 0, m = 3; k < 4; m = k++) { const a = o + k * 2, b = o + m * 2; if (L[a + 1] > py !== L[b + 1] > py && px < ((L[b] - L[a]) * (py - L[a + 1])) / (L[b + 1] - L[a + 1]) + L[a]) c = !c; } return c ? 0 : d; };
    const n = L.length / 12, box = new Float32Array(n * 4); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let i = 0; i < n; i++) { const o = i * 12, r = Math.max(L[o + 8], L[o + 9]) + 3; box[i * 4] = Math.min(L[o], L[o + 2], L[o + 4], L[o + 6]) - r; box[i * 4 + 1] = Math.min(L[o + 1], L[o + 3], L[o + 5], L[o + 7]) - r; box[i * 4 + 2] = Math.max(L[o], L[o + 2], L[o + 4], L[o + 6]) + r; box[i * 4 + 3] = Math.max(L[o + 1], L[o + 3], L[o + 5], L[o + 7]) + r; x0 = Math.min(x0, box[i * 4]); y0 = Math.min(y0, box[i * 4 + 1]); x1 = Math.max(x1, box[i * 4 + 2]); y1 = Math.max(y1, box[i * 4 + 3]); }
    const hit = (px, py, more) => { if (px < x0 || px > x1 || py < y0 || py > y1) return false; for (let i = 0; i < n; i++) { if (px < box[i * 4] || px > box[i * 4 + 2] || py < box[i * 4 + 1] || py > box[i * 4 + 3]) continue; const o = i * 12; if (D(px, py, o) < Math.min(L[o + 8], L[o + 9]) + more) return true; } return false; };
    let took = 0, clear = 0; if (!inside) for (let i = 0; i < this.n; i++) if (hit(this.x[i], this.y[i], 0.2)) { took += this.r[i] ** 3; this.del(i--); }
    for (let j = 0; j < this.GH; j++) for (let i = 0; i < this.GW; i++) { const k = j * this.GW + i; if (hit(((i + 0.5) / this.GW) * this.W, ((j + 0.5) / this.GH) * this.H, 1.2)) { if (!inside) { this.seen[k] = 1; if (!this.done[k] && this.fog[k] > 0.3) { this.done[k] = 1; this.fresh++; } } clear += this.fog[k] * 0.88; this.fog[k] *= 0.12; } } this.cleared = clear / (this.GW * this.GH); return took;
  }
  // the water a hand pushes stays along the edges of its stroke
  leave(ax, ay, bx, by, R, s, took) {
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy), ux = L ? dx / L : 0, uy = L ? dy / L : 0; s.water = Math.min(150, (s.water || 0) + took * 0.6 + L * 0.10); s.way = (s.way || 0) + L; s.next = s.next ?? 2;
    while (L && s.way > s.next && s.water > 0.02) { const low = ux > 0 ? -1 : 1, side = this.rnd() < 0.36 ? -low : low, big = this.rnd() < (side === low ? 0.10 : 0.02), q = big ? 1.1 + 1.2 * this.rnd() : 0.16 + 0.55 * this.rnd() ** 2, o = R * 1.03 + (this.rnd() - 0.6) * 1.3, k = this.rnd() * L; if (this.noise(s.way * 0.06, 21 + side) > 0.52) this.add(ax + ux * k - uy * side * o, ay + uy * k + ux * side * o, q); s.water -= q ** 3; s.next = s.way + 0.08 + 0.75 * this.rnd() ** 2; }
  }
  // a hand never takes all of it: small drops stay standing in its path
  stand(x, y, dx, dy, R, s) { const L = Math.hypot(dx, dy); s.stand = (s.stand || 0) + L; while (L && s.stand > 0) { s.stand -= 5 + 16 * this.rnd(); const o = (this.rnd() * 2 - 1) * R * 1.05, k = this.rnd() + 1.1 * R / L; if (this.noise((x + y) * 0.05, 31) > 0.35) this.add(x - dx * k - (dy / L) * o, y - dy * k + (dx / L) * o, 0.17 + 0.42 * this.rnd() ** 3); } }
  // how much of the glass a hand has cleared in this visit, 0 to 1
  cleaned() { let n = 0; for (const q of this.done) n += q; return n / this.done.length; }
  // warm air on one part of the glass
  warm(x, y, R, k) { for (let j = 0; j < this.GH; j++) for (let i = 0; i < this.GW; i++) { const d = Math.hypot((((i + 0.5) / this.GW) * this.W - x) / R, (((j + 0.5) / this.GH) * this.H - y) / (R * 1.12)), f = j * this.GW + i; if (d < 0.9) this.fog[f] = Math.max(0, this.fog[f] - k * (0.4 + this.fog[f]) * Math.min(1, (0.9 - d) * 2)); } }
  // where the hand is lifted, the water it was pushing stays, and most of it comes down
  lift(x, y, ux, uy, R, s) { const n = 3 + Math.floor(this.rnd() * 4); for (let i = 0; i < n; i++) { const a = (this.rnd() - 0.5) * 2.0, q = Math.min(3.1, Math.cbrt((s.water || 1) * (0.05 + 0.20 * this.rnd()) + 0.5)); this.add(x + (ux * Math.cos(a) - uy * Math.sin(a)) * R, y + (uy * Math.cos(a) + ux * Math.sin(a)) * R, q); } s.water = 0; }
  pack() { const { a, b } = this; for (let i = 0; i < this.n; i++) { const o = i * 4, m = this.run[i] * Math.min(1, this.v[i] / 55); a[o] = this.x[i]; a[o + 1] = this.y[i]; a[o + 2] = this.r[i]; a[o + 3] = m; b[o] = this.sd[i]; b[o + 1] = m; b[o + 2] = this.r[i]; b[o + 3] = this.run[i] ? 0.35 : Math.min(1.25, 0.35 + this.r[i] * 0.55); } return this.n; }
}
