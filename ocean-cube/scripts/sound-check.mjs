import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright-core'
import { renderEvents, renderScene, renderStress } from './sound-render.mjs'
import { checkLanding } from './landing-check.mjs'

const args = process.argv.slice(2)
const out = args.find((s) => s.startsWith('--out='))?.slice(6) || '.tmp/audio'
const host = '127.0.0.1'
const port = 5203
const base = 'http://' + host + ':' + port + '/ocean-cube/'
const types = {
  '.js': 'text/javascript',
  '.mp3': 'audio/mpeg',
  '.html': 'text/html',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
}
const assets = ['wave.svg', 'index.html', ...(await readdir('dist/assets')).map((name) => 'assets/' + name)]
const errors = []
const requests = []
// Serve the build only under the intended prefix. A root-relative URL
// must fail this check, even if a development server would have resolved it.
const server = createServer(async (req, res) => {
  const full = new URL(req.url, base)
  if (full.href === base + 'away.html') {
    res.setHeader('Content-Type', 'text/html')
    res.end('<!doctype html><title>Away</title><link rel="icon" href="data:,">')
    return
  }
  const name = full.pathname.slice('/ocean-cube/'.length) || 'index.html'
  if (!full.href.startsWith(base) || !assets.includes(name)) {
    errors.push(full.pathname)
    res.writeHead(404).end()
    return
  }
  requests.push(name)
  res.setHeader('Content-Type', types[path.extname(name)])
  res.end(await readFile(path.join('dist', name)))
})
await mkdir(out, { recursive: true })
const json = (file, value) => writeFile(path.join(out, file + '.json'), JSON.stringify(value, null, 2) + '\n')
async function saveWave(file, { duration, rate }, pcm) {
  const data = Buffer.concat(pcm)
  assert.equal(data.length, duration * rate * 4)
  const header = Buffer.alloc(44)
  header.write('RIFF')
  header.writeUInt32LE(36 + data.length, 4)
  header.write('WAVEfmt ', 8)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20)
  header.writeUInt16LE(2, 22)
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate * 4, 28)
  header.writeUInt16LE(4, 32)
  header.writeUInt16LE(16, 34)
  header.write('data', 36)
  header.writeUInt32LE(data.length, 40)
  await writeFile(path.join(out, file + '.wav'), Buffer.concat([header, data]))
}

