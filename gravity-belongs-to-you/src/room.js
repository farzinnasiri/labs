// The fixed shell of the room. Pure data: used by the renderer, the physics colliders and the offline light bake.
// Palette ids: 0 floor 1 wall 2 ceiling 3 joinery 4 marble 5 soot 6 rug 7 gold 8 log 9 sky 10 velvet 11 window paint 12 ember 13 bookcase back
export const X = 3.4, Y = 3.4, ZB = -3.2, ZF = 1.45, ZE = 5.6;
export const WINDOWS = [[-2.62, -1.42], [-0.72, 0.48]], WY = [0.5, 2.86];
export const SHELF_Y = [0.84, 1.24, 1.64, 2.04], BAYS = [[-3.34, -2.2], [-2.14, -1.0], [1.0, 2.14], [2.2, 3.34]];
export const FIRE = [0, 0.36, -2.78];

export function buildRoom() {
  const pos = [], nor = [], mat = [], idx = [], solids = [], bake = [];
  const quad = (p, n, m) => { const b = mat.length; for (const q of p) { pos.push(...q); nor.push(...n); mat.push(m); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const quadN = (p, n, m) => { const b = mat.length; p.forEach((q, i) => { pos.push(...q); nor.push(...n[i]); mat.push(m); }); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  // chamfered box; o.s = solid collider, o.b = take part in the bake
  const box = (x0, x1, y0, y1, z0, z1, m, o = {}) => {
    const c = Math.min(o.c ?? 0.006, (x1 - x0) / 3, (y1 - y0) / 3, (z1 - z0) / 3), lo = [x0, y0, z0], hi = [x1, y1, z1];
    const P = (s, k) => s.map((v, i) => (v > 0 ? hi[i] - (i === k ? 0 : c) : lo[i] + (i === k ? 0 : c)));
    for (let k = 0; k < 3; k++) for (const s of [1, -1]) { const a = (k + 1) % 3, b = (k + 2) % 3, q = (u, v) => { const t = [0, 0, 0]; t[k] = s; t[a] = u * s; t[b] = v; return t; }; const n = [0, 0, 0]; n[k] = s; quad([P(q(-1, -1), k), P(q(1, -1), k), P(q(1, 1), k), P(q(-1, 1), k)], n, m); }
    if (c > 0.001) {
      for (let k = 0; k < 3; k++) { const a = (k + 1) % 3, b = (k + 2) % 3; for (const u of [1, -1]) for (const v of [1, -1]) { const e = w => { const t = [0, 0, 0]; t[k] = w; t[a] = u; t[b] = v; return t; }; const na = [0, 0, 0], nb = [0, 0, 0]; na[a] = u; nb[b] = v; const p = [P(e(-1), a), P(e(1), a), P(e(1), b), P(e(-1), b)], n = [na, na, nb, nb]; if (u * v < 0) { p.reverse(); n.reverse(); } quadN(p, n, m); } }
    }
    if (o.s !== false) solids.push([x0, x1, y0, y1, z0, z1]); if (o.b !== false) bake.push([x0, x1, y0, y1, z0, z1, m]);
  };
  const sub = (a, b) => a.map((v, i) => v - b[i]), add = (a, b, s = 1) => a.map((v, i) => v + b[i] * s), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
  // sweep a profile [(inward, outward)] along a planar path with mitred corners
  const sweep = (path, N, prof, m, closed) => {
    const n = path.length, seg = closed ? n : n - 1, T = i => norm(sub(path[(i + 1) % n], path[i % n]));
    const M = path.map((_, i) => { const a = closed || i > 0 ? T((i + n - 1) % n) : T(i), b = closed || i < n - 1 ? T(i) : a; const sa = cross(N, a), sb = cross(N, b); return add(sa, sb).map(v => v / (1 + dot(sa, sb))); });
    for (let i = 0; i < seg; i++) { const j = (i + 1) % n, t = T(i), s = cross(N, t); for (let k = 0; k + 1 < prof.length; k++) { const [a0, b0] = prof[k], [a1, b1] = prof[k + 1]; const pt = (q, a, b) => add(add(path[q], M[q], a), N, b); const p = [pt(i, a0, b0), pt(j, a0, b0), pt(j, a1, b1), pt(i, a1, b1)]; let nn = norm(cross(sub(p[1], p[0]), sub(p[3], p[0]))); const want = add(s.map(v => -v * (b1 - b0)), N, (a1 - a0)); if (dot(nn, want) * (prof.flip ? -1 : 1) < 0) { nn = nn.map(v => -v); p.reverse(); } quad(p, nn, m); } }
  };
  const PANEL = [[0, 0], [.006, .012], [.014, .02], [.024, .022], [.032, .014], [.04, .012], [.046, 0]];
  const panel = (o, u, v, w, h, N, m) => { const P = (a, b) => add(add(o, u, a), v, b); sweep([P(0, 0), P(w, 0), P(w, h), P(0, h)], N, PANEL, m, true); };
  const cyl = (a, b, r0, r1, m, seg = 14, caps = true) => { const t = norm(sub(b, a)), u = norm(cross(t, Math.abs(t[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), w = cross(t, u); const R = i => { const q = i / seg * 6.28319; return add(u.map(v => v * Math.cos(q)), w, Math.sin(q)); }; for (let i = 0; i < seg; i++) { const n0 = R(i), n1 = R(i + 1); quadN([add(a, n0, r0), add(b, n0, r1), add(b, n1, r1), add(a, n1, r0)], [n0, n0, n1, n1], m); if (caps) { const c = mat.length; for (const [q, n] of [[b, t], [add(b, n0, r1), t], [add(b, n1, r1), t]]) { pos.push(...q); nor.push(...n); mat.push(m); } idx.push(c, c + 2, c + 1); const d = mat.length, tn = t.map(v => -v); for (const q of [a, add(a, n0, r0), add(a, n1, r0)]) { pos.push(...q); nor.push(...tn); mat.push(m); } idx.push(d, d + 1, d + 2); } } };

  // --- envelope
  box(-X - .5, X + .3, -.3, 0, ZB - .5, ZE, 0, { c: 0 }); box(-X - .5, X + .3, Y, Y + .3, ZB - .5, ZE, 2, { c: 0 });
  box(X, X + .3, 0, Y, ZB - .3, ZE, 1, { c: 0 });
  box(-X, -.62, 0, Y, ZB - .3, ZB, 1, { c: 0 }); box(.62, X, 0, Y, ZB - .3, ZB, 1, { c: 0 }); box(-.62, .62, 1, Y, ZB - .3, ZB, 1, { c: 0 });
  // left wall with two deep window openings
  const WX = -X - .34; let z = ZB - .3; for (const [a, b] of WINDOWS) { box(WX, -X, 0, Y, z, a, 1, { c: 0 }); box(WX, -X, 0, WY[0], a, b, 1, { c: 0 }); box(WX, -X, WY[1], Y, a, b, 1, { c: 0 }); z = b; } box(WX, -X, 0, Y, z, ZE, 1, { c: 0 });
  solids.push([WX - .4, WX + .06, 0, Y, ZB, ZF]);
  for (const [a, b] of WINDOWS) { const w = b - a, x0 = WX + .04, x1 = WX + .1; const bar = (y0, y1, z0, z1, d = 0) => box(x0 + d, x1 - d, y0, y1, z0, z1, 11, { s: false, c: .008 });
    bar(WY[0], WY[0] + .07, a, b); bar(WY[1] - .07, WY[1], a, b); bar(WY[0], WY[1], a, a + .06); bar(WY[0], WY[1], b - .06, b); bar(WY[0], WY[1], a + w / 2 - .04, a + w / 2 + .04); for (let i = 1; i < 4; i++) { const y = WY[0] + (WY[1] - WY[0]) * i / 4; bar(y - .013, y + .013, a, b, .012); } for (const k of [.25, .75]) bar(WY[0], WY[1], a + w * k - .012, a + w * k + .012, .012);
    box(-X - .3, -X + .1, WY[0] - .045, WY[0], a - .06, b + .06, 11, { c: .012 });
    const cas = [[0, 0], [.0, .022], [.014, .034], [.05, .028], [.075, .036], [.09, .03], [.09, 0]]; sweep([[-X, WY[0], a - .09], [-X, WY[0], b + .09], [-X, WY[1] + .09, b + .09], [-X, WY[1] + .09, a - .09]].reverse(), [1, 0, 0], cas, 11, true);
    cyl([-X + .13, WY[1] + .2, a - .32], [-X + .13, WY[1] + .2, b + .32], .014, .014, 7); for (const q of [a - .34, b + .34]) cyl([-X + .13, WY[1] + .2, q - .02], [-X + .13, WY[1] + .2, q + .02], .028, .02, 7);
    quad([[WX - .7, -1, a - 2.5], [WX - .7, -1, b + 2.5], [WX - .7, 5, b + 2.5], [WX - .7, 5, a - 2.5]], [1, 0, 0], 9); }
  // cornice, picture rail, skirting
  const corn = [[0, .3], [.012, .3], [.02, .27], [.026, .25], [.03, .21], [.05, .17], [.08, .13], [.12, .1], [.15, .09], [.155, .06], [.19, .05], [.2, .02], [.21, 0]];
  const per = (y, pr, m) => sweep([[-X, y, ZE], [-X, y, ZB], [-.95, y, ZB], [-.95, y, ZB + .36], [.95, y, ZB + .36], [.95, y, ZB], [X, y, ZB], [X, y, ZE]], [0, -1, 0], pr, m, false);
  per(Y, corn, 2);
  const skirt = pr => { for (const p of [[[-X, 0, ZE], [-X, 0, ZB + .4]], [[X, 0, ZB + .4], [X, 0, ZE]]]) sweep(p, [0, 1, 0], pr, 3, false); }; skirt([[.024, 0], [.024, .13], [.018, .15], [.012, .165], [.006, .175], [0, .18]].map(([a, b]) => [-a, b]));
  // wall panelling: dado + upper fields
  const railP = [[0, 0], [.03, .01], [.036, .03], [.028, .045], [0, .055]];
  for (const s of [-1, 1]) { const seg = s < 0 ? [[-2.95, -2.72], [-1.32, -.82], [.58, 1.7], [1.85, 3.2]] : [[-2.78, -1.45], [-1.33, 0], [.12, 1.45], [1.57, 2.9]]; const N = [-s, 0, 0], u = [0, 0, 1], v = [0, 1, 0];
    for (const [a, b] of seg) { const o = (y) => s < 0 ? [s * X, y, b] : [s * X, y, a], uu = s < 0 ? [0, 0, -1] : u; if (b - a > .4) { panel(o(.26), uu, v, b - a, .54, N, 1); } if (b - a > .4) panel(o(1.02), uu, v, b - a, 1.95, N, 1); } }
  for (const r of [[[X, .9, ZB + .36], [X, .9, ZE]]]) for (const f of [1, -1]) sweep(r, [0, 1, 0], railP.map(([a, b]) => [a * f, b]), 3, false);
  // --- chimney breast and fireplace
  const cz = ZB + .36; box(-.95, -.46, 0, Y, ZB, cz, 1, { c: .004 }); box(.46, .95, 0, Y, ZB, cz, 1, { c: .004 }); box(-.46, .46, .8, Y, ZB, cz, 1, { c: 0 });
  box(-.62, -.46, 0, .9, ZB - .3, ZB + .01, 5, { c: 0 }); box(.46, .62, 0, .9, ZB - .3, ZB + .01, 5, { c: 0 }); box(-.62, .62, 0, 1, ZB - .32, ZB - .22, 5, { c: 0 }); box(-.46, .46, -.02, .02, ZB - .3, cz + .02, 5, { c: 0 });
  quad([[-.461, 0, cz], [-.461, 0, ZB - .3], [-.461, .8, ZB - .3], [-.461, .8, cz]].reverse(), [1, 0, 0], 5); quad([[.461, 0, cz], [.461, 0, ZB - .3], [.461, .8, ZB - .3], [.461, .8, cz]], [-1, 0, 0], 5);
  box(-.8, -.46, 0, 1.08, cz - .01, cz + .1, 4); box(.46, .8, 0, 1.08, cz - .01, cz + .1, 4); box(-.46, .46, .8, 1.08, cz - .01, cz + .09, 4);
  for (const s of [-1, 1]) { const c = s * .635; box(c - .15, c + .15, 0, .14, cz + .1, cz + .13, 4); box(c - .12, c + .12, .2, .86, cz + .1, cz + .116, 4, { c: .01 }); box(c - .15, c + .15, .9, 1.02, cz + .1, cz + .135, 4, { c: .012 }); for (let k = -3; k <= 3; k++) cyl([c + k * .028, .23, cz + .114], [c + k * .028, .83, cz + .114], .009, .009, 4, 8); }
  box(-.3, .3, .85, 1.03, cz + .08, cz + .115, 4, { c: .012 }); box(-.86, .86, 1.08, 1.12, cz - .01, cz + .16, 4, { c: .014 }); box(-.94, .94, 1.12, 1.165, cz - .01, cz + .25, 4, { c: .014 });
  box(-.98, .98, 0, .045, cz, cz + .5, 4, { c: .012 });
  panel([-.72, 1.32, cz], [1, 0, 0], [0, 1, 0], 1.44, 1.62, [0, 0, 1], 1);
  // grate and logs
  for (let k = -4; k <= 4; k++) cyl([k * .065, .1, -3.2], [k * .065, .1, -2.88], .007, .007, 5, 6); for (const s of [-1, 1]) { cyl([s * .3, .02, -2.88], [s * .3, .34, -2.88], .012, .012, 5, 8); cyl([s * .3, .34, -2.88], [s * .3, .38, -2.88], .024, .018, 7, 10); }
  for (const [a, b, r] of [[[-.3, .16, -3.1], [.27, .15, -3.06], .055], [[-.26, .15, -2.96], [.3, .17, -2.98], .05], [[-.2, .24, -3.06], [.22, .27, -2.97], .045], [[.1, .22, -3.14], [-.16, .33, -2.95], .036]]) cyl(a, b, r, r * .9, 12, 12);
  // --- built-in bookcases
  for (const s of [-1, 1]) { const x0 = s < 0 ? -X : .95, x1 = s < 0 ? -.95 : X, bz = ZB + .36;
    box(x0, x1, .8, 2.9, ZB, ZB + .02, 13, { c: 0 }); box(x0, x1, .1, .8, ZB, bz + .05, 3, { c: 0 }); box(x0, x1, 0, .1, ZB, bz + .02, 3); box(x0, x1, .8, .84, ZB, bz + .08, 3, { c: .01 });
    for (const y of SHELF_Y.slice(1)) box(x0, x1, y - .028, y, ZB, bz - .01, 3, { c: .004 }); box(x0, x1, 2.44, 2.9, ZB, bz, 3, { c: .004 }); box(x0, x1, 2.9, 2.97, ZB, bz + .05, 3, { c: .014 }); box(x0, x1, 2.97, Y, ZB, ZB + .1, 3, { c: 0 });
    const xs = s < 0 ? [-X, -2.2, -1.0] : [.95, 2.14, 3.34]; for (const x of xs) box(x, x + .06, .84, 2.44, ZB, bz, 3, { c: .006 });
    for (const [a, b] of BAYS) if (a * s > 0) { const w = (b - a - .06) / 2; for (const k of [0, 1]) { panel([a + .03 + k * (w + .02), .17, bz + .05], [1, 0, 0], [0, 1, 0], w - .02, .56, [0, 0, 1], 3); const kx = k ? a + w + .085 : a + w - .025; cyl([kx, .47, bz + .05], [kx, .47, bz + .08], .008, .014, 7, 10); } panel([a + .03, 2.52, bz], [1, 0, 0], [0, 1, 0], b - a - .06, .3, [0, 0, 1], 3); } }
  // rug
  const rz = -.62, rw = 1.95, rd = 1.32; box(-rw, rw, 0, .014, rz - rd, rz + rd, 6, { c: .004, s: false });
  // ceiling rose
  const RP = [0, -.62]; for (const [r0, y0, r1, y1] of [[.42, 0, .4, .022], [.4, .022, .33, .03], [.33, .03, .31, .016], [.31, .016, .2, .02], [.2, .02, .17, .05], [.17, .05, .06, .07], [.06, .07, .0, .075]]) for (let i = 0; i < 48; i++) { const A = i / 48 * 6.28319, B = (i + 1) / 48 * 6.28319, rf = a => 1 + (r0 > .3 ? .018 * Math.cos(a * 24) : 0), P = (r, y, a) => [RP[0] + Math.cos(a) * r * rf(a), Y - y, RP[1] + Math.sin(a) * r * rf(a)]; const p = [P(r0, y0, A), P(r0, y0, B), P(r1, y1, B), P(r1, y1, A)]; const n = norm(cross(sub(p[1], p[0]), sub(p[3], p[0]))); if (n[1] > 0) { n.forEach((v, k) => n[k] = -v); p.reverse(); } quad(p, n, 2); }
  return { pos, nor, mat, idx, solids, bake };
}
