import test from 'node:test'
import assert from 'node:assert/strict'
import { Eye } from '../src/behavior.js'

const dt=1/120
const step=(eye,t)=>{for(let k=0;k<Math.round(t/dt);k++) eye.advance(dt)}

test('a moving target gets one short look back before the longer return', t=>{
  const starts=[], lengths=[], notices=[], arrivals=[]
  for(let i=1;i<=64;i++) {
    const eye=new Eye({seed:104729*i})
    step(eye,.85)
    const start=eye.time
    let first=null,last=null,notice=null,arrival=null
    const target=()=>eye.point(.84+.055*Math.sin(eye.time*2),.37)
    for(let n=0;n<9/dt;n++) {
      if(n%2===0) target()
      eye.advance(dt)
      const time=eye.time-start
      if(eye.flick && notice===null) notice=time
      if(eye.look[0]>.24 && arrival===null) arrival=time
      if(eye.time<eye.meetUntil && Math.hypot(...eye.look)<.035) {
        first ??= time
        if(last!==null) assert.ok(time-last<.01,'one uninterrupted glance')
        last=time
        assert.ok(!eye.blink)
      }
    }
    assert.ok(notice>=.067 && notice<=.115)
    assert.ok(arrival>=.11 && arrival<.206)
    assert.ok(first>2.6 && first<6.2)
    assert.ok(last-first>.48 && last-first<.83)
    assert.ok(eye.look[0]>.2,'pursuit resumed')
    step(eye,eye.returnAt-eye.time+.21)
    assert.ok(Math.hypot(...eye.look)<.021 && eye.contact>.8)
    step(eye,.65)
    assert.ok(Math.hypot(...eye.look)<.037 && !eye.blink)
    starts.push(first)
    lengths.push(last-first)
    notices.push(notice)
    arrivals.push(arrival)
  }
  assert.ok(Math.max(...starts)-Math.min(...starts)>1)
  const range=a=>[Math.min(...a),Math.max(...a)].map(x=>Math.round(x*1000)).join('–')
  t.diagnostic('64 seeds, ms from input. Start '+range(notices)+', acquire '+range(arrivals)+
    ', meet visitor '+range(starts)+', hold '+range(lengths))
})

test('a pause wins over the brief glance, as do a sudden sweep and a gust',()=>{
  const eye=new Eye({seed:13})
  eye.point(.86,.43)
  step(eye,2.4)
  assert.ok(eye.contact>.42)
  for(let i=0;i<36;i++) {
    eye.point(.14,.43)
    step(eye,.17)
    assert.equal(eye.meetUntil,-1)
  }
  for(const react of [e=>e.point(.04,.44), e=>e.blow(.74)]) {
    const e=new Eye({seed:108})
    e.point(.86,.44)
    e.light(true)
    for(let i=0;i<85 && e.meetUntil<0;i++) {
      e.point(.86,.44)
      step(e,.09)
    }
    // Let the protective reflex recover from any previous blink.
    step(e,.19)
    assert.ok(e.meetUntil>e.time)
    react(e)
    step(e,.14)
    assert.ok(e.meetUntil<e.time && e.upper>.58)
  }
})

test('sustained motion from the camera can draw the same first look',()=>{
  for(const reduced of [false,true]) {
    const e=new Eye({seed:42,reduced})
    let looked=false
    for(let i=0;i<93;i++) {
      e.sense({x:.86,y:.6,brightness:.5,movement:.09})
      step(e,.083)
      if(e.time<e.meetUntil && Math.hypot(...e.look)<.035) looked=true
    }
    assert.equal(looked,!reduced)
    assert.ok(e.look[0]>.23)
  }
})

test('enabling motion at rest cannot pre-empt the next pointer movement',()=>{
  const eye=new Eye({seed:71,reduced:true})
  eye.point(.84,.5)
  step(eye,3.8)
  eye.reduced=false
  step(eye,6)
  eye.point(.11,.5)
  step(eye,.27)
  assert.ok(eye.look[0]<-.195)
  assert.ok(eye.seekAt>eye.time+2)
})
