import test from 'node:test'
import assert from 'node:assert/strict'
import { Matrix3, MeshBasicMaterial, PointsMaterial, Scene, ShaderMaterial } from 'three'
import { Water, INSIDE } from '../src/water.js'
import { Sediment } from '../src/sediment.js'
import { Humpback } from '../src/whale.js'
import { Shoals } from '../src/shoals.js'
import { School } from '../src/fish.js'
import { Bubbles } from '../src/bubbles.js'
import { Plankton } from '../src/plankton.js'

const active = (bubbles) => {
  let n = 0
  for (let j = 0; j < bubbles.traits.length; j += 4) {
    if (bubbles.traits[j] > 0) n++
  }
  return n
}

test('repeated impacts keep shoals inside the glass and return spray slots to the pool', () => {
  const scene = new Scene()
  const whale = new Humpback(scene, new MeshBasicMaterial())
  const shoals = new Shoals(scene, new MeshBasicMaterial())
  const school = new School(scene, new MeshBasicMaterial())
  const sediment = new Sediment(scene, new ShaderMaterial())
  const bubbles = new Bubbles(scene, new PointsMaterial())
  const plankton = new Plankton(scene, new PointsMaterial())
  const water = new Water()
  const motion = { water, localToRoom: new Matrix3(), speedX: 0, speedZ: 0, roll: 0 }
  const resting = active(bubbles)
  assert.equal(school.animals.length, 48)
  assert.equal(shoals.fish.length, 318)
  assert.equal(resting, 583)
  let peak = 0
  for (let frame = 0; frame < 60 * 15; frame++) {
    const t = frame / 60
    const moving = t < 5
    motion.speedX = moving ? Math.cos(t * 11) * 3.9 : 0
    motion.speedZ = moving ? Math.sin(t * 9) * 4.1 : 0
    motion.roll = moving ? 0.41 * Math.cos(t * 9) : 0
    if (moving && frame % 16 === 0) {
      const x = 0.79 * Math.cos(t * 5)
      const z = 0.74 * Math.sin(t * 7)
      water.impulse(x, z, 0.19, 3.7)
      school.disturb(x, z, 1.6)
      shoals.disturb(x, z, 1.6)
      sediment.disturb(x, z, 1.15)
      bubbles.burst(x, z, 1.15, water)
      bubbles.plume(x, z, -0.22)
    }
    water.update(1 / 60, t, -motion.roll, moving ? Math.sin(t * 11) * 0.26 : 0)
    whale.update(1 / 60, t, motion)
    school.update(1 / 60, t, motion, whale)
    shoals.update(1 / 60, t, motion, whale)
    sediment.update(1 / 60, t, motion)
    if (t < 6) assert.equal(sediment.mesh.visible, true)
    bubbles.update(1 / 60, t, motion)
    plankton.update(1 / 60, t, moving ? 1 : 0, school, whale)
    peak = Math.max(peak, active(bubbles))
    assert.ok(whale.pos.length() < 0.72)
    assert.ok(whale.tail.length() < 0.92)
    assert.ok(Math.abs(whale.mesh.quaternion.length() - 1) < 1e-5)
    for (const fish of shoals.fish) {
      assert.ok(Math.max(Math.abs(fish.pos.x), Math.abs(fish.pos.z)) + 0.57 * fish.length < INSIDE)
      assert.ok(Math.abs(fish.dir.length() - 1) < 1e-5)
    }
    for (const fish of school.animals) {
      const { x, y, z } = fish.pos
      assert.ok(Math.max(Math.abs(x), Math.abs(z)) + 0.5 * fish.length < INSIDE)
      assert.ok(Math.abs(y) < INSIDE)
      assert.ok(Math.abs(fish.q.length() - 1) < 1e-5)
    }
  }
  assert.ok(peak > resting + 400)
  assert.equal(active(bubbles), resting)
  assert.equal(plankton.mesh.visible, false)
  assert.equal(sediment.mesh.visible, false)
  assert.ok(plankton.p.every(Number.isFinite))
  assert.ok(shoals.mesh.instanceMatrix.array.every(Number.isFinite))
  assert.ok(bubbles.pos.every(Number.isFinite))
  for (const group of school.groups) assert.ok(group.instanceMatrix.array.every(Number.isFinite))
})
