import * as T from 'three'
import { sin, cos, TAU, random, smooth, mix, clamp } from './math.js'
import { INSIDE } from './water.js'

// Clip the square to the region closer to p than to any other seed. This
// gives neighbour cells exactly the same boundary. We use each outline
// twice, first for hairline faults, then for a separate, solid piece of ice.
function cell(p, seeds) {
  const r = INSIDE
  let polygon = [
    [-r, -r],
    [r, -r],
    [r, r],
    [-r, r],
  ]
  for (const other of seeds) {
    if (other === p) continue
    const nx = other[0] - p[0],
      ny = other[1] - p[1]
    const c = 0.5 * (nx * (other[0] + p[0]) + ny * (other[1] + p[1]))
    const next = []
    let prev = polygon.at(-1)
    let a = prev[0] * nx + prev[1] * ny - c
    for (const cur of polygon) {
      const b = cur[0] * nx + cur[1] * ny - c
      if (a < 0 !== b < 0) {
        const t = a / (a - b)
        next.push([prev[0] + t * (cur[0] - prev[0]), prev[1] + t * (cur[1] - prev[1])])
      }
      if (b <= 0) next.push(cur)
      prev = cur
      a = b
    }
    polygon = next
  }
  return fracture(polygon, p)
}

// The two seeds sharing a side have the same midpoint projection and
// opposite signed distance to that side. Use only those shared quantities
// and world coordinates so each chip fits its neighbouring edge exactly.
function fracture(polygon, center) {
  const ring = []
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i],
      b = polygon[(i + 1) % polygon.length]
    ring.push(a)
    const dx = b[0] - a[0],
      dz = b[1] - a[1]
    const len = Math.hypot(dx, dz)
    if (len < 0.056) continue
    const ux = dx / len,
      uz = dz / len
    const fx = center[0] - a[0],
      fz = center[1] - a[1]
    const normalDistance = Math.abs(fx * uz - fz * ux)
    const axial = fx * ux + fz * uz
    const count = Math.min(6, Math.ceil(len / 0.033))
    const reach = Math.max(Math.abs(axial), Math.abs(len - axial))
    // Bound the change of slope to keep each triangle facing upward,
    // including thin slivers along nearly coincident seeds.
    const bound = Math.min(0.012, 0.065 * len, (0.42 * normalDistance * len) / (count * reach))
    const sign = dx < 0 ? -1 : 1
    for (let j = 1; j < count; j++) {
      const x = a[0] + (dx * j) / count,
        z = a[1] + (dz * j) / count
      const extent = Math.max(0, INSIDE - Math.max(Math.abs(x), Math.abs(z)))
      const rough = sin(223.14 * x + 172.16 * z) * 0.61 + cos(118.56 * x - 203.2 * z) * 0.37
      const displace = sign * rough * Math.min(bound, extent * 0.72)
      ring.push([x - uz * displace, z + ux * displace])
    }
  }
  return ring
}

export function iceCells() {
  const rng = random(99242)
  const seeds = []
  for (let i = 0; i < 100; i++) {
    const p = [rng(-0.95, 0.95), rng(-0.95, 0.95)]
    seeds.push(p)
    // Fine shatter close to a few large plates.
    if (rng() < 0.21) {
      for (let j = 0; j < 3; j++) {
        const a = rng(0, TAU)
        seeds.push([p[0] * 0.91 + 0.076 * cos(a), p[1] * 0.91 + 0.076 * sin(a)])
      }
    }
  }
  return seeds.map((center) => ({ center, polygon: cell(center, seeds), seed: rng() }))
}

function atlas(size) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.fillStyle = 'black'
  ctx.fillRect(0, 0, size, size)
  const texture = new T.CanvasTexture(canvas)
  texture.flipY = false
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.magFilter = T.LinearFilter
  return { ctx, texture }
}

