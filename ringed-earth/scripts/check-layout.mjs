import assert from 'node:assert/strict'
import path from 'node:path'

export async function layout(page,folder) {
  // Use the longest location and a long date to expose real collisions.
  const formats = [[1920,850],[1440,900],[1024,768],[981,670],[960,670],[844,390],
    [800,650],[790,610],[740,320],[667,375],[640,360],[568,320],[414,896],[390,844],
    [375,667],[360,620],[320,568]]
  const errors = []
  // Earlier interactions dismiss the first-use hint. A fresh entry
  // lets us check its clearance from the clock throughout the day.
  await page.reload({waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.rings?.details())
  await page.evaluate(()=>document.fonts.ready)
  await page.evaluate(()=>window.rings.setView({id:'bridge',day:266,hour:15.5,hide:false}))
  for (const [width,height] of formats) {
    await page.setViewportSize({width,height})
    await page.waitForTimeout(125)
    const result = await page.evaluate(async()=>{
      const box = s=>document.querySelector(s).getBoundingClientRect()
      const left = box('#place-button'), right = box('#date-button'), dial = box('.clock')
      const overlap = (a,b)=>a.left<b.right && a.right>b.left && a.top<b.bottom && a.bottom>b.top
      const issues = []
      if (overlap(left,right)) issues.push('place and date overlap')
      if (overlap(left,dial) || overlap(right,dial)) issues.push('clock overlaps selection')
      if (right.right>innerWidth-3 || dial.bottom>innerHeight || left.left<2) issues.push('footer clipped')
      if (overlap(box('.brand'),box('.top-tools'))) issues.push('header overlaps')
      for (const id of ['#calendar','#city']) {
        const node = document.querySelector(id)
        if (box(id).height>parseFloat(getComputedStyle(node).fontSize)*1.5) issues.push('wrapped '+id)
      }
      const guide = document.querySelector('#guide')
      for (const hour of [.1,7.4,12.4,19.1,23.9,15.5]) {
        await window.rings.setView({hour,hide:false})
        await new Promise(requestAnimationFrame)
        const style = getComputedStyle(guide)
        const shown = style.display!=='none' && style.visibility!=='hidden'
        if (shown && box('#guide').right+10>box('#time').left) issues.push('hint overlaps clock at '+hour)
        if (innerWidth===390 && hour===19.1 && !shown) issues.push('missing first-use hint')
      }
      return issues
    })
    console.log(width,height,result.length?result.join(', '):'ok')
    if (result.length) errors.push({width,height,result})
    if (result.length || [320,390,568,740,844].includes(width)) {
      await page.screenshot({path:path.join(folder,'ui-'+width+'.jpg'),quality:90,scale:'css'})
    }
  }
  assert.deepEqual(errors,[])
}
