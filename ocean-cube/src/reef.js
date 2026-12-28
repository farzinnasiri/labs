import { ReefBatch, V, rgb, tint, blend } from './geometry.js'
import { random, sin, cos, PI, TAU, abs, exp, clamp, mix, max, min, pow, sqrt, smooth } from './math.js'
import { garden, shadeSeabed } from './garden.js'
import { INSIDE } from './water.js'

const e = INSIDE + 0.001
const mound = (x, z, cx, cz, r) => exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r))
export function bed(x, z) {
  const u = x + 0.19 * sin(z * 5) + 0.28 * z,
    v = z - 0.11 * sin(x * 3)
  const trench = 1 - smooth(0.056, 0.373, abs(x - 0.247 * z - 0.085 * sin(5 * z)))
  const abyss = smooth(0.392, -0.188, z) * trench
  return max(
    -0.948,
    -0.798 -
      0.174 * abyss +
      0.105 * mound(x, z, -0.48, 0.06, 0.47) +
      0.093 * mound(x, z, 0.51, -0.47, 0.53) +
      0.038 * sin(3.43 * v - 0.4) * cos(3 * u) +
      0.017 * cos(9 * v + 3 * u) +
      0.012 * sin(6.6 * x - 5.8 * z) +
      0.0043 * cos(40 * v + 3 * u) +
      0.015 * sin(4.32 * u + 2.7 * v),
  )
}

const pearl = rgb(0xffebbd),
  ochre = rgb(0xcea979),
  wine = rgb(0x814948)
const basalt = rgb(0x514b55),
  moss = rgb(0x64705a),
  plum = rgb(0x985e6a)
const piles = [
  [-0.57, 0.026, 0.267, 0.3, 0.275],
  [-0.72, -0.16, 0.22, 0.33, 0.23],
  [-0.44, -0.13, 0.207, 0.19, 0.236],
  [-0.71, 0.295, 0.176, 0.17, 0.227],
  [-0.36, 0.15, 0.167, 0.112, 0.187],
  [-0.53, 0.39, 0.188, 0.128, 0.16],
  [0.48, -0.55, 0.283, 0.245, 0.31],
  [0.73, -0.37, 0.19, 0.17, 0.161],
  [0.32, -0.31, 0.17, 0.109, 0.203],
  [0.72, 0.425, 0.142, 0.093, 0.162],
  [0.59, 0.52, 0.094, 0.061, 0.118],
  [-0.11, -0.727, 0.211, 0.144, 0.184],
]

function sand(b, rng) {
  const n = 126,
    p = V()
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = ((i / n) * 2 - 1) * e,
        z = ((j / n) * 2 - 1) * e,
        y = bed(x, z)
      let ao = 1
      for (const [a, d, r, h, t] of piles) {
        const dx = (x - a) / r,
          dz = (z - d) / t
        ao *= 1 - 0.78 * exp(-0.79 * (dx * dx + dz * dz))
      }
      ao *= shadeSeabed(x, z)
      ao *= 1 - 0.73 * smooth(0.311, -0.457, z) * smooth(-0.792, -0.946, y)
      const c = blend(ochre, pearl, 0.57 + 0.2 * sin(12 * x - 13 * z) + 0.15 * sin(z * 22 + 5 * x))
      const k = b.point(p.set(x, y, z), c, 1, 0, ao)
      if (i > 0 && j > 0) b.quad(k - n - 2, k - 1, k, k - n - 1)
      if (i && j && i % 3 === 0 && j % 3 === 0) {
        const prev = k - 3 * (n + 1)
        b.proxyQuad(prev - 3, k - 3, k, prev)
      }
    }
  for (let f = 0; f < 4; f++) {
    for (let i = 0; i <= n; i++) {
      const s = ((i / n) * 2 - 1) * e
      const x = [-e, s, e, s][f],
        z = [s, e, s, -e][f],
        y = bed(x, z)
      for (let j = 0; j < 10; j++) {
        const d = j / 9
        const stripe = 0.039 * cos(19.2 * s - j * 0.38) + 0.052 * sin(6.6 * s + 0.65 * j)
        const c = blend(rgb(0x6a483d), pearl, pow(d, 0.82) + stripe)
        const k = b.point(p.set(x, mix(-0.961, y, d), z), c, 1, 0, 0.49 + 0.44 * d)
        if (i && j) b.quad(k - 11, k - 1, k, k - 10)
      }
    }
  }
  // A scatter of shell grit and tiny broken pieces of reef.
  for (let i = 0; i < 1570; i++) {
    const x = rng(-0.917, 0.917),
      z = rng(-0.917, 0.917)
    const size = 0.0017 + pow(rng(), 4) * 0.0105
    const c = blend(ochre, pearl, rng())
    b.ellipsoid(
      V(x, bed(x, z), z),
      V(size, size * rng(0.32, 0.68), size * rng(0.54, 1.3)),
      rng() < 0.22 ? basalt : c,
      2,
      3,
      4,
    )
  }
}

