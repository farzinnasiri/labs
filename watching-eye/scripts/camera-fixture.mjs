import { strict as assert } from 'node:assert'

// Install before navigation. The only possible video source in this test
// is the drawing below. The machine's real camera API is never called.
export function installCameraFixture() {
  const panel = document.createElement('canvas')
  panel.width = 320
  panel.height = 240
  const ctx=panel.getContext('2d')
  const fixture = window.fixture = {
    requests: [], tracks: [], mode: 'allow', x: .5, hue: 0, exposure: 0,
    stopped() { return this.tracks.every(t=>t.readyState==='ended') },
  }
  function draw() {
    ctx.fillStyle = '#d7e3ed'
    ctx.fillRect(0,0,320,240)
    ctx.fillStyle = '#2c3742'
    ctx.fillRect(25,0,18,240)
    ctx.fillRect(0,20,320,14)
    ctx.fillStyle = '#a69886'
    ctx.fillRect(249,10,102,230)
    ctx.fillStyle = '#26323b'
    ctx.beginPath()
    ctx.arc(160,118,35,0,2*Math.PI)
    ctx.fill()
    ctx.beginPath()
    ctx.ellipse(160,239,74,80,0,0,Math.PI*2)
    ctx.fill()
    if (fixture.exposure) {
      ctx.fillStyle=fixture.exposure>0 ? 'white' : 'black'
      ctx.globalAlpha=Math.abs(fixture.exposure)
      ctx.fillRect(0,0,320,240)
      ctx.globalAlpha=1
    }
    if (fixture.x < .45) {
      ctx.fillStyle = fixture.hue++%2 ? '#202731' : '#fafeff'
      ctx.fillRect(320*fixture.x,97,46,74)
    }
  }
  draw()
  setInterval(draw, 88)
  Object.defineProperty(navigator,'mediaDevices',{value: {
    async getUserMedia(constraints) {
      fixture.requests.push(constraints)
      if (fixture.mode==='deny') throw new DOMException('Denied by fixture','NotAllowedError')
      if (fixture.mode==='delay') await new Promise(resolve=>{ fixture.grant=resolve })
      const stream=panel.captureStream(16)
      fixture.tracks.push(...stream.getTracks())
      return stream
    }
  }})
}

export async function testCamera(page, output) {
  const button = page.locator('#camera')
  const wake = async()=>{ await page.mouse.move(1300,810); await page.waitForTimeout(70) }
  const checkStops = async()=>{
    assert.ok(await page.evaluate(()=>fixture.stopped() && study.camera==='off' && study.eye.reflection===0))
  }
  const shot = name=>page.screenshot({path:output+'/'+name+'.png',scale:'css'})
  assert.equal(await page.evaluate(()=>fixture.requests.length),0)
  await wake()
  await button.click({timeout:1700})
  await page.waitForFunction(()=>study.camera==='on' && study.eye.reflection>.85,null,{timeout:3500})
  assert.equal(await page.evaluate(()=>fixture.requests[0].audio),false)
  await page.waitForFunction(()=>study.eye.time > study.eye.returnAt+.25 && study.eye.upper===0,null,{timeout:4600})
  await shot('visitor')
  const light=async(value,delay)=>{
    await page.evaluate(v=>{fixture.exposure=v},value)
    await page.waitForTimeout(delay)
    if (!value) return
    await page.waitForFunction(()=>study.eye.upper<.01)
    await shot(value<0 ? 'dark' : 'bright')
    // Test the image as well as the pupil. Sample a small patch of skin
    // above the inner corner, outside the reflected camera and gaze.
    return page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>{
      const sample=document.createElement('canvas')
      sample.width=sample.height=16
      const ctx=sample.getContext('2d')
      const canvas=document.querySelector('#eye')
      ctx.drawImage(canvas,canvas.width*.108,canvas.height*.224,
        canvas.width*.07,canvas.height*.12,0,0,16,16)
      const rgb=ctx.getImageData(0,0,16,16).data
      let level=0
      for(let i=0;i<rgb.length;i+=4) level+=rgb[i]+2*rgb[i+1]+rgb[i+2]
      resolve({room:study.eye.ambient,pupil:study.eye.pupil,skin:level/rgb.length})
    })))
  }
  const dark=await light(-.94,2400)
  const bright=await light(.84,1800)
  assert.ok(dark.room<.13 && bright.room>.8)
  assert.ok(dark.pupil>bright.pupil+.037)
  assert.ok(bright.skin>1.17*dark.skin && dark.skin>15,JSON.stringify({dark,bright}))
  await light(0,390)
  await page.evaluate(()=>{fixture.x=.13})
  await page.waitForFunction(()=>study.eye.look[0]>.19 && study.eye.upper===0,null,{timeout:2500})
  await shot('moving')
  await page.evaluate(()=>{study.samples.length=0})
  await page.waitForTimeout(2240)
  const timing=await page.evaluate(()=>{
    const frames=study.samples.slice(10)
    const raf=frames.map(x=>x[0]).sort((a,b)=>a-b)
    const cpu=frames.map(x=>x[1]).sort((a,b)=>a-b)
    return {
      n:raf.length, p50:raf[Math.floor(.5*raf.length)],p95:raf[Math.floor(.95*raf.length)],
      submitP95:cpu[Math.floor(.95*cpu.length)], over25:raf.filter(ms=>ms>25).length,
    }
  })
  await button.click()
  await checkStops()
  await page.evaluate(()=>{fixture.mode='deny'})
  await button.click()
  await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Camera off'))
  await checkStops()
  await shot('refused')
  await page.evaluate(()=>{fixture.mode='delay'})
  await button.click()
  await page.waitForFunction(()=>study.camera==='waiting')
  await button.click()
  await page.evaluate(()=>fixture.grant())
  await page.waitForTimeout(150)
  await checkStops()
  await page.evaluate(()=>{fixture.mode='allow'})
  await button.click()
  await page.waitForFunction(()=>study.camera==='on')
  await page.keyboard.press('Escape')
  await checkStops()
  await wake()
  await button.click()
  await page.waitForFunction(()=>study.camera==='on')
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await checkStops()
  await page.evaluate(()=>{
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await wake()
  await button.click()
  await page.waitForFunction(()=>study.camera==='on')
  await page.evaluate(()=>fixture.tracks.at(-1).dispatchEvent(new Event('ended')))
  await checkStops()
  assert.match(await page.locator('#notice').textContent(),/disconnected/)

  await wake()
  await button.click()
  await page.waitForFunction(()=>study.camera==='on')
  const loss=await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    window.fakeLoss=gl.getExtension('WEBGL_lose_context')
    if (!fakeLoss) return false
    fakeLoss.loseContext()
    return true
  })
  if (loss) {
    await page.waitForFunction(()=>!study.ready)
    await checkStops()
    await page.waitForTimeout(186)
    await page.evaluate(()=>fakeLoss.restoreContext())
    await page.waitForFunction(()=>study.ready)
    await checkStops()
  } else {
    await button.click()
    await checkStops()
  }
  const results=await page.evaluate(()=>({
    requests:fixture.requests.length,streams:fixture.tracks.length,
    closed:fixture.stopped(),audio:fixture.requests.some(request=>request.audio),
  }))
  assert.deepEqual(results,{requests:7,streams:6,closed:true,audio:false})
  return {...results,contextLoss:loss,timing,dark,bright}
}
