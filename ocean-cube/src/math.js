export const { PI, sin, cos, abs, sqrt, max, min, pow, exp } = Math
export const TAU = 2 * PI
export const clamp = (x, a, b) => min(b, max(a, x))
export const mix = (a, b, t) => a + t * (b - a)
export const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
export function random(seed) {
  return (a = 0, b = 1) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return a + (b - a) * (seed / 4294967296)
  }
}
