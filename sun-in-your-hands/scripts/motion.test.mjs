import test from 'node:test'
import assert from 'node:assert/strict'
import { Drag, FrameBudget, Wake, home, projection } from '../src/motion.js'

test('both landmarks and their shoreline fit the portrait projection', () => {
  for (const aspect of [.4, .46, .5625, 1, 1.6, 2.4, 3.2]) {
    const [x,y] = projection(aspect)
    assert.ok(x/2 > .42 && x <= 2.4)
    assert.ok(y >= .85 && y <= 1.58)
    assert.ok(.635 + .265 * y > .83)
  }
})
test('disc follows directly after a near grab, with weight on a distant catch', () => {
  const sun = new Drag()
  sun.grab(1, ...home, 1.6)
  sun.aim(home[0]+.01,home[1],1.6)
  sun.advance(1/60,false)
  assert.ok(home[0]+.01-sun.position[0] < .004)
  sun.active = null
  sun.grab(2,.27,.87,1.6)
  sun.advance(1/60,false)
  assert.ok(sun.position[1] < .56)
  for(let i=0;i<20;i++)sun.advance(1/60,false)
  assert.ok(Math.abs(sun.position[1]-.87)<.001)
})
test('after dark, a single press restores full daylight, and reduced motion snaps', () => {
  const sun=new Drag()
  sun.grab(1,3,2,.46)
  sun.advance(1/60,true)
  assert.equal(sun.position[1],.955)
  assert.ok(sun.position[0]<.95)
  sun.grab(2,.45,.12,.46)
  sun.active=null
  sun.advance(1/60,true)
  assert.deepEqual(sun.position,[.45,.12])
  assert.equal(sun.pressure,0)
})
test('sustained misses lower quality, stable frames restore it, gaps do neither', () => {
  const budget=new FrameBudget()
  for(let i=0;i<200;i++)budget.observe(i%4===0?33.3:16.7)
  assert.equal(budget.quality,1)
  budget.reset()
  for(let i=0;i<96;i++)budget.observe(33.3)
  assert.equal(budget.quality,.84)
  for(let i=0;i<1000;i++)budget.observe(1000)
  assert.equal(budget.quality,.84)
  for(let i=0;i<432;i++)budget.observe(16.7)
  assert.equal(budget.quality,1)
})

test('a submerged drag leaves ripples at old contact points and settles on release', () => {
  const sun = new Drag()
  const wake = new Wake()
  sun.grab(1, ...home, 1.6)
  wake.advance(.016, sun, 1.6, false)
  assert.equal(wake.rings[3], 0)
  sun.position = [.5, .82]
  wake.advance(.016, sun, 1.6, false)
  assert.equal(wake.rings[3], 1)
  sun.position = [.67, .81]
  for(let i=0;i<9;i++) wake.advance(1/60, sun, 1.6, false)
  assert.equal(wake.rings[4], .5)
  assert.ok(wake.rings[6] > .14)
  sun.active = null
  for(let i=0;i<44;i++) wake.advance(1/60, sun, 1.6, false)
  assert.equal(wake.rings[3], 0)
  sun.active = 2
  wake.advance(.016, sun, 1.6, false)
  wake.advance(.016, sun, 1.6, true)
  assert.deepEqual(wake.rings, new Float32Array(24))
})

test('the whole held disc stays inside the sky when dragged beyond viewport edges', () => {
  for (const aspect of [.4, .46, .5625, 1, 1.6, 2.4, 3.2]) {
    const [, height] = projection(aspect)
    const radius = .042 * 1.117 / height
    const sun = new Drag()
    for (const x of [-1, 2]) {
      sun.aim(x, -1, aspect)
      assert.ok(sun.target[0] * aspect >= radius)
      assert.ok((1 - sun.target[0]) * aspect >= radius)
      assert.ok(sun.target[1] >= radius)
    }
  }
})

