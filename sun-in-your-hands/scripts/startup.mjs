import assert from 'node:assert/strict'
import path from 'node:path'

export async function startup(page, args) {
  await page.addInitScript(()=>{
    new MutationObserver((changes,observer)=>{
      const canvas=document.querySelector('canvas')
      if (canvas?.dataset.ready && !window.readyTime) window.readyTime=performance.now()
      if (canvas?.dataset.detail) {
        window.fullTime=performance.now()
        observer.disconnect()
      }
    }).observe(document,{subtree:true,attributes:true,attributeFilter:['data-ready','data-detail']})
  })
  if(args.includes('--network')){
    // A cold 16 Mbit/s connection with 80 ms latency. Chromium throttling
    // models network transfer here, not a physical phone's CPU or GPU.
    const client=await page.context().newCDPSession(page)
    await client.send('Network.enable')
    await client.send('Network.setCacheDisabled',{cacheDisabled:true})
    await client.send('Network.emulateNetworkConditions',{
      offline:false,latency:80,downloadThroughput:2_000_000,uploadThroughput:625_000
    })
  }
  if(args.includes('--damaged')){
    await page.route('**/atlas/material.webp',r=>
      r.fulfill({status:200,contentType:'image/webp',body:'incomplete'}))
  }
  if(args.includes('--save-data')) {
    await page.addInitScript(()=>{
      Object.defineProperty(navigator.connection,'saveData',{ value:true })
    })
  }
}

export async function earlyGrab(page,directory) {
  const {width,height}=page.viewportSize()
  await page.mouse.move(width*.565,height*.417)
  await page.mouse.down()
  await page.mouse.move(width*.46,height*.305,{steps:8})
  await page.waitForTimeout(143)
  const state=await page.evaluate(()=>{
    const canvas=document.querySelector('canvas'), gl=canvas.getContext('webgl2')
    const program=gl.getParameter(gl.CURRENT_PROGRAM)
    const value=name=>gl.getUniform(program,gl.getUniformLocation(program,name))
    return { land:canvas.dataset.detail??'initial', hand:value('held'), sun:Array.from(value('sun')),
      atMs:Math.round(performance.now()), error:gl.getError() }
  })
  assert.equal(state.error,0)
  assert.ok(state.hand>.85)
  assert.ok(Math.abs(state.sun[0]-.46)<.003 && Math.abs(state.sun[1]-.305)<.003)
  assert.equal(state.land,'initial')
  console.log('Early grab passed',state)
  await page.screenshot({path:path.join(directory,'first-grab.png'),scale:'css'})
  await page.mouse.move(width*.565,height*.417,{steps:5})
  await page.waitForTimeout(82)
  await page.mouse.up()
  await page.waitForFunction(()=>performance.now()>=2000)
  await page.screenshot({path:path.join(directory,'first-two-seconds.png'),scale:'css'})
  return state
}

// Keep moving while each detailed texture is decoded and uploaded. This test
// includes the handover in its frame timings, unlike the steady-state sweep.
export async function loadingDrag(page) {
  const {width,height}=page.viewportSize()
  await page.mouse.move(width*.565,height*.417)
  await page.mouse.down()
  await page.evaluate(()=>{
    let last=0,id=0,handover=null
    const frames=[],canvas=document.querySelector('canvas')
    function sample(time){
      if(last)frames.push(time-last)
      if(canvas.dataset.detail && handover===null)handover=frames.length
      last=time
      id=requestAnimationFrame(sample)
    }
    id=requestAnimationFrame(sample)
    window.endLoadingDrag=()=>{
      cancelAnimationFrame(id)
      const gl=canvas.getContext('webgl2')
      const program=gl.getParameter(gl.CURRENT_PROGRAM)
      const current=name=>gl.getUniform(program,gl.getUniformLocation(program,name))
      return {frames,handover,sun:Array.from(current('sun')),hand:current('held')}
    }
  })
  let x=0,y=0
  for(let i=1;i<=240;i++){
    const t=i*Math.PI/120
    x=.565+.307*Math.sin(t)
    y=.417-.192*Math.sin(2*t)
    await page.mouse.move(x*width,y*height)
  }
  await page.waitForTimeout(153)
  const {frames,handover,sun,hand}=await page.evaluate(()=>window.endLoadingDrag())
  assert.ok(hand>.95 && Math.abs(x-sun[0])<.003 && Math.abs(y-sun[1])<.003)
  assert.ok(handover>0 && handover<frames.length,'the detail transfer did not finish during the moving grab')
  await page.mouse.up()
  const sorted=frames.slice().sort((a,b)=>a-b)
  const round=n=>+n.toFixed(2)
  const stats={events:240,samples:frames.length,handover,sun,hand,
    median:round(sorted[Math.floor(sorted.length/2)]),p95:round(sorted[Math.floor(sorted.length*.95)]),
    max:round(sorted.at(-1)),slow:frames.filter(t=>t>20).length,
    aroundHandover:frames.slice(handover-4,handover+4).map(round)}
  console.log('Streaming drag',stats)
  return stats
}

// Hold one large texture back, then lose the graphics context. The old
// transfer must be abandoned, even if it completes after the replacement.
export async function interruptTransfer(page) {
  let release, stalled=false
  const blocked=new Promise(resolve=>{release=resolve})
  await page.route('**/atlas/normal.webp',async route=>{
    if(!stalled){
      stalled=true
      await blocked
    }
    await route.continue()
  })
  return async()=>{
    const {width,height}=page.viewportSize()
    try {
      await page.mouse.click(width*.38,height*.23)
      await page.waitForTimeout(369)
      assert.ok(stalled)
      assert.equal(await page.locator('canvas[data-detail]').count(),0)
      await page.evaluate(()=>{
        const gl=document.querySelector('canvas').getContext('webgl2')
        window.transferLoss=gl.getExtension('WEBGL_lose_context')
        window.transferLoss.loseContext()
      })
      await page.waitForFunction(()=>!document.querySelector('canvas[data-ready]'))
      await page.waitForTimeout(137)
      await page.evaluate(()=>window.transferLoss.restoreContext())
      await page.waitForFunction(()=>!!document.querySelector('canvas[data-detail="full"]'))
    } finally {
      release()
    }
    await page.waitForTimeout(112)
    const result=await page.evaluate(()=>{
      const canvas=document.querySelector('canvas'),gl=canvas.getContext('webgl2')
      const program=gl.getParameter(gl.CURRENT_PROGRAM)
      const sun=gl.getUniform(program,gl.getUniformLocation(program,'sun'))
      return {x:sun[0],y:sun[1],level:canvas.dataset.detail,error:gl.getError()}
    })
    assert.equal(result.error,0)
    assert.equal(result.level,'full')
    assert.ok(Math.abs(result.x-.38)<.003 && Math.abs(result.y-.23)<.003)
    console.log('Context replaced during high detail transfer',result)
    await page.keyboard.press('Home')
  }
}
