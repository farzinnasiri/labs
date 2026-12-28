import assert from 'node:assert/strict'
import path from 'node:path'

// Simulate the missing optional extensions on the same installed GPU.
// This is an exercise of the fallback, not a physical low-end device test.
export async function recovery(page,folder) {
  const clean = ()=>page.evaluate(()=>window.rings.stats().glError===0)
  const wait = ms=>page.waitForTimeout(ms)
  await page.setViewportSize({width:980,height:615})
  await page.addInitScript(()=>{
    const original = WebGL2RenderingContext.prototype.getExtension
    WebGL2RenderingContext.prototype.getExtension=function(name) {
      if (['EXT_color_buffer_float','KHR_parallel_shader_compile'].includes(name)) return null
      return original.call(this,name)
    }
  })
  await page.goto('http://127.0.0.1:5201/?inspect&site=bridge&scale=.86',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.rings?.details())
  const state = await page.evaluate(()=>{
    const {width,height,half}=window.rings.stats()
    return {width,height,half,site:window.rings.state.site.id}
  })
  assert.deepEqual(state,{width:843,height:529,half:false,site:'bridge'})
  await page.keyboard.press('h')
  await wait(480)
  await page.screenshot({path:path.join(folder,'fallback-bridge.jpg'),scale:'css',quality:94})
  assert.ok(await clean())
  console.log('ok Eight-bit sky, synchronous link and lower internal scale at the overpass')
  const lost = await page.evaluate(()=>{
    const gl=document.querySelector('#sky').getContext('webgl2')
    const lose=gl.getExtension('WEBGL_lose_context')
    if(!lose) return false
    window.priorInspector = window.rings
    lose.loseContext()
    setTimeout(()=>lose.restoreContext(),265)
    return true
  })
  if (lost) {
    await page.waitForFunction(()=>window.rings!==window.priorInspector && window.rings.details(),null,{timeout:5000})
    await wait(130)
    assert.equal(await page.evaluate(()=>window.rings.state.site.id),'bridge')
    assert.ok(await clean())
    console.log('ok Overpass textures and shader restored after context loss')
  }
  await page.keyboard.press('3')
  await page.waitForFunction(()=>window.rings.state.site.id==='harbour')
  await wait(590)
  await page.screenshot({path:path.join(folder,'fallback-lake.jpg'),scale:'css',quality:94})
  assert.ok(await clean())
  console.log('ok Eight-bit sky with water reflections after a change of scene')
  // Chrome's headless surface stays visible when another tab opens. Drive
  // the visibility event and its documented hidden flag on this page so
  // that the test only checks whether the renderer responds correctly.
  const markers = await page.evaluate(async ()=>{
    const wait = ms=>new Promise(r=>setTimeout(r,ms))
    const api=window.rings
    api.play(true)
    await wait(90)
    const start=api.state.hour
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
    api.reset()
    await wait(275)
    const frozen=api.state.hour
    const suspendedFrames=api.stats().frameTimes.length
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
    await wait(190)
    const resumed=api.state.hour
    api.play(false)
    return {start,frozen,suspendedFrames,resumed}
  })
  assert.equal(markers.start,markers.frozen)
  assert.equal(markers.suspendedFrames,0)
  assert.ok(markers.resumed>markers.frozen && markers.resumed-markers.frozen<.24)
  console.log('ok Simulated visibility change stops frame submission and local time, then resumes')
}
