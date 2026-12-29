// From 21 points of a hand to its outline on the glass. Widths are real ones, in metres; how large the hand appears is read from its own points.
const F = [[1, 2, 0.0135, 0.0125], [2, 3, 0.0125, 0.0112], [3, 4, 0.0112, 0.0098], [5, 6, 0.0112, 0.0100], [6, 7, 0.0100, 0.0090], [7, 8, 0.0090, 0.0082], [9, 10, 0.0112, 0.0102], [10, 11, 0.0102, 0.0092], [11, 12, 0.0092, 0.0084], [13, 14, 0.0108, 0.0096], [14, 15, 0.0096, 0.0088], [15, 16, 0.0088, 0.0080], [17, 18, 0.0100, 0.0086], [18, 19, 0.0086, 0.0078], [19, 20, 0.0078, 0.0070],
  // the palm: spokes from the wrist and the ball of the thumb to the knuckles, wide enough to close
  [0, 1, 0.022, 0.018], [0, 5, 0.024, 0.0125], [0, 9, 0.026, 0.0130], [0, 13, 0.026, 0.0125], [0, 17, 0.024, 0.0115], [1, 5, 0.018, 0.0120], [5, 9, 0.0115, 0.0115], [9, 13, 0.0115, 0.0115], [13, 17, 0.0115, 0.0105]];
