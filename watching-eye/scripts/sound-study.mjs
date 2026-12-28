import { strict as assert } from 'node:assert'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { installMicFixture } from './mic-fixture.mjs'
import { installProbe, meterSource, asWav } from './output-probe.mjs'

const dir = process.argv[2] || 'tmp/sound-check'
const modes=process.argv.slice(3)
const base='/watching-eye/',host='127.0.0.1',port=5204
const site='http://'+host+':'+port+base
const store=(file,data)=>writeFile(dir+'/'+file+'.json',JSON.stringify(data,null,2)+'\n')
await mkdir(dir,{recursive:true})
const server=await preview({
  base,configFile:false,logLevel:'error',preview:{host,port,strictPort:true},
  plugins:[{
    name:'test-meter',
    configurePreviewServer({middlewares}) {
      middlewares.use((request,response,next)=>{
        if(request.url!==base+'monitor.js') return next()
        response.setHeader('content-type','text/javascript')
        response.end(meterSource)
      })
    },
  }],
})
let browser
try {
  browser=await chromium.launch({channel:'chrome',headless:true,
    args:['--use-angle=metal','--no-first-run','--disable-background-networking']})
  for(const mode of modes.length ? modes : ['controls','mic','demo']) {
    const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2,hasTouch:mode==='controls'})
    if (mode==='mic') await context.addInitScript(installMicFixture)
    await context.addInitScript(installProbe)
    const page=await context.newPage()
    page.setDefaultTimeout(7500)
    const errors=[],requests=[]
    page.on('pageerror',e=>{errors.push(e.message); console.log(e.message)})
    page.on('console',m=>{if(m.type()==='error') {errors.push(m.text());console.log(m.text())}})
    page.on('request',req=>{
      if(req.url().startsWith('http')) requests.push(req.url())
    })
    await page.goto(site+'?inspect')
    await page.waitForFunction(()=>window.study?.ready)
    await page.evaluate(()=>probe.trace())
    await page.waitForTimeout(740)
    const result = await (mode==='mic' ? mic : mode==='controls' ? controls : demo)(page,mode)
    assert.ok(requests.every(url=>url.startsWith(site)),requests)
    assert.deepEqual(errors,[])
    await store(mode,{...result,requests:[...new Set(requests)]})
    console.log(mode,'passed')
    await context.close()
  }
} finally {
  await browser?.close()
  await new Promise(resolve=>server.httpServer.close(resolve))
}

