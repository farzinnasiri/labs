import { bank } from './bank.js'
import { clamp, random } from '../math.js'

const wash = ['splash', 'swirl', 'eddy', 'flush']
const glass = ['knock', 'glass']
const table = ['oak', 'desk']
const soft = ['rest', 'wood']
const glassEdge = ['rim', 'ping']
const taps = ['pearl', 'drop', 'plip']
const drops = [...taps, 'bead']
const chips = ['flake', 'clack', 'clink', 'tinkle', 'flakelet']
const rime = ['frost', 'creep', 'rime']
const resonances = ['crystal', 'fissure', 'filament']
const rise = Float32Array.from({ length: 64 }, (_, i) => Math.sin((i / 63) * Math.PI * 0.5))
const fall = rise.slice().reverse()

// Unity through normal listening levels. Only exceptionally close hits (for
// example, rapid repeated gestures during a breakup) reach the soft knee.
const ceiling = Float32Array.from({ length: 4097 }, (_, i) => {
  const x = i / 2048 - 1
  const over = Math.abs(x) - 0.59
  return over <= 0 ? x : Math.sign(x) * (0.59 + 0.29 * Math.tanh(over / 0.29))
})

function gain(context, value) {
  const node = context.createGain()
  node.gain.value = value
  return node
}

function lowpass(context, hz) {
  const node = context.createBiquadFilter()
  node.type = 'lowpass'
  node.frequency.value = hz
  node.Q.value = -3
  return node
}

// The live and offline mixes share this graph and the same audio clock.
// Each one-shot is an independent edit of the mono bank, positioned in the
// listener's stereo field before the room reflections are added.
export class OceanMix {
  constructor(context, buffer, seed) {
    this.context = context
    this.buffer = buffer
    this.rand = random(seed)
    this.last = {}
    this.previous = {}
    this.voices = []
    this.nextUpdate = 0
    this.quietAt = 0
    this.input = gain(context, 1)
    this.water = gain(context, 1)
    this.water.connect(this.input)
    this.master = gain(context, 0)
    const limiter = context.createWaveShaper()
    limiter.curve = ceiling
    this.input.connect(limiter).connect(this.master).connect(context.destination)

    // Two short, dark returns from the wood and the far side of the room.
    this.room = gain(context, 0.084)
    this.input.connect(this.room)
    for (const [seconds, pan] of [
      [0.021, -0.59],
      [0.039, 0.62],
    ]) {
      const wall = context.createDelay(0.1)
      wall.delayTime.value = seconds
      const side = context.createStereoPanner()
      side.pan.value = pan
      this.room.connect(wall).connect(lowpass(context, 2800)).connect(side).connect(limiter)
    }

    this.layers = {}
    for (const name of ['swell', 'lap', 'depth']) {
      const send = gain(context, 0)
      const tone = lowpass(context, 2800)
      const position = context.createStereoPanner()
      send.connect(tone).connect(position).connect(this.water)
      this.layers[name] = { send, tone, position, next: 0 }
    }
  }

  fade(enabled, t) {
    const fader = this.master.gain
    // A cached page can freeze the audio clock before a fade has ended.
    // Let the old voices and their short room returns finish under mute.
    if (enabled) t = Math.max(t, this.quietAt)
    fader.cancelScheduledValues(t)
    fader.setTargetAtTime(enabled ? 1 : 0, t, enabled ? 0.026 : 0.006)
    if (!enabled) fader.setValueAtTime(0, t + 0.047)
  }

  clear(t, interrupted = false) {
    const stop = interrupted ? t : t + 0.05
    this.quietAt = stop + 0.042
    if (interrupted) {
      this.master.gain.cancelScheduledValues(t)
      this.master.gain.setValueAtTime(0, t)
    }
    for (const voice of this.voices) if (voice.until > stop) voice.source.stop(stop)
    this.voices = []
    this.last = {}
    for (const layer of Object.values(this.layers)) layer.next = 0
    this.nextUpdate = t
  }

