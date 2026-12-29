import test from 'node:test'
import assert from 'node:assert/strict'
import { Water, LEVEL } from '../src/water.js'
import { Motion } from '../src/motion.js'
import { SoundField } from '../src/sound/field.js'
import { bank } from '../src/sound/bank.js'

function instrument() {
  const events = []
  const water = new Water()
  const motion = { water }
  const field = new SoundField(motion, (kind, gain, pan) => events.push({ kind, gain, pan }))
  const advance = (frames = 1) => {
    for (let i = 0; i < frames; i++) field.update(1 / 60)
  }
  return { water, motion, field, events, advance }
}

test('the sample edits leave headroom for decoder padding and end quickly', () => {
  let end = 0
  for (const [offset, duration] of Object.values(bank)) {
    assert.ok(offset - end >= 0.08 && duration > 0 && duration <= 0.7)
    end = offset + duration
  }
  assert.equal(Object.keys(bank).filter(k => k.startsWith('water')).length, 9)
  assert.ok(bank.tap[1] < 0.2)
})

test('taps on the lower glass are quieter than taps above the water', () => {
  const { motion, events, advance } = instrument()
  motion.onWaterTap(0.52, 0.2, LEVEL)
  motion.onWaterTap(-0.2, 0, LEVEL - 0.3)
  motion.onWaterTap(0.52, 0.2, -0.65)
  advance(60)
  assert.deepEqual(events.map((e) => e.kind), ['tap', 'tap', 'tap'])
  assert.ok(events[0].gain > events[1].gain)
  assert.ok(events[0].pan > 0)
})

test('a wider and faster arriving front plays a louder slosh, without a bed at rest', () => {
  const { water, events, advance } = instrument()
  const n = water.ice.n
  const crest = (right, width, speed) => {
    water.energy = 0.3
    for (let j = 0; j < width; j++) {
      const wall = (j + 8) * n + (right ? n - 1 : 0)
      water.h[wall] = 0.1
      water.v[wall] = 0.8
      water.fluxX[wall + (right ? -7 : 6)] = right ? speed : -speed
    }
    advance(1)
    water.v.fill(0)
    water.fluxX.fill(0)
    advance(35)
  }
  crest(false, 12, 0.08)
  crest(true, 23, 0.08)
  crest(false, 23, 0.33)
  water.energy = 0
  advance(90)
  assert.deepEqual(events.map((e) => e.kind), ['wall', 'wall', 'wall'])
  assert.ok(events[0].gain < events[1].gain && events[1].gain < events[2].gain)
  assert.ok(events[0].pan < 0 && events[1].pan > 0)
})

// Use the production springs and camera. Browser input and the cost of the
// wave solver are unnecessary for measuring the desk clearance.
function desk(fps) {
  class UnboundMotion extends Motion {
    bind() {}
  }
  const water = new Water()
  water.update = () => {}
  const media = globalThis.matchMedia
  globalThis.matchMedia = () => ({ matches: false })
  const motion = new UnboundMotion(null, water)
  if (media) globalThis.matchMedia = media
  else delete globalThis.matchMedia
  motion.resize(1440, 900)
  const hits = []
  let time = 0
  new SoundField(motion, (kind, gain, pan) => {
    assert.equal(kind, 'land')
    hits.push({ gain, pan, gap: motion.center.y, time })
  })
  const run = (seconds) => {
    for (let i = 0; i < Math.round(seconds * fps); i++) {
      time += 1 / fps
      motion.update(1 / fps, time)
    }
  }
  return { motion, hits, run }
}

test('only a deliberate tilt can land, and a new grip stops the swing', () => {
  const { motion, hits, run } = desk(60)
  run(3)
  motion.drag = { x: 0.008, y: 0, dist: 5 }
  run(0.3)
  motion.drag = null
  run(1.6)
  motion.drag = { x: 0.5, y: 0, dist: 330 }
  run(3)
  motion.drag = null
  run(0.1)
  motion.drag = { x: 0.4, y: 0, dist: 290 }
  run(2)
  assert.deepEqual(hits, [])
  motion.drag = null
  run(0.3)
  assert.equal(hits.length, 1)
  motion.keys.add('ArrowLeft')
  run(2)
  assert.equal(hits.length, 1)
  motion.keys.clear()
  run(3)
  assert.equal(hits.length, 2)
  assert.ok(hits[0].pan < 0 && hits[1].pan > 0)
  assert.ok(hits[0].gain > hits[1].gain)
})

