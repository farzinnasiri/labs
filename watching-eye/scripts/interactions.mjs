import { strict as assert } from 'node:assert'

export async function interactions(page, output) {
  const shot = name=>page.screenshot({path:output+'/'+name+'.png',scale:'css'})
  const gesture = await page.context().newCDPSession(page)
  const touch = (type,points=[])=>gesture.send('Input.dispatchTouchEvent',{
    type,touchPoints:points.map(([x,y],id)=>({x,y,id})),
  })
  const held=()=>page.evaluate(()=>study.eye.held)
  await page.setViewportSize({width:390,height:844})
  await page.waitForTimeout(100)
  await touch('touchStart',[[132,423]])
  await touch('touchMove',[[297,514]])
  await page.waitForTimeout(297)
  assert.equal(await held(),false)
  assert.ok(await page.evaluate(()=>study.eye.look[0]>.147))
  await touch('touchEnd')
  await touch('touchStart',[[190,397]])
  await page.waitForTimeout(321)
  assert.equal(await held(),true)
  await page.waitForFunction(()=>study.eye.upper<.01 && study.eye.pupil<.194)
  await shot('phone-light')
  await touch('touchCancel')
  assert.equal(await held(),false)
  await touch('touchStart',[[126,439],[230,439]])
  await touch('touchMove',[[82,439],[285,439]])
  await page.waitForTimeout(336)
  assert.equal(await held(),false)
  assert.ok(await page.evaluate(()=>study.eye.zoom>1.69))
  await touch('touchEnd')
  await shot('phone-pinch')
  await gesture.detach()
  await page.setViewportSize({width:1440,height:900})
  await page.keyboard.press('Escape')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('ArrowRight')
  await page.keyboard.down('Space')
  await page.waitForTimeout(287)
  assert.ok(await page.evaluate(()=>study.eye.held && study.eye.look[0]>.09))
  await page.keyboard.up('Space')
  assert.equal(await held(),false)
  await page.keyboard.press('=')
  assert.ok(await page.evaluate(()=>study.eye.zoomTo>1.2))
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(()=>study.eye.zoomTo),1)

  // Simulate the document signal. Headless CDP pages can all remain
  // visible, even when a different tab is brought to the front.
  const atHide=await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
    return study.eye.time
  })
  await page.waitForTimeout(182)
  assert.equal(await page.evaluate(()=>study.eye.time),atHide)
  await page.evaluate(()=>{
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.waitForFunction(t=>study.eye.time>t+.1,atHide)
  const loss=await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    window.simulateLoss=gl.getExtension('WEBGL_lose_context')
    if (!window.simulateLoss) return false
    window.simulateLoss.loseContext()
    return true
  })
  if (loss) {
    await page.waitForFunction(()=>!study.ready)
    await page.waitForTimeout(260)
    await shot('fallback')
    await page.evaluate(()=>simulateLoss.restoreContext())
    await page.waitForFunction(()=>study.ready)
    await page.waitForTimeout(500)
    await shot('restored')
    assert.ok(await page.evaluate(()=>document.querySelector('#status').hidden))
  }
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.waitForFunction(()=>study.eye.reduced)
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.waitForFunction(()=>!study.eye.reduced)
  return {touch:true,keyboard:true,syntheticHide:true,contextRestored:loss,reducedMotion:true}
}

// Observe the first live frames on the navigation clock rather than
// estimating the length of the entrance from asset sizes.
export function observeArrival() {
  const opening=window.opening={emptyStatus:false}
  function sample() {
    const status=document.querySelector('#status')
    if (status && !status.textContent && status.getBoundingClientRect().height>0) opening.emptyStatus=true
    const now=Math.round(performance.now())
    if (window.study?.ready) {
      const alpha=Number(getComputedStyle(document.querySelector('#eye')).opacity)
      if(!opening.ready) opening.ready=now
      if(!opening.visible && alpha>=.5) opening.visible=now
      if(!opening.opaque && alpha>=.998) opening.opaque=now
      if(!opening.contact && Math.abs(study.eye.look[0])<.026) opening.contact=now
    }
    if (!opening.opaque || !opening.contact) requestAnimationFrame(sample)
  }
  requestAnimationFrame(sample)
}

export async function inspectArrival(page,output) {
  await page.waitForFunction(()=>opening.opaque && opening.contact)
  const result=await page.evaluate(()=>opening)
  assert.equal(result.emptyStatus,false)
  await page.mouse.move(700,539)
  for(const [button,tip] of [['#mic','#mic-privacy'],['#camera','#privacy']]) {
    await page.locator(button).hover()
    await page.waitForFunction(sel=>Number(getComputedStyle(document.querySelector(sel)).opacity)>.9,tip)
    await page.waitForFunction(()=>study.eye.upper<.01)
    await page.screenshot({path:output+'/'+button.slice(1)+'-tip.png',scale:'css'})
  }
  assert.ok(await page.evaluate(()=>study.camera==='off' && study.mic==='off'))
  return result
}
