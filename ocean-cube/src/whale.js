import * as T from 'three'
import { Batch, V, rgb, blend } from './geometry.js'
import { sin, cos, clamp, exp, min, max, mix, smooth, random, PI } from './math.js'

// Stations down a humpback's spine [x, center y, half-height, half-breadth].
// The flattened rostrum, low caudal peduncle and long knobby flippers give
// the animal a very different plan and profile from the teleosts around it.
const stations = [
  [-0.462, 0.002, 0.003, 0.005],
  [-0.423, 0.002, 0.017, 0.032],
  [-0.399, 0.005, 0.02, 0.025],
  [-0.349, 0.007, 0.025, 0.015],
  [-0.266, 0.011, 0.04, 0.023],
  [-0.185, 0.015, 0.051, 0.041],
  [-0.115, 0.008, 0.064, 0.052],
  [0.004, 0.0, 0.084, 0.07],
  [0.105, -0.003, 0.096, 0.083],
  [0.207, -0.002, 0.097, 0.082],
  [0.262, -0.008, 0.087, 0.079],
  [0.333, -0.013, 0.073, 0.074],
  [0.411, -0.015, 0.057, 0.059],
  [0.466, -0.011, 0.041, 0.037],
  [0.489, -0.008, 0.026, 0.019],
  [0.5, -0.005, 0.006, 0.004],
  [0.501, -0.005, 0.0, 0.0],
]
function station(t) {
  const i = min(stations.length - 2, Math.floor(t))
  const f = t - i
  return stations[i].map((p, k) => {
    const a = stations[max(0, i - 1)][k],
      q = stations[i + 1][k],
      b = stations[min(i + 2, stations.length - 1)][k]
    return p + 0.5 * f * (q - a + f * (2 * a - 5 * p + 4 * q - b + f * (3 * (p - q) + b - a)))
  })
}
const ink = rgb(0x162839),
  hide = rgb(0x304455),
  ivory = rgb(0xe4e4d7)
function body(b) {
  const rng = random(11945)
  b.rings(80, 48, (u, a) => {
    const [x, y, h, r] = station(u * (stations.length - 1))
    const yy = cos(a),
      zz = sin(a)
    const throat = smooth(0.07, 0.22, x) * smooth(-0.095, -0.69, yy)
    const pleat = 0.00135 * sin(36 * a + 3 * x) * throat
    const belly = smooth(0.024, 0.225, x) * smooth(-0.16, -0.81, yy + 0.075 * sin(11 * a + x * 17))
    const shade = blend(hide, ink, smooth(0.2, 1.0, yy) * 0.64)
    const jaw = 0.0014 * smooth(0.21, 0.32, x) * exp(-((yy + 0.036) ** 2) * 130)
    const p = V(x, y + (h + pleat) * yy, (r + pleat - jaw) * zz)
    b.point(p, blend(shade, ivory, belly), 0, throat, 1)
  })
  // Eyes in a dished socket, followed by pale tubercles in rows along the
  // flattened sides of the head and on the central ridge.
  for (const s of [-1, 1]) {
    b.ellipsoid(V(0.263, -0.015, s * 0.078), V(0.02, 0.01, 0.004), ink, 4, 5, 10)
    b.ellipsoid(V(0.269, -0.012, s * 0.081), V(0.0067, 0.0053, 0.0025), rgb(0x11131b), 4, 5, 8)
    b.ellipsoid(V(0.271, -0.01, s * 0.0833), V(0.0026, 0.001, 0.001), ivory, 4, 3, 6)
    b.ellipsoid(V(0.233, 0.084, s * 0.012), V(0.017, 0.004, 0.005), ink, 4, 4, 9)
    for (let i = 0; i < 13; i++) {
      const [x, y, h, r] = station(10.43 + 0.35 * i)
      for (const theta of [rng(0.91, 1.4), rng(1.76, 2.1)]) {
        const d = rng(0.0023, 0.0055)
        b.ellipsoid(
          V(x, y + h * cos(theta), s * r * sin(theta)),
          V(d * 1.35, d, d),
          blend(hide, ivory, rng(0.02, 0.4)),
          4,
          4,
          6,
        )
      }
    }
  }
  for (let i = 0; i < 9; i++) {
    const [x, y, h] = station(10.72 + 0.506 * i)
    b.ellipsoid(
      V(x, y + h, 0.002 * sin(i)),
      V(0.0055, 0.0039, 0.004),
      blend(hide, ivory, rng(0.03, 0.31)),
      4,
      3,
      6,
    )
  }
  // The hooked dorsal sits on a low hump well aft of the center of mass.
  b.rings(12, 10, (t, a) => {
    const chord = 0.063 * (1 - t ** 0.53) + 0.004 * (1 - t)
    b.point(V(-0.188 - 0.058 * t + cos(a) * chord, 0.052 + 0.049 * t, 0.014 * sin(a) * (1 - t)), ink, 1, t, 1)
  })
}

