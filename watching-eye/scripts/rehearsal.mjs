import { writeFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'

// Rehearse the recording directions on the live clock. Contact sheets and
// their readbacks are for judging the performance, never for benchmarking.
export async function rehearse(page, output) {
  await page.evaluate(()=>{
    const source=document.querySelector('#eye')
    const sheet=document.createElement('canvas')
    const w=336,h=210,cols=4,rows=5
    sheet.width=w*cols
    sheet.height=h*rows
    const ctx=sheet.getContext('2d',{alpha:false})
    ctx.imageSmoothingQuality='high'
    const eye=study.eye, start=performance.now()
    const record=window.take={samples:[],sheets:[],frames:0,first:null,final:null}
    const round=v=>+v.toFixed(3)
    let n=0,previous='',last=-1
    function flush() {
      if (!n) return
      record.sheets.push(sheet.toDataURL('image/jpeg',.9))
      ctx.clearRect(0,0,sheet.width,sheet.height)
      n=0
    }
    function observe(now) {
      // The first animation timestamp can precede script evaluation
      // by the fraction of a frame already spent in the event loop.
      const t=Math.max(0,now-start)*.001
      const state=eye.upper>.55 ? 'blink' : eye.time<eye.avertUntil ? 'avert' :
        eye.time<eye.meetUntil ? 'glance' : eye.held ? 'light' : eye.time<eye.returnAt ? 'follow' :
        eye.time<eye.asideUntil ? 'away' : 'contact'
      const centred=Math.hypot(...eye.look)<.035
      if(state==='glance' && centred) {
        record.first ??= {from:round(t),light:eye.pointer.map(round)}
        record.first.to=round(t)
      }
      if(t>17 && state==='contact' && centred) {
        record.final ??= {from:round(t),target:eye.pointer.map(round)}
        record.final.to=round(t)
      }
      record.frames++
      if(t-last>.431 || previous!==state || (eye.flick && t-last>.03)) {
        const x=(n%cols)*w, y=Math.floor(n/cols)*h
        ctx.drawImage(source,x,y,w,h)
        ctx.fillStyle='rgba(12,5,0,.7)'
        ctx.fillRect(x,y,103,17)
        ctx.fillStyle='#ffddb7'
        ctx.font='11px monospace'
        ctx.fillText(t.toFixed(2)+'s '+state,x+5,y+12)
        record.samples.push({t:round(t),state,x:round(eye.look[0]),y:round(eye.look[1]),zoom:round(eye.zoom),
          pupil:round(eye.pupil),upper:round(eye.upper)})
        previous=state
        last=t
        if(++n===cols*rows) flush()
      }
      if(t<21.1) requestAnimationFrame(observe)
      else { flush(); record.complete=true }
    }
    requestAnimationFrame(observe)
  })
  const start=performance.now()
  const at=t=>page.waitForTimeout(Math.max(0,1000*t-(performance.now()-start)))
  const wheel=await page.evaluate(()=>68*devicePixelRatio)
  await at(.29)
  await page.mouse.move(689,443)
  await at(.52)
  await page.mouse.down()
  await at(1.19)
  await page.mouse.move(363,481,{steps:48})
  await page.mouse.move(1110,330,{steps:78})
  for (let i=0;i<9;i++) {
    await at(6+.21*i)
    await page.mouse.wheel(0,-wheel)
  }
  await at(8.08)
  await page.mouse.move(567,499,{steps:84})
  await at(10)
  await page.mouse.up()
  for (let i=0;i<9;i++) {
    await at(14+.16*i)
    await page.mouse.wheel(0,wheel)
  }
  await at(15.56)
  await page.mouse.move(189,442,{steps:41})
  await at(16.55)
  // Follow the recording cue. If a spontaneous blink has only just
  // happened, let the eye settle before asking it to react again.
  await page.waitForFunction(()=>study.eye.time-study.eye.lastBlink>.56)
  const sweep=(performance.now()-start)/1000
  await page.mouse.move(1305,317,{steps:4})
  await page.waitForFunction(()=>take.complete,null,{timeout:7500})
  const {sheets,...log}=await page.evaluate(()=>take)
  for(const [i,sheet] of sheets.entries()) {
    await writeFile(output+'/take-'+(i+1)+'.jpg',Buffer.from(sheet.split(',')[1],'base64'))
  }
  log.sweep=+sweep.toFixed(3)
  const saw=fn=>log.samples.some(fn)
  assert.ok(saw(f=>f.t<2 && f.pupil<.19),'the pupil should react in the opening')
  assert.ok(log.first?.from<7.6 && log.first.light[0]>.62 && log.first.to-log.first.from>.4 &&
    log.first.to-log.first.from<.86,'the eye should meet the viewer briefly during pursuit')
  assert.ok(saw(f=>f.state==='avert'),'the eye should glance away')
  assert.ok(saw(f=>f.zoom>2.45 && f.pupil>.3),'watch the pupil open up close')
  assert.ok(saw(f=>f.t>sweep && f.t<sweep+.52 && f.upper>.55),'the fast sweep should draw a blink')
  assert.ok(log.final?.from>sweep+1.8 && log.final.target[0]>.86 &&
    log.final.to-log.final.from>log.first.to-log.first.from &&
    saw(f=>f.t>19.1 && f.zoom<1.01 && f.state==='contact' && Math.hypot(f.x,f.y)<.035),
    'the eye should abandon the cursor to face the visitor')
  return log
}
