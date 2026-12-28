export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
export const mix = (x, y, f) => x + (y - x) * f
export const smooth = (a, b, x) => {
  const v = clamp((x - a) / (b - a))
  return v * v * (3 - 2 * v)
}
export const damp = (from, to, dt, tau) => mix(from, to, -Math.expm1(-dt / tau))

// Repeatable geometry and timing make individual beats reproducible in tests.
export function randomSource(seed) {
  return function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
