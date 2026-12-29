import * as T from 'three'
import { Ice } from './ice.js'
import { sin, cos, abs, exp, clamp, min, max, mix } from './math.js'

export const INSIDE = 0.958
export const LEVEL = 0.57
const N = 112
const dx = (2 * INSIDE) / (N - 1)
const step = 1 / 180
const speed = 1.54
const pressure = speed ** 2 * step / dx
const calm = exp(-1.82 * step)

// Four traveling wind waves are separable. Precompute the x terms once
// and rotate them by a shared phase per row. The same ripples then need
// nine trigonometric evaluations per row instead of six per vertex.
const windColumns = new Float64Array(8 * N)
for (let i = 0; i < N; i++) {
  const x = i * dx - INSIDE
  const p = i * 8
  const b = 9.3 * x + 0.5 * sin(5 * x)
  windColumns[p] = 0.0016 * sin(6.7 * x)
  windColumns[p + 1] = 0.0016 * cos(6.7 * x)
  windColumns[p + 2] = 0.0011 * sin(b)
  windColumns[p + 3] = 0.0011 * cos(b)
  windColumns[p + 4] = 0.0012 * sin(5.2 * x)
  windColumns[p + 5] = 0.0012 * cos(5.2 * x)
  windColumns[p + 6] = 0.00087 * sin(17 * x)
  windColumns[p + 7] = 0.00087 * cos(17 * x)
}

// The grid and its velocity live in the vessel's frame. Free slip at the four
// walls, with the normal pressure gradient driven by gravity in that frame.
const lid = INSIDE - LEVEL - 0.004

// Raise the plane by the volume displaced at the lid. In each row the
// clipped heights form an arithmetic series. Sweep along the steeper axis.
function waterline(gx, gz) {
  const peak = (abs(gx) + abs(gz)) * INSIDE
  if (peak <= lid) return 0
  const across = max(abs(gx), abs(gz)) * dx
  const down = min(abs(gx), abs(gz)) * dx
  let offset = 0
  for (let pass = 0; pass < 3; pass++) {
    let excess = 0, free = N * N
    for (let j = 0; j < N; j++) {
      const high = peak + offset - lid - j * down
      if (high <= 0) break
      const count = min(N, Math.ceil(high / across))
      excess += count * (high - 0.5 * (count - 1) * across)
      free -= count
    }
    offset += (excess - offset * N * N) / free
  }
  return offset
}

export class Water {
  constructor() {
    this.ice = new Ice(N, INSIDE)
    this.h = new Float32Array(N * N)
    this.v = new Float32Array(N * N)
    // Face-centred discharge. Each face belongs to both adjacent cells,
    // so the volume leaving one always enters its neighbour.
    this.fluxX = new Float32Array(N * N)
    this.fluxZ = new Float32Array(N * N)
    this.data = new Float32Array(N * N * 4)
    this.foam = new Float32Array(N * N)
    this.flash = new Float32Array(N * N)
    this.lume = new T.DataTexture(this.flash, N, N, T.RedFormat, T.FloatType)
    this.lume.minFilter = this.lume.magFilter = T.LinearFilter
    this.panes = new Float32Array(N * 4 * 4)
    this.wet = new T.DataTexture(this.panes, N, 4, T.RGBAFormat, T.FloatType)
    this.wet.minFilter = this.wet.magFilter = T.LinearFilter
    this.texture = new T.DataTexture(this.data, N, N, T.RGBAFormat, T.FloatType)
    this.texture.minFilter = this.texture.magFilter = T.LinearFilter
    this.debt = 0
    this.energy = 0
    this.spill = 0
    this.head = new Float32Array(N * N)
    this.update(0, 0, 0, 0)
  }

