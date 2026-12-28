export const home = [.565, .417]

// The hill and the church stay inside the frame even on narrow screens.
// The sky shader separately preserves angular size for the disc and stars.
export function projection(aspect) {
  const height = Math.min(1.58, Math.max(.85, Math.min(2.376 / aspect, Math.max(1, .752 / aspect))))
  return [Math.max(.938, Math.min(2.376, aspect * height)), height]
}

export class Drag {
  position = home.slice()
  target = home.slice()
  pressure = 0
  active = null
  travel = 0
  warmth = 0
  velocity = [0, 0]
  lastMove = 0
  aspect = 1

  aim(x, y, aspect) {
    const margin = Math.min(.13, Math.max(.031, .047 / (aspect * projection(aspect)[1])))
    this.target[0] = Math.max(margin, Math.min(1 - margin, x))
    this.target[1] = Math.max(.056, Math.min(.955, y))
  }

  grab(id, x, y, aspect, at = 0) {
    this.active = id
    this.warmth = 1
    this.aspect = aspect
    this.lastMove = at
    this.velocity.fill(0)
    this.aim(x, y, aspect)
    const dx = (this.target[0] - this.position[0]) * aspect
    const dy = this.target[1] - this.position[1]
    // A catch far from the disc travels through the intervening light.
    // Once under the finger it follows in well under one frame of lag at 60 Hz.
    this.travel = Math.min(.12, Math.max(0, Math.hypot(dx, dy) - .07) * .27)
  }

  move(x, y, aspect, at) {
    const [oldX, oldY] = this.target
    this.aim(x, y, aspect)
    const dx = this.target[0] - oldX
    const dy = this.target[1] - oldY
    if (!dx && !dy) return
    const elapsed = Math.max(.004, (at - this.lastMove) * .001)
    this.lastMove = at
    this.aspect = aspect
    const blend = 1 - Math.exp(-elapsed / .034)
    this.velocity[0] += (dx / elapsed - this.velocity[0]) * blend
    this.velocity[1] += (dy / elapsed - this.velocity[1]) * blend
  }

  // A fast, fresh flick coasts a short distance. A stop before lifting,
  // cancellation, blur and keyboard control all leave the chosen time intact.
  release(at) {
    if (this.active === null) return
    this.active = null
    const speed = Math.hypot(this.velocity[0] * this.aspect, this.velocity[1])
    const kick = at - this.lastMove > 68 ? 0 : Math.min(1.27, Math.max(0, speed - .59) * .64)
    const fraction = kick / Math.max(.001, speed)
    this.velocity[0] *= fraction
    this.velocity[1] *= fraction
    this.warmth = Math.min(1, .41 + kick * .52)
  }

  stop() {
    this.active = null
    this.velocity.fill(0)
    this.warmth = 0
    this.travel = 0
  }

  advance(dt, reduced) {
    const down = this.active !== null
    if (reduced) {
      this.position[0] = this.target[0]
      this.position[1] = this.target[1]
      this.pressure = Number(down)
      this.warmth = this.travel = 0
      this.velocity.fill(0)
      return
    }
    this.warmth *= Math.exp(-dt / .238)
    if (!down && (this.velocity[0] || this.velocity[1])) {
      const decay = Math.exp(-dt / .148)
      const distance = .148 * (1 - decay)
      this.aim(this.target[0] + distance * this.velocity[0],
        this.target[1] + distance * this.velocity[1], this.aspect)
      for (let i = 0; i < 2; i++) {
        this.velocity[i] *= decay
        if (Math.abs(this.velocity[i]) < .001) this.velocity[i] = 0
      }
    }
    const catchPhase = this.travel / .12
    const lag = down ? .0108 + .0532 * catchPhase : .061
    let retained = Math.exp(-dt / lag)
    if (down) {
      // Cap the trailing distance smoothly during a flick, even when input
      // events are coalesced. A distant initial catch has room to travel.
      const distance = Math.hypot((this.target[0]-this.position[0])*this.aspect,
        this.target[1]-this.position[1])
      const reach = .0072 + 1.68 * catchPhase * catchPhase
      retained /= Math.hypot(1, distance * retained / reach)
    }
    const blend = 1 - retained
    this.travel = Math.max(0, this.travel - dt)
    for (let i = 0; i < 2; i++) this.position[i] += (this.target[i] - this.position[i]) * blend
    this.pressure += (Number(down) - this.pressure) * (1 - Math.exp(-dt * 13))
    if (this.pressure < .001) this.pressure = 0
  }
}

// Keep up to six short wave packets. Each remembers the point of contact,
// age and impulse, so a moving hand leaves ripples behind in the water.
export class Wake {
  rings = new Float32Array(6 * 4)
  inWater = false

  advance(dt, drag, aspect, reduced) {
    const r = this.rings
    if (reduced) {
      r.fill(0)
      this.inWater = false
      return
    }
    for (let i = 0; i < r.length && r[i+3]; i += 4) {
      r[i+2] += dt
      if (r[i+2] > .72) r[i+3] = 0
    }
    const [x,y] = drag.position
    if (drag.active === null || y < .649) {
      this.inWater = false
      return
    }
    const distance = Math.hypot((x - r[0]) * aspect, (y - r[1]) * 2.5)
    if (this.inWater && (r[2] < .12 || distance < .029)) return
    r.copyWithin(4, 0, r.length - 4)
    r[0] = x
    r[1] = y
    r[2] = 0
    r[3] = this.inWater ? Math.min(1, .32 + distance * 5) : 1
    this.inWater = true
  }
}

// Ignore individual stalls. Require two poor windows to lower resolution and
// a long run of good frames before trying to recover one level.
export class FrameBudget {
  levels = [1, .84, .70, .57, .46]
  constructor(start = 0) {
    this.index = start
    this.ceiling = start
    this.reset()
  }

  get quality() { return this.levels[this.index] }

  reset() {
    this.samples = this.late = this.bad = this.good = 0
  }

  observe(ms) {
    if (ms > 250 || ms < 2) return false
    this.samples++
    if (ms > 22) this.late++
    if (this.samples < 48) return false
    this.bad = this.late > 13 ? this.bad + 1 : 0
    this.good = this.late < 2 ? this.good + 1 : 0
    this.samples = this.late = 0
    if (this.bad >= 2 && this.index < this.levels.length - 1) this.index++
    else if (this.good >= 9 && this.index > this.ceiling) this.index--
    else return false
    this.reset()
    return true
  }
}
