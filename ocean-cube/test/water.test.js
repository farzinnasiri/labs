import test from 'node:test'
import assert from 'node:assert/strict'
import { Water, INSIDE, LEVEL } from '../src/water.js'
import { FrameBudget } from '../src/quality.js'

const mean = (a) => a.reduce((x, y) => x + y) / a.length
const rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length)

test('standing tilt approaches a level surface in room space', () => {
  const w = new Water()
  const n = Math.sqrt(w.h.length)
  for (let i = 0; i < 60 * 8; i++) w.update(1 / 60, i / 60, 0.14, -0.07)
  const errors = w.h.map((x, i) => {
    const u = (2 * (i % n)) / (n - 1) - 1
    const v = (2 * Math.floor(i / n)) / (n - 1) - 1
    return x - INSIDE * (0.14 * u - 0.07 * v)
  })
  assert.ok(rms(errors) < 0.002)
  assert.ok(Math.abs(mean(w.h)) < 1e-6)
})

test('wall impacts preserve volume, stay inside the lid and settle', () => {
  const w = new Water()
  let crest = 0,
    activity = 0
  for (let i = 0; i < 3 * 60; i++) {
    if (i % 11 === 0) w.impulse(Math.cos(i) * 0.83, Math.sin(i) * 0.81, 0.2, 4.4)
    w.update(1 / 60, i / 60, Math.sin(i / 15) * 0.64, Math.cos(i / 25) * 0.41)
    const avg = mean(w.h)
    assert.ok(Math.abs(avg) < 1e-6, 'volume changed by ' + avg)
    activity = Math.max(activity, w.energy)
    for (let k = 0; k < w.data.length; k += 4) {
      crest = Math.max(crest, w.data[k])
      assert.ok(w.data[k] < INSIDE && w.data[k] > -INSIDE)
    }
  }
  assert.ok(crest > 0.945)
  assert.ok(activity > 0.4)
  assert.ok(Math.max(...w.foam) > 0.1)
  assert.ok(Math.max(...w.flash) > 0.1)
  for (let i = 0; i < 10 * 60; i++) w.update(1 / 60, i / 60, 0, 0)
  assert.ok(w.energy < 0.01)
  assert.ok(rms(w.h) < 0.004)
  assert.ok(Math.max(...w.flash) < 0.005)
  for (const x of [-10, -INSIDE, 0, INSIDE, 10]) assert.ok(Number.isFinite(w.height(x, -x)))
})

test('fixed steps produce similar slosh at different display rates', () => {
  function sample(rate) {
    const w = new Water()
    w.impulse(0.17, -0.28, 0.157, 4.0)
    for (let i = 0; i < rate; i++) w.update(1 / rate, i / rate, 0.23, 0.04)
    return w.h
  }
  const a = sample(30),
    b = sample(120)
  assert.ok(rms(a.map((x, i) => x - b[i])) < 0.009)
})

test('sustained misses reduce effects before resolution and both recover on a fast run', () => {
  const q = new FrameBudget()
  const base = q.resize(1440, 900, 2)
  assert.ok(base > 1 && base < 2)
  q.measure(91)
  for (let i = 0; i < 59; i++) assert.equal(q.measure(16.7), 0)
  let changed = 0
  for (let i = 0; i < 60; i++) changed = q.measure(32)
  assert.equal(changed, base)
  assert.ok(q.factor < 1)
  for (let i = 0; i < 60; i++) changed = q.measure(32)
  assert.ok(changed < base && changed > 0)
  for (let i = 0; i < 600; i++) changed = q.measure(16.7)
  for (let i = 0; i < 600; i++) changed = q.measure(16.7)
  assert.equal(changed, base)
  assert.equal(q.factor, 1)
})

test('spray samples face the descending slope and the wall film falls back after contact', () => {
  const w = new Water()
  // The positive-x wall is row one. Its fourth channel retains the high water mark.
  const n = Math.sqrt(w.h.length)
  const at = (n + Math.floor(n / 2)) * 4 + 3
  for (let i = 0; i < 60; i++) w.update(1 / 60, i / 60, 0.31, 0)
  const mark = w.panes[at]
  const [normalX, normalZ, speed] = w.front(0, 0)
  assert.ok(normalX < 0 && Math.abs(normalZ) < 0.5 && Number.isFinite(speed))
  assert.ok(mark > 0.8)
  for (let i = 0; i < 120; i++) w.update(1 / 60, 1 + i / 60, 0, 0)
  assert.ok(w.panes[at] < mark)
  for (let i = 0; i < 240; i++) w.update(1 / 60, 3 + i / 60, 0, 0)
  assert.ok(w.panes[at] < 0.69)
  assert.ok(Math.max(...w.foam) < 0.02)
})