  impulse(x, z, radius, power) {
    const { fluxX, fluxZ } = this
    const radius2 = radius * radius
    const xa = max(0, Math.floor((x + INSIDE - 3 * radius) / dx))
    const xb = min(N, Math.ceil((x + INSIDE + 3 * radius) / dx))
    for (let j = 0; j < N; j++) {
      const dz = j * dx - INSIDE - z
      if (abs(dz) > 3 * radius) continue
      for (let i = xa; i < xb; i++) {
        const ax = i * dx - INSIDE - x
        const k = j * N + i
        const impulse = 0.5 * power * (1 - this.ice.mask[k])
        const sx = ax + 0.5 * dx
        const sz = dz + 0.5 * dx
        if (i < N - 1) fluxX[k] += impulse * sx * exp(-(sx * sx + dz * dz) / radius2)
        if (j < N - 1) fluxZ[k] += impulse * sz * exp(-(ax * ax + sz * sz) / radius2)
      }
    }
  }

  throwSurge(strength = 1) {
    // Impart momentum across the entire tank with zero flow at the panes.
    for (let j = 0, k = 0; j < N; j++) {
      const z = 2 * j / (N - 1) - 1
      for (let i = 0; i < N; i++, k++) {
        const x = 2 * i / (N - 1) - 1
        this.fluxX[k] -= strength * (1 - x * x) * (0.56 + 0.19 * z + 0.064 * sin(7 * z + 2 * x))
        this.fluxZ[k] += strength * (1 - z * z) * (0.17 - 0.09 * x + 0.045 * cos(9 * x - z))
      }
    }
  }

  advance(gx, gz) {
    const { h, head, v, fluxX: x, fluxZ: z, ice } = this
    // Measure pressure relative to the sealed equilibrium so gravity
    // cannot keep pumping water uphill through a submerged lid.
    const offset = waterline(gx, gz)
    for (let j = 0, k = 0; j < N; j++) {
      const row = offset + gz * (j * dx - INSIDE) - gx * INSIDE
      for (let i = 0; i < N; i++, k++) head[k] = h[k] - min(lid, row + gx * dx * i)
    }
    const frozen = ice.amount > 0
    // A reduced active depth gives the correct long-wave speed in a
    // deep, short vessel. More water crosses the face under a high crest.
    for (let j = 0, p = 0; j < N; j++) {
      for (let i = 0; i < N; i++, p++) {
        const y = h[p]
        if (i < N - 1) {
          const slope = head[p + 1] - head[p]
          const depth = max(0.24, 1 + 0.46 * (h[p + 1] + y))
          const push = pressure * depth * slope
          const drag = frozen ? 1 - max(ice.mask[p], ice.mask[p + 1]) : 1
          x[p] = clamp((x[p] - push) * calm * drag, -1.28, 1.28)
        }
        if (j < N - 1) {
          const slope = head[p + N] - head[p]
          const depth = max(0.24, 1 + 0.46 * (h[p + N] + y))
          const push = pressure * depth * slope
          const drag = frozen ? 1 - max(ice.mask[p], ice.mask[p + N]) : 1
          z[p] = clamp((z[p] - push) * calm * drag, -1.28, 1.28)
        }
      }
    }
    // A limited diffusion flux rounds breaking faces. Compute the rate
    // everywhere before advancing the surface so the stencil is symmetric.
    for (let j = 0, p = 0; j < N; j++) {
      for (let i = 0; i < N; i++, p++) {
        const y = head[p]
        const flow = (i ? x[p - 1] : 0) - x[p] + (j ? z[p - N] : 0) - z[p]
        const curve = (i ? head[p-1] : y) + (i < N-1 ? head[p+1] : y)
          + (j ? head[p-N] : y) + (j < N-1 ? head[p+N] : y) - 4*y
        v[p] = clamp(flow / dx + curve * 15, -4.7, 4.7) * (frozen ? 1 - ice.mask[p] : 1)
      }
    }
    let mean = 0
    for (let i = 0; i < h.length; i++) {
      let y = h[i] + v[i] * step
      if (frozen) y *= 1 - 0.031 * ice.mask[i]
      if (y > lid || y < -0.91) {
        y = clamp(y, -0.91, lid)
        v[i] = (y - h[i]) / step
        x[i] *= 0.83
        z[i] *= 0.83
      }
      h[i] = y
      mean += y
    }
    // Distribute the displacement of cells touching the sealed lid.
    mean /= h.length
    for (let i = 0; i < h.length; i++) h[i] -= mean
  }

