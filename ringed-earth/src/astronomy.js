export const DEG = Math.PI / 180
export const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x))
export const mix = (a, b, t) => a + (b - a) * t
export const wrap = (x, period) => ((x % period) + period) % period
export const smooth = (lo, hi, x) => {
  const t = clamp((x - lo) / (hi - lo))
  return t * t * (3 - 2 * t)
}
const {sin, cos, sqrt, abs, exp, hypot} = Math

// Local frame: y up, z points toward the equator. x is camera-right there.
// Hemisphere is kept separate so the local frame can pass through latitude 0.
export function ephemeris(latitude, hours, day, hemisphere = Math.sign(latitude) || 1) {
  const phi = latitude * hemisphere * DEG
  const p = sin(phi), q = cos(phi)
  const angle = (hours - 12) * 15 * DEG
  const longitude = 2 * Math.PI * (day - 80) / 365.2422
  const sd = hemisphere * sin(23.44 * DEG) * sin(longitude)
  const cd = sqrt(1 - sd * sd)
  const noon = cd * cos(angle)
  return {
    sun: [hemisphere * cd * sin(angle), p * sd + q * noon, p * noon - q * sd],
    pole: [0, p, -q],
    declination: sd,
    rotation: angle + Math.atan2(cos(23.44*DEG)*sin(longitude),cos(longitude)),
  }
}

export function ringRadius([x, y, z], [, p, mz]) {
  const denom = p * y + mz * z
  if (denom * p >= 0) return Infinity
  const t = -p / denom
  return hypot(x * t, 1 + y * t, z * t)
}

