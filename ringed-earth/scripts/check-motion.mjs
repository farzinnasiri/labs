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
  assert.ok(gap[0].transmission<.3 && gap.some(e=>e.transmission>.79) && gap.at(-1).transmission<.04)
  await page.keyboard.press('1')
  await page.waitForFunction(()=>window.rings.state.site.id==='venice')
  await page.waitForTimeout(510)
  await page.waitForTimeout(240)
  const b = await page.locator('#lat').boundingBox()
  const slide = lat=>page.mouse.move(b.x+b.width/2,b.y+7+(b.height-14)*(90-lat)/180,{steps:5})
  await slide(45)
  await page.mouse.down()
  await page.waitForTimeout(180)
  for(const [i,lat] of [74,56,40,26,13,0,-13,-26,-40,-56].entries()){
    await slide(lat)
    await page.waitForTimeout(32)
    await frame('latitude-'+String(i).padStart(2,'0'))
  }
  await page.mouse.up()
  assert.ok(events.some(e=>e.latitude===0))
  // Scrub the solar ruler through the crossing.
  await page.keyboard.press('5')
  await page.waitForFunction(()=>window.rings.state.site.id==='bridge')
  await page.waitForTimeout(620)
  const dial = await page.locator('#hours').boundingBox()
  const seek = h=>page.mouse.move(dial.x+9+(dial.width-18)*h/24,dial.y+dial.height/2)
  await seek(19)
  await page.mouse.down()
  for (let i=0;i<36;i++) {
    await seek(19+i*.14)
    await frame('crossing-'+String(i).padStart(2,'0'))
  }
  await page.mouse.up()
  const crossing = events.filter(e=>e.name.startsWith('crossing-'))
  assert.ok(crossing[0].hour<19.2 && crossing.at(-1).hour>23.7)
  assert.ok(crossing[0].ringshine>crossing.at(-1).ringshine*3)
  assert.equal(await page.evaluate(()=>window.rings.stats().glError),0)
  await writeFile(path.join(folder,'motion.json'),JSON.stringify(events,null,2)+'\n')
}