  update(dt, time, slopeX, slopeZ) {
    this.ice.update(dt)
    this.debt += min(dt, 0.055)
    while (this.debt >= step) {
      this.advance(slopeX, slopeZ)
      this.debt -= step
    }
    const { h, data, v, foam } = this
    const decay = exp(-2.2 * dt)
    const fading = exp(-1.61 * dt)
    let energy = 0
    let spike = 0
    const t = time
    const w = windColumns
    for (let j = 0, p = 0; j < N; j++) {
      const z = j * dx - INSIDE
      const a = 3.8 * z - 1.95 * t + 0.4 * cos(4 * z - t)
      const b = -6.5 * z + 2.45 * t
      const c = 11 * z + 2.8 * t
      const d = 15 * z - 3 * t
      const ca = cos(a),
        sa = sin(a),
        cb = cos(b),
        sb = sin(b)
      const cc = cos(c),
        sc = sin(c),
        cd = cos(d),
        sd = sin(d)
      for (let i = 0; i < N * 8; i += 8, p++) {
        const r =
          w[i] * ca +
          w[i + 1] * sa +
          w[i + 2] * cb +
          w[i + 3] * sb +
          w[i + 4] * cc +
          w[i + 5] * sc +
          w[i + 6] * cd +
          w[i + 7] * sd
        data[p * 4] = min(INSIDE - 0.0005, LEVEL + h[p] + r * (1 - this.ice.mask[p]))
        energy += v[p] * v[p]
        spike = max(spike, abs(v[p]))
      }
    }
    for (let j = 0, p = 0; j < N; j++) {
      for (let i = 0; i < N; i++, p += 4) {
        const x = (data[i ? p - 4 : p] - data[i === N - 1 ? p : p + 4]) / (2 * dx)
        const z = (data[j ? p - 4 * N : p] - data[j === N - 1 ? p : p + 4 * N]) / (2 * dx)
        data[p + 1] = x
        data[p + 2] = z
        const k = p / 4
        const speed = abs(v[k])
        const wall = i < 3 || i > N - 4 || j < 3 || j > N - 4
        // Whitecaps form on the rising side of a steep crest. Leave the
        // receding trough darker, with a lace of older bubbles on the walls.
        const steep = min(3, x * x + z * z) * min(1, speed * 1.65)
        const stress = speed * (wall ? 0.86 : 0.53) + 0.38 * steep
        const rise = clamp((h[k] - 0.012) * 7, 0, 1)
        const breaker = rise * max(0, 0.64 * v[k] + 0.83 * steep - 0.41)
        const source = max(0, stress - 0.68) * 2.84 + breaker * 5.45
        foam[k] = min(1, foam[k] * decay + dt * source)
        data[p + 3] = foam[k]
        const excited = max(0, speed - 0.08) * 0.73
        this.flash[k] = min(1, max(excited, this.flash[k] * fading))
      }
    }
    this.runup(dt)
    this.lume.needsUpdate = true
    this.energy = sqrtMean(energy, h.length)
    this.spill = spike
    this.texture.needsUpdate = true
  }

