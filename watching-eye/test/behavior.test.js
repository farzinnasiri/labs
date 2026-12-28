import test from 'node:test'
import assert from 'node:assert/strict'
import { Eye } from '../src/behavior.js'
import { lidTable, tissue, aperture, lashes } from '../src/anatomy.js'

function wait(eye,seconds) {
  for (let t=0;t<Math.round(seconds*120);t++) eye.advance(1/120)
}
const eyeAtRest = () => {
  const eye = new Eye({ seed: 18 })
  wait(eye,.85)
  return eye
}

test('a sudden target is acquired after a delay and the resting gaze returns',()=>{
  const eye=eyeAtRest()
  eye.point(.98,.11)
  wait(eye,.042)
  assert.ok(Math.abs(eye.look[0])<.025)
  wait(eye,.19)
  assert.ok(eye.look[0]>.25 && eye.look[1]<-.12)
  wait(eye,2.38)
  assert.ok(Math.abs(eye.look[0])<.025)
})

test('light response has latency, fast constriction and slower dilation',()=>{
  const eye=eyeAtRest()
  const before=eye.pupil
  eye.light(true)
  wait(eye,.1)
  assert.ok(Math.abs(before-eye.pupil)<.01)
  wait(eye,.78)
  assert.ok(eye.pupil < .19)
  eye.light(false)
  wait(eye,.6)
  assert.ok(eye.pupil < .25)
  wait(eye,2.8)
  assert.ok(eye.pupil > .35)
})

test('the two lids seal before releasing',()=>{
  const eye=eyeAtRest()
  eye.blinkNow()
  wait(eye,eye.blink.duration*.34)
  assert.equal(eye.upper,1)
  assert.equal(eye.lower,1)
  wait(eye,.41)
  assert.equal(eye.upper,0)
  assert.equal(eye.lower,0)
})

test('a camera gesture attracts attention, then yields to the pointer',()=>{
  const eye=eyeAtRest()
  const hand={x:.91,y:.15,movement:.093,brightness:.8}
  eye.sense(hand)
  wait(eye,.26)
  assert.ok(eye.look[0]>.22 && eye.look[1]<-.13)
  eye.point(.06,.8)
  eye.sense(hand)
  wait(eye,.29)
  assert.ok(eye.look[0]<-.2)
  eye.sense(null)
  assert.equal(eye.reflection,0)
  assert.equal(eye.camera,false)
})

test('extreme aspect ratios and rapid zoom stay on the skin material',()=>{
  const eye = eyeAtRest()
  for (const z of [.1,2.6,1,1.52]) {
    eye.approach(z)
    eye.point(1,0)
    for (let i=0;i<70;i++) {
      eye.advance(1/60)
      for (const aspect of [.39,.48,1,1.6,2.6,4]) {
        const [x,y,w,h]=eye.frame(aspect).view
        assert.ok(x-w/2>=0 && x+w/2<=1536)
        assert.ok(y-h/2>=0 && y+h/2<=1024)
        assert.ok(w>0 && h>0)
      }
    }
  }
})

test('lid guides do not cross and mesh indices fit WebGL unsigned shorts',()=>{
  const bands=lidTable()
  for (let i=0;i<bands.length;i+=4) {
    const [upper,lower,closed,fold]=bands.subarray(i,i+4)
    assert.ok(upper<=closed && closed<=lower && fold<upper)
  }
  for (const mesh of [aperture(),tissue(),lashes()]) {
    const vertices=mesh.vertices.length/mesh.sizes.reduce((a,b)=>a+b)
    assert.ok(vertices<65536)
    assert.ok(mesh.indices.every(n=>n>=0 && n<vertices))
    assert.ok(mesh.vertices.every(Number.isFinite))
  }
})

test('fast sweeps made of small pointer events provoke a protective blink',()=>{
  const eye=eyeAtRest()
  eye.point(.08,.51)
  for (let i=1;i<=9;i++) {
    wait(eye,1/120)
    eye.point(.08+i*.086,.51)
  }
  assert.ok(eye.alarm>.6)
  wait(eye,.13)
  assert.ok(eye.upper>.55)
})
test('sustained light causes a momentary glance away before re-engagement',()=>{
  const eye=eyeAtRest()
  eye.light(true)
  wait(eye,eye.avertAt-eye.time+.24)
  assert.ok(Math.abs(eye.look[0])>.1)
  wait(eye,.76)
  assert.ok(Math.abs(eye.look[0])<.026)
})
test('reduced motion suppresses involuntary glances and head drift',()=>{
  const eye = new Eye({seed:19,reduced:true})
  const first=eye.frame(1.6)
  wait(eye,8)
  const last=eye.frame(1.6)
  assert.deepEqual(first.view,last.view)
  assert.equal(eye.look[0],0)
  assert.equal(eye.look[1],0)
})

