// The people. Every belief in here belongs to one person. It changes when that person sees something,
// or is told something by somebody standing next to them. Two exceptions, both deliberate: the housemate and
// the friend of somebody you kill know at once, and a riot shakes the faith of its whole village.
// No rendering, runs in Node.

import { rng, clamp, noise, riverDist, riverSide, HALF } from './world.js';
import { ICONS } from './icons.js';
import { Nav } from './nav.js';

export const DAY = 170;
export const S = { HOME: 0, GO: 1, WORK: 2, CHAT: 3, GAZE: 4, FLEE: 5, COWER: 6, GATHER: 7, FOLLOW: 8, SLOT: 9, RITE: 10, HELD: 11, AIR: 12, DOWN: 13, DEAD: 14, MOURN: 15, THROW: 16, FETCH: 17, HAUL: 18, FIRE: 19, STILL: 20, RIOT: 21, PREACH: 22, FEUD: 23, SHUN: 24, LOYAL: 25, SWARM: 26, CAST: 27 };
export const P = { STAND: 0, WALK: 1, RUN: 2, HOE: 3, GAZE: 4, ARMS: 5, BOW: 6, PRONE: 7, DANCE: 8, COWER: 9, THROW: 10, HELD: 11, TUMBLE: 12, DEAD: 13, CHAT: 14, CARRY: 15, MOURN: 16, FREEZE: 17, PICK: 18, RAGE: 19, HEAVE: 20, BLOCK: 21, HOP: 22, SQUAT: 23, FLAP: 24, WAVE: 25, SHRUG: 26, TELL: 27, SPIN: 28 };
// What people happen to be doing when something falls out of the sky. Any of it can become a rite.
export const RITE_POSE = [P.HOP, P.SQUAT, P.FLAP, P.SPIN, P.WAVE, P.HOE, P.CHAT, P.FREEZE];
export const RITES = ['hopping', 'squatting', 'flapping', 'spinning', 'waving', 'digging', 'talking', 'standing still'];
export const VERB = ['hops', 'squats', 'flaps', 'spins', 'waves', 'digs', 'talks', 'stands still'];
export const DO = ['hop', 'squat', 'flap', 'spin', 'wave', 'dig', 'talk', 'stand still'];
const POSE_RITE = { [P.STAND]: 7, [P.HOE]: 5, [P.GAZE]: 7, [P.DANCE]: 3, [P.SPIN]: 3, [P.CHAT]: 6, [P.FREEZE]: 7, [P.HOP]: 0, [P.SQUAT]: 1, [P.FLAP]: 2, [P.WAVE]: 4 };
export const PLACES = ['in the fields', 'by the well', 'at the river', 'between the houses', 'on the square', 'in the open'];
export const JOBS = ['farmer', 'mason', 'baker', 'weaver', 'shepherd', 'child', 'elder'];
export const EV = { SAW: 0, STRIKE: 1, GIFT: 2, LIFT: 3, SILENCE: 4, DROP: 5, AWE: 6 };

const x0 = (s, i) => s.x[i];
// The shapes as crowds make them at night: the light part of the arrow and of the hand, the outline and the sand of the glass.
export const ASPECT = 1.45;
const HOTS = [[0, 0], [5.5, 0], [6, 20]], FORM = ICONS.map((ic, k) => ic.cells.filter((c) => (k === 2 ? true : c.ink === 0)).map((c) => ({ x: c.x, y: c.y, lit: k === 2 ? c.ink !== 0 : true })));
const BOX = ICONS.map((ic, k) => [ic.w / 2 - HOTS[k][0], ic.h / 2 - HOTS[k][1], ic.w / 2, ic.h / 2]);
const BREAD = 80; // how far falling bread is seen in the open valley
const OWN = 0.3; // how often people see their own kind of god in something that was plainly another
const SEE = 27, GC = 2, GW = 200;

export class Sim {
  constructor(world, { n = 3000, seed = 11 } = {}) {
    this.w = world;
    this.n = n;
    this.R = rng(seed); this.star = -1;
    this.time = 0;
    this.day = 1;
    this.t = 0.2;
    this.events = [];
    this.frame = 0;
    const f = () => new Float32Array(n), b = () => new Uint8Array(n), i32 = () => new Int32Array(n).fill(-1);
    Object.assign(this, {
      x: f(), y: f(), z: f(), vx: f(), vy: f(), vz: f(), head: f(), speed: f(),
      tx: f(), tz: f(), wx: f(), wz: f(), timer: f(), size: f(), age: f(), pace: f(), face: f(),
      state: b(), pose: b(), vil: b(), job: b(), builder: b(), ink: b(), prophet: b(), hidden: b(),
      home: i32(), field: i32(), kin: i32(), friend: i32(), slot: i32(),
      // belief
      aware: f(), c0: f(), c1: f(), c2: f(), love: f(), fear: f(), anger: f(), bored: f(),
      rite: b(), riteW: f(), creed: b(), memType: b(), memPlace: b(), memFrom: i32(), memW: f(), memDay: f(), sense: f(),
      nameSeed: new Uint32Array(n), bent: b(), role: b(),
    });
    this.c = [this.c0, this.c1, this.c2];
    this.creed.fill(255);
    this.memType.fill(255);
    this.god = { x: 0, z: 0, px: 0, pz: 0, speed: 0, shape: 0, still: 0, present: false, near: false, ex: 0, ez: 0, lx: 0, lz: 0, friend: -1, held: -1, giving: false, hit: 0 };
    this.grid = new Int32Array(GW * GW).fill(-1);
    this.next = new Int32Array(n);
    this.wear = new Float32Array(400 * 400);
    this.nav = new Nav(world); this.paths = new Array(n).fill(null); this.asked = new Uint8Array(n); this.best = new Float32Array(n).fill(1e9); this.stall = new Float32Array(n); this.squeeze = new Float32Array(n); this.jump = new Float32Array(n).fill(-9); this.seen = new Uint8Array(n); this.lapsed = new Float32Array(n); this.loaf = new Float32Array(n); this.ns = this.R() * 900; this.queue = []; this.qh = 0;
    this.act = { pose: new Uint8Array(n), run: new Uint8Array(n), lx: new Float32Array(n), lz: new Float32Array(n), god: new Uint8Array(n) }; this.other = new Uint8Array(n); this.calm = false; this.stage = null; this.reach = 1; this.hold = null; this.rock = null; this.slain = [0, 0, 0]; this.tempo = 1; this.gossip = 1; this.mercy = false;
    this.scorch = [];
    this.wearRate = 0.055;
    this.grain = [];
    this.graves = [];
    this.stats = { strikes: 0, gifts: 0, lifts: 0, killed: 0, born: 0, converted: 0, told: 0, silence: 0, moved: 0 };
    this.v = world.villages.map((v) => ({
      ...v, pop: 0, doctrine: -1, since: 0, share: [0, 0, 0], aware: 0, love: 0, fear: 0, anger: 0, rite: 0, riteShare: 0, heretics: 0,
      sect: { creed: -1, count: 0, built: 0, blocks: [] }, riotAt: -99, hn: 0, hauling: 0, mon: { creed: -1, built: 0, total: 0, blocks: [], fall: 0, done: false }, assembly: 0, slots: [], riot: 0, history: [], quietUntil: 0,
    }));
    this.populate();
  }

  emit(type, data = {}) { this.events.push({ type, day: this.day, time: this.time, ...data }); }

  populate() {
    const { R, w, n } = this;
    let i = 0;
    w.villages.forEach((v, vi) => {
      const cnt = vi === w.villages.length - 1 ? n - i : Math.round(n * v.share);
      for (let k = 0; k < cnt; k++, i++) this.spawn(i, vi, v.houseIds[(k / 2 | 0) % v.houseIds.length], k);
    });
    for (let k = 0; k < n; k++) {
      this.kin[k] = k ^ 1;
      if (this.kin[k] >= n) this.kin[k] = k;
      const v = this.vil[k];
      let j = (R() * n) | 0, tr = 0;
      while ((this.vil[j] !== v || j === k) && tr++ < 20) j = (R() * n) | 0;
      this.friend[k] = j;
    }
  }

  spawn(i, vi, home, k, born = false) {
    const { R, w } = this, v = w.villages[vi], h = w.houses[home];
    this.vil[i] = vi;
    this.home[i] = home;
    this.field[i] = v.fieldIds[(R() * v.fieldIds.length) | 0];
    const r = R();
    this.job[i] = born ? 5 : r < 0.56 ? 0 : r < 0.68 ? 1 : r < 0.75 ? 2 : r < 0.81 ? 3 : r < 0.85 ? 4 : r < 0.95 ? 5 : 6;
    this.age[i] = this.job[i] === 5 ? 5 + R() * 8 : this.job[i] === 6 ? 62 + R() * 20 : 17 + R() * 42;
    this.size[i] = this.job[i] === 5 ? 0.62 + R() * 0.14 : 0.94 + R() * 0.16;
    this.pace[i] = (1.9 + R() * 0.8) * (this.job[i] === 6 ? 0.6 : 1);
    this.nameSeed[i] = (R() * 4294967295) >>> 0;
    this.sense[i] = R();
    this.bent[i] = this.temperament(h, vi);
    this.x[i] = h.doorX + (R() - 0.5) * 2;
    this.z[i] = h.doorZ + (R() - 0.5) * 2;
    this.head[i] = R() * 6.28;
    for (const a of ['aware', 'c0', 'c1', 'c2', 'love', 'fear', 'anger', 'bored', 'riteW', 'memW', 'vy']) this[a][i] = 0;
    this.creed[i] = 255; this.memType[i] = 255; this.memFrom[i] = -1; if (this.seen) this.seen[i] = this.lapsed[i] = this.loaf[i] = 0; this.prophet[i] = 0; this.builder[i] = 0; this.hidden[i] = 0;
    this.rite[i] = (R() * RITES.length) | 0;
    this.state[i] = S.GO;
    this.timer[i] = R() * 3;
    this.routine(i);
    if (!born && this.state[i] === S.GO) {
      // Begin in mid-life rather than with everybody stepping out of their front door at once.
      const q = R() < 0.55 ? 1 : R();
      this.x[i] += (this.tx[i] - this.x[i]) * q;
      this.z[i] += (this.tz[i] - this.z[i]) * q;
      if (riverDist(this.x[i], this.z[i]) < 2 || w.obstacle(this.x[i], this.z[i]) < 0.6) { this.x[i] = this.tx[i]; this.z[i] = this.tz[i]; }
    }
  }

  // Neighbourhoods have a character. Some houses see power in everything, some kindness, some only patience,
  // and a few people think there is an explanation. This is why one bolt can found two churches.
  temperament(h, vi) {
    const r = this.R(); if (r < 0.05) return 3; if (vi < 2 && r < 0.62) return vi; if (r > 0.88) return 255; // Oum is quick to see power, Tesh to see kindness
    let b = 255, m = 0.615; for (let k = 0; k < 3; k++) { const q = noise(h.x * 0.085 + k * 31 + vi * 7 + this.ns, h.z * 0.085 + k * 17 + this.ns * 0.37); if (q > m) { m = q; b = k; } }
    return b;
  }
  reads(i, shape) { const b = this.bent[i]; return b < 3 && b !== shape && this.R() < OWN ? b : shape; }

  // ---- routine: what they would be doing if you were not here
  go(i, x, z, st = S.GO, timer = 0) {
    this.state[i] = st; const G = this.stage; if (G && st !== S.CAST) { const dx = x - G.x, dz = z - G.z, d = Math.hypot(dx, dz) || 1; if (d < G.r) { x = G.x + dx / d * (G.r + 1 + this.sense[i] * 5); z = G.z + (dz > 0 ? -dz : dz) / d * (G.r + 1 + this.sense[i] * 5); } }
    this.tx[i] = x; this.tz[i] = z; this.timer[i] = timer; this.paths[i] = null; this.best[i] = 1e9; this.stall[i] = 0;
    this.route(i);
  }