test('separable wind matches the four traveling ripples at the grid', () => {
  const w = new Water()
  const n = Math.sqrt(w.h.length)
  const { sin, cos } = Math
  for (const t of [0, 0.63, 1.72, 16.9, 100.27]) {
    w.update(0, t, 0, 0)
    for (let i = 0; i < n; i += 5)
      for (let j = 0; j < n; j += 7) {
        const x = (2 * INSIDE * i) / (n - 1) - INSIDE,
          z = (2 * INSIDE * j) / (n - 1) - INSIDE
        const expected =
          0.57 +
          0.0016 * sin(6.7 * x + 3.8 * z - 1.95 * t + 0.4 * cos(4 * z - t)) +
          0.0011 * sin(9.3 * x - 6.5 * z + 2.45 * t + 0.5 * sin(5 * x)) +
          0.0012 * sin(11 * z + 5.2 * x + 2.8 * t) +
          0.00087 * sin(17 * x + 15 * z - 3 * t)
        assert.ok(Math.abs(w.data[4 * (j * n + i)] - expected) < 1e-7)
      }
  }
})

test('the run-up continues above receding water, then drains beneath the lid', () => {
  const w = new Water()
  const n = Math.sqrt(w.h.length)
  let rise = 0,
    maximum = 0
  for (let i = 0; i < 360; i++) {
    if (i === 6) {
      w.impulse(0.82, 0.08, 0.23, -3.81)
      w.splash(0.82, 0.08, 3.6)
    }
    w.update(1 / 60, i / 60, 0, 0)
    for (let j = 0; j < n; j++) {
      const top = w.panes[4 * (n + j)]
      const h = w.data[(n - 1 + j * n) * 4]
      if (i < 90) rise = Math.max(rise, top - h)
      assert.ok(top >= h - 1e-6 && top <= INSIDE)
      maximum = Math.max(maximum, top)
      if (i === 359) assert.ok(top - h < 0.024)
    }
  }
  assert.ok(rise > 0.07 && maximum > 0.81)
})

test('ice stiffens the surface from the panes, keeps the lid sealed and gives way on the third tap', () => {
  const w = new Water()
  const n = Math.sqrt(w.h.length)
  w.ice.toggle()
  for (let i = 0; i < 80; i++) w.update(1 / 60, i / 60, 0.22, -0.13)
  assert.ok(w.ice.mask[0] > 0.95)
  assert.ok(w.ice.mask[(n * n + n) / 2] < 0.05)
  for (let i = 80; i < 290; i++) w.update(1 / 60, i / 60, 0.22, -0.13)
  assert.equal(w.ice.amount, 1)
  assert.ok(w.energy < 0.001)
  assert.ok(rms(w.h) < 0.001)
  w.impulse(0, 0, 0.24, 4)
  assert.ok(rms(w.v) < 0.001)
  assert.equal(w.ice.crack(0.19, 0.52), false)
  assert.equal(w.ice.crack(-0.17, 0.23), false)
  assert.equal(w.ice.crack(0.23, -0.27), true)
  assert.equal(w.ice.sinceBreak, 0)
  assert.ok(w.ice.mask.every((x) => x === 0))
  w.impulse(0.24, -0.26, 0.19, 3.14)
  w.update(1 / 60, 5, 0, 0)
  assert.ok(w.energy > 0.06)
  assert.ok(Math.abs(mean(w.h)) < 1e-6)
})

test('undisturbed ripples stay below one thousandth of the cube height RMS', () => {
  const w = new Water()
  for (let i = 0; i < 10; i++) {
    w.update(1 / 60, i * 0.43, 0, 0)
    const heights = w.data.filter((_, n) => n % 4 === 0)
    const wave = rms(heights.map((y) => y - LEVEL))
    assert.ok(wave > 0.0008 && wave < 0.002)
  }
})

test('a corner held against the lid goes still and drains when released', () => {
  const w = new Water()
  for (let i = 0; i < 360; i++) w.update(1 / 60, i / 60, 0.48, 0.28)
  assert.ok(w.height(0.9, 0.9) > 0.945)
  assert.ok(Math.abs(mean(w.h)) < 1e-6)
  assert.ok(w.energy < 0.015)
  assert.ok(Math.max(...w.foam) < 0.02)
  for (let i = 0; i < 20; i++) w.update(1 / 60, 6 + i / 60, 0, 0)
  assert.ok(w.energy > 0.1)
})
