import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

// Hold the last texture until the mouse is moving. Compare corresponding
// 8-bit RGB pixels on the ridge, rooftops and lake over successive frames.
export async function handover(page,folder) {
  let resume
  const pause=new Promise(resolve=>{resume=resolve})
  await page.route('**/atlas/material.webp',async route=>{
    await pause
    await route.continue()
  })
  return async()=>{
    const {width,height}=page.viewportSize()
    assert.equal(width,1440)
    assert.equal(height,900)
    await page.mouse.move(width*.565,height*.417)
    await page.mouse.down()
    await page.waitForTimeout(335)
    await page.evaluate(()=>{
      const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2')
      const draw=gl.drawArrays
      const w=384,h=320
      const sheet=document.createElement('canvas')
      sheet.width=8*w; sheet.height=7*h
      const ctx=sheet.getContext('2d',{alpha:false})
      let moves=0,last=0
      const frames=[]
      const move=()=>{moves++}
      canvas.addEventListener('pointermove',move)
      const regions=[[256,159,107],[938,517,132],[619,762,81]]
      const column=i=>w*(i%8),row=i=>Math.floor(i/8)*h
      gl.drawArrays=function(...args){
        draw.apply(this,args)
        if(gl.getParameter(gl.FRAMEBUFFER_BINDING))return
        if(moves===last || frames.length>=56)return
        last=moves
        const x=column(frames.length)
        let y=row(frames.length)
        const scale=canvas.width/1440
        for(const [u,v,height] of regions){
          ctx.drawImage(canvas,u*scale,v*scale,w*scale,height*scale,x,y,w,height)
          y+=height
        }
        frames.push({move:moves,detail:canvas.dataset.detail??'initial'})
      }
      window.endHandover=()=>{
        gl.drawArrays=draw
        canvas.removeEventListener('pointermove',move)
        const out=document.createElement('canvas'),tw=3,th=4
        out.width=tw*w;out.height=th*h
        const dest=out.getContext('2d',{alpha:false})
        const strip=ctx.getImageData(0,0,sheet.width,sheet.height).data
        const bytes=4*sheet.width
        const change=frames.findIndex(f=>f.detail==='full')
        let count=0
        frames.forEach((f,i)=>{
          const x=column(i),y=row(i)
          if([1,4,7,10,12,14,16,19,23,29,39,55].includes(i)){
            dest.drawImage(sheet,x,y,w,h,count%tw*w,Math.floor(count/tw)*h,w,h)
            count++
          }
          if(!i)return
          let top=0
          f.rms=regions.map(([, ,height])=>{
            let sum=0
            for(let j=top;j<top+height;j++){
              const a=bytes*(y+j)+x*4, b=bytes*(row(i-1)+j)+column(i-1)*4
              for(let k=0;k<4*w;k++){
                if((k&3)===3)continue
                const diff=strip[a+k]-strip[b+k]
                sum+=diff*diff
              }
            }
            top+=height
            return +Math.sqrt(sum/(height*w*3)).toFixed(3)
          })
        })
        return {frames,change,png:out.toDataURL('image/png').split(',')[1]}
      }
    })
    for(let i=1;i<=56;i++){
      if(i===9)resume()
      await page.mouse.move(width*(.565+i*.00037),height*(.417-.00012*i))
    }
    await page.waitForTimeout(110)
    const {frames,change,png}=await page.evaluate(()=>window.endHandover())
    await page.mouse.up()
    const regions=['mountain','village','water']
    const peak=regions.map((_,n)=>Math.max(...frames.slice(1).map(f=>f.rms[n])))
    await writeFile(path.join(folder,'handover.png'),Buffer.from(png,'base64'))
    await writeFile(path.join(folder,'handover.json'),JSON.stringify({
      method:'Frame-to-frame 8-bit RGB RMS in three stationary boxes while the Sun moves slowly. Move 9 releases a held high-resolution request. The detail flag is sampled at the beginning of each draw.',
      regions,change,peak,frames
    },null,2)+'\n')
    assert.ok(change>0 && change<frames.length)
    console.log('Handover',frames.length,'frames, detail flag at',change,'peak RGB RMS',peak)
    await page.keyboard.press('Home')
  }
}