test('steady drags follow the same target at different display refresh rates', () => {
  for (const hz of [30, 60, 90, 120]) {
    const sun = new Drag()
    sun.grab(1, ...home, 1.6)
    for (let frame=1; frame<=hz; frame++) {
      sun.aim(home[0] + .23 * frame / hz, home[1] + .36 * frame / hz, 1.6)
      sun.advance(1 / hz, false)
      const dx = (sun.target[0] - sun.position[0]) * 1.6
      const dy = sun.target[1] - sun.position[1]
      assert.ok(Math.hypot(dx, dy) < .008, 'excessive lag at '+hz+' Hz')
    }
    sun.active = null
    for (let frame=0; frame<hz; frame++) sun.advance(1 / hz, false)
    assert.equal(sun.pressure, 0)
    assert.ok(Math.abs(sun.position[1] - sun.target[1]) < 1e-6)
  }
})

test('a flick coasts, delayed release stops, and a fresh catch interrupts momentum', () => {
  const fling = delay => {
    const sun = new Drag()
    sun.grab(1, ...home, 1.6, 0)
    for (let i = 1; i <= 5; i++) {
      sun.move(home[0] + .02*i, home[1], 1.6, i*16)
      sun.advance(.016, false)
    }
    sun.release(80 + delay)
    return sun
  }
  const quick = fling(5), stopped = fling(100)
  for (let i = 0; i < 60; i++) {
    quick.advance(1/60, false)
    stopped.advance(1/60, false)
  }
  assert.ok(quick.position[0] > stopped.position[0]+.043)
  assert.ok(quick.position[0] < stopped.position[0]+.12)
  assert.ok(Math.abs(stopped.position[0] - home[0] - .1) < .001)
  const caught = fling(0)
  caught.grab(2, ...caught.position, 1.6, 96)
  assert.deepEqual(caught.velocity, [0, 0])
  caught.stop()
  assert.equal(caught.warmth, 0)
})

test('a constrained device can recover to its starting budget and no higher', () => {
  const budget = new FrameBudget(1)
  for (let frame=0; frame<1600; frame++) budget.observe(33.3)
  assert.equal(budget.quality, .46)
  for (let frame=0; frame<2600; frame++) budget.observe(16.7)
  assert.equal(budget.quality, .84)
  // One late window after a long stable run should never resize the targets.
  for (let frame=0; frame<48; frame++) assert.equal(budget.observe(33.3), false)
  assert.equal(budget.quality, .84)
})

test('crossing the lake repeatedly keeps the wake bounded and stops when motion is reduced', () => {
  const sun = new Drag()
  const wake = new Wake()
  sun.grab(1, .41, .81, 1.6)
  let active=0
  for (let frame=1; frame<=180; frame++) {
    sun.move(.5+.32*Math.sin(frame*.102), .813, 1.6, frame*1000/60)
    sun.advance(1/60,false)
    wake.advance(1/60,sun,1.6,false)
    const packets=wake.rings.filter((strength,i)=>i%4===3 && strength>0)
    active=Math.max(active,packets.length)
    assert.ok(packets.every(strength=>strength<=1))
    assert.ok(wake.rings.every(Number.isFinite))
  }
  assert.equal(active,6)
  sun.release(3000)
  sun.advance(1/60,true)
  wake.advance(1/60,sun,1.6,true)
  assert.deepEqual(wake.rings,new Float32Array(24))
  assert.deepEqual(sun.velocity,[0,0])
  assert.deepEqual(sun.position,sun.target)
  assert.equal(sun.pressure,0)
})

test('a fast hand never leaves the disc after pickup, including coalesced events', () => {
  for (const aspect of [.46, 1, 1.6, 2.4]) {
    const sun = new Drag()
    sun.grab(1, ...home, aspect, 0)
    for (let i=1; i<=48; i++) {
      sun.move(.5+.413*Math.sin(i*.674), .5+.392*Math.cos(i*.551), aspect, 8*i)
      sun.advance(.008, false)
      const dx=(sun.target[0]-sun.position[0])*aspect
      assert.ok(Math.hypot(dx,sun.target[1]-sun.position[1]) <= .00721)
    }
  }
})
