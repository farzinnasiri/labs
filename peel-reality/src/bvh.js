// Bounding volume hierarchy over the room's triangles (surface area heuristic, 12 bins).
// The baker walks it on the CPU; the page uploads it as a texture and walks it per pixel for reflections.
export function buildBVH(W) {
  const n = W.inside / 3, P = W.pos, ids = new Uint32Array(n), cen = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { ids[i] = i; for (let c = 0; c < 3; c++) cen[i * 3 + c] = (P[i * 9 + c] + P[i * 9 + 3 + c] + P[i * 9 + 6 + c]) / 3; }
  const box = [], node = []; // node: [left/first, count]
  const build = (a, b) => {
    const id = node.length, bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9], cb = [...bb]; node.push(null); box.push(bb);
    for (let i = a; i < b; i++) for (let c = 0; c < 3; c++) { const t = ids[i]; for (let k = 0; k < 3; k++) { const v = P[t * 9 + k * 3 + c]; if (v < bb[c]) bb[c] = v; if (v > bb[c + 3]) bb[c + 3] = v; } const m = cen[t * 3 + c]; if (m < cb[c]) cb[c] = m; if (m > cb[c + 3]) cb[c + 3] = m; }
    if (b - a <= 3) { node[id] = [a, b - a]; return id; }
    const area = (q) => { const x = q[3] - q[0], y = q[4] - q[1], z = q[5] - q[2]; return x * y + y * z + z * x; };
    let best = [1e30, 0, 0]; const B = 12;
    for (let c = 0; c < 3; c++) {
      const w = cb[c + 3] - cb[c]; if (w < 1e-7) continue;
      const bins = Array.from({ length: B }, () => ({ n: 0, b: [1e9, 1e9, 1e9, -1e9, -1e9, -1e9] }));
      for (let i = a; i < b; i++) { const t = ids[i], g = bins[Math.min(B - 1, ((cen[t * 3 + c] - cb[c]) / w * B) | 0)]; g.n++; for (let q = 0; q < 9; q++) { const v = P[t * 9 + q], d = q % 3; if (v < g.b[d]) g.b[d] = v; if (v > g.b[d + 3]) g.b[d + 3] = v; } }
      const join = (x, y) => x.map((v, i) => (i < 3 ? Math.min(v, y[i]) : Math.max(v, y[i])));
      for (let s = 1; s < B; s++) { const L = bins.slice(0, s).reduce((o, x) => ({ n: o.n + x.n, b: join(o.b, x.b) })), R = bins.slice(s).reduce((o, x) => ({ n: o.n + x.n, b: join(o.b, x.b) })); if (!L.n || !R.n) continue; const cost = L.n * area(L.b) + R.n * area(R.b); if (cost < best[0]) best = [cost, c, cb[c] + (w * s) / B]; }
    }
    let m = a; if (best[0] < 1e30) for (let i = a; i < b; i++) if (cen[ids[i] * 3 + best[1]] < best[2]) { const t = ids[i]; ids[i] = ids[m]; ids[m++] = t; }
    if (m === a || m === b) m = (a + b) >> 1;
    build(a, m); const r = build(m, b); node[id] = [r, 0]; return id;
  };
  build(0, n);
  return { ids, box: new Float32Array(box.flat()), node: new Int32Array(node.flat()), count: node.length };
}
