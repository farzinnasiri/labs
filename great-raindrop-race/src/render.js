import { open, kit } from './gl.js';
import * as S from './shaders.js';
import { ARC, COS, SIN } from './sim.js';

export const LOOK = { refraction: 1, exposure: 1, bokeh: 1, grain: 1, bloom: 1, grime: 1, condensation: 1, camera: 1 };

export class Renderer {
  constructor(canvas) {
    const gl = (this.gl = open(canvas)); if (!gl) throw new Error('no webgl2'); this.canvas = canvas; const k = (this.k = kit(gl));
    this.p = { unpack: k.program(S.UNPACK), bead: k.program(S.BEAD_F, S.BEAD_V), drop: k.program(S.DROP_F, S.DROP_V), thread: k.program(S.THREAD_F, S.THREAD_V), glass: k.program(S.GLASS), down: k.program(S.DOWN), up: k.program(S.UP), meter: k.program(S.METER), develop: k.program(S.DEVELOP) };
    this.ride = k.picture(); this.mist = k.picture(); this.soft = k.target(960, 540, true); this.sharp = k.target(960, 540, true); this.mean = [k.target(1, 1), k.target(1, 1)];
    this.beads = k.swarm([2, 2], 16000); this.drops = k.swarm([4, 4, 4, 4, 4, 4], 1500); this.threads = k.swarm([4, 4], 9000); this.look = { ...LOOK }; this.frames = 0;
  }
  resize(w, h) {
    if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.canvas.width = w; this.canvas.height = h; const k = this.k; for (const t of [this.field, this.scene, ...(this.down || []), ...(this.up || [])]) k.drop(t);
    this.field = k.target(w, h); this.scene = k.target(w, h); this.down = []; this.up = []; for (let i = 1; i <= 6; i++) { this.down.push(k.target(w >> i, h >> i, i === 3)); if (i < 6) this.up.push(k.target(w >> i, h >> i)); }
  }
  street(source) { const k = this.k; k.load(this.ride, source); k.fill(this.p.unpack, { ride: this.ride, half_: 0 }, this.soft); k.fill(this.p.unpack, { ride: this.ride, half_: 1 }, this.sharp); k.mips(this.soft); k.mips(this.sharp); this.seen = true; }
  setMist(canvas) { this.k.load(this.mist, canvas); }
  // cam: { x, y, w, h } the part of the glass in the picture, in mm, { ex, ey } the eye, { tx, ty } where it turns, dist
  water(sim, view) {
    const { gl, k } = this; k.into(this.field); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    const b = sim.bead, A = this.beads.data; let n = 0; for (let i = 0; i < b.top; i++) { if (b.cell[i] < 0) continue; A[n++] = b.x[i]; A[n++] = b.y[i]; A[n++] = b.r[i]; A[n++] = b.k[i]; } k.use(this.p.bead, { view }); this.beads.draw(n / 4);
    const t = sim.node, B = this.threads.data; n = 0; const wide = (i) => { let a = t.v[i] * 2, c = 2; for (let k = t.prev[i], q = 0; k >= 0 && q < 3; k = t.prev[k], q++) { a += t.v[k]; c++; } for (let k = t.next[i], q = 0; k >= 0 && q < 3; k = t.next[k], q++) { a += t.v[k]; c++; } return Math.sqrt((a / c / 0.7) * 7.5); };
    for (let i = 0; i < t.top && n < B.length - 8; i++) { if (t.cell[i] < 0) continue; const j = t.next[i]; if (j < 0) { const q = t.prev[i]; if (q >= 0) continue; } const e = j < 0 ? i : j; B[n++] = t.x[i]; B[n++] = t.y[i]; B[n++] = wide(i); B[n++] = 0; B[n++] = t.x[e]; B[n++] = t.y[e] + (e === i ? 0.05 : 0); B[n++] = wide(e); B[n++] = 0; }
    for (const d of sim.drops) { if (!d.moving || d.tail < 0 || t.cell[d.tail] < 0 || t.own[d.tail] !== d.id || n > B.length - 8) continue; const i = d.tail, w = wide(i); B[n++] = t.x[i]; B[n++] = t.y[i]; B[n++] = w; B[n++] = 0; B[n++] = d.x; B[n++] = d.y; B[n++] = Math.max(w, d.r * 0.5); B[n++] = 0; }
    k.use(this.p.thread, { view }); gl.blendEquation(gl.MAX); this.threads.draw(n / 8); gl.blendEquation(gl.FUNC_ADD);
    const D = this.drops.data; n = 0; for (const d of sim.drops) { if (n > D.length - 24) break; const v = Math.hypot(d.vx, d.vy), ux = v > 1 ? d.vx / v : 0, uy = v > 1 ? d.vy / v : 1; D[n++] = d.x; D[n++] = d.y; D[n++] = d.h; D[n++] = d.reach; D[n++] = ux; D[n++] = uy; D[n++] = 0.28 + 0.18 * Math.min(1, v / 60); D[n++] = (d.id * 0.618) % 1; let m = 0; for (let i = 0; i < ARC; i++) m += d.arc[i]; D[n++] = m / ARC; for (let h = 1; h < 8; h++) { let c = 0, s = 0; for (let i = 0; i < ARC; i++) { const q = (h * i) % ARC; c += d.arc[i] * COS[q]; s += d.arc[i] * SIN[q]; } D[n++] = (c * 2) / ARC; D[n++] = (s * 2) / ARC; } D[n++] = 0; }
    k.use(this.p.drop, { view }); this.drops.draw(n / 24); gl.disable(gl.BLEND);
  }
  draw(sim, cam, o) {
    const { k, look: L } = this, view = [cam.x, cam.y, 2 / cam.w, 2 / cam.h], px = [1 / this.w, 1 / this.h]; this.water(sim, view);
    k.fill(this.p.glass, { field: this.field, soft: this.soft, sharp: this.sharp, mist: this.mist, view, px, size: [o.width, o.height], eye: [cam.ex, cam.ey], turn: [cam.tx, cam.ty], dist: cam.dist, time: o.time, bend: L.refraction, focus: L.bokeh, expose: L.exposure * 1.0, shade: o.shade, fog: L.condensation, grime: L.grime, lampx: o.lamp, mark: o.marks, frame: o.frame, zoom: o.zoom }, this.scene);
    let a = this.scene; this.down.forEach((t, i) => { k.fill(this.p.down, { a, px: [1 / a.w, 1 / a.h], first: i ? 0 : 1 }, t); a = t; }); k.mips(this.down[2]);
    for (let i = 4; i >= 0; i--) { k.fill(this.p.up, { a, b: this.down[i], px: [1 / a.w, 1 / a.h], k: 0.85 }, this.up[i]); a = this.up[i]; }
    const [m, q] = this.mean; k.fill(this.p.meter, { a: this.down[2], b: m, k: this.frames++ ? 1 - Math.exp(-o.dt / 0.9) : 1 }, q); this.mean = [q, m];
    k.fill(this.p.develop, { a: this.scene, bloom: this.up[0], mean: q, px, time: o.time, grain: L.grain, glow: 0.035 * L.bloom, wide: this.w / this.h }, null);
  }
}
