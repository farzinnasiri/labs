import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beacon } from '../src/beacon.js'
import { DEG, clamp } from '../src/astronomy.js'

test('Beam originates inside the lens at all pans, tilts and sweep phases',()=>{
  let maxError = 0
  for (const yaw of [-63,-21,-1,0,49,71]) for (const pitch of [-20,0,15,37,70]) {
    const shift = clamp(pitch,-7,15)
    const t = (pitch-shift)*DEG
    for (let seconds=0;seconds<8;seconds+=.1) {
      const {projection:[x,y,u,v],optics} = beacon(seconds,yaw*DEG,pitch)
      assert.ok(Math.abs(Math.hypot(u,v)-1)<1e-8)
      assert.ok(optics.every(Number.isFinite))
      // Unproject with the formula used by the fragment shader.
      let b=y+Math.tan(shift*DEG), a=1-x*x*.25
      const up=b*Math.cos(t)+a*Math.sin(t), forward=a*Math.cos(t)-b*Math.sin(t)
      const lon=yaw*DEG+Math.atan2(x,forward)
      const lat=Math.atan2(up,Math.hypot(x,forward))
      const px=2980+2048+lon*4096/Math.PI, py=2048-lat*4096/Math.PI
      maxError=Math.max(maxError,Math.hypot(px-5050.5,py-1589.5))
    }
  }
  assert.ok(maxError<.01)
})
