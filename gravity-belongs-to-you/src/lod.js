// Two coarser versions of every object, for rooms seen from afar: vertices that share a cell of a grid are merged, and triangles that collapse are dropped.
const CELLS = [15, 6.5];
export function coarser(vb, ib, ranges) { // ranges: Map(first index -> [first index, count, radius]); returns longer buffers and Map(first index -> [[first, count], [first, count]])
  const n0 = vb.byteLength / 20, dv = new DataView(vb.buffer, vb.byteOffset, vb.byteLength), idx = [], out = new Map(), src = [], pos = []; let nv = n0;
  for (const [first, [, count, R]] of ranges) { const L = []; let from = first, cnt = count; for (const c of CELLS) { const s = c / R, cell = new Map(), key = new Map(), a = idx.length, id = [0, 0, 0];
      for (let i = 0; i < cnt; i += 3) { const cl = [0, 0, 0]; for (let k = 0; k < 3; k++) { const v = ib[from + i + k], o = v * 20, x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true), q = (Math.round(x * s) + 128) * 65536 + (Math.round(y * s) + 128) * 256 + Math.round(z * s) + 128; cl[k] = q; let e = cell.get(q); if (!e) cell.set(q, e = [0, 0, 0, 0]); 
          const nn = (dv.getInt8(o + 12) > 0 ? 1 : 0) + (dv.getInt8(o + 13) > 0 ? 2 : 0) + (dv.getInt8(o + 14) > 0 ? 4 : 0), f = ((q * 8 + nn) * 16 + (dv.getUint16(o + 16, true) >> 14) * 4 + (dv.getUint16(o + 18, true) >> 14)); let w = key.get(f); if (w === undefined) { w = nv++; key.set(f, w); src.push(v); pos.push(e); } e[0] += x; e[1] += y; e[2] += z; e[3]++; id[k] = w; }
        if (cl[0] !== cl[1] && cl[1] !== cl[2] && cl[0] !== cl[2]) idx.push(id[0], id[1], id[2]); }
      L.push([ib.length + a, idx.length - a]); } out.set(first, L); }
  const V = new Uint8Array(nv * 20), D = new DataView(V.buffer); V.set(vb); src.forEach((v, i) => { const o = (n0 + i) * 20, e = pos[i]; V.set(vb.subarray(v * 20, v * 20 + 20), o); for (let k = 0; k < 3; k++) D.setFloat32(o + k * 4, e[k] / e[3], true); }); const I = new Uint32Array(ib.length + idx.length); I.set(ib); I.set(idx, ib.length); return { vb: V, ib: I, map: out };
}
// All objects of a room in one mesh, each vertex knowing its object, so that a distant room needs one draw instead of hundreds. level: 0 or 1
export function merged(lods, firsts, skip, level) {
  const { vb, ib, map } = lods, V = [], I = [], S = []; let n = 0; firsts.forEach((f, i) => { if (skip[i]) return; const [a, c] = map.get(f)[level], seen = new Map(); for (let k = a; k < a + c; k++) { const v = ib[k]; let w = seen.get(v); if (w === undefined) { seen.set(v, w = n++); V.push(v); S.push(i); } I.push(w); } });
  const out = new Uint8Array(n * 20); V.forEach((v, i) => out.set(vb.subarray(v * 20, v * 20 + 20), i * 20)); return { vb: out, ib: new Uint32Array(I), id: new Uint16Array(S) };
}
