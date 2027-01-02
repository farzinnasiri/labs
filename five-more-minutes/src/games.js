// Two small games that only know about pixels. They never kill you: a mistake costs pixels.
import { W, H, N } from './lcd.js';
export const CELL = 4, GX = 20, GY = 9, OX = 2, OY = 10;
const DIR = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const rnd = n => Math.floor(Math.random() * n);

const MAZE = [[4, 2, 5, 1], [11, 6, 5, 1], [15, 1, 3, 0], [4, 5, 3, 0]].flatMap(([x, y, n, d]) => Array.from({ length: n }, (_, i) => [x + (d ? i : 0), y + (d ? 0 : i)]));

export class Snake {
  kind = 'snake';
  constructor(fx, { maze = false, wallsAt = 0, speed = 5.2, goal = 7 } = {}) {
    this.wallsAt = wallsAt;
    this.fx = fx; this.speed = speed; this.goal = goal; this.eaten = 0; this.dir = 0; this.turns = []; this.t = 0; this.time = 0; this.grow = 1;
    this.walls = new Set(); if (maze) for (const [x, y] of MAZE) this.walls.add(x + y * GX);
    this.body = [[9, 6], [9, 7], [9, 8], [10, 8], ...(maze ? [] : [[11, 8], [12, 8], [13, 8]])].filter(([x, y]) => this.free(x, y)); this.prev = this.body.map(c => [...c]); this.drop(true);
  }
  free(x, y) { return x >= 0 && y >= 0 && x < GX && y < GY && !this.walls.has(x + y * GX); }
  hit(x, y) { return this.body.findIndex(c => c[0] === x && c[1] === y); }
  drop(first) { let x, y, n = 0; do { x = 1 + rnd(GX - 2); y = 1 + rnd(GY - 2); } while (n++ < 300 && (!this.free(x, y) || this.hit(x, y) >= 0)); this.food = first ? [9, 1] : [x, y]; this.born = this.time; }
  // walls come up part way through, never under the snake or right in front of it
  raise() {
    const [hx, hy] = this.body[0], [dx, dy] = DIR[this.dir], up = MAZE.filter(([x, y]) => this.hit(x, y) < 0 && !Array.from({ length: 5 }, (_, i) => i).some(i => Math.abs(hx + dx * i - x) + Math.abs(hy + dy * i - y) < 2));
    for (const [x, y] of up) this.walls.add(x + y * GX); this.fx.raise(up);
  }
  get heading() { return this.turns.length ? this.turns.at(-1) : this.dir; }
  turn(side) { if (this.turns.length < 3) this.turns.push((this.heading + (side > 0 ? 1 : 3)) % 4); }
  room(d) { let n = 0, [x, y] = this.body[0]; while (n < 20 && this.free(x += DIR[d][0], y += DIR[d][1]) && this.hit(x, y) < 0) n++; return n; }
  about() { if (this.turns.length > 1) return; const h = this.heading, s = this.room((h + 1) % 4) >= this.room((h + 3) % 4) ? 1 : -1; this.turn(s); this.turn(s); }   // straight back the way you came, on the roomier side
  aim(d) { const h = this.heading; if (d !== h && (d + 2) % 4 !== h && this.turns.length < 3) this.turns.push(d); }
  // simple pilot for the film and for the idle demo
  pilot() {
    const [hx, hy] = this.body[0], score = d => { const x = hx + DIR[d][0], y = hy + DIR[d][1]; if (!this.free(x, y)) return -1e3; const b = this.hit(x, y); if (b > 0 && b < this.body.length - 1) return -500; let room = 0; for (const [a, c] of DIR) if (this.free(x + a, y + c) && this.hit(x + a, y + c) < 0) room++; return room * .4 - Math.abs(x - this.food[0]) - Math.abs(y - this.food[1]) + (d === this.dir ? .3 : 0); };
    const best = [this.dir, (this.dir + 1) % 4, (this.dir + 3) % 4].map(d => [score(d), d]).sort((a, b) => b[0] - a[0])[0][1]; if (best !== this.dir) this.turns = [best];
  }
  update(dt, auto) {
    // it starts gently, and a waiting turn hurries to the next corner
    this.time += dt; this.t += dt * this.speed * Math.min(1, .62 + this.time * .06) * (this.turns.length && !auto ? 2 : 1); if (this.t < 1) return; this.t %= 1;
    if (auto) this.pilot(); if (this.turns.length) this.dir = this.turns.shift();
    let [x, y] = this.body[0], d = this.dir;
    if (!this.free(x + DIR[d][0], y + DIR[d][1])) { // bump: turn to whichever side has more room, lose one pixel block
      const len = s => { let n = 0, q = (d + s) % 4; while (this.free(x + DIR[q][0] * (n + 1), y + DIR[q][1] * (n + 1)) && this.hit(x + DIR[q][0] * (n + 1), y + DIR[q][1] * (n + 1)) < 0) n++; return n; };
      this.dir = d = (d + (len(1) >= len(3) ? 1 : 3)) % 4; this.turns = []; this.fx.bump(x, y); if (this.body.length > 4) this.shed(this.body.length - 1);
      if (!this.free(x + DIR[d][0], y + DIR[d][1])) { this.dir = (d + 2) % 4; return; }
    }
    x += DIR[this.dir][0]; y += DIR[this.dir][1]; const b = this.hit(x, y); if (b > 0) { this.fx.bump(x, y); this.shed(b); }
    this.prev = this.body.map(c => [...c]); this.body.unshift([x, y]);
    if (this.grow > 0) { this.grow--; this.prev.push([...this.prev.at(-1)]); } else this.body.pop();
    this.fx.step(x, y);
    if (x === this.food[0] && y === this.food[1]) { this.eaten++; this.grow += 2; this.fx.eat(x, y, this.eaten); if (this.eaten === this.wallsAt) this.raise(); this.drop(); }
  }
  shed(from) { for (const c of this.body.splice(from)) this.fx.shatter(OX + c[0] * CELL + 1, OY + c[1] * CELL + 1, 3); this.prev.length = this.body.length; }
  get done() { return this.eaten >= this.goal; }
  // smooth position of segment i, in pixels (centre of its 3 x 3 block), plus its heading
  at(i) { const a = this.prev[i] || this.body[i], b = this.body[i], t = this.t; return [OX + (a[0] + (b[0] - a[0]) * t) * CELL + 1.5, OY + (a[1] + (b[1] - a[1]) * t) * CELL + 1.5]; }
  draw(l) {
    l.clear(); l.text(String(this.eaten).padStart(4, '0'), 2, 0, { tall: 9 }); l.rect(76, 1, 6, 6, 1, 8); l.rect(77, 2, 4, Math.max(0, 4 - Math.floor(this.time / 15)), 0);
    l.frame(0, 8, 84, 40, 3);
    for (const k of this.walls) l.rect(OX + (k % GX) * CELL, OY + (k / GX | 0) * CELL, 4, 4, 1, 6);
    for (let i = this.body.length - 1; i >= 0; i--) { const [x, y] = this.body[i]; l.rect(OX + x * CELL, OY + y * CELL, 3, 3, 1, 0); const n = this.body[i - 1]; if (n) { if (n[0] > x) l.rect(OX + x * CELL + 3, OY + y * CELL, 1, 3, 1, 0); if (n[0] < x) l.rect(OX + x * CELL - 1, OY + y * CELL, 1, 3, 1, 0); if (n[1] > y) l.rect(OX + x * CELL, OY + y * CELL + 3, 3, 1, 1, 0); if (n[1] < y) l.rect(OX + x * CELL, OY + y * CELL - 1, 3, 1, 1, 0); } }
    const [fx, fy] = this.food, a = OX + fx * CELL, b = OY + fy * CELL; l.px(a + 1, b, 1, 0); l.px(a, b + 1, 1, 0); l.px(a + 2, b + 1, 1, 0); l.px(a + 1, b + 2, 1, 0);
  }
}

