// Keeps the picture steady on whatever it runs on. The size at which the world is drawn moves up and down in steps of a few
// per cent, too small to see; plants and edge smoothing change only in the dark between two days. On a fast display that
// the machine cannot fill, every second refresh is used: an even 60 looks better than an uneven 90.
const PLANTS = [[1, 4], [0.8, 4], [0.55, 2], [0.35, 2], [0.2, 0]];
export class Quality {
  constructor(app, start = 0) { this.app = app; this.level = 0; this.times = []; this.rest = 0.4; this.refresh = 16.7; this.best = []; this.good = 0; this.wait = 5; this.stride = 1; this.n = 0; this.log = []; if (start) { this.set(start); this.size(1 - start * 0.13); } }
  set(n) { this.level = Math.min(PLANTS.length - 1, Math.max(0, n)); const [p, s] = PLANTS[this.level], { view, flora } = this.app; for (const m of [...flora.grass, flora.leaves]) { m.userData.all ??= m.geometry.instanceCount; m.geometry.instanceCount = Math.round(m.userData.all * p); } if ((view.samples ?? 4) !== s) { view.samples = s; view.alloc(); } }
  size(v) { const { view } = this.app; v = Math.min(1, Math.max(0.5, v)); if (Math.abs(v - view.scale) < 0.004) return false; view.scale = v; view.alloc(); this.log.push([Math.round(this.app.time * 10) / 10, +v.toFixed(3)]); this.times.length = 0; this.rest = 0.35; return true; }
  skip() { return this.stride > 1 && ++this.n % this.stride !== 0; }
  frame(ms) {
    const { app } = this, view = app.view; if (ms > 250 || ms <= 0) return; this.best.push(ms); if (this.best.length > 240) this.best.shift(); if (this.best.length % 40 === 0) this.refresh = [...this.best].sort((a, b) => a - b)[Math.floor(this.best.length * 0.1)];
    if (app.night > 0.97 && !app.ending) { const want = view.scale < 0.62 ? Math.min(4, this.level + 1) : view.scale > 0.96 && this.level > 0 && this.good > 6 ? this.level - 1 : this.level; if (want !== this.level && !this.moved) { this.moved = true; this.set(want); this.rest = 0.6; } } else if (app.night < 0.5) this.moved = false;
    if (this.rest > 0) { this.rest -= ms / 1000; return; } this.times.push(ms); if (this.times.length < 45) return;
    const s = this.times.sort((a, b) => a - b), goal = this.refresh, late = s.filter((v) => v > goal * 1.45).length / s.length, secs = s.reduce((a, v) => a + v, 0) / 1000; this.times = [];
    if (late > 0.08) { this.good = 0; if (this.rose) { this.wait = Math.min(60, this.wait * 2); this.rose = false; } if (goal < 11 && this.stride === 1 && view.scale < 0.86) { this.stride = 2; this.best = []; this.rest = 1; return; } this.size(view.scale * (late > 0.6 && app.time < 3 ? 0.86 : 0.95)); }
    else { this.good += secs; if (late < 0.03 && this.good > this.wait && view.scale < 1) { this.good = 0; this.rose = this.size(view.scale * 1.04); } }
  }
}