function boulder(b, rng, x, z, w, h, d) {
  // Reserve a channel over the tallest outcrops for the fluke stroke.
  if (h > 0.15) h = 0.15 + (h - 0.15) * 0.44
  const y = bed(x, z) + h * 0.39
  const p = V(x, y, z)
  const base = blend(basalt, moss, rng(0.02, 0.85))
  const k = rng(0, 26)
  b.ellipsoid(p, V(w, h, d), base, 2, 17, 28, (q, n, t, a) => {
    const u = n.x,
      v = n.y,
      s = n.z
    const broad = sin(4.9 * u + 3.1 * s + 2.7 * v + k) * cos(3.7 * v - 4 * s + u)
    const fine = sin(8 * u - 7.5 * v + 6 * s) * sin(9 * s + 4 * u + 7 * v)
    const f = 1 + 0.206 * broad + 0.106 * fine + 0.053 * sin(14 * u + 9 * s) * cos(17.5 * v - 7 * s)
    q.sub(p).multiplyScalar(f).add(p)
    const lichen = pow(0.5 + 0.5 * sin(u * 8.15 + v * 5 - 3 * s) * cos(6.63 * v + 8.1 * s), 3)
    const c = blend(base, plum, lichen * 0.94)
    b.point(q, tint(c, 0.73 + 0.27 * smooth(-0.32, 0.37, v) + 0.14 * fine), 2, 0, 0.51 + 0.42 * t)
  })
  for (let i = 0; i < 33; i++) {
    const a = rng(0, TAU),
      v = rng(-0.09, 0.86)
    const r = rng(0.009, 0.035)
    const q = V(x + cos(a) * w * sqrt(1 - v * v), y + h * v, z + sin(a) * d * sqrt(1 - v * v))
    b.ellipsoid(q, V(r, r * rng(0.5, 1.1), r * 0.76), blend(base, wine, rng(0.1, 0.77)), 2, 4, 6)
  }
}

