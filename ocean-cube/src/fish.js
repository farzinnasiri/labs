import * as T from 'three'
import { Batch, V, rgb, tint, blend } from './geometry.js'
import { cos, sin, random, TAU, PI, mix, clamp, abs, exp, max, min, smooth, sqrt } from './math.js'

// Four sets of lofted profiles (distance along the spine, height, thickness,
// vertical offset). The head and the caudal peduncle differ by species.
const profiles = [
  [
    [-0.31, 0.035, 0.021, 0],
    [-0.25, 0.056, 0.031, 0],
    [-0.16, 0.116, 0.047, 0.004],
    [-0.04, 0.154, 0.075, 0.011],
    [0.09, 0.168, 0.093, 0.014],
    [0.2, 0.168, 0.098, 0.014],
    [0.303, 0.139, 0.087, 0.013],
    [0.365, 0.098, 0.059, 0.006],
    [0.418, 0.057, 0.042, -0.011],
    [0.449, 0.012, 0.013, -0.009],
    [0.452, 0.002, 0.001, -0.012],
  ],
  [
    [-0.28, 0.043, 0.018, 0],
    [-0.215, 0.103, 0.033, 0.015],
    [-0.156, 0.183, 0.043, 0.033],
    [-0.063, 0.254, 0.063, 0.042],
    [0.038, 0.284, 0.077, 0.034],
    [0.15, 0.257, 0.081, 0.017],
    [0.239, 0.193, 0.068, 0.004],
    [0.327, 0.11, 0.053, -0.017],
    [0.384, 0.057, 0.036, -0.034],
    [0.444, 0.032, 0.024, -0.046],
    [0.475, 0.006, 0.003, -0.045],
  ],
  [
    [-0.29, 0.021, 0.014, 0],
    [-0.22, 0.046, 0.026, 0.004],
    [-0.08, 0.104, 0.052, 0.009],
    [0.12, 0.126, 0.069, 0.005],
    [0.24, 0.108, 0.068, 0.002],
    [0.354, 0.06, 0.044, -0.005],
    [0.433, 0.005, 0.003, 0.004],
  ],
  [
    [-0.31, 0.018, 0.011, 0],
    [-0.22, 0.046, 0.024, 0.004],
    [-0.08, 0.083, 0.045, 0.009],
    [0.13, 0.098, 0.056, 0.005],
    [0.25, 0.078, 0.049, 0.008],
    [0.39, 0.039, 0.037, 0.005],
    [0.452, 0.003, 0.002, 0.006],
  ],
]
const ink = rgb(0x15151c),
  bone = rgb(0xffefd3),
  yellow = rgb(0xffcd28),
  orange = rgb(0xff6214)
const paints = [orange, bone, rgb(0xff9138), rgb(0x82e0ec)]

function fin(b, steps, rows, patch, color) {
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    for (let j = 0; j <= rows; j++) {
      const v = j / rows
      const k = b.point(patch(u, v), color(u, v), 1, u, v)
      if (i && j) b.quad(k - rows - 2, k - 1, k, k - rows - 1)
    }
  }
}