test('the shutter affects rapid motion and leaves a settled gaze sharp',()=>{
  const eye=eyeAtRest()
  eye.blinkNow()
  wait(eye,.033)
  assert.ok(eye.shutter[2]>10)
  wait(eye,.55)
  assert.ok(Math.abs(eye.shutter[2])<.2)
  const still = new Eye({seed:266,reduced:true})
  still.blinkNow()
  wait(still,.042)
  assert.ok(still.shutter.every(value=>value===0))
})

test('the tear film pools gradually and drains after the light leaves',()=>{
  const eye=eyeAtRest()
  eye.light(true)
  wait(eye,.14)
  assert.ok(eye.water<.01)
  wait(eye,4)
  assert.ok(eye.water>.66)
  eye.light(false)
  wait(eye,2)
  assert.ok(eye.water>.39)
  wait(eye,12)
  assert.ok(eye.water<.1)
})

test('a fast approach triggers a delayed blink, a slow approach only converges',()=>{
  const rapid=eyeAtRest()
  for(let i=1;i<=9;i++) {
    rapid.approach(1+i*.086)
    wait(rapid,1/120)
  }
  assert.ok(rapid.alarm>.7 && rapid.upper===0)
  wait(rapid,.146)
  assert.ok(rapid.upper>.6)
  const slow=new Eye({seed:11})
  wait(slow,.69)
  const next=slow.nextBlink
  for(let i=1;i<=100;i++) {
    slow.approach(1+i*.014)
    wait(slow,1/60)
  }
  assert.equal(slow.nextBlink,next)
  // Measure the nasal offset from this fixation. The miniature scan can
  // be looking at either of the viewer's eyes at the time of the sample.
  const shift = slow.look[0] - slow.mini[0]
  assert.ok(shift<-.014 && shift>-.019)
  const quiet=new Eye({seed:11,reduced:true})
  const planned=quiet.nextBlink
  quiet.approach(2.52)
  assert.equal(quiet.nextBlink,planned)
})

test('mixed gestures stay finite and bounded at uneven frame intervals',()=>{
  for (let seed=1;seed<=12;seed++) {
    const eye = new Eye({seed:seed*104729})
    for (let i=0;i<720;i++) {
      if (i%37===0) eye.point(Math.sin(i+seed)*.79+.5,Math.cos(i-seed)*.67+.5)
      if (i%97===0) eye.approach(1.7+Math.sin(i*.29+seed)*1.57)
      if (i%71===0) eye.light(!eye.held)
      if (i%83===0) eye.sense({x:.25,y:.13,brightness:(i/83)%2,movement:.24})
      if (i%113===0) eye.sense(null)
      if (i%158<8) eye.blow(.37+.05*seed)
      eye.advance([1/90,1/60,1/60,1/30,.068][i%5])
      const state=eye.frame(i%2 ? 1.6 : 390/844)
      for (const values of Object.values(state)) assert.ok(values.every(Number.isFinite))
      assert.ok(eye.pupil>=.137 && eye.pupil<=.454)
      assert.ok(eye.upper>=0 && eye.upper<=1 && eye.lower>=0 && eye.lower<=1)
      assert.ok(eye.zoom>=1 && eye.zoom<=2.52)
      assert.ok(Math.hypot(...state.gaze.slice(0,2))<.5)
    }
  }
})

test('after looking at the visitor it checks the last place it saw motion, just once',()=>{
  const eye=eyeAtRest()
  eye.point(.953,.277)
  wait(eye,eye.returnAt-eye.time+.213)
  assert.ok(Math.abs(eye.look[0])<.009 && eye.contact>.8)
  assert.ok(eye.nextBlink-eye.time>.65)
  assert.ok(eye.remembered[0]>.24 && eye.remembered[1]<-.081)
  // Arrange a pending blink precisely where it would obscure this glance.
  eye.nextBlink=eye.nextAside+.014
  wait(eye,eye.nextAside-eye.time+.19)
  assert.ok(eye.look[0]>.19 && eye.look[1]<-.061)
  assert.equal(eye.upper,0)
  assert.equal(eye.remembered,null)
  wait(eye,eye.asideUntil-eye.time+.31)
  assert.ok(Math.abs(eye.look[0])<.036)
})