  route(i) {
    const { x, z, tx, tz, wx, wz, paths } = this, st = this.state[i];
    if (st === S.FLEE || this.nav.clear(x[i], z[i], tx[i], tz[i])) { wx[i] = tx[i]; wz[i] = tz[i]; paths[i] = null; return; }
    const p = paths[i];
    if (p && p.length > 1) { const n = p.length; wx[i] = p[n - 2]; wz[i] = p[n - 1]; return; }
    wx[i] = tx[i]; wz[i] = tz[i];
    if (!this.asked[i]) { this.asked[i] = 1; this.queue.push(i); }
  }
  // A few people per step get to think properly about the way.
  findPaths(budget) {
    while (budget-- > 0 && this.qh < this.queue.length) {
      const i = this.queue[this.qh++]; this.asked[i] = 0;
      if (this.hidden[i] || this.state[i] === S.DEAD) continue;
      this.paths[i] = this.nav.find(this.x[i], this.z[i], this.tx[i], this.tz[i]); if (this.paths[i]) this.route(i);
    }
    if (this.qh > 2000) { this.queue.splice(0, this.qh); this.qh = 0; }
  }

  routine(i) {
    if (this.vigil && this.vigil.t > 1 && this.vigil.fl[i] >= 0) { this.state[i] = S.SWARM; return; }
    const { R, w, t } = this, vi = this.vil[i], v = this.v[vi], h = w.houses[this.home[i]];
    this.slot[i] = -1;
    if (t > 0.83 || t < 0.02) { this.go(i, h.doorX, h.doorZ, S.GO); this.timer[i] = -9; return; }
    if (t > 0.56) {
      // Evening: fires, talk. This is when stories travel.
      const f = this.creed[i] !== 255 && v.doctrine >= 0 && this.creed[i] !== v.doctrine ? v.fires[5] : v.fires[(R() * 5) | 0];
      const a = R() * 6.28, r = 2.4 + Math.sqrt(R()) * 6;
      this.go(i, f.x + Math.cos(a) * r, f.z + Math.sin(a) * r, S.FIRE, 6 + R() * 14);
      return;
    }
    if (this.builder[i]) {
      const q = v.quarry;
      this.go(i, q[0] + (R() - 0.5) * 11, q[1] + (R() - 0.5) * 11, S.FETCH);
      return;
    }
    if (this.other[i] && this.rock && R() < 0.5) { const a = R() * 6.28, q = 5.5 + R() * 9; this.go(i, this.rock.x + Math.cos(a) * q, this.rock.z + Math.sin(a) * q, S.GO); return; }
    const r = R(), job = this.job[i];
    if (job === 5 && r < 0.75) { this.go(i, v.plaza.x + (R() - 0.5) * 26, v.plaza.z + (R() - 0.5) * 26, S.GO); return; }
    if (job === 0 && r < 0.86 || job === 4 && r < 0.5) {
      const f = w.fields[this.field[i]], a = R() - 0.5, b = R() - 0.5, c = Math.cos(f.a), s = Math.sin(f.a);
      this.go(i, f.x + a * f.w * c - b * f.l * s, f.z + a * f.w * s + b * f.l * c, S.WORK, 9 + R() * 22);
      return;
    }
    if (r < 0.35) this.go(i, v.well.x + (R() - 0.5) * 7, v.well.z + (R() - 0.5) * 7, S.GO);
    else if (r < 0.7) { const a = R() * 6.28, q = Math.sqrt(R()) * v.r; this.go(i, v.x + Math.cos(a) * q, v.z + Math.sin(a) * q, S.GO); }
    else if (r < 0.95) { const o = w.houses[v.houseIds[(R() * v.houseIds.length) | 0]]; this.go(i, o.doorX, o.doorZ, S.GO); }
    else { const o = this.v[(vi + 1 + ((R() * 2) | 0)) % 3]; this.go(i, o.plaza.x + (R() - 0.5) * 9, o.plaza.z + (R() - 0.5) * 9, S.GO); } // traders: how rumours cross the river
  }

  // ---- beliefs
  settle(i, sure) {
    if (this.calm && !sure) return; // in the opening nobody believes anything until they have been told
    // The strongest idea crowds out the others. A person ends up with one god, or none.
    const { c } = this; if (this.other[i]) { this.creed[i] = 255; return; } // has a god already, thank you
    if ((this.bent[i] === 3 || this.lapsed[i] > this.time) && !this.prophet[i]) { this.creed[i] = 255; return; }
    const a = c[0][i], b = c[1][i], d = c[2][i], s = a + b + d;
    if (s > 1) { c[0][i] /= s; c[1][i] /= s; c[2][i] /= s; }
    const m = Math.max(c[0][i], c[1][i], c[2][i]);
    const k = m === c[0][i] ? 0 : m === c[1][i] ? 1 : 2;
    const old = this.creed[i];
    if (m > 0.2 && this.aware[i] > 0.22) {
      if (old === 255) { this.creed[i] = k; this.stats.converted++; } else if (old !== k && m > c[old][i] + 0.12) { this.creed[i] = k; this.stats.converted++; }
    } else if (this.aware[i] < 0.12) this.creed[i] = 255;
  }

  remember(i, type, w, x, z, from = -1) {
    if (w < this.memW[i] * 0.8) return;
    this.memW[i] = w; this.memType[i] = type; this.memPlace[i] = this.w.placeOf(x, z); this.memFrom[i] = from; this.memDay[i] = this.day;
  }

  witness(type, shape, x, z, radius, fn) {
    radius *= this.reach; const r2 = radius * radius;
    for (let i = 0; i < this.n; i++) {
      if (this.hidden[i] || this.state[i] === S.DEAD) continue;
      const dx = this.x[i] - x, dz = this.z[i] - z, d2 = dx * dx + dz * dz;
      if (d2 > r2) continue;
      const d = Math.sqrt(d2), p = 1 - d / radius;
      this.seen[i] = 1; if (this.other[i] && p > 0.6 && this.R() < 0.4) this.other[i] = 0; // seeing it with your own eyes is another matter
      this.aware[i] = Math.min(1, this.aware[i] + 0.25 + 0.5 * p);
      const sh = this.reads(i, shape);
      this.c[sh][i] += (0.22 + 0.5 * p) * (this.creed[i] !== 255 && this.creed[i] !== sh ? 0.6 : 1);
      this.bored[i] *= 0.3;
      fn(i, d, p);
      this.settle(i);
    }
  }

  tell(j, i) {
    // j speaks, i listens.
    const { R, c } = this;
    const conv = this.aware[j] * (this.prophet[j] ? 3 : 1);
    if (conv < 0.1) return;
    this.stats.told++;
    if (this.aware[j] > this.aware[i]) this.aware[i] += (this.aware[j] - this.aware[i]) * 0.16;
    const cj = this.creed[j], ci = this.creed[i];
    if (cj !== 255) {
      let k = cj;
      if (R() < 0.02) k = (R() * 3) | 0; // misheard
      const own = ci === 255 ? 0 : c[ci][i];
      const firsthand = this.memFrom[i] < 0 && this.memType[i] !== 255 ? 0.45 : 1; // eyewitnesses are stubborn
      const near = j === this.kin[i] || j === this.friend[i], b = this.bent[i];
      // Once somebody is sure, only family, a friend or a prophet can shake them.
      const trust = (near ? 1.8 : 1) * (ci !== 255 && ci !== k ? (own > 0.5 && !near && !this.prophet[j] ? 0 : 0.3 * Math.max(0, 0.86 - own)) : 1) * (b === 255 ? 1 : b === k ? 1.7 : 0.3);
      c[k][i] += 0.05 * conv * trust * firsthand;
      if (this.riteW[j] > this.riteW[i] * 0.7 && R() < 0.35) { this.rite[i] = this.rite[j]; this.riteW[i] = this.riteW[j] * 0.93; }
    }
    // Fear is retold slightly larger than it was. Love is retold as it was.
    // Strong feelings travel; indifference does not talk anybody out of anything.
    const fj = this.fear[j], lj = this.love[j];
    this.fear[i] += clamp(fj * 1.03 - this.fear[i], -0.5, 1) * (0.008 + 0.11 * fj);
    this.love[i] += (lj - this.love[i]) * (0.008 + 0.09 * lj) * (this.fear[i] > 0.4 ? 0.3 : 1);
    if (this.anger[j] > 0.35) this.anger[i] += Math.max(0, this.anger[j] * 0.92 - this.anger[i]) * (this.fear[i] > 0.3 ? 0.075 : 0.015) * (1 - this.love[i]);
    if (this.memType[j] !== 255 && (this.memType[i] === 255 || this.memW[j] * 0.6 > this.memW[i])) {
      this.memType[i] = this.memType[j]; this.memPlace[i] = this.memPlace[j]; this.memW[i] = this.memW[j] * 0.6; this.memFrom[i] = j; this.memDay[i] = this.memDay[j];
    }
    this.settle(i);
  }

  // ---- acts of god
  setGod(x, z, present, dt) {
    const g = this.god;
    if (dt > 0) {
      const s = Math.hypot(x - g.x, z - g.z) / dt;
      g.speed += ((present ? Math.min(s, 90) : 0) - g.speed) * Math.min(1, dt * 9);
    }
    g.x = x; g.z = z; g.present = present;
    // Lean in, and they look at whoever is leaning.
    g.lean = g.near ? Math.min(6, (g.lean || 0) + dt) : 0;
    // Otherwise they look at the thing itself, which hangs in the air, not at the ground underneath it.
    g.lx = g.near ? g.ex : g.look ? g.look.x : x; g.lz = g.near ? g.ez : g.look ? g.look.z : z;
    if (!present || g.speed > 0.7 || g.giving || g.held >= 0) g.still = 0; else g.still += dt;
    g.shape = g.giving || g.held >= 0 ? 1 : g.wait ? 2 : 0;
  }

  strike(x, z) {
    const { w } = this;
    this.god.sees = null; this.stats.strikes++; this.blast = { x, z, t: this.time };
    this.god.still = 0;
    let dead = 0;
    const names = [];
    this.witness(EV.STRIKE, 0, x, z, 72, (i, d, p) => {
      if (d < 1.2 && this.state[i] !== S.HELD && !this.mercy) { this.kill(i, x, z); dead++; names.push(i); return; }
      if (d < 4.4 && this.state[i] !== S.HELD) {
        const a = Math.atan2(this.z[i] - z, this.x[i] - x), f = (1 - d / 8) * (this.mercy ? 6.5 : 9);
        this.state[i] = S.AIR; this.vx[i] = Math.cos(a) * f; this.vz[i] = Math.sin(a) * f; this.vy[i] = 3 + f * 0.75; this.y[i] += 0.1; this.timer[i] = 0;
        this.fear[i] = Math.min(1, this.fear[i] + 0.55);
      } else if (d < 34) {
        this.credit(i, d, 0.5 + p * 0.5);
        this.fear[i] = Math.min(1, this.fear[i] + 0.2 + 0.5 * p);
        this.love[i] *= 0.55;
        if (this.state[i] !== S.HELD && this.state[i] !== S.AIR) this.flee(i, x, z, 2.5 + this.R() * 3);
      } else {
        // Far enough away, the same bolt is only beautiful.
        if (this.love[i] < 0.4) this.love[i] += 0.1 * (1 - this.fear[i]);
        if (this.busy(i)) this.gaze(i, x, z, 3 + this.R() * 3);
      }
      this.remember(i, d < 34 ? EV.STRIKE : EV.AWE, 0.5 + p, x, z);
    });
    for (const h of w.houses) if (Math.hypot(h.x - x, h.z - z) < h.rad + 1.4 && h.burn <= 0) { h.burn = 26; this.emit('fire', { house: h.id, v: h.v }); }
    this.scorch.push({ x, z, t: this.time });
    if (this.scorch.length > 24) this.scorch.shift();
    for (const v of this.v) {
      const m = v.mon;
      if (m.built > 0 && Math.abs(x - v.site.x) < 8 && Math.abs(z - v.site.z) < 4) {
        const lost = Math.ceil(m.built * 0.35);
        m.built -= lost; m.done = false;
        this.emit('blast', { v: v.id, lost, from: m.built });
      }
    }
    if (dead) for (let i = 0; i < this.n; i++) if (!this.hidden[i] && this.state[i] !== S.DEAD && Math.hypot(this.x[i] - x, this.z[i] - z) < 50) this.anger[i] = Math.min(1, this.anger[i] + (0.05 + 0.13 * this.sense[i]) * (1 - 0.6 * this.love[i]));
    this.stats.killed += dead; for (const i of names) this.slain[this.vil[i]]++;
    this.emit('strike', { x, z, dead, names });
    return dead;
  }

