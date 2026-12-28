import assert from 'node:assert/strict'
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'

// Drag the ring itself, then disturb its reflection. Capture outside the
// input benchmark, as DevTools readback can stall a frame on the GPU.
export async function water(page,folder) {
  const wait = ms=>page.waitForTimeout(ms)
  const capture = name=>page.screenshot({path:join(folder,name+'.jpg'),scale:'css',quality:94})
  const read = ()=>page.evaluate(()=>({...window.rings.state,gl:window.rings.stats().glError}))
  const {width,height} = page.viewportSize()
  await page.evaluate(()=>window.rings.setView({id:'venice',hide:false}))
  const before = await read()
  await page.mouse.move(.53*width,.655*height)
  await page.mouse.down()
  for (const [i,v] of [.58,.50,.44,.38,.32,.26,.20,.14,.08].entries()) {
    await page.mouse.move(.53*width,v*height,{steps:5})
    await wait(60)
    await capture('lift-'+i)
  }
  await page.mouse.up()
  await wait(220)
  const after = await read()
  assert.equal(after.hour,before.hour)
  assert.equal(after.pan,before.pan)
  assert.ok(Math.abs(after.latitude-6.333)<.2)
  assert.equal(after.gl,0)
  await page.evaluate(()=>window.rings.setView({id:'venice',hide:true}))
  await wait(480)
  await page.mouse.move(.525*width,.765*height)
  await page.mouse.down()
  for (const [i,v] of [.50,.48,.44,.40,.37,.31,.29,.26].entries()) {
    await page.mouse.move(v*width,.765*height,{steps:3})
    await wait(42)
    await capture('wake-'+i)
  }
  await page.mouse.up()
  await wait(150)
  assert.ok(Math.abs((await read()).hour-(before.hour-1.59))<.01)
  assert.equal((await read()).gl,0)
  await page.setViewportSize({width:390,height:844})
  await page.evaluate(()=>window.rings.setView({id:'venice',hide:false}))
  await wait(460)
  const touch = await page.context().newCDPSession(page)
  const finger = (type,y)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:y?[{x:185,y,id:0}]:[]})
  await finger('touchStart',488)
  for (let i=1;i<=12;i++) await finger('touchMove',488-15*i)
  await wait(260)
  const phone = await read()
  assert.equal(phone.hour,before.hour)
  assert.ok(Math.abs(phone.latitude-30.93)<.1)
  assert.match(await page.locator('#glimpse').textContent(),/Latitude.*30\.9° N/)
  await capture('phone-lift')
  await finger('touchEnd')
  await wait(395)
  await capture('phone-release')
  assert.equal((await read()).gl,0)
  await page.setViewportSize({width,height})
  console.log('ok Desktop vertical pull, drag through the water, touch latitude and clock isolation')
  const rows = [before,after,phone].map(({hour,latitude,pan,gl})=>({hour,latitude,pan,gl}))
  await writeFile(join(folder,'water.json'),JSON.stringify(rows,null,2)+'\n')
}
