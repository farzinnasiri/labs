import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'

// Real pointer input at normal resolution. Keep screenshots outside these
// intervals because DevTools readback can hold up the next browser frame.
export async function inputTiming(page,folder,summary) {
  const {width,height}=page.viewportSize()
  const results=[]
  async function measure(name,selector,start,end,field,axis="x",cross=.3) {
    const box = await page.locator(selector).boundingBox()
    const point = u=>axis==='y' ?
      [box.x+box.width*cross,box.y+box.height*u] :
      [box.x+box.width*u,box.y+box.height*(selector==='#sky'?cross:.5)]
    await page.mouse.move(...point(start))
    await page.mouse.down()
    await page.waitForTimeout(120)
    const from = await page.evaluate(field=>{
      window.rings.reset()
      return window.rings.state[field]
    },field)
    await page.mouse.move(...point(end),{steps:108})
    await page.mouse.up()
    const {value,frameTimes,cpuTimes,gpuTimes,glError,width:drawWidth,height:drawHeight}=
      await page.evaluate(field=>({value:window.rings.state[field],...window.rings.stats()}),field)
    assert.equal(glError,0)
    assert.ok(Math.abs(value-from)>1.5,name+' did not move '+field)
    // Skip initial frames, including outstanding GPU timer results.
    const windows = frameTimes.slice(8)
    const view = {width,height,drawWidth,drawHeight}
    const result = {name,view,field,from,to:value,raf:summary(windows),
      cpu:summary(cpuTimes.slice(8)),gpu:summary(gpuTimes.slice(8)),over25ms:windows.filter(t=>t>25).length}
    assert.ok(result.raf.n>35,'Insufficient frame samples for '+name)
    console.log(JSON.stringify(result))
    results.push(result)
  }
  await measure('Venice sky','#sky',.114,.706,'hour')
  await measure('Across high water','#sky',.706,.114,'hour','x',.76)
  await measure('Lift the arch','#sky',.64,.1,'latitude','y',.52)
  await page.keyboard.press('5')
  await page.waitForFunction(()=>window.rings.state.site.id==='bridge')
  await page.waitForTimeout(660)
  await measure('Overpass sky','#sky',.14,.86,'hour')
  await page.keyboard.press('1')
  await page.waitForFunction(()=>window.rings.state.site.id==='venice')
  await page.waitForTimeout(680)
  await page.click('#place-button')
  await page.waitForTimeout(270)
  await measure('Across the equator','#lat',.92,.1,'latitude')
  await page.keyboard.press('Escape')
  await page.click('#date-button')
  await page.waitForTimeout(265)
  await measure('Through the year','#year',.02,.98,'day')
  await page.keyboard.press('2')
  await page.waitForFunction(()=>window.rings.state.site.id==='cape')
  await page.waitForTimeout(650)
  await page.locator('#hours').click()
  await page.click('#date-button')
  await page.waitForTimeout(275)
  // At noon at a middle latitude this gesture also rebuilds the radial
  // solar transmittance map as the Sun moves behind individual ice bands.
  await page.evaluate(()=>{
    window.exposures = []
    document.querySelector('#year').addEventListener('input',()=>{
      window.exposures.push(window.rings.details().transmission)
    })
  })
  await measure('A year of solar shadows at Seal Point','#year',.02,.98,'day')
  const exposure = await page.evaluate(()=>({
    min:Math.min(...window.exposures),max:Math.max(...window.exposures),hour:window.rings.state.hour,
  }))
  assert.ok(Math.abs(exposure.hour-12)<.1 && exposure.min<.25 && exposure.max>.99)
  results.at(-1).solarTransmission=exposure
  await writeFile(path.join(folder,'input.json'),JSON.stringify(results,null,2)+'\n')
}
