import { valley } from './field.js'
import { clips } from './bank.js'

function gain(context, level, to) {
  const node = context.createGain()
  node.gain.value = level
  node.connect(to)
  return node
}

function pan(context, position, to) {
  const node = context.createStereoPanner()
  node.pan.value = position
  node.connect(to)
  return node
}

function lowpass(context, hz, to) {
  const filter = context.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = hz
  filter.Q.value = -.5
  filter.connect(to)
  return filter
}

// No wall clock, DOM or timer here. 'at' is always in seconds on the audio
// clock, including when a gesture is rendered into an OfflineAudioContext.
export class ValleyMix {
  constructor(context, buffer, touch, random = Math.random) {
    this.context = context
    this.buffer = buffer
    this.touch = touch
    this.random = random
    this.voices = new Set()
    this.previous = {}
    this.next = {}
    this.lastFrame = this.lastPress = this.lastDrop = this.lastBird = -Infinity
    this.master = gain(context, .9, context.destination)
    this.open = gain(context, 1, this.master)
    // Quiet, dark returns from the rock faces on either side of the inlet.
    for (const [seconds, side, level, cutoff] of [[.084, -.62, .13, 2900], [.189, .54, .089, 2150]]) {
      const delay = context.createDelay(1)
      delay.delayTime.value = seconds
      delay.connect(lowpass(context, cutoff, gain(context, level, pan(context, side, this.master))))
      this.open.connect(delay)
    }
    this.air = gain(context, 0, this.master)
    this.lake = gain(context, 0, lowpass(context, 4100, this.master))
    this.night = gain(context, 0, this.master)
    this.flock = pan(context, 0, this.open)
    this.birds = gain(context, 0, this.flock)
    this.hand = pan(context, 0, this.open)
    this.breeze = lowpass(context, 3700, this.hand)
    this.wind = gain(context, 0, this.breeze)
  }

  range(a, b) { return a + (b - a) * this.random() }

  choose(kind, count) {
    // Skip the previous take, without a retry loop.
    const last = this.previous[kind]
    let index = Math.floor(this.random() * (last ? count - 1 : count)) + 1
    if (last && index >= last) index++
    this.previous[kind] = index
    return kind + index
  }

  source(buffer, speed) {
    const source = this.context.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = speed
    this.voices.add(source)
    source.onended = () => this.voices.delete(source)
    return source
  }

  // Every short sound starts in the frame that caused it. No pending queue.
  play(name, at, speed, level, side, to = this.open) {
    const buffer = this.buffer ?? this.touch
    const [offset, duration] = this.buffer ? clips[name] :
      [name.startsWith('lift') ? 0 : buffer.duration / 2, buffer.duration / 2]
    const source = this.source(buffer, speed)
    source.connect(gain(this.context, level, pan(this.context, side, to)))
    source.start(at, offset)
    source.stop(at + duration / speed)
  }

  contact(at, drag, wake) {
    if (wake.inWater) {
      this.ripple(at, wake.rings, true, 0)
      return
    }
    if (at - this.lastPress < .16) return
    const [x, y] = drag.position
    this.lastPress = at
    const strength = drag.active !== null || drag.warmth > .1 ? .41 : .21
    this.play(this.choose('lift', 3), at, this.range(.66, .91) * (1.07 - .24 * y),
      strength, (x - .5) * 1.53)
  }

  ripple(at, ring, entry, speed) {
    // Debounce dense packets. There is never a delayed or stand-alone drop.
    if (at - this.lastDrop < (entry ? .18 : .31)) return
    const side = (ring[0] - .5) * 1.68
    const energy = Math.min(1, .52 * ring[3] + .55 * speed)
    if (entry) {
      this.play(this.choose('dip', 3), at, this.range(.77, .97), .31 + .19 * energy, side)
    } else {
      this.play(this.choose('drop', 4), at, this.range(.72, 1.06), .075 + .115 * energy, side)
    }
    this.lastDrop = at
  }

  // Starting or unmuting at night must not sound like a new plunge.
  sync(clock, drag, wake, aspect) {
    this.x = drag.position[0]
    this.y = drag.position[1]
    this.scene = valley(drag.position, clock, aspect)
    this.near = this.scene.separation < .115
    this.under = wake.inWater
    this.lastFrame = this.context.currentTime
    this.flock.pan.value = this.scene.flockPan
    this.birds.gain.value = this.scene.dusk
  }

