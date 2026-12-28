// Fixed-time rendering throughput for A/B tests. Three consecutive renders per
// query reduce the effect of idle clocks. Run actual interaction pacing with
// --profile instead. All instrumentation stays in the test browser.
export async function burst(page,phases) {
  await page.emulateMedia({reducedMotion:'no-preference'})
  const result={}
  async function measure(label) {
    const data=await page.evaluate(async () => {
      const canvas=document.querySelector('canvas'), gl=canvas.getContext('webgl2')
      const clock=gl.getExtension('EXT_disjoint_timer_query_webgl2')
      if(!clock)return {times:[]}
      const raf=window.requestAnimationFrame, draw=gl.drawArrays
      // Catch the display callback scheduled by the next real final pass.
      // Reusing exactly one timestamp freezes the Sun, atmosphere and waves.
      const render=await new Promise(resolve=>{
        gl.drawArrays=function(...args){
          draw.apply(this,args)
          if(this.getParameter(gl.FRAMEBUFFER_BINDING))return
          gl.drawArrays=draw
          window.requestAnimationFrame=callback=>{
            window.requestAnimationFrame=raf
            resolve(callback)
            return 1
          }
        }
      })
      const program=gl.getParameter(gl.CURRENT_PROGRAM)
      const value=name=>gl.getUniform(program,gl.getUniformLocation(program,name))
      const sun=Array.from(value('sun')), pressure=value('held')
      const packets=Array.from({length:6},(_,i)=>value('rings['+i+']')[3]).filter(Boolean).length
      const now=performance.now(),times=[],pending=[], count=3
      try {
        for(let i=0;i<52;i++){
          await new Promise(r=>raf.call(window,r))
          if(i<46) {
            const query=gl.createQuery()
            gl.beginQuery(clock.TIME_ELAPSED_EXT,query)
            window.requestAnimationFrame=()=>1
            for(let j=0;j<count;j++)render(now)
            window.requestAnimationFrame=raf
            gl.endQuery(clock.TIME_ELAPSED_EXT)
            pending.push([i,query])
          }
          while(pending.length && gl.getQueryParameter(pending[0][1],gl.QUERY_RESULT_AVAILABLE)){
            const [index,query]=pending.shift()
            const elapsed=gl.getQueryParameter(query,gl.QUERY_RESULT)*.000001/count
            if(index>=22&&!gl.getParameter(clock.GPU_DISJOINT_EXT))times.push(+elapsed.toFixed(3))
            gl.deleteQuery(query)
          }
        }
      } finally {
        window.requestAnimationFrame=raf
        for(const [,query] of pending)gl.deleteQuery(query)
        requestAnimationFrame(render)
      }
      return {sun,pressure,packets,buffer:[canvas.width,canvas.height],times}
    })
    const sorted=data.times.slice().sort((a,b)=>a-b)
    const median=sorted[Math.floor(sorted.length*.5)],p95=sorted[Math.floor(sorted.length*.95)]
    result[label]={median,p95,...data}
    console.log('Three renders per GPU query',label,{median,p95,packets:data.packets,pressure:data.pressure,samples:sorted.length})
  }
  await measure('gold')
  if(phases){
    const {width,height}=page.viewportSize()
    await page.mouse.move(width*.565,height*.417)
    await page.mouse.down()
    await page.mouse.move(width*.244,height*.902,{steps:10})
    await page.mouse.move(width*.745,height*.816,{steps:45})
    await measure('wake')
    await page.mouse.up()
    await page.waitForTimeout(846)
    await measure('night')
  }
  return result
}
