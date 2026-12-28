// Through the hole. One clock (seconds since the glass first gives) drives everything; the visitor may only steer, or leave.
// The place: a dark lake. Along a canal stand the real rooms of this visit in the order in which they happened, lit from inside.
// Behind: what was. Overhead, at the end of the canal: the hole, what is. Beyond it: five lit rooms, what may be. A duck swims ahead.
import { smooth, clamp } from './math.js';
export const AUTO = 14.45, GLASS = 18.6; // energy at which the hole no longer needs a hand, and at which the screen gives
export const T = { crack2: .62, crack3: 1.10, burst: 1.72, black: 3.25, unfold: 4.35, fly: 6.6, split: 16.4, pick: 19.3, dive: 19.8, touch: 21.9 };
export const STEP = .46, LAKE = -.6, CUT = 2.4, SIDE = 9.6, GAP = 8.4; // seconds from window to window; water level; where a room is cut open
export const NOW = { o: [0, 25, -114], sc: 6.5 };
const ez = smooth, mix = (a, b, k) => a + (b - a) * k, L = (a, b, k) => a.map((v, i) => mix(v, b[i], k));
export const pastAt = k => { const s = k & 1 ? 1 : -1; return { o: [s * SIDE, 0, -k * GAP], yaw: -s * .92 }; };
export const futureAt = i => { const d = i - 2; return { o: [d * 9.3, 0, -80 + Math.abs(d) ** 1.7 * 2.3], yaw: -d * .27 }; };
export const litAt = k => T.unfold - .5 + k * STEP;
export function place(t, real, pick, steer, calm, asp = 1.78) {
  const k = calm ? (t < T.split ? 0 : 1) : clamp((t - T.fly) / (T.split - T.fly), 0, 1), run = k * k * (3 - 2 * k) * .6 + k * .4, w = 1 - ez(.82, 1, k), up = 1 - ez(0, .34, k), z = mix(19, -46, run) - 1.2 * ez(T.unfold, T.fly, t) * up;
  const e = futureAt(pick), back = calm ? k : ez(T.split - 1.2, T.pick - .6, t), px = e.o[0] * .30 * ez(T.split - .3, T.pick, t);
  let c = [Math.sin(k * 5.6) * 1.15 * w + steer[0] * 1.1 * w + px, 1.75 + 5.2 * up + .35 * Math.sin(k * 7) * w + steer[1] * .5 * w + 1.0 * ez(.72, 1, k), z], g = [c[0] * .55 + steer[0] * 3.2 * w + px * .9, mix(mix(4.5, 2.6, 1 - up) + 2.2 * ez(.25, .8, k), 5.4, back), z - 16], fov = mix(.92, .90, back) * Math.min(1.5, Math.max(1, 1.6 / asp));
  const d = calm ? 0 : clamp((t - T.dive) / (T.touch - T.dive), 0, 1), dv = d * d * (3 - 2 * d) * .3 + d ** 2.6 * .7; if (d > 0) { const cs = Math.cos(e.yaw), sn = Math.sin(e.yaw), put = v => [e.o[0] + v[0] * cs + v[2] * sn, v[1], e.o[2] - v[0] * sn + v[2] * cs]; c = L(c, put(real.cam), dv); g = L(g, put(real.tgt), ez(0, .72, d)); fov = mix(fov, real.fov, ez(.2, 1, d)); }
  const near = calm ? k : ez(T.split - .4, T.split + 1.6, t), dz = z - 13.5 + 4.5 * ez(.05, .5, k), dk = [mix(Math.sin(k * 5.6 + .5) * 1.1, e.o[0] * .72, near), LAKE + .02 * Math.sin(t * 2.1), mix(dz, -64 - 6 * d, near)];
  return { cam: c, tgt: g, fov, roll: calm ? 0 : .035 * Math.sin(k * 5.6) * w, k, dive: d, split: near, duck: dk, look: .3 * near, cut: mix(CUT, 5.6, ez(.5, .78, d)), gain: ez(T.black + .5, T.unfold, t) };
}
