// Every heritable number is stored in 0..1. The body is a pure function of these.
const TUNE = globalThis.TUNE || {};
export const G = {
  size: 0, leg: 1, thick: 2, pairs: 3, neck: 4, elong: 5, girth: 6, tail: 7,
  fin: 8, fur: 9, sail: 10, armor: 11, gill: 12, carn: 13, head: 14,
  hue: 15, light: 16, patScale: 17, patType: 18, patContrast: 19, hue2: 20,
  aqua: 21, alt: 22, social: 23, clutch: 24, bold: 25,
};
export const GENES = 26;
export const NAMES = Object.keys(G);
// Colour genes have no effect on survival: they drift, and act as a visible marker of kinship.
export const NEUTRAL = [G.hue, G.light, G.patScale, G.patType, G.patContrast, G.hue2];
const neutral = new Set(NEUTRAL);
// Genes that count when deciding whether two animals are still the same kind.
export const KIND = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];

export function rng(seed) {
  let a = seed >>> 0;
  const r = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(6.283185307 * r());
  return r;
}

const reflect = (v) => { v = Math.abs(v); return v > 1 ? Math.max(0, 2 - v) : v; };

export function founder(r) {
  const g = new Float32Array(GENES);
  for (let i = 0; i < GENES; i++) g[i] = r();
  g[G.size] = 0.18 + 0.5 * r();
  g[G.leg] = 0.12 + 0.6 * r();
  g[G.pairs] = r() < 0.7 ? 0.26 + 0.22 * r() : r();
  g[G.thick] = 0.3 + 0.45 * r();
  g[G.neck] = 0.05 + 0.7 * r();
  g[G.fin] = 0.4 * r() * r();
  g[G.fur] = 0.5 * r();
  g[G.sail] = r() < 0.35 ? 0.5 * r() : 0.12 * r();
  g[G.armor] = r() < 0.35 ? 0.6 * r() : 0.12 * r();
  g[G.gill] = 0.25 * r() * r();
  g[G.carn] = 0.35 * r() * r();
  return g;
}

export function breed(mom, dad, r, rate = 1) {
  const g = new Float32Array(GENES);
  for (let i = 0; i < GENES; i++) {
    let v = dad && r() < 0.5 ? dad[i] : mom[i];
    if (rate > 0) {
      v += r.gauss() * (TUNE.mu ?? 0.065) * rate * (neutral.has(i) ? 0.55 : 1);
      if (r() < (TUNE.jump ?? 0.035) * rate) v += r.gauss() * 0.2;
    }
    g[i] = i === G.hue || i === G.hue2 ? v - Math.floor(v) : reflect(v);
  }
  return g;
}

export function distance(a, b) {
  let s = 0;
  for (const i of KIND) { const d = a[i] - b[i]; s += d * d; }
  return Math.sqrt(s);
}

const lerp = (a, b, t) => a + (b - a) * t;

// Genes -> adult body. Trade-offs live here and in world.js; nothing scores a body directly.
export function phenotype(g) {
  const s = 0.56 * 2 ** (g[G.size] * 1.9);
  const p = { s };
  p.half = s * lerp(0.55, 1.25, g[G.elong]);
  p.rad = s * lerp(0.26, 0.56, g[G.girth]);
  p.leg = s * lerp(0.5, 4.2, g[G.leg] ** 1.7) * (1 - 0.6 * g[G.fin] ** 1.4);  // a limb that becomes a flipper is a shorter leg
  p.legR = s * lerp(0.05, 0.2, g[G.thick]);
  p.pairs = 1 + Math.min(3, Math.floor(g[G.pairs] * 4));
  p.neck = s * lerp(0.15, 3.4, g[G.neck] ** 1.6);
  p.tail = s * lerp(0.2, 2.4, g[G.tail]);
  p.fin = g[G.fin]; p.fur = g[G.fur]; p.sail = g[G.sail]; p.armor = g[G.armor];
  p.gill = g[G.gill]; p.carn = g[G.carn]; p.head = lerp(0.75, 1.35, g[G.head]);
  const trunk = Math.PI * p.rad * p.rad * 2 * p.half;
  const legs = 2 * p.pairs * Math.PI * p.legR * p.legR * p.leg * 0.8;
  const neck = Math.PI * (p.rad * 0.42) ** 2 * p.neck;
  const tail = Math.PI * (p.rad * 0.34) ** 2 * p.tail;
  p.mass = trunk + legs + neck + tail + 0.12 * s ** 3 * p.head ** 3 + 0.35 * p.armor * trunk;
  p.mass *= 3.5;                                             // lengths are drawn at 0.66 of the scale the energetics were tuned at
  p.reach = p.leg + p.rad + p.neck * 0.95 + s * 0.25;      // how high the mouth gets
  p.dip = p.neck * 1.05 + s * 0.45;                         // how far down it gets
  p.air = p.leg + p.rad * 1.4 + p.neck * 0.85 + s * 0.2;    // depth at which the nose goes under
  // Legs fail by crushing (load / area) and by buckling (slenderness).
  const slender = p.leg / (p.legR * 30);
  p.load = p.mass / (2 * p.pairs * Math.PI * p.legR * p.legR) * (1 + slender * slender) * (TUNE.ld ?? 0.0457);
  const balance = p.pairs === 1 ? lerp(0.62, 1.06, Math.min(1, p.tail / (0.5 * p.neck + 0.9 * s))) : 1;
  p.walk = 2.0 * Math.sqrt(p.leg + 0.15 * s) * balance * (1 - 0.6 * p.fin) * (1 - 0.3 * p.armor) * (1 - 0.05 * (p.pairs - 1));
  p.swim = (0.35 + 3.1 * p.fin * (0.45 + 0.55 * g[G.tail]) * (0.7 + 0.5 * g[G.elong])) * (s * 1.4) ** 0.35 / (1 + 0.42 * p.leg / s);
  p.afloat = Math.min(1, p.fin * 1.25 + 0.22 * g[G.girth]);  // 1 = never tires in water
  p.airLung = 1 - Math.max(0, p.gill - 0.35) * 1.5;          // gills dry out on land
  p.waterLung = Math.min(1, Math.max(0, p.gill - 0.2) * 1.7);
  // Temperature the body is comfortable at. Fur, bulk and fat warm; a sail cools.
  p.topt = 27 - 40 * p.fur - 6.5 * Math.log2(s * 1.52) - 9 * g[G.girth] + 30 * p.sail;
  p.basal = 0.075 * p.mass ** (TUNE.me ?? 0.75) * (1 + 0.14 * p.fin + 0.1 * p.fur + 0.2 * p.sail + 0.25 * p.armor + 0.12 * p.gill + 0.2 * (p.head - 0.75));
  p.bite = (TUNE.bi ?? 0.9) * p.mass ** (TUNE.be ?? 0.86) * (0.72 + 0.4 * p.head);
  p.store = 2.0 * p.mass * (0.55 + 0.9 * g[G.girth]);
  p.plant = 1 - p.carn ** 1.7;
  p.meat = Math.min(1, 1.35 * p.carn);
  p.life = 34 * p.mass ** 0.12;
  p.mature = 6 * p.mass ** 0.12;
  p.brood = 1 + Math.floor(g[G.clutch] * 3.999);
  return p;
}
