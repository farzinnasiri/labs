// Dev-only motion contact sheet. Sample actual presented poses before
// discard. Deliberately separate this readback from all timing tests.
export async function sequence({page,wait,shot,click},id,control,duration) {
  await page.evaluate(duration=>{
    const {scene}=window.lab
    const strip=document.createElement('canvas')
    strip.id='sequence'
    strip.width=1800
    strip.height=1124
    strip.style='position:fixed;inset:0;width:100%;height:100%;z-index:8'
    const ctx=strip.getContext('2d')
    const draw=scene.draw
    let start,count=0
    scene.draw=state=>{
      draw(state)
      if(!start && ['listening','playing'].includes(window.lab.mode)) start=performance.now()
      const elapsed=performance.now()-start
      if(!start || elapsed<305+duration*count/15) return
      const x=count%4*450,y=Math.floor(count/4)*281
      ctx.drawImage(scene.gl.canvas,x,y,450,281)
      ctx.fillStyle='#cee5f5'
      ctx.font='15px monospace'
      const v=n=>Math.round((n||0)*100)
      ctx.fillText(Math.round(elapsed)+'ms   '+v(state.progress)+'%   '+v(state.pulse)+'p   '+v(state.accent)+'a   '+v(state.seal)+'f',x+8,y+267)
      if(++count===16) {
        scene.draw=draw
        document.body.append(strip)
      }
    }
  },duration)
  await click(control)
  await page.waitForSelector('#sequence')
  await shot('sequence-'+id)
  await page.evaluate(()=>document.getElementById('sequence').remove())
  await wait('idle')
}
