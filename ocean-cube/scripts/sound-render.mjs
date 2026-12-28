// Functions in this file run in the test page via Playwright. They use the
// production field sampler, MP3 decoder and mixing graph. The offline clock
// only replaces the wall clock, so the resulting WAV can be reproduced.
export async function renderScene(mode) {
  const { sound, motion, engine, water } = window.__pelagic
  const { constructor: Mix, buffer } = sound.mix
  const Field = sound.field.constructor
  sound.pause()
  // The recorder has no physical output queue to compensate.
  motion.contactLead = 0
  const idle = mode.startsWith('idle')
  const duration = idle ? 128 : 35
  const rate = idle ? 24000 : 48000
  const context = new OfflineAudioContext(2, duration * rate, rate)
  const mix = new Mix(context, buffer, 74121)
  const cues = []
  const movement = []
  const layers = []
  let now = 0
  let event = null
  const voice = mix.voice.bind(mix)
  mix.voice = (clip, t, level, speed, pan, options) => {
    if (event) event.clips.push({ clip, t, level, speed, pan })
    else layers.push({ clip, t, speed, start: options.from, length: options.length })
    voice(clip, t, level, speed, pan, options)
  }
  const field = new Field(
    motion,
    engine,
    (kind, strength, pan) => {
      event = { kind, at: now, strength, pan, clips: [] }
      cues.push(event)
      mix.event(kind, strength, pan, now + (kind === 'land' ? 0.001 : 0.004))
      event = null
    },
    439213,
  )
  const dt = 1 / 60
  const track = {
    14: () => {
      motion.drag = { x: 0, y: 0, dist: 0 }
    },
    58: () => {
      motion.drag = null
    },
    123: () => {
      motion.drag = { x: 0, y: 0, dist: 0 }
    },
    222: () => {
      motion.drag = null
    },
    321: () => motion.tap(0.463, 0.311),
    381: () => motion.tap(0.561, 0.49),
    432: () => motion.tap(0.447, 0.745),
    466: () => motion.toggleIce(),
    713: () => motion.tap(0.446, 0.338),
    766: () => motion.tap(0.554, 0.267),
    810: () => motion.toggleLight(),
    883: () => motion.shake(),
    1300: () => motion.toggleIce(),
    1539: () => motion.toggleIce(),
    1750: () => motion.toggleLight(),
    1788: () => motion.shake(),
  }
  mix.fade(true, 0)
  for (let frame = 0; frame < duration * 60; frame++) {
    now = frame * dt
    if (!idle) {
      track[frame]?.()
      if (motion.drag) {
        const soft = frame < 123
        const a = Math.min(1, (frame - (soft ? 14 : 123)) / (soft ? 29 : 22))
        motion.drag.x = (soft ? -0.064 : 0.48) * Math.sin((a * Math.PI) / 2)
        motion.drag.y = (soft ? 0.014 : -0.212) * a
        motion.drag.dist = (soft ? 41 : 301) * a
      }
      motion.update(dt, now)
      engine.update(dt, now)
      engine.floes.visible = water.ice.sinceBreak < 5.52
      if (engine.floes.visible) {
        const m = motion.localToRoom.elements
        engine.floes.geometry.update(water, m[1], m[7])
      }
    } else {
      // For the two-minute quiet-room check there is no disturbed water.
      // Keep the actual wind, swim and lighting clocks moving without drawing.
      if (frame === 3840) motion.dark = true
      motion.update(dt, now)
      engine.whale.update(dt, now, motion)
    }
    field.update(dt)
    mix.update(field, now + 0.004)
    if (frame % 6 === 0)
      movement.push({
        at: now,
        energy: water.energy,
        pan: field.pan,
        flow: field.flow,
        ice: field.coverage,
        night: field.night,
      })
  }
  mix.fade(false, duration - 0.15)
  const output = await context.startRendering()
  const stats = []
  const l = output.getChannelData(0),
    r = output.getChannelData(1)
  let jump = 0,
    peak = 0
  for (let start = 0; start < l.length; start += rate) {
    let a = 0,
      b = 0,
      high = 0
    for (let i = start; i < start + rate; i++) {
      a += l[i] * l[i]
      b += r[i] * r[i]
      high = Math.max(high, Math.abs(l[i]), Math.abs(r[i]))
      if (i) jump = Math.max(jump, Math.abs(l[i] - l[i - 1]), Math.abs(r[i] - r[i - 1]))
    }
    peak = Math.max(peak, high)
    stats.push({ t: start / rate, peak: high, left: Math.sqrt(a / rate), right: Math.sqrt(b / rate) })
  }
  // Check real samples on both sides of each scheduled start and stop.
  let joins = 0,
    joinJump = 0
  for (const cut of layers) {
    for (const second of [cut.t, cut.t + cut.length / cut.speed]) {
      const i = Math.round(second * rate)
      if (i < 4 || i + 4 >= l.length) continue
      joins++
      for (let j = i - 3; j <= i + 3; j++)
        joinJump = Math.max(joinJump, Math.abs(l[j] - l[j - 1]), Math.abs(r[j] - r[j - 1]))
    }
  }

  // Check for a periodic background by comparing sparse mono samples with
  // delayed copies. Skip the calls themselves so they can't mask a loop.
  let maxCorrelation = 0,
    lag = 0
  if (idle) {
    const stride = rate / 100
    const signal = Float32Array.from({ length: 100 * duration }, (_, i) =>
      cues.some((cue) => i >= 100 * cue.at && i < 100 * (cue.at + 4)) ? 0 : l[i * stride] + r[i * stride],
    )
    for (let offset = 100; offset <= 1600; offset++) {
      let dot = 0,
        a = 0,
        b = 0
      for (let i = offset; i < signal.length; i++) {
        const x = signal[i],
          y = signal[i - offset]
        dot += x * y
        a += x * x
        b += y * y
      }
      const correlation = Math.abs(dot / Math.sqrt(a * b))
      if (correlation > maxCorrelation) {
        maxCorrelation = correlation
        lag = offset * 0.01
      }
    }
  }
  // Transfer one second at a time so long checks don't need a huge string.
  if (!idle || mode === 'idle-listen') {
    for (let i = 0; i < l.length; i += rate) {
      const pcm = new Int16Array(rate * 2)
      for (let j = 0; j < rate; j++) {
        pcm[2 * j] = Math.round(l[i + j] * 32767)
        pcm[2 * j + 1] = Math.round(r[i + j] * 32767)
      }
      const bytes = new Uint8Array(pcm.buffer)
      let data = ''
      for (let k = 0; k < bytes.length; k += 16384)
        data += String.fromCharCode(...bytes.subarray(k, k + 16384))
      await window.writePCM(btoa(data))
    }
  }
  return { rate, duration, peak, jump, joins, joinJump, maxCorrelation, lag, stats, cues, layers, movement }
}