  // A thin sheet retains vertical momentum after the bulk water turns
  // around. Each column stores its lip height, speed, thickness and high
  // water mark. The last channel outlives the sheet and feeds the beads.
  runup(dt) {
    const { panes: w, data, v } = this
    const dry = exp(-dt * 3.42)
    for (let face = 0; face < 4; face++) {
      for (let i = 0; i < N; i++) {
        const k = face === 0 ? (N - 1) * N + i : face === 1 ? N - 1 + i * N : face === 2 ? i : i * N
        const n = (face * N + i) * 4
        const h = data[4 * k]
        const foam = data[4 * k + 3]
        let top = w[n],
          speed = w[n + 1],
          thick = w[n + 2] * dry
        const surge = max(0, v[k] - 0.16)
        const stress = min(1, surge * 0.61 + foam * 0.57)
        const lip = top - h
        if (lip < 0.042) {
          speed = max(speed, min(2.23, surge * (0.95 + 0.18 * foam)))
          thick = max(thick, stress)
        }
        speed = max(-1.68, speed - dt * 4.71)
        top += speed * dt
        if (top > INSIDE - 0.003) {
          top = INSIDE - 0.003
          speed = min(0, -0.106 * speed)
        }
        if (top < h || !dt) {
          top = h
          speed = max(0, speed)
        }
        const drying = dt * (0.105 + 0.022 * sin(i * 0.27 + face))
        w[n] = top
        w[n + 1] = speed
        w[n + 2] = thick
        w[n + 3] = max(h, top, w[n + 3] - drying)
      }
      // Surface tension shares momentum between neighbouring rivulets.
      // Keep the old left-hand sample so the pass is symmetric in x.
      let left = w[face * N * 4],
        leftSpeed = w[face * N * 4 + 1]
      const weight = min(0.263, dt * 11.4)
      for (let i = 0; i < N; i++) {
        const n = (face * N + i) * 4
        const after = i < N - 1 ? n + 4 : n
        const y = w[n],
          speed = w[n + 1]
        const k = face === 0 ? (N - 1) * N + i : face === 1 ? N - 1 + i * N : face === 2 ? i : i * N
        w[n] = max(data[k * 4], y + (left + w[after] - 2 * y) * weight)
        w[n + 1] = speed + (leftSpeed + w[after + 1] - 2 * speed) * weight * 0.88
        w[n + 3] = max(w[n], w[n + 3])
        left = y
        leftSpeed = speed
      }
    }
    this.wet.needsUpdate = true
  }

  // A splash excites a cluster of short waves at the point of impact.
  // Space and rapid reversals seed the smaller crests of the next breaker.
  splash(x, z, power) {
    for (let i = 0; i < 5; i++) {
      const a = i * 2.39996 + x * 17 - z * 11
      const r = 0.046 + 0.0256 * i
      const u = clamp(x + r * cos(a), -0.947, 0.947)
      const w = clamp(z + r * sin(a), -0.947, 0.947)
      this.impulse(u, w, 0.063 + 0.018 * (i % 3), power * (i % 2 ? 0.51 : -0.43))
    }
  }

  // Sample local travel direction and upward velocity for the spray.
  front(x, z) {
    const i = clamp(Math.round((x + INSIDE) / dx), 0, N - 1)
    const j = clamp(Math.round((z + INSIDE) / dx), 0, N - 1)
    const k = j * N + i
    return [this.data[k * 4 + 1], this.data[k * 4 + 2], this.v[k], this.fluxX[k], this.fluxZ[k]]
  }

  // A spray drop hitting the wall extends the wet track above the bulk wave.
  cling(x, y, z) {
    const front = abs(z) > abs(x)
    const face = front ? (z > 0 ? 0 : 2) : (x > 0 ? 1 : 3)
    const column = Math.round(((front ? x : z) / INSIDE + 1) * (N - 1) / 2)
    const i = (face * N + clamp(column, 0, N - 1)) * 4
    this.panes[i + 3] = max(this.panes[i + 3], y)
  }

  height(x, z) {
    const i = clamp((x + INSIDE) / dx, 0, N - 1.001)
    const j = clamp((z + INSIDE) / dx, 0, N - 1.001)
    const p = (Math.floor(i) + N * Math.floor(j)) * 4
    const { data: a } = this
    const u = i % 1
    return mix(mix(a[p], a[p + 4], u), mix(a[p + 4 * N], a[p + 4 * N + 4], u), j % 1)
  }
}
function sqrtMean(sum, count) {
  return Math.sqrt(sum / count)
}
