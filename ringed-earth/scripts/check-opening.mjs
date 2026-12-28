import assert from 'node:assert/strict'
import path from 'node:path'

export async function opening(page,folder,url='http://127.0.0.1:5201/') {
  const shot = name=>page.screenshot({path:path.join(folder,name+'.jpg'),quality:94,scale:'css'})
  const readClock = ()=>page.locator('#time').textContent()
  const ready = ()=>page.waitForFunction(()=>document.querySelector('#city')?.textContent==='Venice',null,{timeout:10000})
  // Capture the actual lens uniforms on the public page, before any input.
  // This includes the first pullback, which inspection mode skips.
  await page.addInitScript(()=>{
    const gl = WebGL2RenderingContext.prototype
    const location = gl.getUniformLocation, write = gl.uniform4f
    const names = new WeakMap()
    gl.getUniformLocation = function(program,name) {
      const key = location.call(this,program,name)
      if (key) names.set(key,name)
      return key
    }
    gl.uniform4f = function(key,...values) {
      if (names.get(key)==='aim') window.yaw = Math.atan2(values[1],values[0])
      return write.call(this,key,...values)
    }
  })
  const touch = await page.context().newCDPSession(page)
  const point = (x,y)=>[{x,y,id:0}]
  const send = (type,touchPoints)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints})
  const read = ()=>page.evaluate(()=>({yaw:window.yaw,clock:document.querySelector('#time').textContent,lat:document.querySelector('#lat').value}))
  const initial = page.viewportSize()
  for (const phone of [false,true]) {
    const {width,height} = phone ? {width:390,height:844} : initial
    await page.setViewportSize({width,height})
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await ready()
    const x = width*.38, y = height*.38
    if (phone) await send('touchStart',point(x,y))
    else { await page.mouse.move(x,y); await page.mouse.down() }
    const before = await read()
    for(let i=1;i<=8;i++) {
      if (phone) await send('touchMove',point(x+i*10,y+i*7))
      else await page.mouse.move(x+i*10,y+i*7)
    }
    if (phone) await send('touchEnd',[])
    else await page.mouse.up()
    await page.waitForTimeout(140)
    const after = await read()
    assert.ok(after.yaw<before.yaw-.035)
    assert.equal(after.clock,before.clock)
    assert.equal(after.lat,before.lat)
    console.log('ok First drag changes view only',phone?'touch':'mouse',before,after)
  }
  await page.setViewportSize(initial)
  // Only instrument the next, reduced-motion navigation. Count WebGL
  // submissions independently of the application's testing interface.
  await page.addInitScript(()=>{
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const original = WebGL2RenderingContext.prototype.drawArrays
    window.draws = 0
    WebGL2RenderingContext.prototype.drawArrays = function(...args) {
      window.draws++
      return original.apply(this,args)
    }
  })
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.reload({waitUntil:'domcontentloaded'})
  await ready()
  const count = ()=>page.evaluate(()=>window.draws)
  const before = await count()
  await page.waitForTimeout(540)
  assert.ok(before>0)
  assert.equal(await count(),before,'Reduced motion still issued draw calls at rest')
  assert.equal(await readClock(),'21:06')
  await shot('reduced')
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(120)
  assert.equal(await readClock(),'21:21')
  const after = await count()
  assert.ok(after>before)
  await page.waitForTimeout(160)
  assert.equal(await count(),after)
  console.log('Reduced motion at rest has no repeated draws, keyboard seek updates the scene')
  await page.emulateMedia({reducedMotion:'no-preference'})
}
