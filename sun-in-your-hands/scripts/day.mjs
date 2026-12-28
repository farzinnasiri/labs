// Browser-side check. The only score here is a hand path. Audio is scheduled
// by the same graph as a visitor's, using the same decoded MP3 and hit samples.
import { Drag, Wake } from '../src/motion.js'
import { firstTouch } from '../src/sound/touch.js'
import { ValleyMix } from '../src/sound/mix.js'
import { clips } from '../src/sound/bank.js'
import url from '../src/sound/valley.mp3?url'

const path = [
  // In seconds, measured from first touch.
  [[.09, .565, .417], [.83, .465, .343], [3.4, .274, .134], [4.1, .274, .134]],
  [[6.5, .274, .134], [8.6, .768, .204], [11.36, .694, .47], [12.5, .603, .522],
    [13.9, .534, .758], [15.2, .382, .861], [15.53, .382, .861]],
  [[18.4, .382, .861], [18.5, .382, .861]],
  [[19.94, .64, .79], [21, .729, .879], [22.1, .688, .935], [22.37, .688, .935]],
  [[24.05, .688, .935], [24.9, .626, .698], [27.43, .468, .481], [28.54, .52, .413],
    [29.95, .565, .417], [30.07, .565, .417]]
]

function trace(drag, at, aspect) {
  const stroke = path.find(points => at >= points[0][0] && at <= points.at(-1)[0])
  if (!stroke) {
    if (drag.active !== null) drag.release(at * 1000)
    return false
  }
  if (drag.active === null) {
    drag.grab(1, stroke[0][1], stroke[0][2], aspect, at * 1000)
    return true
  }
  const i = stroke.findIndex(pt => at <= pt[0])
  const [t, x, y] = stroke[i - 1]
  const [t1, x1, y1] = stroke[i]
  const k = .5 - .5 * Math.cos(Math.PI * (at - t) / (t1 - t))
  drag.move(x + (x1 - x) * k, y + (y1 - y) * k, aspect, at * 1000)
  return false
}

export async function renderDay() {
  const seconds = 33
  const rate = 48000
  const context = new OfflineAudioContext(2, seconds * rate, rate)
  const file = await (await fetch(url)).arrayBuffer()
  const size = file.byteLength
  const buffer = await context.decodeAudioData(file)
  const touch = firstTouch(context)
  let seed = 15593
  const random = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296
  const drag = new Drag()
  const wake = new Wake()
  const aspect = 1440 / 900
  const mix = new ValleyMix(context, buffer, touch, random)
  mix.sync(1.15, drag, wake, aspect)
  const cues = []
  const play = mix.play.bind(mix)
  mix.play = (name, at, speed, gain, pan, ...rest) => {
    cues.push({ name, at: +at.toFixed(3), speed: +speed.toFixed(2), pan: +pan.toFixed(2) })
    play(name, at, speed, gain, pan, ...rest)
  }
  for (let frame = 0; frame < seconds * 60; frame++) {
    const at = frame / 60
    const press = trace(drag, at, aspect)
    drag.advance(1 / 60, false)
    wake.advance(1 / 60, drag, aspect, false)
    mix.listen(at, 1.15 + at, drag, wake, aspect, press)
    if (frame % 6 === 0) mix.schedule(at)
  }
  mix.fade(seconds - .77, .76)
  const rendered = await context.startRendering()
  const left = rendered.getChannelData(0), right = rendered.getChannelData(1)
  let peak = 0
  for (let start = 0; start < rendered.length; start += rate) {
    const packed = new Int16Array(rate * 2)
    for (let i = 0; i < rate; i++) {
      const l = left[start + i], r = right[start + i]
      peak = Math.max(peak, Math.abs(l), Math.abs(r))
      packed[2 * i] = Math.round(l * 32767)
      packed[2 * i + 1] = Math.round(r * 32767)
    }
    await window.appendAudio(new Uint8Array(packed.buffer).toBase64())
  }
  // First 1 ms window above -24 dB relative to the strongest millisecond of
  // the clip, measured *after* Chrome's codec, including the slowest playback.
  const attacks = {}
  function attack(name, pcm, start, duration, minRate) {
    const windows = []
    const width = Math.round(pcm.sampleRate / 1000)
    const data = pcm.getChannelData(0)
    for (let n = 0; n < Math.floor(duration * 1000); n++) {
      let sum = 0
      const a = Math.round(start * pcm.sampleRate) + n * width
      for (let i = a; i < a + width; i++) sum += data[i] * data[i]
      windows.push(sum)
    }
    const threshold = Math.max(...windows) * 10 ** -2.4
    attacks[name] = Math.ceil(windows.findIndex(v => v >= threshold) / minRate)
  }
  for (const [name, [start, duration]] of Object.entries(clips)) {
    if (!/\d$/.test(name)) continue
    attack(name, buffer, start, duration, name.startsWith('lift') ? .55 : .72)
  }
  attack('firstLift', touch, 0, touch.duration / 2, .55)
  attack('firstDrop', touch, touch.duration / 2, touch.duration / 2, .72)
  return { seconds, rate, size, decoded: buffer.duration, cues, attacks, peakDb: +(20 * Math.log10(peak)).toFixed(2) }
}
