import { V, rgb, tint, blend } from './geometry.js'
import { sin, cos, TAU, PI, random, pow, exp, clamp, sqrt, abs, max, min, mix } from './math.js'

// Pin the contact shadows to the same randomly placed shells as the mesh.
// This only runs once, when painting the vertices of the sand.
const shellRandom = random(51703)
const shells = Array.from({ length: 49 }, () => {
  const x = shellRandom(-0.836, 0.791),
    z = shellRandom(0.272, 0.852)
  const r = shellRandom(0.007, 0.023),
    angle = shellRandom(0, TAU)
  return { x, z, r, angle, cx: x + 0.51 * r * cos(angle), cz: z + 0.51 * r * sin(angle) }
})

const stars = [
  [0.105, 0.747, 0.036, 0.15],
  [-0.686, 0.702, 0.025, -0.12],
  [-0.291, 0.786, 0.021, 0.19],
  [0.378, 0.641, 0.026, 1.25],
  [0.166, 0.717, 0.022, 0.43],
  [-0.202, 0.447, 0.019, 1.4],
]

export function shadeSeabed(x, z) {
  if (z < 0.18) return 1
  let ao = 1
  for (const s of shells) {
    const dx = x - s.cx,
      dz = z - s.cz
    if (abs(dx) > s.r || abs(dz) > s.r) continue
    ao *= 1 - 0.71 * exp((-3.28 * (dx * dx + dz * dz)) / (s.r * s.r))
  }
  for (const [cx, cz, r] of stars) {
    const dx = (x - cx) / r,
      dz = (z - cz) / r
    ao *= 1 - 0.45 * exp(-4.3 * (dx * dx + dz * dz))
  }
  return ao
}

// A planar gorgonian. Branches first spread radially, then curl upwards and
// interlace into a fine fan. Their sway depends on height above the holdfast.
function fan(b, rng, root, h, angle, paint) {
  const u = V(cos(angle), 0, sin(angle))
  const v = V(-u.z, 0, u.x)
  const tip = blend(paint, rgb(0xffda83), 0.54)
  const spread = (start, a, len, radius, depth) => {
    const fork = start
      .clone()
      .addScaledVector(u, sin(a) * len)
      .addScaledVector(v, rng(-0.17, 0.17) * len)
    fork.y += cos(a) * len
    const joint = start
      .clone()
      .lerp(fork, 0.52)
      .addScaledVector(u, rng(-0.16, 0.16) * len)
    const w = clamp((fork.y - root.y) / h, 0, 1)
    const k = clamp((start.y - root.y) / h, 0, 1)
    const color = tint(paint, 0.44 + 0.72 * w)
    b.tube(
      [start, joint, fork],
      [radius, radius * 0.79, radius * (depth ? 0.68 : 0.33)],
      [tint(color, 0.79), color, depth ? color : tip],
      3,
      3,
      [h * 0.51 * k, h * 0.255 * (k + w), h * 0.51 * w],
      0.64,
    )
    if (!depth) return
    const a1 = a * 0.72 + rng(-0.11, 0.16)
    const off = rng(0.17, 0.57)
    spread(fork, a1 - off, len * rng(0.57, 0.91), radius * 0.789, depth - 1)
    spread(fork, a1 + off, len * rng(0.57, 0.91), radius * 0.781, depth - 1)
    if (depth > 2 && rng() > 0.57)
      spread(joint, a1 + rng(-0.22, 0.34), len * rng(0.47, 0.71), radius * 0.74, depth - 2)
  }
  for (let i = 0; i < 7; i++) {
    const a = (i / 6 - 0.5) * 2.12 + rng(-0.12, 0.12)
    spread(root, a, h * rng(0.26, 0.35), 0.021 * h, 4)
  }
}

function sponges(b, rng, root, h, base, count) {
  const lip = blend(base, rgb(0xffef99), 0.65)
  const interior = tint(base, 0.107)
  for (let i = 0; i < count; i++) {
    const a = i * 2.4
    const f = sqrt(i / count)
    const c = V(f * cos(a), 0, f * sin(a))
    const p = root.clone().addScaledVector(c, h * 0.31)
    const height = h * (1.12 - 0.48 * f) * rng(0.82, 1.12)
    const w = h * rng(0.092, 0.161)
    const radii = [0.61, 0.91, 0.94, 1, 1.02, 1.06, 1.13, 1.04, 0.83, 0.76, 0.62, 0]
    const levels = [-0.12, 0.15, 0.37, 0.57, 0.72, 0.87, 0.96, 1, 1.01, 0.966, 0.54, 0.39]
    const colors = [
      tint(base, 0.38),
      tint(base, 0.61),
      tint(base, 0.73),
      tint(base, 0.91),
      base,
      base,
      lip,
      lip,
      lip,
      tint(base, 0.51),
      interior,
      interior,
    ]
    b.rings(11, 8, (t, a, k) => {
      const u = levels[k]
      const r = radii[k] * w * (1 + 0.064 * sin(4 * a + u) + 0.04 * sin(7 * u + 3 * a))
      const q = V(r * cos(a), height * u + w * 0.24 * cos(a + 2 * i) * u, r * sin(a))
        .add(p)
        .addScaledVector(c, h * u * u * 0.28)
      b.point(q, colors[k], 3, h * 0.37 * u, 0.62 + 0.35 * max(u, 0))
    })
  }
}

