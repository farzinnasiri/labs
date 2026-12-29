// A sticker: a thin sheet of particles glued to the screen (extended position based dynamics).
// Bonds fail one by one under the pull of their neighbours, so the peel front, the stick-slip and the curl come out of the solver.
const HASH = (i, s) => { const x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); };

// bond: glue strength, stiff: bending, curl: how tightly it wants to roll up, stretch: give, drag: air
export const FEEL = [
  { bond: 1.0, stiff: 0.55, curl: 3.4, stretch: 0, drag: 1.6, weight: 0.9, name: 'vinyl' },
  { bond: 1.25, stiff: 0.95, curl: 0.5, stretch: 0, drag: 1.1, weight: 2.2, name: 'plaster', dust: 0.8 },
  { bond: 0.75, stiff: 0.7, curl: 4.6, stretch: 0, drag: 1.0, weight: 0.5, name: 'foil' },
  { bond: 0.8, stiff: 0.12, curl: 0.6, stretch: 0.6, drag: 1.2, weight: 0.9, name: 'net' },
  { bond: 0.6, stiff: 0.25, curl: 1.0, stretch: 0, drag: 2.0, weight: 0.8, name: 'film', dust: 5 },
  { bond: 0.65, stiff: 0.6, curl: 1.5, stretch: 0, drag: 3.2, weight: 0.45, name: 'vellum' },
  { bond: 0.8, stiff: 0.45, curl: 3.2, stretch: 0, drag: 1.4, weight: 1.0, name: 'strips', dust: 1.6, strips: 5 },
];

const ROLL = [0.05, 0.056, 0.046, 0.048, 0.046, 0.05]; // radius each sheet rolls up to
const GAP = 0.318, LINE = 0.15; // room each roll needs, and the height of a line of print