export const PARTS = F.length + 1; // the last one is the wrist and the start of the forearm
const FORCE = new URLSearchParams(location.search).get('finder');
// The graphics card is several times faster, but may be missing or slow to get ready. The processor steps in until then, or for good.
export class Finder {
  constructor(url) { this.url = url; this.ready = false; this.load = 0; this.failed = null; this.wait = null; this.id = 0; this.w = this.next = this.kind = null; this.up = {}; }
  begin() { this.start(FORCE || 'gpu'); }
  start(kind) {
    if (this.up[kind]) return; const w = (this.up[kind] = new Worker(this.url + '?' + kind)), bad = (why) => { w.terminate(); this.up[kind] = 'bad'; if (this.w === w) { this.w = null; this.ready = false; const f = this.wait; this.wait = null; f?.(null); } if (kind === 'gpu' && FORCE !== 'gpu') { clearTimeout(this.late); if (this.up.cpu === 'bad') this.failed = why; else this.start('cpu'); } else if (this.up.gpu === 'bad' || FORCE) this.failed = why; };
    w.onerror = (e) => bad(e.message || 'worker'); w.onmessage = ({ data: d }) => {
      if (d.error) return bad(d.error); if (d.load) { this.load = Math.max(this.load, d.load); if (d.load === 1 && kind === 'gpu' && !FORCE) this.late = setTimeout(() => this.start('cpu'), 3000); return; } if (!d.ready) { const f = this.wait; this.wait = null; f?.(d); return; }
      clearTimeout(this.late); this.ms = { ...this.ms, [kind]: d.ms }; this.took = d.up; if (kind === 'gpu' && d.ms > 45 && !this.up.cpu && FORCE !== 'gpu') this.start('cpu');
      // measured without a hand; with one, the processor needs several times longer. So the graphics card wins unless it is plainly slow
      if (this.w && (kind === 'gpu' ? d.ms > 45 && d.ms > this.ms.cpu : d.ms > this.ms.gpu * 0.5)) { w.terminate(); this.up[kind] = 'bad'; return; }
      if (this.w) this.next = [w, kind]; else { this.w = w; this.kind = kind; this.ready = true; }
    };
  }
  // it has stopped answering: let go of it and take the other one
  revive() { const k = this.kind; if (!this.w) return; this.w.terminate(); this.up[k] = 'bad'; this.w = null; this.ready = false; this.wait = null; if (this.next) { [this.w, this.kind] = this.next; this.next = null; this.ready = true; } else { const o = k === 'gpu' ? 'cpu' : 'gpu'; if (this.up[o] === 'bad') this.failed = 'silent'; else this.start(o); } }
  look(img, t) { if (this.next) { this.w.terminate(); this.up[this.kind] = null; [this.w, this.kind] = this.next; this.next = null; } return new Promise((ok) => { if (!this.w) return ok(null); this.wait = ok; this.w.postMessage({ id: ++this.id, img, t }, [img]); }); }
}
// camera points to glass millimetres; m: { x0, y0, sx, sy } as made by the page
export function outline(h, m, asp) {
  const P = new Float32Array(42), { p, w } = h; for (let i = 0; i < 21; i++) { P[i * 2] = m.x(p[i * 2]); P[i * 2 + 1] = m.y(p[i * 2 + 1]); }
  const s2 = (a, k) => { let x = 0, y = 0, s = 0; for (let i = 0; i < 21; i++) { x += a[i * 2]; y += a[i * 2 + 1]; } x /= 21; y /= 21; for (let i = 0; i < 21; i++) s += (a[i * 2] - x) ** 2 + (a[i * 2 + 1] - y) ** 2; return s; }; const scale = Math.sqrt(s2(P) / Math.max(1e-7, s2(w)));
  let cx = 0, cy = 0; for (const i of [0, 5, 9, 13, 17]) { cx += P[i * 2] / 5; cy += P[i * 2 + 1] / 5; } return { P, scale, cx, cy };
}
// How firmly each part lies on the glass: fingertips, heel and edge press, the hollow of the palm hardly touches. In the order of F
const FIRM = [0.7, 0.8, 1, 0.55, 0.7, 1, 0.55, 0.7, 1, 0.55, 0.7, 1, 0.6, 0.75, 1, 1, 0.35, 0.2, 0.2, 0.95, 0.6, 0.8, 0.8, 0.8];
// the swept area between two poses of one hand, as parts: x, y of both ends then, both ends now, the two radii, which hand, how firm
export function sweep(a, b, out, hand) {
  const s = (a.scale + b.scale) / 2, seg = (ax, ay, bx, by, cx, cy, dx, dy, r0, r1, firm) => out.push(ax, ay, bx, by, cx, cy, dx, dy, r0 * s, r1 * s, hand, firm);
  F.forEach(([i, j, r0, r1], n) => seg(a.P[i * 2], a.P[i * 2 + 1], a.P[j * 2], a.P[j * 2 + 1], b.P[j * 2], b.P[j * 2 + 1], b.P[i * 2], b.P[i * 2 + 1], r0, r1, FIRM[n]));
}
// Follows up to two hands from picture to picture. Returns, for each, the pose before and the pose now.
export class Tracks {
  constructor() { this.t = []; this.n = 0; this.big = 0; }
  reset() { this.now = undefined; this.t = []; this.big = 0; }
  // now: when the picture was taken, not when the answer came. On a slow machine pictures lie further apart, and a hand is kept for longer.
  step(list, now) {
    const gap = this.now === undefined ? 0 : now - this.now, keep = Math.min(1.2, Math.max(0.35, gap * 2.5)); this.now = now;
    this.big *= 0.995; for (const h of list) this.big = Math.max(this.big, h.scale); const use = list.filter((h) => h.scale > 85 && h.scale > this.big * 0.5), out = [];
    const pairs = []; use.forEach((h, i) => this.t.forEach((t) => { const dt = now - t.seen, d = Math.min(Math.hypot(h.cx - t.b.cx - t.vx * dt, h.cy - t.b.cy - t.vy * dt), Math.hypot(h.cx - t.b.cx, h.cy - t.b.cy)); if (dt < keep && d < 0.18 * h.scale + 5 * h.scale * dt) pairs.push([d, i, t]); })); pairs.sort((a, b) => a[0] - b[0]); const mine = new Map(), used = new Set(); for (const [, i, t] of pairs) if (!mine.has(i) && !used.has(t)) { mine.set(i, t); used.add(t); }
    for (const [i, h] of use.entries()) { let best = mine.get(i) || null;
      if (!best) { const free = [0, 1].find((s) => !this.t.some((t) => t.slot === s)); if (free === undefined) continue; best = { id: ++this.n, slot: free, b: h, last: h, vx: 0, vy: 0, seen: now, n: 1 }; this.t.push(best); continue; }
      const dt = Math.max(0.008, now - best.seen), vx = (h.cx - best.b.cx) / dt, vy = (h.cy - best.b.cy) / dt; best.vx += (vx - best.vx) * 0.6; best.vy += (vy - best.vy) * 0.6; const a = best.b; best.b = h; best.seen = now; best.n++; let far = 0; for (let i = 0; i < 42; i += 2) far = Math.max(far, Math.hypot(h.P[i] - best.last.P[i], h.P[i + 1] - best.last.P[i + 1])); best.speed = Math.hypot(best.vx, best.vy);
      // one wrong picture is not a hand: it counts from the third on, and the stroke then begins where it was first seen
      if (best.n < 3 || (far < 2.4 && best.sure)) continue; out.push({ t: best, a: best.last, b: h, dt, first: !best.sure }); best.sure = true; best.last = h; }
    const gone = this.t.filter((t) => now - t.seen > keep); this.t = this.t.filter((t) => now - t.seen <= keep); return { out, gone };
  }
}