// A tuft of bulb-tipped tentacles with pale, translucent ends.
function anemone(b, rng, p, r, col, tip, count) {
  const base = p.clone().add(V(0, -r * 0.96, 0))
  const neck = p.clone().add(V(0, -r * 0.31, 0))
  b.tube(
    [base, neck, p],
    [r * 0.39, r * 0.32, r * 0.64],
    [tint(col, 0.18), tint(col, 0.34), tint(col, 0.49)],
    3,
    13,
  )
  b.ellipsoid(p, V(r * 0.64, r * 0.14, r * 0.64), tint(col, 0.51), 3, 5, 13)
  for (let i = 0; i < count; i++) {
    const a = i * 2.4
    const f = sqrt(i / count)
    const h = r * (1 - f * 0.51) * rng(0.63, 1.29)
    const offset = V(cos(a), 0, sin(a))
    const w = r * rng(0.034, 0.083)
    const pts = [],
      radii = [],
      colors = [],
      sway = []
    for (let j = 0; j <= 6; j++) {
      const t = [-0.12, 0.16, 0.47, 0.77, 0.91, 0.99, 1.042][j]
      const point = p.clone().addScaledVector(offset, r * f * (0.54 + 0.48 * t * t))
      point.y += h * t
      point.x += r * 0.103 * sin(5 * t + a)
      point.z += r * 0.094 * sin(3 * t + a)
      pts.push(point)
      radii.push(w * [0.54, 0.8, 0.82, 1, 1.12, 0.86, 0.19][j])
      colors.push(j > 3 ? blend(col, tip, (j - 3) / 3) : tint(col, 0.46 + 0.54 * t))
      sway.push(t * t * r * 2.9)
    }
    b.tube(pts, radii, colors, 3, 4, sway)
  }
}

function starfish(b, rng, x, z, r, angle, bed) {
  const under = rgb(0x9d271c),
    ridge = rgb(0xff6934),
    bead = rgb(0xffcd80)
  b.ellipsoid(V(x, bed(x, z) + r * 0.05, z), V(0.29 * r, 0.203 * r, 0.29 * r), ridge, 6, 6, 13)
  for (let k = 0; k < 5; k++) {
    const a = angle + (TAU * k) / 5
    const direction = V(cos(a), 0, sin(a)),
      side = V(-direction.z, 0, direction.x)
    const curvature = rng(-0.19, 0.19)
    const length = r * rng(0.94, 1.13)
    for (let i = 0; i <= 8; i++) {
      const u = i / 8
      const center = V(x, 0, z)
        .addScaledVector(direction, length * u)
        .addScaledVector(side, r * curvature * u * u)
      const width = (0.277 - 0.167 * u) * r * sqrt(1 - u * u)
      const height = r * (0.174 - 0.115 * u)
      for (let j = 0; j <= 8; j++) {
        const w = j / 4 - 1
        const l = width * w
        const p = center.clone().addScaledVector(side, l)
        p.y = bed(p.x, p.z) + r * 0.053 + height * (1 - w * w) + r * 0.014 * cos(12 * u + w)
        const c = blend(ridge, under, abs(w) * 0.58 + rng(0, 0.29))
        const jx = b.point(p, c, 6, 0, 0.71 + 0.29 * (1 - w * w))
        if (i && j) b.quad(jx - 10, jx - 1, jx, jx - 9)
      }
      if (i > 1 && i < 8) {
        center.y = bed(center.x, center.z) + r * 0.058 + height
        b.ellipsoid(center, V(r * 0.032, r * 0.029, r * 0.032), bead, 6, 3, 5)
      }
    }
  }
}

function scallop(b, rng, { x, z, r, angle }, bed) {
  const c = blend(rgb(0xd67f68), rgb(0xffecc9), rng())
  const shell = blend(c, rgb(0xffefda), 0.43)
  for (let i = 0; i <= 7; i++) {
    const u = i / 7
    for (let j = 0; j <= 20; j++) {
      const v = j / 10 - 1
      const a = angle + v * 1.04
      const ridge = j % 2
      const width = r * (0.99 + 0.036 * ridge - 0.23 * v * v)
      const p = V(x + cos(a) * u * width, 0, z + sin(a) * u * width)
      const arch = sin(PI * u) * 0.27 * (1 - 0.85 * v * v)
      p.y = bed(p.x, p.z) + r * (0.028 + arch + ridge * u * 0.057)
      const paint = blend(c, shell, u * u)
      const k = b.point(p, tint(paint, 0.52 + 0.48 * u - 0.22 * (1 - ridge)), 5, 0, 0.62 + 0.32 * u)
      if (i && j) b.quad(k - 22, k - 1, k, k - 21)
    }
  }
}