  // Read the same inertial Sun and newly issued wave packets as the renderer.
  listen(at, clock, drag, wake, aspect, gesture) {
    const [x, y] = drag.position
    const distance = Math.hypot((x - this.x) * aspect, y - this.y)
    const speed = distance / Math.max(.008, at - this.lastFrame)
    this.x = x
    this.y = y
    this.lastFrame = at
    const previous = this.scene
    const scene = this.scene = valley(drag.position, clock, aspect)
    const { day, light, dusk, flockPan, visible, separation } = scene

    if (gesture && (distance || drag.warmth || drag.active !== null)) this.contact(at, drag, wake)
    else if (wake.inWater && wake.rings[2] === 0 && wake.rings[3]) {
      this.ripple(at, wake.rings, !this.under, speed)
    }
    this.under = wake.inWater

    if (speed > .006) {
      this.moving = true
      const energy = Math.sqrt(speed / (.34 + speed))
      this.hand.pan.setTargetAtTime((x - .5) * 1.53, at, .023)
      this.breeze.frequency.setTargetAtTime(810 + 2200 * light + 1400 * day + 1200 * energy, at, .041)
      this.wind.gain.setTargetAtTime(energy * (.118 + .285 * light + .068 * day) *
        (.76 + .24 * drag.pressure), at, .022)
    } else this.still(at)

    // One call on an entrance into view, or as the Sun reaches the flock.
    // Outer radius provides hysteresis when holding right next to the birds.
    const close = separation < (this.near ? .155 : .092)
    if (this.buffer && visible && (!previous.visible || (close && !this.near)) && at - this.lastBird > 1.6) {
      this.flock.pan.setValueAtTime(flockPan, at)
      this.play(this.choose('swift', 5), at, this.range(.76, .93), close ? .161 : .12, 0, this.birds)
      this.lastBird = at
    }
    if (at - this.lastBird < 1.85) {
      this.flock.pan.setTargetAtTime(flockPan, at, .04)
      this.birds.gain.setTargetAtTime(dusk, at, .08)
    }
    this.near = close
  }

  still(at) {
    if (this.moving) this.wind.gain.setTargetAtTime(0, at, .117)
    this.moving = false
  }

  // Overlap independently cut sections of each long take, even across a
  // main-thread stall. The opposite shore has its own pitch and position.
  bed(slot, name, at, to, side, volume, rate, span, cross) {
    const first = this.next[slot] == null
    const start = Math.max(at, this.next[slot] ?? at)
    const [base, available] = clips[name]
    const length = Math.min((available - .44) / rate, span)
    const offset = base + this.range(.22, available - length * rate - .22)
    const source = this.source(this.buffer, rate)
    const amp = gain(this.context, 0, pan(this.context, side, to))
    source.connect(amp)
    const end = start + length
    const attack = first ? (name === 'wind' ? .009 : .36) : cross
    for (let i = 0; i <= 4; i++) {
      amp.gain.linearRampToValueAtTime(volume * Math.sin(i * Math.PI / 8), start + attack * i / 4)
    }
    for (let i = 0; i <= 4; i++) {
      amp.gain.linearRampToValueAtTime(volume * Math.cos(i * Math.PI / 8), end - cross * (1 - i / 4))
    }
    source.start(start, offset)
    source.stop(end)
    this.next[slot] = end - cross
  }

  // Only the continuous atmosphere needs a scheduler. Reduced-motion mode
  // can keep its canvas completely still while these textures crossfade.
  schedule(at) {
    if (at - this.lastFrame > .09) this.still(at)
    if (!this.buffer) return
    const { day, light, night } = this.scene
    const r = (low, high) => this.range(low, high)
    const due = slot => (this.next[slot] ?? at) <= at + .24
    this.air.gain.setTargetAtTime(.106 + .105 * day + .076 * light, at, .45)
    this.lake.gain.setTargetAtTime(.33 + .091 * night + .028 * light, at, .39)
    this.night.gain.setTargetAtTime(.157 * night, at, .34)
    if (due('left')) this.bed('left', 'lake', at, this.lake, r(-.84, -.36), r(.63, .82), r(.67, .92), r(6, 12), 1.45)
    if (due('right')) this.bed('right', 'lake', at, this.lake, r(.32, .85), r(.62, .82), r(.61, .87), r(6, 10), 1.6)
    if (due('pines')) this.bed('pines', 'air', at, this.air, r(-.77, -.18), r(.62, .76), r(.69, 1.03), r(6, 10), 2)
    if (due('ridge')) this.bed('ridge', 'air', at, this.air, r(.19, .84), r(.51, .67), r(.62, .94), r(5, 9), 1.8)
    if (due('wind')) this.bed('wind', 'wind', at, this.wind, 0, 1, r(.77, 1.04), r(4, 8), 1)
    if (night > .015) {
      if (due('field')) this.bed('field', 'field', at, this.night, r(-.82, -.37), .72, r(.69, .85), r(4, 7), 1.18)
      if (due('bank')) this.bed('bank', 'bank', at, this.night, r(.32, .76), .62, r(.76, .92), r(4, 6), 1.12)
    }
  }

  fade(at, duration = .05) {
    this.master.gain.setValueAtTime(.9, at)
    this.master.gain.linearRampToValueAtTime(0, at + duration)
  }

  disconnect() {
    this.master.disconnect()
    for (const source of this.voices) source.stop()
    this.voices.clear()
  }
}
