import { clamp, smooth } from '../math.js'

const front = [0.105, 0.38, 0.57, 0.86]

// Sense the normal discharge a few cells before each wall, where it
// still has velocity. At the wall itself the normal flow is always zero.
export function wallContact(water) {
  const { h, v, fluxX, fluxZ, ice: { n } } = water
  let force = 0, side = 0
  for (let k = 0; k < n; k++) {
    for (let face = 0; face < 4; face++) {
      const row = k * n
      const end = n * (n - 1) + k
      const i = face === 0 ? row : face === 1 ? row + n - 1 : face === 2 ? k : end
      if (v[i] <= 0.022) continue
      const flow = face === 0 ? -fluxX[row + 6] : face === 1 ? fluxX[row + n - 8]
        : face === 2 ? -fluxZ[k + n * 6] : fluxZ[end - n * 7]
      const contact = Math.max(0, flow) * (0.32 + Math.min(v[i], 2.8)) * clamp(0.55 + h[i] * 2, 0.12, 1)
      force += contact
      side += contact * (2 * (i % n) / (n - 1) - 1)
    }
  }
  return { strength: Math.sqrt(force / n), pan: 0.49 * side / Math.max(0.0001, force) }
}

export class SoundField {
  constructor(motion, play) {
    this.motion = motion
    this.play = play
    const { ice } = motion.water
    this.synchronize()
    motion.onLand = ({ x, speed, rock, lift }) => {
      const force = Math.max(smooth(0.35, 4.4, speed), Math.sqrt(clamp(lift * 28, 0, 1)))
      if (speed < 0.2 && lift < 0.002) return
      const gain = rock ? 0.085 : 0.16 + 0.83 * force
      play('land', gain, x * 0.56)
    }
    motion.onWaterTap = (x, z, depth) => {
      play('tap', depth >= 0.422 ? 0.48 : 0.33, x * 0.35)
    }
    ice.onCrack = (x, z, hits) => {
      if (hits < 3) play(hits === 1 ? 'split' : 'snap', 0.48, x * 0.34)
    }
    ice.onBreak = (x) => play('break', 0.89, x * 0.25)
  }

  synchronize() {
    this.amount = this.motion.water.ice.amount
    this.cooldown = this.rest = 0
    this.wallPan = null
    this.chipAge = this.motion.water.ice.sinceBreak
  }

  update(dt) {
    const water = this.motion.water
    const { energy, ice } = water
    if (ice.target && ice.amount > this.amount) {
      const i = front.findIndex((t) => this.amount < t && ice.amount >= t)
      if (i !== -1) this.play('grow' + (i || ''), 0.44 + i * 0.042, i % 2 ? -0.21 : 0.18)
    }
    this.amount = ice.amount
    this.cooldown -= dt
    if (!ice.target && energy > 0.075) {
      if (this.chipAge < 0.61 && ice.sinceBreak >= 0.61) this.play('chips', 0.65, -0.21)
      if (this.chipAge < 1.38 && ice.sinceBreak >= 1.38) this.play('chips1', 0.51, 0.22)
    }
    this.chipAge = ice.sinceBreak
    if (ice.amount > 0.16 || ice.sinceBreak < 0.44) return
    // After a quiet interval reject isolated low-energy returns. A new
    // movement of the vessel, tap or front immediately opens the gate.
    if (energy > 0.135 || this.motion.drag || this.motion.shakeTime < 1.15) this.rest = 0
    else if (energy < 0.088) this.rest += dt
    if (energy < 0.088 || this.rest > 0.31) {
      this.wallPan = null
      return
    }
    const { strength, pan } = wallContact(water)
    // A single wave can keep pushing on the same pane for a second.
    // Wait for the flow to subside or cross the cube before playing again.
    if (strength < 0.045) this.wallPan = null
    if (strength <= 0.074 || this.cooldown > 0) return
    if (this.wallPan !== null && Math.abs(pan - this.wallPan) < 0.5) return

    // The local flow is still building on the first frame of an impact.
    // Include the speed of the surface to distinguish a shake from a tilt.
    const gain = clamp(0.043 + 1.15 * strength + 0.52 * energy, 0, 0.63)
    this.play('wall', gain, pan)
    this.cooldown = 0.52 + gain * 0.21
    this.wallPan = pan
  }
}
