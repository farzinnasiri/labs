import { projection } from '../motion.js'

function smooth(a, b, x) {
  const u = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return u * u * (3 - 2 * u)
}

// hash(vec2(pass, 7.)) from shared.glsl, rounded like the shader.
function drift(pass) {
  const f = Math.fround
  const x = f(pass * f(.1031)) % 1
  const y = f(7 * f(.1031)) % 1
  const add = f(f(x * f(y + f(33.33))) + f(y * f(x + f(33.33))) + f(x * f(x + f(33.33))))
  return f(f(f(x + add) + f(y + add)) * f(x + add)) % 1
}

// Same horizon and twilight as shared.glsl, and the flight.glsl flock.
// The distance to the Sun is in the shader's aspect-corrected coordinates.
export function valley([x, y], time, aspect) {
  const [width, height] = projection(aspect)
  const elevation = .635 - y
  const dusk = smooth(-.225, -.021, elevation)
  const clock = time * .0233 + .44
  const pass = Math.floor(clock)
  const flockX = 2.76 * (clock - pass - .5)
  const flockY = .311 + .077 * Math.sin(4.3 * flockX + .67 + pass * 4.4) +
    .012 * Math.sin(.88 * time) + .046 * drift(pass)
  const dx = (flockX / width + .5 - x) * aspect * height
  const dy = flockY - .635 + elevation * height
  return {
    day: smooth(.202, .467, elevation),
    light: smooth(-.104, .169, elevation),
    dusk,
    night: 1 - smooth(-.191, .019, elevation),
    flockPan: Math.min(.95, Math.max(-.95, 2 * flockX / width)),
    visible: Math.abs(2 * flockX / width) <= 1 && dusk > .31,
    separation: Math.hypot(dx, dy)
  }
}