  // Read only the chosen part of a recording. The fades are in playback
  // seconds, so even the fast fragments return to zero before the next cut.
  voice(name, t, level, rate, pan, options = {}) {
    const { context: c } = this
    const [offset, span] = bank[name]
    const { from = 0, length = span - from, cut = 0, bus, overlap } = options
    const duration = length / rate
    const until = t + duration
    const source = c.createBufferSource()
    source.buffer = this.buffer
    source.playbackRate.value = rate
    const envelope = gain(c, 0)
    const volume = envelope.gain
    if (overlap) {
      // Equal-power crossfades between unrelated sections of the same take.
      volume.setValueCurveAtTime(rise, t, overlap)
      volume.setValueCurveAtTime(fall, until - overlap, overlap)
    } else {
      volume.setValueAtTime(0, t)
      volume.linearRampToValueAtTime(level, t + (options.attack || 0.004))
      volume.setValueAtTime(level, until - Math.min(options.release || 0.045, duration * 0.35))
      volume.linearRampToValueAtTime(0, until)
    }
    if (cut) source.connect(lowpass(c, cut)).connect(envelope)
    else source.connect(envelope)
    if (bus) envelope.connect(bus)
    else {
      const position = c.createStereoPanner()
      position.pan.value = clamp(pan, -0.91, 0.91)
      envelope.connect(position).connect(options.output || this.input)
    }
    source.start(t, offset + from)
    source.stop(until)
    this.voices = this.voices.filter((v) => v.until > t - 0.15)
    this.voices.push({ source, until })
  }

  // A fresh start point, duration and playback rate at every handoff. No
  // source loops. A small scheduling margin covers irregular display frames.
  bed(name, t, level, pan, cutoff, minRate, maxRate) {
    const layer = this.layers[name]
    const { rand } = this
    layer.send.gain.setTargetAtTime(level, t, name === 'swell' ? 0.053 : 0.32)
    layer.position.pan.setTargetAtTime(pan, t, 0.069)
    layer.tone.frequency.setTargetAtTime(cutoff, t, 0.109)
    if (layer.next > t + 0.19) return
    const at = Math.max(t, layer.next)
    const rate = rand(minRate, maxRate)
    const length = rand(2.94, 4.86)
    const from = rand(0.04, bank[name][1] - length - 0.04)
    const overlap = 0.92
    this.voice(name, at, 1, rate, 0, { from, length, overlap, bus: layer.send })
    layer.next = at + length / rate - overlap
  }

  update(field, t) {
    if (t < this.nextUpdate) return
    this.nextUpdate = t + 0.029
    const { flow, pan, coverage, night, zoom, time, ripple, ripplePan } = field
    const open = 1 - coverage
    const close = 1 + 0.21 * (zoom - 1)
    const wave = flow * (0.28 + 0.72 * open)
    this.bed(
      'swell',
      t,
      ((0.003 + ripple * 0.006) * open + 0.54 * wave) * close,
      pan,
      750 + 10400 * wave,
      0.82,
      1.12,
    )
    this.bed(
      'lap',
      t,
      (0.0016 + (0.027 - 0.012 * night) * ripple + 0.038 * flow) * open * close,
      ripplePan * 0.63 + pan * 0.33,
      3300 + 960 * ripple - 1480 * night,
      0.67,
      0.96,
    )
    this.bed(
      'depth',
      t,
      (0.0077 + 0.013 * night + 0.066 * flow) * close,
      -0.18 * Math.sin(time * 0.213),
      830 - 240 * night,
      0.86,
      1.21,
    )
    this.room.gain.setTargetAtTime(0.075 + night * 0.051, t, 0.28)
  }

