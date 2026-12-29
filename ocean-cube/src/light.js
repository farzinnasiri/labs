import { LEVEL } from './water.js'

// The bay sits behind the desk. Its upper pane casts a parallel bundle
// through the centre of the waterline. Room x runs across the frame and
// positive room z points toward the viewer.
export function windowLight(forward, scale, pane, air, water) {
  const x = -3.18 / scale
  const z = -1.68 - 0.68 * (scale - 1)
  const rise = Math.hypot(x, z) / 2.85
  pane.set(x, LEVEL + rise, z)
  air.set(forward.y * x + forward.x * z, rise, -forward.x * x + forward.y * z)
  air.divideScalar(rise)
  // Tangential components shrink by the index ratio at the waterline.
  // Both vectors point back toward the source.
  water.copy(air).normalize().divideScalar(1.333)
  water.y = Math.sqrt(1 - water.x ** 2 - water.z ** 2)
}
