import { DEG, clamp } from './astronomy.js'

const { sin, cos, tan, hypot } = Math
// Centre of the Fresnel lens, measured in the full 8192 x 4096 photograph.
const bearing = (5050.5 - 2980 - 2048) * Math.PI / 4096
const elevation = (2048 - 1589.5) * Math.PI / 4096
const lamp = [sin(bearing), tan(elevation), cos(bearing)]

// Project the lighthouse and the tangent to its rotating beam into the
// shifted Panini lens. Following the tangent keeps this single light shaft
// rectilinear, even at the edge of a wide panorama.
export function beacon(seconds, yaw, pitch) {
  const shift = clamp(pitch,-7,15)
  const tilt = (pitch-shift)*DEG
  const cy = cos(yaw), sy = sin(yaw), ct = cos(tilt), st = sin(tilt)
  const camera = (x,y,z) => {
    const forward = x*sy+z*cy
    return [x*cy-z*sy, y*ct-forward*st, y*st+forward*ct]
  }
  const angle = seconds*.81+.21
  const [x,y,z] = camera(...lamp)
  const [dx,dy,dz] = camera(sin(angle),-.003,-cos(angle))
  const radius = hypot(x,z)
  const k = 2/(radius+z)
  const change = -((x*dx+z*dz)/radius+dz)/(radius+z)
  const u = (dx+x*change)*k, v = (dy+y*change)*k
  const speed = hypot(u,v)
  const phase = cos(angle+bearing)
  return {
    projection:[x*k,y*k-tan(shift*DEG),u/speed,v/speed],
    optics:[k,1/speed,phase,(.5+.5*phase)**23],
  }
}
