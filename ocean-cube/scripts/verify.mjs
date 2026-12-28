import assert from 'node:assert/strict'

// Input checks use the real browser event path. Simulation steps are controlled
// only to make the instants sampled before and after each gesture reproducible.
export async function verify({ page, load, advance, snap, width, height }) {
  await load(true)
  const state = () =>
    page.evaluate(() => {
      const { motion: m, water: w, engine: e } = window.__pelagic
      return {
        grab: !!m.drag,
        keys: m.keys.size,
        roll: m.roll,
        pitch: m.pitch,
        energy: w.energy,
        night: m.night,
        cold: w.ice.amount,
        hits: w.ice.hits,
        fragments: e.floes.visible,
        dark: m.dark,
        mean: w.h.reduce((a, b) => a + b) / w.h.length,
        apex: Math.max(...w.h),
        ratio: e.ratio,
        air: e.bubbles.traits.filter((f, i) => i % 4 === 0 && f > 0).length,
        error: e.renderer.getContext().getError(),
      }
    })
  const pixels = () =>
    page.evaluate(() => {
      const e = window.__pelagic.engine,
        r = e.renderer,
        g = r.getContext()
      const pixels = new Float32Array(16 * 16 * 4)
      r.setRenderTarget(e.image)
      g.readPixels(
        Math.floor(e.image.width / 2) - 8,
        Math.floor(e.image.height / 2) - 8,
        16,
        16,
        g.RGBA,
        g.FLOAT,
        pixels,
      )
      r.setRenderTarget(null)
      let luminance = 0
      for (let i = 0; i < pixels.length; i += 4)
        luminance += 0.3 * pixels[i] + 0.6 * pixels[i + 1] + 0.1 * pixels[i + 2]
      return { clear: r.getClearAlpha(), luminance: luminance / 256 }
    })
  const baseline = await state()
  const lit = await pixels()
  assert.ok(lit.luminance > 0.095 && lit.clear === 0)
  await page.mouse.click(width * 0.51, height * 0.57)
  await advance(7)
  const tap = await state()
  assert.ok(tap.air > baseline.air && tap.energy > 0.07)
  await page.keyboard.down('ArrowLeft')
  await advance(31)
  assert.ok((await state()).roll > 0.1)
  await page.keyboard.up('ArrowLeft')
  await page.mouse.move(width * 0.5, height * 0.5)
  await page.mouse.down()
  await page.mouse.move(width * 0.5 + height * 0.31, height * 0.29)
  await advance(69)
  const tilt = await state()
  assert.ok(tilt.grab && tilt.apex > 0.25 && Math.abs(tilt.mean) < 1e-6)
  await page.mouse.up()
  await advance(365)
  const released = await state()
  assert.ok(!released.grab && Math.abs(released.pitch) < 0.002 && released.energy < 0.07)
  await page.getByRole('button', { name: 'Moonlight' }).click()
  await advance(84)
  assert.ok((await state()).night > 0.9)
  await page.keyboard.press('Space')
  await advance(29)
  const active = await state()
  assert.ok(active.energy > 0.25 && active.dark)
  await page.keyboard.press('n')
  await advance(100)
  assert.ok((await state()).night < 0.03)
  await page.getByRole('button', { name: 'Shake the cube' }).click()
  await advance(21)
  assert.ok((await state()).energy > 0.25)
  await advance(330)
  console.log('Mouse, light and shake buttons, keyboard, release, tap and volume OK')
  await page.getByRole('button', { name: 'Freeze the surface' }).click()
  await advance(230)
  const frozen = await state()
  assert.equal(frozen.cold, 1)
  await page.keyboard.down('ArrowLeft')
  await advance(26)
  const rigid = await state()
  assert.ok(Math.abs(rigid.roll) > 0.1 && rigid.energy < 0.001)
  await page.keyboard.up('ArrowLeft')
  await advance(75)
  for (const [i, x] of [0.49, 0.46, 0.54].entries()) {
    await page.mouse.click(width * x, height * 0.31)
    await advance(9)
    const current = await state()
    assert.equal(current.hits, (i + 1) % 3)
    if (i === 2) assert.ok(current.fragments && current.cold === 0)
  }
  await snap('broken')
  await advance(353)
  const melted = await state()
  assert.equal(melted.fragments, false)
  await page.keyboard.press('f')
  await advance(86)
  const partial = await state()
  assert.ok(partial.cold > 0.3 && partial.cold < 0.5)
  await page.keyboard.press('f')
  await advance(79)
  assert.equal((await state()).cold, 0)
  await page.keyboard.press('h')
  assert.ok(await page.evaluate(() => document.body.classList.contains('clean')))
  await page.keyboard.press('h')
  assert.ok(await page.evaluate(() => !document.body.classList.contains('clean')))
  console.log('Freeze, rigid tilt, three taps, melt, partial thaw and control visibility OK')

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 3 })
  await page.mouse.move(2, 2)
  await page.setViewportSize({ width: 393, height: 852 })
  await page.waitForFunction(() => window.__pelagic.motion.unit === 393)
  await advance(16)
  await snap('portrait')
  const touch = async (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x == null ? [] : [{ x, y, id: 2 }] })
  await touch('touchStart', 214, 439)
  await touch('touchMove', 82, 361)
  await advance(31)
  const held = await state()
  assert.ok(held.grab && Math.abs(held.roll) > 0.21)
  await snap('portrait-hold')
  await touch('touchCancel')
  await advance(8)
  assert.equal((await state()).grab, false)
  const fingers = (type, spread) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: spread
        ? [
            { x: 196 - spread, y: 422, id: 13 },
            { x: 196 + spread, y: 422, id: 17 },
          ]
        : [],
    })
  await fingers('touchStart', 53)
  await fingers('touchMove', 103)
  await page.waitForFunction(() => window.__pelagic.motion.zoomTarget > 1.47)
  await advance(30)
  await snap('portrait-inspect')
  await fingers('touchEnd', 0)
  await page.keyboard.press('Escape')
  await advance(71)
  assert.equal(await page.evaluate(() => window.__pelagic.motion.zoom), 1)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false })
  await page.setViewportSize({ width: 852, height: 393 })
  await page.waitForFunction(() => window.__pelagic.motion.camera.aspect > 2)
  await advance(60)
  await snap('landscape')
  await page.setViewportSize({ width, height })
  await page.waitForFunction(
    (w) =>
      window.innerWidth === w &&
      Math.abs(window.__pelagic.motion.camera.aspect - innerWidth / innerHeight) < 0.001,
    width,
  )
  await advance(17)
  assert.equal((await state()).error, 0)
  console.log('Touch, pointer cancellation and two viewport changes OK')

  const bounds = await page.evaluate(() => {
    const { motion: m } = window.__pelagic
    const saved = m.water
    const reports = []
    m.water = { update() {} }
    for (const [w, h] of [
      [1440, 900],
      [393, 852],
      [768, 768],
    ]) {
      m.resize(w, h)
      const cam = m.camera
      let xMax = 0,
        yMax = 0,
        nearest = 1,
        farthest = -1
      const q = cam.position.clone()
      for (let j = 0; j < 20; j++) {
        m.drag = { x: 0.53 * Math.cos(j * 0.31416), y: 0.53 * Math.sin(j * 0.31416), dist: 120 }
        for (let i = 0; i < 32; i++) {
          m.update(1 / 60, i / 60 + j * 0.5)
          for (const x of [-1, 1])
            for (const y of [-1, 1])
              for (const z of [-1, 1]) {
                q.set(x, y, z).project(cam)
                xMax = Math.max(xMax, Math.abs(q.x))
                yMax = Math.max(yMax, Math.abs(q.y))
                nearest = Math.min(nearest, q.z)
                farthest = Math.max(farthest, q.z)
              }
        }
      }
      reports.push({ w, h, xMax, yMax, nearest, farthest })
      m.drag = null
      for (let i = 0; i < 180; i++) m.update(1 / 60, i / 60)
    }
    m.water = saved
    m.resize(innerWidth, innerHeight)
    return reports
  })
  console.table(bounds)

  await page.evaluate(() => {
    const { renderer: r } = window.__pelagic.engine
    if (!r.getContext().getExtension('WEBGL_lose_context')) throw new Error('Missing context test extension')
    r.forceContextLoss()
  })
  await page.waitForFunction(() => !document.querySelector('#notice').hidden)
  await page.evaluate(() => window.__pelagic.engine.renderer.forceContextRestore())
  await page.waitForFunction(() => document.querySelector('#notice').hidden)
  await advance(55)
  await snap('restored')
  assert.equal((await state()).error, 0)
  const restored = await pixels()
  console.log('Frame center and clear alpha', { lit, restored })
  assert.ok(restored.clear === 0 && restored.luminance > 0.095)
  console.log('Context restored with visible reef and no GL errors')
  for (const item of bounds)
    assert.ok(
      item.xMax <= 1 && item.yMax <= 1 && item.nearest >= -1 && item.farthest <= 1,
      'A tilted corner escaped ' + item.w + 'x' + item.h,
    )
  // Keep the browser clock running while dispatching visibility events.
  // This isolates the app's pause handler from Chrome's own tab throttling.
  await load(false)
  await page.waitForFunction(() => window.__pelagic.frames > 5)
  const visibility = await page.evaluate(async () => {
    const waitFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))
    const o = window.__pelagic
    const hide = (hidden) => {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    }
    const before = o.frames
    hide(true)
    for (let i = 0; i < 6; i++) await waitFrame()
    const paused = o.frames
    hide(false)
    for (let i = 0; i < 4; i++) await waitFrame()
    delete document.hidden
    return { before, paused, resumed: o.frames }
  })
  assert.equal(visibility.before, visibility.paused)
  assert.ok(visibility.resumed > visibility.paused)
  console.log('Visibility change stops and restarts the simulation', visibility)

  // Also exercise the normal entry point with no diagnostics or stepping.
  await page.goto('http://127.0.0.1:5203/', { waitUntil: 'load' })
  await page.waitForFunction(() => document.querySelector('#ocean').width > 300)
  const live = await page.evaluate(async () => {
    for (let i = 0; i < 16; i++) await new Promise((resolve) => requestAnimationFrame(resolve))
    const canvas = document.querySelector('#ocean')
    return {
      debug: typeof window.__pelagic?.advance === 'function',
      ready: document.querySelector('#notice').hidden,
      width: canvas.width,
      height: canvas.height,
      error: canvas.getContext('webgl2').getError(),
    }
  })
  assert.ok(live.ready && !live.debug && live.error === 0, JSON.stringify(live))
  await snap('live')
  await page.keyboard.press('n')
  assert.equal(await page.locator('#eclipse').getAttribute('aria-pressed'), 'true')
  await page.keyboard.press('Space')
  console.log('Standard entry point and key handling OK', live)
  // A device with no floating-point color attachment should explain the
  // limitation instead of displaying a black frame with live controls.
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype
    const get = proto.getExtension
    proto.getExtension = function (name) {
      if (name === 'EXT_color_buffer_float' || name === 'EXT_color_buffer_half_float') return null
      return get.call(this, name)
    }
  })
  await page.goto('http://127.0.0.1:5203/', { waitUntil: 'load' })
  await page.waitForFunction(() => document.body.classList.contains('unsupported'))
  const limited = await page.evaluate(() => ({
    message: document.getElementById('notice').textContent,
    controls: getComputedStyle(document.querySelector('nav')).display,
  }))
  assert.match(limited.message, /graphics device/)
  assert.equal(limited.controls, 'none')
  console.log('Missing color target handled')
  return {
    frozen,
    rigid,
    melted,
    partial,
    baseline,
    tap,
    tilt,
    released,
    active,
    held,
    bounds,
    lit,
    restored,
    visibility,
    live,
    limited,
  }
}
