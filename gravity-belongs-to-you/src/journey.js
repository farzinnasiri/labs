// Through the hole. One clock (seconds since the hole lets go of its shape) drives everything; the visitor may only steer, or leave.
// Along z runs time. Behind: what was, instant by instant. Around: the same things, side by side. Ahead the strands divide into five rooms that could be.
import { smooth, clamp } from './math.js';
export const AUTO = 14.45, LETGO = 18.0; // energy at which the hole no longer needs a hand, and at which its shape gives way
export const T = { inside: 3.3, out: 4.6, open: 5.8, split: 12.0, dive: 15.8, touch: 21.6 };
export const MAKE0 = T.dive + .25, MAKE1 = T.touch; // the room is made while one flies in; both end together
export const G = [12.5, 9, 15], H = [3.47, 1.735, 3.3], MOMENTS = 5; // spacing of the crossings, half size of a room
export const momentAt = k => [0, 0, -k], FUTURE = [[-1, 1, -7], [-1, -1, -7], [0, 0, -7], [1, -1, -7], [1, 1, -7]]; // the five other rooms
// which of them the pointer means. x, y: 0 to 1, y upwards
export const aimAt = (x, y) => { let b = 2, d = Math.hypot(x - .5, y - .5) * .9; FUTURE.forEach((f, i) => { if (i === 2) return; const e = Math.hypot(x - .5 - f[0] * .30, y - .5 - f[1] * .28); if (e < d) { d = e; b = i; } }); return b; };
export const HOME = [0, 1.7, .1]; // the middle of a room, in the coordinates of the room
const at = f => [f[0] * G[0], f[1] * G[1], f[2] * G[2]], mix = (a, b, k) => a + (b - a) * k;
const hermite = (K, t) => { let i = 0; while (i < K.length - 2 && t >= K[i + 1][0]) i++; const a = K[i], b = K[i + 1], h = b[0] - a[0], u = clamp((t - a[0]) / h, 0, 1), m = (j, d) => { const p = K[Math.max(0, j - 1)], n = K[Math.min(K.length - 1, j + 1)]; return j === 0 || j === K.length - 1 ? (d ? 0 : (n[1] - p[1]) / (n[0] - p[0] || 1)) : (n[1] - p[1]) / (n[0] - p[0]); }, u2 = u * u, u3 = u2 * u; return (2 * u3 - 3 * u2 + 1) * a[1] + (u3 - 2 * u2 + u) * h * m(i) + (3 * u2 - 2 * u3) * b[1] + (u3 - u2) * h * m(i + 1); };
export const roomAt = pick => { const i = clamp(Math.floor(pick), 0, 3), k = pick - i, e = k * k * (3 - 2 * k), a = at(FUTURE[i]), b = at(FUTURE[i + 1]); return a.map((v, j) => mix(v, b[j], e)); };
export function place(t, real, pick, steer, asp = 1.78) {
  const e = roomAt(pick), wide = Math.min(1.5, Math.max(1, 1.6 / asp));
  //            time  camera               looks at            fov   roll
  const far = Math.min(12, Math.max(0, 16.5 / (Math.tan(.50 * wide) * asp) - 17)); // narrow windows stand further back, so that all five are in view
  const K = [[0, 7.2, 6.2, 34, -1.6, -1.4, 4, .95, .40], [T.inside, 6.1, 4.8, 17.5, -1.5, -1.2, -4, 1.0, .28], [T.open, 5.9, 4.3, 3.5, -1.8, -1.0, -18, .94, .14], [8.0, 6.0, 4.3, -14, -1.9, -.7, -45, .88, .04], [10.0, 6.0, 4.3, -33, -1.5, -.3, -66, .88, -.05], [T.split, 4.4, 4.1, -54, -.5, .3, -94, .95, -.05], [13.4, .5, .7, -79.5 + far, e[0] * .06, e[1] * .06, -109, 1.0, .02], [T.dive, e[0] * .22, .4 + e[1] * .24, -83.5 + far * .7, e[0] * .66, e[1] * .66, -111, .95, .01]];
  const n = i => hermite(K.map(k => [k[0], k[i]]), Math.min(t, T.dive)), v = Array.from({ length: 8 }, (_, i) => n(i + 1)), w = smooth(T.out, T.open, t) * (1 - smooth(T.dive, T.dive + 3, t));
  let cam = v.slice(0, 3), tgt = v.slice(3, 6), fov = v[6] * wide, roll = v[7]; cam[0] += steer[0] * 1.6 * w * (1 - .6 * smooth(T.split, T.split + 1.5, t)); cam[1] += steer[1] * .9 * w; tgt[0] += steer[0] * 5 * w * (1 - smooth(T.split, T.split + 1.5, t)); tgt[1] += steer[1] * 3 * w;
  const d = clamp((t - T.dive) / (T.touch - T.dive), 0, 1); if (d > 0) { const o = 1 - (1 - d) ** 1.55, k = o * o * (3 - 2 * o), n0 = i => { const a = hermite(K.map(q => [q[0], q[i]]), T.dive - .02), b = hermite(K.map(q => [q[0], q[i]]), T.dive); return (b - a) / .02 * (t - T.dive) * (1 - d) ** 3; }, ec = real.cam.map((x, i) => e[i] + x - HOME[i]), et = real.tgt.map((x, i) => e[i] + x - HOME[i]);
    const side = smooth(0, .62, o); /* first in line with the room, then straight in */ cam = cam.map((x, i) => mix(x + n0(i + 1), ec[i], i < 2 ? side : k)); tgt = tgt.map((x, i) => mix(x + n0(i + 4), et[i], smooth(0, .80, o))); fov = mix(fov, real.fov, k); roll *= 1 - k; }
  return { cam, tgt, fov, roll, dive: d, split: smooth(T.split, T.split + 1.6, t), room: e };
}
