import { strict as assert } from 'node:assert'

// Keep the simulation on its own clock to sample the fast reflexes without
// losing time to PNG encoding. Input still goes through browser events.
export async function sequence(page, shot, step) {
  const pulse = () => page.evaluate(()=>study.eye.pupil)
  await shot('01-noticed',80)
  const rest=await pulse()
  await page.mouse.move(1167,368)
  await shot('02-acquired',209)
  assert.ok(await page.evaluate(()=>study.eye.look[0]>.18))
  await page.mouse.move(690,442)
  await step(283)
  await page.mouse.down()
  await shot('03-onset',91)
  const onset=await pulse()
  await shot('04-constriction',292)
  await shot('05-illuminated',513)
  const small=await pulse()
  assert.ok(rest>.35 && onset>.35 && small<.19)
  const untilAvert=await page.evaluate(()=>(study.eye.avertAt-study.eye.time)*1000)
  await shot('06-avert',untilAvert+194)
  assert.ok(await page.evaluate(()=>study.eye.look[0]>.094))
  await shot('07-return',595)
  assert.ok(await page.evaluate(()=>Math.abs(study.eye.look[0])<.08))
  await page.mouse.up()
  await shot('08-release',316)
  const release=await pulse()
  await shot('09-dilation',1254)
  const recovery=await pulse()
  assert.ok(release<.224 && recovery>.298 && recovery<.38)
  for(let i=0;i<5;i++) await page.keyboard.press('=')
  await shot('10-approach',72)
  await shot('11-flinch',138)
  await shot('12-open',409)
  return {rest,onset,small,release,recovery}
}

// Exercise the real frame loop and backing-store transitions with browser
// wheel and pointer input. No clock stepping, screenshots or readbacks.
export async function travel(page) {
  await page.evaluate(()=>{
    const log=window.travelLog={sizes:[],wheel:[],frames:0,maxClosure:0,brightest:1,closest:1,water:0}
    window.measureWheel=e=>log.wheel.push([e.deltaY,+study.eye.zoomTo.toFixed(3)])
    window.addEventListener('wheel',measureWheel)
    let last=0
    function observe() {
      const eye=study.eye, [width,height]=study.size
      if (width!==last) log.sizes.push({width,height,zoom:+eye.zoom.toFixed(3),at:log.frames})
      last=width
      log.frames++
      log.maxClosure=Math.max(log.maxClosure,eye.upper)
      log.brightest=Math.min(log.brightest,eye.pupil)
      log.closest=Math.max(log.closest,eye.zoom)
      log.water=Math.max(log.water,eye.water)
      log.handle=requestAnimationFrame(observe)
    }
    observe()
  })
  await page.mouse.move(160,427)
  await page.waitForTimeout(434)
  await page.mouse.move(1252,353,{steps:5})
  await page.waitForFunction(()=>study.eye.alarm>.16 && study.eye.upper>.52)
  await page.waitForTimeout(245)
  await page.mouse.move(763,482,{steps:18})
  await page.mouse.down()
  await page.waitForTimeout(605)
  // Chrome's CDP wheel input here is in device pixels. The application
  // receives CSS pixels, as confirmed by the wheel log in this study.
  const wheelStep=await page.evaluate(()=>68*devicePixelRatio)
  for(let i=0;i<9;i++) {
    await page.mouse.wheel(0,-wheelStep)
    await page.waitForTimeout(56)
  }
  await page.mouse.move(592,478,{steps:37})
  await page.waitForTimeout(652)
  await page.mouse.up()
  await page.waitForTimeout(854)
  for(let i=0;i<9;i++) {
    await page.mouse.wheel(0,wheelStep)
    await page.waitForTimeout(53)
  }
  await page.waitForTimeout(554)
  const result=await page.evaluate(()=>{
    const {handle,...log}=travelLog
    cancelAnimationFrame(handle)
    window.removeEventListener('wheel',measureWheel)
    delete window.measureWheel
    delete window.travelLog
    return {...log,zoom:study.eye.zoom,pupil:study.eye.pupil}
  })
  assert.ok(result.closest>2.48 && result.zoom<1.035,JSON.stringify(result))
  assert.ok(result.brightest<.176 && result.pupil>.26 && result.water>.42,JSON.stringify(result))
  assert.equal(result.sizes[0].width,result.sizes.at(-1).width)
  return result
}

// Hold light near the pupil, graze the lower meniscus and let it drain.
export async function tears(page,shot,step) {
  const waitOpen=async()=>{
    for(let i=0;i<18;i++) {
      if (await page.evaluate(()=>study.eye.upper<.01)) return
      await step(25)
    }
  }
  await page.mouse.move(667,426)
  await step(306)
  await page.mouse.down()
  await step(4350)
  await waitOpen()
  await shot('01-full')
  await page.mouse.move(513,650)
  await step(520)
  await waitOpen()
  await shot('02-edge')
  await page.mouse.up()
  await step(430)
  await waitOpen()
  await shot('03-release')
  for(let i=0;i<4;i++) await page.keyboard.press('=')
  await page.mouse.move(395,592)
  await step(723)
  await waitOpen()
  await shot('04-near')
  await step(6300)
  await waitOpen()
  await shot('05-drain')
}