// A frost plume has a leading spine with side needles of unequal length.
// Only the larger spines split again. A small change in axis along the
// branch makes each plume bend in the direction in which it grew.
function fern(ctx, rng, x, y, angle, length, order) {
  const count = order ? Math.ceil(Math.min(19, length / 8)) + 2 : 1
  const bend = rng(-0.33, 0.33) / count,
    pitch = rng(0.71, 1.08)
  const leaning = rng(-0.29, 0.29)
  for (let i = 0; i < count; i++) {
    angle += bend + rng(-0.052, 0.052)
    const vx = x + (cos(angle) * length) / count
    const vy = y + (sin(angle) * length) / count
    ctx.moveTo(x, y)
    ctx.lineTo(vx, vy)
    if (order && length > 10) {
      for (const sign of [-1, 1]) {
        if (rng() < 0.13) continue
        const reach = (1 - i / count) * length * rng(0.16, 0.43) * (1 + sign * leaning)
        if (reach > 1.1) fern(ctx, rng, vx, vy, angle + sign * pitch + rng(-0.11, 0.09), reach, order - 1)
      }
    }
    x = vx
    y = vy
  }
}

// The dark fissure and the very thin face beside it are separate channels.
// The same pattern is rotated, reflected and revealed from a different
// origin for each impact. Neither the tip nor the strike emits light.
export function fractureTexture() {
  const n = 768
  const { ctx, texture } = atlas(n)
  const rng = random(129842)
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineCap = 'round'
  function fissure(x, y, axis, span, width, order) {
    const count = Math.ceil(span / (order === 2 ? 19 : 12))
    let heading = axis
    for (let i = 0; i < count; i++) {
      const progress = i / count
      heading += 0.46 * (axis - heading) + rng(-0.44, 0.44)
      const length = (span / count) * rng(0.56, 1.37)
      const nx = x + length * cos(heading),
        ny = y + length * sin(heading)
      const w = width * (1 - 0.66 * progress) * rng(0.81, 1.32)
      ctx.lineWidth = w
      ctx.strokeStyle = 'rgb(218,0,0)'
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(nx, ny)
      ctx.stroke()
      ctx.strokeStyle = 'rgb(0,201,0)'
      ctx.lineWidth = w * 0.69
      ctx.beginPath()
      ctx.moveTo(x - 1.11, y + 1.23)
      ctx.lineTo(nx - 1.11, ny + 1.23)
      ctx.stroke()
      if (order && i > 0 && progress < 0.83 && rng() < (order === 2 ? 0.29 : 0.21)) {
        const direction = rng() < 0.5 ? 1 : -1
        fissure(
          nx,
          ny,
          heading + direction * rng(0.47, 1.27),
          span * (1 - progress) * rng(0.24, 0.54),
          w * 0.69,
          order - 1,
        )
      }
      x = nx
      y = ny
    }
  }
  fissure(n / 2, n / 2, -0.37, 337, 2.95, 2)
  fissure(n / 2, n / 2, 2.84, 320, 2.73, 2)
  fissure(n / 2, n / 2, 0.84, 208, 2.24, 2)
  fissure(n / 2, n / 2, 4.41, 117, 1.85, 1)
  return texture
}