function fishBody(species) {
  const b = new Batch()
  const profile = profiles[species]
  const clown = species === 0,
    idol = species === 1,
    small = species > 1
  const base = paints[species]
  const sides = small ? 8 : 18
  b.rings((profile.length - 1) * (small ? 1 : 2), sides, (u, a) => {
    const f = u * (profile.length - 1)
    const lo = min(profile.length - 2, Math.floor(f))
    const [x, h, w, y] = profile[lo].map((v, i) => mix(v, profile[lo + 1][i], f - lo))
    const q = V(x, y + h * cos(a), w * sin(a))
    b.point(q, base, 0, 0, 1)
  })
  // Tails have an overlapping narrow base, broad rays and rounded or forked tips.
  const tail = clown ? orange : idol ? yellow : species === 2 ? rgb(0xffdc5d) : rgb(0x75b8bd)
  fin(
    b,
    small ? 8 : 16,
    small ? 2 : 6,
    (u, v) => {
      const k = 2 * u - 1
      const outer = clown ? -0.539 + 0.061 * k * k : -0.419 - 0.125 * k * k
      return V(
        mix(-0.246, outer, v),
        k * mix(small ? 0.025 : 0.043, small ? 0.122 : 0.153, v),
        0.018 * sin(u * PI) * v,
      )
    },
    (u, v) => (clown && v > 0.73 ? (v > 0.94 ? bone : ink) : tint(tail, 1.05 - 0.3 * v)),
  )
  // Dorsal and anal fins.
  for (const sign of [-1, 1]) {
    fin(
      b,
      small ? 6 : 20,
      small ? 2 : 5,
      (u, v) => {
        const x = mix(-0.241, sign > 0 ? 0.29 : 0.108, u)
        const root = sign * ((idol ? 0.245 : small ? 0.086 : 0.15) * sin(PI * (0.03 + 0.77 * u)) + 0.009)
        const top = idol ? 0.162 : small ? 0.049 : 0.072
        const a = sin(PI * u) ** 0.52
        return V(
          x - (0.075 + 0.054 * (1 - u)) * v * a,
          root + sign * (top + 0.018 * cos(9 * u)) * v * a,
          0.003 * sin(u * 41) * v,
        )
      },
      (u, v) => {
        if (idol) return u < 0.48 ? yellow : ink
        if (clown && v > 0.68) return v > 0.96 ? bone : ink
        return tint(base, 0.72 + v * 0.39)
      },
    )
  }
  if (idol) {
    fin(
      b,
      17,
      2,
      (u, v) =>
        V(
          0.071 - 0.49 * u + (0.06 - 0.058 * u) * (v - 0.5),
          0.24 + 0.34 * (1 - (1 - u) ** 3) - 0.067 * u * u + 0.035 * v * (1 - u),
          0.045 * sin(u * 4),
        ),
      (u, v) => blend(ink, bone, smooth(0.05, 0.4, u)),
    )
  }
  for (const s of [-1, 1]) {
    if (!small) {
      fin(
        b,
        10,
        5,
        (u, v) => {
          const x = clown ? 0.145 : 0.16
          const reach = 0.17 - 0.043 * (2 * u - 1) ** 2
          return V(
            x - reach * v,
            -0.043 + (0.062 + 0.16 * v) * (u - 0.5) - 0.036 * v,
            s * ((clown ? 0.081 : 0.069) + v * 0.089),
          )
        },
        (u, v) => (clown && v > 0.73 ? ink : blend(base, yellow, 0.29 + 0.35 * u)),
      )
    }
    const p = clown
      ? V(0.33, 0.041, s * 0.072)
      : idol
        ? V(0.285, 0.053, s * 0.055)
        : V(0.299, 0.021, s * 0.05)
    const r = small ? 0.026 : 0.034
    b.ellipsoid(
      p,
      V(r * 1.14, r * 1.14, r * 0.57),
      small ? ink : rgb(0xeaac47),
      2,
      small ? 3 : 6,
      small ? 6 : 10,
    )
    if (!small) {
      b.ellipsoid(
        p.clone().add(V(0.003, 0.001, s * 0.011)),
        V(r * 0.83, r * 0.83, r * 0.47),
        rgb(0x080c14),
        2,
        5,
        9,
      )
      b.ellipsoid(p.clone().add(V(0.011, 0.013, s * 0.026)), V(0.007, 0.007, 0.003), rgb(0xffffeb), 3, 4, 7)
    }
  }
  return b.geometry()
}

const up = V(0, 1, 0)
const right = V(1, 0, 0)
const basis = new T.Matrix4(),
  axisZ = V(),
  axisY = V(),
  scale = V()
const look = new T.Quaternion(),
  roll = new T.Quaternion()

