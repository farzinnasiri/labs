import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'

// Capture the clock while playback is actually running, then move the
// latitude slider with the pointer held down. Never set the sampled times.
export async function motion(page,folder) {
  const events = []
  async function frame(name) {
    const current = await page.evaluate(()=>{
      const {state,details} = window.rings
      const {hour,latitude,day,site} = state
      const {altitude,transmission,ringshine} = details()
      return {site:site.id,day,hour,latitude,altitude,transmission,ringshine}
    })
    events.push({name,...current})
    console.log(name,current.site,current.hour.toFixed(2),current.latitude.toFixed(1),current.transmission.toFixed(3))
    await page.screenshot({path:path.join(folder,name+'.jpg'),scale:'css',quality:94})
  }
  async function follow(name,times) {
    for(const [i,t] of times.entries()) {
      await page.waitForFunction(h=>window.rings.state.hour>=h,t,{timeout:6000})
      await frame(name+'-'+String(i).padStart(2,'0'))
    }
    await page.keyboard.press('Space')
  }
  await page.evaluate(()=>window.rings.setView({hour:20.13}))
  await page.click('#play')
  await follow('dusk',[20.16,20.33,20.58,20.84,21.14,21.49,21.93,22.55,23.2,23.81])
  await page.click('#about-button')
  await page.click('#gap')
  await page.waitForFunction(()=>window.rings.state.site.id==='cape')
  await follow('gap',[14.18,14.31,14.48,14.67,14.89,15.03,15.14,15.22,15.34,15.6])
  const gap = events.filter(e=>e.name.startsWith('gap'))
  assert.ok(gap[0].transmission<.3 && gap.some(e=>e.transmission>.87) && gap.at(-1).transmission<.04)
  await page.keyboard.press('1')
  await page.waitForFunction(()=>window.rings.state.site.id==='venice')
  await page.waitForTimeout(510)
  await page.click('#place-button')
  await page.waitForTimeout(240)
  const b = await page.locator('#lat').boundingBox()
  const slide = lat=>page.mouse.move(b.x+6.5+(b.width-13)*(90+lat)/180,b.y+b.height/2,{steps:5})
  await slide(45)
  await page.mouse.down()
  await page.waitForTimeout(180)
  for(const [i,lat] of [74,56,40,26,13,0,-13,-26,-40,-56].entries()){
    await slide(lat)
    await page.waitForTimeout(32)
    await frame('latitude-'+String(i).padStart(2,'0'))
  }
  assert.ok(await page.locator('#place').evaluate(el=>el.classList.contains('scrubbing')))
  await page.mouse.up()
  assert.ok(!await page.locator('#place').evaluate(el=>el.classList.contains('scrubbing')))
  assert.ok(events.some(e=>e.latitude===0))
  // Switch locations, then move time by dragging the scene itself. The
  // direction changes mid-gesture. The camera must stay put throughout.
  await page.keyboard.press('5')
  await page.waitForFunction(()=>window.rings.state.site.id==='bridge')
  await page.keyboard.press('h')
  await page.waitForTimeout(740)
  const {width,height} = page.viewportSize()
  await page.mouse.move(.51*width,.32*height)
  await page.mouse.down()
  for (const [i,u] of [.35,.39,.42,.45,.48,.51,.54,.58,.67,.76].entries()) {
    await page.mouse.move(u*width,.32*height,{steps:5})
    await page.waitForTimeout(85)
    await frame('sky-'+String(i).padStart(2,'0'))
  }
  await page.mouse.up()
  const hours = events.filter(e=>e.name.startsWith('sky-')).map(e=>e.hour)
  assert.ok(hours[0]<18.2 && hours.at(-1)>20.5 && hours.every((h,i)=>!i || h>hours[i-1]))
  assert.ok(await page.locator('#interface').evaluate(el=>el.inert))
  for (let i=0;i<10;i++) {
    await page.waitForTimeout(65)
    await frame('traffic-'+String(i).padStart(2,'0'))
  }
  // Follow a single, uninterrupted sweep through dusk and the moving
  // edge of planetary shadow. Samples are for visual review. The separate
  // input timing pass avoids the cost of screenshot readback.
  await page.keyboard.press('5')
  await page.waitForTimeout(580)
  await page.mouse.move(.061*width,.32*height)
  await page.mouse.down()
  for (let i=0;i<36;i++) {
    await page.mouse.move((.063+i*.024)*width,.32*height,{steps:4})
    await page.waitForTimeout(42)
    await frame('crossing-'+String(i).padStart(2,'0'))
  }
  await page.mouse.up()
  const crossing = events.filter(e=>e.name.startsWith('crossing-'))
  assert.ok(crossing[0].hour<19.2 && crossing.at(-1).hour<.3)
  assert.ok(crossing[0].ringshine>crossing.at(-1).ringshine*3)
  for (let i=1;i<crossing.length;i++) {
    const dt=(crossing[i].hour-crossing[i-1].hour+24)%24
    assert.ok(dt>.10 && dt<.19)
  }
  assert.equal(await page.evaluate(()=>window.rings.stats().glError),0)
  await writeFile(path.join(folder,'motion.json'),JSON.stringify(events,null,2)+'\n')
}