test('a large coalesced jump provokes a flinch but the very first pointer sample does not',()=>{
  const eye=eyeAtRest()
  eye.point(.01,.97)
  assert.equal(eye.alarm,0)
  wait(eye,.7)
  eye.point(.89,.18)
  assert.ok(eye.alarm>.8)
  wait(eye,.17)
  assert.ok(eye.upper>.6)
})

test('a brief puff seals the lids, releases, flutters once and leaves moisture',()=>{
  const eye=eyeAtRest()
  eye.blow(.94)
  wait(eye,.093)
  assert.ok(eye.upper===1 && eye.lower===1 && eye.wind>.6)
  wait(eye,.2)
  const open=eye.upper
  wait(eye,.107)
  assert.ok(eye.upper>open+.24 && eye.upper<.8)
  wait(eye,.45)
  assert.equal(eye.upper,0)
  assert.ok(!eye.puff && eye.water>.29)
})

test('steady wind extends the reflex but cannot hold it forever or repeatedly trigger it',()=>{
  const eye=eyeAtRest()
  for (let i=0;i<78;i++) {
    eye.blow(.8)
    wait(eye,1/30)
    if(i===22) assert.ok(eye.upper>.8 && eye.wind>.71)
  }
  assert.equal(eye.upper,0)
  assert.equal(eye.puff,null)
  wait(eye,.58)
  eye.blow(.62)
  wait(eye,.11)
  assert.equal(eye.upper,1)
})

test('a deliberate puff in reduced motion still protects the eye without recoil or flutter',()=>{
  const eye=new Eye({seed:11,reduced:true})
  const view=eye.frame(1.6).view
  eye.blow(.92)
  wait(eye,.1)
  assert.equal(eye.upper,1)
  assert.deepEqual(eye.frame(1.6).view,view)
  wait(eye,.31)
  assert.equal(eye.upper,0)
})

test('the blink wave travels inwards and settles before the tear reservoir drains',()=>{
  const eye=eyeAtRest()
  eye.light(true)
  wait(eye,4.2)
  eye.light(false)
  eye.blinkNow()
  // Isolate this wave. A natural double blink sends a second one.
  eye.nextBlink=Infinity
  wait(eye,.21)
  const crest=eye.frame(1.6).tear
  assert.ok(crest[1]>.8 && crest[3]>.9)
  wait(eye,.38)
  const next=eye.frame(1.6).tear
  assert.ok(next[2]<crest[2]-120 && next[3]<.55)
  wait(eye,1.16)
  const settled=eye.frame(1.6).tear
  assert.ok(settled[1]>.44 && settled[3]<.05)
})

test('the eye can flinch after a natural blink without retriggering on every reversal',()=>{
  const eye=eyeAtRest()
  eye.point(.1,.45)
  eye.blinkNow()
  wait(eye,.81)
  assert.equal(eye.upper,0)
  eye.point(.91,.42)
  wait(eye,.18)
  assert.ok(eye.upper>.66)
  const triggered=eye.lastBlink
  for(let i=0;i<9;i++) {
    wait(eye,.11)
    eye.point(i%2 ? .91 : .1,.43)
  }
  assert.equal(eye.lastBlink,triggered)
  assert.equal(eye.upper,0)
})

test('a changing room affects the pupil even when the visitor stays still',()=>{
  const eye=eyeAtRest()
  const room=brightness=>eye.sense({x:.5,y:.5,movement:0,brightness})
  room(.04)
  wait(eye,2.4)
  const dark=eye.pupil
  room(.94)
  wait(eye,1.8)
  assert.ok(dark>eye.pupil+.056)
  eye.sense(null)
  assert.equal(eye.frame(1.6).presence[0],0)
  wait(eye,3.8)
  assert.ok(Math.abs(eye.ambient-.45)<.01)
})

test('releasing the light mid-glance lets that fixation settle before returning',()=>{
  const eye=eyeAtRest()
  eye.point(.43,.5)
  eye.light(true)
  wait(eye,eye.avertAt-eye.time+.038)
  eye.light(false)
  wait(eye,.13)
  assert.ok(eye.look[0]>.095)
  wait(eye,.31)
  assert.ok(Math.abs(eye.look[0])<.025)
})

test('moving the light slowly during an aversion wins the gaze back',()=>{
  const eye=eyeAtRest()
  eye.light(true)
  wait(eye,eye.avertAt-eye.time+.083)
  assert.ok(eye.time<eye.avertUntil)
  for(let i=1;i<=8;i++) {
    eye.point(.5-i*.008,.5)
    wait(eye,1/120)
  }
  assert.ok(eye.time>eye.avertUntil)
  wait(eye,.15)
  assert.ok(eye.look[0]<-.038)
})
