// Rain on a car window, in millimetres and seconds.
//
// Drops big enough to matter are liquid: small parcels of water that press apart when crowded and pull together when not (double density relaxation,
// Clavet et al. 2005), so drops touch, neck, join, stretch and part by themselves. What holds a body of water on the glass grows with its edge, and what
// pulls it down grows with its volume: small ones stay, and one raindrop too many sets them off. The finest drops only sit there, as beads, until water
// or a hand runs into them. Volume only moves between the two; rain brings it and the seal at the bottom takes it.
export const STEP = 1 / 120;
export const SETTINGS = { rain: 1, size: 1, adhesion: 1, gravity: 1, airflow: 1, cohesion: 1 };
export const UNIT = 0.61;                  // the volume of one parcel; alone it is a drop 0.85 mm in radius
const MAX = 7000, BEADS = 15000, H = 2.15, CELL = 2.2, BIG = 0.85;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const f32 = (n) => new Float32Array(n), i32 = (n) => new Int32Array(n);

export class Water {
  constructor({ width, height, seed = 1, settings = {} }) {
    Object.assign(this, { width, height, settings }); for (const k in SETTINGS) settings[k] ??= SETTINGS[k];
    this.s = (seed * 2654435761) >>> 0; this.time = 0; this.wind = 0; this.shelter = 0; this.hits = []; this.came = 0; this.gone = 0; this.taken = 0;
    this.x0 = -width / 2 - 10; this.x1 = width / 2 + 10; this.y0 = -12; this.y1 = height;
    this.n = 0; for (const k of ['x', 'y', 'px', 'py', 'vx', 'vy', 'm', 'edge', 'lay', 'len', 'cx', 'cy']) this[k] = f32(MAX); this.cl = i32(MAX); this.awake = new Uint8Array(MAX); this.rest = f32(MAX); this.size = i32(MAX); this.fast = f32(MAX);
    this.cols = Math.ceil((this.x1 - this.x0) / CELL) + 1; this.rows = Math.ceil((this.y1 + 12 - this.y0) / CELL) + 1; const c = this.cols * this.rows; this.head = i32(c).fill(-1); this.next = i32(MAX);
    this.b = { n: 0, x: f32(BEADS), y: f32(BEADS), r: f32(BEADS), k: f32(BEADS), head: i32(c).fill(-1), next: i32(BEADS), free: [] }; this.b.r.fill(0);
    this.ww = Math.ceil(this.x1 - this.x0) + 1; this.wh = Math.ceil(this.y1 - this.y0) + 1; this.wet = f32(this.ww * this.wh); this.parent = i32(MAX); this.cn = f32(MAX); this.ce = f32(MAX); this.cv = f32(MAX); this.sx = f32(MAX); this.sy = f32(MAX); this.cm = new Uint8Array(MAX); this.tick = 0;
  }
  random() { let t = (this.s = (this.s + 0x6d2b79f5) >>> 0); t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
  hash(x, y) { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  noise(x, y) { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u *= u * (3 - 2 * u); v *= v * (3 - 2 * v); const a = this.hash(i, j), b = this.hash(i + 1, j), c = this.hash(i, j + 1), d = this.hash(i + 1, j + 1); return a + (b - a) * u + (c - a + (a - b - c + d) * u) * v; }
  // glass is never equally clean: here the water holds on, there it does not
  grip(x, y) { const n = 0.4 * this.noise(x * 0.10, y * 0.10) + 0.6 * this.noise(x * 0.36 + 40, y * 0.36); return (0.62 + 2.2 * n * n * n) * (1 - 0.5 * this.wetAt(x, y)); }
  wetAt(x, y) { const i = (x - this.x0) | 0, j = (y - this.y0) | 0; return i < 0 || j < 0 || i >= this.ww || j >= this.wh ? 0 : this.wet[j * this.ww + i]; }
  cell(x, y) { return clamp(((y - this.y0) / CELL) | 0, 0, this.rows - 1) * this.cols + clamp(((x - this.x0) / CELL) | 0, 0, this.cols - 1); }

  // ---- beads
  bead(x, y, r) {
    const b = this.b; if (y > this.y1 - 0.2 || y < this.y0 || x < this.x0 || x > this.x1) { this.gone += r ** 3; return; }
    const i = b.free.length ? b.free.pop() : b.n < BEADS ? b.n++ : -1; if (i < 0) { this.gone += r ** 3; return; } b.x[i] = x; b.y[i] = y; b.r[i] = r; b.k[i] = this.random(); const c = this.cell(b.x[i], b.y[i]); b.next[i] = b.head[c]; b.head[c] = i;
  }
  unbead(i) { const b = this.b, c = this.cell(b.x[i], b.y[i]); let j = b.head[c]; if (j === i) b.head[c] = b.next[i]; else { while (b.next[j] !== i) j = b.next[j]; b.next[j] = b.next[i]; } const r = b.r[i]; b.r[i] = 0; b.free.push(i); return r ** 3; }
  nearBeads(x, y, r, f) { const b = this.b, a = clamp(((x - r - this.x0) / CELL) | 0, 0, this.cols - 1), e = clamp(((x + r - this.x0) / CELL) | 0, 0, this.cols - 1), c = clamp(((y - r - this.y0) / CELL) | 0, 0, this.rows - 1), d = clamp(((y + r - this.y0) / CELL) | 0, 0, this.rows - 1); for (let j = c; j <= d; j++) for (let i = a; i <= e; i++) for (let k = b.head[j * this.cols + i]; k >= 0;) { const q = b.next[k]; f(k); k = q; } }

  // ---- parcels
  add(x, y, m, vx = 0, vy = 0) { if (this.n >= MAX) { this.gone += m * UNIT; return -1; } const i = this.n++; this.x[i] = this.px[i] = x; this.y[i] = this.py[i] = y; this.vx[i] = vx; this.vy[i] = vy; this.m[i] = m; this.awake[i] = 1; this.rest[i] = 0; this.cl[i] = i; this.size[i] = 1; this.edge[i] = 1; this.fast[i] = 0; this.cx[i] = x; this.cy[i] = y; this.lay[i] = 1 + 2 * this.random(); this.len[i] = 0; return i; }
  remove(i) { const l = --this.n; if (i !== l) for (const a of [this.x, this.y, this.px, this.py, this.vx, this.vy, this.m, this.awake, this.rest, this.cl, this.size, this.edge, this.fast, this.lay, this.len, this.cx, this.cy]) a[i] = a[l]; }
  pour(x, y, v, splash = 0) { const n = Math.max(1, Math.round(v / UNIT)), m = v / UNIT / n; for (let i = 0; i < n; i++) { const r = 0.72 * Math.sqrt(i), a = i * 2.39996 + this.s % 7; this.add(x + r * Math.cos(a), y + r * Math.sin(a), m, splash * r * Math.cos(a), splash * r * Math.sin(a)); } }

  // ---- rain
  land(x, y, r) {
    let v = r ** 3; this.came += v; this.hits.push({ x, y, r }); if (this.hits.length > 64) this.hits.shift();
    // into water that is already there
    let best = -1, s = 1.2 + r * 0.6; this.near(x, y, 2.2, (i, d) => { if (d < s) { s = d; best = i; } });
    if (best >= 0) { this.near(x, y, 3.2, (i, d, dx, dy) => { const k = 26 * r * (1 - d / 3.2) / (d + 0.4); this.vx[i] += dx * k; this.vy[i] += dy * k; this.wake(i); }); this.feed(best, v / UNIT); return; }
    if (r > 0.6) { const n = 3 + (this.random() * 5 * r | 0); for (let i = 0; i < n; i++) { const a = this.random() * 6.283, d = r * (1.6 + 2.4 * this.random()), q = Math.min(r * 0.3, 0.07 + 0.16 * this.random()); if (v > q ** 3 * 2) { v -= q ** 3; this.bead(x + Math.cos(a) * d, y + Math.sin(a) * d, q); } } }
    for (let n = 0, hit = true; hit && n < 5; n++) { hit = false; const R = Math.cbrt(v); this.nearBeads(x, y, R + 0.9, (i) => { const b = this.b, d = Math.hypot(b.x[i] - x, b.y[i] - y); if (d < (R + b.r[i]) * 0.94) { const w = b.r[i] ** 3; x = (x * v + b.x[i] * w) / (v + w); y = (y * v + b.y[i] * w) / (v + w); v += this.unbead(i); hit = true; } }); }
    if (v < BIG ** 3) this.bead(x, y, Math.cbrt(v)); else this.pour(x, y, v, 16);
  }
  drop() { const u = this.random(); return this.settings.size * (u < 0.74 ? 0.10 + 0.24 * this.random() ** 1.5 : u < 0.93 ? 0.34 + 0.5 * this.random() ** 1.4 : 0.9 + 1.3 * this.random() ** 1.7); }
  rain(dt) { let n = this.settings.rain * 0.021 * (this.x1 - this.x0) * this.y1 * dt * (1 - this.shelter); while (n > 0) { if (this.random() < n) this.land(this.x0 + this.random() * (this.x1 - this.x0), this.y0 + this.random() * (this.y1 - this.y0), this.drop()); n--; } }
  start() { const k = (this.x1 - this.x0) * (this.y1 - this.y0); for (let i = 0; i < k * 0.46; i++) { if (i % 40 === 0) this.sort(); this.land(this.x0 + this.random() * (this.x1 - this.x0), this.y0 + this.random() * (this.y1 - this.y0), this.drop() * 0.95); } this.hits.length = 0; }

  // ---- neighbours
  sort() { const { head, next } = this; head.fill(-1); for (let i = 0; i < this.n; i++) { const c = this.cell(this.x[i], this.y[i]); next[i] = head[c]; head[c] = i; } }
  near(x, y, r, f) { const a = clamp(((x - r - this.x0) / CELL) | 0, 0, this.cols - 1), b = clamp(((x + r - this.x0) / CELL) | 0, 0, this.cols - 1), c = clamp(((y - r - this.y0) / CELL) | 0, 0, this.rows - 1), d = clamp(((y + r - this.y0) / CELL) | 0, 0, this.rows - 1); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) for (let k = this.head[j * this.cols + i]; k >= 0; k = this.next[k]) { if (k >= this.n) continue; const dx = this.x[k] - x, dy = this.y[k] - y, q = dx * dx + dy * dy; if (q < r * r) f(k, Math.sqrt(q), dx, dy); } }
  wake(i) { this.awake[i] = 1; this.rest[i] = 0; }
  feed(i, m) { this.m[i] += m; this.wake(i); while (this.m[i] > 1.55 && this.n < MAX) { const h = Math.min(1, this.m[i] / 2), a = this.random() * 6.283; this.m[i] -= h; this.add(this.x[i] + 0.5 * Math.cos(a), this.y[i] + 0.5 * Math.sin(a), h, this.vx[i], this.vy[i]); const j = this.n - 1; this.cl[j] = this.cl[i]; this.size[j] = this.size[i]; this.fast[j] = this.fast[i]; this.cx[j] = this.cx[i]; this.cy[j] = this.cy[i]; } }

  // ---- what belongs together, and whether it can hold itself
  bodies() {
    const { n, parent: p, cn, ce, cv, cm, x, y, head, next, cols } = this, S = this.settings; for (let i = 0; i < n; i++) { p[i] = i; this.edge[i] = 0; }
    const find = (i) => { while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; } return i; }; const sx = this.px, sy = this.py; for (let i = 0; i < n; i++) sx[i] = sy[i] = 0;
    for (let c = 0; c < head.length; c++) for (let i = head[c]; i >= 0; i = next[i]) for (const o of [0, 1, cols - 1, cols, cols + 1]) { const e = c + o; if (e >= head.length) continue; for (let j = o ? head[e] : next[i]; j >= 0; j = next[j]) { const dx = x[j] - x[i], dy = y[j] - y[i], q = dx * dx + dy * dy; if (q > 4.4) continue; const d = Math.sqrt(q) + 1e-4, w = 1 - d / 2.1; sx[i] += dx / d * w; sy[i] += dy / d * w; sx[j] -= dx / d * w; sy[j] -= dy / d * w; this.edge[i] += w; this.edge[j] += w; if (q < 2.9) { const a = find(i), b = find(j); if (a !== b) p[a] = b; } } }
    for (let i = 0; i < n; i++) { cn[i] = ce[i] = cv[i] = this.sx[i] = this.sy[i] = 0; cm[i] = 0; }
    // how much on the edge a parcel is: everything beside it lies on one side
    for (let i = 0; i < n; i++) { const w = this.edge[i], e = w < 0.3 ? 1 : clamp(Math.hypot(sx[i], sy[i]) / w * 2.2 - 0.25, 0, 1); this.edge[i] = e; const r = (this.cl[i] = find(i)); cn[r] += this.m[i]; ce[r] += e * this.grip(x[i], y[i]) * Math.sqrt(this.m[i]); this.sx[r] += x[i] * this.m[i]; this.sy[r] += y[i] * this.m[i]; if (this.awake[i]) cm[r] = 1; sx[i] = x[i]; sy[i] = y[i]; }
    for (let i = 0; i < n; i++) { const r = this.cl[i], m = cn[r], hold = 2.0 * S.adhesion * ce[r], pull = m * S.gravity * (1 + 0.25 * this.wind); this.size[i] = m; this.cx[i] = this.sx[r] / m; this.cy[i] = this.sy[r] / m; const going = this.fast[i] > 0; this.fast[i] = pull > hold * (going ? 0.52 : 1) ? clamp(7.5 * m ** 0.62 * (pull / hold) ** 0.5, 8, 230) : 0; if (this.fast[i] && !this.awake[i]) this.wake(i); }
  }

