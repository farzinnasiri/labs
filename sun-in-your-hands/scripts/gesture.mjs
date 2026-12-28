import { writeFile } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

// Sample real frames immediately after the final WebGL pass. A screenshot
// request for each sample would block Chrome long enough to disguise a flick.
export async function gestures(page,folder) {
  const {width,height}=page.viewportSize()
  const waypoints=[
    [.541,.353],[.518,.318],[.461,.286],[.403,.315],
    [.392,.363],[.438,.403],[.485,.438],[.537,.460],
    [.552,.484],[.564,.512],[.565,.563],[.551,.612],
    [.534,.649],[.512,.684],[.491,.732],[.463,.787],
    [.418,.829],[.396,.867],[.421,.889],[.497,.897],
    [.574,.879],[.622,.841],[.634,.799],[.609,.744],
    [.581,.706],[.552,.664],[.548,.628],[.552,.578],
    [.551,.534],[.556,.497],[.563,.455],[.565,.417],
  ]
  const results=[]
  for(const [name,stride] of [['normal',6],['fast',1]]) {
    await page.mouse.move(width*.565,height*.417)
    await page.mouse.down()
    await page.waitForTimeout(250)
    await page.evaluate(({stride})=>{
      const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2')
      const program=gl.getParameter(gl.CURRENT_PROGRAM)
      const location=gl.getUniformLocation(program,'sun')
      const draw=gl.drawArrays
      const sheet=document.createElement('canvas'),cw=352,ch=Math.round(cw*innerHeight/innerWidth)
      sheet.width=4*cw
      sheet.height=8*ch
      const ctx=sheet.getContext('2d',{alpha:false})
      let moves=0,prev=0,pass=0,xy,shots=0
      const trace=[]
      const move=e=>{moves++;xy=[e.clientX,e.clientY]}
      canvas.addEventListener('pointermove',move)
      gl.drawArrays=function(...args){
        draw.apply(this,args)
        if(++pass===5){
          pass=0
          if(moves===prev)return
          prev=moves
          const sun=gl.getUniform(program,location)
          const dx=sun[0]*innerWidth-xy[0],dy=sun[1]*innerHeight-xy[1]
          trace.push({t:performance.now(),move:moves,pointer:xy,sun:Array.from(sun),lag:Math.hypot(dx,dy)})
          if(moves>=(shots+1)*stride){
            ctx.drawImage(canvas,(shots%4)*cw,Math.floor(shots/4)*ch,cw,ch)
            shots++
          }
        }
      }
      window.endGesture=()=>{
        gl.drawArrays=draw
        canvas.removeEventListener('pointermove',move)
        return {trace,shots,moves,png:sheet.toDataURL('image/png').split(',')[1]}
      }
    },{stride})
    for(const [x,y] of waypoints)await page.mouse.move(x*width,y*height,{steps:stride})
    await page.waitForTimeout(100)
    const {trace,shots,moves,png}=await page.evaluate(()=>window.endGesture())
    await page.mouse.up()
    await writeFile(path.join(folder,name+'.png'),Buffer.from(png,'base64'))
    const elapsed=trace.at(-1).t-trace[0].t
    const sorted=trace.map(m=>m.lag).sort((a,b)=>a-b)
    const round=n=>+n.toFixed(2)
    const stats={name,moves,shots,elapsedMs:Math.round(elapsed),samples:trace.length,
      lagMedianPx:round(sorted[Math.floor(sorted.length*.5)]),lagMaxPx:round(sorted.at(-1))}
    console.log('Gesture',stats)
    assert.equal(moves,32*stride)
    assert.equal(shots,32)
    results.push({...stats,trace:trace.map(m=>[round(m.t-trace[0].t),...m.pointer.map(round),round(m.sun[0]*width),round(m.sun[1]*height)])})
  }
  await writeFile(path.join(folder,'gestures.json'),JSON.stringify({
    width,height,columns:['elapsedMs','pointerX','pointerY','sunX','sunY'],results
  },null,2)+'\n')
}
