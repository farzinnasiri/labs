import test from 'node:test'
import assert from 'node:assert/strict'
import { Water, LEVEL } from '../src/water.js'
import { SoundField } from '../src/sound/field.js'
import { bank } from '../src/sound/bank.js'

function instrument() {
  const events = []
  const water = new Water()
  const motion = { water, camera: { matrixWorld: { elements: [1, 0, 0] } }, zoom: 1, night: 0 }
  const engine = {
    sediment: { index: 0, pulses: [{ x: 0.2, y: 0.1, w: 0.8 }] },
    whale: { progress: 0, pos: { x: 0, y: 0, z: 0 } },
    floes: { visible: false },
  }
  const field = new SoundField(motion, engine, (kind, gain, pan) => events.push({ kind, gain, pan }), 8248)
  const advance = (frames = 1) => {
    for (let i = 0; i < frames; i++) field.update(1 / 60)
  }
  return { water, motion, engine, field, events, advance }
}

test('the sample edits leave headroom for decoder padding between neighbouring sounds', () => {
  let end = 0
  for (const [offset, duration] of Object.values(bank)) {
    assert.ok(offset - end >= 0.08 && duration > 0.15)
    end = offset + duration
  }
})

test('a tap on water, an underwater tap and a disturbance of the bed are distinct', () => {
  const { motion, engine, events, advance } = instrument()
  motion.onWaterTap(0.52, 0.2, LEVEL)
  motion.onWaterTap(-0.2, 0, LEVEL - 0.3)
  motion.onWaterTap(0.52, 0.2, -0.65)
  engine.sediment.index++
  advance(60)
  assert.deepEqual(
    events.map((e) => e.kind),
    ['tap', 'bubbles', 'bubbles', 'sand'],
  )
  assert.ok(events[0].pan > 0 && events[1].pan < 0 && events[2].gain < events[1].gain)
})

test('moving water pans to the rising side, follows energy, and settles to rest', () => {
  const { water, field, advance } = instrument()
  const n = water.ice.n
  const side = (index, energy) => {
    water.v.fill(0)
    water.v[n * (n >> 1) + index] = 2.5
    water.energy = energy
    advance()
    return { pan: field.pan, flow: field.flow }
  }
  const left = side(0, 0.18)
  const right = side(n - 1, 0.81)
  assert.ok(left.pan < -0.2 && right.pan > 0.2)
  assert.ok(right.flow > left.flow && left.flow > 0)
  water.v.fill(0)
  water.energy = 0
  advance()
  assert.equal(field.flow, 0)
  assert.equal(field.pan, 0)
})

test('a crest held against the lid knocks only once until it recedes', () => {
  const { water, events, advance } = instrument()
  water.lidCell = 0
  water.lidSpeed = 1.1
  advance(150)
  assert.equal(events.length, 1)
  water.lidSpeed = 0
  advance(30)
  water.lidSpeed = 1.1
  advance()
  assert.deepEqual(
    events.map((e) => e.kind),
    ['lid', 'lid'],
  )
})

test('three taps crack actual ice three times and a break cannot also trigger thaw', () => {
  const {
    water: { ice },
    events,
    advance,
  } = instrument()
  assert.equal(ice.crack(0, 0), false)
  ice.toggle()
  for (let i = 0; i < 226; i++) {
    ice.update(1 / 60)
    advance()
  }
  assert.ok(events.some((e) => e.kind === 'freeze') && events.some((e) => e.kind === 'creak'))
  events.length = 0
  for (const x of [-0.61, 0.48, 0.22]) {
    ice.crack(x, 0.26)
    advance(18)
  }
  assert.deepEqual(
    events.map((e) => e.kind),
    ['crack', 'crack', 'crack', 'break'],
  )
  assert.ok(events[0].gain < events[2].gain && events[0].pan < 0 && events[1].pan > 0)
})

test('switching sound back on does not replay a missed freeze, whale or sand pulse', () => {
  const {
    engine,
    field,
    events,
    water: { ice },
    advance,
  } = instrument()
  advance()
  ice.toggle()
  ice.update(4)
  engine.whale.progress += 6
  engine.sediment.index++
  field.synchronize()
  advance(60)
  assert.equal(field.coverage, 1)
  assert.deepEqual(events, [])
  ice.toggle()
  for (let i = 0; i < 150; i++) {
    ice.update(1 / 60)
    advance()
  }
  assert.equal(field.coverage, 0)
  assert.ok(events.length > 0 && events.every((e) => e.kind === 'thaw'))
})

test('neighbouring released plates sound when closing, never while still or separating', () => {
  const {
    engine,
    water: { ice },
    events,
    advance,
  } = instrument()
  const rest = new Float32Array([-0.1, 0, 0.1, 0, 0, -0.1, 0, 0.1])
  const sheet = rest.slice()
  engine.floes = { visible: true, geometry: { rest, sheet, fans: [0, 4, 6, 2, 6, 4] } }
  ice.sinceBreak = 0.45
  ice.released.fill(255)
  advance(30)
  sheet[2] += 0.06
  advance(30)
  assert.deepEqual(events, [])
  sheet[2] -= 0.025
  advance(30)
  ice.released.fill(0)
  sheet[2] -= 0.025
  advance(30)
  assert.deepEqual(
    events.map((e) => e.kind),
    ['plates'],
  )
})