export class School {
  constructor(scene, material) {
    const rng = random(427)
    this.animals = []
    this.groups = []
    this.t = 0
    const counts = [2, 3, 15, 28]
    for (let s = 0; s < 4; s++) {
      const geo = fishBody(s)
      const count = counts[s]
      const mesh = new T.InstancedMesh(geo, material, count)
      mesh.frustumCulled = false
      if (s > 1) mesh.layers.set(1)
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      const info = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3)
      geo.setAttribute('aSpecies', info)
      scene.add(mesh)
      this.groups.push(mesh)
      for (let i = 0; i < count; i++) {
        const length =
          s === 0
            ? [0.066, 0.049][i]
            : s === 1
              ? [0.073, 0.059, 0.048][i]
              : s === 2
                ? rng(0.03, 0.051)
                : rng(0.027, 0.044)
        const f = {
          mesh,
          s,
          i,
          length,
          offset: V(rng(-1, 1), rng(-1, 1), rng(-1, 1)),
          a: rng(0, TAU),
          pos: V(),
          dir: V(1, 0, 0),
          kick: V(),
          q: new T.Quaternion(),
          goal: V(),
        }
        info.setXYZ(i, s, f.a, rng(0.91, 1.06))
        this.aim(f, f.pos, 0)
        this.aim(f, f.goal, 0.02)
        f.dir.subVectors(f.goal, f.pos).normalize()
        this.animals.push(f)
      }
    }
  }

  aim(f, target, time) {
    const { s, i, offset: o, a } = f
    if (s === 0) {
      const k = 0.341 * time + 0.137 - i * 0.755
      target.set(
        -0.346 + 0.228 * sin(k),
        -0.329 - 0.081 * i + 0.041 * cos(k * 2.35 + i * 2.36),
        0.512 + 0.106 * cos(k) + 0.012 * i,
      )
    } else if (s === 1) {
      const k = 0.337 * time - 0.778 - 0.411 * i
      target.set(
        0.17 - 0.408 * sin(k) + 0.056 * cos(k * 1.9),
        -0.244 - 0.054 * i + 0.047 * sin(k * 2.1),
        0.245 + 0.214 * cos(k) - 0.101 * i,
      )
    } else if (s === 2) {
      const k = 0.532 * time - 2.79 + 0.754 * o.x
      target.set(
        0.59 * sin(k) + 0.115 * o.z,
        0.202 + 0.084 * o.y + 0.035 * cos(a + time * 0.95),
        0.123 + 0.398 * cos(k) + 0.154 * o.z,
      )
    } else {
      const k = 0.52 * time + 0.96 + 0.86 * o.x
      target.set(
        0.59 * sin(k) + 0.152 * o.z,
        0.144 + 0.101 * o.y + 0.068 * cos(a * 0.32 + time * 0.72),
        -0.187 + 0.483 * cos(k) + 0.167 * o.z,
      )
    }
    // Give the two tall coral heads some clearance as a school turns back.
    const left = smooth(-0.17, -0.41, target.x) * smooth(0.54, 0.18, target.z)
    const right = smooth(0.12, 0.42, target.x) * smooth(-0.04, -0.31, target.z)
    if (s === 1) {
      target.z += 0.286 * left + 0.177 * right
      target.y += 0.241 * left + 0.164 * right
    }
    target.y += s === 0 ? left * 0.089 : 0
    return target
  }

  disturb(x, z, strength) {
    for (const f of this.animals) {
      const dx = f.pos.x - x,
        dz = f.pos.z - z
      const d = Math.hypot(dx, dz)
      const r = strength * exp(-d * 1.56)
      f.kick.x += (dx / (d + 0.03)) * r
      f.kick.z += (dz / (d + 0.03)) * r
      f.kick.y -= r * 0.62
    }
  }

  update(dt, t, motion, whale) {
    const { water } = motion
    this.t += dt * (1 + min(1.7, water.energy * 2.4))
    const { animals } = this
    for (let j = 0; j < animals.length; j++) {
      const f = animals[j],
        { pos: p, dir: d, goal: g, s, length: l, kick } = f
      this.aim(f, g, this.t)
      const margin = l * 0.56 + 0.03,
        limit = 0.944 - margin
      // Flow displaces the shoal as a whole; each animal steers back to its
      // moving route, dives under a trough and turns clear of its neighbours.
      const speedX = motion.speedZ * 0.041,
        speedZ = -motion.speedX * 0.041
      g.x += speedX
      g.z += speedZ
      g.y += 0.016 * sin(t * 2 + f.a)
      const ceiling = water.height(p.x, p.z) - 0.055 - l * 0.45
      g.y = min(ceiling, g.y)
      for (let k = 0; k < animals.length; k++) {
        if (k === j) continue
        const other = animals[k],
          q = other.pos
        const r = (l + other.length) * 0.39
        const dx = p.x - q.x,
          dy = p.y - q.y,
          dz = p.z - q.z
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 < r * r) {
          const force = 2.1 * (1 - sqrt(d2) / r)
          g.x += dx * force
          g.y += dy * force
          g.z += dz * force
        }
      }
      if (whale) whale.avoid(g, l * 0.39)
      g.y = min(g.y, ceiling)
      const rate = s < 2 ? 5 : 7.5
      const vx = (g.x - p.x) * rate + kick.x,
        vy = (g.y - p.y) * rate + kick.y,
        vz = (g.z - p.z) * rate + kick.z
      p.x = clamp(p.x + vx * dt, -limit, limit)
      p.z = clamp(p.z + vz * dt, -limit, limit)
      p.y = clamp(p.y + vy * dt, -0.436, ceiling + 0.017)
      kick.multiplyScalar(exp(-dt * 3.1))
      if (dt > 0) {
        const vertical = 0.57 * Math.hypot(vx, vz)
        g.set(vx, clamp(vy * 0.45, -vertical, vertical), vz)
        if (g.lengthSq() > 0.0004) d.lerp(g.normalize(), 1 - exp(-dt * (s < 2 ? 6.9 : 10))).normalize()
      }
      axisZ.crossVectors(d, up).normalize()
      axisY.crossVectors(axisZ, d).normalize()
      basis.makeBasis(d, axisY, axisZ)
      look.setFromRotationMatrix(basis)
      roll.setFromAxisAngle(right, 0.13 * sin(f.a + t * 1.8) + motion.roll * 0.41)
      look.multiply(roll)
      f.q.slerp(look, dt > 0 ? 1 - exp(-dt * 12) : 1)
      basis.compose(p, f.q, scale.setScalar(l))
      f.mesh.setMatrixAt(f.i, basis)
    }
    for (const mesh of this.groups) mesh.instanceMatrix.needsUpdate = true
  }
}
