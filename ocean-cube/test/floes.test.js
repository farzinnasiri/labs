import test from 'node:test'
import assert from 'node:assert/strict'
import { iceCells, FloeGeometry } from '../src/floes.js'
import { INSIDE, Water } from '../src/water.js'

test('the frozen sheet tessellates the entire waterline before it breaks', () => {
  const cells = iceCells()
  const geo = new FloeGeometry(cells)
  let sum = 0
  for (const {
    polygon,
    center: [cx, cz],
  } of cells) {
    assert.ok(polygon.length >= 3)
    let twice = 0
    for (let i = 0; i < polygon.length; i++) {
      const [x, y] = polygon[i]
      const [a, b] = polygon[(i + 1) % polygon.length]
      assert.ok(Math.max(Math.abs(x), Math.abs(y)) <= INSIDE + 1e-8)
      assert.ok((x - cx) * (b - cz) - (y - cz) * (a - cx) > -1e-10, 'clipped plate flipped')
      twice += x * b - y * a
    }
    assert.ok(twice > 0)
    sum += 0.5 * twice
  }
  assert.ok(Math.abs(sum - 4 * INSIDE ** 2) < 1e-8)
  for (const a of Object.values(geo.attributes)) {
    assert.equal(a.count, geo.attributes.position.count)
    assert.ok(a.array.every(Number.isFinite))
  }
  for (const i of geo.index.array) assert.ok(i < geo.attributes.position.count)
})

test('interrupted cooling thaws in place and full ice can be broken a second time', () => {
  const w = new Water()
  const frames = (n) => {
    for (let j = 0; j < n; j++) w.update(1 / 60, j / 60, 0.22, -0.13)
  }
  w.ice.toggle()
  frames(81)
  assert.ok(w.ice.amount > 0.1 && w.ice.amount < 1)
  w.ice.toggle()
  frames(96)
  assert.equal(w.ice.amount, 0)
  assert.equal(w.ice.target, false)
  assert.ok(w.ice.mask.every((x) => x === 0))
  for (let trial = 0; trial < 2; trial++) {
    w.ice.toggle()
    frames(263)
    assert.equal(w.ice.amount, 1)
    assert.equal(w.ice.shatter(), true)
    assert.equal(w.ice.amount, 0)
    assert.equal(w.ice.sinceBreak, 0)
    assert.equal(w.ice.hits, 0)
    frames(26)
    assert.equal(w.ice.shatter(), false)
    assert.ok(w.ice.sinceBreak > 0.39)
  }
})

test('partial freezes only crack on solid areas and leave the open center clear', () => {
  const { ice } = new Water()
  ice.toggle()
  for (let i = 0; i < 77; i++) ice.update(1 / 60)
  assert.equal(ice.solidAt(0, 0), false)
  assert.equal(ice.solidAt(0.85, 0.12), true)
  ice.crack(0, 0)
  assert.equal(ice.hits, 0)
  ice.crack(0.85, 0.12)
  assert.equal(ice.hits, 1)
  const expected = Uint8Array.from(ice.mask, (x) => Math.round(x * 255))
  assert.equal(ice.shatter(), true)
  assert.deepEqual(ice.released, expected)
  assert.ok(ice.mask.every((x) => x === 0))
  assert.equal(ice.released[0], 255)
  assert.equal(ice.released[(ice.n * ice.n) / 2 + ice.n / 2], 0)
  ice.toggle()
  for (let i = 0; i < 12; i++) ice.update(1 / 60)
  assert.equal(ice.shatter(), false)
  assert.deepEqual(ice.released, expected)
  assert.ok(ice.sinceBreak < 0.21)
})

test('all chipped seams have a partner and remain separated through three violent breaks', () => {
  const geo = new FloeGeometry(iceCells())
  const w = new Water()
  const { fans, rest, sheet } = geo
  const seams = new Map()
  for (let i = 0; i < fans.length; i += 3) {
    const a = fans[i + 1],
      b = fans[i + 2]
    if (!seams.delete(b + ',' + a)) {
      const key = a + ',' + b
      assert.equal(seams.has(key), false)
      seams.set(key, [a, b])
    }
  }
  // An unmatched edge can only be on one of the four walls.
  const atWall = (x, y) => x === y && Math.abs(Math.abs(x) - INSIDE) < 1e-6
  for (const [a, b] of seams.values()) {
    assert.ok(atWall(rest[a], rest[b]) || atWall(rest[a + 1], rest[b + 1]))
  }
  for (const [x, z] of [
    [-0.68, 0.38],
    [0, 0],
    [0.892, -0.911],
  ]) {
    w.ice.origin.set(x, z)
    w.ice.sinceBreak = 0
    let largest = 0
    for (let i = 0; i < 330; i++) {
      const gx = 0.62 * Math.cos(i * 0.142),
        gz = 0.53 * Math.sin(i * 0.119)
      if (i % 10 === 0) w.splash(0.77 * Math.cos(i), 0.69 * Math.sin(i), 4.6)
      w.update(1 / 60, i / 60, gx, gz)
      const scale = geo.update(w, gx, gz)
      assert.equal(scale, 1, 'an extreme current forced a change in horizontal speed')
      assert.ok(geo.oriented())
      let twice = 0
      for (let j = 0; j < fans.length; j += 3) {
        const c = fans[j],
          a = fans[j + 1],
          b = fans[j + 2]
        twice +=
          (sheet[a] - sheet[c]) * (sheet[b + 1] - sheet[c + 1]) -
          (sheet[b] - sheet[c]) * (sheet[a + 1] - sheet[c + 1])
      }
      // The uncontracted triangles must still tile the whole square.
      assert.ok(Math.abs(twice - 8 * INSIDE ** 2) < 1e-5)
      for (let j = 0; j < sheet.length; j++) {
        assert.ok(Math.abs(sheet[j]) <= INSIDE + 1e-6)
        largest = Math.max(largest, Math.abs(sheet[j] - rest[j]))
      }
    }
    assert.ok(largest > 0.04, 'ice did not travel with the swell')
  }
})