function flippers(b) {
  for (const side of [-1, 1]) {
    b.rings(52, 18, (u, a) => {
      const t = sin(u * PI * 0.5)
      const tip = Math.sqrt(1 - t * t)
      const front = cos(a),
        upper = sin(a)
      const width = (0.035 + 0.02 * sin(PI * t)) * tip
      const leading = tip * (0.0012 * sin(t * 61) + 0.00055 * cos(t * 95)) * smooth(0.43, 1, front)
      const sweep = -0.239 * t + 0.023 * sin(3.43 * t)
      const x = 0.165 + sweep + width * front + leading
      const y = -0.03 - 0.205 * t + 0.034 * t * t + tip * (0.013 * upper + front * (0.006 - 0.019 * t))
      const z = side * (0.064 + 0.21 * t + 0.011 * sin(PI * t) + front * width * 0.66)
      const white = smooth(0.08, 0.55, t + 0.11 * front + 0.09 * upper)
      b.point(V(x, y, z), blend(hide, ivory, white), 2, t, 1)
    })
    // Horizontal flukes with a central notch, irregular trailing edges and
    // slightly raised tips. Their animation is coupled to the last vertebra.
    b.rings(40, 16, (u, a) => {
      const t = sin(u * PI * 0.5)
      const tip = Math.sqrt(1 - t ** 6)
      const leading = -0.375 + 0.032 * sin(PI * t) - 0.14 * t ** 2.36
      const trailing =
        -0.458 - 0.065 * smooth(0.0, 0.29, t) - 0.017 * t + 0.033 * sin(PI * t) + 0.00091 * sin(67 * t)
      const front = 0.5 + 0.5 * cos(a)
      const x = mix(trailing, leading, 0.5 + (front - 0.5) * tip)
      const y = 0.003 + 0.015 * sin(a) * (1 - t * t) + 0.016 * t * t + 0.008 * (1 - front) * tip
      const z = side * (0.003 + t * 0.182)
      const mark = smooth(0.12, -0.64, sin(a)) * 0.86 + smooth(0.8, 0.99, t) * 0.09
      b.point(V(x, y, z), blend(ink, ivory, mark), 3, t, 1)
    })
  }
}

function anatomy() {
  const b = new Batch()
  body(b)
  flippers(b)
  return b.geometry()
}

const up = V(0, 1, 0),
  right = V(0.897, 0, -0.442).normalize(),
  front = V(0.442, 0, 0.897).normalize()
const lateral = V(),
  dorsal = V(),
  local = new T.Matrix4(),
  roll = new T.Quaternion(),
  longitudinal = V(1, 0, 0)

