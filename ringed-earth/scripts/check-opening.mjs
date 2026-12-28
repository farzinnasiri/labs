import assert from 'node:assert/strict'
import path from 'node:path'

export async function opening(page,folder) {
  const url = 'http://127.0.0.1:5201/'
  const shot = name=>page.screenshot({path:path.join(folder,name+'.jpg'),quality:94,scale:'css'})
  const readClock = ()=>page.locator('#time').textContent()
  const ready = ()=>page.waitForFunction(()=>document.querySelector('#city')?.textContent==='Johannesburg',null,{timeout:10000})
  await page.addInitScript(()=>{
    if (location.search) return
    const clear = CanvasRenderingContext2D.prototype.clearRect
    window.dialDraws = 0
    CanvasRenderingContext2D.prototype.clearRect = function(...args) {
      if (this.canvas.id==='dial') window.dialDraws++
      return clear.apply(this,args)
    }
    const observer = new MutationObserver(()=>{
      if (!document.querySelector('#city')?.textContent) return
      observer.disconnect()
      requestAnimationFrame(()=>performance.mark('after-first-draw'))
    })
    observer.observe(document,{subtree:true,childList:true})
  })
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await ready()
  await page.waitForTimeout(125)
  assert.equal(await page.evaluate(()=>typeof window.rings),'undefined')
  const quiet = ()=>page.locator('#interface').evaluate(el=>+getComputedStyle(el).opacity===0)
  assert.ok(await quiet(),'The first frame must be free of controls')
  const minute = value=>value.split(':').reduce((n,x)=>60*n+Number(x),0)
  const firstTime = minute(await readClock())
  await shot('opening-0')
  for (let i=1;i<=3;i++) {
    await page.waitForTimeout(520)
    await shot('opening-'+i)
  }
  assert.ok(await quiet())
  assert.ok(minute(await readClock())>firstTime,'The sunset should already be moving')
  const metrics = await page.evaluate(()=>{
    const resources = performance.getEntriesByType('resource')
    return {
      afterFirstDrawMs:Math.round(performance.getEntriesByName('after-first-draw')[0].startTime),
      assetBytes:resources.reduce((sum,r)=>sum+r.encodedBodySize,0),
      urls:resources.map(r=>r.name),
    }
  })
  assert.ok(metrics.urls.every(name=>name.startsWith(url)))
  console.log('Initial load on localhost',metrics)
  // Interrupt the opening on the first drag. Capture event-to-clock time
  // with the next scene draw, separately from screenshot transfer.
  const {width,height} = page.viewportSize()
  const across = (x,steps=1)=>page.mouse.move(x*width/1440,height*.245,{steps})
  await across(250)
  await page.mouse.down()
  const from = minute(await readClock())
  await page.evaluate(()=>{
    document.querySelector('#sky').addEventListener('pointermove',()=>{
      const start = performance.now()
      const change = new MutationObserver(()=>{
        change.disconnect()
        window.firstDragMs=performance.now()-start
      })
      change.observe(document.querySelector('#time'),{childList:true})
    },{once:true})
  })
  await across(294)
  await page.waitForFunction(()=>Number.isFinite(window.firstDragMs),null,{timeout:1500})
  assert.ok(Math.abs(minute(await readClock())-from-11)<=1)
  await across(810,49)
  await page.mouse.up()
  await page.waitForTimeout(160)
  const end=minute(await readClock())
  assert.ok(Math.abs(end-from-140)<=1)
  await page.waitForTimeout(210)
  assert.equal(minute(await readClock()),end,'Opening must not restart after the first drag')
  console.log('Initial drag to clock update after draw (ms)',await page.evaluate(()=>window.firstDragMs))
  await shot('first-drag')
  await page.keyboard.press('Space')
  await page.waitForTimeout(2470)
  assert.ok(await page.locator('#interface').evaluate(el=>el.classList.contains('idle') && +getComputedStyle(el).opacity===0))
  const countDial = ()=>page.evaluate(()=>window.dialDraws)
  const idleDraws = await countDial()
  const idleTime = await readClock()
  assert.ok(idleDraws>3)
  await page.waitForTimeout(235)
  assert.equal(await countDial(),idleDraws,'Invisible dial was redrawn')
  assert.notEqual(await readClock(),idleTime)
  await shot('playing-idle')
  await across(110)
  await page.waitForTimeout(410)
  assert.ok(await page.locator('#interface').evaluate(el=>+getComputedStyle(el).opacity===1))
  assert.notEqual(minute(await readClock()),end)
  assert.ok(await countDial()>idleDraws)
  console.log('The hidden dial stops painting while the clock advances and resumes on hover')
  await page.keyboard.press('Space')
  await page.keyboard.press('h')
  await page.waitForTimeout(430)
  await shot('tapped')
  await page.keyboard.press('Escape')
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
  assert.equal(await readClock(),'19:06')
  await shot('reduced')
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(120)
  assert.equal(await readClock(),'19:21')
  const after = await count()
  assert.ok(after>before)
  await page.waitForTimeout(160)
  assert.equal(await count(),after)
  console.log('Reduced motion at rest has no repeated draws, keyboard seek updates the scene')
  await page.emulateMedia({reducedMotion:'no-preference'})
}