function urchin(b, rng, x, z, r, bed) {
  const p = V(x, bed(x, z) + r * 0.26, z)
  const ink = rgb(0x231d40),
    purple = rgb(0x5d5487)
  b.ellipsoid(p, V(r * 0.61, r * 0.53, r * 0.61), ink, 2, 6, 9)
  for (let i = 0; i < 68; i++) {
    const c = blend(ink, purple, rng())
    const h = rng(-0.28, 1),
      w = sqrt(1 - h * h),
      a = 2.4 * i
    const n = V(w * cos(a), h, w * sin(a))
    b.tube(
      [p.clone().addScaledVector(n, r * 0.41), p.clone().addScaledVector(n, r * rng(0.84, 1.23))],
      [r * 0.049, r * 0.005],
      [ink, c],
      2,
      3,
    )
  }
}

export function garden(b, bed, perch) {
  const rng = random(803818)
  const ivory = rgb(0xffeed9),
    mint = rgb(0xaff47e)
  const rose = rgb(0xb75681),
    seaGreen = rgb(0x259c87),
    amethyst = rgb(0x8c4ac9)
  for (const [x, z, h, orientation] of [
    [-0.69, 0.216, 0.204, -0.84],
    [-0.753, 0.098, 0.168, -0.7],
    [-0.532, 0.09, 0.16, -0.45],
    [-0.783, 0.364, 0.13, -0.65],
    [-0.377, 0.234, 0.108, -0.45],
    [-0.677, -0.12, 0.161, -0.51],
    [0.624, -0.397, 0.192, -0.52],
    [0.451, -0.47, 0.128, -0.61],
    [0.312, -0.382, 0.103, -0.77],
    [0.703, 0.421, 0.079, -0.34],
    [-0.161, -0.683, 0.133, -0.38],
    [-0.816, 0.401, 0.221, -0.47],
    [-0.742, 0.463, 0.172, -0.86],
    [-0.787, 0.419, 0.197, 0.62],
    [-0.614, 0.417, 0.126, -0.28],
    [0.808, -0.257, 0.137, -0.6],
    [0.76, -0.246, 0.155, -0.39],
    [0.464, -0.253, 0.122, 0.43],
  ])
    fan(b, rng, perch(x, z, -0.007), h, orientation, rgb(x < 0 ? 0xff5232 : 0xe94e8c))
  for (const [x, z, h] of [
    [-0.695, 0.435, 0.081],
    [-0.73, 0.441, 0.067],
    [-0.653, 0.409, 0.046],
    [-0.411, 0.251, 0.061],
    [0.69, -0.273, 0.071],
    [0.724, -0.327, 0.057],
    [0.336, -0.299, 0.054],
    [-0.295, 0.137, 0.047],
    [0.615, 0.551, 0.042],
    [0.781, 0.449, 0.039],
    [0.528, -0.467, 0.062],
    [-0.438, 0.014, 0.066],
    [0.281, -0.262, 0.055],
    [-0.547, 0.428, 0.059],
    [-0.617, 0.164, 0.062],
  ])
    sponges(b, rng, perch(x, z, -h * 0.17), h, blend(rgb(0xff7c1d), rgb(0xffc442), rng()), 6)
  for (const [x, z, r, c] of [
    [-0.477, 0.471, 0.055, rose],
    [-0.428, 0.463, 0.037, rose],
    [0.444, -0.326, 0.054, seaGreen],
    [0.398, -0.31, 0.048, seaGreen],
    [-0.342, 0.268, 0.039, seaGreen],
    [0.683, 0.452, 0.049, amethyst],
    [0.648, 0.502, 0.033, amethyst],
    [-0.776, 0.28, 0.044, rose],
    [0.54, -0.434, 0.053, amethyst],
    [-0.516, 0.35, 0.043, seaGreen],
    [-0.67, 0.306, 0.054, rose],
    [-0.301, 0.101, 0.038, rose],
  ])
    anemone(b, rng, perch(x, z, r * 0.132), r, c, c === seaGreen ? mint : ivory, 42)
  for (const [x, z, r, angle] of stars) starfish(b, rng, x, z, r, angle, bed)
  for (const shell of shells) scallop(b, rng, shell, bed)
  for (const [x, z] of [
    [-0.326, 0.565],
    [0.503, 0.451],
    [0.502, -0.093],
    [-0.508, 0.606],
    [-0.362, 0.528],
    [0.546, 0.585],
    [0.686, 0.616],
  ]) {
    urchin(b, rng, x, z, rng(0.015, 0.028), bed)
  }
}
