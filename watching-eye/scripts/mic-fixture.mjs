import { strict as assert } from 'node:assert'
import { writeFile } from 'node:fs/promises'

// The browser never has access to a physical device in this test. A
// generated stream feeds the real Web Audio analyser through getUserMedia.
// Nothing is connected to system audio, including the calibration tone.
export function installMicFixture() {
  const Audio=window.AudioContext
  const fixture=window.fixture={
    requests:[], microphone:[], video:[], contexts:[], outputs:0, mode:'allow',
    stopped() {
      return this.microphone.every(t=>t.readyState==='ended') &&
        this.video.every(t=>t.readyState==='ended') &&
        this.contexts.every(c=>c.state==='closed')
    },
  }
  window.AudioContext=class extends Audio {
    constructor(...args) {
      super(...args)
      fixture.contexts.push(this)
    }
  }
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(node,...args) {
    if (node===this.context.destination) fixture.outputs++
    return connect.call(this,node,...args)
  }

  function windTunnel() {
    const ctx=fixture.synth=new Audio()
    const buffer=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate)
    const noise=buffer.getChannelData(0)
    let seed=672, previous=0
    for(let i=0;i<noise.length;i++) {
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      previous=.897*previous+.103*(seed/2147483648-1)
      noise[i]=previous
    }
    const source=ctx.createBufferSource()
    source.buffer=buffer
    source.loop=true
    const tone=ctx.createOscillator()
    tone.frequency.value=277
    const wind=fixture.wind=ctx.createGain(), pitch=fixture.pitch=ctx.createGain()
    wind.gain.value=pitch.gain.value=0
    const output=fixture.mix=ctx.createGain()
    source.connect(wind).connect(output)
    tone.connect(pitch).connect(output)
    source.start()
    tone.start()
  }
  Object.defineProperty(navigator,'mediaDevices',{value:{
    async getUserMedia(constraints) {
      fixture.requests.push(constraints)
      if (constraints.video) {
        const panel=document.createElement('canvas')
        panel.width=320
        panel.height=240
        const video=panel.captureStream(12)
        const ctx=panel.getContext('2d')
        ctx.fillStyle='#ffecd1'
        ctx.fillRect(0,0,320,240)
        fixture.video.push(...video.getTracks())
        return video
      }
      if (fixture.mode==='deny') throw new DOMException('Refused','NotAllowedError')
      if (fixture.mode==='delay') await new Promise(resolve=>{ fixture.grant=resolve })
      if (!fixture.synth) windTunnel()
      await fixture.synth.resume()
      const sink=fixture.synth.createMediaStreamDestination()
      fixture.mix.disconnect()
      fixture.mix.connect(sink)
      fixture.microphone.push(...sink.stream.getTracks())
      return sink.stream
    },
  }})
}

async function gust(page,output) {
  const data=await page.evaluate(()=>new Promise(resolve=>{
    const source=document.querySelector('#eye')
    const ctx=document.createElement('canvas').getContext('2d',{alpha:false})
    const w=334,h=146
    ctx.canvas.width=w*4
    ctx.canvas.height=h*6
    ctx.imageSmoothingQuality='high'
    const eye=study.eye,frames=[]
    const start=performance.now()
    fixture.wind.gain.value=1
    let recognized=null
    function sample() {
      const ms=Math.round(performance.now()-start)
      if (ms>=557) fixture.wind.gain.value=0
      if (eye.puff && recognized===null) recognized=ms
      const i=frames.length
      if (ms>=i*51) {
        const x=i%4*w,y=Math.floor(i/4)*h
        const sw=source.width,sh=source.height
        ctx.drawImage(source,sw*.104,sh*.192,sw*.792,sh*.548,x,y,w,h)
        ctx.font='11px monospace'
        ctx.fillStyle='rgba(6,4,0,.7)'
        ctx.fillRect(x,y,104,16)
        ctx.fillStyle='#ffd2aa'
        ctx.fillText(ms+'ms '+Math.round(eye.upper*100)+'%',x+5,y+12)
        frames.push({ms,closure:+eye.upper.toFixed(3),wind:+eye.wind.toFixed(3),tears:+eye.water.toFixed(3)})
      }
      if (frames.length<24) requestAnimationFrame(sample)
      else resolve({recognized,frames,image:ctx.canvas.toDataURL('image/jpeg',.915)})
    }
    requestAnimationFrame(sample)
  }))
  const {image,...result}=data
  await writeFile(output+'/gust.jpg',Buffer.from(image.split(',')[1],'base64'))
  assert.ok(result.recognized>67 && result.recognized<425,'the sustained wind should trigger a reflex')
  assert.ok(result.frames.filter(f=>f.ms<result.recognized).every(f=>f.closure===0))
  assert.ok(result.frames.some(f=>f.closure>.98 && f.wind>.5))
  assert.ok(result.frames.at(-1).tears>.29)
  return result
}

