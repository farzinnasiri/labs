import test from 'node:test'
import assert from 'node:assert/strict'
import { BreathDetector } from '../src/breath.js'
import { randomSource } from '../src/math.js'

const fft=2048
const silence=new Float32Array(fft/2).fill(-Infinity)

function sample(rate=48000) {
  const detector=new BreathDetector(rate,fft)
  const random=randomSource(211)
  let ms=0
  function apply(frame,n,interval=1000/30) {
    let peak=0
    for(let i=0;i<n;i++) {
      ms+=interval
      const bins=typeof frame==='function' ? frame() : frame
      peak=Math.max(peak,detector.measure(bins,ms))
    }
    return peak
  }
  function noise(level=-45) {
    return Float32Array.from(silence,(_,i)=>{
      const hz=rate*i/fft
      const rolloff=10*Math.log10(1+(hz/447)**2)
      return level-10*random()-rolloff
    })
  }
  return {detector,apply,noise}
}

test('the microphone stays quiet on silence, a sustained tone and a single knock',()=>{
  const {apply,noise}=sample()
  assert.equal(apply(silence,24),0)
  const tone=silence.slice()
  tone[11]=-22
  tone[10]=tone[12]=-27
  assert.equal(apply(tone,37),0)
  assert.equal(apply(silence,18),0)
  assert.equal(apply(noise,2),0)
  assert.equal(apply(silence,22),0)
})

test('broad turbulent noise triggers, survives a short gap and releases in quiet',()=>{
  for (const rate of [16000,44100,48000,96000]) {
    const {apply,noise,detector}=sample(rate)
    assert.equal(apply(silence,17),0)
    assert.equal(apply(noise,3),0)
    assert.ok(apply(noise,5)>.74)
    assert.ok(apply(silence,1)>.42)
    assert.ok(apply(noise,7)>.74)
    apply(silence,6)
    assert.equal(detector.active,false)
    assert.equal(apply(silence,7),0)
  }
})

test('a steady room rumble is learned, but a stronger gust still crosses the relative threshold',()=>{
  const {apply,noise}=sample()
  const room=()=>noise(-64)
  assert.equal(apply(room,120),0)
  assert.ok(apply(()=>noise(-39),12)>.6)
  apply(room,8)
  assert.equal(apply(room,24),0)
})

test('a gap in animation frames cannot turn one sample into a sustained gust',()=>{
  const {apply,noise}=sample()
  apply(silence,17)
  assert.equal(apply(noise,1,700),0)
  assert.equal(apply(silence,4),0)
})
