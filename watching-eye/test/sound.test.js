import test from 'node:test'
import assert from 'node:assert/strict'
import { Eye } from '../src/behavior.js'
import { randomSource } from '../src/math.js'
import { EyeMix } from '../src/sound/mix.js'

// Only the sound decisions run in Node. Browser tests measure actual PCM,
// voices, storage, lifecycle and the feedback path through a microphone.
function setup() {
  const param = ()=>({value:0,cancelScheduledValues(){},setValueAtTime(){},
    linearRampToValueAtTime(v){this.value=v},setTargetAtTime(v){this.value=v}})
  const node=()=>({connect(x){return x},gain:param(),pan:param(),frequency:param(),Q:param()})
  const ctx={currentTime:0,createGain:node,createBiquadFilter:node,createStereoPanner:node}
  const mixer=new EyeMix(ctx,randomSource(3))
  const eye=new Eye({seed:322})
  eye.nextBlink=100
  mixer.room=mixer.touch=mixer.air=true
  mixer.start(eye)
  const cues=[]
  mixer.play=(name,level,rate,pan)=>{
    cues.push({name,level,rate,pan,time:eye.time,cut:mixer.pick(name)[0]})
    return 4.4
  }
  const step=(n=1)=>{
    for(let i=0;i<n;i++) {
      ctx.currentTime+=1/120
      eye.advance(1/120)
      mixer.follow(eye)
    }
  }
  const lamp=on=>{
    eye.light(on)
    mixer.light(on,eye.pointer[0])
  }
  return {eye,mixer,cues,step,lamp}
}

test('penlight starts at the hand and the exhale begins with actual dilation',()=>{
  const {eye,cues,step,lamp}=setup()
  eye.point(.62,.44)
  lamp(true)
  assert.equal(cues[0].name,'down')
  assert.ok(cues[0].pan>0)
  step(237)
  assert.ok(eye.pupil<.24)
  lamp(false)
  assert.equal(cues.at(-1).name,'up')
  let previous
  do {
    assert.equal(cues.some(c=>c.name==='air'),false)
    previous=eye.pupil
    step()
    assert.ok(eye.time<2.6)
  } while(eye.pupil<=previous)
  assert.equal(cues.at(-1).name,'air')
  assert.equal(cues.at(-1).time,eye.time)
  step(700)
  assert.equal(cues.filter(c=>c.name==='air').length,1)
})

test('blinks follow both lid movements, quiet eyes emit no other cues',()=>{
  const {eye,cues,step}=setup()
  step(120)
  eye.blinkNow()
  step(120)
  const strokes=cues.filter(c=>c.name==='lash')
  assert.equal(strokes.length,2)
  assert.ok(strokes[0].time-1<.02)
  assert.ok(strokes[1].time>1.08 && strokes[1].time<1.17)
  assert.ok(strokes[0].level>strokes[1].level)
  assert.notEqual(strokes[0].cut,strokes[1].cut)
  eye.nextBlink=100
  step(1800)
  assert.equal(cues.filter(c=>c.name!=='room').length,2)
})

test('a gesture sounds once and the mic suppresses sustained sounds',()=>{
  const {eye,mixer,cues,step,lamp}=setup()
  eye.approach(2.5)
  step(110)
  assert.equal(cues.filter(c=>c.name==='cloth').length,1)
  mixer.listening(true)
  cues.length=0
  lamp(true)
  eye.approach(1)
  step(150)
  lamp(false)
  eye.blow(.9)
  step(500)
  assert.ok(cues.some(c=>c.name==='lash'))
  assert.ok(cues.every(c=>['down','up','lash'].includes(c.name)))
  mixer.listening(false)
  step()
  assert.equal(cues.at(-1).name,'room')
  assert.equal(mixer.active.size,0)
})
