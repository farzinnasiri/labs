import * as T from 'three'
import { sin, cos, clamp, random, min, max, exp, abs } from './math.js'
import { V } from './geometry.js'

const dust = 510
const vents = 73
const foam = 650
const spray = 720
const count = dust + vents + foam + spray
const sources = [
  [-0.691, 0.366],
  [-0.27, -0.23],
  [0.671, -0.341],
  [0.75, 0.376],
]
const rng = random(2739095)

// Three distinct time scales: slow marine snow, continuous vent bubbles and
// the short ballistic / buoyant lifetimes of spray and freshly entrained air.
export class Bubbles {
  constructor(scene, material, sheetMaterial) {
    const geometry = new T.BufferGeometry()
    const pos = (this.pos = new Float32Array(count * 3))
    const traits = (this.traits = new Float32Array(count * 4))
    for (let i = 0; i < dust + vents; i++) {
      const j = i * 4
      traits[j] = i < dust ? rng(0.00068, 0.0041) : 0.0038 + rng() ** 2 * 0.015
      traits[j + 1] = i < dust ? rng(0.09, 0.47) : rng(0.49, 0.96)
      traits[j + 2] = i < dust ? 0 : 1
      traits[j + 3] = rng(0, 200)
      this.respawn(i, true)
    }
    geometry.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage))
    geometry.setAttribute('aTraits', new T.BufferAttribute(traits, 4).setUsage(T.DynamicDrawUsage))
    this.points = new T.Points(geometry, material)
    this.points.frustumCulled = false
    this.points.renderOrder = 8
    scene.add(this.points)
    this.airborne = new Float32Array(count * 4)
    geometry.setAttribute('aVelocity', new T.BufferAttribute(this.airborne, 4).setUsage(T.DynamicDrawUsage))
    this.drop = dust + vents + foam
    this.bubble = dust + vents
    this.flow = V()
    this.due = 0
    if (sheetMaterial) {
      // A handful of ruled surfaces bridge the bulk wave and the spray.
      // Launch data are shared by all vertices of a single curling lip.
      const sheet = new T.PlaneGeometry(1, 1, 31, 9)
      this.birth = new T.InstancedBufferAttribute(new Float32Array(8 * 4).fill(-10), 4)
      this.kick = new T.InstancedBufferAttribute(new Float32Array(8 * 4), 4)
      sheet.setAttribute('aBirth', this.birth)
      sheet.setAttribute('aKick', this.kick)
      this.sheets = new T.InstancedMesh(sheet, sheetMaterial, 8)
      this.sheets.frustumCulled = false
      this.lastSheet = -1
      this.sheetIndex = 0
    }
  }

  respawn(i, init) {
    const p = i * 3
    if (i < dust) {
      this.pos[p] = rng(-0.94, 0.94)
      this.pos[p + 1] = init ? rng(-0.696, 0.512) : rng(-0.705, -0.54)
      this.pos[p + 2] = rng(-0.94, 0.94)
    } else {
      const s = sources[i % 4]
      this.pos[p] = s[0] + rng(-0.042, 0.042)
      this.pos[p + 1] = init ? rng(-0.64, 0.52) : rng(-0.69, -0.47)
      this.pos[p + 2] = s[1] + rng(-0.036, 0.036)
    }
  }

  plume(x, z, y) {
    for (let i = 0; i < 22; i++) {
      const id = this.bubble++
      if (this.bubble >= dust + vents + foam) this.bubble = dust + vents
      const p = id * 3,
        j = id * 4
      const a = i * 2.39996,
        r = rng(0.006, 0.069)
      this.pos[p] = x + cos(a) * r
      this.pos[p + 1] = max(-0.713, y) + sin(a) * r
      this.pos[p + 2] = z + rng(-0.045, 0.045)
      this.airborne[j] = cos(a) * rng(0.06, 0.68)
      this.airborne[j + 1] = 0.186 + sin(a) * rng(0.11, 0.82)
      this.airborne[j + 2] = rng(-0.31, 0.31)
      this.airborne[j + 3] = rng(1.11, 3.8)
      this.traits[j] = rng(0.002, 0.012)
      this.traits[j + 1] = 0.96
      this.traits[j + 2] = 1
      this.traits[j + 3] = rng(0, 200)
    }
  }

  burst(x, z, size, water, fromTop = true) {
    for (let i = 0; i < Math.round(46 * size); i++) {
      const isDrop = i % 4 !== 0 && fromTop
      const id = isDrop ? this.drop++ : this.bubble++
      if (this.drop >= count) this.drop = dust + vents + foam
      if (this.bubble >= dust + vents + foam) this.bubble = dust + vents
      const p = id * 3,
        j = id * 4
      const px = clamp(x + rng(-0.088, 0.088), -0.939, 0.939),
        pz = clamp(z + rng(-0.088, 0.088), -0.939, 0.939)
      const h = water.height(px, pz)
      this.pos[p] = px
      this.pos[p + 1] = isDrop ? h + 0.008 : h - rng(0.018, 0.138)
      this.pos[p + 2] = pz
      const drift = water.front(px, pz)
      this.airborne[j] = (rng(-0.62, 0.62) + drift[0] * 0.24 + drift[3] * 0.62) * size
      this.airborne[j + 1] = isDrop ? rng(0.47, 1.81) * size : rng(-1.06, -0.22) * size
      this.airborne[j + 2] = (rng(-0.61, 0.61) + drift[1] * 0.24 + drift[4] * 0.62) * size
      this.airborne[j + 3] = rng(0.67, 1.23)
      this.traits[j] =
        (isDrop ? 0.0016 + 0.0083 * rng() ** 3 : 0.0025 + 0.009 * rng() ** 2) * min(size * 1.4, 1.25)
      this.traits[j + 1] = 0.9
      this.traits[j + 2] = isDrop ? 2 : 1
      this.traits[j + 3] = rng(0, 200)
    }
  }

  update(dt, t, motion, splashes = 1) {
    const { water } = motion
    const a = this.pos,
      b = this.traits,
      v = this.airborne
    const E = water.energy
    this.due += splashes * max(0, E - 0.16) * dt * 15
    while (this.due >= 1) {
      this.due--
      let x = 0,
        z = 0,
        vel = 0
      for (let j = 0; j < 20; j++) {
        const s = rng(-0.944, 0.944),
          r = rng(-0.944, 0.944)
        const h = water.height(s, r)
        if (h > 0.9) continue
        const score = h - 0.54 + rng(0, 0.24) + water.front(s, r)[2] * 0.147
        if (score > vel) {
          x = s
          z = r
          vel = score
        }
      }
      if (!vel) continue
      if (this.sheets && t - this.lastSheet > 0.078 && vel > 0.27 && water.ice.amount < 0.1) {
        const [nx, nz, rise, vx, vz] = water.front(x, z)
        const i = this.sheetIndex++ % 8
        this.birth.setXYZW(i, x, water.height(x, z), z, t)
        this.kick.setXYZW(i, clamp(vx + 0.35 * nx, -1, 1), clamp(vz + 0.35 * nz, -1, 1),
          clamp(1.04 + 0.39 * rise, 0.73, 1.94), 0.24 + 0.31 * rng())
        this.birth.needsUpdate = this.kick.needsUpdate = true
        this.lastSheet = t
      }
      this.burst(x, z, min(1.34, 0.71 + E * 0.94), water)
    }
    if (this.sheets) this.sheets.visible = t === 0 || (splashes > 0 && t - this.lastSheet < 0.4)
    this.flow.lerp(V(motion.speedZ * 0.16, -E * 0.07, -motion.speedX * 0.16), 1 - exp(-dt * 5.8))
    const m = motion.localToRoom.elements
    const liveCount = splashes > 0 ? count : dust + vents
    this.points.geometry.setDrawRange(0, liveCount)
    if (!splashes) b.fill(0, liveCount * 4)
    for (let i = 0; i < liveCount; i++) {
      const p = i * 3,
        j = i * 4
      if (b[j] === 0) continue
      const h = water.height(a[p], a[p + 2])
      if (i < dust + vents) {
        const big = i >= dust
        const rise = big ? 0.112 + b[j] * 10.8 : 0.014
        const phase = b[j + 3] + (big ? 6 : 0.87) * t
        a[p] += dt * (0.037 * sin(phase) + this.flow.x - m[1] * rise)
        a[p + 1] += dt * (rise + this.flow.y + 0.013 * sin(phase * 1.38))
        a[p + 2] += dt * (0.029 * cos(phase) + this.flow.z - m[7] * rise)
        if (a[p + 1] >= h - 0.003 || abs(a[p]) > 0.949 || abs(a[p + 2]) > 0.949 || a[p + 1] < -0.76)
          this.respawn(i, false)
      } else {
        const falling = b[j + 2] > 1.5
        a[p] += dt * v[j]
        a[p + 1] += dt * v[j + 1]
        a[p + 2] += dt * v[j + 2]
        if (falling) {
          v[j] -= 6.1 * dt * m[1]
          v[j + 1] -= 6.1 * dt * m[4]
          v[j + 2] -= 6.1 * dt * m[7]
          if (a[p + 1] > 0.935) {
            a[p + 1] = 0.935
            v[j + 1] *= -0.22
          }
          if (abs(a[p]) > 0.949 || abs(a[p + 2]) > 0.949) {
            water.cling(a[p], a[p + 1], a[p + 2])
          } else if (a[p + 1] < h && v[j + 1] < 0) {
            if (b[j] > 0.006 && v[j + 1] < -0.5)
              water.impulse(a[p], a[p + 2], 0.034, min(0.52, -v[j + 1] * b[j] * 24))
            b[j + 2] = 1
            v[j + 1] *= 0.54
          }
        } else {
          v[j] *= 1 - 2.5 * dt
          v[j + 1] += (0.31 - v[j + 1]) * dt * 3.9
          v[j + 2] *= 1 - 2.5 * dt
        }
        v[j + 3] -= dt
        b[j + 1] = min(1, v[j + 3] * 3.7)
        if (v[j + 3] < 0 || abs(a[p]) > 0.949 || abs(a[p + 2]) > 0.949 || (!falling && a[p + 1] >= h))
          b[j] = 0
      }
    }
    this.points.geometry.attributes.position.needsUpdate = true
    this.points.geometry.attributes.aTraits.needsUpdate = true
    this.points.geometry.attributes.aVelocity.needsUpdate = true
  }
}