// A wall of little creatures you take apart one pixel at a time.
const ART = [
  ['....55......55....', '...5555....5555...', '..55555555555555..', '.5555555555555555.', '.55..555555..5555.', '.55..555555..5555.', '.5555555555555555.', '.5555.5555.555555.', '..5555....555555..', '...555555555555...', '..44..44..44..44..', '.44...44..44...44.'],
  ['........66........', '.......6666.......', '......666666......', '...666666666666...', '..66666666666666..', '.66.66.6666.66.66.', '666666666666666666', '.6666666666666666.', '...44........44...', '..44..........44..', '.44............44.', '..................'],
  ['.55............55.', '..55..........55..', '..55555555555555..', '.5555555555555555.', '.555...5555...555.', '.555.7.5555.7.555.', '.5555555555555555.', '..55555555555555..', '...555.5555.555...', '....55......55....', '...44........44...', '..44..........44..']];
export class Bricks {
  kind = 'bricks';
  constructor(fx) { this.fx = fx; this.wall = new Uint8Array(N); ART.forEach((a, k) => a.forEach((r, j) => [...r].forEach((c, i) => { if (c !== '.') this.wall[(11 + j) * W + 6 + k * 27 + i] = +c * 2 - 1; }))); this.total = this.wall.reduce((a, b) => a + !!b, 0); this.left = this.total; this.pad = 42; this.to = 42; this.time = 0; this.goalLeft = .45; this.serve(); }
  serve() { this.x = this.pad; this.y = 40; this.hold = .7; const a = (Math.random() - .5) * .7; this.vx = Math.sin(a); this.vy = -Math.cos(a); }
  get done() { return this.left < this.total * this.goalLeft; }
  move(x) { this.to = Math.max(9, Math.min(75, x)); }
  update(dt, auto) {
    this.time += dt; if (auto) this.move(this.x + Math.sin(this.time * 1.7) * 5); this.pad += (this.to - this.pad) * (1 - Math.exp(-dt * 16));
    if (this.hold > 0) { this.hold -= dt; this.x = this.pad; this.y = 40; return; }
    const sp = 42 + Math.min(20, this.time * .5); let n = Math.ceil(sp * dt / .5), s = sp * dt / n;
    while (n--) {
      let nx = this.x + this.vx * s, ny = this.y + this.vy * s;
      if (nx < 3 || nx > 81) { this.vx *= -1; this.fx.wall(nx, this.y); nx = this.x; }
      if (ny < 11) { this.vy = Math.abs(this.vy); this.fx.wall(this.x, ny); ny = this.y; }
      if (ny > 42 && ny < 44 && this.vy > 0 && Math.abs(nx - this.pad) < 8.5) { const a = (nx - this.pad) / 8.5 * 1.05; this.vx = Math.sin(a); this.vy = -Math.cos(a); this.fx.pad(nx); }
      if (ny > 46.500) { this.fx.miss(nx); this.serve(); return; }
      const hx = this.solid(nx, this.y), hy = this.solid(this.x, ny), hb = this.solid(nx, ny);
      if (hx || hy || hb) { this.blast(nx, ny); if (hx) this.vx *= -1; if (hy || (!hx && hb)) this.vy *= -1; if (Math.abs(this.vy) < .25) { this.vy = .25 * Math.sign(this.vy || 1); const q = Math.hypot(this.vx, this.vy); this.vx /= q; this.vy /= q; } continue; }
      this.x = nx; this.y = ny;
    }
  }
  solid(x, y) { return this.wall[(y | 0) * W + (x | 0)] > 0; }
  blast(x, y) { const r = 2.7, out = []; for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) if (i >= 0 && i < W && j >= 0 && j < H && Math.hypot(i + .5 - x, j + .5 - y) < r) { const k = j * W + i; if (this.wall[k]) { out.push([i, j, this.wall[k]]); this.wall[k] = 0; this.left--; } } this.fx.smash(x, y, out, this.vx, this.vy); }
  draw(l) {
    l.clear(); l.text(String((this.total - this.left) * 5).padStart(4, '0'), 2, 0, { tall: 9 }); l.rect(76, 1, 6, 6, 1, 8); l.rect(77, 2, 4, 2, 0);
    l.rect(0, 8, 84, 1, 1, 3); l.rect(0, 8, 1, 40, 1, 3); l.rect(83, 8, 1, 40, 1, 3);
    for (let i = 0; i < N; i++) if (this.wall[i]) { l.on[i] = 1; l.tall[i] = this.wall[i]; }
    l.rect(Math.round(this.pad - 7), 44, 14, 2, 1, 0); l.rect(Math.round(this.x - 1), Math.round(this.y - 1), 2, 2, 1, 0);
  }
}
