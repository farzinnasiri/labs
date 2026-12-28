import assert from 'node:assert/strict'

// Counters live only in this Playwright page. No benchmark or test endpoints
// are included in the shipped app.
export async function instrument(page, fixedPoint, limited) {
  await page.addInitScript(([noFloat, lowLimit]) => {
    const probe = window.lakeTest = { draws: 0, events: [] }
    const p = WebGL2RenderingContext.prototype
    const draw = p.drawArrays
    p.drawArrays = function(...args) {
      probe.draws++
      return draw.apply(this, args)
    }
    if (lowLimit) {
      const get = p.getParameter
      p.getParameter = function(which) {
        if (which===this.MAX_TEXTURE_SIZE || which===this.MAX_RENDERBUFFER_SIZE) return 2048
        return get.call(this,which)
      }
    }
    if (noFloat) {
      const extension = p.getExtension
      p.getExtension = function(name) {
        return name === 'EXT_color_buffer_float' ? null : extension.call(this, name)
      }
    }
    document.addEventListener('visibilitychange', () => {
      probe.events.push({ hidden: document.hidden, draws: probe.draws })
    })
  }, [fixedPoint,limited])
}

export async function lifecycle(page, shot) {
  const snapshot = () => page.evaluate(() => {
    const canvas = document.querySelector('canvas')
    const gl = canvas.getContext('webgl2')
    const program = gl.getParameter(gl.CURRENT_PROGRAM)
    const value = name => gl.getUniform(program, gl.getUniformLocation(program, name))
    return {
      canvas: [canvas.width, canvas.height], screen: [innerWidth, innerHeight],
      sun: Array.from(value('sun')), pressure: value('held'), time: value('time'),
      draws: window.lakeTest.draws, events: window.lakeTest.events, error: gl.getError()
    }
  })
  const settle = () => page.evaluate(() => new Promise(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const near = (a,b) => assert.ok(Math.abs(a-b) < .003, a+' differs from '+b)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await settle()
  const original = await snapshot()
  await page.waitForTimeout(140)
  assert.equal((await snapshot()).draws, original.draws, 'reduced motion should stop idle draws')
  await page.keyboard.press('Shift+ArrowDown')
  await settle()
  near((await snapshot()).sun[1], original.sun[1]+.065)
  await page.keyboard.press('Home')
  await settle()
  near((await snapshot()).sun[1], original.sun[1])
  console.log('Keyboard and reduced motion passed')

  for (const [width, height] of [[908,450], [390,844], [702,702], [1572,484], [844,390]]) {
    await page.setViewportSize({ width, height })
    await settle()
    const spec = await snapshot()
    near(spec.canvas[0]/spec.canvas[1],width/height)
    assert.equal(spec.error,0)
    if (width===390 || width===1572) await shot('resize-'+width)
  }
  console.log('Portrait, landscape, square and ultrawide resizing passed')

  const client = await page.context().newCDPSession(page)
  const touch = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints })
  const first = { id: 1, x: 360, y: 306 }, second = { id: 2, x: 117, y: 58 }
  await touch('touchStart', [first])
  await touch('touchStart', [first, second])
  await settle()
  const start = await snapshot()
  near(start.sun[0], first.x/844)
  near(start.sun[1], first.y/390)
  assert.equal(start.pressure, 1)
  await touch('touchCancel', [])
  await settle()
  assert.equal((await snapshot()).pressure,0)
  await page.touchscreen.tap(244,63)
  await settle()
  near((await snapshot()).sun[1],63/390)
  console.log('Primary finger, multitouch rejection, cancellation and pickup passed')

  await page.setViewportSize({width:980,height:612})
  await settle()
  const before = await snapshot()
  await page.evaluate(() => {
    window.lakeTest.loss = document.querySelector('canvas').getContext('webgl2').getExtension('WEBGL_lose_context')
    window.lakeTest.loss.loseContext()
  })
  await page.waitForFunction(() => !document.querySelector('canvas[data-ready]'))
  await page.waitForTimeout(140)
  await page.evaluate(() => window.lakeTest.loss.restoreContext())
  await page.waitForFunction(() => !!document.querySelector('canvas[data-detail]'))
  await settle()
  const after = await snapshot()
  assert.equal(after.error,0)
  assert.ok(after.draws > before.draws)
  near(after.sun[0],before.sun[0])
  near(after.sun[1],before.sun[1])
  await shot('after-restore')
  console.log('WebGL loss, resource reconstruction and position retention passed')

  await page.emulateMedia({reducedMotion:'no-preference'})
  await settle()
  // Check the actual final-pass uniforms after a planted drop, a throw and
  // a catch. A new press must interrupt the previous release velocity.
  await page.mouse.move(284,96)
  await page.mouse.down()
  await page.mouse.move(637,232,{steps:7})
  await page.waitForTimeout(248)
  const held=await snapshot()
  near(held.sun[0],637/980)
  near(held.sun[1],232/612)
  assert.ok(held.pressure>.9)
  await page.mouse.up()
  await page.waitForTimeout(250)
  const drop=await snapshot()
  near(drop.sun[0],held.sun[0])
  assert.ok(drop.pressure<.09)
  await page.mouse.down()
  await page.mouse.move(407,232,{steps:4})
  await page.mouse.up()
  await page.waitForTimeout(182)
  const fling=await snapshot()
  assert.ok(fling.sun[0]<407/980-.025,'the freshly released Sun did not coast')
  await page.mouse.down()
  await page.mouse.move(509,480,{steps:5})
  await page.waitForTimeout(202)
  const caught=await snapshot()
  near(caught.sun[0],509/980)
  near(caught.sun[1],480/612)
  await page.mouse.up()
  console.log('Hold, drop, throw and submerged catch passed')
  const running=await snapshot()
  // Playwright forces persistent focus by default, which suppresses Chrome's
  // visibilitychange events. Release that emulation for the background test.
  await client.send('Emulation.setFocusEmulationEnabled', { enabled: false })
  const popped=page.context().waitForEvent('page')
  await page.evaluate(()=>{window.open('about:blank','_blank')})
  const other=await popped
  await other.bringToFront()
  await page.waitForTimeout(140)
  const background = await page.evaluate(()=>document.hidden)
  let mode = 'background tab'
  let windowId
  if (!background) {
    // In some headless builds each tab receives its own virtual window.
    mode='minimized headless window'
    const result=await client.send('Browser.getWindowForTarget')
    windowId=result.windowId
    await client.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'minimized'}})
    await page.waitForTimeout(164)
    if (!await page.evaluate(()=>document.hidden)) {
      mode='simulated visibility event'
      await page.evaluate(()=>{
        Object.defineProperty(document,'hidden',{value:true,configurable:true})
        document.dispatchEvent(new Event('visibilitychange'))
      })
    }
  }
  await page.waitForTimeout(184)
  await client.send('Page.setWebLifecycleState',{state:'frozen'})
  await page.waitForTimeout(207)
  await client.send('Page.setWebLifecycleState',{state:'active'})
  if (windowId!==undefined)await client.send('Browser.setWindowBounds',{windowId,bounds:{windowState:'normal'}})
  await other.close()
  await page.bringToFront()
  if(mode==='simulated visibility event'){
    await page.evaluate(()=>{
      delete document.hidden
      document.dispatchEvent(new Event('visibilitychange'))
    })
  }
  await settle()
  const resumed=await snapshot()
  assert.ok(resumed.draws>running.draws && resumed.time>running.time,'animation did not resume')
  const [hidden,visible]=resumed.events.slice(-2)
  assert.ok(hidden?.hidden && visible?.hidden===false,JSON.stringify(resumed.events))
  assert.equal(hidden.draws,visible.draws)
  console.log('Pause and resume passed via '+mode,resumed.events)
  await client.detach()
}
