import test from 'node:test'
import assert from 'node:assert/strict'
import { makeReef } from '../src/reef.js'
import { INSIDE } from '../src/water.js'

test('the living reef clears the glass and keeps one set of vertices for all views', () => {
  const { full, proxy } = makeReef()
  const { position: p, aInfo: info } = full.attributes
  assert.equal(p, proxy.attributes.position)
  assert.ok(proxy.index.count < full.index.count * 0.14)
  assert.ok(full.index.count / 3 < 335000)
  for (const geo of [full, proxy]) {
    assert.ok(geo.index.array.every((i) => i < p.count))
    for (const data of Object.values(geo.attributes)) assert.ok(data.array.every(Number.isFinite))
  }

  let broadest = 0
  for (let i = 0; i < p.count; i++) {
    // The sediment skirt seals the glass bevel, the other materials
    // must clear all six panes at rest and at the full sway amplitude.
    if (info.getX(i) === 1) continue
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    assert.ok(Math.max(Math.abs(x), Math.abs(z)) + 0.277 * info.getY(i) < INSIDE)
    assert.ok(Math.abs(y) < INSIDE)
    if (info.getX(i) === 6 && x > 0 && x < 0.3 && z >= 0.747) {
      const r = Math.hypot(x - 0.105, z - 0.747)
      broadest = Math.max(broadest, r)
    }
  }
  assert.ok(broadest > 0.03 && broadest < 0.05)
})