test('contact follows speed and tilt, with one quiet opposite-edge return after a steep drop', () => {
  for (const fps of [20, 30, 60, 90, 120, 144]) {
    const { motion, hits, run } = desk(fps)
    motion.drag = { x: -0.05, y: 0, dist: 32 }
    run(1)
    motion.drag = null
    run(2)
    motion.drag = { x: 0.48, y: -0.212, dist: 330 }
    run(1)
    motion.drag = null
    run(2)
    assert.equal(motion.pitch, 0)
    assert.equal(motion.roll, 0)
    motion.shakeTime = 0
    run(4)
    assert.equal(hits.length, 4)
    const [soft, hard, rock, shake] = hits
    assert.ok(hits.every((hit) => hit.gap <= 0.035))
    assert.ok(hard.time > 4.18 && hard.time < 4.26)
    assert.ok(rock.time - hard.time > 0.08 && rock.time - hard.time < 0.18)
    assert.ok(soft.pan > 0 && hard.pan < 0 && rock.pan > 0)
    assert.ok(hard.gain > 2.5 * soft.gain && rock.gain < 0.33 * hard.gain)
    assert.ok(soft.gain < shake.gain && shake.gain < hard.gain)
  }
})

test('the advancing front crackles in stages and the last crack plays only the break', () => {
  const { water: { ice }, events, advance } = instrument()
  assert.equal(ice.crack(0, 0), false)
  ice.toggle()
  for (let i = 0; i < 226; i++) {
    ice.update(1 / 60)
    advance()
  }
  assert.deepEqual(events.map((e) => e.kind), ['grow', 'grow1', 'grow2', 'grow3'])
  events.length = 0
  for (const x of [-0.61, 0.48, 0.22]) {
    ice.crack(x, 0.26)
    advance(18)
  }
  assert.deepEqual(events.map((e) => e.kind), ['split', 'snap', 'break'])
  assert.ok(events[0].gain < events[2].gain && events[0].pan < 0 && events[1].pan > 0)
})

test('unmuting and thawing are silent', () => {
  const { field, events, water: { ice }, advance } = instrument()
  ice.toggle()
  ice.update(4)
  field.synchronize()
  advance(60)
  ice.toggle()
  for (let i = 0; i < 150; i++) {
    ice.update(1 / 60)
    advance()
  }
  assert.deepEqual(events, [])
})

test('a held tilt falls silent, with fresh sound on release', () => {
  const { water, events, advance } = instrument()
  let time = 0
  function hold(frames, x, z) {
    for (let i = 0; i < frames; i++) {
      time += 1 / 60
      water.update(1 / 60, time, x, z)
      advance()
    }
  }
  hold(210, 0.48, 0.28)
  assert.ok(events.some(e => e.kind === 'wall'))
  events.length = 0
  hold(180, 0.48, 0.28)
  assert.deepEqual(events, [])
  hold(75, 0, 0)
  assert.ok(events.some(e => e.kind === 'wall'))
})

test('shards only sound while moving water carries them', () => {
  for (const energy of [0, 0.4]) {
    const { water, events, advance } = instrument()
    const { ice } = water
    ice.toggle()
    ice.update(4)
    ice.shatter()
    water.energy = energy
    for (let i = 0; i < 130; i++) {
      ice.update(1 / 60)
      advance()
    }
    assert.deepEqual(events.map(e => e.kind), energy ? ['break', 'chips', 'chips1'] : ['break'])
  }
})

test('one continuous push on a pane makes one sound even as it grows', () => {
  const { water, events, advance } = instrument()
  const n = water.ice.n
  water.energy = 0.18
  for (let frame = 0; frame < 110; frame++) {
    for (let row = 10; row < 32; row++) {
      water.v[row * n] = 0.7
      water.fluxX[row * n + 6] = -(0.09 + frame * 0.003)
    }
    advance()
  }
  assert.equal(events.length, 1)
  water.v.fill(0)
  advance(6)
  for (let row = 10; row < 32; row++) water.v[row * n] = 0.7
  advance()
  assert.equal(events.length, 2)
  assert.ok(events[1].gain > events[0].gain)
})
