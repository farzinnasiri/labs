import * as T from 'three'
import { INSIDE } from './water.js'
import { sin, cos, TAU, PI, mix, min, max } from './math.js'

export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z)
export const rgb = (c) => [(c >> 16) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255]
export const tint = (c, f) => [c[0] * f, c[1] * f, c[2] * f]
export const blend = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]

// Compact, indexed geometry for the seabed and all attached life. Each vertex
// also carries its habitat material, amount of sway and baked local occlusion.
export class Batch {
  pos = []
  paint = []
  attrs = []
  tris = []
  point(p, c, type = 0, sway = 0, ao = 1) {
    this.pos.push(p.x, p.y, p.z)
    this.paint.push(c[0], c[1], c[2])
    this.attrs.push(type, sway, ao)
    return this.pos.length / 3 - 1
  }
  quad(a, b, c, d) {
    this.tris.push(a, b, d, b, c, d)
  }
  // Polygon mesh of concentric rings, with a user-defined point per sample.
  rings(rows, cols, fn, poles = false) {
    const start = this.pos.length / 3
    for (let i = 0; i <= rows; i++) {
      for (let j = 0; j < cols; j++) {
        fn(i / rows, (j * TAU) / cols, i, j)
        if (i) {
          const a = start + (i - 1) * cols + j
          const b = start + (i - 1) * cols + ((j + 1) % cols)
          // At a pole the whole ring is a single point. Avoid submitting
          // collapsed triangles on the thousands of tiny shells and pebbles.
          if (!poles || i > 1) this.tris.push(a, a + cols, b)
          if (!poles || i < rows) this.tris.push(a + cols, b + cols, b)
        }
      }
    }
  }
  ellipsoid(p, r, c, type, rows = 7, cols = 10, detail = null, amount = 0) {
    const q = V()
    const n = V()
    this.rings(
      rows,
      cols,
      (u, a) => {
        const h = (u - 0.5) * PI
        n.set(cos(h) * cos(a), sin(h), cos(h) * sin(a))
        q.copy(n).multiply(r).add(p)
        if (detail) detail(q, n, u, a, c)
        else this.point(q, c, type, amount, 0.72 + 0.28 * u)
      },
      true,
    )
  }
  tube(points, radii, colors, type = 3, sides = 6, sways = null, ao = 0.7) {
    let v = V(0, 0, 1)
    const dir = V(),
      u = V(),
      p = V()
    this.rings(points.length - 1, sides, (f, a, i, j) => {
      if (!j) {
        dir.subVectors(points[min(i + 1, points.length - 1)], points[max(i - 1, 0)]).normalize()
        if (Math.abs(v.dot(dir)) > 0.96) v.set(1, 0, 0)
        u.crossVectors(dir, v).normalize()
        v.crossVectors(u, dir).normalize()
      }
      p.copy(points[i])
        .addScaledVector(u, radii[i] * cos(a))
        .addScaledVector(v, radii[i] * sin(a))
      this.point(p, colors[i], type, sways?.[i] || 0, mix(ao, 1, f))
    })
  }
  geometry() {
    const geo = new T.BufferGeometry()
    geo.setIndex(this.tris)
    for (const [name, array] of [
      ['position', this.pos],
      ['aPaint', this.paint],
      ['aInfo', this.attrs],
    ]) {
      geo.setAttribute(name, new T.Float32BufferAttribute(array, 3))
    }
    geo.computeVertexNormals()
    return geo
  }
}

// Off-axis refraction and shadows use a second index on the very same vertex
// buffers. Preserve each colony's silhouette, skip grit and simplify the rings
// of sponges, rocks and thicker branches. No duplicate vertex allocations.
export class ReefBatch extends Batch {
  proxy = []

  point(p, c, type, sway = 0, ao = 1) {
    // The sediment skirt overlaps the inside bevel. Everything growing on
    // top must stay inside, even at the maximum bend allowed by reef.vert.
    if (type !== 1) {
      const limit = INSIDE - 0.003
      p.clampScalar(-limit, limit)
      const gap = limit - max(Math.abs(p.x), Math.abs(p.z))
      sway = min(sway, gap / 0.277)
    }
    return super.point(p, c, type, sway, ao)
  }

  proxyQuad(a, b, c, d) {
    this.proxy.push(a, b, d, b, c, d)
  }

  rings(rows, cols, fn, poles = false) {
    const first = this.pos.length / 3
    super.rings(rows, cols, fn, poles)
    if (rows < 2 || cols < 5 || (poles && rows <= 5)) return
    const bands = rows === 3 ? 2 : Math.ceil(rows / 2.5)
    const around = Math.max(3, Math.round(cols * 0.46))
    const sample = (i, j) =>
      first + Math.round((i * rows) / bands) * cols + (Math.round((j * cols) / around) % cols)
    for (let i = 0; i < bands; i++) {
      for (let j = 0; j < around; j++) {
        this.proxyQuad(sample(i, j), sample(i + 1, j), sample(i + 1, j + 1), sample(i, j + 1))
      }
    }
  }

  surfaces() {
    const full = this.geometry()
    const proxy = new T.BufferGeometry()
    for (const [name, attribute] of Object.entries(full.attributes)) proxy.setAttribute(name, attribute)
    proxy.setIndex(this.proxy)
    return { full, proxy }
  }
}