  step(hand) {
    const dt = STEP, S = this.settings; this.time += dt; this.tick++; this.sort(); this.rain(dt); if (hand) this.sweep(hand, dt); this.sort(); if (this.tick % 4 === 1) this.bodies();
    const { x, y, px, py, vx, vy, m, awake } = this, n = this.n, W = this.wind * S.airflow, kd = Math.exp(-dt * 9);
    for (let i = 0; i < n; i++) {
      if (!awake[i]) { px[i] = x[i]; py[i] = y[i]; continue; } const f = this.fast[i], e = this.edge[i], g = this.grip(x[i], y[i]), pull = (f ? 70 : 330) * S.cohesion * e * dt / (1 + this.size[i] * 0.02); if (this.size[i] > 1.2) { vx[i] += (this.cx[i] - x[i]) * pull; vy[i] += (this.cy[i] - y[i]) * pull * (f ? 0.35 : 1); }
      if (f) { const k = (620 / f) * (1 + 1.5 * e * (g - 0.55)), a = 620; vy[i] += (a - k * vy[i]) * dt; const nx = this.noise(x[i] * 0.22 + 9, y[i] * 0.16 + 3) - 0.5, wl = this.wetAt(x[i] - 1.7, y[i] + 2.2), wr = this.wetAt(x[i] + 1.7, y[i] + 2.2); vx[i] += ((nx * 1.1 + (wr - wl) * 1.3) * Math.min(160, Math.max(0, vy[i]) * 5) + 60 * W - k * vx[i]) * dt; }
      else { vx[i] *= kd; vy[i] *= kd; const v = Math.hypot(vx[i], vy[i]), s = 190 * dt * g * (0.3 + e); if (v < s) vx[i] = vy[i] = 0; else { vx[i] -= vx[i] / v * s; vy[i] -= vy[i] / v * s; } }
      const v = Math.hypot(vx[i], vy[i]); if (v > 900) { vx[i] *= 900 / v; vy[i] *= 900 / v; } px[i] = x[i]; py[i] = y[i]; x[i] += vx[i] * dt; y[i] += vy[i] * dt;
    }
    this.press(); this.press();
    const wet = this.wet, ww = this.ww, dry = Math.exp(-dt / 9 * 8); if (this.tick % 8 === 0) for (let i = 0; i < wet.length; i++) wet[i] *= dry;
    for (let i = this.n - 1; i >= 0; i--) {
      if (!awake[i]) continue; const dx = x[i] - px[i], dy = y[i] - py[i], d = Math.hypot(dx, dy); vx[i] = dx / dt; vy[i] = dy / dt;
      if (!this.fast[i] && d < 0.010) { if ((this.rest[i] += dt) > 0.22) { awake[i] = 0; vx[i] = vy[i] = 0; x[i] = px[i]; y[i] = py[i]; } } else this.rest[i] = Math.max(0, this.rest[i] - dt);
      if (y[i] > this.y1 - 0.6 || x[i] < this.x0 || x[i] > this.x1) { if (y[i] > this.y1 - 0.6) { const q = Math.min(m[i], dt * 7); m[i] -= q; this.gone += q * UNIT; y[i] = Math.min(y[i], this.y1 - 0.3); this.wake(i); if (m[i] < 0.1) { this.gone += m[i] * UNIT; this.remove(i); } } else { this.gone += m[i] * UNIT; this.remove(i); } continue; }
      if (d < 0.004) continue; const a = ((y[i] - 2.5 - this.y0) | 0) * ww + ((x[i] - this.x0) | 0); if (this.fast[i] && a >= 0 && a < wet.length) wet[a] = Math.min(1, wet[a] + 0.35);
      // it takes up what it runs over
      let got = 0; this.nearBeads(x[i], y[i], 1.7, (k) => { const q = Math.hypot(this.b.x[k] - x[i], this.b.y[k] - y[i]); if (q < 0.72 + this.b.r[k] * 0.85) got += this.unbead(k); }); if (got) this.feed(i, got / UNIT);
      // and leaves a little behind: the last of the film breaks into beads
      if (this.edge[i] > 0.45 && this.fast[i] && vy[i] > 5) { this.len[i] += d; if (this.len[i] > this.lay[i]) { let up = 0; this.near(x[i], y[i], 1.9, (k, q, ex, ey) => { if (k !== i && ey < -0.25) up++; }); this.len[i] = 0; this.lay[i] = 0.9 + 3.2 * this.random(); if (!up) { const r = 0.11 + 0.30 * this.random() ** 2, c = r ** 3 / UNIT; if (m[i] > 0.4 + c) { m[i] -= c; this.bead(x[i] + (this.random() - 0.5) * 0.5, y[i] - 1.25, r); } } } }
      if (m[i] < 0.45) { let b = -1, s = 9; this.near(x[i], y[i], 1.8, (k, q) => { if (k !== i && q < s && k < this.n) { s = q; b = k; } }); if (b >= 0) { const q = m[i]; m[b] += q; this.wake(b); this.remove(i); this.sort(); } else if (!this.fast[i]) { const q = Math.cbrt(m[i] * UNIT), X = x[i], Y = y[i]; this.remove(i); this.bead(X, Y, q); this.sort(); } }
    }
  }
  // crowded parcels press apart, scattered ones draw together
  press() {
    const { x, y, m, awake, head, next, cols } = this, n = this.n, I = this.ids ??= i32(160), Q = this.qs ??= f32(160), X = this.xs ??= f32(160), Y = this.ys ??= f32(160), C = this.settings.cohesion;
    for (let i = 0; i < n; i++) {
      if (!awake[i]) continue; let c = 0, r = 0, s = 0; const xi = x[i], yi = y[i], a = ((xi - this.x0) / CELL) | 0, b = ((yi - this.y0) / CELL) | 0;
      for (let v = Math.max(0, b - 1); v <= b + 1 && v < this.rows; v++) for (let u = Math.max(0, a - 1); u <= a + 1 && u < cols; u++) for (let j = head[v * cols + u]; j >= 0 && c < 160; j = next[j]) { if (j === i || j >= n) continue; const dx = x[j] - xi, dy = y[j] - yi, q2 = dx * dx + dy * dy; if (q2 >= H * H) continue; const d = Math.sqrt(q2), q = 1 - d / H; r += q * q * m[j]; s += q * q * q * m[j]; I[c] = j; Q[c] = q; X[c] = d > 1e-4 ? dx / d : 1; Y[c] = d > 1e-4 ? dy / d : 0; c++; }
      if (!c) continue; const P = 0.060 * C * (r - 1.55), N = 0.110 * s; let ox = 0, oy = 0;
      for (let k = 0; k < c; k++) { const q = Q[k], j = I[k]; let D = P * q + N * q * q; D = clamp(D, -0.10, 0.25) * 0.5; const fx = X[k] * D, fy = Y[k] * D; if (awake[j]) { x[j] += fx; y[j] += fy; ox -= fx; oy -= fy; } else { if (Math.abs(D) > 0.030) this.wake(j); ox -= fx; oy -= fy; } }
      const o = Math.hypot(ox, oy), k = o > 0.35 ? 0.35 / o : 1; x[i] += ox * k; y[i] += oy * k;
    }
  }