// Deterministic value noise keeps the radial pattern stable at every zoom.
function sample(i) {
  let n = Math.imul(i ^ 0x4ab35fc3, 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}
function noise(x) {
  const i = Math.floor(x), t = x - i
  return mix(sample(i), sample(i + 1), t * t * (3 - 2*t)) * 2 - 1
}
export const ringMin = 1.09
export const ringMax = 2.35
export const ringSize = 8192
export const horizonLatitude = Math.acos(60268/140390)/DEG

// Boundaries in km from the PDS Ring-Moon Systems Node. The small-scale
// structure, albedo and grain colours between the boundaries are illustrative.
function ringSample(r) {
  const k = r * 60268
  const wide = noise(k / 1522) * .68 + noise(k / 643) * .32
  const medium = noise(k / 240) * .64 + noise(k / 90) * .36
  const fine = noise(k / 42) * .4 + noise(k / 17) * .6
  const thread = .16 * wide + .18 * medium + .16 * fine
  let tau = 0, albedo = .7, dust = .3
  if (k >= 66900 && k < 74491) {
    tau = .0008 * (1 + fine)
  } else if (k >= 74491 && k < 91975) {
    tau = (.085 + .042 * wide + .042 * medium + .04 * fine) * (1 + smooth(84500,91975,k))
    albedo = .38 + .42 * thread
    dust = .8 + .35 * medium
    if (k > 85200 && noise(k / 225) > .58) tau += .23
    if ((k > 77748 && k < 77926) || (k > 87343 && k < 87610)) tau = .001
    if ((k > 77867 && k < 77890) || (k > 87480 && k < 87539)) tau = 1.2
  } else if (k >= 91975 && k < 117570) {
    tau = k < 99000 ? 1.25 + .22 * wide : k < 104000 ? 2.35 + wide :
      k < 110000 ? 3.65 : k < 116500 ? 2.7 + .28 * wide : 2 + 1.45 * medium
    tau *= 1 + .99 * thread
    const lanes = k < 94400 ? .41 : k < 98600 ? .61 : k < 100180 ? .48 :
      k < 104200 ? .72 : k < 111680 ? .87 : k < 114780 ? .71 : .56
    albedo = lanes + .16 * wide + .83 * thread + .063 * noise(k/348)
    dust = .29 - .25 * wide + .26 * medium + .16 * noise(k/1973)
    if (k > 115700 && k < 116380) albedo -= .21
    if (k > 95380 && k < 95610) albedo -= .24
    if (k > 117200) albedo += .18
  } else if (k >= 117570 && k < 122050) {
    tau = .035 + .08 * smooth(119500,122000,k) + .042 * medium + .034 * fine
    albedo = .25 + .27 * thread
    dust = .75
    if (k < 117930 || (k > 118188 && k < 118284)) tau = .001
    if (k > 117806 && k < 117824) tau = 1.5
  } else if (k >= 122050 && k < 136770) {
    const waves = Math.sin(k / 6 + .000007 * (k - 131000) ** 2)
    tau = .76 - .28 * smooth(122050,136700,k) + .44 * thread + .062 * waves
    albedo = .75 - .32 * smooth(122050,136700,k) + .57 * thread
    if (k > 130000) albedo -= .095
    if (k > 133745) albedo += .14
    dust = .25 + .16 * wide
    if ((k > 133423 && k < 133745) || (k > 136480 && k < 136525)) tau = .0002
    if (k > 136610) albedo += .26
  } else if (k > 139990 && k < 140390) {
    tau = .42 * exp(-(((k - 140221) / 49) ** 2)) + .014
    albedo = .87
  }
  return [clamp(tau,0,6),clamp(albedo),clamp(dust)]
}

export function ringProfile(size = ringSize) {
  const data = new Uint8Array(size * 4)
  for (let i = 0; i < size; i++) {
    const [tau, albedo, dust] = ringSample(mix(ringMin, ringMax, (i + .5) / size))
    data[i*4] = Math.round(255 * tau / (1 + tau))
    data[i*4+1] = Math.round(255 * albedo)
    data[i*4+2] = Math.round(255 * dust)
    data[i*4+3] = 255
  }
  return data
}

// A radial transmission map for the current solar declination. Filter this
// quantity, not optical depth, because dense and empty lanes contribute
// light very differently. The atmosphere pass uses the same profile.
export function solarProfile(declination,profile,data = new Uint8Array(profile.length/4)) {
  const scale = 1/Math.max(.001,abs(declination))
  for (let i=0;i<data.length;i++) {
    const v = profile[4*i]
    data[i] = Math.round(255*exp(-v/(255-v)*scale))
  }
  return data
}

// Project the solar disc into the ring plane. Its radial half-width follows
// from differentiating the ray/plane intersection along the viewing sphere.
// Area-weighted integration over the disc avoids flicker near narrow gaps.
export function sunlight({sun, pole, declination}, transmission) {
  if (sun[1] < -.16 || pole[1] * declination >= 0) return 1
  const t = -pole[1]/declination
  const radius = sqrt(1+t*(t+2*sun[1]))
  if (radius>2.65 || radius<1.) return 1
  const slope = (t+sun[1])/(radius*declination)
  const halfWidth = .00465 * t * sqrt(1 + slope*slope)
  const scale = transmission.length/(ringMax-ringMin)
  const mid = scale*(radius-ringMin)
  const width = Math.max(1,scale*halfWidth)
  let total = 0, weights = 0
  const first = Math.max(-transmission.length,Math.floor(mid-width))
  const last = Math.min(2*transmission.length,Math.ceil(mid+width))
  for (let i=first;i<last;i++) {
    const offset = (i+.5-mid)/width
    const weight = sqrt(Math.max(0,1-offset*offset))
    total += weight*(transmission[i]??255)
    weights += weight
  }
  return mix(1, total / (255*weights), smooth(-.16, -.01, sun[1]))
}

// Sun transmittance for a spherical atmosphere, in kilometres. Calculated
// once, then reused for every step along every viewing ray of the sky LUT.
export function opticalDepth(width = 256, height = 80) {
  const table = new Uint8Array(width * height * 4)
  const R = 6371, top = R + 96, steps = 42
  for (let j = 0; j < height; j++) {
    const r = R + 96 * ((j + .5) / height) ** 2
    for (let i = 0; i < width; i++) {
      const mu = (i + .5) / width * 1.2 - .2
      const b = r * mu
      if (b < 0 && r * r - b * b < R * R) continue
      const tMax = sqrt(b * b - r * r + top * top) - b
      let rayleigh = 0, aerosol = 0, ozone = 0
      for (let n = 0; n < steps; n++) {
        const t = tMax * ((n + .5) / steps) ** 2
        const dt = tMax * (2*n + 1) / (steps * steps)
        const h = sqrt(t * (t + 2*b) + r*r) - R
        rayleigh += dt * exp(-h / 8)
        aerosol += dt * exp(-h / 1.22)
        ozone += dt * Math.max(0, 1 - abs(h - 25)/15)
      }
      const k = (j * width + i) * 4
      table[k] = Math.round(255 * exp(-.5 * (.0058*rayleigh + .005*aerosol + .00065*ozone)))
      table[k+1] = Math.round(255 * exp(-.5 * (.0135*rayleigh + .005*aerosol + .00188*ozone)))
      table[k+2] = Math.round(255 * exp(-.5 * (.0331*rayleigh + .005*aerosol + .000085*ozone)))
      table[k+3] = 255
    }
  }
  return table
}
