import { G, GENES, rng, founder, breed, distance, phenotype } from './genome.js';
import { Terrain, X_MIN, X_MAX, Z_MIN, Z_MAX } from './terrain.js';

const TUNE = globalThis.TUNE || {};
export const DT = 0.1;
export const CELL = 2, CX = 64, CZ = 10;
const BX = 32, BZ = 5;
export const REST = { sea: 0, temp: 15, canopy: 3.6, gravity: 1 };
export const LIMITS = { sea: [-5, 9], temp: [-4, 37], canopy: [1.6, 8], gravity: [0.25, 2.2] };
export const MAX_POP = TUNE.cap ?? 220;          // safety cap; food normally keeps numbers well below it
const FODDER = TUNE.fd ?? 36;            // energy in one unit of forage
const TISSUE = TUNE.ti ?? 1.5;                  // energy to build one unit of body; a carcass gives back less than this
const KIN = 0.62;                    // genetic distance beyond which two animals no longer interbreed
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class World {
  constructor({ seed = 1, kinds = 12, perKind = 6, heredity = true, trees = 30 } = {}) {
    this.seed = seed;
    this.r = rng(seed * 7919 + 17);
    this.heredity = heredity;        // false = control experiment: see reproduce()
    this.pool = [];
    this.terrain = new Terrain(seed);
    this.env = { ...REST };          // what the world is now
    this.goal = { ...REST };         // where the player has pulled it
    this.fertility = TUNE.f ?? 0.002;          // regrowth rate, the main limit on numbers
    this.ash = 0;                    // 1 right after an impact, decays: darkness and cold
    this.t = 0; this.tick = 0; this.nextId = 1;
    this.all = []; this.carcasses = []; this.records = new Map(); this.events = [];
    this.births = 0; this.deaths = 0; this.causes = {};
    this.lines = []; this.haste = 1; // >1 while a hand is on the world
    this.food = new Float32Array(CX * CZ).fill(0.12);
    this.cap = new Float32Array(CX * CZ); this.depth = new Float32Array(CX * CZ);
    this.trees = [];
    for (let i = 0, tries = 0; i < trees && tries < 4000; tries++) {
      const x = X_MIN + 3 + this.r() * (X_MAX - X_MIN - 6), z = Z_MIN + 1 + this.r() * (Z_MAX - Z_MIN - 6.5);
      if (this.terrain.at(x, z) < 0.35 || this.trees.some((t) => (t.x - x) ** 2 + (t.z - z) ** 2 < 11)) continue;
      const f = this.r();
      this.trees.push({ x, z, k: 0.55 + 0.8 * f * f + 0.15 * this.r(), food: 1, tier: new Float32Array(4).fill(0.35), alive: 1, seed: this.r(), h: 0 });
      i++;
    }
    this.surface();
    for (let k = 0; k < kinds; k++) {
      let g, tries = 0;
      do { g = founder(this.r); if (k % 5 === 2) { g[G.carn] = 0.55 + 0.3 * this.r(); g[G.size] = 0.3 + 0.3 * this.r(); } } while (++tries < 200 && !this.viable(phenotype(g)));
      g[G.hue] = (k / kinds + 0.06 * this.r()) % 1;
      this.lines.push({ id: k, genes: g, alive: 0, ended: 0, gen: 0 });
      let x, z, t2 = 0;
      do { x = X_MIN + 4 + (X_MAX - X_MIN - 8) * (((k * 5) % kinds) + this.r()) / kinds + (t2 > 60 ? (this.r() - 0.5) * 60 : 0); z = Z_MIN + 4 + this.r() * (Z_MAX - Z_MIN - 7); } while (++t2 < 200 && this.terrain.at(x, z) < 0.3);
      for (let i = 0; i < (k % 5 === 2 ? perKind * 0.6 : perKind); i++) {
        const c = this.spawn(breed(g, null, this.r, 0.8), null, null, k, clamp(x + this.r.gauss() * 7, X_MIN + 1, X_MAX - 1), clamp(z + this.r.gauss() * 4, Z_MIN + 1, Z_MAX - 1));
        c.age = c.p.mature * (0.7 + 1.6 * this.r()); c.grow = 1; c.energy = c.p.store * 0.6;
      }
    }
  }

  viable(p) { return p.load < 0.95 && p.walk > 0.8 && Math.abs(p.topt - REST.temp) < 13 && p.airLung > 0.95; }

  spawn(genes, mom, up, line, x, z) {
    const p = phenotype(genes);
    const c = {
      id: this.nextId++, genes, p, line, x, z, y: this.terrain.at(x, z), dir: this.r() * 6.283, vx: 0, vz: 0, speed: 0,
      gen: mom ? mom.gen + 1 : 0, momId: mom ? mom.id : 0, upId: up ? up.id : 0, born: this.t, age: 0, grow: 0.34,
      energy: p.store * 0.3, health: 1, breath: 1, tired: 0, kids: 0, mark: up ? up.mark : 0, wait: p.mature * 0.3 * this.r(),
      mode: 'walk', tx: x, tz: z, act: 'roam', prey: null, tree: null, think: this.r() * 0.6, eating: 0, fear: 0, alive: true, eatY: 0, depth: 0,
    };
    this.all.push(c);
    this.records.set(c.id, { id: c.id, up: c.upId, genes, gen: c.gen, line, born: this.t, died: 0, x, z, refs: 1, cause: '' });
    if (up) { const u = this.records.get(up.id); if (u) u.refs++; }
    this.births++;
    if (!this.heredity) { this.pool.push(genes); if (this.pool.length > 200) this.pool.shift(); }
    return c;
  }

  // Ancestors stay on record only while somebody alive descends from them (or somebody asked to keep them).
  release(id) {
    while (id) {
      const rec = this.records.get(id);
      if (!rec || --rec.refs > 0) return;
      this.records.delete(id);
      id = rec.up;
    }
  }
  ancestry(id) {
    const out = [];
    while (id) { const rec = this.records.get(id); if (!rec) break; out.push(rec); id = rec.up; }
    return out;
  }

  surface() {
    const { sea, temp, canopy } = this.env;
    // Tall forests shade the ground: the food moves upwards rather than simply growing.
    const shade = 1 - 0.78 * clamp((canopy - 3) / 6, 0, 1);
    const warm = Math.exp(-(((temp - 19) / 19) ** 2)), light = 1 - 0.85 * this.ash;
    this.growth = this.fertility *  (0.6 + 0.4 * warm) * light;
    for (let j = 0; j < CZ; j++) for (let i = 0; i < CX; i++) {
      const h = this.terrain.at(X_MIN + (i + 0.5) * CELL, Z_MIN + (j + 0.5) * CELL), d = sea - h, k = j * CX + i;
      this.depth[k] = d;
      this.cap[k] = d > 0 ? 0.95 * clamp(1.25 - d / 9, 0.06, 1) * clamp(d * 3, 0.2, 1)
        : clamp(1.05 - Math.max(0, h - sea - 6) * 0.09, 0.12, 1) * shade * (0.65 + 0.35 * warm);
    }
    for (const t of this.trees) {
      t.y = this.terrain.at(t.x, t.z);
      t.drowned = sea - t.y > 1.3;
      t.h = Math.max(0.9, canopy * t.k);
    }
  }

  temperatureAt(y, depth, x = 0) {
    // The valley has a warm end and a cold end, so a changing climate can be walked away from as well as adapted to.
    const air = this.env.temp + x * (TUNE.gx ?? 0.11) - 14 * this.ash - 0.5 * Math.max(0, y - this.env.sea);
    return depth > 0.4 ? air + (13 - air) * 0.45 * Math.min(1, depth / 3) : air;
  }

  impact(x, z) {
    this.terrain.crater(x, z, 7.5);
    this.ash = 1;
    for (const c of [...this.all]) { if (Math.hypot(c.x - x, c.z - z) < 13) this.kill(c, 'impact'); }
    for (const t of this.trees) if (Math.hypot(t.x - x, t.z - z) < 14) { t.alive = 0; t.food = 0; t.tier.fill(0); }
    for (let k = 0; k < this.food.length; k++) {
      const cx = X_MIN + ((k % CX) + 0.5) * CELL, cz = Z_MIN + ((k / CX | 0) + 0.5) * CELL;
      if (Math.hypot(cx - x, cz - z) < 13) this.food[k] = 0;
    }
    this.surface();
    this.events.push({ type: 'impact', x, z, t: this.t });
  }

  step() {
    const r = this.r, env = this.env;
    this.t += DT; this.tick++;
    const rate = this.haste, move = (k, v) => { env[k] += clamp(this.goal[k] - env[k], -v * rate, v * rate); };
    move('sea', 0.09); move('temp', TUNE.tr ?? 0.12); move('canopy', 0.045); move('gravity', 0.012);
    this.ash *= 0.9975; if (this.ash < 0.004) this.ash = 0;
    if (this.tick % 5 === 0) {
      this.surface();
      const f = this.food, g = this.growth * DT * 5;
      for (let k = 0; k < f.length; k++) { const cap = this.cap[k]; f[k] = f[k] > cap ? f[k] - 0.05 * (f[k] - cap) : f[k] + g * (cap - f[k]); }
      const tall = clamp(env.canopy / 3.6, 0.5, 2.4);
      for (const t of this.trees) {
        if (t.drowned) t.alive = Math.max(0, t.alive - 0.012 * 5 * DT * 4);
        else t.alive = Math.min(1, t.alive + 0.012 * 5 * DT);
        for (let k = 0; k < 4; k++) t.tier[k] = clamp(t.tier[k] + g * 1.2 * tall * (1 - t.tier[k]) * t.alive, 0, t.alive);
        t.food = (t.tier[0] + t.tier[1] + t.tier[2] + t.tier[3]) / 4;
      }
    }
    for (let i = this.carcasses.length - 1; i >= 0; i--) { const c = this.carcasses[i]; c.meat -= DT * 0.012 * c.full; if (c.meat <= 0) this.carcasses.splice(i, 1); }
    const list = this.all;
    this.index();
    for (let i = 0; i < list.length; i++) if (list[i].alive) this.live(list[i], r);
    if (list.some((c) => !c.alive)) this.all = list.filter((c) => c.alive);
    if (this.tick % 10 === 0) this.census();
  }

  // Buckets of 4 x 4 units for neighbour queries.
  index() {
    const b = this.buckets ||= Array.from({ length: BX * BZ }, () => []);
    for (const l of b) l.length = 0;
    for (const c of this.all) b[((c.z - Z_MIN) >> 2) * BX + ((c.x - X_MIN) >> 2)].push(c);
  }

  // How many animals already stand around a point: food there will be shared.
  company(x, z) { return this.buckets[((z - Z_MIN) >> 2) * BX + ((x - X_MIN) >> 2)]?.length || 0; }

  census() {
    for (const l of this.lines) l.now = 0;
    for (const c of this.all) { const l = this.lines[c.line]; l.now++; if (c.gen > l.gen) l.gen = c.gen; }
    for (const l of this.lines) {
      if (!l.now && !l.ended) { l.ended = this.t; this.events.push({ type: 'ended', line: l.id, gen: l.gen, t: this.t }); }
      l.alive = l.now;
    }
  }

  kill(c, cause) {
    if (!c.alive) return;
    c.alive = false; c.cause = cause; this.deaths++;
    this.causes[cause] = (this.causes[cause] || 0) + 1;
    const rec = this.records.get(c.id);
    if (rec) { rec.died = this.t; rec.x = c.x; rec.z = c.z; rec.cause = cause; rec.dir = c.dir; rec.grow = c.grow; }
    const meat = 0.8 * (c.p.mass * c.grow + c.energy / TISSUE);
    if (cause !== 'hunted' && cause !== 'impact') this.carcasses.push({ x: c.x, z: c.z, meat, full: meat, line: c.line });
    this.events.push({ type: 'death', c, cause, t: this.t });
    this.release(c.id);
  }

  sense(c, r) {
    const p = c.p, g = c.genes, env = this.env, grow = c.grow;
    let best = 0, act = 'roam', tx = c.x, tz = c.z, tree = null, prey = null;
    const reach = p.reach * grow, dip = p.dip * grow, air = p.air * grow, hunger = 1.15 - c.energy / (p.store * grow);
    const speed = c.maxSpeed || p.walk;
    c.fear = Math.max(0, c.fear - 0.25);

    // Threats first: anything that eats meat, is big enough, and is not kin.
    let near = null, nd = (TUNE.al ?? 2) + (TUNE.am ?? 3) * (1 - g[G.bold]);
    for (const o of this.all) {
      if (o === c || o.p.carn < 0.38 || o.p.mass * o.grow < p.mass * grow * 0.55) continue;
      const d = Math.hypot(o.x - c.x, o.z - c.z);
      if (d < nd && distance(o.genes, g) > KIN) { near = o; nd = d; }
    }
    if (near && near.act === 'hunt' && (near.prey === c || nd < 3)) {
      const d = nd || 1; c.fear = 1;
      this.head(c, c.x + (c.x - near.x) / d * 9 + r.gauss() * 2, c.z + (c.z - near.z) / d * 9 + r.gauss() * 2, 'flee');
      return;
    }

    if (c.energy > p.store * grow * 0.93 && c.breath > 0.9 && c.tired < 0.1 && Math.abs(c.chill || 0) < 9 && r() < 0.8) { this.head(c, c.x, c.z, 'rest'); c.think = 1.5 + r(); return; }
    const wet = (d) => (d < air * 0.8 ? 1 : p.afloat + p.waterLung * 0.6);  // can it stay there?
    const like = (x, z, d, h) => Math.exp(-0.5 * Math.abs((d > 0.2 ? 1 : 0) - g[G.aqua])) * Math.exp(-0.12 * Math.abs((h - env.sea) - (g[G.alt] * 12 - 2)));
    if (p.plant > 0.12) for (let n = 0; n < 12; n++) {
      const a = r() * 6.283, keep = n === 0 && c.act === 'graze', span = n < 4 ? r() * 3 : r() * 13;
      const x = keep ? c.tx : c.x + Math.cos(a) * span, z = keep ? c.tz : c.z + Math.sin(a) * span, d = Math.hypot(x - c.x, z - c.z);
      if (x < X_MIN + 1 || x > X_MAX - 1 || z < Z_MIN + 1 || z > Z_MAX - 0.6) continue;
      const k = this.cellOf(x, z), w = this.depth[k];
      if (w > 0 && w > dip + 7 * p.afloat * p.fin + 9 * p.waterLung) continue;
      const stay = w > 0 ? wet(w) : p.airLung;
      const v = this.food[k] * p.plant * stay * like(x, z, w, env.sea - w) / (2 + d / speed) * (keep ? 1.6 : 1) / (1 + 0.45 * this.company(x, z));
      if (v > best) { best = v; act = 'graze'; tx = x; tz = z; }
    }
    if (p.plant > 0.12) for (const t of this.trees) {
      const d = Math.hypot(t.x - c.x, t.z - c.z);
      if (d > 20 || reach < t.h * 0.34 || env.sea - t.y > air) continue;
      // Leaves grow at four heights. Everybody shares the low ones; each extra bit of reach opens a level fewer can use.
      let k = -1, f = 0.08; for (let q = 0; q < 4; q++) if (reach >= t.h * (0.34 + 0.2 * q) && t.tier[q] > f) { f = t.tier[q]; k = q; }
      if (k < 0) continue;
      const v = 2.1 * f * p.plant * p.airLung * like(t.x, t.z, env.sea - t.y, t.y) / (2 + d / speed) * (t === c.tree ? 1.6 : 1) / (1 + 0.45 * this.company(t.x, t.z));
      if (v > best) { best = v; act = 'browse'; tx = t.x; tz = t.z; tree = t; c.tier = k; }
    }
    if (p.meat > 0.12) {
      for (const m of this.carcasses) {
        const d = Math.hypot(m.x - c.x, m.z - c.z);
        if (d > 22 || wet(env.sea - this.terrain.at(m.x, m.z)) < 0.4) continue;
        const v = 1.5 * p.meat * Math.min(1, m.meat / (p.bite * 4)) / (2 + d / speed);
        if (v > best) { best = v; act = 'scavenge'; tx = m.x; tz = m.z; prey = m; }
      }
      if (p.meat > 0.4 && hunger > 0.55) for (const o of this.all) {
        if (o === c || !o.alive) continue;
        const d = Math.hypot(o.x - c.x, o.z - c.z);
        if (d > 13 || (o.depth > air * 0.8 && p.afloat < 0.6)) continue; // no hunting out of one's depth
        const ratio = (o.p.mass * o.grow) / (p.mass * grow);
        if (ratio > (TUNE.rt ?? 1.6) || distance(o.genes, g) < KIN) continue;
        const v = 2.6 * p.meat * Math.min(1, ratio * 1.6) * (1 - 0.75 * o.p.armor) * wet(o.depth) * clamp(1.25 * speed / (o.maxSpeed || 1) - 0.35, 0.05, 1.4) / (2 + d / speed);
        if (v > best) { best = v; act = 'hunt'; tx = o.x; tz = o.z; prey = o; }
      }
    }
    if (best * hunger < 0.012) {
      // Nothing worth eating in sight: wander, leaning towards inherited habitat and away from discomfort.
      act = 'roam'; let bs = -9;
      for (let n = 0; n < 5; n++) {
        const a = c.dir + r.gauss() * 1.3, d = 5 + 11 * r(), x = clamp(c.x + Math.cos(a) * d, X_MIN + 1.5, X_MAX - 1.5), z = clamp(c.z + Math.sin(a) * d, Z_MIN + 1.5, Z_MAX - 0.8);
        const h = this.terrain.at(x, z), w = env.sea - h;
        const s = like(x, z, w, h) * (w > 0 ? wet(w) : p.airLung) - 0.02 * Math.abs(this.temperatureAt(h, w, x) - p.topt) + 0.2 * r();
        if (s > bs) { bs = s; tx = x; tz = z; }
      }
    }
    if (c.grow < 0.7 && c.mom && c.mom.alive && Math.hypot(c.mom.x - c.x, c.mom.z - c.z) > 5) { tx = c.mom.x + r.gauss(); tz = c.mom.z + r.gauss(); act = 'follow'; }
    if ((c.breath < 0.6 || c.tired > 0.55) && c.depth > 0) {
      let bh = -99;
      for (let n = 0; n < 12; n++) { const a = n / 12 * 6.283, d = 5 + 9 * r(), x = clamp(c.x + Math.cos(a) * d, X_MIN + 1, X_MAX - 1), z = clamp(c.z + Math.sin(a) * d, Z_MIN + 1, Z_MAX - 1), h = this.terrain.at(x, z); if (h > bh) { bh = h; tx = x; tz = z; } }
      act = 'escape';
    }
    this.head(c, tx, tz, act); c.tree = tree; c.prey = prey;
  }

  head(c, x, z, act) { c.tx = clamp(x, X_MIN + 0.8, X_MAX - 0.8); c.tz = clamp(z, Z_MIN + 0.8, Z_MAX - 0.5); if (act !== c.act) c.actT = this.t; c.act = act; }
  cellOf(x, z) { return clamp((z - Z_MIN) / CELL | 0, 0, CZ - 1) * CX + clamp((x - X_MIN) / CELL | 0, 0, CX - 1); }

  live(c, r) {
    const p = c.p, env = this.env, grow = c.grow, m = p.mass * grow;
    c.age += DT;
    // Growth is paid for: every unit of body costs energy, and a carcass never returns more than was put in.
    if (c.grow < 1 && c.energy > p.store * c.grow * 0.15) { const dg = Math.min(1 - c.grow, (DT / p.mature) * 0.8); c.grow += dg; c.energy -= dg * p.mass * TISSUE; }
    const ground = this.terrain.at(c.x, c.z), depth = Math.max(0, env.sea - ground), air = p.air * grow;
    c.depth = depth;

    // Weight: water carries whatever is submerged. Too much load on the legs slows, then breaks an animal.
    const sunk = clamp(depth / (p.reach * grow * 0.75 + 0.2), 0, 1);
    const load = p.load * grow ** 0.6 * env.gravity * (1 - 0.92 * sunk);
    const strain = Math.max(0, load - 0.8);
    const swimming = depth > air * 0.8;
    const walkV = p.walk * grow ** 0.4 * Math.sqrt(0.35 + 0.65 / env.gravity) / (1 + 3 * strain) * (1 - 0.55 * clamp(depth / air, 0, 1));
    const swimV = p.swim * grow ** 0.35;
    c.maxSpeed = Math.max(0.15, (swimming ? swimV : walkV) * (c.sprint ? 2.1 : 1));
    c.mode = swimming ? 'swim' : 'walk'; c.load = load;

    // Hunters stalk at walking pace, then sprint for a few moments. A failed sprint has to be slept off.
    c.wind = Math.min(1, (c.wind ?? 1) + DT * 0.12); c.sprint = false;
    if (c.act === 'hunt' && c.prey?.p && c.wind > (c.dash ? 0.04 : 0.6) && (c.prey.x - c.x) ** 2 + (c.prey.z - c.z) ** 2 < 36) { c.sprint = c.dash = true; c.wind -= DT * 0.42; } else c.dash = false;
    c.think -= DT;
    if (c.think <= 0) { this.sense(c, r); c.think = 0.9 + 0.6 * r(); }
    if (c.act === 'hunt' && c.prey) { if (!c.prey.alive) { c.think = 0; c.act = 'roam'; } else { c.tx = c.prey.x; c.tz = c.prey.z; } }

    // Movement.
    let dx = c.tx - c.x, dz = c.tz - c.z; const d = Math.hypot(dx, dz) || 1e-3;
    const near = c.act === 'browse' ? p.half * grow + 1.0 : c.act === 'hunt' ? 0.4 : 0.35 + p.half * grow * 0.7;
    const arrived = d < near;
    const urge = c.act === 'flee' || c.act === 'escape' ? 1 : c.act === 'hunt' ? 1 : 0.55;
    const want = arrived ? 0 : c.maxSpeed * urge;
    dx /= d; dz /= d;
    let crowd = 0;
    const bi = (c.x - X_MIN) >> 2, bj = (c.z - Z_MIN) >> 2;
    for (let j = Math.max(0, bj - 1); j <= bj + 1 && j < BZ; j++) for (let i = Math.max(0, bi - 1); i <= bi + 1 && i < BX; i++) for (const o of this.buckets[j * BX + i]) {
      if (o === c || !o.alive || o === c.prey || o.prey === c) continue; // personal space does not protect prey from its hunter
      const ox = c.x - o.x, oz = c.z - o.z, rr = (p.half * 0.78 + p.rad) * grow + (o.p.half * 0.78 + o.p.rad) * o.grow + (c.mom === o || o.mom === c ? 0.1 : 0.9), q2 = ox * ox + oz * oz;
      if (q2 < 5) crowd += Math.min(4, (o.p.mass * o.grow / m) ** (TUNE.cp ?? 1.2));
      if (q2 > rr * rr) continue;
      const q = Math.sqrt(q2) || 0.01, w = o.p.mass * o.grow / (o.p.mass * o.grow + m), push = (rr - q) * w * 0.22;
      c.x += ox / q * push; c.z += oz / q * push * 1.3;
    }
    const k = 1 - Math.exp(-DT * 3.2);
    c.vx += (dx * want - c.vx) * k; c.vz += (dz * want - c.vz) * k;
    c.speed = Math.hypot(c.vx, c.vz);
    c.x = clamp(c.x + c.vx * DT, X_MIN + 0.8, X_MAX - 0.8); c.z = clamp(c.z + c.vz * DT, Z_MIN + 0.8, Z_MAX - 0.5);
    const face = c.speed > 0.12 ? Math.atan2(c.vz, c.vx) : arrived && c.act !== 'roam' ? Math.atan2(dz, dx) : c.dir;
    let turn = face - c.dir; turn -= Math.round(turn / 6.283185) * 6.283185;
    c.dir += clamp(turn, -DT * 3.4, DT * 3.4);

    // Eating.
    c.eating = 0;
    if (arrived || (c.act === 'hunt' && c.prey?.p && d < p.half * grow + c.prey.p.half * c.prey.grow * 0.6 + 0.5)) {
      const bite = p.bite * grow ** 0.7 * DT * (1 - 0.7 * c.fear) / (1 + (TUNE.cr ?? 0.7) * crowd);
      if (c.act === 'graze') {
        const kc = this.cellOf(c.tx, c.tz), a = Math.min(bite / FODDER * 1.35 * this.food[kc] / (this.food[kc] + 0.35), this.food[kc] * 0.25);
        if (this.food[kc] < 0.09) c.think = 0;
        // Long legs without a long neck make grazing awkward.
        const stoop = depth > 0 ? 1 : clamp(p.dip / (p.leg + 0.2 * p.s), 0.35, 1);
        this.food[kc] -= a * stoop; c.energy += a * stoop * FODDER * p.plant; c.eating = 1; c.eatY = depth > 0 ? Math.max(ground, env.sea - air - p.dip) : ground;
      } else if (c.act === 'browse' && c.tree) {
        const t = c.tree, k = c.tier, f = t.tier[k], a = Math.min(bite / FODDER / 1.6 * 1.5 * f / (f + 0.3), f * 0.2);
        if (f < 0.08 || t.drowned) c.think = 0;
        t.tier[k] -= a; c.energy += a * FODDER * 1.6 * p.plant; c.eating = 2; c.eatY = t.y + t.h * (0.34 + 0.2 * k);
      } else if (c.act === 'scavenge' && c.prey) {
        const a = Math.min(bite * 1.5, c.prey.meat); c.prey.meat -= a; c.energy += a * TISSUE * (TUNE.mt ?? 1.2) * p.meat; c.eating = 1; c.eatY = ground;
        if (c.prey.meat <= 0) c.think = 0;
      } else if (c.act === 'hunt' && c.prey) {
        const o = c.prey, power = (p.meat * m ** 0.7 * (0.6 + 0.5 * p.head)) / (o.p.mass * o.grow) ** 0.7;
        o.health -= power * DT * (TUNE.kp ?? 3) * (1 - 0.85 * o.p.armor); o.fear = 1; c.eating = 1; c.eatY = ground + p.reach * 0.4;
        if (o.health <= 0) { const meat = 0.8 * (o.p.mass * o.grow + o.energy / TISSUE); this.kill(o, 'hunted'); const body = { x: o.x, z: o.z, meat, full: meat, line: o.line }; this.carcasses.push(body); c.prey = body; c.act = 'scavenge'; }
      }
    }

    // Young are fed by their mother, out of her own reserves.
    if (grow < 0.75 && c.mom && c.mom.alive && c.energy < p.store * grow * 0.6 && c.mom.energy > c.mom.p.store * 0.3 && (c.mom.x - c.x) ** 2 + (c.mom.z - c.z) ** 2 < (TUNE.nr ?? 144)) {
      const a = 0.3 * p.mass ** 0.75 * grow * DT; c.mom.energy -= a; c.energy += a * 0.9;
    }

    // Running costs: warmth, weight and motion.
    const T = this.temperatureAt(ground, depth, c.x), dT = T - p.topt, off = Math.max(0, Math.abs(dT) - 3);
    c.chill = dT;
    const ageing = 1 + Math.max(0, c.age / p.life - 0.75) * 1.5;
    c.energy -= DT * (p.basal * grow ** 0.75 * (1 + (off / (TUNE.tc ?? 24)) ** 2) * ageing + 0.024 * m ** 0.75 * c.speed * (swimming ? 0.45 + 0.8 * (1 - p.fin) : 0.45 + 0.75 * env.gravity * (1 - sunk) + 0.8 * p.fin));
    const full = p.store * grow; if (c.energy > full) c.energy = full;

    // Things that kill.
    let cause = '';
    if (swimming) {
      c.tired = Math.min(1.2, c.tired + DT * 0.16 * (1 - Math.min(1, p.afloat + p.waterLung)));
      const under = c.tired >= 1;
      c.breath = under ? c.breath - DT * 0.3 * (1 - p.waterLung) : Math.min(1, c.breath + DT * 0.4);
    } else { c.tired = Math.max(0, c.tired - DT * 0.12); if (p.airLung >= 0.98 || depth > 0.3) c.breath = Math.min(1, c.breath + DT * 0.4); else c.breath -= DT * 0.06 * (1 - p.airLung) * 2; }
    if (c.breath <= 0) { c.health -= DT * 0.5; cause = swimming ? 'drowned' : 'stranded'; }
    if (off > 20) { c.health -= DT * 0.008 * (off - 20); cause ||= dT < 0 ? 'froze' : 'overheated'; }
    if (load > 1.05) { c.health -= DT * 0.09 * (load - 1.05) * 2; cause ||= 'crushed'; }
    if (c.energy <= 0) { c.energy = 0; c.health -= DT * 0.22; cause ||= 'starved'; }
    if (!cause && c.health < 1) c.health = Math.min(1, c.health + DT * 0.035);
    if (c.age > p.life * (0.85 + 0.3 * ((c.id * 0.618) % 1))) { cause = 'old age'; c.health = 0; }
    if (c.health <= 0) { this.kill(c, cause || 'hunted'); return; }

    // Offspring: paid for out of the parent's own energy.
    c.wait -= DT;
    if (c.grow >= 1 && c.age > p.mature && c.wait <= 0 && c.energy > full * 0.68 && this.all.length < MAX_POP) this.reproduce(c, r);
  }

  reproduce(c, r) {
    const p = c.p; let mate = null, best = 1e9;
    for (const o of this.all) {
      if (o === c || o.grow < 1 || o.energy < o.p.store * 0.3) continue;
      const d = Math.hypot(o.x - c.x, o.z - c.z);
      if (d > 26 || distance(o.genes, c.genes) > KIN) continue;
      const s = d * (0.6 + 0.8 * r()); if (s < best) { best = s; mate = o; }
    }
    // Animals with nobody left to pair with can still bud off mutated copies, slowly.
    if (!mate && (c.alone = (c.alone || 0) + 1) < 3) { c.wait = p.mature * 0.3; return; }
    const spend = c.energy * 0.52; c.energy -= spend; c.kids += p.brood; c.wait = p.mature * (0.42 + 0.1 * p.brood);
    const up = mate && mate.mark && !c.mark ? mate : c;
    for (let i = 0; i < p.brood && this.all.length < MAX_POP; i++) {
      let genes = breed(c.genes, mate && mate.genes, r);
      // Control: same mutation and mixing, but parents are drawn from everyone recently born, whether or not they
      // survived or bred. Success then has no effect on what is inherited, which leaves only drift.
      if (!this.heredity) { const b = this.pool, any = () => b[(r() * b.length) | 0]; genes = breed(any(), any(), r); }
      const k = this.spawn(genes, c, up, c.line, clamp(c.x + r.gauss(), X_MIN + 1, X_MAX - 1), clamp(c.z + r.gauss(), Z_MIN + 1, Z_MAX - 0.6));
      const share = spend * 0.85 / p.brood;
      k.grow = clamp(share * 0.7 / (k.p.mass * TISSUE), 0.1, 0.6);
      k.energy = clamp(share - k.grow * k.p.mass * TISSUE, 0.02, k.p.store * k.grow); k.dir = c.dir; k.mom = c;
      this.events.push({ type: 'birth', c: k, t: this.t });
    }
  }

  mean(gene) { let s = 0; for (const c of this.all) s += c.genes[gene]; return s / (this.all.length || 1); }
}
export { G, GENES };