// A small height map of the actual reef keeps the pectorals and flukes
// above the coral as the whale turns. Propagating the tall samples outwards
// at a limited slope gives it space to rise before reaching a branch.
function reefEnvelope(mesh) {
  const size = 64,
    cells = new Float32Array(size * size).fill(-0.84)
  const p = mesh.attributes.position
  const toCell = (x) => Math.floor((x + 1) * 32)
  for (let i = 0; i < p.count; i++) {
    const k = toCell(p.getX(i)) + size * toCell(p.getZ(i))
    cells[k] = max(cells[k], p.getY(i))
  }
  for (const stride of [1, size]) {
    for (let i = 0; i < size; i++) {
      const origin = stride === 1 ? i * size : i
      for (let j = 1; j < size; j++) {
        const k = origin + j * stride
        cells[k] = max(cells[k], cells[k - stride] - 0.024)
      }
      for (let j = size - 2; j >= 0; j--) {
        const k = origin + j * stride
        cells[k] = max(cells[k], cells[k + stride] - 0.024)
      }
    }
  }
  return (x, z) => {
    const u = clamp((x + 1) * 32 - 0.5, 0, 62.999),
      v = clamp((z + 1) * 32 - 0.5, 0, 62.999)
    const k = Math.floor(u) + size * Math.floor(v)
    return mix(mix(cells[k], cells[k + 1], u % 1), mix(cells[k + size], cells[k + size + 1], u % 1), v % 1)
  }
}

// Keep one hull sample in each small occupied voxel. The samples carry
// the same joint weights as the vertex shader, so the tips of the fins
// and the rotating flukes participate in the route choice.
function hullSamples(mesh) {
  const { position: p, aInfo: info } = mesh.attributes
  const cells = new Set(),
    samples = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const key = Math.floor(x * 28) * 4096 + Math.floor(y * 28) * 64 + Math.floor(z * 28)
    if (cells.has(key)) continue
    cells.add(key)
    const fin = info.getX(i) === 2 ? info.getY(i) : 0
    const spine = max(0.12 - x, 0) * (1 - fin)
    samples.push({ x, y, z, fin, spine, twist: smooth(0.22, 0.53, spine) })
  }
  return samples
}

export class Humpback {
  constructor(scene, material, reef = null) {
    this.mesh = new T.Mesh(anatomy(), material)
    this.mesh.frustumCulled = false
    this.terrain = reef ? reefEnvelope(reef) : null
    this.hull = hullSamples(this.mesh.geometry)
    this.probe = V()
    scene.add(this.mesh)
    this.pos = this.mesh.position
    this.dir = V()
    this.length = 1.065
    this.mesh.scale.setScalar(this.length)
    this.tail = V()
    this.dive = 0
    this.progress = -0.205
    this.speed = 0
    this.side = V()
  }
  // Probe the same vertical stroke, twist and lateral bend as whale.vert.
  // Outside of a turn, the tips extend well beyond the straight spine.
  tailPoint(x, y, z, t) {
    const spine = 0.12 - x
    const phase = t * 1.83 + x * 5.48 + 3.78
    const angle = smooth(0.22, 0.53, spine) * (0.21 + 0.21 * sin(t * 1.31))
    const rise = cos(angle) * y + sin(angle) * z + 0.377 * spine * spine * sin(phase)
    const sweep = cos(angle) * z - sin(angle) * y + spine * spine * (0.072 * sin(phase * 0.42 + 0.5) - 0.29)
    return this.tail
      .set(x, rise, sweep)
      .multiplyScalar(this.length)
      .applyQuaternion(this.mesh.quaternion)
      .add(this.pos)
  }

