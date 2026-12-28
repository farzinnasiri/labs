import * as T from 'three'
import { clamp, sin, cos, abs, min, smooth, random } from './math.js'

// The same field that stiffens the wave grid drives crystal growth on the
// rendered surface. Its threshold is low along the cold glass and high in
// open water. The ragged front is stable across frame rates and reversals.
export class Ice {
  constructor(n, edge) {
    this.n = n
    this.edge = edge
    this.target = false
    this.amount = 0
    this.sinceBreak = 10
    this.cracks = Array.from({ length: 3 }, () => new T.Vector4(0, 0, 10, 0))
    this.hits = 0
    this.origin = new T.Vector2()
    this.mask = new Float32Array(n * n)
    this.field = new T.DataTexture(this.mask, n, n, T.RedFormat, T.FloatType)
    this.field.minFilter = this.field.magFilter = T.LinearFilter
    this.field.needsUpdate = true
    // Keep an 8-bit imprint of the last broken sheet. The active field
    // returns to open water immediately and can start to freeze again
    // before those fragments have finished melting.
    this.released = new Uint8Array(n * n)
    this.releaseField = new T.DataTexture(this.released, n, n, T.RedFormat)
    this.releaseField.minFilter = this.releaseField.magFilter = T.LinearFilter
    this.releaseField.needsUpdate = true
    this.threshold = new Float32Array(n * n)
    const rng = random(8272)
    for (let j = 0; j < n; j++) {
      const z = (2 * j) / (n - 1) - 1
      for (let i = 0; i < n; i++) {
        const x = (2 * i) / (n - 1) - 1
        // A cold front leaves each pane at a different speed along
        // its length. At the corners the faster of two fronts arrives first.
        const dx = 1 - abs(x),
          dz = 1 - abs(z)
        const alongX = 0.81 + 0.16 * sin(7.7 * z + 1.7 * x) + 0.081 * cos(18 * z + 3.1 * x)
        const alongZ = 0.86 + 0.19 * cos(5.1 * x - 1.6 * z) + 0.073 * sin(16.6 * x + 2.7 * z)
        const reach = min(dx * alongX, dz * alongZ)
        const warp = sin(14 * x + 1.94 * sin(21 * z)) * 0.021 + sin(z * 36 + x * 21) * 0.015
        const branch = 0.031 * cos(11 * z - 13 * x) + 0.023 * sin(z * 9.41 + x * 7.9) + rng(-0.016, 0.016)
        this.threshold[i + j * n] = clamp(0.05 + reach + warp + branch, 0.013, 0.881)
      }
    }
  }

  toggle() {
    this.target = !this.target
    if (this.target) {
      this.hits = 0
      for (const q of this.cracks) q.w = 0
    }
  }

  solidAt(x, z) {
    const sample = (p) => Math.round(clamp(p / (2 * this.edge) + 0.5, 0, 1) * (this.n - 1))
    return this.amount > 0.15 && this.mask[sample(z) * this.n + sample(x)] > 0.7
  }

  crack(x, z) {
    if (!this.solidAt(x, z)) return false
    this.cracks[this.hits].set(x, z, 0, 1)
    this.hits++
    this.onCrack?.(x, z, this.hits)
    if (this.hits === this.cracks.length) return this.shatter(x, z)
    return false
  }

  shatter(x = -0.68, z = 0.38) {
    if (!this.target && this.amount === 0) return false
    const broken = this.amount > 0.15
    if (broken) {
      this.origin.set(x, z)
      for (let i = 0; i < this.mask.length; i++) this.released[i] = Math.round(255 * this.mask[i])
      this.releaseField.needsUpdate = true
      this.sinceBreak = 0
      this.onBreak?.(x, z, this.amount)
    }
    this.target = false
    this.hits = 0
    this.amount = 0
    this.mask.fill(0)
    this.field.needsUpdate = true
    return broken
  }

  update(dt) {
    if (this.sinceBreak < 10) this.sinceBreak += dt
    for (const mark of this.cracks) mark.z = min(10, mark.z + dt)
    const before = this.amount
    this.amount = clamp(before + (this.target ? dt / 3.6 : -dt / 2.42), 0, 1)
    if (this.amount === before) return
    for (let k = 0; k < this.mask.length; k++) {
      const q = this.threshold[k]
      this.mask[k] = smooth(q, q + 0.106, this.amount)
    }
    this.field.needsUpdate = true
  }
}