export class Sheet {
  constructor(kind, aspect, rows = 54) {
    this.kind = kind; this.rows = rows; this.cover = null; this.feel = FEEL[kind]; this.aspect = aspect;
    const strips = this.feel.strips || 1, c = (this.cell = 2 / rows), nx = (this.nx = Math.round((2 * aspect) / c) + 1), cx = (2 * aspect) / (nx - 1);
    this.cx = cx; const ys = [], strip = [];
    for (let s = 0; s < strips; s++) for (let j = Math.round((s * rows) / strips); j <= Math.round(((s + 1) * rows) / strips); j++) { ys.push(-1 + j * c); strip.push(s); }
    const ny = (this.ny = ys.length), n = (this.n = nx * ny); this.strip = strip;
    this.p = new Float32Array(n * 3); this.q = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.normal = new Float32Array(n * 3);
    this.w = new Float32Array(n); this.stuck = new Uint8Array(n).fill(1); this.bond = new Float32Array(n); this.bend = new Float32Array(n); this.rest = new Float32Array(n * 2); this.torn = new Uint8Array(n);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = -aspect + i * cx, y = ys[j];
      this.p.set([x, y, 0], k * 3); this.normal[k * 3 + 2] = 1; this.rest.set([i / (nx - 1), (y + 1) / 2], k * 2);
      const lump = 0.5 + 0.5 * Math.sin(x * 7 + 3 * Math.sin(y * 5 + kind)) * Math.sin(y * 9 + kind * 2);
      this.bond[k] = this.feel.bond * (0.72 + 0.35 * lump + 0.3 * HASH(k, kind));
    }
    const idx = [], rim = [];
    for (let j = 0; j < ny - 1; j++) if (strip[j] === strip[j + 1]) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i, b = a + 1, d = a + nx, e = d + 1; if ((i + j) & 1) idx.push(a, b, d, b, e, d); else idx.push(a, b, e, a, e, d); }
    for (let i = 0; i < nx - 1; i++) { rim.push(i, i + 1, (ny - 1) * nx + i, (ny - 1) * nx + i + 1); for (let j = 0; j < ny - 1; j++) if (strip[j] !== strip[j + 1]) rim.push(j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1); }
    for (let j = 0; j < ny - 1; j++) if (strip[j] === strip[j + 1]) rim.push(j * nx, (j + 1) * nx, j * nx + nx - 1, (j + 1) * nx + nx - 1);
    this.indices = new Uint32Array(idx); this.rim = new Uint32Array(rim);
    this.free = 0; this.touched = false; this.broke = 0; this.brokeAt = []; this.letGo = 0; this.gone = false; this.grab = null; this.curlDir = [1, 1]; this.speed = 0; this.tension = 0; this.still = 0; this.rested = 0; this.dirty = true;
    this.roll = null; this.dir = [-0.8, 0.6]; this.home = 0;
    this.gw = Math.ceil(2 * aspect / 0.05); this.height = new Float32Array(this.gw * 40);
    this.count = strips; this.loose = new Float32Array(strips); this.freed = new Int32Array(strips); this.size = new Int32Array(strips); for (let j = 0; j < ny; j++) this.size[strip[j]] += nx;
  }
  // A sheet cannot come off while the one above still covers it
  covered(k) { const c = this.cover; if (!c || c.gone || c.letGo) return false; return c.stuck[Math.round(this.rest[k * 2 + 1] * c.rows) * this.nx + (k % this.nx)] === 1; }
  release(k) { if (!this.stuck[k]) return; this.stuck[k] = 0; this.w[k] = 1; this.free++; this.freed[this.strip[(k / this.nx) | 0]]++; this.broke++; this.touched = true; if (this.brokeAt.length < 400) this.brokeAt.push(k); }
  // The triangles that can be seen: what still sticks beneath the sheet above, itself still stuck, is left out
  seen() {
    const { nx, ny, strip, stuck } = this, out = (this.shown ||= new Uint32Array(this.indices.length)); let n = 0, q = 0; const hid = (k) => stuck[k] && this.covered(k);
    for (let j = 0; j < ny - 1; j++) if (strip[j] === strip[j + 1]) for (let i = 0; i < nx - 1; i++, q += 6) { const a = j * nx + i; if (hid(a) && hid(a + 1) && hid(a + nx) && hid(a + nx + 1)) continue; for (let e = 0; e < 6; e++) out[n++] = this.indices[q + e]; }
    return (this.shownCount = n);
  }
  // Finds the particle under a point on the screen; lifted parts win over the part still glued down
  pick(x, y, reach = 1.6) {
    const { p, n, cell } = this; let best = -1, score = 1e9; const R = cell * reach;
    for (let k = 0; k < n; k++) { if (this.loose[this.strip[(k / this.nx) | 0]]) continue; const s = 3.4 / (3.4 - p[k * 3 + 2]), dx = p[k * 3] * s - x, dy = p[k * 3 + 1] * s - y, d = dx * dx + dy * dy; if (d < R * R) { const q = Math.sqrt(d) / cell - p[k * 3 + 2] * 12; if (q < score) { score = q; best = k; } } }
    return best;
  }
  // Has this sheet let go of the screen at this point?
  uncovers(x, y) { const i = Math.round((x + this.aspect) / this.cx), y1 = (y + 1) / 2; let j = 0, d = 9; for (let r = 0; r < this.ny; r++) { const e = Math.abs(this.rest[r * this.nx * 2 + 1] - y1); if (e < d) { d = e; j = r; } } return !this.stuck[j * this.nx + Math.max(0, Math.min(this.nx - 1, i))]; }
  // The loose particle that was glued closest to this point
  tip(x, y) { let b = 0, d = 1e9; for (let k = 0; k < this.n; k++) if (!this.stuck[k]) { const e = Math.hypot((this.rest[k * 2] * 2 - 1) * this.aspect - x, this.rest[k * 2 + 1] * 2 - 1 - y); if (e < d) { d = e; b = k; } } return b; }
  hold(k, x, y) {
    const { p, nx, ny, cell } = this, s = 3.4 / (3.4 - p[k * 3 + 2]), list = [], i0 = k % nx, j0 = (k / nx) | 0;
    const r = 1; for (let j = Math.max(0, j0 - r); j <= Math.min(ny - 1, j0 + r); j++) for (let i = Math.max(0, i0 - r); i <= Math.min(nx - 1, i0 + r); i++) if (Math.hypot(i - i0, j - j0) <= r + 0.5) { const q = j * nx + i; if (this.stuck[q] && this.covered(q)) continue; list.push({ q, dx: p[q * 3] - p[k * 3], dy: p[q * 3 + 1] - p[k * 3 + 1], dz: p[q * 3 + 2] - p[k * 3 + 2] }); }
    this.grab = { list, sx: x, sy: y, x, y, tx: x, ty: y, z: Math.max(p[k * 3 + 2], 0), z0: Math.max(p[k * 3 + 2], 0), cx: this.rest[k * 2] * 2 - 1, cy: this.rest[k * 2 + 1] * 2 - 1, pull: 0, frames: 0, vx: 0, vy: 0, fx: 0, fy: 0, ox: p[k * 3] * s - x, oy: p[k * 3 + 1] * s - y };
    this.touched = true; this.still = 0; this.key = k;
    if (!this.axis) { const x = this.grab.cx, y = this.grab.cy, c = Math.abs(x) > 0.85 && Math.abs(y) > 0.85, d = c ? [-0.8 * Math.sign(x), -0.6 * Math.sign(y)] : Math.abs(x) > Math.abs(y) ? [-Math.sign(x), 0] : [0, -Math.sign(y) || 1], f = d[1] > 0 || (d[1] === 0 && d[0] < 0) ? 1 : -1; this.axis = this.feel.strips ? [Math.sign(d[0]) || -1, 0] : [d[1] * f, -d[0] * f]; this.dir = d; } // the way it will roll, and so the way its back reads
    if (this.roll) { this.roll = null; for (let a = 0; a < this.n; a++) this.w[a] = this.stuck[a] ? 0 : 1; this.v.fill(0); }
  }
  heading() { // which way the sheet is being pulled, from where the held point was glued to where it is now
    const k = this.key, x = this.p[k * 3] - (this.rest[k * 2] * 2 - 1) * this.aspect, y = this.p[k * 3 + 1] - (this.rest[k * 2 + 1] * 2 - 1), m = Math.hypot(x, y); if (m > 0.05) this.dir = [x / m, y / m];
  }
  along(k, d = this.dir) { return (this.rest[k * 2] * 2 - 1) * this.aspect * d[0] + (this.rest[k * 2 + 1] * 2 - 1) * d[1]; }
  // Left alone, an opened sheet rolls itself up behind a straight peel line, clear of the layers it has uncovered
  settle() {
    const over = this.cover; if (this.feel.strips && over && over.roll && !over.letGo) over.makeRoom(over.roll.goal + GAP); // strips do not roll, but they do push
    if (this.feel.strips || this.free / this.n < 0.012 || this.grab || this.letGo) return; this.heading();
    const { n, cover } = this; if (cover && !cover.gone && !cover.letGo && !cover.roll) cover.settle(); // from the top down
    const above = cover && cover.roll && !cover.letGo ? cover.roll : null; let d = this.dir;
    const a = this.axis, g = a && (-a[1] * d[0] + a[0] * d[1] > 0 ? 1 : -1); if (a && Math.abs(-a[1] * d[0] + a[0] * d[1]) > 0.88) d = this.dir = [-a[1] * g, a[0] * g]; // square to its lettering, if it is nearly so
    if (above && above.d[0] * d[0] + above.d[1] * d[1] > 0.7) d = this.dir = above.d;
    const u = new Float32Array(n); for (let k = 0; k < n; k++) u[k] = this.along(k, d); const order = Float32Array.from(u).sort(); let f = order[Math.min(n - 1, this.free)];
    f = this.lineUp(Math.max(f, order[0] + 0.27));
    if (above && d === above.d) f = Math.min(f, cover.makeRoom(f + GAP) - GAP); else if (cover && !cover.gone && !cover.letGo) { for (let k = 0; k < n; k++) if (u[k] < f && this.covered(k)) f = u[k] - this.cell; if (f - order[0] < 0.2) return; }
    this.furl(d, f, order[0], u);
  }
  // Rolling up, simulated in fewer unknowns: the roll is a row of slices along its axis. Each has a peel front that advances against the glue
  // and a curl that winds up under its own spring; neighbours are coupled by the stiffness of the sheet, so the motion starts at the hand and runs along the roll.
  furl(d, goal, min, u) {
    const M = 30, { n, rest, aspect } = this, w = new Float32Array(n); let lo = 9, hi = -9; for (let k = 0; k < n; k++) { w[k] = -(rest[k * 2] * 2 - 1) * aspect * d[1] + (rest[k * 2 + 1] * 2 - 1) * d[0]; if (u[k] < goal + 0.1) { lo = Math.min(lo, w[k]); hi = Math.max(hi, w[k]); } }
    const at = (w[this.key] - lo) / (hi - lo) * (M - 1), F = new Float32Array(M), have = new Float32Array(M).fill(min); for (let k = 0; k < n; k++) if (!this.stuck[k]) { const j = Math.max(0, Math.min(M - 1, Math.round((w[k] - lo) / (hi - lo) * (M - 1)))); have[j] = Math.max(have[j], u[k]); }
    for (let j = 0; j < M; j++) F[j] = Math.min(goal, Math.max(min + 0.04, 0.25 * (have[Math.max(0, j - 1)] + 2 * have[j] + have[Math.min(M - 1, j + 1)])));
    this.roll = { d, f: min, goal, min, u, w, lo, hi, M, at, t: 0, r: ROLL[this.kind], F, VF: new Float32Array(M), Q: new Float32Array(M), VQ: new Float32Array(M), shut: new Uint8Array(M), A: new Float32Array(M * 82), Z: new Float32Array(M * 82), from: Float32Array.from(this.p), vel: Float32Array.from(this.v), done: false, set: false }; this.w.fill(0); this.v.fill(0);
  }
  // The next place a roll can stop with a whole line of its print facing up (lines are 0.2 apart)
  lineUp(f) { return Math.ceil((f - this.home) / LINE - 0.02) * LINE + this.home; }
  // Where this roll stops when every sheet is opened from the same corner; mid is the centre of the word on the line of print
  setPrint(ratio, mid) {
    const a = this.axis, A = this.aspect; if (this.feel.strips) return (this.print = [ratio, ratio / 2, 0]);
    const s = -a[1] * this.dir[0] + a[0] * this.dir[1] > 0 ? 1 : -1, d = [-a[1] * s, a[0] * s], F = (this.home = 0.4 + GAP * (5 - this.kind) - Math.abs(d[0]) * A - Math.abs(d[1])), turn = Math.PI * ROLL[this.kind];
    let t0 = -9, t1 = 9; for (const [c, lim] of [[0, A], [1, 1]]) { if (Math.abs(a[c]) < 1e-6) continue; const G = F - turn * 1.25, p = (-lim - d[c] * G) / a[c], q = (lim - d[c] * G) / a[c]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
    // Whole captions only: as many as fit side by side, or just the word if there is no room for the rest
    const room = (t1 - t0) / LINE, fits = Math.max(0, Math.floor(room / ratio)), wide = fits > 1 ? room / fits : Math.max(ratio, room) * 1.5, mark = fits ? (fits % 2 ? ratio / 2 : ratio / 2 + wide / 2) : mid;
    const up = (-s * (F - turn)) / LINE, z = 0.5 - (up - Math.floor(up)), z1 = z; this.print = [wide, mark, z1];
  }
  cut() { const { goal, u } = this.roll; this.free = 0; for (let k = 0; k < this.n; k++) { this.stuck[k] = u[k] < goal ? 0 : 1; this.free += 1 - this.stuck[k]; } this.freed[0] = this.free; }
  // The sheet below is opening further: roll on ahead of it
  makeRoom(f) { const R = this.roll; if (this.letGo) return 9; if (R.goal >= f) return R.goal; f = this.lineUp(f); const c = this.cover;
    if (c && !c.gone && !c.letGo) { if (c.roll && c.roll.d === R.d) f = Math.min(f, c.makeRoom(f + GAP) - GAP); else for (let k = 0; k < this.n; k++) if (R.u[k] < f && this.covered(k)) f = R.u[k] - this.cell; }
    R.goal = Math.max(R.goal, f); R.done = false; return R.goal; }
  rollUp(dt, time) {
    const R = this.roll, gust = Sheet.gust || 0; if (R.done && gust < 0.05) return; R.done = false; R.t += dt;
    const { p, n, stuck, kind, feel } = this, { d, goal, min, u, w, lo, hi, M, F, VF, Q, VQ, A, Z, from, vel, r, shut } = R, SEG = 80, subs = 3, h = dt / subs; let busy = 0;
    for (let s = 0; s < subs; s++) for (let j = 0; j < M; j++) {
      const a = Math.max(0, j - 1), b = Math.min(M - 1, j + 1), wait = R.t - Math.abs(j - R.at) * 0.011; if (wait < 0) continue;
      const glue = 0.35 + 1.3 * HASH(Math.floor(F[j] * 34) + j * 7, kind) * feel.bond, pull = 46 * (goal - F[j]) + 380 * (F[a] + F[b] - 2 * F[j]); VF[j] += (pull - 7 * VF[j]) * h; if (VF[j] < 0) VF[j] = 0; F[j] = Math.min(goal, F[j] + (VF[j] * h) / glue);
      if (wait < 0.2 && Q[j] < 0.02) continue; VQ[j] += (58 * (1 - Q[j]) - 5.2 * VQ[j] + 320 * (Q[a] + Q[b] - 2 * Q[j]) + gust * 14 * Math.sin(time * 9 + j * 0.45 + kind)) * h; Q[j] += VQ[j] * h; if (Q[j] > 0.98) shut[j] = 1; if (Q[j] > 1.32) { Q[j] = 1.32; VQ[j] *= -0.3; }
    }
    for (let j = 0; j < M; j++) {
      const L = F[j] - min, ds = L / SEG, over = Q[j] - 1, rr = r * (1 - 0.75 * (shut[j] ? over : 0)), bend = Math.PI * rr, flat = shut[j] ? 0 : Math.max(0, L - bend) * -over; let x = 0, z = 0, th = 0; const o = j * 82; A[o] = Z[o] = 0;
      for (let i = 1; i <= SEG + 1; i++) { const q = i * ds, bent = Math.max(0, Math.min(q, bend) - q + ds) + Math.max(0, q - Math.max(q - ds, bend + flat)), turn = Math.min(ds, bent) / Math.max(0.02, rr - Math.max(0, th - Math.PI) * 0.0016), m = th + turn / 2; th += turn; x -= Math.cos(m) * ds; z += Math.sin(m) * ds; // the exact bent length of each piece: rounding it would fold neighbouring slices to different angles
        A[o + i] = x; Z[o + i] = z; }
      busy = Math.max(busy, goal - F[j], Math.abs(over) * 0.35, Math.abs(VQ[j]) * 0.04);
    }
    const drag = Math.exp(-dt * 3), late = R.t > 0.75; let free = 0; R.f = 9;
    for (let j = 0; j < M; j++) R.f = Math.min(R.f, F[j]);
    for (let k = 0, b = 0; k < n; k++, b += 3) {
      const c = Math.max(0, Math.min(M - 1.001, ((w[k] - lo) / (hi - lo)) * (M - 1))), j = c | 0, e = c - j; let U = 0, H = 0;
      for (let q = 0; q < 2; q++) { const m = q ? e : 1 - e, f = F[j + q], t = f - u[k]; if (t <= 0) { U += m * u[k]; continue; } const g = Math.min(SEG, (t / (f - min)) * SEG), i = g | 0, y = g - i, o = (j + q) * 82 + i; U += m * (f + A[o] + (A[o + 1] - A[o]) * y); H += m * Math.max(0.0035 * Math.min(1, t * 40), Z[o] + (Z[o + 1] - Z[o]) * y); }
      const loose = u[k] < F[j] + (F[j + 1] - F[j]) * e; if (loose) free++; if (loose && stuck[k]) { stuck[k] = 0; this.broke++; if (this.brokeAt.length < 400) this.brokeAt.push(k); }
      const X = d[0] * U - d[1] * w[k], Y = d[1] * U + d[0] * w[k]; if (late) { p[b] = X; p[b + 1] = Y; p[b + 2] = H; continue; }
      vel[b] *= drag; vel[b + 1] *= drag; vel[b + 2] *= drag; from[b] += vel[b] * dt; from[b + 1] += vel[b + 1] * dt; from[b + 2] = Math.max(0, from[b + 2] + vel[b + 2] * dt); // whatever speed the hand gave it is kept while the curl takes over
      const back = Math.max(0, goal - u[k]) / (goal - min); let m = Math.min(1, Math.max(0, (R.t - 0.05 * back) / 0.26)); m = m * m * (3 - 2 * m); p[b] = from[b] + (X - from[b]) * m; p[b + 1] = from[b + 1] + (Y - from[b + 1]) * m; p[b + 2] = from[b + 2] + (H - from[b + 2]) * m;
    }
    this.free = this.freed[0] = free; this.tension = Math.min(1, busy * 3); this.speed = busy * 6;
    if (late && busy < 0.012) R.set = true; if (R.set && busy < 0.004 && gust < 0.05) { R.done = true; this.speed = this.tension = 0; }
    this.collide(true); this.normals();
  }
  // How far, along its peel direction, this sheet has let go
  reach() { let m = -9; if (this.feel.strips) return 9; for (let k = 0; k < this.n; k++) if (!this.stuck[k]) { const a = this.along(k); if (a > m) m = a; } return m; }
  drop() {
    const g = this.grab; if (!g) return; this.heading(); this.grab = null;
    for (const { q } of g.list) if (!this.stuck[q]) { this.w[q] = 1; this.v[q * 3] = g.vx * 0.8; this.v[q * 3 + 1] = g.vy * 0.8; }
  }
  // Lets one strip fall (most sheets are a single strip). The sheet as a whole is let go once every strip is.
  detach(s = 0, vx = 0, vy = 0) {
    this.still = 0; if (this.roll) { this.roll = null; for (let a = 0; a < this.n; a++) this.w[a] = this.stuck[a] ? 0 : 1; this.v.fill(0); }
    if (this.loose[s]) return; this.loose[s] = 1e-3; this.fling = [vx, vy];
    for (let j = 0; j < this.ny - 1; j++) if (this.strip[j] !== this.strip[j + 1] && (this.strip[j] === s || this.strip[j + 1] === s)) this.torn.fill(1, j * this.nx, (j + 1) * this.nx);
    if (this.loose.every((x) => x > 0)) this.letGo = 1e-3;
  }
  step(dt, time) {
    this.broke = 0; this.brokeAt.length = 0; if (!this.touched || this.gone) return;
    if (this.roll) return this.rollUp(dt, time);
    const pushed = this.cover && this.cover.touched && !this.cover.gone && this.cover.still <= 20;
    if (this.still > 20 && !this.grab) { if (pushed && this.collide()) this.normals(); return; } // a sheet at rest costs nothing
    const { p, q, v, w, stuck, nx, ny, n, cx, cell, feel, normal: N, strip, torn } = this, subs = 9, h = dt / subs;
    const g = this.grab;
    if (g) { g.frames++; const d = Math.hypot(g.tx - g.sx, g.ty - g.sy); g.pull = Math.max(g.pull, d); this.heading(); }
    if (this.letGo) { // the last bonds give way in a run, from the front outwards
      this.letGo += dt;
    }
    let running = false; for (let s = 0; s < this.count; s++) if (this.loose[s]) { this.loose[s] += dt; if (this.freed[s] < this.size[s]) running = true; }
    if (running) {
      const allow = Math.ceil(n * dt * 3.2); let c = 0;
      for (let k = 0; k < n && c < allow; k++) { const a = (k * 7919 + ((time * 977) | 0)) % n; if (stuck[a] && this.loose[strip[(a / nx) | 0]]) { const i = a % nx; if ((i > 0 && !stuck[a - 1]) || (i < nx - 1 && !stuck[a + 1]) || (a >= nx && !stuck[a - nx]) || (a < n - nx && !stuck[a + nx])) { this.release(a); c++; } } }
    }
    const bendK = feel.stiff, give = 1 / (1 + feel.stretch * 2.2), curl = feel.curl * cell * cell * 0.5, falling = this.loose.map((x) => (x > 0.12 ? 1 : 0)), any = falling.some((x) => x);
    const gz = (Sheet.gust || 0) * 5 / feel.weight; let strain = 0;
    const damp = Math.exp(-h * feel.drag * (g || any ? 1 : 3 + 60 * this.rested));
    for (let s = 0; s < subs; s++) {
      for (let k = 0, a = 0; k < n; k++, a += 3) {
        if (!w[k]) continue; const fall = falling[strip[(k / nx) | 0]]; q[a] = p[a]; q[a + 1] = p[a + 1]; q[a + 2] = p[a + 2];
        v[a] *= damp; v[a + 1] *= damp; v[a + 2] *= damp;
        if (fall) { v[a + 1] -= (2.2 * feel.weight + 1.2) * h; v[a + 2] += 0.9 * h; v[a] += this.fling[0] * h * 1.4; v[a + 1] += this.fling[1] * h * 1.2; const f = Math.sin(time * 5 + p[a] * 3 + p[a + 1] * 2) * 1.2 * h; v[a + 2] += f; } else if (g) { v[a + 1] -= 0.35 * feel.weight * h; if (gz) { v[a + 2] += gz * (0.4 + Math.sin(p[a] * 4 + p[a + 1] * 3 - time * 11)) * h; v[a] += gz * 0.3 * h; } }
        p[a] += v[a] * h; p[a + 1] += v[a + 1] * h; p[a + 2] += v[a + 2] * h;
      }
      if (g) {
        const f = 1 - Math.exp(-h * 34), ox = g.x, oy = g.y; g.x += (g.tx - g.x) * f; g.y += (g.ty - g.y) * f; g.vx += ((g.x - ox) / h - g.vx) * 0.12; g.vy += ((g.y - oy) / h - g.vy) * 0.12;
        const fade = Math.exp(-h / 0.045); g.fx *= fade; g.fy *= fade; if (Math.hypot(g.vx, g.vy) > Math.hypot(g.fx, g.fy)) { g.fx = g.vx; g.fy = g.vy; } // the flick a hand meant, even if it slowed just before letting go
        if (g.pull > 0.02) { const e = Math.exp(-h * 5); g.ox *= e; g.oy *= e; } const lift = Math.max(g.z0, Math.min(0.5, 0.05 + g.pull * 0.42)); g.z += (lift - g.z) * (1 - Math.exp(-h * 14)); const m = (3.4 - g.z) / 3.4, X = (g.x + g.ox) * m, Y = (g.y + g.oy) * m;
        if (g.pull > 0.02) for (const { q: k, dx, dy } of g.list) { if (stuck[k]) this.release(k); const a = k * 3; if (dx || dy) { w[k] = 0.4; continue; } w[k] = 0; p[a] += (X - p[a]) * 0.6; p[a + 1] += (Y - p[a + 1]) * 0.6; p[a + 2] += (g.z - p[a + 2]) * 0.6; }
      }
      const link = (a, b, rest, k) => { const wa = w[a], wb = w[b], ws = wa + wb; if (!ws) return; a *= 3; b *= 3; const x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], l = Math.sqrt(x * x + y * y + z * z) + 1e-9, d = ((l - rest) / l / ws) * k; p[a] += x * d * wa; p[a + 1] += y * d * wa; p[a + 2] += z * d * wa; p[b] -= x * d * wb; p[b + 1] -= y * d * wb; p[b + 2] -= z * d * wb; };
      const diag = Math.hypot(cx, cell), rev = s & 1;
      for (let jj = 0; jj < ny; jj++) { const j = rev ? ny - 1 - jj : jj, row = j * nx, up = j < ny - 1, seam = up && strip[j] !== strip[j + 1];
        for (let ii = 0; ii < nx; ii++) { const i = rev ? nx - 1 - ii : ii, k = row + i;
          if (i < nx - 1) link(k, k + 1, cx, give);
          if (!up) continue;
          if (seam) { if (!torn[k]) { const a = k * 3, b = a + nx * 3; if (w[k] + w[k + nx] > 0) { if (Math.hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]) > cell * (0.35 + 0.3 * HASH(k, 3))) { torn[k] = 1; this.broke++; } else link(k, k + nx, 0, 0.35); } } continue; }
          link(k, k + nx, cell, give); if (i < nx - 1) { link(k, k + nx + 1, diag, 0.5 * give); link(k + 1, k + nx, diag, 0.5 * give); } } }
      const flex = (a, b, c, R) => { const wa = w[a], wb = w[b], wc = w[c]; if (!(wa + wb + wc)) return; const A = a * 3, B = b * 3, C = c * 3, t = curl * R; for (let e = 0; e < 3; e++) { const d = (p[B + e] - 0.5 * (p[A + e] + p[C + e]) + t * N[B + e]) * bendK * 0.5; p[B + e] -= d * wb; p[A + e] += d * 0.5 * wa; p[C + e] += d * 0.5 * wc; } };
      const [CX, CY] = this.curlDir;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (i > 0 && i < nx - 1) flex(k - 1, k, k + 1, CX); if (j > 0 && j < ny - 1 && strip[j - 1] === strip[j + 1]) flex(k - nx, k, k + nx, CY); }
      for (let k = 0, a = 0; k < n; k++, a += 3) {
        if (!w[k]) continue; if (p[a + 2] < 0.004 && !falling[strip[(k / nx) | 0]]) { p[a + 2] = 0.004; p[a] += (q[a] - p[a]) * 0.3; p[a + 1] += (q[a + 1] - p[a + 1]) * 0.3; }
        const lim = 0.09; for (let e = 0; e < 3; e++) { let d = p[a + e] - q[a + e]; if (d > lim) d = lim; else if (d < -lim) d = -lim; v[a + e] = d / h; }
      }
      // Glue: a bond fails when a freed neighbour stretches the link or levers it upwards
      if (!this.letGo) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (!stuck[k]) continue; let pull = 0;
        const test = (m, r) => { if (stuck[m]) return; const a = k * 3, b = m * 3, x = p[b] - p[a], y = p[b + 1] - p[a + 1], z = p[b + 2] - p[a + 2], l = Math.sqrt(x * x + y * y + z * z); const f = Math.max(0, l / r - 1) * 9 + Math.max(0, z / r) * 0.95; if (f > pull) pull = f; };
        if (i > 0) test(k - 1, cx); if (i < nx - 1) test(k + 1, cx); if (j > 0 && strip[j] === strip[j - 1]) test(k - nx, cell); if (j < ny - 1 && strip[j] === strip[j + 1]) test(k + nx, cell);
        if (pull > strain) strain = pull; if (pull > this.bond[k] && !this.covered(k)) this.release(k); }
    }
    this.tension += (Math.min(1, strain / feel.bond) - this.tension) * 0.4;
    let fastest = 0; for (let a = 0; a < n * 3; a++) { const x = v[a] < 0 ? -v[a] : v[a]; if (x > fastest) fastest = x; }
    this.rested = g || any ? 0 : this.rested + dt; this.still = !g && !any && !this.broke && (fastest < 0.05 || this.rested > 1) ? this.still + 1 : 0;
    if (!any) this.collide();
    this.normals(); if (g) this.speed = Math.hypot(g.vx, g.vy); else this.speed *= 0.9;
    if (this.letGo > 0.6) { let out = true; for (let k = 0; k < n; k += 3) { const s = 3.4 / Math.max(0.4, 3.4 - p[k * 3 + 2]); if (Math.abs(p[k * 3] * s) < this.aspect + 0.32 && Math.abs(p[k * 3 + 1] * s) < 1.36) { out = false; break; } } if (out || this.letGo > 5) this.gone = true; }
  }
  // Folded parts lie on top of whatever the sheets above have already folded over
  collide(only) {
    const { p, n, normal: N, stuck, height: H, gw, aspect, cover } = this, up = cover && cover.touched && !cover.gone && !cover.letGo ? cover.height : null; let moved = false;
    if (up) H.set(up); else H.fill(0);
    for (let k = 0, a = 0; k < n; k++, a += 3) {
      if (stuck[k]) continue; const x = Math.floor((p[a] + aspect) / 0.05), y = Math.floor((p[a + 1] + 1) / 0.05); if (x < 0 || y < 0 || x >= gw || y >= 40) continue; const c = y * gw + x;
      if (!only && up && N[a + 2] < 0.35 && up[c] > 0.01 && p[a + 2] < up[c] + 0.015) { p[a + 2] += (up[c] + 0.015 - p[a + 2]) * 0.5; moved = true; }
      if (p[a + 2] > H[c]) H[c] = p[a + 2];
    }
    if (moved) this.dirty = true; return moved;
  }
  normals() {
    this.dirty = true;
    const { p, nx, ny, normal: N, strip, bend } = this;
    for (let j = 0; j < ny; j++) { const lo = j > 0 && strip[j - 1] === strip[j] ? nx : 0, hi = j < ny - 1 && strip[j + 1] === strip[j] ? nx : 0;
      for (let i = 0; i < nx; i++) { const k = j * nx + i, l = (k - (i > 0 ? 1 : 0)) * 3, r = (k + (i < nx - 1 ? 1 : 0)) * 3, d = (k - lo) * 3, u = (k + hi) * 3;
        const ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[u] - p[d], by = p[u + 1] - p[d + 1], bz = p[u + 2] - p[d + 2], x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, m = 1 / (Math.sqrt(x * x + y * y + z * z) + 1e-12), a = k * 3;
        const c = this.stuck[k] ? 0 : Math.abs(p[l] + p[r] - 2 * p[a]) + Math.abs(p[l + 2] + p[r + 2] - 2 * p[a + 2]) + Math.abs(p[u + 2] + p[d + 2] - 2 * p[a + 2]);
        bend[k] = (i > 0 && i < nx - 1 && lo && hi ? c : 0) / this.cell; N[a] = x * m; N[a + 1] = y * m; N[a + 2] = z * m; } }
  }
}