  // ---- a hand. Water goes where it is pushed: some ahead, some past the sides, and some stays on the skin
  sweep(hand, dt) {
    const { shape, vx: hx, vy: hy } = hand, sp = Math.hypot(hx, hy), [bx0, by0, bx1, by1] = hand.box;
    for (let i = 0; i < this.n; i++) { const X = this.x[i], Y = this.y[i]; if (X < bx0 || X > bx1 || Y < by0 || Y > by1) continue; const h = shape(X, Y, 0.75); if (!h) continue; this.x[i] += h.nx * h.in; this.y[i] += h.ny * h.in; this.wake(i); const k = 0.55; this.vx[i] += (hx * 0.9 + h.nx * 30 - this.vx[i]) * k; this.vy[i] += (hy * 0.9 + h.ny * 30 - this.vy[i]) * k; }
    const b = this.b; for (let j = clamp(((by0 - this.y0) / CELL) | 0, 0, this.rows - 1), e = clamp(((by1 - this.y0) / CELL) | 0, 0, this.rows - 1); j <= e; j++) for (let i = clamp(((bx0 - this.x0) / CELL) | 0, 0, this.cols - 1), f = clamp(((bx1 - this.x0) / CELL) | 0, 0, this.cols - 1); i <= f; i++) for (let k = b.head[j * this.cols + i]; k >= 0;) { const q = b.next[k]; if (shape(b.x[k], b.y[k], 0.1)) hand.water += this.unbead(k); k = q; }
    while (hand.water > UNIT && sp > 15) { hand.water -= UNIT; if (this.random() < 0.55) { this.taken += UNIT; continue; } const p = hand.front(this.random(), this.random()); this.add(p[0], p[1], 1, hx * 0.8, hy * 0.8); }
  }
  volume() { let v = 0; for (let i = 0; i < this.n; i++) v += this.m[i] * UNIT; for (let i = 0; i < this.b.n; i++) v += this.b.r[i] ** 3; return v; }
}
