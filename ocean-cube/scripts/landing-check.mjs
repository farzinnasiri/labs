import assert from 'node:assert/strict'

// Sample the actual landing voices on a parallel, silent monitor in the
// live graph. No host clock guesses, offline replay or extra output delay.
export async function checkLanding(page, base) {
  await page.goto(base + '?test')
  await page.waitForFunction(() => window.__pelagic?.sound != null)
  await page.keyboard.press('a')
  await page.waitForFunction(() => window.__pelagic.sound.playing)
  await page.evaluate(async () => {
    const { sound, motion, engine } = window.__pelagic
    const { context: c, mix } = sound
    const frames = [], events = [], audio = []
    const probe = (window.deskProbe = { frames, events, audio, action: 'quiet' })
    const code = `
      class Meter extends AudioWorkletProcessor {
        process([channels]) {
          if (channels?.length) {
            const levels = new Float32Array(channels[0].length)
            let audible = false
            for (const channel of channels) {
              for (let i = 0; i < channel.length; i++) {
                levels[i] = Math.max(levels[i], Math.abs(channel[i]))
                if (levels[i] > 0.0001) audible = true
              }
            }
            if (audible) this.port.postMessage([currentFrame, levels], [levels.buffer])
          }
          return true
        }
      }
      registerProcessor('landing-meter', Meter)
    `
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
    await c.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    const meter = new AudioWorkletNode(c, 'landing-meter', { numberOfOutputs: 0 })
    meter.port.onmessage = ({ data }) => audio.push(data)
    const tap = c.createGain()
    tap.connect(mix.input)
    tap.connect(meter)
    const original = mix.event.bind(mix)
    const voice = mix.voice.bind(mix)
    let capturing = false
    mix.event = (kind, strength, pan, t) => {
      capturing = kind === 'land'
      if (capturing) events.push({ action: probe.action, t, strength, pan, frame: frames.length - 1 })
      original(kind, strength, pan, t)
      capturing = false
    }
    mix.voice = (name, t, level, speed, pan, options) => {
      if (capturing) options.output = tap
      voice(name, t, level, speed, pan, options)
    }
    const update = motion.update.bind(motion)
    motion.update = (...args) => {
      const frame = {
        timestamp: document.timeline.currentTime,
        start: performance.now(),
        clock: c.getOutputTimestamp(),
      }
      frames.push(frame)
      update(...args)
      frame.height = motion.center.y
    }
    const draw = engine.draw.bind(engine)
    engine.draw = (...args) => {
      draw(...args)
      frames.at(-1).submitted = performance.now()
    }
  })
  const step = (name) => page.evaluate((name) => (window.deskProbe.action = name), name)
  const wait = (frames) =>
    page.evaluate(async (n) => {
      for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame)
    }, frames)
  await wait(20)
  await page.mouse.click(711, 279)
  await wait(24)
  for (const [label, x, y] of [
    ['tap tolerance', 725, 445],
    ['soft', 677, 446],
    ['hard', 1024, 311],
    ['reverse', 400, 526],
  ]) {
    await step('hold')
    await page.mouse.move(720, 445)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 6 })
    await wait(31)
    await step(label)
    await page.mouse.up()
    await wait(54)
  }
  await step('hold')
  await page.keyboard.down('ArrowLeft')
  await wait(38)
  await step('keyboard')
  await page.keyboard.up('ArrowLeft')
  await wait(52)
  await step('shake')
  await page.keyboard.press('Space')
  await wait(119)
  const result = await page.evaluate(() => {
    const { frames, events, audio } = window.deskProbe
    const { context: c } = window.__pelagic.sound
    const rate = c.sampleRate
    const ms = (n) => Number(n.toFixed(2))
    const offsets = events.map(({ action, t, frame, strength, pan }) => {
      // Use the nearest displayed minimum, not the frame that fired the event.
      const contact = frames.slice(frame - 4, frame + 5).reduce((a, b) => a.height < b.height ? a : b)
      const block = audio.filter(([i]) => i / rate >= t - 0.006 && i / rate < t + 0.095)
      let peak = 0
      for (const [, samples] of block) for (const x of samples) peak = Math.max(peak, x)
      if (!peak) throw new Error('No landing samples in ' + action)
      const [i, samples] = block.find(([, data]) => data.some((x) => x > 0.1 * peak))
      const onset = (i + samples.findIndex((x) => x > 0.1 * peak)) / rate
      const clock = frames.find((f) => f.clock.contextTime >= onset).clock
      const audible = clock.performanceTime + 1000 * (onset - clock.contextTime)
      return {
        action, strength: ms(strength), pan: ms(pan), peak: ms(peak),
        onsetInClipMs: ms(1000 * (onset - t)),
        eventToContactMs: ms(contact.timestamp - frames[frame].timestamp),
        fromFrameMs: ms(audible - contact.timestamp),
        fromSubmissionMs: ms(audible - contact.submitted),
      }
    })
    return {
      sampleRate: rate,
      baseLatencyMs: ms(c.baseLatency * 1000), outputLatencyMs: ms(c.outputLatency * 1000),
      frames: frames.length, offsets,
    }
  })
  console.log('Live output against rendered contact', result)
  assert.deepEqual(result.offsets.map((o) => o.action), ['soft', 'hard', 'hard', 'reverse', 'reverse', 'keyboard', 'shake'])
  assert.ok(result.offsets.every((o) => Math.abs(o.fromFrameMs) < 50 && Math.abs(o.fromSubmissionMs) < 50))
  return result
}
