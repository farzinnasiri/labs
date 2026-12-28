import { writeFile } from 'node:fs/promises'

// Cost/quality A/B on exactly the same scene. Compare a CSS-pixel preview
// of the real drawing buffer with full device resolution. This test never
// runs in a normal visit or during a portfolio capture.
export function compareScale() {
  const c=document.querySelector('canvas')
  const [w,h]=study.size
  const css=document.createElement('canvas')
  css.width=c.clientWidth
  css.height=c.clientHeight
  const ctx=css.getContext('2d',{alpha:false,willReadFrequently:true})
  ctx.imageSmoothingQuality='high'
  const sample=(width,height,full=false)=>{
    c.width=width
    c.height=height
    study.step(0,full)
    ctx.drawImage(c,0,0,css.width,css.height)
    return ctx.getImageData(0,0,css.width,css.height).data
  }
  const native=sample(css.width*devicePixelRatio,css.height*devicePixelRatio,true)
  const scaled=sample(w,h)
  const bins=new Uint32Array(256)
  let sum=0,large=0
  for(let i=0;i<scaled.length;i+=4) {
    const d=Math.round((Math.abs(native[i]-scaled[i])+2*Math.abs(native[i+1]-scaled[i+1])+
      Math.abs(native[i+2]-scaled[i+2]))/4)
    bins[d]++
    sum+=d
    if(d>5)large++
  }
  const n=scaled.length/4
  let cum=0,p95=0
  while(cum<.95*n) cum+=bins[p95++]
  return {size:[w,h],meanAbs:sum/n,p95:p95-1,above5:large/n}
}

export async function inspectOptics(page,shot,step) {
  await shot('front',58)
  await page.mouse.move(1297,270)
  await shot('medial',356)
  await page.mouse.move(170,476)
  await shot('temple',399)
  await page.mouse.move(541,434)
  await page.mouse.down()
  await shot('rake',771)
  for(let i=0;i<7;i++) await page.keyboard.press('=')
  await page.mouse.move(809,468)
  await shot('macro',666)
  const lit=await page.evaluate(compareScale)
  await page.mouse.up()
  await step(2028)
  await shot('dark',719)
  const dark=await page.evaluate(compareScale)
  await page.mouse.move(350,48)
  await shot('superior',410)
  await page.mouse.down()
  await page.mouse.move(873,786)
  await shot('inferior',887)
  await page.mouse.up()
  await step(875)
  return {lit,dark}
}

// Inspect the transition through the resolution thresholds, keeping the
// orbital landmarks in both crops and sampling at native buffer density.
export async function inspectFocus(page,output) {
  const {image,poses}=await page.evaluate(()=>{
    const canvas=document.querySelector('#eye')
    const sheet=document.createElement('canvas'),eye=study.eye
    const w=502,h=217,zooms=[1,1.14,1.46,1.73,2.06,2.34,2.52]
    sheet.width=2*w
    sheet.height=h*zooms.length
    const ctx=sheet.getContext('2d',{alpha:false})
    const poses=[]
    for (const [i,z] of zooms.entries()) {
      eye.zoom=eye.zoomTo=z
      const {view}=study.step(0)
      const [x,y,width,height]=view
      const sx=(cx)=>Math.max(0,Math.min(canvas.width-w,Math.round(((cx-x)/width+.5)*canvas.width-w/2)))
      const sy=(cy)=>Math.max(0,Math.round(((cy-y)/height+.5)*canvas.height-h/2))
      ctx.drawImage(canvas,sx(542),sy(364),w,h,0,i*h,w,h)
      ctx.drawImage(canvas,sx(973),sy(345),w,h,w,i*h,w,h)
      poses.push({z,buffer:study.size})
    }
    return {image:sheet.toDataURL(),poses}
  })
  await writeFile(output+'/roots.png',Buffer.from(image.split(',')[1],'base64'))
  return poses
}
