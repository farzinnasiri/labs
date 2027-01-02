// The hand on the other side of the glass. It follows the pointer a little late, as an arm does, and lies on the glass while the button is down.
const MM = 0.104, AT = [335, 395];       // the photo: mm in a pixel, and the pixel that follows the finger
export const PHOTO = [864, 1152];
// where it touches, in pixels of the photo: fingers, thumb, palm, and the webs between them, fitted to its outline
const PADS = [[89, 381, 203, 633, 30, 36], [220, 229, 275, 487, 32, 38], [313, 133, 359, 423, 36, 40], [483, 177, 475, 683, 34, 40], [687, 500, 619, 735, 38, 43], [262, 696, 371, 578, 78, 114], [305, 761, 530, 751, 98, 100], [333, 845, 491, 839, 90, 95], [319, 479, 437, 531, 45, 45], [493, 589, 561, 723, 21, 26]];
export class Hand {
  constructor() { this.x = this.y = this.tx = this.ty = 0; this.vx = this.vy = this.a = 0; this.lift = 1; this.down = false; this.water = 0; this.box = [0, 0, 0, 0]; this.pads = PADS.map(() => new Float32Array(6)); this.shape = this.shape.bind(this); this.front = this.front.bind(this); this.hit = { nx: 0, ny: 0, in: 0 }; }
  get on() { return this.lift < 0.999; }
  get touching() { return this.lift < 0.12; }
  press(x, y) { this.down = true; this.tx = x; this.ty = y; if (this.lift > 0.9) { this.x = x; this.y = y + 14; this.vx = this.vy = 0; } }
  move(x, y) { this.tx = x; this.ty = y; }
  release() { this.down = false; }
  step(dt) {
    this.lift += ((this.down ? 0 : 1) - this.lift) * (1 - Math.exp(-dt * (this.down ? 17 : 5))); if (!this.down && this.lift > 0.985) this.lift = 1; if (!this.on) return;
    const w = 24, ty = this.ty + (this.down ? 0 : 26 * this.lift); this.vx += (w * w * (this.tx - this.x) - 2 * w * this.vx) * dt; this.vy += (w * w * (ty - this.y) - 2 * w * this.vy) * dt; this.x += this.vx * dt; this.y += this.vy * dt;
    this.a += (Math.max(-0.45, Math.min(0.45, this.vx * 0.0011)) + 0.10 - this.a) * (1 - Math.exp(-dt * 7)); const c = Math.cos(this.a) * MM, s = Math.sin(this.a) * MM, b = this.box; b[0] = b[1] = 1e9; b[2] = b[3] = -1e9;
    PADS.forEach((p, i) => { const q = this.pads[i]; for (let k = 0; k < 2; k++) { const X = p[k * 2] - AT[0], Y = p[k * 2 + 1] - AT[1], r = (q[4 + k] = p[4 + k] * MM); q[k * 2] = this.x + X * c - Y * s; q[k * 2 + 1] = this.y + X * s + Y * c; b[0] = Math.min(b[0], q[k * 2] - r - 1); b[1] = Math.min(b[1], q[k * 2 + 1] - r - 1); b[2] = Math.max(b[2], q[k * 2] + r + 1); b[3] = Math.max(b[3], q[k * 2 + 1] + r + 1); } });
  }
  // is this under the hand, and which way is out
  shape(x, y, more) {
    let best = 0, h = this.hit; for (const q of this.pads) { const ax = q[2] - q[0], ay = q[3] - q[1], t = Math.max(0, Math.min(1, ((x - q[0]) * ax + (y - q[1]) * ay) / (ax * ax + ay * ay))), dx = x - q[0] - ax * t, dy = y - q[1] - ay * t, d = Math.hypot(dx, dy) + 1e-4, n = q[4] + (q[5] - q[4]) * t + more - d; if (n > best) { best = n; h.nx = dx / d; h.ny = dy / d; h.in = Math.min(n, 1.4); } }
    if (!best) return null; const v = Math.hypot(this.vx, this.vy); if (v > 20) { h.nx += this.vx / v * 0.9; h.ny += this.vy / v * 0.9; const l = Math.hypot(h.nx, h.ny) + 1e-4; h.nx /= l; h.ny /= l; } return h;
  }
  // somewhere along the side that leads
  front(u, v) { const q = this.pads[(u * this.pads.length) | 0], s = Math.hypot(this.vx, this.vy) + 1e-3, w = (v - 0.5) * 2.2, a = Math.atan2(this.vy, this.vx) + w, t = (u * 97) % 1, r = (q[4] + (q[5] - q[4]) * t) + 0.9; return [q[0] + (q[2] - q[0]) * t + Math.cos(a) * r, q[1] + (q[3] - q[1]) * t + Math.sin(a) * r]; }
  // for the shader: from the glass to the photo
  get place() { const c = Math.cos(this.a), s = Math.sin(this.a), k = 1 / MM / (1 + 0.10 * this.lift); return { at: [this.x, this.y, AT[0] / PHOTO[0], AT[1] / PHOTO[1]], turn: [c * k / PHOTO[0], s * k / PHOTO[0], -s * k / PHOTO[1], c * k / PHOTO[1]], lift: this.lift }; }
}
