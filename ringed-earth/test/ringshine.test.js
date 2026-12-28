import test from 'node:test'
import assert from 'node:assert/strict'
import { DEG, ephemeris, ringProfile } from '../src/astronomy.js'
import { createRingshine, ringSun, shadowHalfWidth, shadowLongitude } from '../src/ringshine.js'

const { abs, sin, cos, sqrt, PI, asin, atan2 } = Math
const close = (a,b,tolerance=1e-8)=>assert.ok(abs(a-b)<tolerance,a+' ≈ '+b)
const wrap = a=>atan2(sin(a),cos(a))

test('The summer face gets direct sun and the winter observer sees transmitted light',()=>{
  for (const hemisphere of [-1,1]) for (const lat of [-45,45]) {
    const summerDay = lat>0 ? 172 : 355, winterDay = lat>0 ? 355 : 172
    for(const hour of [0,6,12,18,23]) {
      const summer = ringSun(ephemeris(lat,hour,summerDay,hemisphere))
      const winter = ringSun(ephemeris(lat,hour,winterDay,hemisphere))
      assert.equal(summer.front,1)
      assert.equal(winter.front,0)
      assert.ok(summer.incidence>0 && winter.incidence<0)
      close(summer.strength,winter.strength,.001)
      close(ringSun(ephemeris(lat,hour,80,hemisphere)).front,.5)
    }
  }
})

test('At local midnight the shadow straddles the meridian, then travels 15° per hour',()=>{
  for(const h of [-1,1]) for(const day of [1,33,80,141,172,221,266,315,355]){
    for (let hour=0;hour<24;hour+=.25) {
      const centre = shadowLongitude(ephemeris(h*35,hour,day,h))
      close(wrap(centre-h*hour*15*DEG),0)
    }
  }
})

test('The shadow narrows at solstice and widens inward across the rings',()=>{
  const solstice = ephemeris(45,0,172)
  for(const r of [1.24,1.53,1.95,2.27,2.327]) {
    close(shadowHalfWidth(r,0),asin(1/r))
    assert.ok(shadowHalfWidth(r,solstice.declination)<shadowHalfWidth(r,0))
    assert.ok(shadowHalfWidth(r-.1,solstice.declination)>shadowHalfWidth(r,solstice.declination))
  }
  close(shadowHalfWidth(3,solstice.declination),0)
})

test('Analytic shadow edges agree with ray–sphere intersections through the night and year',()=>{
  for(const lat of [-51,-28,12,45]) for (const day of [35,80,125,172,222,266,309,355]) {
    for (const hour of [0,2,4,6,9,12,15,18,20,22,23.5]) {
      const e = ephemeris(lat,hour,day)
      const [x,y,z] = e.sun, [,p,w] = e.pole
      const centre = shadowLongitude(e)
      for (const r of [1.25,1.54,1.81,2.22,2.327]) {
        const halfWidth=shadowHalfWidth(r,e.declination)
        for(const offset of [-PI,-halfWidth-.001,-halfWidth+.001,0,halfWidth-.001,halfWidth+.001,PI]) {
          const theta = centre+offset
          const a = r*sin(theta), b = -r*w*cos(theta), c = r*p*cos(theta)
          const t = -(a*x+b*y+c*z)
          const miss = sqrt((a+t*x)**2+(b+t*y)**2+(c+t*z)**2)
          assert.equal(t>0 && miss<1,abs(offset)<halfWidth)
        }
      }
    }
  }
})

test('Surface irradiance changes direction through the night and vanishes beyond the horizon',()=>{
  const shine=createRingshine(ringProfile())
  function light(lat,hour,day) {
    const {energy:e,direction:d} = shine(ephemeris(lat,hour,day))
    return [e[1]*d[1],e[4]*d[4],e[7]*d[7]]
  }
  const total = a=>a.reduce((x,y)=>x+y)
  const dusk=light(45,20,172), late=light(45,22.3,172)
  const midnight=light(45,0,172), early=light(45,1.7,172)
  assert.ok(late[2]>late[0])
  close(late[2],early[0])
  close(late[1],early[1])
  close(midnight[0],midnight[2])
  assert.ok(total(midnight)<.3*total(dusk))
  assert.ok(total(light(-45,20,355))>3*total(light(-45,20,172)))
  assert.ok(total(light(45,20,172))>3*total(light(45,20,355)))
  for(const lat of [0,65,84,-68,-90]) close(total(light(lat,20,172)),0)
})
