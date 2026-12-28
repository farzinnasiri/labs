// Dev-only measurement of render submission through GPU completion. Each
// batch ends with a one-pixel readback. This is a relative cost experiment,
// separate from frame cadence under Chrome's usual compositor scheduling.
export async function cost(page){
  return page.evaluate(async()=>{
    const {scene,state,stage}=window.lab
    stage.pause()
    const {gl}=scene
    const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    const readout=new Uint8Array(4)
    function sync(){
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,readout)
    }
    const original={
      drawArrays:gl.drawArrays,
      drawArraysInstanced:gl.drawArraysInstanced,
      generateMipmap:gl.generateMipmap,
    }
    const options={...state}
    // The full-screen triangles in order are sky and optical composite.
    let skip='',triangle=0
    gl.drawArrays=function(type,...args) {
      const area=type===gl.POINTS?'motes':triangle++===0?'sky':'lens'
      if(skip!==area) original.drawArrays.call(this,type,...args)
    }
    gl.drawArraysInstanced=function(type,...args){
      const area=type===gl.POINTS?'sparkles':'ice'
      if(skip!==area) original.drawArraysInstanced.call(this,type,...args)
    }
    gl.generateMipmap=function(...args){
      if(skip!=='mips') original.generateMipmap.call(this,...args)
    }
    let count=0
    function batch(frames) {
      const start=performance.now()
      for(let i=0;i<frames;i++) {
        options.z=state.z+(count++%18)*.003
        triangle=0
        scene.draw(options)
      }
      sync()
      return (performance.now()-start)/frames
    }
    try{
      batch(4)
      const times=Object.fromEntries(['full','lens','sky','mips','ice','sparkles','motes'].map(k=>[k,[]]))
      for(let trial=0;trial<3;trial++) {
        for(const name of Object.keys(times)){
          skip=name
          times[name].push(+batch(9).toFixed(3))
          await new Promise(resolve=>requestAnimationFrame(resolve))
        }
      }
      const result={}
      for(const [name,measurements] of Object.entries(times)) result[name]=measurements.sort((a,b)=>a-b)[1]
      skip=''
      async function gpuBatch(mode) {
        if(!timer) return null
        const batchState={...options}
        if(mode==='macro') batchState.zoom=2.2
        if(mode==='growing'){
          batchState.progress=.61
          batchState.zoom=1.09
          batchState.voice=.93
          batchState.pulse=.47
          batchState.accent=.72
        }
        // Warm the render targets outside of the timed interval.
        scene.draw(batchState)
        sync()
        const query=gl.createQuery()
        gl.beginQuery(timer.TIME_ELAPSED_EXT,query)
        for(let i=0;i<24;i++){
          triangle=0
          if(mode==='growing') batchState.progress+=.012
          batchState.z+=.002
          scene.draw(batchState)
        }
        gl.endQuery(timer.TIME_ELAPSED_EXT)
        gl.flush()
        let gpu=null
        for(let i=0;i<48;i++){
          await new Promise(resolve=>requestAnimationFrame(resolve))
          if(!gl.getQueryParameter(query,gl.QUERY_RESULT_AVAILABLE)) continue
          if(!gl.getParameter(timer.GPU_DISJOINT_EXT))
            gpu=+(gl.getQueryParameter(query,gl.QUERY_RESULT)/24e6).toFixed(3)
          break
        }
        gl.deleteQuery(query)
        return gpu
      }
      const gpuMs={}
      for(const mode of ['idle','growing','macro']) gpuMs[mode]=await gpuBatch(mode)
      return {ms:result,glError:gl.getError(),width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,gpuMs}
    } finally {
      Object.assign(gl,original)
      stage.resume()
    }
  })
}
