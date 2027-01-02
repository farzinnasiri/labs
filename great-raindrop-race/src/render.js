import { open, kit } from './gl.js';
import * as S from './shaders.js';

export const LOOK = { refraction: 1, exposure: 1, bokeh: 1, grain: 1, bloom: 1, grime: 1, condensation: 1, camera: 1 };
const FINE = 5.5;       // texels in a mm of glass, for the water

export class Renderer {
  constructor(canvas) {
    const gl = (this.gl = open(canvas)); if (!gl) throw new Error('no webgl2'); this.canvas = canvas; const k = (this.k = kit(gl)), P = (f, v) => k.program(f, v);
    this.p = { unpack: P(S.UNPACK), bead: P(S.BEAD_F, S.BEAD_V), spot: P(S.SPOT_F, S.SPOT_V), film: P(S.FILM), tense: P(S.TENSE), mask: P(S.MASK), relax: P(S.RELAX), surface: P(S.SURFACE), glass: P(S.GLASS), down: P(S.DOWN), up: P(S.UP), meter: P(S.METER), develop: P(S.DEVELOP) };
    this.ride = k.picture(); this.hand = k.picture(); this.soft = k.target(960, 540, true); this.sharp = k.target(960, 540, true); this.mean = [k.target(1, 1), k.target(1, 1)];
    this.beads = k.swarm([2, 2], 16000); this.spots = k.swarm([4], 7200); this.look = { ...LOOK }; this.frames = 0;
  }
  resize(w, h) {
    if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.canvas.width = w; this.canvas.height = h; const k = this.k; for (const t of [this.beadsT, this.field, this.scene, ...(this.down || []), ...(this.up || [])]) k.drop(t);
    this.beadsT = k.target(w, h); this.field = k.target(w, h); this.scene = k.target(w, h); this.down = []; this.up = []; for (let i = 1; i <= 6; i++) { this.down.push(k.target(w >> i, h >> i, i === 3)); if (i < 6) this.up.push(k.target(w >> i, h >> i)); }
  }
  // the piece of glass the water lives on, in mm
  glass(width, height) {
    const k = this.k, x = -width / 2 - 5, y = -5, W = width + 10, H = height + 7, w = Math.ceil((W * FINE) / 8) * 8, h = Math.ceil((H * FINE) / 8) * 8; for (const t of this.own || []) k.drop(t);
    this.area = [x, y, 2 / W, 2 / H]; this.spotT = k.target(w, h); this.films = [k.target(w, h), k.target(w, h)]; this.bodies = [k.target(w, h), k.target(w, h)]; this.levels = [0, 1, 2, 3].map((i) => ({ mask: k.target(w >> i, h >> i), a: k.target(w >> i, h >> i, !i), b: k.target(w >> i, h >> i), d2: ((W / (w >> i)) ** 2) })); this.own = [this.spotT, ...this.films, ...this.bodies, ...this.levels.flatMap((l) => [l.mask, l.a, l.b])];
  }
  street(source) { const k = this.k; k.load(this.ride, source); k.fill(this.p.unpack, { ride: this.ride, half_: 0 }, this.soft); k.fill(this.p.unpack, { ride: this.ride, half_: 1 }, this.sharp); k.mips(this.soft); k.mips(this.sharp); this.seen = true; }
  setHand(image) { this.hand = this.k.photo(image); }
  water(w, view, hand, dt, time) {
    const { gl, k, p } = this, glass = this.area; gl.clearColor(0, 0, 0, 0);
    k.into(this.beadsT); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); const b = w.b, A = this.beads.data; let n = 0; for (let i = 0; i < b.n; i++) { if (b.r[i] <= 0) continue; A[n++] = b.x[i]; A[n++] = b.y[i]; A[n++] = b.r[i]; A[n++] = b.k[i]; } k.use(p.bead, { view }); this.beads.draw(n / 4);
    k.into(this.spotT); gl.clear(gl.COLOR_BUFFER_BIT); const B = this.spots.data; n = 0; for (let i = 0; i < w.n; i++) { B[n++] = w.x[i]; B[n++] = w.y[i]; B[n++] = 1.45 * Math.cbrt(Math.max(0.1, w.m[i])); B[n++] = w.vy[i]; } k.use(p.spot, { glass }); this.spots.draw(n / 4); gl.disable(gl.BLEND);
    // from coarse to fine, each starting where the last one got to
    const L = this.levels, [b0, b1] = this.bodies, W = b0.w, H = b0.h; k.fill(p.tense, { a: this.spotT, way: [1 / W, 0], first: 1 }, b0); k.fill(p.tense, { a: b0, way: [0, 1 / H], first: 0 }, b1); k.fill(p.mask, { a: b1 }, L[0].mask); for (let i = 1; i < 4; i++) k.fill(p.down, { a: L[i - 1].mask, px: [1 / L[i - 1].mask.w, 1 / L[i - 1].mask.h], first: 0 }, L[i].mask);
    let from = null; for (let i = 3; i >= 0; i--) { const l = L[i]; let [a, c] = [l.a, l.b]; for (let j = 0, m = [8, 8, 10, 14][i]; j < m; j++) { const src = j ? a : from || a; k.fill(p.relax, { a: src, mask: l.mask, px: j || !from ? [1 / l.a.w, 1 / l.a.h] : [1 / l.a.w, 1 / l.a.h], d2: l.d2, first: j || from ? 0 : 1 }, c); [a, c] = [c, a]; } from = a; }
    k.mips(from);
    const pad = new Float32Array(40), padr = new Float32Array(20); hand.pads.forEach((q, i) => { pad.set(q.subarray(0, 4), i * 4); padr.set(q.subarray(4), i * 2); });
    const [f, g] = this.films; k.fill(p.film, { a: f, spots: this.spotT, press_: from, glass, dt, time, pad, padr, press: hand.touching ? 1 : 0, way: [hand.vx, hand.vy] }, g); this.films = [g, f];
    k.fill(p.surface, { beads: this.beadsT, spots: b1, press_: from, film: this.films[0], view, glass, dim: [this.spotT.w, this.spotT.h], time }, this.field);
  }
  // cam: { x, y, w, h } the part of the glass in the picture, in mm, { ex, ey } the eye, { tx, ty } where it turns, dist
  draw(water, hand, cam, o) {
    const { k, look: L } = this, view = [cam.x, cam.y, 2 / cam.w, 2 / cam.h], px = [1 / this.w, 1 / this.h], h = hand.place; this.water(water, view, hand, o.dt, o.time);
    k.fill(this.p.glass, { field: this.field, soft: this.soft, sharp: this.sharp, hand: this.hand, hat: h.at, hturn: h.turn, lift: h.lift, view, px, size: [o.width, o.height], eye: [cam.ex, cam.ey], turn: [cam.tx, cam.ty], dist: cam.dist, time: o.time, bend: L.refraction, focus: L.bokeh, expose: L.exposure, shade: o.shade, fog: L.condensation, grime: L.grime, lampx: o.lamp, frame: o.frame, zoom: o.zoom }, this.scene);
    let a = this.scene; this.down.forEach((t, i) => { k.fill(this.p.down, { a, px: [1 / a.w, 1 / a.h], first: i ? 0 : 1 }, t); a = t; }); k.mips(this.down[2]);
    for (let i = 4; i >= 0; i--) { k.fill(this.p.up, { a, b: this.down[i], px: [1 / a.w, 1 / a.h], k: 0.85 }, this.up[i]); a = this.up[i]; }
    const [m, q] = this.mean; k.fill(this.p.meter, { a: this.down[2], b: m, k: this.frames++ ? 1 - Math.exp(-o.dt / 0.9) : 1 }, q); this.mean = [q, m];
    k.fill(this.p.develop, { a: this.scene, bloom: this.up[0], mean: q, px, time: o.time, grain: L.grain, glow: 0.035 * L.bloom, wide: this.w / this.h }, null);
  }
}