// Require the expected layer(s) for each action. In particular a stock
// tap, a plume, a crack and a break must remain distinct.
const expected = {
  tap: [['pearl', 'drop', 'plip'], ['bloop']],
  bubbles: [
    ['glass', 'knock'],
    ['plume', 'rise'],
  ],
  sand: [['grains']],
  wall: [['swirl', 'eddy', 'flush', 'splash']],
  lid: [['lid'], ['splash']],
  drain: [['drain', 'drip']],
  drop: [['pearl', 'drop', 'plip', 'bead']],
  freeze: [['creep', 'frost', 'rime']],
  creak: [
    ['bend', 'stress'],
    ['crystal', 'filament', 'fissure'],
  ],
  crack: [['chip', 'split', 'snap']],
  break: [['break'], ['rupture']],
  plates: [['clink', 'clack', 'flake', 'flakelet', 'tinkle']],
  thaw: [
    ['drip', 'drain'],
    ['clink', 'clack', 'flake', 'flakelet', 'tinkle'],
  ],
  whale: [['call', 'reply']],
  land: [
    ['rest', 'wood', 'oak', 'desk'],
    ['ping', 'rim'],
  ],
}
await new Promise((ok, fail) => server.on('error', fail).listen(port, host, ok))
let browser
try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    ignoreDefaultArgs: ['--disable-back-forward-cache'],
    args: ['--use-angle=metal', '--no-default-browser-check', '--disable-background-networking'],
  })
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
    hasTouch: true,
  })
  page.setDefaultTimeout(7500)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text())
      console.error(m.text())
    }
  })
  page.on('request', (r) => {
    if (/^https?:/.test(r.url()) && !r.url().startsWith(base)) errors.push(r.url())
  })
  const open = async () => {
    await page.goto(base + '?test&step')
    await page.waitForFunction(() => window.__pelagic?.sound != null)
  }
  const play = async () => {
    await page.waitForFunction(() => window.__pelagic.sound.playing || window.__pelagic.sound.failed)
    const result = await page.evaluate(() => {
      const { sound: s } = window.__pelagic
      return {
        playing: s.playing,
        state: s.context?.state,
        seconds: s.mix?.buffer.duration,
        voices: s.mix?.voices.length,
      }
    })
    assert.ok(result.playing && result.state === 'running' && result.seconds > 60, JSON.stringify(result))
    return result
  }
  const stop = async () => {
    await page.waitForFunction(() => window.__pelagic.sound.context.state === 'suspended')
    const result = await page.evaluate(() => {
      const { sound: s } = window.__pelagic
      return { t: s.context.currentTime, gain: s.mix.master.gain.value, playing: s.playing }
    })
    assert.ok(result.gain < 1e-4 && !result.playing)
    return result
  }
  // Playwright forces main-frame focus even in a background tab. Dispatch
  // the native event type, then test the real AudioContext clock and gain.
  const visibility = (hidden) =>
    page.evaluate((hidden) => {
      if (hidden) Object.defineProperty(document, 'hidden', { configurable: true, value: true })
      else delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    }, hidden)
  const toggle = page.locator('#sound')
  const muted = () => toggle.getAttribute('aria-pressed')
  const press = (key) => page.keyboard.press(key)
  const shot = (name) => page.screenshot({ path: path.join(out, name + '.png'), scale: 'css' })
  const result = {}
  // Hold back the entire bank until the first tap. Neither the opening
  // image nor the simulation should wait on the network or an audio device.
  let allowDownload
  const blocked = new Promise((resolve) => {
    allowDownload = resolve
  })
  await page.route(
    '**/*.mp3',
    async (route) => {
      await blocked
      await route.continue()
    },
    { times: 1 },
  )
  await open()
  assert.equal(await page.evaluate(() => !!window.__pelagic.sound.context), false)
  assert.equal(await muted(), 'false')
  assert.equal(await page.locator('h1').innerText(), 'OCEAN CUBE')
  // Compile the wave passes while the download is still deliberately
  // blocked. Shader warm-up is independent of the short gesture queue.
  await page.evaluate(() => window.__pelagic.advance(2))
  await page.touchscreen.tap(677, 278)
  result.beforeDownload = await page.evaluate(() => {
    const { frames, sound, advance, water } = window.__pelagic
    advance(2)
    return { frames, playing: sound.playing, pending: sound.pending.length, energy: water.energy }
  })
  allowDownload()
  assert.ok(result.beforeDownload.frames > 0 && result.beforeDownload.energy > 0.06)
  assert.ok(!result.beforeDownload.playing && result.beforeDownload.pending > 0)
  result.firstTouch = await play()
  assert.ok(result.firstTouch.voices >= 2, 'The first wet tap must reach the graph')
  assert.equal(requests.filter((name) => name.endsWith('.mp3')).length, 1)
  console.log('First gesture and subpath', result.firstTouch)

  if (!args.includes('--render-only')) {
    await page.evaluate(() => window.__pelagic.advance(1))
    result.output = await page.evaluate(async () => {
      const { sound: s, motion, advance } = window.__pelagic
      const analyser = s.context.createAnalyser()
      analyser.fftSize = 4096
      s.mix.master.connect(analyser)
      const pcm = new Float32Array(analyser.fftSize)
      motion.tap(0.555, 0.48)
      let peak = 0
      for (let i = 0; i < 10; i++) {
        advance(1)
        await new Promise((resolve) => setTimeout(resolve, 25))
        analyser.getFloatTimeDomainData(pcm)
        for (const x of pcm) peak = Math.max(peak, Math.abs(x))
      }
      s.mix.master.disconnect(analyser)
      return peak
    })
    assert.ok(result.output > 0.006 && result.output < 1)
    await press('h')
    await page.waitForFunction(() => getComputedStyle(document.querySelector('nav')).visibility === 'hidden')
    assert.ok((await play()).playing)
    await press('m')
    result.keyboardMute = await stop()
    assert.equal(await muted(), 'true')
    await press('h')
    await page.waitForFunction(() => getComputedStyle(document.querySelector('nav')).opacity === '1')
    await shot('muted')
    const requestedBeforeReload = requests.filter((f) => f.endsWith('.mp3')).length
    await open()
    assert.equal(await muted(), 'true')
    await page.mouse.click(711, 279)
    await page.evaluate(() => window.__pelagic.advance(2))
    assert.equal(await page.evaluate(() => !!window.__pelagic.sound.context), false)
    assert.equal(requests.filter((f) => f.endsWith('.mp3')).length, requestedBeforeReload)
    result.muteSaved = true
    await toggle.click()
    await play()
    assert.equal(await muted(), 'false')
    await page.evaluate(() => window.__pelagic.advance(2))
    await visibility(true)
    result.hidden = await stop()
    await page.waitForTimeout(170)
    assert.equal(await page.evaluate(() => window.__pelagic.sound.context.currentTime), result.hidden.t)
    await visibility(false)
    result.restored = await play()
    await page.waitForFunction((t) => window.__pelagic.sound.context.currentTime > t + 0.06, result.hidden.t)
    await toggle.click()
    await stop()
    await visibility(true)
    await visibility(false)
    await page.waitForTimeout(100)
    assert.equal(await muted(), 'true')
    await stop()
    await press('m')
    await play()
    await page.evaluate(() => {
      const c = window.__pelagic.sound.context
      const resume = c.resume.bind(c)
      c.resume = () => Promise.reject(new Error('interrupted'))
      c.retry = () => {
        c.resume = resume
      }
      return c.suspend()
    })
    await page.waitForFunction(() => !window.__pelagic.sound.playing)
    const interruptedAt = await page.evaluate(() => window.__pelagic.sound.context.currentTime)
    await press('a')
    await page.waitForTimeout(100)
    result.rejectedResume = await page.evaluate(() => {
      const { sound } = window.__pelagic
      return {
        playing: sound.playing,
        state: sound.context.state,
        time: sound.context.currentTime,
        voices: sound.mix.voices.length,
      }
    })
    // An externally suspended clock cannot render a fade. Its last sample
    // value can remain in AudioParam.value until resumption.
    assert.deepEqual(result.rejectedResume, {
      playing: false,
      state: 'suspended',
      time: interruptedAt,
      voices: 0,
    })
    await page.evaluate(() => window.__pelagic.sound.context.retry())
    await page.waitForFunction(() => !window.__pelagic.sound.playing)
    await page.mouse.click(725, 280)
    result.recovered = await play()

    // Exercise Chrome's own hide/show events as well. If the browser caches
    // this page, the original context should resume without a second gesture.
    await page.evaluate(() => {
      const { sound } = window.__pelagic
      document.addEventListener('visibilitychange', () => {
        if (document.hidden)
          sessionStorage.left = JSON.stringify({ playing: sound.playing, time: sound.context.currentTime })
      })
      window.addEventListener('pageshow', (e) => {
        if (e.persisted) window.restoredAudioTime = sound.context.currentTime
      })
    })
    await page.goto(base + 'away.html')
    result.left = await page.evaluate(() => JSON.parse(sessionStorage.left))
    assert.equal(result.left.playing, false)
    await page.waitForTimeout(350)
    await page.goBack({ waitUntil: 'commit' })
    await page.waitForFunction(() => window.__pelagic?.sound != null)
    result.cachedReturn = await page.evaluate(() => window.restoredAudioTime ?? null)
    if (result.cachedReturn !== null) assert.ok(result.cachedReturn - result.left.time < 0.18)
    else await press('a')
    await play()
    await page.evaluate(() => window.__pelagic.sound.context.close())
    await page.waitForFunction(() => document.getElementById('sound').disabled)
    assert.equal(await muted(), 'true')
    console.log('Controls, preference, visibility, interruption and live output', result)
    await json('controls', result)
  }

  if (!args.includes('--live-only')) {
    await open()
    assert.equal(await muted(), 'false')
    await press('0')
    await play()
    const pcm = []
    await page.exposeFunction('writePCM', (b64) => pcm.push(Buffer.from(b64, 'base64')))
    const demo = await page.evaluate(renderScene, 'demo')
    await json('demo', demo)
    await saveWave('demo', demo, pcm)
    pcm.length = 0
    const counts = {}
    for (const cue of demo.cues) {
      counts[cue.kind] = 1 + (counts[cue.kind] || 0)
      for (const [i, clips] of expected[cue.kind].entries()) {
        const voice = cue.clips[i]
        assert.ok(voice && clips.includes(voice.clip), JSON.stringify(cue))
        assert.ok(voice.t >= cue.at && voice.t < cue.at + 0.15, cue.kind + ' timing')
        assert.ok(voice.level > 0 && voice.level < 0.9, cue.kind + ' gain')
      }
    }
    const byKind = (kind) => demo.cues.filter((cue) => cue.kind === kind)
    const landings = byKind('land')
    console.table(landings.map(({ at, strength, pan, clips }) => ({ at, strength, pan, clip: clips[0].clip })))
    assert.equal(landings.length, 5)
    const [soft, hard, rock, ice, shake] = landings
    assert.ok(soft.at > 1.1 && soft.at < 1.25 && soft.strength < 0.43 && soft.pan > 0)
    assert.ok(hard.at > 3.85 && hard.at < 4 && hard.strength > 0.9 && hard.pan < 0)
    assert.ok(rock.at > 4.12 && rock.at < 4.38 && rock.strength < 0.35 && rock.pan > 0)
    assert.ok(ice.at > 15.85 && ice.at < 16.3 && shake.at > 31 && shake.at < 31.4)
    assert.equal(byKind('lid').filter((cue) => cue.at < 3.7).length, 1)
    assert.equal(new Set(byKind('crack').map((cue) => cue.clips[0].clip)).size, 2)
    assert.ok(byKind('plates').every((cue) => cue.at > byKind('break')[0].at))
    assert.ok(byKind('thaw').every((cue) => cue.at > 25.65))
    assert.ok(byKind('whale').every((cue) => cue.at > 18 && cue.at < 21.67))
    console.log('Demo peak, counts', demo.peak, counts)

    // Exercise different cuts and playback rates, with just one offline
    // context rendering at a time. Never need real-time audio output.
    const trials = []
    const seeds = [45172, 0, 19, 311, 4999, 35000, 97245, 13197, 937213, 491029, 7250151, 123425]
    for (const seed of args.includes('--quick') ? seeds.slice(0, 1) : seeds) {
      trials.push({ seed, events: await page.evaluate(renderEvents, seed) })
    }
    await json('events', trials)
    console.table(trials[0].events)
    const stress = await page.evaluate(renderStress)
    await json('stress', stress)
    console.log('Overlapping impacts and mute', stress)
    assert.ok(stress.peak < 0.89 && stress.peak > 0.4)
    assert.equal(stress.muted, 0)
    assert.ok(stress.returned > 0.04 && stress.beforeReturn === 0)
    assert.ok(stress.maxVoices <= 52)
    assert.ok(stress.cachedTail < 0.00001)
    if (!args.includes('--quick')) {
      await open()
      await press('0')
      await play()
      const listen = args.includes('--listen')
      const quiet = await page.evaluate(renderScene, listen ? 'idle-listen' : 'idle')
      if (listen) await saveWave('idle', quiet, pcm)
      await json('idle', quiet)
      console.log(
        'Quiet room',
        quiet.duration,
        quiet.peak,
        quiet.cues.map((c) => [c.kind, c.at]),
      )
      assert.ok(
        quiet.cues.every((c) => c.kind === 'whale') && quiet.cues.length <= 4 && quiet.cues.length >= 2,
      )
      console.log(
        'Ambient joins, maximum adjacent change, maximum correlation, lag in seconds',
        quiet.joins,
        quiet.joinJump,
        quiet.maxCorrelation,
        quiet.lag,
      )
      assert.ok(quiet.peak < 0.16 && quiet.jump < 0.06)
      assert.ok(quiet.joins > 150 && quiet.joinJump < 0.012)
      assert.ok(quiet.maxCorrelation > 0 && quiet.maxCorrelation < 0.22)
      assert.equal(new Set(quiet.layers.map((l) => l.start)).size, quiet.layers.length)
      // Compare two stretches without calls on either side of dusk.
      const level = (start, end) => {
        const power = quiet.stats.slice(start, end).reduce((sum, s) => sum + s.left ** 2 + s.right ** 2, 0)
        return Math.sqrt(power / (2 * (end - start)))
      }
      const day = level(21, 63),
        night = level(74, 103)
      assert.ok(day > 0.0001 && night > 1.2 * day && night < 0.012)
    }
    const peaks = {
      tap: [0.1, 0.4],
      bubbles: [0.07, 0.29],
      sand: [0.036, 0.19],
      wall: [0.062, 0.31],
      lid: [0.12, 0.39],
      drain: [0.02, 0.125],
      drop: [0.024, 0.125],
      freeze: [0.044, 0.23],
      creak: [0.025, 0.17],
      crack: [0.18, 0.56],
      break: [0.32, 0.81],
      plates: [0.083, 0.4],
      thaw: [0.024, 0.2],
      whale: [0.024, 0.115],
      land: [0.31, 0.78],
    }
    for (const { seed, events } of trials) {
      assert.deepEqual(
        events.map((e) => e.kind),
        Object.keys(expected),
      )
      for (const [i, event] of events.entries()) {
        const [min, max] = peaks[event.kind]
        const id = event.kind + ' / ' + seed
        assert.ok(event.peak > min && event.peak < max, id + ' level')
        assert.ok(event.last < 0.0001, id + ' tail')
        assert.ok(i % 2 ? event.right > event.left : event.left > event.right, id + ' pan')
        assert.ok(counts[event.kind], event.kind + ' missing from the simulation')
      }
    }
    console.log('Isolated event checks', trials.length * Object.keys(expected).length)
    assert.equal(counts.crack, 2)
    assert.equal(counts.break, 1)
    assert.ok(demo.peak > 0.12 && demo.peak < 0.89)
    assert.ok(demo.movement.some((m) => m.pan > 0.2) && demo.movement.some((m) => m.pan < -0.2))
    assert.ok(demo.movement.some((m) => m.ice === 1) && demo.movement.some((m) => m.night === 1))
    assert.ok(demo.movement.at(-1).ice === 0)
  }
  if (args.includes('--sync')) await json('landing', await checkLanding(page, base))
  if (!args.includes('--render-only')) {
    // Invalid audio, unavailable storage and a failed device must each leave
    // the visual simulation interactive and raise no uncaught exceptions.
    await page.route('**/*.mp3', (route) => route.fulfill({ contentType: 'audio/mpeg', body: 'invalid' }))
    await open()
    await page.mouse.click(720, 282)
    await page.waitForFunction(() => document.getElementById('sound').disabled)
    await page.unroute('**/*.mp3')
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new Error('Storage disabled')
        },
      })
    })
    await open()
    await press('m')
    assert.equal(await muted(), 'true')
    await press('m')
    await play()
    await page.addInitScript(() => {
      window.AudioContext = class {
        constructor() {
          throw new Error('device unavailable')
        }
      }
    })
    await open()
    await page.mouse.click(720, 282)
    await page.waitForFunction(() => document.getElementById('sound').disabled)
    await press('Space')
    const fallback = await page.evaluate(() => {
      const { advance, water, sound } = window.__pelagic
      advance(30)
      return { energy: water.energy, failed: sound.failed }
    })
    assert.ok(fallback.failed && fallback.energy > 0.2)
    console.log('Silent fallback remains interactive', fallback)
  }
  assert.equal(errors.length, 0, errors.join('\n'))
  console.log('Sound checks passed')
} finally {
  await browser?.close()
  server.close()
}