  event(kind, strength, pan, t) {
    const { rand } = this
    t = Math.max(this.quietAt, t)
    // Keep direct gestures distinct, but bound the number of sources if a
    // pointer or keyboard produces repeated events at machine speed.
    // The simulation limits cracks to three per sheet and a landing to
    // two contacts per lift. Keep both audible even in a dense splash.
    const impact = kind === 'crack' || kind === 'break' || kind === 'land'
    if (this.voices.length > 42) this.voices = this.voices.filter((v) => v.until > t)
    if (!impact && (t - this.last[kind] < 0.051 || this.voices.length > 42)) return
    this.last[kind] = t
    // A series of impacts should vary even if they happen at the same spot.
    const choose = (list) => {
      const key = list[0]
      let i = Math.floor(rand(0, list.length))
      if (list[i] === this.previous[key]) i = (i + Math.floor(rand(1, list.length))) % list.length
      this.previous[key] = list[i]
      return list[i]
    }
    const play = (clip, level, speed, delay = 0, cut = 0, spread = 0, options = {}) => {
      const output = kind === 'wall' || kind === 'lid' ? this.water : this.input
      this.voice(clip, t + delay, level * strength, speed, pan + spread, { ...options, cut, output })
    }
    // A hard wave can excite the pane. Even if it reaches the lid too,
    // leave a little space around the ring and around a table impact.
    const pane = () => {
      if (strength < 0.52 || t - this.last.pane < 0.63 || t - this.last.land < 0.26) return
      this.last.pane = t
      play(choose(['chink', 'rim']), 0.207, rand(0.66, 0.77), 0, 2850, 0, { length: 0.11 })
    }
    switch (kind) {
      case 'land': {
        const firm = strength > 0.46
        const weight = 1.045 - 0.21 * strength
        // Briefly make room in the wash for the leading edge of the
        // impact. Water keeps moving and returns under the glass decay.
        const water = this.water.gain
        water.cancelScheduledValues(t)
        water.setTargetAtTime(0.61, t, 0.005)
        water.setTargetAtTime(1, t + 0.051, 0.064)
        const hit = { from: 0.004, attack: 0.0015 }
        play(choose(firm ? table : soft), 0.83, weight * rand(0.96, 1.04), 0, 2000 + 7600 * strength, 0, hit)
        // The water damps the glass. Keep the attack and lose the pitched tail.
        play(choose(glassEdge), 0.158 + 0.077 * strength, rand(0.68, 0.76), 0, 2600 + 4100 * strength, 0, {
          ...hit,
          length: 0.064,
          release: 0.038,
        })
        break
      }
      case 'tap':
        play(choose(taps), 0.36, rand(0.83, 1.18), 0, 9600)
        play('bloop', 0.124, rand(1.02, 1.37), 0.009, 3800)
        break
      case 'bubbles':
        play(choose(glass), 0.122, rand(0.71, 0.83), 0, 1750)
        play(choose(['plume', 'rise']), 0.245, rand(0.91, 1.2), 0.016, 1600 + strength * 3800)
        break
      case 'sand':
        play('grains', 0.188, rand(0.57, 0.79), 0.082, 6300, 0, { attack: 0.12, release: 0.36 })
        break
      case 'wall':
        play(choose(wash), 0.246, rand(0.83, 1.42), 0, 5100 + strength * 3110)
        pane()
        break
      case 'lid':
        play('lid', 0.176, rand(0.53, 0.77), 0, 2400)
        play('splash', 0.33, rand(0.83, 1.25), 0.009, 9200)
        pane()
        break
      case 'drain':
        play(choose(['drain', 'drip']), 0.091, rand(0.68, 1.23), 0, 7300)
        break
      case 'drop':
        play(choose(drops), 0.118, rand(0.83, 1.42), 0, 9800)
        break
      case 'freeze':
        play(choose(rime), 0.204, rand(0.79, 1.29), 0, 11600, 0, {
          from: rand(0, 0.22),
          length: rand(0.66, 0.97),
          attack: 0.022,
          release: 0.13,
        })
        break
      case 'creak':
        play(choose(['stress', 'bend']), 0.117, rand(0.64, 0.94), 0, 1420, 0, {
          from: rand(0.25, 0.43),
          length: 0.86,
          attack: 0.082,
          release: 0.25,
        })
        play(choose(resonances), 0.076, rand(0.56, 0.97), 0.061, 5600, -pan * 0.52, {
          from: rand(0.09, 0.33),
          length: 0.94,
          attack: 0.046,
          release: 0.28,
        })
        break
      case 'crack':
        play(choose(['chip', 'split', 'snap']), 0.61, rand(0.76, 1.04) / strength, 0, 11300)
        play(choose(glass), 0.138, rand(1.06, 1.45), 0, 5700)
        play(choose(rime), 0.168, rand(0.76, 1.09), 0.036, 8700, -pan * 0.71, {
          from: rand(0, 0.42),
          length: rand(0.26, 0.68),
          release: 0.13,
        })
        break
      case 'break':
        play('break', 0.71, rand(0.91, 1.08), 0, 11900)
        play('rupture', 0.46, rand(0.83, 1.2), 0.012, 12900, -pan * 1.34)
        play('clack', 0.23, rand(0.84, 1.22), 0.103, 10500, -pan * 0.76)
        break
      case 'plates':
        play(choose(chips), 0.403, rand(0.64, 1.19), 0, 10800)
        break
      case 'thaw':
        play(choose(['drip', 'drain']), 0.124, rand(0.67, 0.97), 0, 8600)
        play(choose(chips), 0.107, rand(0.79, 1.19), rand(0.03, 0.14), 7300)
        if (strength > 0.82)
          play(choose(resonances), 0.035, rand(0.78, 1.2), 0.09, 6100, 0, {
            length: 1.03,
            attack: 0.16,
            release: 0.34,
          })
        break
      case 'whale':
        play(choose(['call', 'reply']), 0.091, rand(0.84, 1.04), 0, 1690)
        break
    }
  }
}