function acropora(b, rng, p, size, c, width = 0.9) {
  // Sink a rough calcified trunk into the rock. The first five forks share
  // a narrow neck, so their bases still meet when seen through the sides.
  const base = p.clone()
  base.y -= size * 0.72
  const shoulder = p.clone().lerp(base, 0.31)
  shoulder.x += size * 0.067
  b.tube(
    [base, shoulder, p, p.clone().add(V(0, size * 0.05, 0))],
    [0.23, 0.19, 0.099, 0.037].map((r) => r * size),
    [tint(c, 0.18), tint(c, 0.44), tint(c, 0.62), tint(c, 0.78)],
    3,
    6,
  )
  const tip = blend(c, rgb(0xffddbc), 0.74)
  const grow = (root, dir, len, r, k, f) => {
    const joint = root.clone().addScaledVector(dir, len * 0.5)
    joint.x += rng(-0.17, 0.17) * len
    joint.z += rng(-0.17, 0.17) * len
    const end = root.clone().addScaledVector(dir, len)
    const col = blend(tint(c, 0.54), c, f)
    const pale = blend(c, tip, rng(0.29, 0.83))
    const last = end.clone().addScaledVector(dir, r * 0.68)
    if (!k) {
      // The final twigs are only a pixel or two wide. A three-sided cap
      // keeps the pale tip and avoids a fourth, invisible middle ring.
      b.tube([root, end, last], [r, r * 0.71, r * 0.16], [col, pale, tip], 3, 3)
      return
    }
    b.tube([root, joint, end], [r, r * 0.9, r * 0.73], [col, blend(col, c, 0.6), c], 3, k === 2 ? 5 : 4)
    const angle = rng(0, TAU)
    const count = k > 1 ? 3 : 2
    for (let i = 0; i < count; i++) {
      const a = angle + (i * TAU) / count + rng(-0.5, 0.5)
      const spread = rng(0.32, 0.91) * width
      const d = dir
        .clone()
        .multiplyScalar(0.58)
        .add(V(cos(a) * spread, rng(0.15, 0.55), sin(a) * spread))
        .normalize()
      grow(i === 2 ? joint : end, d, len * rng(0.53, 0.88), r * rng(0.59, 0.82), k - 1, min(1, f + 0.34))
    }
  }
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU
    grow(
      p,
      V(cos(a) * rng(0.39, 0.91) * width, rng(0.55, 0.95), sin(a) * rng(0.45, 0.99) * width).normalize(),
      size * rng(0.25, 0.48),
      size * 0.072,
      2,
      0.18,
    )
  }
}

function plate(b, rng, p, r, col, foot) {
  const k = rng(0, TAU)
  const edge = blend(col, rgb(0xffe6bf), rng(0.34, 0.73))
  const lift = rng(-0.23, 0.26)
  // Montipora grows out of the side of the stack, with a folded rim and
  // darker underside. Branch the foot back to the center of the colony.
  const neck = p
    .clone()
    .lerp(foot, 0.38)
    .add(V(0, -r * 0.26, 0))
  b.tube(
    [foot, neck, p],
    [r * 0.37, r * 0.29, r * 0.21],
    [tint(col, 0.18), tint(col, 0.36), tint(col, 0.58)],
    3,
    5,
  )
  const rings = [0, 0.18, 0.38, 0.56, 0.73, 0.886, 0.968, 1, 0.98, 0.79, 0.51, 0.22, 0]
  b.rings(
    rings.length - 1,
    20,
    (_, a, i) => {
      const t = rings[i]
      const l = t * r * (1 + 0.124 * cos(a * 5 + k) + 0.063 * sin(a * 8 - k))
      const y =
        0.21 * pow(t, 1.7) +
        lift * t * sin(a + k) +
        t * (0.092 * cos(a * 3 + k) + 0.06 * cos(a * 6)) +
        0.019 * t * t * cos(13 * a + k)
      const depth = i > 7 ? 0.041 + 0.122 * (1 - t) : i === 7 ? 0.013 : 0
      const q = V(cos(a) * l, (y - depth) * r, sin(a) * l).add(p)
      const c = i > 7 ? tint(col, 0.39 + 0.24 * t) : i > 5 ? edge : tint(col, 0.49 + 0.53 * t)
      b.point(q, c, 3, 0, 0.55 + 0.42 * t)
    },
    true,
  )
}