async function controls(page) {
  const button=page.locator('#sound')
  const muted=()=>button.getAttribute('aria-label')
  const running=()=>page.waitForFunction(()=>probe.context?.state==='running' && probe.master.gain.value>.98)
  const suspended=()=>page.waitForFunction(()=>probe.context?.state==='suspended' && probe.master.gain.value===0)
  const files=()=>page.evaluate(()=>performance.getEntriesByType('resource').filter(
    x=>/\/(?:air|touch|window)-/.test(x.name)).map(x=>[x.name,x.startTime,x.encodedBodySize]))
  assert.equal(await muted(),'Mute sound')
  assert.equal(await page.evaluate(()=>probe.contexts),0)
  const early=await files()
  assert.equal(early.length,1)
  assert.ok(early[0][1]>300)
  await page.mouse.move(840,415)
  await page.mouse.down()
  await running()
  await page.waitForFunction(()=>probe.events.some(e=>e.type==='room'))
  const first=await page.evaluate(()=>probe.events[0])
  console.log('first',first)
  assert.equal(first.type,'down')
  await page.mouse.up()
  await page.waitForTimeout(310)
  const downloads=await files()
  assert.equal(downloads.length,3)
  await page.keyboard.press('m')
  await suspended()
  assert.equal(await muted(),'Unmute sound')
  await page.reload()
  await page.locator('main.live').waitFor()
  await page.mouse.click(545,420)
  await page.waitForTimeout(600)
  assert.deepEqual(await files(),[])
  assert.equal(await muted(),'Unmute sound')
  assert.equal(await page.evaluate(()=>probe.contexts),0)
  await button.click()
  await running()
  assert.equal(await muted(),'Mute sound')
  await page.waitForFunction(()=>probe.events.some(e=>e.type==='room'))
  await page.evaluate(()=>{
    Object.defineProperty(document,'hidden',{value:true,configurable:true})
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await suspended()
  await page.evaluate(()=>{
    delete document.hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await running()
  await page.mouse.move(980,332)
  await page.waitForTimeout(530)
  await page.screenshot({path:dir+'/speaker.png',scale:'device'})
  await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#sound')).opacity)<.01)
  await running()
  await page.setViewportSize({width:390,height:844})
  await page.mouse.move(198,421)
  await page.waitForTimeout(601)
  await page.screenshot({path:dir+'/portrait.png',scale:'device'})
  await button.tap()
  await suspended()
  await page.waitForTimeout(330)
  await page.screenshot({path:dir+'/muted.png',scale:'device'})
  assert.equal(await muted(),'Unmute sound')
  await page.keyboard.down('m')
  await page.keyboard.down('m')
  await page.keyboard.up('m')
  await running()
  assert.equal(await muted(),'Mute sound')
  const contexts=await page.evaluate(()=>probe.contexts)
  assert.equal(contexts,1)
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')))
  await suspended()
  await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')))
  await running()
  return {first,downloads,contexts}
}

async function mic(page) {
  // Feed the REAL speaker node into the synthetic microphone at +12 dB.
  // Force a steady barrage of taps and explicit blinks before adding wind.
  await page.mouse.move(612,466)
  await page.mouse.down()
  await page.waitForFunction(()=>probe.events.some(e=>e.type==='room'))
  await page.mouse.up()
  await page.waitForTimeout(320)
  await page.locator('#mic').click()
  await page.waitForFunction(()=>study.mic==='on')
  await page.evaluate(()=>{
    const c=probe.context, input=fixture.synth
    const tap=probe.echo=c.createMediaStreamDestination()
    probe.master.connect(tap)
    const source=input.createMediaStreamSource(tap.stream)
    const boost=input.createGain()
    boost.gain.value=4
    const meter=input.createAnalyser()
    meter.fftSize=2048
    source.connect(boost).connect(meter).connect(fixture.mix)
    const samples=new Float32Array(meter.fftSize)
    const active=probe.result={peak:0,spur:0,wind:0}
    const read=()=>{
      meter.getFloatTimeDomainData(samples)
      for (const x of samples) active.peak=Math.max(active.peak,Math.abs(x))
      if (study.eye.puff) active.spur++
      active.wind=Math.max(active.wind,study.eye.wind)
      probe.raf=requestAnimationFrame(read)
    }
    read()
  })
  await page.waitForTimeout(360)
  for(let i=0;i<16;i++){
    await page.mouse.move(i%2 ? 270 : 1060,465)
    await page.mouse.down()
    if (i%4===0) await page.evaluate(()=>study.eye.blinkNow())
    await page.waitForTimeout(84)
    await page.mouse.up()
    await page.waitForTimeout(76)
  }
  await page.waitForTimeout(340)
  const check=await page.evaluate(()=>{
    cancelAnimationFrame(probe.raf)
    return {...probe.result,outputs:fixture.outputs,requests:fixture.requests}
  })
  console.log('feedback',check)
  assert.ok(check.peak>.012)
  assert.equal(check.spur,0)
  assert.equal(check.wind,0)
  assert.equal(check.outputs,1)
  assert.equal(check.requests.length,1)
  const gust=await page.evaluate(()=>new Promise(resolve=>{
    const start=performance.now()
    let count=0,last=null,latency=null,strongest=0
    const tick=()=>{
      const elapsed=performance.now()-start
      fixture.wind.gain.value=elapsed<510 ? 1 : 0
      if(study.eye.puff && !last) { count++; latency??=elapsed }
      last=study.eye.puff
      strongest=Math.max(strongest,study.eye.wind)
      if(elapsed<1820) requestAnimationFrame(tick)
      else resolve({count,latency,strongest})
    }
    tick()
  }))
  console.log('gust',gust)
  assert.equal(gust.count,1)
  assert.ok(gust.latency>65 && gust.latency<400 && gust.strongest>.43)
  await page.keyboard.press('Escape')
  await page.waitForFunction(()=>study.mic==='off' && fixture.microphone.every(track=>track.readyState==='ended'))
  await page.evaluate(async()=>{
    for(const track of probe.echo.stream.getTracks()) track.stop()
    await fixture.synth.close()
  })
  return {check,gust}
}

async function demo(page,mode) {
  // Trusted gestures drive the ordinary animation loop throughout.
  await page.keyboard.press('ArrowLeft')
  await page.waitForFunction(()=>probe.events.some(e=>e.type==='room'))
  await page.evaluate(()=>probe.record())
  const start=performance.now()
  const at=t=>page.waitForTimeout(Math.max(0,1000*t-(performance.now()-start)))
  const wheel=await page.evaluate(()=>68*devicePixelRatio)
  await at(.28)
  await page.mouse.move(689,443)
  await at(.55)
  await page.mouse.down()
  await at(1.05)
  await page.mouse.move(358,479,{steps:32})
  await page.mouse.move(1097,329,{steps:61})
  await at(4.23)
  await page.mouse.up()
  await at(4.57)
  if (mode==='sync') {
    await page.mouse.wheel(0,-5*wheel)
    await at(5.3)
    await page.mouse.move(290,530)
    await page.waitForTimeout(100)
    await page.mouse.move(1175,322,{steps:2})
    await at(6.6)
  } else {
    await at(5.74)
    for (let i=0;i<8;i++) {
      await at(5.74+.17*i)
      await page.mouse.wheel(0,-wheel)
    }
    await at(7.84)
    await page.mouse.move(505,512,{steps:36})
    await at(8.82)
    await page.mouse.move(921,480,{steps:19})
    await at(9.37)
    await page.mouse.down()
    await at(10.21)
    await page.mouse.move(584,407,{steps:72})
    await at(12.32)
    await page.mouse.up()
    await at(14.20)
    await page.mouse.move(1179,336,{steps:46})
    await at(15.16)
    await page.mouse.move(241,512,{steps:4})
    await at(16.76)
    for(let i=0;i<8;i++) {
      await at(16.76+.15*i)
      await page.mouse.wheel(0,wheel)
    }
    await at(18.64)
    await page.mouse.move(420,511,{steps:19})
    await at(19.09)
    await page.mouse.down()
    await at(19.54)
    await page.mouse.move(848,364,{steps:29})
    await at(20.27)
    await page.mouse.up()
    await at(21.86)
    await page.mouse.move(190,452,{steps:5})
    await at(22.18)
    await page.mouse.move(1250,314,{steps:4})
    await at(26.77)
  }
  await page.keyboard.press('m')
  await page.waitForFunction(()=>probe.context.state==='suspended')
  const {raw,events,zero,rate,base,output}=await page.evaluate(()=>probe.finish())
  const data = asWav(raw,rate)
  await writeFile(dir+'/'+mode+'.wav',data)
  const cues=events.filter(e=>e.type!=='room').map(e=>({
    ...e, relative:+(e.at-zero).toFixed(3),
    lagMs:e.heard===undefined ? null : +((e.heard-e.mark)*1000).toFixed(2)
  }))
  const length=(data.length-44)/rate/4
  console.log({rate,length,base,output})
  console.table(cues.map(({type,relative,offset,lagMs})=>({type,relative,offset,lagMs})))
  assert.ok(cues.some(e=>e.type==='lash') && cues.some(e=>e.type==='air'))
  return {length,rate,base,output,zero,cues}
}
