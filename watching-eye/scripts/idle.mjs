import { writeFile } from 'node:fs/promises'
import { strict as assert } from 'node:assert'

// Observe a real 25 seconds on the rAF clock. Use denser sampling during
// saccades and blinks. Reading the canvas has a cost, so these annotated
// diagnostic sheets are never the authoritative timing or portfolio shots.
export async function inspectIdle(page,output) {
  await page.mouse.move(1272,298)
  const {sheets,...log}=await page.evaluate(()=>new Promise(resolve=>{
    const source=document.querySelector('#eye')
    const sheet=document.createElement('canvas')
    const w=336,h=161,cols=4,rows=6
    sheet.width=cols*w
    sheet.height=rows*h
    const ctx=sheet.getContext('2d',{alpha:false})
    ctx.imageSmoothingQuality='high'
    const sheets=[],shots=[],episodes=[]
    let frames=0,n=0,last=-Infinity,previous='',lastBlink=0,blinking=false
    const eye=study.eye, start=eye.lastMove
    function flush() {
      if (!n) return
      sheets.push(sheet.toDataURL('image/jpeg',.91))
      ctx.clearRect(0,0,sheet.width,sheet.height)
      n=0
    }
    function sample() {
      const t=eye.time-start
      const {gaze:[gx,gy,pupil,closure]}=eye.frame(1.6)
      const phase=eye.time<eye.returnAt ? 'pointer' : eye.time<eye.asideUntil ? 'away' : 'visitor'
      const blink=closure>.06
      const ms=Math.round(1000*t)
      const moved=phase!==previous, lid=blink!==blinking
      if(moved) episodes.push({ms,fixation:phase})
      if(lid && blink) episodes.push({ms,blink:true})
      const interval=eye.flick ? .025 : blink ? .048 : .428
      if (t-last>=interval || moved || lid || (lastBlink>.85 && closure<.6)) {
        const x=(n%cols)*w,y=Math.floor(n/cols)*h
        const sw=source.width,sh=source.height
        ctx.drawImage(source,sw*.104,sh*.164,sw*.792,sh*.601,x,y,w,h)
        ctx.font='11px monospace'
        ctx.fillStyle='rgba(6,4,0,.7)'
        ctx.fillRect(x,y,104,16)
        ctx.fillStyle=blink ? '#f49a71' : '#ffddb7'
        ctx.fillText(t.toFixed(2)+'s '+phase,x+5,y+12)
        shots.push({ms,phase,x:+gx.toFixed(3),y:+gy.toFixed(3),pupil:+pupil.toFixed(3),closed:+closure.toFixed(3)})
        n++
        if(n===cols*rows) flush()
        last=t
      }
      frames++
      blinking=blink
      previous=phase
      lastBlink=closure
      if(t<25) requestAnimationFrame(sample)
      else {
        flush()
        resolve({sheets,shots,episodes,frames,durationMs:ms})
      }
    }
    requestAnimationFrame(sample)
  }))
  for (const [i,image] of sheets.entries()) {
    await writeFile(output+'/idle-'+(i+1)+'.jpg',Buffer.from(image.split(',')[1],'base64'))
  }
  assert.ok(log.shots.some(s=>s.phase==='pointer' && s.x>.22))
  assert.ok(log.shots.some(s=>s.phase==='visitor' && Math.abs(s.x)<.035 && s.ms<3150))
  assert.ok(log.shots.some(s=>s.phase==='away' && Math.abs(s.x)>.071))
  assert.ok(log.shots.some(s=>s.closed>.75))
  return log
}
