// The rules of the story, apart from anything that is drawn, so that they can be played thousands of times without a screen
// (test/survival.mjs). They decide who is introduced, what is invited, how far one pull reaches and when the story is told.
// They never look ahead, and they never touch an animal.
import { REST, LIMITS } from './sim/world.js';
export const RULES = { night: 9, span: 22, auto: 6, least: 25, most: 60, first: 0.4, share: 0.85, firstDay: 1, perDay: 2, relief: true, easeDay: 1, dawn: 0.5, detent: true, vary: true };
export const KINDS = ['sun', 'sea', 'moon', 'tree'], DIAL = { sun: 'temp', sea: 'sea', moon: 'gravity', tree: 'canopy' };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// A family is everyone who shares an ancestor with this animal, going back up to eight generations but stopping before that
// would take in more than `most` animals, unless it would then be smaller than `least`.
export function kindred(world, c, R = RULES) {
  const mine = world.ancestry(c.id).slice(0, 9).map((r) => r.id), n = new Array(mine.length).fill(0), at = new Map();
  for (const o of world.all) { let k = 99; for (const r of world.ancestry(o.id)) { const i = mine.indexOf(r.id); if (i >= 0) { k = i; break; } } at.set(o, k); for (let i = k; i < n.length; i++) n[i]++; }
  let back = 0; while (back + 1 < n.length && (n[back + 1] <= R.most || n[back] < R.least)) back++; return world.all.filter((o) => o === c || at.get(o) <= back);
}
// Who looks up first: a good face in a clear spot, from a family that is not tiny today. Nothing about its chances is used.
export function choose(world, x0 = 1, R = RULES, loose = false) {
  const h = (x, z) => world.terrain.at(x, z), L = []; for (const c of world.all) { const p = c.p; if (c.grow < (loose ? 0.6 : 0.95) || (!loose && (c.z < -12 || c.mode === 'swim' || h(c.x, c.z) < 0.4 || p.carn > 0.38 || Math.abs(c.x) > 44))) continue; const size = kindred(world, c, R).length;
    let s = c.z * 0.25 - Math.abs(c.x - x0) * 0.05 + Math.min(1.5, p.neck) + p.head * 2 - Math.abs(p.s - 1.1) * 2 - c.age / p.life * 6 + c.energy / (p.store * c.grow) * 3 - Math.min(1, c.speed) * 1.5 - Math.abs(h(c.x + 7, 0) - h(c.x - 7, 0)) * 0.5 + Math.min(20, size) * 0.2;
    for (const o of world.all) if (o !== c && o.z > c.z - 1.5 && o.x > c.x - 2.5 - o.p.half - o.p.neck && o.x < c.x + 3.5 + o.p.half + o.p.neck) s -= 2.2 * o.grow; for (const t of world.trees) if (t.z > c.z - 0.8 && Math.abs(t.x - c.x - 0.5) < 2.2) s -= 2; L.push({ c, s, size }); }
  // Nobody from a large enough family stands in a good spot: a worse spot is better than a tiny family.
  if (!loose && !L.some((e) => e.size >= R.least)) return choose(world, x0, R, true); if (!L.length) return world.all[0] || null; const fit = L.filter((e) => e.size >= R.least && e.size <= R.most), big = fit.length ? fit : L.filter((e) => e.size >= R.least), top = Math.max(...L.map((e) => e.size)), from = big.length ? big : L.filter((e) => e.size === top); return from.sort((a, b) => b.s - a.s)[0].c;
}
// The story opens after 1800 steps of the world's own past, or later if there is no family of at least `least` to meet yet.
// It asks what is there now, never what will happen.
export const ready = (world, n, R = RULES) => n >= 1800 && (n >= 9000 || !R.least || (n % 100 === 0 && world.all.length >= R.least && kindred(world, choose(world, 1, R), R).length >= R.least));
// Where one pull can take a dial. Away from its resting place it covers at most `share` of the way to the end (`first` for
// the very first pull), so the ends take more than one; back towards rest it goes all the way, and stops there.
export function pull(key, from, to, first = false, R = RULES) {
  const rest = REST[key], [lo, hi] = LIMITS[key]; if (R.detent && Math.abs(from - rest) > 1e-3 && (from - rest) * (to - rest) < 0) to = rest;
  if (Math.abs(to - rest) > Math.abs(from - rest)) { const most = (first ? R.first : R.share) * (to > rest ? hi - rest : rest - lo); to = clamp(to, from - most, from + most); } return clamp(to, lo, hi);
}
export const strain = (world, k) => { const key = DIAL[k], d = world.goal[key] - REST[key]; return Math.abs(d) / (d > 0 ? LIMITS[key][1] - REST[key] : REST[key] - LIMITS[key][0]); };
// In trouble: fewer than half of what the family was when the last night fell, or fewer than eight. Both are on the screen.
export const failing = (f) => !f.gone && f.kin < Math.max(8, (f.dusk ?? f.size) * 0.5);
// A night in which half the family is lost breaks off: time stands still, and day returns early. The dead stay dead; it only
// means that nobody loses a whole family without having had the chance to do something about it.
export const broken = (f, R = RULES) => !!R.dawn && !f.gone && f.dusk >= 10 && f.kin < f.dusk * R.dawn;
// What the world suggests next: { kind, ease }, or null for "let time pass".
export function invite({ world, fam, used, today, seen = () => true, R = RULES }) {
  if (R.relief && fam && failing(fam)) { const k = KINDS.filter((k) => strain(world, k) > 0.12 && seen(k)).sort((a, b) => strain(world, b) - strain(world, a))[0]; if (k && today < R.easeDay) return { kind: k, ease: true }; if (used.size) return null; }
  if (today >= (used.size - today > 0 ? R.perDay : R.firstDay) || used.size >= 4) return null; const o = R.vary ? KINDS.map((k, i) => KINDS[(i + (world.seed * 7 + 3) % 4) % 4]) : KINDS; const k = o.find((k) => !used.has(k) && seen(k)); return k ? { kind: k, ease: false } : null;
}
