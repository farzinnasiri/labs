// Light sources, shared by the path tracer (tools/bake.mjs) and the shaders (SKY in shaders.js mirrors sky()).
import { norm } from './gl.js';
export const SUN = norm([-0.12, 0.31, -0.94]); // late afternoon, low over the sea, shining in through the arch
export const SUN_COLOR = [17.5, 11, 6];
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
export function sky(d) {
  let c = mix([2.0, 1.5, 1.08], [0.34, 0.66, 1.3], Math.pow(Math.max(d[1], 0), 0.45));
  if (d[1] < 0) c = mix([1.4, 1.15, 0.95], [0.1, 0.3, 0.4], smooth(0, 0.2, -d[1]));
  const s = Math.max(0, d[0] * SUN[0] + d[1] * SUN[1] + d[2] * SUN[2]), g = 1.5 * Math.pow(s, 6) + 5 * Math.pow(s, 60); c = c.map((x, i) => x + g * [1, 0.72, 0.42][i]);
  // Behind the viewer: a dim room with one tall window
  const room = smooth(-0.15, 0.3, d[2]), win = windowMask(d);
  return mix(c, [0.34, 0.3, 0.265].map((x, i) => x + win * [5.6, 5.7, 6.0][i]), room);
}
export function windowMask(d) {
  if (d[2] < 0.05) return 0;
  const x = d[0] / d[2] + 0.95, y = d[1] / d[2] - 0.75;
  const pane = (1 - smooth(0.5, 0.54, Math.abs(x))) * (1 - smooth(0.62, 0.66, Math.abs(y)));
  return pane * smooth(0.02, 0.045, Math.abs(x)) * smooth(0.02, 0.045, Math.abs(y - 0.15));
}
// Average reflectance per material, used for bounced light. Indexed by MAT.
export const ALBEDO = [[0.66, 0.56, 0.46], [0.84, 0.77, 0.68], [0.03, 0.09, 0.4], [0.5, 0.26, 0.08], [0.5, 0.2, 0.03], [0.85, 0.6, 0.05], [0.88, 0.74, 0.3], [0.6, 0.3, 0.18], [0.72, 0.05, 0.3], [0.14, 0.26, 0.07], [0.25, 0.16, 0.09], [0.86, 0.82, 0.75], [0.05, 0.2, 0.3], [0.4, 0.35, 0.35], [0.9, 0.85, 0.6], [0.78, 0.7, 0.6]];
