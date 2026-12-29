import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Ray, Vector2, Vector3 } from 'three'
import { windowLight } from '../src/light.js'
import { LEVEL } from '../src/water.js'

const cube = new Box3(new Vector3(-1, -1, -1), new Vector3(1, 1, 1))
const surface = new Vector3(0, LEVEL, 0)
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} differs from ${b}`)

for (const [layout, forward, scale, face] of [
  ['desktop', new Vector2(3.35, 6.8), 1, 'x'],
  ['portrait', new Vector2(0.675, 7.08), 2.53, 'z'],
]) {
  test(`${layout} light traces back to the pane and exits below the centre`, () => {
    const pane = new Vector3(), air = new Vector3(), water = new Vector3()
    windowLight(forward.normalize(), scale, pane, air, water)
    const across = new Vector2(forward.y, -forward.x)
    const offset = new Vector2(air.x, air.z).multiplyScalar(pane.y - LEVEL)
    close(air.y, 1)
    close(offset.dot(across), pane.x)
    close(offset.dot(forward), pane.z)
    assert.ok(pane.y > 1 && pane.x < 0 && pane.z < 0)

    // Snell's law on both tangents of the resting surface.
    air.normalize()
    close(water.length(), 1)
    close(water.x * 1.333, air.x)
    close(water.z * 1.333, air.z)
    const exit = new Ray(surface, water.negate()).intersectBox(cube, new Vector3())
    close(exit[face], 1)
    assert.ok(exit.y < 0 && exit.y > -1)
  })
}