function grass(b, rng, x, z, h, r, number = 18) {
  const upper = rgb(0x99b54c),
    lower = rgb(0x195343)
  for (let i = 0; i < number; i++) {
    const a = rng(0, TAU),
      l = rng(0.4, 1) * h,
      w = rng(0.0026, 0.0093)
    const root = V(x + rng(-r, r), 0, z + rng(-r, r))
    root.y = bed(root.x, root.z) - 0.01
    const spread = rng(0.16, 0.88)
    const c = blend(upper, rgb(0x38af8e), rng())
    for (let j = 0; j <= 9; j++) {
      const t = j / 9,
        d = l * (spread * t * t + 0.06 * sin(t * 7 + a) * t)
      const p = V(d * cos(a), l * t * (1 - 0.28 * spread * t), d * sin(a)).add(root)
      const width = w * (0.6 + 0.5 * sin(t * PI)) * (1 - pow(t, 4))
      const q = V(cos(a + t), 0.09, sin(a + t)).multiplyScalar(width)
      const paint = blend(lower, c, t)
      const k = b.point(p.clone().sub(q), paint, 4, t * t * l * 2, 0.55 + 0.44 * t)
      b.point(p.clone().add(q), tint(paint, 0.76), 4, t * t * l * 2, 0.55 + 0.44 * t)
      if (j) b.quad(k - 2, k - 1, k + 1, k)
      if (j && j % 3 === 0) b.proxyQuad(k - 6, k - 5, k + 1, k)
    }
  }
}

// Index the rock surfaces once. A vertical ray through each
// holdfast finds a point on the actual rough mesh, including overhangs.
// Only the rock triangles are indexed, never the corals attached later.
function rockSurface({ pos, tris }, first) {
  const tiles = new Map()
  const cell = (x) => Math.floor(x * 16)
  const key = (i, j) => i + j * 64
  for (let k = first; k < tris.length; k += 3) {
    const a = tris[k] * 3,
      b = tris[k + 1] * 3,
      c = tris[k + 2] * 3
    const l = cell(min(pos[a], pos[b], pos[c])),
      r = cell(max(pos[a], pos[b], pos[c]))
    const t = cell(min(pos[a + 2], pos[b + 2], pos[c + 2])),
      d = cell(max(pos[a + 2], pos[b + 2], pos[c + 2]))
    for (let j = t; j <= d; j++)
      for (let i = l; i <= r; i++) {
        const id = key(i, j)
        if (!tiles.has(id)) tiles.set(id, [])
        tiles.get(id).push(k)
      }
  }
  return (x, z, offset = 0) => {
    let y = bed(x, z)
    const faces = tiles.get(key(cell(x), cell(z)))
    if (faces)
      for (const k of faces) {
        const a = tris[k] * 3,
          b = tris[k + 1] * 3,
          c = tris[k + 2] * 3
        const ax = pos[a],
          az = pos[a + 2]
        const dx = pos[b] - ax,
          dz = pos[b + 2] - az
        const ex = pos[c] - ax,
          ez = pos[c + 2] - az
        const det = dx * ez - ex * dz
        if (abs(det) < 1e-10) continue
        const u = ((x - ax) * ez - (z - az) * ex) / det,
          v = ((z - az) * dx - (x - ax) * dz) / det
        if (u >= 0 && v >= 0 && u + v <= 1)
          y = max(y, pos[a + 1] * (1 - u - v) + pos[b + 1] * u + pos[c + 1] * v)
      }
    return V(x, y + offset, z)
  }
}