  // Skinner's pigeons: whatever you were doing when it happened must have been why.
  credit(i, d, w) { const rt = POSE_RITE[this.pose[i]], g = this.god; if (rt === undefined || w < this.riteW[i] * 0.6) return; this.rite[i] = rt; this.riteW[i] = Math.max(this.riteW[i], w); (g.sees ||= []).push({ i, rt, d: d + (rt === 7 ? 14 : 0) }); }

  give(x, z, dt) {
    const g = this.god;
    if (!g.giving) { g.giving = true; g.sees = null; g.gift = 0; g.ring = 0; g.pulse = 0.75; this.stats.gifts++; this.emit('gift', { x, z }); }
    g.gift += dt;
    g.pulse = (g.pulse || 0) + dt;
    if (this.grain.length < 640) for (let q = 2; q > 0; q--) {
      const a = this.R() * 6.28, r = Math.sqrt(this.R()) * 5.5;
      this.grain.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, t: 0 });
    }
    if (g.pulse > 0.8) {
      g.pulse = 0;
      this.witness(EV.GIFT, 1, x, z, this.calm ? 46 : BREAD, (i, d, p) => {
        this.love[i] = Math.min(1, this.love[i] + 0.2 * p + 0.03);
        this.fear[i] *= 1 - 0.14 * p;
        this.anger[i] *= 1 - 0.1 * p;
        if (this.lapsed[i] > this.time) this.lapsed[i] -= 12 * p; // kindness wins people back, slowly
        if (g.gift < 0.4 && this.state[i] !== S.GATHER && this.state[i] !== S.FLEE && this.state[i] !== S.FOLLOW) this.credit(i, d, (0.4 + p * 0.6) * (this.pose[i] === P.STAND ? 0.5 : 1));
        this.remember(i, EV.GIFT, 0.4 + p * 0.7, x, z);
        if (d < 34 && this.busy(i) && this.state[i] !== S.GATHER && this.state[i] !== S.SWARM && this.R() < 0.6 && this.fear[i] < 0.75) {
          // Everybody finds a place in the round, with room to kneel.
          for (let q = 0; q < 6; q++) { const k = g.ring++, a = k * 2.39996, r = 2.4 + 1.02 * Math.sqrt(k), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (this.nav.at(px, pz) < 0.6) continue; this.go(i, px, pz, S.GATHER, 4 + this.R() * 4); break; }
        }
      });
      for (const f of this.w.fields) if (Math.hypot(f.x - x, f.z - z) < f.rad + 3) f.lush = Math.min(1, (f.lush || 0) + 0.2);
    }
  }
  stopGiving() { this.god.giving = false; }

  grab(i) {
    if (this.hidden[i] || this.state[i] === S.DEAD) return false;
    this.god.held = i;
    this.state[i] = S.HELD;
    this.stats.lifts++;
    this.emit('lift', { i });
    this.witness(EV.LIFT, 1, this.x[i], this.z[i], 40, (j, d, p) => {
      if (j === i) return;
      this.remember(j, EV.LIFT, 0.45 + p * 0.6, this.x[i], this.z[i]);
      const close = this.kin[j] === i || this.friend[j] === i;
      this.fear[j] = Math.min(1, this.fear[j] + (close ? 0.3 : 0.07 * p));
      if (this.busy(j)) {
        if (close) this.go(j, this.x[i], this.z[i], S.FOLLOW, 14);
        else this.gaze(j, this.x[i], this.z[i], 3 + this.R() * 5);
      }
    });
    return true;
  }
  carry(x, y, z) { const i = this.god.held; if (i >= 0) { this.x[i] = x; this.y[i] = y; this.z[i] = z; } }
  release(vx, vz) {
    const i = this.god.held;
    if (i < 0) return;
    this.god.held = -1;
    const f = Math.hypot(vx, vz);
    this.state[i] = S.AIR;
    this.timer[i] = f < 9 ? 1 : 0; // 1: set down like a feather
    this.vx[i] = f < 9 ? 0 : vx; this.vz[i] = f < 9 ? 0 : vz; this.vy[i] = f < 9 ? 0 : 5 + f * 0.2;
    if (f >= 9) this.emit('flung', { i });
  }

  land(i) {
    const { x, z } = this, wet = riverDist(x[i], z[i]) < -0.5, hard = Math.hypot(this.vx[i], this.vz[i], this.vy[i]);
    this.y[i] = this.w.walkY(x[i], z[i]);
    if (this.timer[i] === 1) {
      this.makeProphet(i);
      this.witness(EV.DROP, 1, x[i], z[i], 34, (j, d, p) => { this.love[j] = Math.min(1, this.love[j] + 0.2 * p + 0.05); if (this.busy(j) && this.R() < 0.6) this.go(j, x[i] + (this.R() - 0.5) * 9, z[i] + (this.R() - 0.5) * 9, S.FOLLOW, 5 + this.R() * 6); });
      return;
    }
    if (hard > 17 && !wet && !this.mercy) {
      this.witness(EV.STRIKE, 1, x[i], z[i], 36, (j, d, p) => { this.fear[j] = Math.min(1, this.fear[j] + 0.35 * p); this.remember(j, EV.DROP, 0.5 + p, x[i], z[i]); });
      this.stats.killed++;
      this.kill(i, x[i], z[i]);
      this.emit('splat', { x: x[i], z: z[i], i });
      return;
    }
    if (wet) this.emit('splash', { x: x[i], z: z[i], i });
    this.state[i] = S.DOWN;
    this.timer[i] = 0.8 + this.R() * 1.4;
  }

  makeProphet(i) {
    if (!this.prophet[i]) {
      const list = [];
      for (let j = 0; j < this.n; j++) if (this.prophet[j]) list.push(j);
      if (list.length >= 6) this.prophet[list[0]] = 0;
      this.prophet[i] = 1;
      this.emit('prophet', { i });
    }
    this.aware[i] = 1; this.love[i] = Math.min(1, this.love[i] + 0.6); this.fear[i] *= 0.3;
    this.c[0][i] = this.c[2][i] = 0; this.c[1][i] = 1; this.creed[i] = 1; this.memType[i] = EV.LIFT; this.memW[i] = 2; this.memFrom[i] = -1;
    const v = this.v[this.vil[i]];
    this.go(i, v.x + (this.R() - 0.5) * 8, v.z + 6, S.PREACH, 40);
  }

  kill(i, x, z) {
    this.state[i] = S.DEAD; this.timer[i] = 16; this.vx[i] = this.vz[i] = 0; this.prophet[i] = 0; this.slot[i] = -1;
    this.y[i] = this.w.walkY(this.x[i], this.z[i]);
    for (let j = 0; j < this.n; j++) {
      if (j === i || (this.kin[j] !== i && this.friend[j] !== i)) continue;
      this.anger[j] = Math.min(1, this.anger[j] + 0.65);
      this.love[j] *= 0.35;
      this.aware[j] = Math.min(1, this.aware[j] + 0.4);
      if (!this.hidden[j] && this.state[j] !== S.DEAD && this.state[j] !== S.HELD) { const a = this.R() * 6.28; this.go(j, this.x[i] + Math.cos(a) * 1.5, this.z[i] + Math.sin(a) * 1.5, S.MOURN, 13); }
    }
  }

  // Where to stand when you want to be near it: round it, or in front of the face that is leaning in.
  stand(i, r0, r1) {
    const g = this.god, a = g.near ? Math.atan2(g.z - g.ez, g.x - g.ex) + (this.R() - 0.5) * 2.5 : this.R() * 6.28, r = r0 + Math.sqrt(this.R()) * (r1 - r0);
    return [g.x + Math.cos(a) * r, g.z + Math.sin(a) * r];
  }
  notice(i) { if (this.busy(i)) { this.jump[i] = this.time; this.gaze(i, this.god.x, this.god.z, 9); } this.seen[i] = 1; this.aware[i] = Math.max(this.aware[i], 0.12); }

  // When you look at one person, everybody else notices, and gets out of the way.
  part(dt) {
    const g = this.god, f = g.friend, { x, z } = this, fx = x[f] - g.ex, fz = z[f] - g.ez, L = Math.hypot(fx, fz) || 1, ux = fx / L, uz = fz / L;
    for (let i = 0; i < this.n; i++) {
      const dx = x[i] - x[f], dz = z[i] - z[f]; if (i === f || dx * dx + dz * dz > 700 || this.hidden[i]) continue;
      const st = this.state[i]; if (st === S.HELD || st === S.AIR || st === S.DEAD || st === S.RITE || st === S.SLOT) continue;
      const d = Math.hypot(dx, dz) || 0.01, along = -(dx * ux + dz * uz), side = dx * uz - dz * ux; let px = 0, pz = 0;
      if (d < 2.7) { px = dx / d * (2.7 - d); pz = dz / d * (2.7 - d); }
      const w = 1.5 + along * 0.05; if (along > 0 && along < L && Math.abs(side) < w) { const s = (side < 0 ? -1 : 1) * (w - Math.abs(side)); px += uz * s; pz -= ux * s; }
      const m = Math.hypot(px, pz); if (m < 0.05) continue;
      const k = Math.min(m, 3.4 * dt) / m, nx = x[i] + px * k, nz = z[i] + pz * k; if (this.w.obstacle(nx, nz) > 0.2 && riverDist(nx, nz) > 0) { x[i] = nx; z[i] = nz; }
    }
  }

  busy(i) { const s = this.state[i]; return s === S.SWARM || s === S.GO || s === S.WORK || s === S.CHAT || s === S.GAZE || s === S.FOLLOW || s === S.FETCH || s === S.HAUL || s === S.FIRE || s === S.STILL || s === S.GATHER || s === S.COWER || s === S.FEUD || s === S.SHUN; }
  gaze(i, x, z, t) { if (this.state[i] === S.SWARM && this.vigil) return; this.state[i] = S.GAZE; this.timer[i] = t; this.tx[i] = x; this.tz[i] = z; }
  flee(i, x, z, t) {
    const a = Math.atan2(this.z[i] - z, this.x[i] - x) + (this.R() - 0.5) * 0.8;
    this.go(i, clamp(this.x[i] + Math.cos(a) * 22, -170, 170), clamp(this.z[i] + Math.sin(a) * 22, -180, 130), S.FLEE, t);
  }
  nearest(x, z) { let b = 0, bd = 1e9; for (const v of this.v) { const d = Math.hypot(v.x - x, v.z - z); if (d < bd) { bd = d; b = v.id; } } return b; }

  // ---- one person's moment of thought, about four times a second
  think(i, dt) {
    const { god: g, R } = this, st = this.state[i];
    if (st !== S.AIR) this.timer[i] -= dt; // in the air it says how you let go of them
    this.fear[i] *= 1 - 0.004 * dt;
    this.anger[i] *= 1 - 0.006 * dt;
    this.bored[i] = Math.max(0, this.bored[i] - dt * 0.02);
    this.memW[i] *= 1 - 0.002 * dt;
    if (st === S.HELD || st === S.AIR || st === S.DEAD || this.hidden[i]) return;
    if (st === S.CAST) { const d = Math.hypot(g.x - this.x[i], g.z - this.z[i]), p = 1 - d / SEE; if (g.present && p > 0) { this.seen[i] = 1; this.aware[i] = Math.min(1, this.aware[i] + 0.12 * p * dt * 4); if (this.memType[i] === 255) this.remember(i, EV.SAW, 0.15 + p * 0.2, g.x, g.z); } return; }
    if (st === S.SWARM) { const g2 = this.god, k = Math.exp(-Math.hypot(g2.x - this.x[i], g2.z - this.z[i]) / 60); this.c[this.reads(i, this.vigil ? this.vigil.shape : 0)][i] += 0.010 * k * dt * 4; if (R() < dt * 0.8) { const j = this.someone(i, 2.4); if (j >= 0) { this.tell(i, j); this.tell(j, i); } } this.love[i] = Math.min(0.5, this.love[i] + 0.004 * dt * 4); this.aware[i] = Math.min(1, this.aware[i] + 0.01 * dt * 4); this.settle(i); return; }
    const dx = g.x - this.x[i], dz = g.z - this.z[i], d = Math.hypot(dx, dz);
    if (g.present && !this.calm && d < SEE) {
      const p = 1 - d / SEE;
      this.seen[i] = 1;
      // The first time anybody sees you, they jump.
      if (this.aware[i] < 0.03 && this.busy(i)) { this.jump[i] = this.time + R() * 0.12; this.gaze(i, g.x, g.z, 0.9 + R() * 1.6); this.aware[i] += 0.04; return; }
      this.aware[i] = Math.min(1, this.aware[i] + 0.035 * p * dt * 4);
      // Silence can be read too: as power held back, or as kindness that has not arrived yet.
      if (g.shape === 2) { const k = this.bent[i] < 2 && this.sense[i] < OWN ? this.bent[i] : 2; this.c[k][i] += 0.075 * p * dt * 4 * (this.creed[i] !== 255 && this.creed[i] !== k ? 0.55 : 1); }
      else if (g.held < 0 && !g.giving) this.c[0][i] += 0.006 * p * dt * 4;
      if (this.memType[i] === 255) this.remember(i, EV.SAW, 0.15 + p * 0.2, g.x, g.z);
      if (g.shape === 2) this.remember(i, EV.SILENCE, 0.35 + p * 0.4, g.x, g.z);
      this.settle(i);
      if (i === g.friend && g.near && st === S.GAZE) return; // you are looking at each other
      if (this.busy(i) && st !== S.GATHER && this.bored[i] < 1) { // bread first, wonder later
        const bias = this.love[i] - this.fear[i];
        // People who have decided you do not exist turn their backs on you.
        if (this.lapsed[i] > this.time && d < 24) { this.state[i] = S.SHUN; this.timer[i] = 3 + R() * 3; return; }
        this.bored[i] += dt * (g.speed > 3 ? 0.05 : 0.09);
        if (this.anger[i] > 0.45 && d < 20) { this.state[i] = S.THROW; this.timer[i] = 2 + R() * 2; return; }
        if (this.fear[i] > 0.4 && bias < 0 && d < 17) {
          if (R() < 0.55) this.flee(i, g.x, g.z, 1.6 + R() * 2); else { this.state[i] = S.COWER; this.timer[i] = 2 + R() * 3; }
          return;
        }
        if (g.speed > 20 && d < 8 && this.love[i] < 0.5) { this.flee(i, g.x, g.z, 0.9 + R()); return; }
        if (g.shape === 2 && d < 20) { this.state[i] = S.STILL; this.timer[i] = 2.5; return; }
        if (this.love[i] > 0.35 && bias > 0.1 && d < 15) { this.gaze(i, g.x, g.z, 3 + R() * 4); return; }
        if (this.love[i] > 0.35 && bias > 0.1 && d < 24) { const [px, pz] = this.stand(i, 2, 12); this.go(i, px, pz, S.FOLLOW, 1.8 + R() * 1.4); return; }
        if (d < 22 && st !== S.GAZE && st !== S.FOLLOW && R() < 0.5 + p) {
          // Never seen before: come closer, but not too close.
          if (d > 11 && R() < 0.6) { const a = Math.atan2(-dz, -dx) + (R() - 0.5) * 0.7, r = 4.5 + R() * 5; this.go(i, g.x + Math.cos(a) * r, g.z + Math.sin(a) * r, S.FOLLOW, 3 + R() * 2); } else this.gaze(i, g.x, g.z, 2.5 + R() * 4);
          return;
        }
      }
    }
    const v = this.v[this.vil[i]];
    // Talk to whoever is standing nearest.
    if (R() < dt * this.gossip * (this.t > 0.54 && this.t < 0.84 ? 1.15 : 0.5) + (this.prophet[i] ? dt * 3 : 0)) {
      const j = this.someone(i, this.prophet[i] ? 6 : 2.6);
      if (j >= 0) {
        this.tell(i, j); this.tell(j, i);
        if (st === S.GO && R() < 0.25 && this.state[j] === S.GO) {
          this.state[i] = this.state[j] = S.CHAT; this.timer[i] = this.timer[j] = 3 + R() * 5;
          this.tx[i] = this.x[j]; this.tz[i] = this.z[j]; this.tx[j] = this.x[i]; this.tz[j] = this.z[i];
        }
      }
    }
    if (v.riot > 0 && this.busy(i)) {
      if (this.anger[i] > 0.22) { this.enlist(i, v); return; }
      const q = Math.hypot(v.site.x - this.x[i], v.site.z - this.z[i]);
      if (q < 45 && this.creed[i] === v.doctrine && this.love[i] > 0.3 && v.loyal < 26 && v.riot > 14) { const k = v.loyal++; this.go(i, v.site.x + (k - 12.5) * 0.95, v.site.z + 2.4, S.LOYAL, 30); return; }
      if (q < 16) { this.flee(i, v.site.x, v.site.z, 3); return; }
      if (q < 48 && R() < 0.4) { this.gaze(i, v.site.x, v.site.z, 3 + R() * 3); return; }
    }
    if (this.t > 0.83 || this.t < 0.02) { if (this.timer[i] > -5 && (this.busy(i) || st === S.RITE || st === S.SLOT) && R() < dt * 0.9) this.routine(i); return; }
    if (this.wx[i] !== this.tx[i] || this.wz[i] !== this.tz[i]) { if (R() < 0.6) this.route(i); }
  }

  someone(i, r) {
    const cx = ((this.x[i] + HALF) / GC) | 0, cz = ((this.z[i] + HALF) / GC) | 0, k = Math.ceil(r / GC);
    let pick = -1, seen = 0;
    for (let b = -k; b <= k; b++) for (let a = -k; a <= k; a++) {
      const gx = cx + a, gz = cz + b;
      if (gx < 0 || gz < 0 || gx >= GW || gz >= GW) continue;
      for (let j = this.grid[gz * GW + gx]; j >= 0; j = this.next[j]) {
        if (j === i || this.state[j] === S.DEAD) continue;
        const q = (this.x[j] - this.x[i]) ** 2 + (this.z[j] - this.z[i]) ** 2;
        if (q < r * r && this.R() * ++seen < 1) pick = j;
      }
    }
    return pick;
  }

  // Push away from everybody closer than an arm's length, looking into the four nearest cells.
  apart(i) {
    const { x, z } = this, fx = (x[i] + HALF) / GC, fz = (z[i] + HALF) / GC, cx = Math.floor(fx - 0.5), cz = Math.floor(fz - 0.5);
    let ax = 0, az = 0, m = 0, cnt = 0;
    for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) {
      const gx = cx + a, gz = cz + b; if (gx < 0 || gz < 0 || gx >= GW || gz >= GW) continue;
      for (let j = this.grid[gz * GW + gx]; j >= 0 && cnt < 40; j = this.next[j]) {
        if (j === i) continue; cnt++;
        const qx = x[i] - x[j], qz = z[i] - z[j], q = qx * qx + qz * qz;
        const own = j === this.god.friend || i === this.god.friend ? 1.9 : this.state[i] === S.SWARM ? 0.60 : 1.1;
        if (q < own * own && q > 1e-6) { const l = Math.sqrt(q), k = (own - l) * (own > 1.5 ? (i === this.god.friend ? 0.2 : 1) : 1.5); ax += qx / l * k; az += qz / l * k; m++; }
      }
    }
    this.ax = ax; this.az = az; this.packed = m;
  }

  arrive(i, dt) {
    const st = this.state[i], { R, w } = this, v = this.v[this.vil[i]];
    this.speed[i] = 0;
    switch (st) {
      case S.GO:
        if (this.t > 0.83 || this.t < 0.02) { this.hidden[i] = 1; this.state[i] = S.HOME; this.timer[i] = R() * 9; return; }
        this.pose[i] = this.other[i] || this.riteW[i] > 0.3 && this.sense[i] < 0.6 ? RITE_POSE[this.rite[i]] : this.sense[i] < 0.30 ? RITE_POSE[(this.sense[i] * 16.6) | 0] : P.STAND;
        if (this.timer[i] < -(1 + this.sense[i] * 4)) this.routine(i);
        return;
      case S.CAST: { const A = this.act, g = this.god; this.pose[i] = A.pose[i]; if (A.god[i]) this.lookAt(i, g.x, g.z, dt); else this.lookAt(i, A.lx[i], A.lz[i], dt); return; }
      case S.WORK: this.pose[i] = P.HOE; if (this.timer[i] < 0) this.routine(i); return;
      case S.FIRE:
        this.pose[i] = this.sense[i] < 0.3 ? P.DANCE : this.sense[i] < 0.75 ? P.CHAT : P.STAND;
        this.lookAt(i, v.fires[0].x, v.fires[0].z, dt, true);
        if (this.timer[i] < 0) this.routine(i);
        return;
      case S.GATHER: { const g = this.god; this.lookAt(i, g.lx, g.lz, dt); this.loaf[i] = this.time + 16; this.pose[i] = this.timer[i] > 2.6 + this.sense[i] * 2 ? P.PICK : this.sense[i] < 0.42 ? P.BOW : this.sense[i] < 0.9 ? P.ARMS : P.DANCE; if (this.timer[i] < -5 - this.sense[i] * 4) this.routine(i); return; }
      case S.FOLLOW: {
        const g = this.god;
        this.lookAt(i, g.lx, g.lz, dt);
        this.pose[i] = this.love[i] > 0.35 ? (this.riteW[i] > 0.3 ? RITE_POSE[this.rite[i]] : this.sense[i] < 0.4 ? P.BOW : P.ARMS) : P.GAZE;
        if (this.timer[i] < 0) { if (g.present && Math.hypot(g.x - this.x[i], g.z - this.z[i]) < 14) this.gaze(i, g.x, g.z, 2 + R() * 3); else this.routine(i); }
        return;
      }
      case S.SLOT: this.state[i] = S.RITE; return;
      case S.FETCH: this.pose[i] = P.PICK; this.timer[i] -= dt; if (this.timer[i] < -1.6) this.go(i, v.site.x + (R() - 0.5) * 11, v.site.z + 2.6 + R() * 2, S.HAUL); return;
      case S.HAUL: {
        const m = v.mon;
        if (m.creed >= 0 && m.built < m.total && !m.fall) {
          m.built = Math.min(m.total, m.built + 3); m.last = this.time;
          if (m.built >= m.total) { m.done = true; this.emit('monument', { v: v.id, creed: m.creed }); }
        }
        this.routine(i);
        return;
      }
      case S.FLEE: this.pose[i] = P.COWER; if (this.timer[i] < 0) this.routine(i); return;
      case S.MOURN: this.pose[i] = P.MOURN; if (this.timer[i] < 0) this.routine(i); return;
      case S.RIOT: {
        const g = this.god, // If you are watching, a good part of the crowd would rather shout at you than at the stone.
          atYou = !this.role[i] && (g.watching ? this.sense[i] < 0.62 : g.present && !v.fell && this.sense[i] < 0.5 && Math.hypot(g.x - this.x[i], g.z - this.z[i]) < 20);
        if (atYou) { this.lookAt(i, g.lx, g.lz, dt); this.pose[i] = this.sense[i] < 0.2 ? P.THROW : P.RAGE; if (R() < dt * 0.3 && this.sense[i] < 0.2) this.emit('stone', { i }); if (v.riot <= 0) this.routine(i); return; }
        if (this.role[i] === 9) this.lookAt(i, v.site.x, v.site.z + 26, dt); else if (this.role[i] && v.mon.built > 0 && !v.fell) this.lookAt(i, 2 * this.x[i] - v.site.x, 2 * this.z[i] - v.site.z, dt); else this.lookAt(i, v.site.x, v.site.z, dt);
        if (this.role[i] && this.role[i] < 9) v.hn++;
        const up = v.mon.built > 0 && !v.fell;
        this.pose[i] = !v.riot ? P.STAND : this.role[i] && this.role[i] < 9 && up ? P.HEAVE : v.fell ? (this.sense[i] < 0.6 ? P.DANCE : P.RAGE) : this.sense[i] < 0.45 ? P.THROW : P.RAGE;
        if (up && !this.role[i] && this.sense[i] < 0.45 && R() < dt * 0.3) { const b = v.mon.blocks[(R() * v.mon.built) | 0]; this.emit('hurl', { i, x: b.x, y: b.y, z: b.z }); }
        if (v.riot <= 0) this.routine(i);
        return;
      }
      case S.LOYAL: this.lookAt(i, v.site.x + (this.x[i] - v.site.x) * 1.4, v.site.z + 40, dt); this.pose[i] = P.BLOCK; if (v.riot <= 0) this.routine(i); else if (v.fell) { this.go(i, x0(this, i), this.z[i] + 1, S.MOURN, 9); } return;
      case S.FEUD: { const o = this.v[this.vil[i] ? 0 : 1]; this.lookAt(i, this.w.bridges[0].x + (this.vil[i] ? -20 : 20), this.w.bridges[0].z, dt); this.pose[i] = this.sense[i] < 0.6 ? P.THROW : P.ARMS; if (R() < dt * 0.35 && this.sense[i] < 0.6) { const j = this.feuders[o.id][(R() * this.feuders[o.id].length) | 0]; if (j >= 0 && this.state[j] === S.FEUD) this.emit('pebble', { i, j }); } if (this.timer[i] < 0) this.routine(i); return; }
      case S.PREACH: this.pose[i] = P.ARMS; this.head[i] += dt * 0.5; if (this.timer[i] < 0) { this.timer[i] = 25; this.go(i, v.plaza.x, v.plaza.z + 3, S.PREACH, 25); } return;
    }
  }

  // The angry come with ropes. The first sixty pull; the rest shout, throw things and bring torches.
  enlist(i, v) {
    const n = v.mob++; let a, r;
    if (n < 60 && v.mon.built > 20) { const k = n % 3, j = (n / 3) | 0; this.role[i] = 1 + k; a = (k - 1) * 0.5; r = 11 + j * 1.05; const s = (j % 2 - 0.5) * 0.7; this.go(i, v.site.x + Math.sin(a) * r + Math.cos(a) * s, v.site.z - 1.5 + Math.cos(a) * r - Math.sin(a) * s, S.RIOT, 40); return; }
    if (n >= 60 && n < 68) { // ringleaders, up beside it, facing everybody else
      const s = n % 2 ? 1 : -1, k = (n - 60) >> 1; this.role[i] = 9; this.go(i, v.site.x + s * (8.6 + k * 1.3), v.site.z + 1.5 + (k % 2) * 1.6, S.RIOT, 40); return; }
    this.role[i] = 0; a = (this.R() - 0.5) * 3.7; r = 6 + Math.sqrt(this.R()) * 20;
    this.go(i, v.site.x + Math.sin(a) * r, v.site.z + Math.cos(a) * r, S.RIOT, 40);
  }

  lookAt(i, x, z, dt, soft) {
    const a = Math.atan2(x - this.x[i], z - this.z[i]);
    let d = a - this.head[i];
    d -= Math.round(d / 6.2832) * 6.2832;
    this.head[i] += d * Math.min(1, dt * (soft ? 3 : 8));
  }

  move(i, dt) {
    const { x, z, w } = this, st = this.state[i];
    const dx = this.wx[i] - x[i], dz = this.wz[i] - z[i], d = Math.hypot(dx, dz);
    const last = this.wx[i] === this.tx[i] && this.wz[i] === this.tz[i];
    // Not getting anywhere? Ask for directions again, and after a while squeeze past.
    if (d < this.best[i] - 0.4 || d > this.best[i] + 6) { this.best[i] = d; this.stall[i] = 0; } else if ((this.stall[i] += dt) > 2.5) {
      this.stall[i] = 0; this.best[i] = 1e9;
      if (last && d < (st === S.RIOT ? 9 : 3.5) && st !== S.SLOT) { this.arrive(i, dt); this.tx[i] = this.wx[i] = x[i]; this.tz[i] = this.wz[i] = z[i]; return; }
      this.squeeze[i] = 1.2; if (!this.asked[i]) { this.asked[i] = 1; this.queue.push(i); }
    }
    if (this.squeeze[i] > 0) this.squeeze[i] -= dt;
    if (d < (last ? (st === S.SLOT ? 0.25 : 0.7) : 1.3)) { if (last) this.arrive(i, dt); else { const p = this.paths[i]; if (p) p.length -= 2; this.route(i); } return; }
    const run = st === S.CAST && this.act.run[i] || st === S.FLEE || st === S.GATHER || st === S.RIOT || st === S.MOURN;
    let sp = (st === S.SLOT ? 2.3 : this.pace[i]) * (run ? 2.5 : st === S.FOLLOW ? 1.9 : st === S.FEUD ? 2 : st === S.SLOT ? 2.2 : st === S.HAUL ? 1.3 : st === S.FETCH ? 1.9 : 1);
    if (st === S.SLOT && d < 1.5) sp *= 0.35 + d * 0.4;
    let ux = dx / d, uz = dz / d;
    const ob = this.squeeze[i] > 0 ? 9 : w.obstacle(x[i], z[i]);
    const wall = this.paths[i] ? 0.6 : 1.3;
    if (ob < wall) {
      const e = 0.5, gx = w.obstacle(x[i] + e, z[i]) - w.obstacle(x[i] - e, z[i]), gz = w.obstacle(x[i], z[i] + e) - w.obstacle(x[i], z[i] - e), gl = Math.hypot(gx, gz) || 1;
      const nx = gx / gl, nz = gz / gl, k = clamp(1.2 - ob / wall, 0, 1.2), into = ux * nx + uz * nz;
      if (into < 0) { ux -= nx * into * k; uz -= nz * into * k; const s = this.sense[i] < 0.5 ? 1 : -1, slip = -into * 0.7 * k; ux += -nz * s * slip; uz += nx * s * slip; }
      if (ob < 0.25) { ux += nx * 0.8; uz += nz * 0.8; }
    }
    if (Math.abs(x[i] - 4) < 34 && !w.onBridge(x[i], z[i])) {
      const rd = riverDist(x[i], z[i]);
      if (rd < 1.4) { const s = riverSide(x[i], z[i]); ux = ux * 0.35 + s * (rd < 0 ? 1.5 : 0.75); uz += (this.wz[i] > z[i] ? 1 : -1) * 0.35; if (rd < -1) sp *= 0.6; }
    }
    if (st !== S.FLEE && st !== S.SLOT) for (const s of this.scorch) {
      const qx = x[i] - s.x, qz = z[i] - s.z, q = qx * qx + qz * qz;
      if (q < 22 && this.fear[i] > 0.12) { const l = Math.sqrt(q) || 1; ux += (qx / l) * 1.1 - (qz / l) * 0.6; uz += (qz / l) * 1.1 + (qx / l) * 0.6; }
    }
    const G = this.stage; if (G && st !== S.CAST) { const qx = x[i] - G.x, qz = z[i] - G.z, l = Math.hypot(qx, qz) || 1; if (l < G.r) { ux += qx / l * 1.6; uz += qz / l * 1.6; } }
    // Personal space.
    this.apart(i); ux += this.ax * 0.9; uz += this.az * 0.9;
    // Nobody can walk into a wall of backs: when it is packed, near enough is there.
    if (last && this.packed > 2 && d < 9 && (st === S.GATHER || st === S.FOLLOW || st === S.FIRE)) { this.tx[i] = this.wx[i] = x[i]; this.tz[i] = this.wz[i] = z[i]; }
    const l = Math.hypot(ux, uz) || 1, f = Math.min(1, dt * 7);
    this.vx[i] += (ux / l * sp - this.vx[i]) * f;
    this.vz[i] += (uz / l * sp - this.vz[i]) * f;
    x[i] = clamp(x[i] + this.vx[i] * dt, -190, 190);
    z[i] = clamp(z[i] + this.vz[i] * dt, -190, 150);
    this.speed[i] = Math.hypot(this.vx[i], this.vz[i]);
    this.lookAt(i, x[i] + this.vx[i], z[i] + this.vz[i], dt);
    this.pose[i] = st === S.HAUL ? P.CARRY : this.speed[i] > 3.4 ? P.RUN : P.WALK;
    const wk = ((z[i] + HALF) | 0) * 400 + ((x[i] + HALF) | 0);
    this.wear[wk] = Math.min(1, this.wear[wk] + dt * this.wearRate);
  }

  step(dt) {
    const { n, x, z, grid, next } = this;
    this.time += dt;
    const t0 = this.t;
    if (this.hold !== null) this.t += dt * this.hold; else this.t += dt / DAY * (this.vigil ? (this.t < 0.622 ? 2.4 : this.t < 0.662 ? 0.24 : 0.6) : 1) * (this.t > 0.17 && this.t < 0.43 ? 1.6 : 1) * this.tempo; // noon is nobody's best hour
    if (this.t >= 1) { this.t -= 1; this.day++; this.emit('dawn', {}); }
    if (t0 < 0.58 && this.t >= 0.58 && !this.vigil && this.hold === null) { if (this.v[0].believers + this.v[1].believers > 300 && !this.v.some((v) => v.riot)) this.descend(); else this.v.forEach((v) => this.assemble(v)); }
    if (t0 < 0.455 && this.t >= 0.455 && this.hold === null) this.feud();
    if (t0 < 0.83 && this.t >= 0.83) for (const v of this.v) v.assembly = 0;
    this.frame++;
    grid.fill(-1);
    for (let i = 0; i < n; i++) {
      if (this.hidden[i]) continue;
      const k = ((z[i] + HALF) / GC | 0) * GW + ((x[i] + HALF) / GC | 0);
      next[i] = grid[k]; grid[k] = i;
    }
    this.findPaths(14); if (this.vigil) this.vigilStep(dt);
    for (const v of this.v) { v.hauling = v.hn; v.hn = 0; }
    if (this.god.friend >= 0 && this.god.near) this.part(dt);
    const g = this.god, STR = 12, ph = this.frame % STR;
    for (let i = 0; i < n; i++) {
      if (i % STR === ph) this.think(i, dt * STR);
      switch (this.state[i]) {
        case S.HOME:
          if (this.t > 0.02 && this.t < 0.6) { this.timer[i] -= dt; if (this.timer[i] < 0) { this.hidden[i] = 0; const h = this.w.houses[this.home[i]]; x[i] = h.doorX; z[i] = h.doorZ; this.routine(i); } }
          break;
        case S.SWARM: this.swarm(i, dt); break;
        case S.CHAT: this.speed[i] = 0; this.pose[i] = P.CHAT; this.lookAt(i, this.tx[i], this.tz[i], dt); if (this.timer[i] < 0) this.routine(i); break;
        case S.GAZE:
          this.speed[i] = 0; this.pose[i] = this.love[i] > 0.35 && this.love[i] > this.fear[i] ? (this.riteW[i] > 0.3 ? RITE_POSE[this.rite[i]] : this.sense[i] < 0.4 ? P.BOW : P.ARMS) : P.GAZE;
          if (g.present && Math.hypot(g.x - x[i], g.z - z[i]) < SEE && !this.v[this.vil[i]].riot) this.lookAt(i, g.lx, g.lz, dt); else this.lookAt(i, this.tx[i], this.tz[i], dt);
          if (this.timer[i] < 0) this.routine(i);
          break;
        case S.SHUN: this.speed[i] = 0; this.pose[i] = P.FREEZE; this.lookAt(i, 2 * x[i] - g.x, 2 * z[i] - g.z, dt); if (this.timer[i] < 0) this.routine(i); break;
        case S.COWER: this.speed[i] = 0; this.pose[i] = this.fear[i] > 0.62 ? P.PRONE : P.COWER; if (this.timer[i] < 0) this.routine(i); break;
        case S.STILL: this.speed[i] = 0; this.pose[i] = P.FREEZE; this.lookAt(i, g.lx, g.lz, dt); if (this.timer[i] < 0) this.routine(i); break;
        case S.THROW: this.speed[i] = 0; this.pose[i] = P.THROW; this.lookAt(i, g.lx, g.lz, dt);
          if (g.present && this.R() < dt * 0.55) this.emit('stone', { i, silent: true });
          if (this.timer[i] < 0) this.routine(i);
          break;
        case S.RITE: {
          const v = this.v[this.vil[i]];
          this.speed[i] = 0;
          // Lean in during prayers and the congregation turns round, nearest first.
          if (g.near && g.present) { const q = Math.hypot(g.x - x[i], g.z - z[i]); if (q < g.lean * 7) this.lookAt(i, g.ex, g.ez, dt, true); } else if (g.present && Math.hypot(g.x - v.x, g.z - v.z) < 34) this.lookAt(i, g.x, g.z, dt, true); else if (this.creed[i] !== v.doctrine) this.lookAt(i, v.ground.x, v.ground.z - 40, dt, true); else this.lookAt(i, v.site.x, v.site.z, dt, true);
          this.pose[i] = RITE_POSE[v.rite];
          if (!v.assembly) this.routine(i);
          break;
        }
        case S.HELD: this.pose[i] = P.HELD; break;
        case S.AIR:
          if (this.timer[i] === 1) { this.y[i] -= dt * 4.2; this.pose[i] = P.FREEZE; } else { this.vy[i] -= 16 * dt; x[i] = clamp(x[i] + this.vx[i] * dt, -190, 190); z[i] = clamp(z[i] + this.vz[i] * dt, -190, 150); this.y[i] += this.vy[i] * dt; this.pose[i] = P.TUMBLE; }
          if (this.y[i] <= this.w.walkY(x[i], z[i])) this.land(i);
          break;
        case S.DOWN: this.speed[i] = 0; this.pose[i] = P.PRONE; this.timer[i] -= dt / 2; if (this.timer[i] < 0) { if (this.fear[i] > 0.3) this.flee(i, g.x, g.z, 3); else this.routine(i); } break;
        case S.DEAD: this.pose[i] = P.DEAD; this.timer[i] -= dt; if (this.timer[i] < 0) this.bury(i); break;
        default: this.move(i, dt);
      }
      const st = this.state[i];
      if (st !== S.SWARM && this.speed[i] < 0.05 && (i + this.frame) % 2 === 0 && st !== S.HELD && st !== S.AIR && st !== S.DEAD && st !== S.RITE && st !== S.HOME) {
        this.apart(i); const l = Math.hypot(this.ax, this.az);
        if (l > 0.12) { const k = Math.min(1, 1 / l) * dt * 2.6, nx = x[i] + this.ax * k, nz = z[i] + this.az * k; if (this.w.obstacle(nx, nz) > 0.2 && (riverDist(nx, nz) > 0 || this.w.onBridge(nx, nz))) { x[i] = nx; z[i] = nz; if (st !== S.SLOT && this.wx[i] === this.tx[i] && this.wz[i] === this.tz[i] && Math.hypot(this.tx[i] - nx, this.tz[i] - nz) < 1.6 && (st === S.CAST || st === S.GATHER || st === S.FOLLOW || st === S.FIRE || st === S.RIOT || st === S.FEUD)) { this.tx[i] = this.wx[i] = nx; this.tz[i] = this.wz[i] = nz; } } }
      }
      if (st !== S.HELD && st !== S.AIR) this.y[i] = st === S.SWARM && !this.w.onBridge(x[i], z[i]) ? Math.max(this.w.height(x[i], z[i]), -0.55) : this.w.walkY(x[i], z[i]);
    }
    for (let k = this.grain.length - 1; k >= 0; k--) { this.grain[k].t += dt; if (this.grain[k].t > 16) this.grain.splice(k, 1); }
    for (const h of this.w.houses) if (h.burn > 0) { h.burn -= dt; h.char = 1; if (this.R() < dt * 0.05) { const near = this.w.houses.filter((q) => q !== h && q.v === h.v && !(q.burn > 0) && !(q.char > 0.2) && Math.hypot(q.x - h.x, q.z - h.z) < q.rad + h.rad + 0.8); if (near.length) near[(this.R() * near.length) | 0].burn = 22; } } else if (h.char > 0) h.char -= dt / 140;
    if (this.frame % 30 === 0) this.census(dt * 30);
    if (this.frame % 240 === 0) for (let k = 0; k < this.wear.length; k++) this.wear[k] *= 0.985;
  }

  bury(i) {
    this.graves.push({ x: this.x[i], z: this.z[i], y: this.w.walkY(this.x[i], this.z[i]), r: this.R() });
    if (this.graves.length > 300) this.graves.shift();
    // The house is not left empty: somebody new, who has never seen you.
    const v = this.vil[i];
    this.spawn(i, v, this.home[i], 0, true);
    this.stats.born++;
  }

  census(dt) {
    for (const v of this.v) { v.pop = 0; v.share = [0, 0, 0]; v.aware = v.love = v.fear = v.anger = 0; v.riteT = new Float32Array(RITES.length); v.believers = 0; }
    for (let i = 0; i < this.n; i++) {
      const v = this.v[this.vil[i]];
      v.pop++; v.aware += this.aware[i]; v.love += this.love[i]; v.fear += this.fear[i]; v.anger += this.anger[i] > 0.4 ? 1 : 0;
      if (this.creed[i] !== 255) { v.share[this.creed[i]]++; v.believers++; if (this.riteW[i] > 0) v.riteT[this.rite[i]] += this.riteW[i]; }
      this.aware[i] = Math.max(0, this.aware[i] - dt * 0.0004);
    }
    for (const v of this.v) {
      const p = v.pop || 1;
      v.aware /= p; v.love /= p; v.fear /= p; v.anger /= p;
      v.share = v.share.map((s) => s / p);
      const top = v.share.indexOf(Math.max(...v.share));
      v.heretics = v.believers ? 1 - v.share[top] * p / v.believers : 0;
      let br = 0;
      for (let r = 1; r < RITES.length; r++) if (v.riteT[r] > v.riteT[br]) br = r;
      const sum = v.riteT.reduce((a, b) => a + b, 0);
      if (sum > 0) { v.rite = br; v.riteShare = v.riteT[br] / sum; } else v.rite = v.fear > v.love ? 1 : 0;
      v.riot = Math.max(0, v.riot - dt);
      if (v.anger > 0.24 && v.riot <= 0 && this.time > v.quietUntil) {
        v.riot = 27; v.riotAt = this.time; v.mob = v.loyal = 0; v.fell = false; v.quietUntil = this.time + 90;
        v.effigy = v.mon.built > 20 ? null : this.effigy(v, v.doctrine >= 0 ? v.doctrine : top);
        this.emit('riot', { v: v.id });
      }
      const m = v.mon;
      if (v.riot > 0 && v.riot < 10 && !v.fell) { v.fell = true; if (m.built > 0) this.topple(v, 'riot'); this.apostasy(v); v.quietUntil = this.time + 75; continue; }
      if (m.fall > 0) { m.fall -= dt; if (m.fall <= 0) { m.fall = 0; m.creed = -1; } }
      if (this.time < v.quietUntil && v.doctrine < 0) { this.workforce(v, 0); continue; }
      if (v.share[top] > 0.42 && v.aware > 0.3) {
        if (v.doctrine !== top) {
          if (v.doctrine < 0 || v.share[top] > v.share[v.doctrine] + 0.12) {
            const old = v.doctrine;
            v.doctrine = top; v.since = this.time;
            v.history.push({ t: this.time, creed: top });
            let saw = 0; for (let i = 0; i < this.n; i++) if (this.vil[i] === v.id && this.creed[i] === top && this.seen[i]) saw++;
            this.emit(old < 0 ? 'doctrine' : 'reformation', { v: v.id, creed: top, old, saw: saw / (v.share[top] * v.pop) });
            if (m.built > 0) this.topple(v, 'reformation'); else m.creed = -1; // plans for the old god are thrown away too
          }
        }
      }
      if (v.riot > 0) continue;
      v.effigy = null;
      this.dissent(v);
      if (v.doctrine >= 0 && m.creed < 0 && m.fall <= 0) this.plan(v);
      this.workforce(v, m.creed >= 0 && !m.done ? 95 * (v.pop / 1200) + 15 : 0);
      if (v.assembly && v.doctrine >= 0) v.assembly += dt;
    }
    // Families who cannot live among unbelievers walk to where their god has a house.
    if (this.t > 0.05 && this.t < 0.5) for (let k = 0; k < 14; k++) {
      const i = (this.R() * this.n) | 0, v = this.v[this.vil[i]], c = this.creed[i];
      if (c === 255 || v.doctrine < 0 || c === v.doctrine || this.c[c][i] < 0.85 || !this.busy(i) || this.builder[i]) continue;
      const o = this.v.find((q) => q.doctrine === c && q.pop < 1500);
      if (!o || this.R() > 0.06) continue;
      for (const j of [i, this.kin[i]]) {
        if (!this.busy(j) || this.vil[j] !== v.id) continue;
        this.vil[j] = o.id; this.home[j] = o.houseIds[(this.R() * o.houseIds.length) | 0]; this.field[j] = o.fieldIds[(this.R() * o.fieldIds.length) | 0];
        this.stats.moved++;
        this.routine(j);
      }
    }
  }

  // The largest minority, if there is one worth the name, puts up its own small god where everybody can see it.
  dissent(v) {
    const s = v.sect; let k = -1; for (let j = 0; j < 3; j++) if (j !== v.doctrine && (k < 0 || v.share[j] > v.share[k])) k = j;
    // A small church is not abandoned because another small church is slightly larger this minute.
    if (s.creed >= 0 && s.creed !== v.doctrine && v.share[k] < v.share[s.creed] * 1.6) k = s.creed;
    s.count = v.doctrine < 0 ? 0 : Math.round(v.share[k] * v.pop);
    if (s.creed >= 0 && (s.creed !== k || s.count < 15)) { if (s.built) this.emit('unshrine', { v: v.id, count: s.built }); s.creed = -1; s.built = 0; }
    if (s.creed < 0 && s.count >= 30) {
      const ic = ICONS[k], B = 0.42, y0 = this.w.height(v.ground.x, v.ground.z - 11) + 0.3; s.creed = k; s.built = 0;
      s.blocks = ic.cells.slice().sort((a, b) => b.y - a.y).map((c) => ({ x: v.ground.x + (c.x - (ic.w - 1) / 2) * B, y: y0 + (ic.h - 1 - c.y) * B, z: v.ground.z - 11, ink: c.ink, r: this.R() }));
      this.emit('sect', { v: v.id, creed: k, count: s.count });
    }
    if (s.creed >= 0 && this.t < 0.6 && s.built < s.blocks.length) s.built = Math.min(s.blocks.length, s.built + 3);
  }

  // ---- the vigil. Whoever believes takes a light and stands under it, in its shape, and when it moves they run after it.
  descend() {
    const F = () => ({ n: 0, s: 2, x: this.god.x, z: this.god.z, hist: new Float32Array(256).fill(NaN), h: 0 });
    this.vigil = { t: 0, n: 0, shape: 0, act: 0, f: [F(), F(), F()], fl: new Int8Array(this.n).fill(-1), ox: new Float32Array(this.n), oz: new Float32Array(this.n), next: 0 };
    this.flocks(false); this.emit('descend');
  }
  // Which crowd does somebody run with? The one that believes what they believe. The undecided run after whatever is nearest to happening.
  flocks(first) {
    const V = this.vigil, want = new Int8Array(this.n).fill(-1), n = [0, 0, 0], moved = [0, 0, 0];
    for (let i = 0; i < this.n; i++) if (this.state[i] !== S.DEAD && this.creed[i] < 3 && this.vil[i] !== 2) { want[i] = this.creed[i] < 3 && !first ? this.creed[i] : V.act; n[want[i]]++; }
    const small = n.map((c) => c < 45); for (let i = 0; i < this.n; i++) if (want[i] >= 0 && small[want[i]] && want[i] !== V.act) want[i] = V.act;
    for (let i = 0; i < this.n; i++) if (want[i] !== V.fl[i]) { if (want[i] >= 0) moved[want[i]]++; if (V.fl[i] >= 0) moved[V.fl[i]]++; }
    for (let k = 0; k < 3; k++) {
      if (moved[k] < (first ? 1 : Math.max(5, V.f[k].n * 0.02))) continue;
      const ids = []; for (let i = 0; i < this.n; i++) { if (want[i] === k) { V.fl[i] = k; ids.push(i); } else if (V.fl[i] === k && want[i] < 0) V.fl[i] = -1; }
      const f = V.f[k]; if (f.n < 45 && ids.length >= 45 && !first) { const v = this.v[k === 1 ? 1 : 0]; if (k !== V.act) { f.x = v.ground.x; f.z = v.ground.z; f.hist.fill(NaN); this.emit('schism', { creed: k, count: ids.length }); } }
      f.n = ids.length; if (!f.n) continue;
      const cells = FORM[k], hot = HOTS[k]; f.s = Math.sqrt((f.n * 0.36) / (cells.length * ASPECT)); const list = [];
      for (let j = 0; j < f.n; j++) { const c = cells[Math.floor((j / f.n) * cells.length)]; list.push([(c.x - hot[0] + ((j * 0.61803) % 1) * 0.94 - 0.47) * f.s, (c.y - hot[1] + ((j * 0.75488) % 1) * 0.94 - 0.47) * f.s * ASPECT, c.lit]); }
      const sort = (q, fx, fz) => { q.sort((c, d) => fx(c) - fx(d)); const m = Math.ceil(Math.sqrt(q.length)), o = []; for (let j = 0; j < q.length; j += m) o.push(...q.slice(j, j + m).sort((c, d) => fz(c) - fz(d))); return o; };
      const A = sort(ids, (i) => this.x[i], (i) => this.z[i]), B = sort(list, (q) => q[0], (q) => q[1]); A.forEach((i, j) => { V.ox[i] = B[j][0]; V.oz[i] = B[j][1]; this.ink[i] = B[j][2] ? 0 : 1; });
    }
  }
  // Word travels outwards from wherever it hangs; people drop what they are doing one after another.
  vigilStep(dt) {
    if (this.hold === null && this.t > 0.83) { this.endVigil(); this.emit('home'); return; }
    const V = this.vigil, g = this.god; V.t += dt; V.shape = g.giving || g.held >= 0 ? 1 : g.shape;
    if (V.f[V.shape].n >= 45 || g.giving) V.act = V.shape; else if (V.f[V.act].n < 45) V.act = V.f.reduce((b, f, k) => (f.n > V.f[b].n ? k : b), 0);
    if (V.t > V.next) { V.next = V.t + 0.6; this.flocks(false); }
    // The god leads its own believers. The others stay where it was last what they think it is, and keep their distance.
    const A = V.f[V.act], box = (k) => { const f = V.f[k], q = BOX[k]; return [f.x + q[0] * f.s, f.z + q[1] * f.s * ASPECT, q[2] * f.s + 5, q[3] * f.s * ASPECT + 6]; };
    if (g.present && !V.still) { const q = BOX[V.act]; A.x = clamp(g.x - (q[0] + q[2]) * A.s - 5, -66, 40); A.z = clamp(g.z, -14, 10); } // beside it, in the same shape // tip to tip, like a reflection
    for (let k = 0; k < 3; k++) { const f = V.f[k]; if (f.n && k !== V.act) for (let q = 0; q < 3; q++) { if (q === k || !V.f[q].n) continue; const m = box(k), o = box(q), px = m[2] + o[2] - Math.abs(m[0] - o[0]), pz = m[3] + o[3] - Math.abs(m[1] - o[1]); if (px <= 0 || pz <= 0) continue; // Out of the way means to the nearer side, unless that is out of sight: then right through and to the other.
        const v = (q === V.act ? 17 : 8) * dt, to = (d) => o[0] + d * (m[2] + o[2]), ok = (d) => to(d) > -48 && to(d) < 50; let d = m[0] < o[0] ? -1 : 1;
        if (ok(d)) f.x += d * Math.min(v, px); else if (ok(-d)) f.x -= d * v * 1.6; else { f.z += (m[1] < o[1] ? -1 : 1) * Math.min(v, pz); f.z = clamp(f.z, -60, 30); } }
      f.rot = this.upright ? this.upright(f.x) : 0; f.h = (f.h + 1) % 128; f.hist[f.h * 2] = f.x; f.hist[f.h * 2 + 1] = f.z; }
    const reach = V.t * 62; V.n = 0;
    for (let i = 0; i < this.n; i++) { const st = this.state[i]; if (i === this.star && V.t < 9) continue; if (st === S.SWARM) { V.n++; if (V.fl[i] < 0) this.routine(i); continue; } if (V.fl[i] < 0 || this.hidden[i] || !(this.busy(i) || st === S.PREACH) || st === S.FLEE) continue; const d = Math.hypot(this.x[i] - A.x, this.z[i] - A.z); if (d < reach - this.sense[i] * 26) { if (V.t < 6) this.jump[i] = this.time; this.state[i] = S.SWARM; this.timer[i] = 0; } }
  }
  swarm(i, dt) {
    const V = this.vigil, { x, z, w } = this; if (!V || V.fl[i] < 0) { this.routine(i); return; }
    const f = V.f[V.fl[i]], dl = Math.min(100, Math.hypot(V.ox[i], V.oz[i]) * 0.26) | 0, q = ((f.h - dl + 128) % 128) * 2;
    let cx = f.hist[q], cz = f.hist[q + 1]; if (cx !== cx) { cx = f.x; cz = f.z; }
    // Every shape stands upright for whoever is looking.
    const ra = f.rot || 0, rc = Math.cos(ra), rs = Math.sin(ra), tx = clamp(cx + V.ox[i] * rc + V.oz[i] * rs, -186, 186), tz = clamp(cz - V.ox[i] * rs + V.oz[i] * rc, -186, 146); let ux = tx - x[i], uz = tz - z[i]; const d = Math.hypot(ux, uz) || 1e-4, near = d < 1.1;
    const vmax = 11 + this.sense[i] * 5 + Math.min(15, d * 0.17), sp = Math.min(vmax, d * 2.8); ux *= sp / d; uz *= sp / d;
    const ob = w.obstacle(x[i], z[i]);
    if (ob < 1.4) { const e = 0.6, gx = w.obstacle(x[i] + e, z[i]) - w.obstacle(x[i] - e, z[i]), gz = w.obstacle(x[i], z[i] + e) - w.obstacle(x[i], z[i] - e), l = Math.hypot(gx, gz) || 1, nx = gx / l, nz = gz / l, into = ux * nx + uz * nz, k = clamp(1.3 - ob, 0, 1.2); if (into < 0) { ux -= nx * into * k; uz -= nz * into * k; const s = ux * -nz + uz * nx > 0 ? 1 : -1; ux += -nz * s * -into * 0.6 * k; uz += nx * s * -into * 0.6 * k; } if (ob < 0.5) { ux += nx * 5 * (0.6 - ob); uz += nz * 5 * (0.6 - ob); } }
    this.apart(i); ux += this.ax * (near ? 0.7 : 2.2); uz += this.az * (near ? 0.7 : 2.2);
    const m = Math.min(1, dt * (d > 4 ? 5 : 9)); this.vx[i] += (ux - this.vx[i]) * m; this.vz[i] += (uz - this.vz[i]) * m;
    x[i] = clamp(x[i] + this.vx[i] * dt, -190, 190); z[i] = clamp(z[i] + this.vz[i] * dt, -190, 150); const v = (this.speed[i] = Math.hypot(this.vx[i], this.vz[i]));
    if (v > 1.3) { this.lookAt(i, x[i] + this.vx[i], z[i] + this.vz[i], dt); this.pose[i] = v > 3 ? P.RUN : P.WALK; } else { this.speed[i] = 0; this.lookAt(i, this.god.lx, this.god.lz, dt, true); this.pose[i] = V.fl[i] === 2 ? P.FREEZE : this.riteW[i] > 0.05 && this.sense[i] < 0.7 ? RITE_POSE[this.rite[i]] : P.ARMS; }
  }

  endVigil() { this.vigil = null; for (let i = 0; i < this.n; i++) if (this.state[i] === S.SWARM) this.routine(i); }
  // In the story, telling somebody always works. In the open valley it takes a while, and sometimes a friend.
  convince(from, i, creed, rite) {
    for (const c of this.c) c[i] *= 0.2; this.c[creed][i] = 0.75; this.aware[i] = Math.max(this.aware[i], 0.7); this.love[i] = Math.max(this.love[i], 0.45); this.fear[i] *= 0.4; this.rite[i] = rite; this.riteW[i] = 0.9;
    if (from !== i) { this.memType[i] = EV.GIFT; this.memFrom[i] = from; this.memW[i] = 0.6; this.memPlace[i] = this.memPlace[from]; this.stats.told++; } this.settle(i, true);
  }
  cast(i, x, z, pose, { run = false, god = true, lx = x, lz = z + 30 } = {}) { const A = this.act; A.pose[i] = pose; A.run[i] = run ? 1 : 0; A.god[i] = god ? 1 : 0; A.lx[i] = lx; A.lz[i] = lz; this.go(i, x, z, S.CAST); }
  pose_(i, pose, god = true) { this.act.pose[i] = pose; this.act.god[i] = god ? 1 : 0; }

  temper(v) { return v.fear > v.love + 0.08 ? 1 : v.love > v.fear + 0.08 ? 2 : 0; }

  // Afternoon: if the two big villages hold different truths, the most certain people of each go and say so at the bridge.
  feud() {
    const [a, b] = this.v, ta = this.temper(a), tb = this.temper(b);
    if (a.doctrine < 0 || b.doctrine < 0 || (a.doctrine === b.doctrine && (ta === tb || !ta || !tb))) return;
    const br = this.w.bridges[0]; this.feuders = [[], []];
    for (const v of [a, b]) for (let k = 0; k < 5000 && this.feuders[v.id].length < 85; k++) {
      const i = (this.R() * this.n) | 0; if (this.vil[i] !== v.id || this.creed[i] !== v.doctrine || !this.busy(i) || this.builder[i] || this.job[i] >= 5) continue;
      const s = v.id ? 1 : -1; this.feuders[v.id].push(i); this.go(i, br.x + s * (br.half + 1.5 + this.R() * 9), br.z + (this.R() - 0.5) * 13, S.FEUD, 27 + this.R() * 7);
    }
    this.emit('feud', {});
  }

  workforce(v, want) {
    let have = 0;
    for (let i = 0; i < this.n; i++) if (this.vil[i] === v.id && this.builder[i]) { if (have >= want) { this.builder[i] = 0; } else have++; }
    if (have < want) for (let k = 0; k < 220 && have < want; k++) {
      const i = (this.R() * this.n) | 0;
      if (this.vil[i] === v.id && !this.builder[i] && this.creed[i] === v.doctrine && this.job[i] < 5 && this.busy(i)) { this.builder[i] = 1; have++; if (this.t < 0.54 && this.t > 0.03) this.routine(i); }
    }
  }

  plan(v) {
    const ic = ICONS[v.doctrine], m = v.mon, B = 1.2, y0 = this.w.height(v.site.x, v.site.z) + 1.5;
    m.creed = v.doctrine; m.built = 0; m.done = false;
    const cells = ic.cells.slice().sort((a, b) => b.y - a.y || Math.abs(a.x - ic.w / 2) - Math.abs(b.x - ic.w / 2));
    m.blocks = cells.map((c) => ({ x: v.site.x + (c.x - (ic.w - 1) / 2) * B, y: y0 + (ic.h - 1 - c.y) * B, z: v.site.z - 1.5, ink: c.ink, r: this.R() }));
    m.total = cells.length;
  }

  // After the riot the angry stop believing altogether. The rest wonder.
  apostasy(v) {
    let count = 0;
    for (let i = 0; i < this.n; i++) if (this.vil[i] === v.id) {
      const k = this.anger[i] > 0.3 ? 0.05 : 0.9; for (const c of this.c) c[i] *= k;
      if (this.anger[i] > 0.3) { this.creed[i] = 255; this.aware[i] *= 0.1; this.fear[i] *= 0.3; this.lapsed[i] = this.time + DAY * (0.9 + this.R() * 1.3); this.prophet[i] = 0; count++; }
      this.anger[i] *= 0.35;
    }
    v.doctrine = -1; v.assembly = 0; this.emit('apostasy', { v: v.id, count });
  }

  // Nothing of yours to pull down yet? Then they make one out of straw, and burn that.
  effigy(v, k) {
    const ic = ICONS[k], B = 0.62, y0 = this.w.height(v.site.x, v.site.z) + 2.1;
    return { creed: k, blocks: ic.cells.slice().sort((a, b) => b.y - a.y).map((c) => ({ x: v.site.x + (c.x - (ic.w - 1) / 2) * B, y: y0 + (ic.h - 1 - c.y) * B, z: v.site.z + 1.2, ink: c.ink, r: this.R() })) };
  }

  topple(v, why) {
    const m = v.mon;
    this.emit('topple', { v: v.id, count: m.built, why });
    m.built = 0; m.done = false; m.fall = 9;
  }

  // Dusk: whoever shares the village creed walks out and stands in the shape of what they saw.
  assemble(v) {
    if (v.doctrine < 0 || v.riot > 0) return;
    const ic = ICONS[v.doctrine], cell = Math.min(1.9, (v.r * 1.74) / (ic.h * 1.25));
    const who = [];
    for (let i = 0; i < this.n; i++) if (this.vil[i] === v.id && this.creed[i] === v.doctrine && !this.hidden[i] && this.busy(i) && !(this.prophet[i])) who.push(i);
    if (who.length < 60) return;
    const cx = v.x, cz = v.z + 2.5, slots = [];
    const sub = [[-0.25, -0.25], [0.25, 0.25], [0.25, -0.25], [-0.25, 0.25]];
    sub.forEach(([a, b], pass) => { for (const c of ic.cells) slots.push({ x: cx + (c.x - (ic.w - 1) / 2 + a) * cell, z: cz + (c.y - (ic.h - 1) / 2 + b) * cell * 1.25, ink: c.ink, o: (c.ink ? 0 : 10) + pass + this.R() }); });
    slots.sort((a, b) => a.o - b.o);
    const used = slots.slice(0, who.length);
    const bucket = (list, fx, fz) => { list.sort((a, b) => fx(a) - fx(b)); const m = Math.ceil(Math.sqrt(list.length)); const out = []; for (let k = 0; k < list.length; k += m) out.push(...list.slice(k, k + m).sort((a, b) => fz(a) - fz(b))); return out; };
    for (let k = who.length - 1; k > 0; k--) { const j = (this.R() * (k + 1)) | 0; [who[k], who[j]] = [who[j], who[k]]; }
    const spare = who.splice(used.length);
    const A = bucket(who, (i) => this.x[i], (i) => this.z[i]), B = bucket(used, (s) => s.x, (s) => s.z);
    A.forEach((i, k) => { this.slot[i] = k; this.ink[i] = B[k].ink; this.go(i, B[k].x, B[k].z, S.SLOT, 40); });
    spare.forEach((i, k) => { const a = (k / spare.length) * 6.28, r = v.r + 0.5 + this.R() * 3; this.slot[i] = 9999; this.ink[i] = 0; this.go(i, v.x + Math.cos(a) * r, v.z + Math.sin(a) * r, S.SLOT, 40); });
    v.assembly = 0.01; v.formed = used.length;
    // And the others, over there, in the shape of the truth.
    v.sect.formed = 0;
    if (v.sect.creed >= 0) {
      const sc = ICONS[v.sect.creed], them = []; for (let i = 0; i < this.n; i++) if (this.vil[i] === v.id && this.creed[i] === v.sect.creed && !this.hidden[i] && this.busy(i) && !this.prophet[i]) them.push(i);
      const sl = sc.cells.map((c) => ({ x: v.ground.x + (c.x - (sc.w - 1) / 2) * 0.82, z: v.ground.z + (c.y - (sc.h - 1) / 2) * 0.88, ink: c.ink, o: (c.ink ? 0 : 10) + this.R() })).sort((a, b) => a.o - b.o).slice(0, them.length);
      const X = bucket(them.slice(0, sl.length), (i) => this.x[i], (i) => this.z[i]), Y = bucket(sl, (s) => s.x, (s) => s.z);
      X.forEach((i, k) => { this.slot[i] = 5000 + k; this.ink[i] = Y[k].ink; this.go(i, Y[k].x, Y[k].z, S.SLOT, 40); }); v.sect.formed = X.length;
    }
    this.emit('assembly', { v: v.id, creed: v.doctrine, count: used.length, rite: v.rite });
  }

  // ---- who is this?
  name(i) {
    let s = this.nameSeed[i];
    const pick = (a) => { const r = a[s % a.length]; s = Math.floor(s / a.length); return r; };
    return pick(['Ma', 'Do', 'Il', 'Sa', 'Be', 'Tor', 'Wen', 'Os', 'Ha', 'Li', 'Ro', 'Ed', 'Fen', 'Gri', 'Pe', 'Una', 'Hob', 'Jo', 'Nel', 'Ko']) + pick(['ren', 'v', 'sa', 'ric', 'la', 'mo', 'by', 'ta', 'wyn', 'da', 'k', 'lin', 'th', 'nna', 'bo', 'ra']);
  }
  describe(i) {
    const nm = this.name(i), v = this.v[this.vil[i]].name, a = Math.floor(this.age[i]), k = this.kin[i], kid = this.job[i] === 5;
    const who = `${nm} of ${v}, ${a}, ${JOBS[this.job[i]]}`;
    if (this.god.held === i) return { who, kin: k !== i ? `Shares a house with ${this.name(k)}` : '', believe: 'Is in your hand', heart: this.love[i] > 0.4 ? 'Trusts you' : 'Would like to be put down' };
    const from = this.memFrom[i];
    const place = PLACES[this.memPlace[i]];
    const src = from >= 0 ? `${this.name(from)} says ` : '';
    const T = {
      [EV.SAW]: `${src ? src + 'there is' : 'Has seen'} something in the sky ${place}`,
      [EV.STRIKE]: `${src || 'Saw '}you ${src ? 'struck' : 'strike'} ${place}`,
      [EV.AWE]: `${src || 'Watched '}a beautiful light ${src ? 'fell' : 'fall'} far away`,
      [EV.GIFT]: `${src || 'Was there when '}bread fell ${place}`,
      [EV.LIFT]: this.prophet[i] ? 'You held them. Nobody will hear the end of it' : `${src || 'Saw '}you lift${src ? 'ed' : ''} someone ${place}`,
      [EV.DROP]: `${src || 'Saw '}you ${src ? 'dropped' : 'drop'} someone ${place}`,
      [EV.SILENCE]: `${src || 'Waited while '}you said nothing ${place}`,
    };
    const believe = this.memType[i] === 255 ? (this.creed[i] === 255 ? 'Has never heard of you' : 'Believes, but cannot say why') : T[this.memType[i]];
    const kc = this.creed[k], mc = this.creed[i];
    const odd = k !== i && kc !== 255 && mc !== 255 && kc !== mc;
    const heart = this.lapsed[i] > this.time ? 'Has stopped believing in you' : this.bent[i] === 3 && this.anger[i] < 0.45 ? 'Is sure there is an explanation' : this.anger[i] > 0.45 ? 'Hates you' : this.fear[i] > 0.45 && this.fear[i] > this.love[i] ? 'Afraid of you' : this.love[i] > 0.45 ? 'Loves you' : this.creed[i] !== 255 ? 'Not sure about you' : '';
    return { who, kin: k !== i ? `${kid ? 'Lives with' : 'Shares a house with'} ${this.name(k)}${odd ? ', who is wrong about you' : ''}` : '', believe, heart };
  }
  epithet(v) {
    const mood = v.anger > 0.2 ? 3 : v.fear > v.love + 0.06 ? 1 : v.love > v.fear + 0.1 ? 0 : 2;
    return [
      ['the Bright Point', 'the Point That Falls', 'the Pointer', 'the Murderer'],
      ['the Open Hand', 'the Hand That Takes', 'the Hand', 'the Thief'],
      ['the Patient One', 'the One Who Watches', 'the One Who Waits', 'the Absent'],
    ][v.doctrine]?.[mood] ?? 'nothing yet';
  }
}
