// Cross-check the rendered pose, sampling every fourth vertex at 20 Hz.
// The displacement is mirrored from whale.vert. This probes the glass,
// interpolated water level, sand and an independent map of the static reef.
import assert from 'node:assert/strict'
import { Humpback } from '../src/whale.js'
import { Water, INSIDE } from '../src/water.js'
import { Vector3, MeshBasicMaterial, Scene } from 'three'
import { smooth } from '../src/math.js'
import { bed, makeReef } from '../src/reef.js'
const { abs, cos, sin, sign, max, min } = Math
// This is twice the resolution of the swim controller's height map.
// Pad one bin in each direction and check against the undeformed growth.
// This catches a branch inside a fin even without a direct vertex hit.
const reef = makeReef().full
const top = new Float32Array(128 * 128).fill(-0.96)
const coords = reef.attributes.position
const column = (x, z) => Math.floor((z + 1) * 64) * 128 + Math.floor((x + 1) * 64)
for (let i = 0; i < coords.count; i++) {
  const k = column(coords.getX(i), coords.getZ(i)),
    y = coords.getY(i)
  for (const d of [0, -1, 1, -128, 128]) top[k + d] = max(top[k + d], y)
}
for (const type of ['idle', 'held', 'toss']) {
  const whale = new Humpback(new Scene(), new MeshBasicMaterial(), reef)
  const { position: p, aInfo: info } = whale.mesh.geometry.attributes
  const water = new Water()
  const motion = { water, roll: 0, speedX: 0, speedZ: 0 }
  const out = {
    type,
    count: 0,
    wall: 1,
    surface: 1,
    bed: 1,
    reef: 1,
    over: 0,
    above: 0,
    below: 0,
    part: null,
    verticalStep: 0,
  }
  const v = new Vector3()
  for (let i = 0; i < 60 * 43; i++) {
    const t = i / 60
    let x = 0,
      z = 0
    if (type === 'held') {
      x = 0.543 * cos(t * 0.81)
      z = 0.543 * sin(t * 0.81)
      motion.roll = -x * 0.9
    } else if (type === 'toss') {
      motion.roll = 0.448 * sin(t * 9.2)
      motion.speedX = 3.14 * cos(t * 12)
      motion.speedZ = 4.8 * sin(t * 9.31)
      x = -motion.roll
      z = 0.231 * cos(t * 6.4)
      if (i % 21 === 0) {
        water.impulse(0.77 * sin(t * 6.3), 0.73 * cos(t * 4.8), 0.24, -3.38)
        water.splash(0.77 * sin(t * 6.3), 0.73 * cos(t * 4.8), 3.8)
      }
    }
    water.update(1 / 60, t, x, z)
    const previous = whale.pos.y
    whale.update(1 / 60, t, motion)
    if (i > 0) out.verticalStep = max(out.verticalStep, abs(whale.pos.y - previous))
    if (i % 3) continue
    for (let j = 0; j < p.count; j += 4) {
      const vx = p.getX(j),
        vy = p.getY(j),
        vz = p.getZ(j)
      const part = info.getX(j)
      const fin = part === 2 ? info.getY(j) : 0
      const spine = max(0.12 - vx, 0) * (1 - fin)
      const phase = t * 1.83 + vx * 5.48 + 3.78
      const roll = smooth(0.22, 0.53, spine) * (0.21 + 0.21 * sin(t * 1.31))
      let py = cos(roll) * vy + sin(roll) * vz
      let pz = -sin(roll) * vy + cos(roll) * vz
      py += 0.377 * spine ** 2 * sin(phase)
      pz += spine ** 2 * (0.072 * sin(phase * 0.42 + 0.5) - 0.29)
      py += fin ** 2 * 0.066 * sin(t * 1.24 + sign(pz) * 0.49)
      pz += fin * 0.022 * sin(t * 1.24) * sign(pz)
      v.set(vx, py, pz).multiplyScalar(whale.length).applyQuaternion(whale.mesh.quaternion).add(whale.pos)
      const edge = INSIDE - max(abs(v.x), abs(v.z))
      const air = water.height(v.x, v.z) - v.y
      if (edge < out.wall) {
        out.wall = edge
        out.part = part
        out.wallT = t
      }
      if (air < out.surface) {
        out.surface = air
        out.at = t
        out.topPart = part
      }
      out.bed = min(out.bed, v.y - bed(v.x, v.z))
      const gap = v.y - top[column(v.x, v.z)]
      if (gap < out.reef) {
        out.reef = gap
        out.reefT = t
        out.reefPart = part
      }
      if (gap < 0) out.below++
      out.count++
      if (edge < 0) out.over++
      if (air < 0) out.above++
    }
  }
  console.log(JSON.stringify(out))
  assert.ok(
    out.wall > 0 && out.bed > 0 && out.surface > 0 && out.reef > 0,
    'Whale left the water during ' + type,
  )
}