export function makeReef() {
  const b = new ReefBatch(),
    rng = random(21535)
  sand(b, rng)
  const first = b.tris.length
  for (const rock of piles) boulder(b, rng, ...rock)
  const perch = rockSurface(b, first)
  const red = rgb(0xf4543e),
    pink = rgb(0xff9990),
    gold = rgb(0xffaf3c)
  const lilac = rgb(0xa082ed),
    violet = rgb(0x865ece),
    mint = rgb(0x57cea6)
  // Seed separate colonies across both faces of the gorge. Most warm
  // branches sit on the sunlit left shelf, the far side is cooler.
  for (const [x, z, w, h, d] of piles) {
    const warm = x < -0.2 || z > 0.26
    const turn = rng(0, TAU)
    const count = Math.ceil(h * 17) + 1
    for (let i = 0; i < count; i++) {
      const a = turn + 2.4 * i
      const t = 0.79 * sqrt((i + 0.14) / count)
      const root = perch(x + cos(a) * w * t, z + sin(a) * d * t, -0.004)
      const col = warm
        ? blend(red, i % 2 ? gold : pink, rng(0.17, 0.95))
        : blend(violet, i % 3 ? lilac : mint, rng(0.33, 0.99))
      const size = rng(0.054, 0.119) * (0.61 + min(0.48, h * 2.7))
      acropora(b, rng, root, size, col, rng(0.82, 1.26))
    }
    // Groups of shelves curl away from a common stem.
    const groups = h > 0.15 ? 3 : 2
    for (let j = 0; j < groups; j++) {
      const theta = -1.02 + j * 1.04 + rng(-0.27, 0.27)
      const vx = sin(theta),
        vz = cos(theta)
      const root = perch(x + vx * w * 0.8, z + vz * d * 0.83, -0.018)
      const cold = !warm && rng() > 0.38
      const col = cold ? blend(mint, lilac, rng()) : blend(red, j % 2 ? gold : pink, rng(0.08, 0.99))
      const radius = rng(0.027, 0.056)
      const num = 1 + Math.floor(rng(0, 3.8))
      for (let i = 0; i < num; i++) {
        const a = theta + rng(-1.1, 1.1)
        const r = radius * rng(0.69, 1.03),
          off = r * rng(0.36, 1.06)
        const center = root.clone().add(V(sin(a) * off, 0.019 + 0.012 * i, cos(a) * off))
        plate(b, rng, center, r, blend(col, cold ? mint : gold, rng(0, 0.19)), root)
      }
    }
  }
  // Bright thickets on the front ledges, below the whale's path.
  for (const [x, z] of [
    [-0.727, 0.451],
    [-0.65, 0.498],
    [-0.54, 0.454],
    [-0.349, 0.31],
    [0.721, 0.54],
    [0.635, -0.245],
    [0.335, -0.201],
    [0.787, -0.298],
  ]) {
    const c = x < 0 ? blend(red, gold, rng(0, 0.63)) : blend(lilac, mint, rng(0.1, 0.94))
    for (let i = 0; i < 3; i++) {
      const root = perch(x + cos(i * 2.4) * 0.036, z + sin(i * 2.4) * 0.035, -0.005)
      acropora(b, rng, root, rng(0.058, 0.096), blend(c, x < 0 ? pink : lilac, rng(0.1, 0.51)), 1.18)
    }
  }
  for (const [x, z, h] of [
    [-0.67, -0.51, 0.316],
    [-0.1, -0.78, 0.225],
    [0.71, -0.63, 0.304],
    [-0.46, 0.39, 0.166],
    [0.56, -0.27, 0.147],
    [0.72, 0.34, 0.123],
    [-0.07, -0.54, 0.132],
    [-0.76, 0.49, 0.136],
    [0.19, -0.25, 0.126],
    [-0.755, 0.286, 0.173],
    [-0.508, 0.542, 0.12],
    [-0.365, 0.197, 0.106],
    [0.27, -0.245, 0.114],
    [0.69, -0.13, 0.164],
    [0.735, 0.415, 0.098],
    [0.6, 0.529, 0.09],
    [-0.663, -0.594, 0.22],
    [-0.796, 0.462, 0.153],
    [0.52, 0.392, 0.12],
    [-0.398, 0.473, 0.101],
    [0.632, -0.117, 0.179],
    [-0.251, 0.09, 0.16],
    [0.27, -0.487, 0.214],
    [-0.38, -0.434, 0.207],
    [0.14, -0.663, 0.187],
    [-0.57, 0.553, 0.163],
    [-0.7, 0.511, 0.155],
    [0.619, 0.602, 0.102],
    [-0.827, 0.413, 0.18],
    [0.741, -0.129, 0.217],
  ])
    grass(b, rng, x, z, h, 0.052, 22)
  garden(b, bed, perch)
  return b.surfaces()
}
