import { writeFile } from 'node:fs/promises'

// These labelled contact sheets are for diagnosis only. Checkpoint images
// are always separate, original browser screenshots.
export async function blinkStrip(page,output,tag) {
  const result=await page.evaluate(()=>{
    const source=document.querySelector('#eye')
    const sheet=document.createElement('canvas')
    const w=400,h=173,cols=4
    sheet.width=cols*w
    sheet.height=6*h
    const ctx=sheet.getContext('2d',{alpha:false})
    ctx.imageSmoothingQuality='high'
    const dt=[0,12,17,21,25,29,33,37,41,46,52,61,73,91,117,131,144,157,170,183,196,209,224,246]
    let prev=0
    study.eye.blinkNow()
    const {duration}=study.eye.blink
    const frames=[]
    for (const [i,t] of dt.entries()) {
      // Normalize duration to compare different naturally sampled blinks.
      const ms=t*duration/.252
      const frame=study.step(ms-prev)
      prev=ms
      const x=(i%cols)*w,y=Math.floor(i/cols)*h
      const sw=source.width,sh=source.height
      ctx.drawImage(source,sw*.104,sh*.192,sw*.792,sh*.548,x,y,w,h)
      ctx.font='12px monospace'
      ctx.fillStyle='rgba(6,4,0,.7)'
      ctx.fillRect(x,y,104,17)
      ctx.fillStyle='#ffddb7'
      ctx.fillText(Math.round(ms)+'ms  '+Math.round(frame.gaze[3]*100)+'%',x+5,y+13)
      frames.push({ms,closure:frame.gaze[3],shutter:frame.shutter[2]})
    }
    study.step(310)
    return {image:sheet.toDataURL('image/jpeg',.946),frames}
  })
  await writeFile(output+'/'+tag+'.jpg',Buffer.from(result.image.split(',')[1],'base64'))
  return result.frames
}

// Keep the same tissue in view as the head moves. Sample at native
// drawing-buffer resolution so even a one-pixel discontinuity survives.
export async function inspectCorners(page,output,tag) {
  const result=await page.evaluate(()=>{
    const source=document.querySelector('#eye')
    const sheet=document.createElement('canvas')
    const times=[0,.073,.147,.201,.321,.691]
    const centres=[[375,620],[1174,519]]
    const w=484,h=278
    sheet.width=centres.length*w
    sheet.height=times.length*h
    const ctx=sheet.getContext('2d',{alpha:false})
    study.eye.blinkNow()
    const {duration}=study.eye.blink
    let prev=0
    const frames=[]
    for (const [i,t] of times.entries()) {
      const ms=t*duration*1000
      const frame=study.step(ms-prev)
      const [x,y,width,height]=frame.view
      prev=ms
      for (const [j,[cx,cy]] of centres.entries()) {
        const sx=Math.round(((cx-x)/width+.5)*source.width-w/2)
        const sy=Math.round(((cy-y)/height+.5)*source.height-h/2)
        ctx.drawImage(source,sx,sy,w,h,w*j,h*i,w,h)
      }
      frames.push({ms,closure:frame.gaze[3],shutter:frame.shutter[2]})
    }
    study.step(380)
    return {image:sheet.toDataURL(),frames}
  })
  await writeFile(output+'/'+tag+'.png',Buffer.from(result.image.split(',')[1],'base64'))
  return result.frames
}
