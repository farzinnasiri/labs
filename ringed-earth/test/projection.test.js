import { test } from 'node:test'
import assert from 'node:assert/strict'
import { atPlace, places } from '../src/places.js'
import { DEG, clamp } from '../src/astronomy.js'
import { framing } from '../src/projection.js'

const aspects = [.44,.56,1,1.2,1.44,1.6,1.8,2.4,3]

test('Every arrival pose is reachable without revealing the end of the photograph',()=>{
  for (const aspect of aspects) for (const site of places) {
    const {zoom,pitch,pan} = atPlace(site,aspect)
    const {maxPan,minPitch,maxPitch} = framing(aspect,1,zoom)
    assert.ok(pitch>=minPitch && pitch<=maxPitch)
    assert.ok(Math.abs(pan)<maxPan)
  }
})

test('Unprojected frame edges stay inside the 180° plate at all terrain elevations',()=>{
  // March a vertical edge with the same shift and tilt as the fragment
  // shader. The horizontal field and the pitch limit vary independently.
  for (const aspect of aspects) for (const zoom of [.91,1,1.2,1.7,2.4]) {
    const {fx,fy,maxPan,minPitch,maxPitch} = framing(aspect,1,zoom)
    let reach = 0, bottom = 0
    for (let pitch=minPitch;pitch<=maxPitch;pitch+=1) {
      const shift=clamp(pitch,-7,15), tilt=(pitch-shift)*DEG
      const lens=Math.tan(shift*DEG)
      bottom=Math.min(bottom,Math.atan(lens-fy*.5)/DEG+pitch-shift)
      for (let j=0;j<=96;j++) {
        const x=fx*.5, y=fy*(j/96-.5)+lens, z=1-x*x*.25
        const h=y*Math.cos(tilt)+z*Math.sin(tilt)
        const f=z*Math.cos(tilt)-y*Math.sin(tilt)
        const el=Math.atan2(h,Math.hypot(x,f))/DEG
        if(el<=14) reach=Math.max(reach,maxPan+Math.atan2(x,f)/DEG)
      }
    }
    assert.ok(reach<=89.9,`yaw ${reach} at aspect ${aspect}, zoom ${zoom}`)
    assert.ok(bottom>=-40.7,`bottom ${bottom}°`)
  }
})
