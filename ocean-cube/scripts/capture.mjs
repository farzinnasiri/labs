import { rehearse } from './take.mjs'
import { verify } from './verify.mjs'
import { profile } from './profile.mjs'
import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const args = process.argv.slice(2)
const opt = (k) => args.find((v) => v.startsWith('--' + k + '='))?.split('=')[1]
const has = (k) => args.includes('--' + k)
const out = opt('out') || '.tmp'
const width = Number(opt('width')) || 1440,
  height = Number(opt('height')) || 900
const scale = opt('scale')
const tier = opt('tier')
const host = { host: '127.0.0.1', port: 5203, strictPort: true }
await mkdir(out, { recursive: true })
const prod = has('prod')
const server = prod
  ? await preview({ preview: host, logLevel: 'error' })
  : await createServer({ server: host, logLevel: 'error' })
if (!prod) await server.listen()
let browser
const errors = []
try {
  browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=metal', '--no-default-browser-check', '--disable-background-networking'],
  })
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
    hasTouch: has('touch'),
  })
  page.setDefaultTimeout(6500)
  if (has('no-linear')) {
    // Exercise the alternate upload path without changing the app bundle.
    await page.addInitScript(() => {
      const proto = WebGL2RenderingContext.prototype
      const get = proto.getExtension
      proto.getExtension = function (name) {
        if (name === 'OES_texture_float_linear') return null
        return get.call(this, name)
      }
    })
  }
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (['http:', 'https:'].includes(url.protocol) && url.host !== '127.0.0.1:5203')
      errors.push('External request ' + url.host)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
    if (['error', 'warning'].includes(m.type()) && !(m.type() === 'warning' && errors.length))
      console.log(m.type(), m.text().slice(0, 6000))
  })
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.log(String(err))
  })
  const snap = async (name) => {
    const file = path.join(out, name + '.png')
    await page.screenshot({ path: file, scale: has('retina') ? 'device' : 'css', timeout: 12000 })
    console.log(file)
  }
  async function load(step) {
    await page.goto(
      'http://127.0.0.1:5203/?test' +
        (step ? '&step' : '') +
        (scale ? '&scale=' + scale : '') +
        (tier ? '&tier=' + tier : ''),
      { waitUntil: 'load' },
    )
    await page.waitForFunction(
      () => typeof window.__pelagic?.advance === 'function' || !document.querySelector('#notice').hidden,
      undefined,
      { timeout: 10000 },
    )
    if (!(await page.evaluate(() => typeof window.__pelagic?.advance === 'function')))
      throw new Error('Renderer startup failed')
    if (has('sound')) {
      // A real gesture is required before the Web Audio clock starts.
      await page.keyboard.press('a')
      await page.waitForFunction(() => window.__pelagic.sound.playing, undefined, { timeout: 7500 })
    }
  }
  const advance = (n) => page.evaluate((n) => window.__pelagic.advance(n), n)
  await load(true)
  if (errors.length) throw new Error('Failed to start')
  if (has('no-linear')) {
    const packed = await page.evaluate(() => typeof window.__pelagic.engine.packFields === 'function')
    if (!packed) throw new Error('The half-float fallback did not run')
    console.log('Half-float field uploads active')
  }
  const config = await page.evaluate(() => {
    const { engine: e } = window.__pelagic
    const g = e.renderer.getContext()
    const debug = g.getExtension('WEBGL_debug_renderer_info')
    return {
      gpu: debug ? g.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'undisclosed',
      viewport: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
      dimensions: [g.drawingBufferWidth, g.drawingBufferHeight],
      rimSamples: e.u.uRimSamples.value,
      waveSegments: e.waveMesh.geometry.parameters.widthSegments,
      shadow: e.shadow.width,
      focus: e.focus.width,
      refraction: e.dive.width,
      packed: typeof e.packFields === 'function',
      draw: e.renderer.info.render,
    }
  })
  console.log(config)
  if (
    Number(tier) === 0.56 &&
    (config.rimSamples !== 1 ||
      config.waveSegments !== 111 ||
      config.shadow !== 573 ||
      config.focus !== 502 ||
      config.refraction !== 394)
  )
    throw new Error('Reduced resolution did not select all low-tier passes')
  await writeFile(path.join(out, 'config.json'), JSON.stringify(config, null, 2) + '\n')
  if (has('night')) {
    await page.getByRole('button', { name: 'Moonlight' }).click()
    await page.mouse.move(2, 2)
  }
  await advance(Number(opt('frame')) || (has('night') ? 143 : 60))
  if (has('clean')) {
    await page.keyboard.press('h')
    await page.waitForFunction(() => getComputedStyle(document.querySelector('nav')).visibility === 'hidden')
  }
  await snap(opt('name') || 'still')
  if (has('take')) {
    const take = await rehearse({ page, advance, snap, width, height })
    await writeFile(path.join(out, 'take.json'), JSON.stringify(take, null, 2) + '\n')
    console.log('Rehearsed the recording guide', take.length, 'shots')
  }
  if (has('facets')) {
    for (const [name, x, y, w, h] of [
      ['near', 0.558, 0.205, 0.093, 0.438],
      ['far', 0.19, 0.152, 0.135, 0.559],
      ['base', 0.469, 0.736, 0.306, 0.244],
    ]) {
      await page.screenshot({
        path: path.join(out, 'glass-' + name + '.png'),
        scale: 'device',
        clip: { x: width * x, y: height * y, width: width * w, height: height * h },
      })
    }
  }
  if (has('measure-view')) {
    const view = await page.evaluate(() => {
      const camera = window.__pelagic.motion.camera
      const p = camera.position.clone()
      const xs = [],
        ys = []
      for (let j = 0; j < 8; j++) {
        p.set(j & 1 ? 1 : -1, j & 2 ? 1 : -1, j & 4 ? 1 : -1).project(camera)
        xs.push(p.x)
        ys.push(p.y)
      }
      const dimension = (arr) => Math.round((Math.max(...arr) - Math.min(...arr)) * 500) / 10
      return { width: dimension(xs), height: dimension(ys) }
    })
    console.log('Projected view percentages', view)
    await writeFile(path.join(out, 'view.json'), JSON.stringify(view, null, 2) + '\n')
  }
  if (has('partial')) {
    await page.keyboard.press('f')
    await advance(77)
    await snap('partial')
    await page.keyboard.press('Space')
    await advance(6)
    const release = await page.evaluate(() => {
      const { released, mask, n } = window.__pelagic.water.ice
      return {
        solid: released.filter((v) => v > 128).length,
        total: released.length,
        center: released[n * (n / 2) + n / 2],
        corner: released[0],
        locked: mask.filter((v) => v > 0).length,
      }
    })
    if (release.center !== 0 || release.corner !== 255 || release.locked || release.solid < 100)
      throw new Error('Breaking a half-frozen sheet produced ice over open water')
    console.log('Partial break', release)
    await snap('partial-break')
    await advance(24)
    await snap('partial-crest')
  }
  if (has('ice')) {
    if (has('clean')) await page.keyboard.press('f')
    else await page.getByRole('button', { name: 'Freeze the surface' }).click()
    await page.mouse.move(2, 2)
    let previous = 0
    for (const frame of [34, 83, 147, 226]) {
      await advance(frame - previous)
      await snap('ice-' + String(frame).padStart(3, '0'))
      previous = frame
    }
    const observation = await page.evaluate(() => {
      const { water } = window.__pelagic
      return {
        cold: water.ice.amount,
        energy: water.energy,
        locked: water.ice.mask.filter((x) => x > 0.99).length,
      }
    })
    console.log('After freeze', observation)
    if (observation.cold !== 1 || observation.energy > 0.08) throw new Error('Surface did not freeze')
    await page.mouse.click(width * 0.487, height * 0.343)
    await advance(19)
    await snap('ice-crack')
    if (has('thaw')) {
      await page.keyboard.press('f')
      await advance(68)
      await snap('thaw')
      await advance(120)
      await snap('thawed')
    }
  }
  if (has('inspect')) {
    await page.mouse.move(width * 0.51, height * 0.54)
    await page.mouse.wheel(0, -270)
    await page.waitForFunction(() => window.__pelagic.motion.zoomTarget > 1.1)
    await advance(35)
    await snap('closer')
    await page.mouse.move(width * 0.37, height * 0.71)
    console.log('Wheel target', await page.evaluate(() => window.__pelagic.motion.zoomTarget))
    await page.mouse.wheel(0, -930)
    await page.waitForFunction(() => window.__pelagic.motion.zoomTarget > 2)
    await advance(36)
    // The test clock advances the sea, but the header uses a CSS transition.
    await page.waitForFunction(
      () => getComputedStyle(document.querySelector('header')).visibility === 'hidden',
    )
    await snap('detail')
    console.log('Close view', await page.evaluate(() => window.__pelagic.motion.zoom))
    await page.keyboard.press('Escape')
    await advance(67)
    await snap('wide')
  }
  if (has('action')) {
    await page.mouse.move(width * 0.5, height * 0.52)
    await page.mouse.down()
    await page.mouse.move(width * 0.5 + height * 0.19, height * 0.36)
    await advance(22)
    await snap('tilt')
    await page.mouse.up()
    await advance(16)
    await snap('release')
    await page.keyboard.press('Space')
    await advance(33)
    await snap('storm')
    await advance(250)
    await snap('settle')
  }
  if (has('sequence')) {
    const frames = (opt('sequence-frames') || '0,8,17,26,34,41,49,60,74,90,117,166,224')
      .split(',')
      .map(Number)
    const type = opt('motion') || 'shake'
    let then = 0
    const values = []
    if (type === 'hand') {
      await page.mouse.move(width * 0.5, height * 0.56)
      await page.mouse.down()
    } else if (type === 'drag') {
      await page.mouse.move(width * 0.5, height * 0.55)
      await page.mouse.down()
      await page.mouse.move(width * 0.76, height * 0.79)
    } else if (type === 'tap') {
      await page.mouse.click(width * Number(opt('x') || 0.52), height * Number(opt('y') || 0.37))
    } else if (type === 'touch') {
      const cdp = await page.context().newCDPSession(page)
      for (const [type, x, y] of [
        ['touchStart', width * 0.42, height * 0.52],
        ['touchMove', width * 0.81, height * 0.38],
      ]) {
        await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y, id: 1 }] })
      }
    } else if (type !== 'swim') await page.keyboard.press('Space')
    for (const frame of frames) {
      if (type === 'hand') {
        while (then < frame) {
          if (then === 65) await page.mouse.up()
          if (then < 65)
            await page.mouse.move(
              width * 0.5 + Math.min(width, height) * 0.345 * Math.sin(then * 0.245),
              height * 0.56 + Math.min(width, height) * 0.18 * Math.cos(then * 0.175),
            )
          await advance(1)
          then++
        }
      } else if (frame > then) await advance(frame - then)
      if (frame >= 80 && then < 80 && type === 'drag') await page.mouse.up()
      then = frame
      await snap(type + '-' + String(frame).padStart(3, '0'))
      const state = await page.evaluate(() => {
        const { water: w, motion: m, engine: e } = window.__pelagic
        const fixed = (n) => +n.toFixed(3)
        return {
          min: fixed(Math.min(...w.h)),
          max: fixed(Math.max(...w.h)),
          energy: fixed(w.energy),
          pitch: fixed(m.pitch),
          roll: fixed(m.roll),
          foam: fixed((100 * w.foam.reduce((n, f) => n + Number(f > 0.45), 0)) / w.foam.length),
          ice: fixed(w.ice.amount),
          floes: e.floes.visible,
          sediment: e.sediment.pulses.filter((s) => e.sediment.now - s.z < 8.5).length,
          count: e.bubbles.traits.filter((f, i) => i % 4 === 0 && f > 0).length,
          mean: fixed(w.h.reduce((a, b) => a + b) / w.h.length),
        }
      })
      values.push({ frame, ...state })
    }
    if (
      type === 'shake' &&
      !values.some((v) => v.energy > 0.25 || Math.abs(v.pitch) + Math.abs(v.roll) > 0.1)
    )
      throw new Error('Shake did not start')
    if (has('night') && !(await page.evaluate(() => window.__pelagic.motion.dark)))
      throw new Error('Night did not stay selected')
    console.table(values)
    await writeFile(path.join(out, 'motion.json'), JSON.stringify(values, null, 2) + '\n')
  }
  if (has('freezing')) {
    await page.keyboard.press('f')
    await advance(99)
    const phase = await page.evaluate(() => window.__pelagic.water.ice.amount)
    if (phase < 0.44 || phase > 0.48) throw new Error('Expected the middle of the freeze')
    await snap('crystallizing')
    const frozen = await page.evaluate(profile)
    console.log('Freezing probe', frozen.isolated_total)
    await writeFile(path.join(out, 'freezing.json'), JSON.stringify(frozen, null, 2) + '\n')
  }
  if (has('probe-impact')) {
    if (has('ice')) {
      const status = await page.evaluate(() => window.__pelagic.water.ice.amount)
      if (!status) {
        await page.keyboard.press('f')
        await advance(228)
      }
    }
    await page.keyboard.press('Space')
    await advance(30)
    const impact = await page.evaluate(profile)
    console.log('Impact probe', impact.isolated_total)
    await writeFile(path.join(out, 'impact.json'), JSON.stringify(impact, null, 2) + '\n')
  }
  if (has('profile') && !has('probe-impact')) {
    const stats = await page.evaluate(profile)
    console.log(stats)
    await writeFile(path.join(out, 'profile.json'), JSON.stringify(stats, null, 2) + '\n')
  }
  if (has('time')) {
    await load(false)
    if (has('night')) {
      await page.keyboard.press('n')
      // Measure the settled moonlight path, including every plankton pass.
      await page.waitForFunction(() => window.__pelagic.motion.night > 0.996)
    }
    if (has('ice')) {
      await page.keyboard.press('f')
      await page.evaluate(() => window.__pelagic.advance(235))
      const warm = await page.evaluate(() => window.__pelagic.frames)
      await page.waitForFunction((f) => window.__pelagic.frames > f + 12, warm)
    }
    await page.waitForFunction(() => window.__pelagic.frames > 35)
    const before = await page.evaluate(
      ({ active, freezing }) => {
        const { water, motion, reset } = window.__pelagic
        const start = { cold: water.ice.amount, night: motion.night }
        reset()
        if (freezing) motion.toggleIce()
        else if (active) motion.shake()
        return start
      },
      { active: has('active'), freezing: has('freezing') },
    )
    const count = Number(opt('count')) || 125
    await page.waitForFunction((count) => window.__pelagic.samples.length >= count, count, { timeout: 20000 })
    const t = await page.evaluate((count) => {
      const { samples, engine: e, water, motion } = window.__pelagic
      const s = samples.slice(0, count)
      const sorted = [...s].sort((a, b) => a - b)
      const ms = (n) => +n.toFixed(2)
      const avg = s.reduce((a, b) => a + b) / s.length
      return {
        samples: s.length,
        mean: ms(avg),
        median: ms(sorted[Math.floor(0.5 * s.length)]),
        p95: ms(sorted[Math.floor(0.95 * s.length)]),
        fps: ms(1e3 / avg),
        longest: ms(sorted.at(-1)),
        ratio: e.ratio,
        draw: e.renderer.info.render,
        after: {
          cold: water.ice.amount,
          night: motion.night,
          floes: e.floes.visible,
          age: water.ice.sinceBreak,
        },
      }
    }, count)
    if (has('sound')) {
      t.audio = await page.evaluate(() => {
        const { sound } = window.__pelagic
        return { playing: sound.playing, state: sound.context.state, seconds: sound.context.currentTime }
      })
      if (!t.audio.playing || t.audio.state !== 'running' || t.audio.seconds < count / 70)
        throw new Error('Audio clock stopped during timing')
    }
    t.before = before
    if (has('freezing') && (before.cold !== 0 || t.after.cold <= 0 || (count >= 240 && t.after.cold !== 1)))
      throw new Error('Freeze timing did not cover the expected phase')
    if (has('night') && t.after.night < 0.99) throw new Error('Moonlight disengaged during timing')
    if (has('ice') && has('active') && (before.cold !== 1 || t.after.cold !== 0))
      throw new Error('Ice was not broken during timing')
    console.log(t)
    await writeFile(path.join(out, 'timing.json'), JSON.stringify(t, null, 2) + '\n')
  }
  if (has('verify')) {
    const checks = await verify({ page, load, advance, snap, width, height })
    await writeFile(path.join(out, 'checks.json'), JSON.stringify(checks, null, 2) + '\n')
  }
  if (errors.length) throw new Error(errors.length + ' console, request or page errors')
} finally {
  await browser?.close()
  await server.close()
}
