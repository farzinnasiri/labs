import test from 'node:test'
import assert from 'node:assert/strict'
import { FrameBudget, bufferSize, exposureScale } from '../src/quality.js'

test('a moving exposure reuses one surface across the first zoom boundary',()=>{
  const budget=new FrameBudget()
  function exposureAt(zoom) {
    budget.focus(zoom)
    const [w,h]=bufferSize(1440,900,2,1,8192,budget.pixels)
    const scale=exposureScale(w,h)
    return [Math.round(w*scale),Math.round(h*scale)]
  }
  assert.deepEqual(exposureAt(1),[2160,1350])
  assert.deepEqual(exposureAt(1.46),[2160,1350])
  assert.deepEqual(exposureAt(2.52),[1968,1230])
  assert.equal(exposureScale(780,1688),1)
  assert.equal(exposureScale(1440,900),1)
})

test('retina stays native while very large and panoramic displays respect GPU limits',()=>{
  assert.deepEqual(bufferSize(1440,900,2,1,8192), [2880,1800])
  assert.deepEqual(bufferSize(390,844,3,1,4096), [780,1688])
  assert.deepEqual(bufferSize(12000,500,2,1,4096), [4096,171])
  const [w,h]=bufferSize(2560,1440,2,1,8192)
  assert.ok(w*h<5204000 && w*h>5196000)
})

test('intermittent delays leave detail alone, sustained misses reduce and recover slowly',()=>{
  const budget=new FrameBudget()
  for (let i=0;i<320;i++) budget.sample(i%43 ? 16.67 : 84)
  assert.equal(budget.scale,1)
  budget.reset()
  for(let i=0;i<60;i++) budget.sample(33.34)
  assert.equal(budget.scale,.83)
  for(let i=0;i<660;i++) budget.sample(16.67)
  assert.equal(budget.scale,.83)
  for(let i=0;i<60;i++) budget.sample(16.67)
  assert.ok(budget.scale>.83 && budget.scale<1)
})

test('severe stalls cannot evade downscaling or reduce scale below the floor',()=>{
  const budget=new FrameBudget()
  for(let i=0;i<8;i++) budget.sample(172)
  assert.equal(budget.scale,.75)
  for(let i=0;i<444;i++) budget.sample(100)
  assert.equal(budget.scale,.56)
  budget.reset()
  assert.equal(budget.scale,.56)
})

test('the macro cap only cuts excess density and holds through small zoom reversals',()=>{
  const budget=new FrameBudget()
  assert.equal(budget.focus(1.07),false)
  assert.equal(budget.focus(1.37),true)
  const intermediate=budget.pixels
  assert.equal(budget.focus(1.63),false)
  assert.equal(budget.focus(1.81),true)
  assert.equal(budget.focus(1.55),false)
  assert.ok(budget.pixels<intermediate)
  const [w,h]=bufferSize(1440,900,2,budget.scale,8192,budget.pixels)
  assert.ok(w*h<2423000 && w*h>2417000)
  assert.deepEqual(bufferSize(390,844,3,1,4096,budget.pixels),[780,1688])
  assert.deepEqual(bufferSize(1440,900,1,1,4096,budget.pixels),[1440,900])
  assert.equal(budget.focus(1.44),true)
  assert.equal(budget.pixels,intermediate)
  assert.equal(budget.focus(1.08),false)
  assert.equal(budget.focus(1.03),true)
  assert.ok(budget.pixels>intermediate)
  assert.equal(budget.focus(2.4),true)
  assert.equal(budget.focus(1),true)
  assert.ok(budget.pixels>intermediate)
})
