import { writeFile } from 'node:fs/promises'
import path from 'node:path'

// Fixed landmarks in the default 1440 × 900 composition. Measure both the
// moving shadow itself and the brightness of the final photograph. For
// instance, a bright reflected cloud can still be visible on a shaded lake.
const regions = {
  westForest: [113, 532, 87, 62],
  westShore: [245, 589, 142, 25],
  lake: [695, 729, 117, 74],
  steeple: [1013, 551, 22, 62],
  roofs: [1123, 552, 168, 60],
  eastForest: [1118, 411, 96, 93],
}

export async function trackLight(page) {
  await page.evaluate(boxes => {
    const gl=document.querySelector('canvas').getContext('webgl2')
    const draw=gl.drawArrays
    // Capture only the light render target. In this pass attachment row
    // zero corresponds to the top of the image. Never read during profiling.
    gl.drawArrays=function(...args){
      draw.apply(this,args)
      const program=gl.getParameter(gl.CURRENT_PROGRAM)
      if(!gl.getUniformLocation(program,'crestsMap') || gl.getUniformLocation(program,'lightMap')) return
      gl.drawArrays=draw
      const target=gl.getParameter(gl.FRAMEBUFFER_BINDING)
      const [, ,width,height]=gl.getParameter(gl.VIEWPORT)
      const bytes=new Uint8Array(width*height*4)
      window.captureLight=()=>{
        const old=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING)
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER,target)
        gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER,old)
        const result={}
        for(const [name,[x,y,w,h]] of Object.entries(boxes)){
          let sum=0,count=0
          const channel=name==='lake'?1:0
          for(let j=Math.floor(y*height/900);j<(y+h)*height/900;j++){
            for(let i=Math.floor(x*width/1440);i<(x+w)*width/1440;i++){
              sum+=bytes[4*(j*width+i)+channel]
              count++
            }
          }
          result[name]=+(sum/(count*255)).toFixed(3)
        }
        return result
      }
    }
  },regions)
  await page.waitForFunction(()=>!!window.captureLight)
}

export async function reportLight(page,folder,frames) {
  const values=await page.evaluate(boxes=>{
    const canvas=document.createElement('canvas')
    canvas.width=1440
    canvas.height=900
    const ctx=canvas.getContext('2d',{willReadFrequently:true})
    return Array.from(document.images,image=>{
      ctx.drawImage(image,0,0)
      const results={}
      for(const [name,box] of Object.entries(boxes)){
        const {data}=ctx.getImageData(...box)
        let sum=0
        for(let i=0;i<data.length;i+=4)sum+=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]
        results[name]=+(sum*4/data.length).toFixed(1)
      }
      // Separate hard sparkles from the broader reflection of the valley.
      // Measure every bright water pixel, with no hint of the pointer's x.
      const {data}=ctx.getImageData(0,707,1440,193)
      let count=0,x=0,energy=0
      for(let i=0;i<data.length;i+=4){
        const luma=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2]
        if(luma<=194)continue
        const weight=(luma-194)**2
        x+=((i/4)%1440+.5)*weight
        energy+=weight
        count++
      }
      return {luma:results,glitterPixels:count,glitterX:count?+(x/energy).toFixed(2):null}
    })
  },regions)
  const report={
    method:'One uninterrupted left-to-right drag. Regions are [x, y, width, height] in the 1440 by 900 image. Visibility is the mean illuminated fraction in the mountain shadow pass before cloud cover. Luma is the mean 8-bit Rec. 709 weighted RGB of the final screenshot in the same box. GlitterX is the horizontal centroid in CSS pixels of all bright pixels below row 706, weighted by (luma - 194) squared above a 194 threshold. A fully obscured Sun may produce no glints.',
    regions,frames:frames.map((frame,i)=>({...frame,...values[i]}))
  }
  await writeFile(path.join(folder,'light-travel.json'),JSON.stringify(report,null,2)+'\n')
}
