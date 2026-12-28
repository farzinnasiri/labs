// Turns the layout into flat body slots: first every object, then every pre-cut fragment of every object.
import { X, Y, ZF } from './room.js'; import { HOOK } from './layout.js';
export function buildSlots(M, layout) {
  const slots = [], draw = [], flames = []; let lamp = 0; const HUNG = { painting1: 1, painting2: 1, oval: 1 };
  const rad = p => { let r = 0; for (let i = 0; i < p.length; i += 3) r = Math.max(r, Math.hypot(p[i], p[i + 1], p[i + 2])); return r; };
  layout.forEach((o, i) => { const p = M.props[o.p]; if (o.p === 'chandelier') lamp = i; for (const f of p.flames ?? []) flames.push({ i, f, a: 1, seed: Math.random() }); slots.push({ name: o.p, home: [o.x, o.y, o.z, ...o.q], mass: p.mass, mat: p.mat, hulls: p.hulls.map(h => h.p), cub: p.cub && p.size, ball: p.ball, r: Math.hypot(...p.size) / 2, R: Math.max(...p.hulls.map(h => rad(h.p)), p.size[1]) * 1.05, hung: !!HUNG[o.p] }); draw.push(p.g); });
  const NO = slots.length;
  layout.forEach((o, i) => { const p = M.props[o.p]; if (!p.frags.length) return; const s = slots[i]; s.frags = [slots.length, slots.length + p.frags.length];
    for (const f of p.frags) { const c = [0, 0, 0], n = f.h.p.length / 3; f.h.p.forEach((v, k) => c[k % 3] += v / n); let r = 0; for (let k = 0; k < n; k++) r = Math.max(r, Math.hypot(f.h.p[k * 3] - c[0], f.h.p[k * 3 + 1] - c[1], f.h.p[k * 3 + 2] - c[2])); slots.push({ name: 'frag', of: s.name, home: s.home, mass: s.mass / p.frags.length, mat: s.mat, hulls: [f.h.p], r, R: rad(f.h.p) }); draw.push(f.g); } });
  return { slots, draw, flames, NO, lamp };
}
export const physicsInit = (room, S, worlds) => ({ worlds, slots: S.slots, NO: S.NO, solids: [...room.solids, [-X - .3, X + .3, 0, Y, ZF, ZF + .4], [-1.95, 1.95, 0, .014, -1.94, .70]], hook: { p: HOOK, slot: S.lamp, anchor: [0, HOOK[1] - S.slots[S.lamp].home[1], 0] } });
