import { bank } from './bank.js'
import { random } from '../math.js'

export class OceanMix {
  constructor(context, buffer) {
    this.context = context
    this.buffer = buffer
    this.master = context.createGain()
    this.master.connect(context.destination)
    this.water = context.createGain()
    this.water.connect(this.master)
    this.voices = new Set()
    this.last = new Map()
    this.rng = random(29403)
  }

  // Different size groups have independent histories so a small return
  // can't reset the choice of the next large wave.
  variation(group) {
    const previous = this.last.get(group)
    const index = previous == null ? Math.floor(this.rng(0, 3))
      : (previous + (this.rng() < 0.5 ? 1 : 2)) % 3
    this.last.set(group, index)
    return index
  }

  event(t, kind, gain, pan) {
    const wave = kind === 'wall'
    let speed = 1
    if (wave) {
      // Preserve the recorded speed and decay. The force selects a take.
      const first = gain < 0.235 ? 0 : gain < 0.45 ? 3 : 6
      kind = 'water' + (first + this.variation(first))
      gain *= 10 ** (-3 / 20) // Trim water by 3 dB after choosing the take.
    } else if (kind === 'tap') {
      kind += this.variation(kind) || ''
      speed = this.rng(0.91, 1.04)
    } else if (kind === 'land' && gain > 0.2) {
      // Keep the first contact with the oak clear of an overlapping crest.
      const level = this.water.gain
      level.cancelScheduledValues(t)
      level.setTargetAtTime(0.32, t, 0.004)
      level.setTargetAtTime(1, t + 0.093, 0.062)
    }
    const source = this.context.createBufferSource()
    const level = this.context.createGain()
    const position = this.context.createStereoPanner()
    source.buffer = this.buffer
    source.playbackRate.value = speed
    level.gain.value = gain
    position.pan.value = pan
    source.connect(level).connect(position).connect(wave ? this.water : this.master)
    this.voices.add(source)
    source.onended = () => this.voices.delete(source)
    source.start(t, ...bank[kind])
  }

  fade(enabled, t) {
    const level = this.master.gain
    level.cancelScheduledValues(t)
    level.setTargetAtTime(enabled ? 1 : 0, t, 0.005)
  }

  clear(t, immediate) {
    for (const source of this.voices) source.stop(t + (immediate ? 0 : 0.026))
    this.voices.clear()
  }
}
