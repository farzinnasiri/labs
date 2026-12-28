import assert from 'node:assert/strict'

// Sample total elapsed GPU time on real display frames while the pointer is
// moving. Do not repeat renders, re-use timestamps or capture screenshots here.
export async function visitor(page) {
  const {width,height}=page.viewportSize()
  await page.mouse.move(width*.565,height*.417)
  await page.mouse.down()
  await page.evaluate(()=>{
    const canvas=document.querySelector('canvas'), gl=canvas.getContext('webgl2')
    const clock=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const draw=gl.drawArrays
    let pass=0, frame=0, query, cadence=0, active=null, prev=0, raf, moves=0
    const queue=[]
    const rows=[]
    function onMove(){moves++}
    canvas.addEventListener('pointermove',onMove)
    function sample(now){
      if(active && prev)active.dt.push(now-prev)
      prev=now
      raf=requestAnimationFrame(sample)
    }
    function collect(){
      while(queue.length && gl.getQueryParameter(queue[0].query,gl.QUERY_RESULT_AVAILABLE)){
        const {query,row}=queue.shift()
        const dt=gl.getQueryParameter(query,gl.QUERY_RESULT)*.000001
        if(!gl.getParameter(clock.GPU_DISJOINT_EXT))row.gpu.push(+dt.toFixed(3))
        gl.deleteQuery(query)
      }
    }
    window.visit={
      start(name,interval){
        cadence=interval
        active={name,interval,dt:[],gpu:[],firstMove:moves}
        rows.push(active)
        frame=0
        prev=0
        if(!clock || !cadence)return
        gl.drawArrays=function(...args){
          if(!pass && !(frame%cadence)){
            query=gl.createQuery()
            gl.beginQuery(clock.TIME_ELAPSED_EXT,query)
          }
          draw.apply(gl,args)
          if(++pass===5){
            if(query){
              gl.endQuery(clock.TIME_ELAPSED_EXT)
              queue.push({query,row:active})
              query=null
            }
            pass=0
            frame++
            collect()
          }
        }
      },
      stop(){
        gl.drawArrays=draw
        active.moves=moves-active.firstMove
        active.buffer=[canvas.width,canvas.height]
        active=null
      },
      end(){
        cancelAnimationFrame(raf)
        canvas.removeEventListener('pointermove',onMove)
        collect()
        for(const entry of queue)gl.deleteQuery(entry.query)
        return rows
      }
    }
    raf=requestAnimationFrame(sample)
  })
  // Repeat exactly the same motion, first at ordinary frame pacing without
  // touching WebGL, then sample a full frame every fourth frame or every frame.
  const path=[[.332,.351],[.643,.419],[.758,.384],[.565,.417]]
  const run=async(name,cadence,curve)=>{
    await page.evaluate(([name,interval])=>window.visit.start(name,interval),[name,cadence])
    for(const [x,y] of curve)await page.mouse.move(width*x,height*y,{steps:36})
    await page.evaluate(()=>window.visit.stop())
    await page.waitForTimeout(137)
  }
  await run('goldNoQuery',0,path)
  await run('goldSparse',4,path)
  await run('goldPerFrame',1,path)
  await page.mouse.move(.565*width,.849*height,{steps:21})
  await run('wakeSparse',4,[[.25,.875],[.562,.855],[.842,.838],[.565,.849]])
  await page.mouse.up()
  const records=await page.evaluate(()=>window.visit.end())
  const summarize=data=>{
    const sorted=data.slice().sort((a,b)=>a-b)
    const p=f=>sorted.length?+sorted[Math.floor((sorted.length-1)*f)].toFixed(3):null
    return {samples:data.length,median:p(.5),p95:p(.95),p99:p(.99),max:p(1),over20:sorted.filter(n=>n>20).length}
  }
  for(const record of records){
    assert.equal(record.moves,144)
    record.frameMs=summarize(record.dt)
    record.gpuMs=summarize(record.gpu)
    delete record.dt
    delete record.firstMove
    console.log(record.name,record.frameMs,record.gpuMs,record.buffer)
  }
  return records
}