  // Move nearby targets clear of a tapered capsule along the spine.
  avoid(target, clearance) {
    const { dir: n, pos: p } = this
    const px = target.x - p.x,
      py = target.y - p.y,
      pz = target.z - p.z
    const axial = clamp(px * n.x + py * n.y + pz * n.z, -0.47, 0.49)
    const x = px - axial * n.x,
      y = py - axial * n.y,
      z = pz - axial * n.z
    const r2 = x * x + y * y + z * z
    const gap = 0.116 + 0.064 * smooth(-0.35, 0.11, axial) + clearance
    if (r2 >= gap * gap) return
    const push = gap / Math.sqrt(0.00001 + r2) - 1
    target.x += x * push
    target.y += y * push
    target.z += z * push
  }
  passage(water, t) {
    const sample = this.probe
    let floor = -0.32,
      ceiling = 0.33
    const twist = 0.21 + 0.21 * sin(t * 1.31)
    const port = 0.066 * sin(t * 1.24 - 0.49)
    const starboard = 0.066 * sin(t * 1.24 + 0.49)
    const spread = 0.022 * sin(t * 1.24)
    for (const { x, y, z, fin, spine, twist: weight } of this.hull) {
      sample.set(x, y, z)
      if (spine > 0) {
        const phase = t * 1.83 + x * 5.48 + 3.78
        const a = twist * weight,
          c = cos(a),
          s = sin(a)
        sample.y = c * y + s * z + 0.377 * spine * spine * sin(phase)
        sample.z = c * z - s * y + spine * spine * (0.072 * sin(phase * 0.42 + 0.5) - 0.29)
      }
      if (fin > 0) {
        sample.y += fin * fin * (z < 0 ? port : starboard)
        sample.z += fin * spread * Math.sign(z)
      }
      sample.multiplyScalar(this.length).applyQuaternion(this.mesh.quaternion)
      const u = this.pos.x + sample.x,
        v = this.pos.z + sample.z
      ceiling = min(ceiling, water.height(u, v) - sample.y - 0.058)
      if (this.terrain) floor = max(floor, this.terrain(u, v) - sample.y + 0.075)
    }
    return { floor, ceiling }
  }

  update(dt, t, { water, speedZ, speedX, roll: tilt }) {
    this.speed += (min(0.05, water.energy * 0.18) - this.speed) * (1 - exp(-dt * 1.7))
    this.progress += dt * (0.157 + this.speed)
    const k = this.progress
    const x = -0.357 * sin(k) - 0.096 * cos(k),
      z = 0.273 * cos(k) + 0.044
    const p = this.pos
    p.copy(right).multiplyScalar(x).addScaledVector(front, z)
    const pitch = 0.081 * cos(1.1 * t + 0.61) + 0.071 * cos(k * 2)
    const dir = this.dir
      .copy(right)
      .multiplyScalar(-0.357 * cos(k) + 0.096 * sin(k))
      .addScaledVector(front, -0.273 * sin(k))
    dir.normalize()
    dir.y = pitch
    dir.normalize()
    lateral.crossVectors(dir, up).normalize()
    dorsal.crossVectors(lateral, dir).normalize()
    local.makeBasis(dir, dorsal, lateral)
    const bank = -0.21 * cos(k) + 0.115 * sin(t * 0.71 + 0.41) + tilt * 0.46
    this.mesh.quaternion.setFromRotationMatrix(local).multiply(roll.setFromAxisAngle(longitudinal, bank))
    this.side.copy(lateral)
    p.x += 0.006 * speedZ
    p.z -= 0.006 * speedX
    // Leave room for the tip chord and the narrow polished rim. Adjust
    // the whole animal continuously so the flukes keep their full stroke.
    for (let side = -1; side <= 1; side += 2) {
      const tip = this.tailPoint(-0.54, 0.027, side * 0.185, t)
      p.x += clamp(tip.x, -0.896, 0.896) - tip.x
      p.z += clamp(tip.z, -0.896, 0.896) - tip.z
    }
    const { floor, ceiling } = this.passage(water, t)
    const swim = 0.004 + 0.061 * cos(k) + 0.027 * sin(1.1 * t + 0.6)
    const goal = min(ceiling, max(floor + 0.021, swim - min(0.153, water.energy * 0.46)))
    const rate = goal < this.dive ? 5.9 : 3.8
    this.dive += (goal - this.dive) * (dt === 0 ? 1 : 1 - exp(-dt * rate))
    p.y = min(ceiling, max(floor, this.dive))
    // The wake starts at the notch between the two blades.
    this.tailPoint(-0.454, 0.011, 0, t)
  }
}
