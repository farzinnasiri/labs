// Runs only in the capture harness. Make real mouse moves via Playwright. Keep
// captures outside the measurement window, since screenshots block the GPU.
export async function profile(page,width,height,phases=false) {
  await page.mouse.move(width*.784,height*.382)
  await page.mouse.down()
  await page.evaluate(()=>{
    const canvas=document.querySelector('canvas'), gl=canvas.getContext('webgl2')
    const clock=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const times=[],moves=[],gpuTimes=[],pending=[]
    const start=performance.now()
    const original=gl.drawArrays
    let pass=0, frame=0, timer=0, last=0, query=null
    function onMove(e) {moves.push([performance.now()-start,e.clientX,e.clientY])}
    function sample(now){
      if(last) times.push(now-last)
      last=now
      timer=requestAnimationFrame(sample)
    }
    function enableGPU() {
      if(!clock)return
      frame = pass = gpuTimes.length = pending.length = 0
      gl.drawArrays=function(...args) {
        // Measure a single prefix per frame. Metal can coalesce passes into
        // one command buffer, so separate simultaneous queries are misleading.
        const end=frame%5
        if(pass===0){
          query=gl.createQuery()
          gl.beginQuery(clock.TIME_ELAPSED_EXT,query)
        }
        original.apply(gl,args)
        if(pass===end){
          gl.endQuery(clock.TIME_ELAPSED_EXT)
          pending.push([pass,query])
        }
        pass++
        if(pass===5) {
          pass=0
          frame++
          while(pending.length&&gl.getQueryParameter(pending[0][1],gl.QUERY_RESULT_AVAILABLE)) {
            const [number,q]=pending.shift()
            const elapsed=gl.getQueryParameter(q,gl.QUERY_RESULT)
            if(!gl.getParameter(clock.GPU_DISJOINT_EXT))gpuTimes.push([number,elapsed*.000001])
            gl.deleteQuery(q)
          }
        }
      }
    }
    window.dragProbe={
      stop(){
        cancelAnimationFrame(timer)
        canvas.removeEventListener('pointermove',onMove)
        return {times,moves:moves.length,duration:performance.now()-start,
          resolution:[canvas.width,canvas.height]}
      },
      enableGPU,
      endGPU(){
        gl.drawArrays=original
        for(const [,q] of pending)gl.deleteQuery(q)
        return {available:!!clock,times:gpuTimes,resolution:[canvas.width,canvas.height]}
      }
    }
    canvas.addEventListener('pointermove',onMove)
    timer=requestAnimationFrame(sample)
  })
  for(const [x,y] of [[.14,.074],[.83,.466],[.52,.83],[.27,.684],[.565,.437]]){
    await page.mouse.move(x*width,y*height,{steps:32})
  }
  const motion=await page.evaluate(()=>window.dragProbe.stop())
  // Match a chosen resting angle across runs, without release momentum.
  await page.waitForTimeout(88)
  await page.mouse.up()
  function summarize(times){
    if(!times.length)return null
    const sorted=times.slice().sort((a,b)=>a-b)
    const p=f=>+(sorted[Math.floor(f*(sorted.length-1))]).toFixed(3)
    return {samples:times.length,mean:+(times.reduce((a,b)=>a+b)/times.length).toFixed(3),
      median:p(.5),p95:p(.95),p99:p(.99),slow:sorted.filter(t=>t>20).length}
  }
  const result={moves:motion.moves,duration:Math.round(motion.duration),resolution:motion.resolution,frameMs:summarize(motion.times)}
  async function measureGpu(action) {
    await page.evaluate(()=>window.dragProbe.enableGPU())
    await action()
    const gpu=await page.evaluate(()=>window.dragProbe.endGPU())
    if(!gpu.available)return null
    const timings=Object.fromEntries(['light','world','throughScatter','throughGlow','total'].map((name,i)=>
      [name,summarize(gpu.times.filter(t=>t[0]===i).map(t=>t[1]))]))
    return {...timings,resolution:gpu.resolution}
  }
  result.gpuPrefixMs=await measureGpu(()=>page.waitForTimeout(1250))
  console.log('Drag probe',JSON.stringify(result))
  if (phases && result.gpuPrefixMs) {
    await page.mouse.down()
    await page.mouse.move(width*.28,height*.86,{steps:10})
    await page.waitForTimeout(150)
    result.gpuWakeMs=await measureGpu(async()=>{
      for (const [x,y] of [[.64,.871],[.75,.802],[.43,.925],[.32,.831]]) {
        await page.mouse.move(width*x,height*y,{steps:19})
      }
    })
    await page.mouse.up()
    await page.waitForTimeout(761)
    result.gpuNightMs=await measureGpu(()=>page.waitForTimeout(1250))
    console.log('Submerged drag and settled night',JSON.stringify([result.gpuWakeMs,result.gpuNightMs]))
  }
  return result
}
