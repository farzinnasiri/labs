import test from 'node:test'
import assert from 'node:assert/strict'
import { DEG, ephemeris, horizonLatitude, opticalDepth, ringMax, ringMin, ringProfile, ringRadius, solarProfile, sunlight } from '../src/astronomy.js'
import { bearing, places } from '../src/places.js'

function near(a,b,tolerance=1e-8) {
  assert.ok(Math.abs(a-b)<tolerance,a+' ≈ '+b)
}
const profile = ringProfile()

test('Equinox gives equal solar day and night, with east/west reversed in the southern frame',()=>{
  for (const lat of [-73,-34,0,45,63]) {
    const dawn = ephemeris(lat,6,80)
    near(dawn.sun[1],0)
    near(dawn.sun[0],lat<0?1:-1)
    near(ephemeris(lat,12,80).sun[1],Math.cos(DEG*lat))
    near(ephemeris(lat,18,80).sun[1],0)
  }
})
test('Solar vectors stay normalized and keep the correct angle to the pole all day',()=>{
  for(const lat of [-90,-65,-43,-9,0,45,90]) for(const day of [1,80,172,267,355]) {
    for(let hr=0;hr<=24;hr+=.5) {
      const {pole,sun,declination} = ephemeris(lat,hr,day)
      near(Math.hypot(...sun),1)
      near(Math.hypot(...pole),1)
      near(sun[1]*pole[1]+sun[2]*pole[2],declination)
    }
  }
})
test('The apparent radius follows the equatorial-plane intersection and the horizon hides the rings at high latitudes',()=>{
  for (const lat of [2,20,45.433,60,67,84]) {
    const {pole} = ephemeris(lat,12,172)
    near(ringRadius([0,0,1],pole),1/Math.cos(DEG*lat))
    assert.equal(ringRadius([0,0,-1],pole),Infinity)
    const outer=136770/60268
    const elevation=Math.atan2(outer*Math.cos(lat*DEG)-1,outer*Math.sin(lat*DEG))
    near(ringRadius([0,Math.sin(elevation),Math.cos(elevation)],pole),outer)
    assert.equal(elevation>0,lat<64)
  }
  assert.equal(ringRadius([0,0,1],ephemeris(0,12,80).pole),Infinity)
  near(ringRadius([0,0,1],ephemeris(horizonLatitude,12,80).pole),140390/60268)
})
test('The Cassini Division transmits more light than the neighbouring A and B rings',()=>{
  const density = km=>profile[Math.floor((km/60268-ringMin)/(ringMax-ringMin)*profile.length/4)*4]
  assert.ok(density(119000)<density(110000)*.25)
  assert.ok(density(119000)<density(126000)*.4)
  assert.equal(density(133520),0)
})
test('Sunlight is attenuated by the rings at Seal Point in June and clear in December',()=>{
  const june = ephemeris(-34.213,12,172)
  const dec = ephemeris(-34.213,12,355)
  // Noon crosses the A ring at 128,004 km in the Voyager profile.
  near(sunlight(june,solarProfile(june.declination,profile)),.324,.005)
  near(sunlight(dec,solarProfile(dec.declination,profile)),1)
  near(sunlight(ephemeris(80,0,172),solarProfile(june.declination,profile)),1)
})
test('Atmosphere attenuates horizon sunlight and passes more red than blue',()=>{
  const atlas=opticalDepth()
  const at=(x,y)=>atlas.slice(4*(y*256+x),4*(y*256+x+1))
  assert.deepEqual([...at(0,0)],[0,0,0,0])
  assert.ok(at(43,0)[0] < at(255,0)[0])
  assert.ok(at(255,0)[0] > at(255,0)[2])
  assert.ok(at(255,79)[2] > at(255,0)[2])
})
test('Virtual travel across the equator avoids a sudden reversal of the view',()=>{
  for(const place of places) {
    near(bearing(place,place.lat),place.bearing)
    near(Math.abs(bearing(place,0)),90)
    for(let lat=-90;lat<90;lat+=.1) assert.ok(Math.abs(bearing(place,lat+.1)-bearing(place,lat))<1)
  }
})

test('The solar disc crosses the Cassini Division smoothly on a winter afternoon',()=>{
  const at = hour=>ephemeris(-34.213,hour,172)
  const map = solarProfile(at(15).declination,profile)
  assert.ok(sunlight(at(14),map)<.25)
  near(sunlight(at(15),map),.827,.005)
  near(sunlight(at(16),map),.016,.005)
  let previous = sunlight(at(14),map)
  for(let second=1;second<=7200;second+=5) {
    const current=sunlight(at(14+second/3600),map)
    assert.ok(current>=0 && current<=1)
    assert.ok(Math.abs(current-previous)<.012)
    previous=current
  }
})

// Integrate a uniform disc of individual rays as an independent check on
// the fast projected-width calculation used while scrubbing the clock.
function discReference({sun:[x,y,z],pole}) {
  const count = 4096
  const length = Math.hypot(x,z)
  let transmitted = 0
  for (let i=0;i<count;i++) {
    const angle = i * 2.399963229728653
    const radius = .00465 * Math.sqrt((i+.5)/count)
    const horizontal = radius * Math.cos(angle)/length
    const vertical = radius * Math.sin(angle)/length
    const ray = [x+horizontal*z-vertical*x*y,y+vertical*length*length,z-horizontal*x-vertical*z*y]
    const norm = Math.hypot(...ray)
    for (let j=0;j<3;j++) ray[j] /= norm
    const hit = ringRadius(ray,pole)
    const fraction = (hit-ringMin)/(ringMax-ringMin)
    const index = Math.floor(fraction*profile.length/4)
    const optical = profile[4*index]??0
    const angleFactor = Math.abs(ray[1]*pole[1]+ray[2]*pole[2])
    transmitted += Math.exp(-optical/(255-optical)/Math.max(.001,angleFactor))
  }
  return transmitted/count
}

test('Projected gap lighting agrees with integrating 4096 solar rays in either hemisphere',()=>{
  const samples = [
    [-34.213,172,14],[-34.213,172,14.4],[-34.213,172,14.8],[-34.213,172,15.17],
    [-34.213,172,15.28],[-34.213,172,16],[-28.4,172,7.5],[30,355,12],
    [44,355,10],[13,300,10],[10,288,11],[-3,105,14],
    [-8,102,13],[25,316,15],[36,350,14],[46,355,8.5],
  ]
  for (const [lat,day,hour] of samples) {
    const e = ephemeris(lat,hour,day)
    const predicted = sunlight(e,solarProfile(e.declination,profile))
    near(predicted,discReference(e),.004)
  }
})
