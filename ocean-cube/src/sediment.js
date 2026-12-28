import * as T from 'three'
import { bed } from './reef.js'
import { INSIDE } from './water.js'
import { clamp, cos, sin, random, TAU, min } from './math.js'

// Each pulse shares a point of impact, advection vector and birth time.
// Grain positions and terminal speeds are independent, evaluated on the GPU.
// The bed lookup follows the same analytic dunes that produced the sand mesh.
const pulses = 14,
  grains = 267,
  billows = 16
const span = grains + billows
const lifetime = 8.5
function sandHeight() {
  const n = 96
  const y = new Float32Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      y[i + n * j] = bed((((i + 0.5) * 2) / n - 1) * INSIDE, (((j + 0.5) * 2) / n - 1) * INSIDE)
  const texture = new T.DataTexture(y, n, n, T.RedFormat, T.FloatType)
  texture.magFilter = texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

export class Sediment {
  constructor(scene, material) {
    const rng = (this.rng = random(40971))
    const p = new Float32Array(3 * pulses * span)
    const seeds = new Float32Array(4 * pulses * span)
    for (let i = 0; i < span * pulses; i++) {
      const radius = Math.sqrt(rng()),
        angle = rng(0, TAU)
      p[3 * i] = radius * cos(angle)
      p[3 * i + 1] = radius * sin(angle)
      p[3 * i + 2] = rng(0, TAU)
      seeds[4 * i] = Math.floor(i / span)
      seeds[4 * i + 1] = rng()
      seeds[4 * i + 2] = rng()
      seeds[4 * i + 3] = i % span < grains ? 0 : 1
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(p, 3))
    geo.setAttribute('aSeed', new T.BufferAttribute(seeds, 4))
    this.pulses = Array.from({ length: pulses }, () => new T.Vector4(0, 0, -100, 0))
    this.advection = Array.from({ length: pulses }, () => new T.Vector2())
    material.uniforms.uSources = { value: this.pulses }
    material.uniforms.uCurrent = { value: this.advection }
    material.uniforms.uBed = { value: sandHeight() }
    material.defines = { PULSES: pulses }
    const mesh = (this.mesh = new T.Points(geo, material))
    mesh.frustumCulled = false
    mesh.renderOrder = 5
    mesh.visible = false
    scene.add(mesh)
    this.now = 0
    this.last = -100
    this.index = 0
  }

  disturb(x, z, strength, depth) {
    const deep = depth !== undefined && depth < -0.38
    const radius = deep ? 0.132 : 0.253
    const force = clamp(strength * (deep ? 1.12 : depth === undefined ? 0.92 : 0.43), 0.21, 1.35)
    const rng = this.rng
    for (let i = 0; i < (force > 0.73 ? 2 : 1); i++) {
      const idx = this.index
      this.index = (idx + 1) % pulses
      const a = rng(0, TAU)
      const u = clamp(x * (i ? 0.54 : 0.91) + radius * cos(a), -0.842, 0.842)
      const v = clamp(z * (i ? 0.61 : 0.91) + radius * sin(a), -0.835, 0.861)
      this.pulses[idx].set(u, v, this.now, force * rng(0.69, 1.08))
      this.advection[idx].set(-x * 0.094 + rng(-0.125, 0.129), -z * 0.077 + rng(-0.085, 0.102))
    }
    this.last = this.now
  }

  update(dt, t, { water, speedZ, speedX }) {
    this.now = t
    const recent = t - this.last
    const strength = water.energy
    if (
      recent > 0.237 &&
      strength > 0.303 &&
      (Math.abs(speedZ) + Math.abs(speedX) > 1.21 || strength > 0.641)
    ) {
      this.disturb(clamp(speedZ * 0.24, -0.76, 0.76), this.rng(0.27, 0.827), min(1.02, strength + 0.31))
    }
    this.mesh.visible = this.now - this.last < lifetime
  }
}
