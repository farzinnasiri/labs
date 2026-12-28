import { mix, smooth, ringMin, ringMax } from './astronomy.js'

const { abs, acos, asin, atan2, cos, sin, sqrt, exp, max } = Math

// The pole in our local basis belongs to the original location's hemisphere.
// A virtual observer can cross to the other side without changing that basis.
export function ringSun({pole,declination}) {
  const incidence = pole[1]<0 ? -declination : declination
  return {
    incidence,
    front:smooth(-.045,.045,incidence),
    strength:.27 + 1.29*sqrt(abs(incidence)),
  }
}

// Longitude is measured in the ring plane from the observer's meridian.
// The shadow centre points away from the equatorial projection of the Sun.
export function shadowLongitude({sun,pole}) {
  return atan2(-sun[0],pole[2]*sun[1]-pole[1]*sun[2])
}

// At the two edges a ray to the Sun is tangent to Earth. The closest
// approach is r²(sin² δ + cos² δ sin² θ) in squared Earth radii.
export function shadowHalfWidth(r,declination) {
  const s2 = declination*declination
  return asin(sqrt(max(0,(1/(r*r)-s2)/(1-s2))))
}

function materials(profile) {
  const samples = []
  // Stratify the quadrature across real boundaries so the Cassini Division
  // and narrow outer A ring cannot be missed when the sample count is low.
  const ranges = [[74491,91975,12],[91975,117570,20],[117570,122050,4],[122050,136770,13],[139990,140390,1]]
  const scale = profile.length/4/(ringMax-ringMin)
  for(const [a,b,n] of ranges) {
    const dr = (b-a)/(n*60268)
    for(let i=0;i<n;i++) {
      const r = a/60268+dr*(i+.5)
      const first = Math.floor((r-.5*dr-ringMin)*scale)
      const last = Math.ceil((r+.5*dr-ringMin)*scale)
      let density=0, albedo=0, dust=0
      for(let j=first;j<last;j++) {
        density+=profile[4*j]
        albedo+=profile[4*j+1]
        dust+=profile[4*j+2]
      }
      const weight = 1/(255*(last-first))
      density *= weight
      const tau = density/(1-density)
      samples.push({r,dr,tau,albedo:albedo*weight,dust:dust*weight,back:.20+.83*exp(-tau*1.6)})
    }
  }
  return samples
}

const nAngles = 48
const count = 3
const stride = 6

// Integrate radiance over the visible solid angle of the ice. Each of three
// soft lights carries an RGB integral and a first directional moment. Static
// geometry & optical properties are cached until the latitude changes.
export function createRingshine(profile) {
  const lanes = materials(profile)
  const cells = new Float32Array(lanes.length*nAngles*stride)
  const energy = new Float32Array(count*3)
  const direction = new Float32Array(count*3)
  const result = {energy,direction}
  let previousPole = Infinity, previousCentre = Infinity, previousSun = Infinity

  function prepare(p,q) {
    previousPole = p
    for (const [k,lane] of lanes.entries()) {
      const {r,dr,tau,albedo,dust} = lane
      lane.span = q*r>1 ? acos(1/(q*r)) : 0
      if (!lane.span || abs(p)<1e-6) {
        lane.span=0
        continue
      }
      const step = lane.span*2/nAngles
      for(let j=0;j<nAngles;j++) {
        const theta = -lane.span + (j+.5)*step
        const radial = r*cos(theta)
        const x = r*sin(theta), y = radial*q-1, z = radial*p
        const d2 = x*x+y*y+z*z, inv = 1/sqrt(d2)
        const incidence = abs(p)*inv
        // dΩ = cos(view angle to normal) dA / distance²
        const solid = incidence*r*dr*step/d2
        const opacity = 1-exp(-tau/max(.03,incidence))
        const strength = solid*opacity*albedo*1.45
        const mass = 1/sqrt(y*y/d2+.0013)
        const offset = (k*nAngles+j)*stride
        cells[offset]   = x*inv
        cells[offset+1] = y*inv
        cells[offset+2] = z*inv
        cells[offset+3] = strength*mix(.975,.90,dust)*exp(-.078*mass)
        cells[offset+4] = strength*mix(.990,.65,dust)*exp(-.132*mass)
        cells[offset+5] = strength*mix(1.,.38,dust)*exp(-.247*mass)
      }
    }
  }
  return function irradiance(ephem,source=ringSun(ephem)) {
    const {pole,sun,declination} = ephem
    const centre = shadowLongitude(ephem)
    if (previousPole!==pole[1]) prepare(pole[1],-pole[2])
    else if (centre===previousCentre && previousSun===declination) return result
    previousSun = declination
    previousCentre = centre
    energy.fill(0)
    direction.fill(0)
    for(let k=0;k<lanes.length;k++) {
      const {r,span,back} = lanes[k]
      if (!span) continue
      const width = shadowHalfWidth(r,declination)
      const step = 2*span/nAngles
      const penumbra = max(.00465,step*.58)
      for(let j=0;j<nAngles;j++) {
        const theta = (j+.5)*step-span
        const distance = abs(theta-centre)-width
        if (distance < -penumbra) continue
        const visibility = distance>penumbra ? 1 : smooth(-penumbra,penumbra,distance)
        const offset = (k*nAngles+j)*stride
        const x=cells[offset], y=cells[offset+1], z=cells[offset+2]
        const phase = max(0,x*sun[0]+y*sun[1]+z*sun[2])
        const illumination = visibility*source.strength*mix(back*(.62+.61*phase*phase),1,source.front)
        const i = Math.floor(j*count/nAngles)*3
        const weight = cells[offset+4]*illumination
        energy[i]   += cells[offset+3]*illumination
        energy[i+1] += weight
        energy[i+2] += cells[offset+5]*illumination
        direction[i]   += x*weight
        direction[i+1] += y*weight
        direction[i+2] += z*weight
      }
    }
    for (let i=0;i<9;i+=3) {
      const inv = 1/max(1e-7,energy[i+1])
      for(let k=0;k<3;k++) direction[i+k] *= inv
    }
    return result
  }
}
