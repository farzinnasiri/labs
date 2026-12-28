// Look for first-use stalls independently of screenshots and downloads.
export async function profile({page,wait,click}) {
  if(process.env.NO_FADES) await page.addStyleTag({content:'* { transition:none !important }'})
  if(process.env.HIDE_UI) await page.addStyleTag({content:'header,footer{opacity:0!important} *{transition:none!important}'})
  if(process.env.SKIP_DUST) await page.evaluate(()=>{
    const gl=window.lab.scene.gl
    const draw=gl.drawArrays.bind(gl)
    gl.drawArrays=(type,start,count)=>{if(count!==18000)draw(type,start,count)}
  })
  await page.evaluate(()=>{
    const events=window.voiceEvents=[]
    const {scene,state}=window.lab
    let time=0,last=0,mode='',breath=false
    const trace=(event,length=0,t=performance.now())=>{
      events.push([Math.round(t-time),event,Number(length.toFixed(2)),Number(state.progress.toFixed(3)),scene.count])
    }
    const Base=window.AudioContext
    window.AudioContext=class extends Base{
      constructor(opts){
        const at=performance.now()
        super(opts)
        trace('AudioContext',performance.now()-at)
      }
    }
    const get=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia=async(...args)=>{
      const at=performance.now()
      const stream=await get(...args)
      trace('permission',performance.now()-at)
      return stream
    }
    const observer=new PerformanceObserver(entries=>{
      for(const row of entries.getEntries())trace('long task',row.duration,row.startTime)
    })
    observer.observe({entryTypes:['longtask']})
    if(PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')){
      new PerformanceObserver(entries=>{
        for(const row of entries.getEntries()){
          const js=row.scripts.map(s=>s.invoker+' '+Math.round(s.duration)).join(' ')
          trace('long frame '+js,row.duration,row.startTime)
          trace('style + layout',row.startTime+row.duration-row.styleAndLayoutStart,row.styleAndLayoutStart)
        }
      }).observe({type:'long-animation-frame'})
    }
    for(const key of ['draw','setRecipe']){
      const original=scene[key]
      scene[key]=(...args)=>{
        const now=performance.now()
        const result=original(...args)
        if(mode!==document.body.dataset.mode){
          mode=document.body.dataset.mode
          trace(mode)
        }
        if((state.voice>.01)!==breath) {
          breath=state.voice>.01
          trace(breath?'first breath':'last breath')
        }
        if(key==='setRecipe' || performance.now()-now>5) trace(key,performance.now()-now)
        return result
      }
    }
    const loop=t=>{
      if(last && t-last>22) trace('miss',t-last,t)
      last=t
      requestAnimationFrame(loop)
    }
    time=performance.now()
    requestAnimationFrame(loop)
  })
  for(let i=0;i<2;i++){
    await click('record')
    await wait('listening')
    await wait('idle')
    await page.waitForTimeout(360)
    console.log('Recording',i+1,'ms / event / duration / growth / prisms')
    console.table(await page.evaluate(()=>window.voiceEvents.splice(0)))
  }
}

export function traceStart(page){
  return page.addInitScript(()=>{
    const trace=window.startTrace=[]
    function event(name,at=performance.now(),duration=0){
      trace.push({name,at:Math.round(at),ms:+duration.toFixed(1),mode:document.body?.dataset.mode,
        fonts:document.fonts.status,progress:+window.lab?.state?.progress?.toFixed(3)})
    }
    const observer=new PerformanceObserver(entries=>{
      for(const row of entries.getEntries()){
        const scripts=row.scripts?.map(s=>s.invoker+' '+Math.round(s.duration)).join(' ')
        event(row.entryType+' '+(scripts||''),row.startTime,row.duration)
      }
    })
    observer.observe({entryTypes:['longtask','long-animation-frame','paint']})
    const gl=WebGL2RenderingContext.prototype
    let recorded=0
    for(const key of ['drawArrays','drawArraysInstanced','linkProgram','getActiveUniform','texImage2D','getShaderParameter','getProgramParameter','generateMipmap']){
      const original=gl[key]
      gl[key]=function(...args){
        const at=performance.now()
        const res=original.apply(this,args)
        const cost=performance.now()-at
        if(recorded<25 && cost>2) event(key,at,cost)
        return res
      }
    }
    let previous
    function step(t){
      const at=performance.now()
      event('frame '+recorded+' (callback +'+Math.round(at-t)+' ms)',t,previous?t-previous:0)
      previous=t
      if(++recorded<25) requestAnimationFrame(step)
      else observer.disconnect()
    }
    requestAnimationFrame(step)
  })
}