export async function testMic(page,output) {
  const button=page.locator('#mic'), camera=page.locator('#camera')
  const capture=name=>page.screenshot({path:output+'/'+name+'.png',scale:'css'})
  const wake=async()=>{ await page.mouse.move(172,689); await page.waitForTimeout(70) }
  const start=async()=>{
    await wake()
    await button.click()
    await page.waitForFunction(()=>study.mic==='on')
  }
  const stopped=async()=>page.waitForFunction(()=>study.mic==='off' && fixture.stopped())
  assert.deepEqual(await page.evaluate(()=>[fixture.requests.length,fixture.contexts.length]),[0,0])
  await wake()
  await button.hover()
  await page.waitForTimeout(470)
  await capture('offer')
  assert.equal(await page.evaluate(()=>fixture.requests.length),0)
  await button.click()
  await page.waitForFunction(()=>study.mic==='on')
  assert.equal(await button.getAttribute('aria-pressed'),'true')
  assert.match(await button.textContent(),/Stop mic/)
  await page.waitForTimeout(468)
  await capture('listening')
  await page.evaluate(()=>{fixture.pitch.gain.value=.08})
  await page.waitForTimeout(516)
  await page.evaluate(()=>{fixture.pitch.gain.value=0})
  assert.equal(await page.evaluate(()=>study.eye.puff),null)
  await page.waitForTimeout(246)
  // Wait out any spontaneous blink so the measured closure can be
  // attributed to pressure, without modifying the running simulation.
  await page.waitForFunction(()=>!study.eye.blink && study.eye.nextBlink-study.eye.time>.72)
  const reflex=await gust(page,output)
  await page.waitForFunction(()=>!study.eye.puff && study.eye.upper===0)
  await button.click()
  await stopped()

  await page.evaluate(()=>{fixture.mode='deny'})
  await wake()
  await button.click()
  await page.locator('#puff').waitFor()
  await stopped()
  assert.match(await page.locator('#notice').textContent(),/Mic off/)
  await capture('refused')
  const count=await page.evaluate(()=>fixture.requests.length)
  await page.locator('#puff').click()
  await page.waitForFunction(()=>study.eye.puff && study.eye.upper>.91)
  assert.equal(await page.evaluate(()=>fixture.requests.length),count)

  await page.evaluate(()=>{fixture.mode='delay'})
  await wake()
  await button.click()
  await page.waitForFunction(()=>study.mic==='waiting')
  await button.click()
  await page.evaluate(()=>fixture.grant())
  await page.waitForFunction(()=>fixture.microphone.length>=2)
  await stopped()
  await page.evaluate(()=>{fixture.mode='allow'})
  await button.focus()
  await page.keyboard.press('Space')
  await page.waitForFunction(()=>study.mic==='on')
  assert.equal(await page.evaluate(()=>study.eye.held),false)
  await page.keyboard.press('Escape')
  await stopped()

  await start()
  await camera.click()
  await page.waitForFunction(()=>study.camera==='on' && study.mic==='on')
  await button.click()
  await page.waitForFunction(()=>study.mic==='off' && study.camera==='on')
  await start()
  await camera.click()
  await page.waitForFunction(()=>study.camera==='off' && study.mic==='on')
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await stopped()
  await page.evaluate(()=>{
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await start()
  await page.evaluate(()=>fixture.microphone.at(-1).dispatchEvent(new Event('ended')))
  await stopped()
  assert.match(await page.locator('#notice').textContent(),/disconnected/)
  await start()
  const loss=await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    window.fakeLoss=gl.getExtension('WEBGL_lose_context')
    if(!fakeLoss) return false
    fakeLoss.loseContext()
    return true
  })
  if (loss) {
    await page.waitForFunction(()=>!study.ready)
    await stopped()
    await page.waitForTimeout(160)
    await page.evaluate(()=>fakeLoss.restoreContext())
    await page.waitForFunction(()=>study.ready)
  } else await button.click()
  await stopped()
  await page.setViewportSize({width:390,height:844})
  await page.waitForTimeout(133)
  await wake()
  await page.waitForTimeout(444)
  await capture('portrait-controls')
  await button.tap()
  await page.waitForFunction(()=>study.mic==='on')
  await page.waitForTimeout(250)
  await capture('portrait-active')
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
  await stopped()
  await page.setViewportSize({width:1440,height:900})
  const summary=await page.evaluate(async()=>{
    await fixture.synth.close()
    return {
      requests:fixture.requests.length, audioTracks:fixture.microphone.length,
      videoTracks:fixture.video.length, contexts:fixture.contexts.length,
      combined:fixture.requests.some(r=>r.video && r.audio),
      outputs:fixture.outputs, closed:fixture.stopped(),
    }
  })
  assert.ok(summary.closed && !summary.combined && summary.outputs===0)
  assert.equal(summary.audioTracks,summary.contexts-1)
  assert.equal(summary.videoTracks,1)
  return {...summary,contextLoss:loss,reflex}
}