// A fixed, locally drawn atlas. Red is fern frost, green is a fine fracture
// network, and blue is the optical variation from one facet to the next.
export function frostTexture(cells) {
  const n = 1024
  const { ctx, texture } = atlas(n)
  const rng = random(55104)
  const uv = (x) => (x / (INSIDE * 2) + 0.5) * n
  for (const { polygon, seed } of cells) {
    ctx.beginPath()
    for (const [x, y] of polygon) ctx.lineTo(uv(x), uv(y))
    ctx.closePath()
    ctx.fillStyle = 'rgb(0,0,' + Math.floor(seed * 204 + 26) + ')'
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'lighter'
  for (const { polygon, seed } of cells) {
    ctx.beginPath()
    for (const [x, y] of polygon) ctx.lineTo(uv(x), uv(y))
    ctx.closePath()
    ctx.lineWidth = 0.46 + 0.64 * seed
    ctx.strokeStyle = 'rgb(0,120,0)'
    ctx.stroke()
  }
  // Large interlocking plumes start directly against each pane. Stagger
  // the roots along the edge, with smaller, sparse interior nucleations.
  for (let i = 0; i < 335; i++) {
    const edge = i < 236
    const face = i % 4
    const origin = rng(0, n)
    const x = edge ? [0, origin, n, origin][face] : rng(0, n)
    const y = edge ? [origin, 0, origin, n][face] : rng(0, n)
    const direction = edge ? (face * TAU) / 4 + rng(-0.73, 0.73) : rng(0, TAU)
    const length = edge ? 24 + Math.pow(rng(), 1.86) * 302 : rng(14, 86)
    ctx.beginPath()
    fern(ctx, rng, x, y, direction, length, 2)
    if (edge && rng() < 0.29) fern(ctx, rng, x, y, direction + rng(-0.56, 0.54), length * rng(0.36, 0.83), 2)
    ctx.lineWidth = rng(0.67, 1.72)
    ctx.strokeStyle = 'rgb(' + Math.floor(rng(64, 185)) + ',0,0)'
    ctx.stroke()
  }
  return texture
}

const grid = 7
const stride = grid * 2

// A coarse flow field filters the capillary ripples. Driving every chip
// from a different high-frequency slope can pull a narrow tip inside out.
function flowAt(field, i, u, v) {
  const a = mix(field[i], field[i + 2], u)
  const b = mix(field[i + stride], field[i + stride + 2], u)
  return mix(a, b, v)
}

// Every corner or chip on a fault has one horizontal location shared
// by its neighbours. The top and side vertices have different normals
// but reference that same point in the moving sheet.
export class FloeGeometry extends T.BufferGeometry {
  constructor(cells) {
    super()
    const pos = [],
      origins = [],
      attrs = [],
      indices = [],
      points = [],
      slots = [],
      fans = []
    const ids = new Map()
    const node = ([x, z]) => {
      // Cell clipping can give two representations a few ulps apart.
      const key = Math.round(x * 1e7) + ',' + Math.round(z * 1e7)
      if (!ids.has(key)) {
        ids.set(key, points.length)
        points.push(x, z)
      }
      return ids.get(key)
    }
    for (const { polygon, center, seed } of cells) {
      const midpoint = node(center)
      function vertex(i, e, h, side) {
        pos.push(points[i], h, points[i + 1])
        origins.push(center[0], center[1], seed)
        attrs.push(e, side)
        slots.push(i, midpoint)
        return pos.length / 3 - 1
      }
      const root = vertex(midpoint, 0, 0, 0)
      const thickness = 0.024 + 0.024 * seed
      const ring = polygon.map(node)
      for (const i of ring) {
        vertex(i, 1, 0, 0)
        vertex(i, 1, 0, 1)
        vertex(i, 1, -thickness, 1)
      }
      for (let j = 0; j < ring.length; j++) {
        const next = (j + 1) % ring.length
        const a = root + 1 + 3 * j,
          b = root + 1 + 3 * next
        indices.push(root, a, b, a + 1, b + 1, a + 2, b + 1, b + 2, a + 2)
        fans.push(midpoint, ring[j], ring[next])
      }
    }
    this.rest = new Float32Array(points)
    this.sheet = this.rest.slice()
    this.slots = new Uint16Array(slots)
    this.fans = new Uint16Array(fans)
    this.current = new Float32Array(stride * grid)
    this.weights = new Float32Array(points.length)
    this.coarse = new Uint8Array(points.length / 2)
    const gridAt = (x) => clamp((x / INSIDE + 1) * 0.5 * (grid - 1), 0, grid - 1.00001)
    for (let k = 0; k < points.length; k += 2) {
      const u = gridAt(points[k]),
        v = gridAt(points[k + 1])
      this.coarse[k / 2] = Math.floor(u) * 2 + Math.floor(v) * stride
      this.weights[k] = u % 1
      this.weights[k + 1] = v % 1
    }
    this.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    this.setAttribute('aCenter', new T.Float32BufferAttribute(origins, 3))
    this.setAttribute('aIce', new T.Float32BufferAttribute(attrs, 2))
    this.setAttribute(
      'aRaft',
      new T.BufferAttribute(new Float32Array(slots.length * 2), 4).setUsage(T.DynamicDrawUsage),
    )
    this.setIndex(indices)
    this.upload()
  }

  // With the outside of this triangulated square fixed to the four panes,
  // positive signed area for every wedge prevents the sheet folding over
  // itself. Contracting a plate about its own fan center then leaves the
  // entire plate, including its vertical sides, inside its original wedges.
  oriented() {
    const a = this.sheet,
      t = this.fans
    for (let i = 0; i < t.length; i += 3) {
      const c = t[i],
        p = t[i + 1],
        q = t[i + 2]
      if ((a[p] - a[c]) * (a[q + 1] - a[c + 1]) <= (a[p + 1] - a[c + 1]) * (a[q] - a[c])) return false
    }
    return true
  }

  update(water, gx, gz) {
    const { sinceBreak: t, origin: o } = water.ice
    const impact = 0.72 * smooth(0, 0.27, t)
    const pulse = 0.067 * Math.exp(-t * 0.91)
    const xFlow = -0.148 * gx + 0.045 * sin(t * 1.41),
      zFlow = -0.148 * gz + 0.037 * cos(t * 1.24)
    const { rest: r, sheet: s, current, coarse, weights } = this
    for (let j = 0, k = 0; j < grid; j++)
      for (let i = 0; i < grid; i++, k += 2) {
        const x = INSIDE * ((2 * i) / (grid - 1) - 1),
          z = INSIDE * ((2 * j) / (grid - 1) - 1)
        current[k] = 0.086 * (water.height(x - 0.221, z) - water.height(x + 0.221, z))
        current[k + 1] = 0.086 * (water.height(x, z - 0.221) - water.height(x, z + 0.221))
      }
    const inv = 1 / (INSIDE * INSIDE)
    for (let k = 0; k < r.length; k += 2) {
      const x = r[k],
        z = r[k + 1]
      const dx = x - o.x,
        dz = z - o.y
      const radius = Math.sqrt(dx * dx + dz * dz + 0.054)
      const push = (pulse * (1 + 0.29 * sin(7 * radius - 4 * t))) / radius
      const i = coarse[k / 2],
        u = weights[k],
        v = weights[k + 1]
      const currentX = flowAt(current, i, u, v)
      const currentZ = flowAt(current, i + 1, u, v)
      const flowX = xFlow + dx * push + currentX + 0.039 * sin(z * 2.9 + t * 1.47)
      const flowZ = zFlow + dz * push + currentZ + 0.032 * cos(x * 3.1 - t * 1.11)
      s[k] = x + impact * Math.max(0, 1 - x * x * inv) * flowX
      s[k + 1] = z + impact * Math.max(0, 1 - z * z * inv) * flowZ
    }
    // A very narrow chip can turn inside out under an extreme gradient.
    // Back off the displacement coherently, preserving the shared edges.
    let scale = 1
    while (!this.oriented() && scale > 0.125) {
      for (let i = 0; i < s.length; i++) s[i] = 0.5 * (s[i] + r[i])
      scale *= 0.5
    }
    if (scale === 0.125 && !this.oriented()) {
      s.set(r)
      scale = 0
    }
    this.upload()
    return scale
  }

  upload() {
    const { slots, sheet } = this
    const attr = this.attributes.aRaft
    const values = attr.array
    for (let i = 0; i < slots.length; i++) {
      const k = slots[i]
      values[i * 2] = sheet[k]
      values[i * 2 + 1] = sheet[k + 1]
    }
    attr.needsUpdate = true
  }
}
