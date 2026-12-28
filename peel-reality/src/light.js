// Light sources, shared by the path tracer (tools/bake.mjs) and the shaders (src/glsl/light.glsl mirrors sky()).
import { norm } from './gl.js';
export const SUN = norm([-0.74, 0.56, 0.5]);
export const SUN_COLOR = [4.3, 3.2, 2.2];
const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t);
export function sky(d) {
  const h = Math.max(d[1], 0);
  let c = mix([1.15, 0.88, 0.72], [0.36, 0.56, 0.98], Math.pow(h, 0.42));
  if (d[1] < 0) c = mix([0.95, 0.8, 0.72], [0.1, 0.27, 0.36], smooth(0, 0.18, -d[1]));
  // Behind the viewer: a dim room with one tall window
  const room = smooth(-0.15, 0.35, d[2]);
  const wall = [0.2, 0.165, 0.14], win = windowMask(d);
  return mix(c, wall.map((x, i) => x + win * [4.2, 3.7, 3.3][i]), room);
}
export function windowMask(d) {
  if (d[2] < 0.05) return 0;
  const x = d[0] / d[2] + 0.95, y = d[1] / d[2] - 0.75;
  const pane = (1 - smooth(0.5, 0.54, Math.abs(x))) * (1 - smooth(0.62, 0.66, Math.abs(y)));
  return pane * smooth(0.02, 0.045, Math.abs(x)) * smooth(0.02, 0.045, Math.abs(y - 0.15));
}
// Average reflectance per material, used for bounced light. Indexed by MAT.
export const ALBEDO = [[0.62, 0.52, 0.42], [0.82, 0.76, 0.68], [0.05, 0.12, 0.42], [0.82, 0.8, 0.76], [0.3, 0.12, 0.03], [0.85, 0.62, 0.06], [0.85, 0.72, 0.3], [0.6, 0.3, 0.18], [0.72, 0.06, 0.32], [0.14, 0.26, 0.07], [0.25, 0.16, 0.09], [0.8, 0.76, 0.7], [0.05, 0.2, 0.3], [0.4, 0.35, 0.35], [0.9, 0.85, 0.6], [0.75, 0.68, 0.6]];