export async function renderEvents(seed = 45172) {
  const { sound } = window.__pelagic
  const { constructor: Mix, buffer } = sound.mix
  const names = [
    'tap',
    'bubbles',
    'sand',
    'wall',
    'lid',
    'drain',
    'drop',
    'freeze',
    'creak',
    'crack',
    'break',
    'plates',
    'thaw',
    'whale',
    'land',
  ]
  const seconds = 4
  const rate = 32000
  const context = new OfflineAudioContext(2, names.length * seconds * rate, rate)
  const mix = new Mix(context, buffer, seed)
  mix.fade(true, 0)
  for (let i = 0; i < names.length; i++) mix.event(names[i], 1, i % 2 ? 0.48 : -0.48, seconds * i + 0.16)
  const output = await context.startRendering()
  const left = output.getChannelData(0)
  const right = output.getChannelData(1)
  return names.map((kind, i) => {
    let peak = 0,
      a = 0,
      b = 0,
      last = 0
    for (let j = i * seconds * rate; j < (i + 1) * seconds * rate; j++) {
      a += left[j] ** 2
      b += right[j] ** 2
      peak = Math.max(peak, Math.abs(left[j]), Math.abs(right[j]))
      if (j > (i + 1) * seconds * rate - rate / 32)
        last = Math.max(last, Math.abs(left[j]), Math.abs(right[j]))
    }
    return { kind, peak, left: Math.sqrt(a / (rate * seconds)), right: Math.sqrt(b / (rate * seconds)), last }
  })
}

// A dense succession of hits, a mute in the middle of a wave and a return
// to silence before a single fresh tap. Check the samples after the fader.
export async function renderStress() {
  const { constructor: Mix, buffer } = window.__pelagic.sound.mix
  const rate = 48000
  const context = new OfflineAudioContext(2, 4 * rate, rate)
  const mix = new Mix(context, buffer, 17583)
  let maxVoices = 0
  mix.fade(true, 0)
  for (let i = 0; i < 80; i++) {
    const t = 0.024 * i
    const pan = Math.cos(i * 0.41) * 0.66
    for (const kind of ['tap', 'lid', 'wall', 'bubbles', 'plates']) mix.event(kind, 1, pan, t)
    if (i === 17 || i === 36 || i === 52) mix.event('crack', 0.98, pan, t)
    if (i === 52) mix.event('break', 1, pan, t)
    if (i === 52 || i === 66) mix.event('land', 1, pan, t)
    maxVoices = Math.max(maxVoices, mix.voices.length)
  }
  mix.fade(false, 1.94)
  mix.clear(1.94)
  mix.fade(true, 2.67)
  mix.event('tap', 1, 0.5, 3.1)
  // Simulate a page cached before its fade-out finishes. None of the
  // lingering splash or its delayed reflections should be re-opened.
  mix.event('lid', 1, 0, 3.27)
  mix.fade(false, 3.45)
  mix.clear(3.45)
  mix.fade(true, 3.456)
  const output = await context.startRendering()
  const peak = (start, end) => {
    let high = 0
    for (const ch of [0, 1]) {
      const pcm = output.getChannelData(ch)
      for (let i = Math.floor(start * rate); i < end * rate; i++) high = Math.max(high, Math.abs(pcm[i]))
    }
    return high
  }
  return {
    maxVoices,
    peak: peak(0, 2),
    muted: peak(2, 2.67),
    beforeReturn: peak(2.67, 3.1),
    returned: peak(3.1, 3.27),
    cachedTail: peak(3.5, 4),
  }
}
