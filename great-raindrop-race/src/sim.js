// Water on the outside of a car window. Lengths are millimetres, volumes cubic millimetres, forces millinewtons.
// The same seed, size and start always give the same rain, whatever draws it.
//
// Three kinds of water, and volume only moves between them:
//   beads   thousands of small ones that never move, until something touches them
//   drops   the ones big enough to have a contour of their own, and to run
//   thread  what a running drop leaves behind: it drains after the drop, then breaks up into beads

export const ARC = 16;              // points on the contour of a drop
const DT = 1 / 120, CELL = 3, STEP = 0.7, FILL = 0.82;      // FILL: volume of a drop of radius 1
const BEADS = 16000, NODES = 9000, BIG = 0.85;              // above BIG a bead becomes a drop
const TAU = Math.PI * 2;
export const COS = [], SIN = [];
for (let k = 0; k < ARC; k++) { COS.push(Math.cos((k / ARC) * TAU)); SIN.push(Math.sin((k / ARC) * TAU)); }

export const SETTINGS = { rain: 1, density: 1, adhesion: 1, airflow: 1, gravity: 1, tilt: 72 };

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const volume = (r) => FILL * r * r * r, radius = (v) => Math.cbrt(v / FILL);

export class Sim {
  constructor({ seed = 1, width, height, settings = {}, speed = () => 0 }) {
    Object.assign(this, { seed, width, height, speed, settings: { ...SETTINGS, ...settings } });
    this.s = (seed * 2654435761) >>> 0; this.time = 0; this.debt = 0; this.events = []; this.next = 1;
    this.x0 = -width / 2 - 14; this.x1 = width / 2 + 14; this.y0 = -16; this.y1 = height;
    this.cols = Math.ceil((this.x1 - this.x0) / CELL); this.rows = Math.ceil((this.y1 - this.y0) / CELL);
    const cells = this.cols * this.rows;
    this.bead = { x: new Float32Array(BEADS), y: new Float32Array(BEADS), v: new Float32Array(BEADS), r: new Float32Array(BEADS), k: new Float32Array(BEADS), cell: new Int32Array(BEADS).fill(-1), free: [], top: 0, grid: Array.from({ length: cells }, () => []) };
    this.node = { x: new Float32Array(NODES), y: new Float32Array(NODES), v: new Float32Array(NODES), age: new Float32Array(NODES), life: new Float32Array(NODES), next: new Int32Array(NODES).fill(-1), prev: new Int32Array(NODES).fill(-1), cell: new Int32Array(NODES).fill(-1), own: new Int32Array(NODES), free: [], top: 0, grid: Array.from({ length: cells }, () => []) };
    this.wetW = Math.ceil(this.x1 - this.x0); this.wetH = Math.ceil(this.y1 - this.y0); this.wet = new Float32Array(this.wetW * this.wetH);
    this.drops = []; this.shelter = 0; this.gust = 0; this.ease = 1.6; this.pour = 1; this.lost = 0; this.fallen = 0;
    this.cover();
  }
  random() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }

  // ---- the glass: cleaner here, greasier there
  hash(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(this.seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  noise(x, y) { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); const a = this.hash(i, j), b = this.hash(i + 1, j), c = this.hash(i, j + 1), d = this.hash(i + 1, j + 1); return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v; }
  grip(x, y) { const n = 0.35 * this.noise(x * 0.09, y * 0.09) + 0.65 * this.noise(x * 0.38 + 40, y * 0.38); return (0.45 + 4.2 * n * n * n) * (1 - 0.5 * this.wetness(x, y)); }
  wetness(x, y) { const i = (x - this.x0) | 0, j = (y - this.y0) | 0; return i < 0 || j < 0 || i >= this.wetW || j >= this.wetH ? 0 : this.wet[j * this.wetW + i]; }
  cellAt(x, y) { return clamp(((y - this.y0) / CELL) | 0, 0, this.rows - 1) * this.cols + clamp(((x - this.x0) / CELL) | 0, 0, this.cols - 1); }

  // ---- small things kept in a grid
  put(p, x, y, v) {
    let i = p.free.pop(); if (i === undefined) { if (p.top >= p.x.length) { this.lost += v; return -1; } i = p.top++; }
    p.x[i] = x; p.y[i] = y; p.v[i] = v; const c = (p.cell[i] = this.cellAt(x, y)); p.grid[c].push(i); return i;
  }
  take(p, i) { const g = p.grid[p.cell[i]], k = g.indexOf(i); g[k] = g[g.length - 1]; g.pop(); p.cell[i] = -1; p.free.push(i); return p.v[i]; }
  near(p, x, y, r, f) {
    const a = clamp(((x - r - this.x0) / CELL) | 0, 0, this.cols - 1), b = clamp(((x + r - this.x0) / CELL) | 0, 0, this.cols - 1), c = clamp(((y - r - this.y0) / CELL) | 0, 0, this.rows - 1), d = clamp(((y + r - this.y0) / CELL) | 0, 0, this.rows - 1);
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) { const g = p.grid[j * this.cols + i]; for (let k = g.length - 1; k >= 0; k--) if (k < g.length) f(g[k]); }
  }
  setBead(x, y, v) { if (y > this.y1 - 0.3) { this.fallen += v; return; } const i = this.put(this.bead, x, y, v); if (i >= 0) { this.bead.r[i] = radius(v); this.bead.k[i] = this.random(); } }

  // ---- rain
  size() {        // mostly fine, sometimes fat
    const u = this.random(); if (u < 0.80) return 0.11 + 0.20 * this.random() ** 1.6; if (u < 0.968) return 0.30 + 0.42 * this.random() ** 1.5; return 0.75 + 0.95 * this.random() ** 2.0;
  }
  land(x, y, v, push = 0) {
    this.caught = (this.caught || 0) + v;
    for (const d of this.drops) { const dx = x - d.x, dy = y - d.y; if (dx * dx + dy * dy < (d.reach + 0.6) ** 2 && Math.hypot(dx, dy) < this.edge(d, dx, dy) + 0.3 * radius(v)) { this.feed(d, x, y, v, radius(v)); this.shake(d, 0.25 * Math.min(1, v / d.v * 4)); return d; } }
    let r = radius(v), hit = true;
    for (let n = 0; hit && n < 6; n++) { hit = false; this.near(this.bead, x, y, r + BIG, (i) => { const b = this.bead, d = Math.hypot(b.x[i] - x, b.y[i] - y); if (d < (r + b.r[i]) * 0.94) { const w = this.take(b, i); x = (x * v + b.x[i] * w) / (v + w); y = (y * v + b.y[i] * w) / (v + w); v += w; r = radius(v); hit = true; } }); }
    if (r < BIG) { this.setBead(x, y, v); return null; }
    return this.grow(x, y, v, push);
  }
  grow(x, y, v, push = 0) {
    const r = radius(v), a = this.random() * TAU, b = this.random() * TAU, c = this.random() * TAU, d = { id: this.next++, x, y, v, r, vx: 0, vy: push, moving: false, owner: 0, arc: new Float32Array(ARC), rate: new Float32Array(ARC), reach: r * 1.3, h: r * 0.52, tail: -1, last: 0, born: this.time, still: 0, walk: this.random() * 100, done: false, dead: false, calm: false, loose: 0, run: 0, slip: 0.95, seen: 0, was: 0 };
    const w = 0.06 + 0.24 * this.random() ** 1.3;
    for (let k = 0; k < ARC; k++) { const t = (k / ARC) * TAU; d.arc[k] = r * (1 + w * Math.cos(2 * t + a) * 0.9 + w * 0.6 * Math.cos(3 * t + b) + w * 0.18 * Math.cos(4 * t + c)); }
    this.measure(d); this.drops.push(d); return d;
  }
  cover() {       // it has been raining for a while
    const area = (this.x1 - this.x0) * (this.y1 - this.y0), n = Math.round(area * 0.30 * this.settings.density);
    for (let i = 0; i < n; i++) this.land(this.x0 + this.random() * (this.x1 - this.x0), this.y0 + this.random() * (this.y1 - this.y0), volume(this.size()));
    const m = Math.round(area / 950 * this.settings.density);
    for (let i = 0; i < m; i++) this.land(this.x0 + this.random() * (this.x1 - this.x0), this.y0 + this.random() ** 1.25 * (this.y1 - this.y0), volume(1.5 + 0.95 * this.random()));
  }
  spray(n = 130) { const x = this.x0 + (this.x1 - this.x0) * (0.25 + 0.5 * this.random()); for (let i = 0; i < n; i++) { const a = (this.random() + this.random() + this.random()) / 1.5 - 1; this.land(clamp(x + a * this.width * 0.55, this.x0, this.x1), this.y1 - this.random() ** 0.8 * this.height * 0.95, volume(this.size() * 1.2)); } this.events.push({ kind: 'spray' }); }

  // ---- contours
  edge(d, dx, dy) { let t = (Math.atan2(dy, dx) / TAU) * ARC; if (t < 0) t += ARC; const k = t | 0, f = t - k; return d.arc[k % ARC] * (1 - f) + d.arc[(k + 1) % ARC] * f; }
  measure(d) { let a = 0, m = 0; for (let k = 0; k < ARC; k++) { const r = d.arc[k]; a += r * d.arc[(k + 1) % ARC]; if (r > m) m = r; } a *= 0.5 * SIN[1]; d.reach = m; d.h = clamp(d.v / (0.5 * a), 0.05, d.r * 0.95); }
  shake(d, a) { const p = this.random() * TAU; for (let k = 0; k < ARC; k++) d.calm = false, d.rate[k] += a * d.r * 30 * Math.cos(2 * (k / ARC) * TAU + p); }
  // Another body of water, a circle at (x, y), joins this one. The outline becomes the outline of both, and then gives way.
  feed(d, x, y, v, r) {
    const dx0 = x - d.x, dy0 = y - d.y, w = v / (d.v + v), far = Math.hypot(dx0, dy0);
    if (v > d.v * 0.012) {
      const sx = dx0 * w, sy = dy0 * w, old = d.arc.slice(), q = { arc: old };
      for (let k = 0; k < ARC; k++) {
        const c = COS[k], s = SIN[k]; let lo = 0, hi = d.reach + Math.hypot(sx, sy); for (let n = 0; n < 9; n++) { const m = (lo + hi) / 2, px = c * m + sx, py = s * m + sy; if (Math.hypot(px, py) < this.edge(q, px, py)) lo = m; else hi = m; } let out = lo;
        const ex = dx0 - sx, ey = dy0 - sy, b = ex * c + ey * s, disc = r * r - (ex * ex + ey * ey - b * b); if (disc > 0 && b > 0) out = Math.max(out, b + Math.sqrt(disc));
        d.arc[k] = Math.max(out, 0.12 * d.r);
      }
      d.x += sx; d.y += sy; d.loose = Math.max(d.loose || 0, 0.25 + 0.5 * Math.min(1, v / d.v * 3));
    }
    d.v += v; d.r = radius(d.v); if (v > d.v * 0.012) this.measure(d); return far;
  }

  // ---- what is left behind
  lay(d, v) {
    const n = this.node, last = d.tail >= 0 && n.cell[d.tail] >= 0 && n.own[d.tail] === d.id ? d.tail : -1, i = this.put(n, d.x, d.y, v); if (i < 0) return; n.age[i] = 0; n.life[i] = 0.7 + 3.6 * this.noise(d.x * 0.35 + 9, d.y * 0.2) + 0.8 * this.random(); n.own[i] = d.id; n.next[i] = -1; n.prev[i] = last; if (last >= 0) n.next[last] = i; d.tail = i;
  }
  cut(i) { const n = this.node, a = n.prev[i], b = n.next[i]; if (a >= 0) n.next[a] = -1; if (b >= 0) n.prev[b] = -1; n.prev[i] = n.next[i] = -1; return this.take(n, i); }
  drain(dt) {
    const n = this.node;
    for (let i = 0; i < n.top; i++) {
      if (n.cell[i] < 0) continue; const j = n.next[i], v = n.v[i]; n.age[i] += j < 0 && n.age[i] > 0.3 ? dt * 5 : dt;
      if (j >= 0) { const thick = v / STEP, q = Math.min(v * 0.5, v * thick * 60 * dt); if (thick > 0.012) { n.v[i] -= q; n.v[j] += q; } }
      if (n.age[i] > n.life[i]) {      // the thread gives way: everything nearby on it gathers into a bead
        let a = i; for (let k = 0; k < 4 && n.prev[a] >= 0; k++) a = n.prev[a]; const want = 2 + (this.random() * 5 | 0); let sum = 0, x = 0, y = 0, c = 0;
        for (let k = a, q = 0; k >= 0 && q < want; q++) { const b = n.next[k], w = n.v[k]; if (n.age[k] < 0.5) break; sum += w; x += n.x[k] * w; y += n.y[k] * w; this.cut(k); c++; k = b; }
        if (c && sum > 0) this.settle(x / sum + (this.random() - 0.5) * 0.15, y / sum, sum);
      }
    }
  }
  settle(x, y, v) {  // a remnant finds its place without counting as rain
    const r = radius(v); let at = -1; this.near(this.bead, x, y, r + BIG, (i) => { if (at < 0 && Math.hypot(this.bead.x[i] - x, this.bead.y[i] - y) < (r + this.bead.r[i]) * 0.8) at = i; });
    if (at >= 0) { v += this.take(this.bead, at); } if (radius(v) >= BIG) this.grow(x, y, v); else this.setBead(x, y, v);
  }

  // ---- one step
  step() {
    const dt = DT, S = this.settings; this.time += dt; const t = this.time, speed = this.speed(t), accel = (this.speed(t + 0.25) - this.speed(t - 0.25)) * 2;
    this.gust = 0.75 + 0.5 * this.noise(t * 0.7, 3.3) + 0.25 * this.noise(t * 2.9, 8.1); const wind = speed * 0.72 * this.gust, rough = 1 - 0.10 * Math.min(1, speed / 6) * this.noise(t * 9, 1.7);
    const area = (this.x1 - this.x0) * (this.y1 - this.y0); this.debt += dt * area * 0.0042 * S.rain * this.pour * (1 - this.shelter) * (0.7 + 0.6 * this.noise(t * 0.15, 77));
    while (this.debt > 1) { this.debt -= 1; this.land(this.x0 + this.random() * (this.x1 - this.x0), this.y0 + this.random() * (this.y1 - this.y0), volume(this.size())); }
    if ((this.beat = (this.beat | 0) + 1) % 4 === 0) { this.drain(dt * 4); const k = 1 - dt * 4 / 16; if (this.beat % 16 === 0) { const q = k ** 4; for (let i = 0; i < this.wet.length; i++) this.wet[i] *= q; } }

    const g = 9.81e-3 * Math.sin(S.tilt * Math.PI / 180) * S.gravity, D = this.drops;
    for (const d of D) {
      if (d.dead) continue; const rest = d.calm && !d.moving && d.v === d.seen && !(d.loose > 0); if (rest && (this.beat + d.id) & 7) continue;       // most drops just sit there
      const r = d.r, fy = d.v * g, fx = 0.6e-3 * 0.16 * S.airflow * wind * wind * 2 * r * d.h + d.v * 1e-3 * accel * 0.8, f = Math.hypot(fx, fy), here = this.grip(d.x, d.y + r * 0.6) * S.adhesion * this.ease * rough;
      const hold = 0.072 * 2 * r * 0.30 * here; d.loose = Math.max(0, (d.loose || 0) - dt);
      if (!d.moving) { d.still += rest ? dt * 8 : dt; const c = (d.loose > 0 ? 0.72 : 1) * (0.40 + 0.60 * Math.exp(-d.still / 1.3)); if (f > hold * c) { d.moving = true; d.slip = c * 0.8; d.still = 0; d.tail = -1; } }
      if (d.moving) {
        const drag = 0.0019 * r, slide = Math.max(0, f - hold * d.slip) / drag; let ux = fx / f, uy = fy / f;
        // water follows water, and avoids grease
        const a = 1.1 * r, l = this.wetness(d.x - a, d.y + a) - this.wetness(d.x + a, d.y + a), m = this.grip(d.x + a, d.y + a) - this.grip(d.x - a, d.y + a); d.walk += dt * (1 + Math.hypot(d.vx, d.vy) * 0.05);
        ux += clamp(-l * 0.5 - m * 0.55 + (this.noise(d.walk, d.id) - 0.5) * 0.35, -0.75, 0.75); const u = Math.hypot(ux, uy); ux /= u; uy /= u;
        const q = 1 - Math.exp(-dt / (0.035 + 0.012 * r)); d.vx += (ux * slide - d.vx) * q; d.vy += (uy * slide - d.vy) * q; const v = Math.hypot(d.vx, d.vy);
        if (v < 0.9 && slide < 0.9) { d.moving = false; d.vx = d.vy = 0; }
        const mx = d.vx * dt, my = d.vy * dt, go = Math.hypot(mx, my); d.x += mx; d.y += my; d.last += go; d.slip = Math.min(0.95, d.slip + go * 0.07); d.run = (d.run || 0) + go;
        const i = (d.x - this.x0) | 0, j = (d.y - this.y0) | 0; if (i >= 0 && j >= 0 && i < this.wetW && j < this.wetH) this.wet[j * this.wetW + i] = Math.min(1, this.wet[j * this.wetW + i] + go * 1.4);
        while (d.last > STEP) { d.last -= STEP; const w = Math.min(d.v * 0.05, STEP * 0.040 * r * r * (0.45 + Math.min(1.8, v / 45)) * (0.55 + 0.9 * this.noise(d.x * 0.5, d.y * 0.5))); d.v -= w; d.r = radius(d.v); this.lay(d, w); }
        this.collect(d);
      }
      this.contour(d, dt, f > 0 ? Math.atan2(d.moving ? d.vy : fy, d.moving ? d.vx : fx) : Math.PI / 2);
    }
    this.join();
    for (const d of D) {
      if (d.dead) continue;
      if (!d.done && d.y + this.edge(d, 0, 1) * 0.9 >= this.y1) { d.done = true; this.events.push({ kind: 'seal', drop: d, time: t }); }
      if (d.done || d.y > this.y1) { const w = d.v * Math.min(1, dt * 5); d.v -= w; this.fallen += w; d.r = radius(d.v); d.y = Math.min(d.y, this.y1 - d.r * 0.3); if (d.r < 0.5) { this.fallen += d.v; d.dead = true; } }
      if (d.x < this.x0 - 4 || d.x > this.x1 + 4) { this.fallen += d.v; d.dead = true; this.events.push({ kind: 'left', drop: d }); }
      else if (!d.moving && d.r < BIG * 0.92 && !d.owner && !d.done) { this.setBead(d.x, d.y, d.v); d.dead = true; }
    }
    if (D.some((d) => d.dead)) this.drops = D.filter((d) => !d.dead);
  }
  collect(d) {
    const R = d.reach + 0.5, b = this.bead, n = this.node;
    this.near(b, d.x, d.y, R + BIG, (i) => { const dx = b.x[i] - d.x, dy = b.y[i] - d.y, q = Math.hypot(dx, dy); if (q < this.edge(d, dx, dy) + b.r[i] * 0.85) { const r = b.r[i], x = b.x[i], y = b.y[i]; this.feed(d, x, y, this.take(b, i), r); } });
    this.near(n, d.x, d.y, R, (i) => { if (n.cell[i] < 0 || (n.own[i] === d.id && n.age[i] < 0.8)) return; const dx = n.x[i] - d.x, dy = n.y[i] - d.y; if (Math.hypot(dx, dy) < this.edge(d, dx, dy) * 0.95) { d.v += this.cut(i); d.r = radius(d.v); } });
  }
  contour(d, dt, way) {
    const r = d.r, v = Math.hypot(d.vx, d.vy), s = Math.min(1, v / 85), om = clamp(95 / r ** 1.5, 14, 75), z = d.moving ? 0.42 : 0.5, pin = d.moving ? 0.0 : d.loose > 0 ? 0.03 : 0.25, A = d.arc, B = d.rate, long = 1.25 * s, slim = 0.20 * s, c0 = Math.cos(way), s0 = Math.sin(way);
    let moved = false; d.calm = false;
    for (let k = 0; k < ARC; k++) {
      const c = COS[k] * c0 + SIN[k] * s0, side = 1 - c * c; let want = 1 - slim * side - 0.06 * s + (c < 0 ? long * c * c * -c : 0.05 * c);
      const odd = d.moving ? 0.26 : 0.46; want *= r * (1 - odd / 2 + odd * this.noise((d.x + COS[k] * r) * 0.40, (d.y + SIN[k] * r) * 0.46));
      const gap = want - A[k], p = A[(k + ARC - 1) % ARC], q = A[(k + 1) % ARC], bend = (p + q) / 2 - A[k];
      if (Math.abs(gap) < pin * r && Math.abs(B[k]) < r * 0.5 && Math.abs(bend) < 0.14 * r) { B[k] *= 0.8; continue; }
      B[k] += (om * om * (gap * 0.8 + bend * 0.9) - 2 * z * om * B[k]) * dt; A[k] = clamp(A[k] + B[k] * dt, r * 0.25, r * 3.4); moved = true;
    }
    if (moved || d.v !== d.seen) { this.measure(d); d.seen = d.v; } else d.calm = true;
  }
  join() {        // drops that touch become one
    const D = this.drops;
    for (let i = 0; i < D.length; i++) {
      const a = D[i]; if (a.dead || !(a.moving || a.v !== a.was)) continue; a.was = a.v;
      for (let j = 0; j < D.length; j++) {
        const b = D[j]; if (i === j || b.dead || a.done || b.done) continue; const dx = b.x - a.x, dy = b.y - a.y, reach = a.reach + b.reach; if (dy > reach || dy < -reach || dx > reach || dx < -reach) continue; const q = Math.hypot(dx, dy); if (q > (this.edge(a, dx, dy) + this.edge(b, -dx, -dy)) * 0.97) continue;
        const big = a.v >= b.v ? a : b, small = big === a ? b : a; const mv = big.v, sv = small.v, vx = (big.vx * mv + small.vx * sv) / (mv + sv), vy = (big.vy * mv + small.vy * sv) / (mv + sv);
        this.feed(big, small.x, small.y, small.v, small.r); big.vx = vx; big.vy = vy; big.moving = big.moving || small.moving; if (big.tail < 0) big.tail = small.tail; small.dead = true;
        if (small.owner || big.owner) { const both = small.owner | big.owner; this.events.push({ kind: 'join', drop: big, gone: small, both: big.owner && small.owner && big.owner !== small.owner, owner: both }); big.owner = both; }
        this.shake(big, 0.5 * Math.min(1, sv / mv * 2)); if (small === a) break;
      }
    }
  }
  tap(x, y) {     // a knuckle on the glass
    for (const d of this.drops) { const q = Math.hypot(d.x - x, d.y - y); if (q < 26) { const a = 1 - q / 26; d.loose = Math.max(d.loose, 0.9 * a); this.shake(d, 0.9 * a); if (!d.moving && a > 0.25 && d.r > 1.35) { d.moving = true; d.still = 0; d.tail = -1; d.vy += 16 * a; } } }
  }
  run(seconds) { const n = Math.round(seconds / DT); for (let i = 0; i < n; i++) this.step(); }
  water() { let v = this.fallen + this.lost; for (const d of this.drops) v += d.v; for (const p of [this.bead, this.node]) for (let i = 0; i < p.top; i++) if (p.cell[i] >= 0) v += p.v[i]; return v; }
}
export const STEP_TIME = DT;
