import { interactions, observeArrival, inspectArrival } from './interactions.mjs'
import { sequence, travel, tears } from './sequence.mjs'
import { installCameraFixture, testCamera } from './camera-fixture.mjs'
import { installMicFixture, testMic } from './mic-fixture.mjs'
import { beginProfile } from './profile.mjs'
import { inspectOptics, compareScale, inspectFocus } from './optics.mjs'
import { rehearse } from './rehearsal.mjs'
import { inspectIdle } from './idle.mjs'
import { blinkStrip, inspectCorners } from './strips.mjs'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'

const directory = resolve(process.argv[2] || 'tmp/study')
const request = process.argv[3] || 'study'
const bundles = {
  checks: ['verify','camera','mic'],
  costs: ['bench','middle','macro'],
  exposure: ['bench','middle','macro','travel','arc'],
  look: ['arrival','tears','curate'],
  detail: ['arc','curate'],
  tissue: ['corners','optics'],
  lens: ['focus','optics'],
  performance: ['rehearsal','travel'],
  proof: ['curate','rehearsal'],
  visit: ['nested','sequence','rehearsal','idle'],
}
const desktop = { width: 1440, height: 900 }
const host = '127.0.0.1', port = 5204
const mount = process.env.STUDY_BASE || (request==='nested' || request==='visit' ? '/watching-eye/' : '/')
const server = await preview({
  preview:{ host, port, strictPort: true },
  configFile:false, base:mount, logLevel:'error',
})
let browser
try {
  browser = await chromium.launch({
    channel:'chrome',headless:true,
    args:['--use-angle=metal','--no-first-run','--disable-background-networking'],
  })
  const modes=bundles[request] || [request]
  for(const mode of modes) await capture(mode,modes.length>1 ? resolve(directory,mode) : directory)
} finally {
  await browser?.close()
  await new Promise(resolve=>server.httpServer.close(resolve))
}

async function capture(mode,output) {
  await mkdir(output,{recursive:true})
  const stats={}
  const bench = ['bench','middle','macro','optics','arc','corners','focus','travel'].includes(mode)
  const save = !bench || mode === 'optics'
  const portfolio = mode === 'checkpoint' || mode === 'curate'
  const context = await browser.newContext({viewport:desktop,deviceScaleFactor:2,hasTouch:mode==='verify' || mode==='mic'})
  const arrival = mode==='arrival' || mode==='nested'
  if (arrival) await context.addInitScript(observeArrival)
  if (mode === 'camera') await context.addInitScript(installCameraFixture)
  if (mode === 'mic') {
    // Keep the original microphone-only baseline. The separate sound
    // study checks the live output and microphone together.
    await context.addInitScript(()=>localStorage.setItem('watching-eye:muted','1'))
    await context.addInitScript(installMicFixture)
  }
  const page = await context.newPage()
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('console', m => {
    if (m.text().includes('__local_csp_check__') && m.text().includes('Content Security Policy')) return
    if (['error','warning'].includes(m.type())) console.log(m.type(),m.text())
    if (m.type()==='error') errors.push(m.text())
  })
  page.on('pageerror', e => { console.error(e); errors.push(e.message) })
  const origin='http://' + host + ':' + port
  const outbound=[],local=[]
  page.on('request',req=>{
    if (!/^https?:/.test(req.url())) return
    const url=new URL(req.url())
    if (url.origin!==origin) outbound.push(req.url())
    else if (mode==='nested') local.push(url.pathname)
  })
  await page.goto(origin+mount+'?inspect')
  await page.waitForFunction(()=>window.study?.ready,null,{timeout:8500})
  stats.readyMs=await page.evaluate(()=>performance.now())
  const policy=await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
  assert.match(policy,/connect-src 'none'/)
  await page.waitForTimeout(600)
  stats.details = await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return {
      gpu:ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
      agent:navigator.userAgent,dpr:devicePixelRatio,triangles:study.triangles,size:study.size,
    }
  })
  console.log(stats.details)

  const step = ms => page.evaluate(ms=>study.step(ms),ms)
  const shot = async (name,ms=0) => {
    const frame = await step(ms)
    stats[name] = {...frame,buffer:await page.evaluate(()=>study.size)}
    console.log(name,frame.gaze.map(v=>+v.toFixed(3)),frame.torch.map(v=>+v.toFixed(2)))
    // The study clock can move faster than the browser's real CSS clock.
    // Let normal control fades finish before a native checkpoint capture.
    if (portfolio) await page.waitForTimeout(712)
    if (save) await page.screenshot({path:output+'/'+name+'.png',scale:mode==='checkpoint'?'device':'css'})
  }
  if (arrival) {
    stats.opening=await inspectArrival(page,output)
    console.log(stats.opening)
    if (mode==='nested') {
      assert.ok(local.every(path=>path.startsWith(mount)))
      for (const map of ['orbit','stroma','fold']) assert.ok(local.includes(mount+'materials/'+map+'.webp'))
      stats.local=local
    }
  }
  if (mode === 'camera') {
    stats.blocked = await page.evaluate(async () => {
      const violation = new Promise(resolve => {
        document.addEventListener('securitypolicyviolation',e=>resolve(e.effectiveDirective),{once:true})
        setTimeout(()=>resolve('missing'),800)
      })
      try {
        await fetch('/__local_csp_check__')
        return 'allowed'
      } catch {
        return violation
      }
    })
    assert.equal(stats.blocked,'connect-src')
    stats.camera = await testCamera(page, output)
    console.log(stats.camera)
  }
  if (mode === 'mic') {
    stats.microphone = await testMic(page,output)
    const {reflex,...summary}=stats.microphone
    console.log(summary,{recognizedMs:reflex.recognized})
  }
  if (mode === 'verify') {
    stats.checks=await interactions(page,output)
    console.log(stats.checks)
  }
  if (mode === 'idle') {
    stats.observation=await inspectIdle(page,output)
    console.log(stats.observation.episodes,stats.observation.frames)
  }
  if (mode === 'macro' || mode === 'middle') {
    const steps=mode==='middle' ? 2 : 7
    for(let i=0;i<steps;i++) await page.keyboard.press('=')
    await page.waitForTimeout(900)
    assert.ok(await page.evaluate(steps=>Math.abs(study.eye.zoom-Math.min(2.52,1+.23*steps))<.03,steps))
  }
  await page.evaluate(()=>study.freeze())
  if (['bench','middle','macro'].includes(mode)) {
    const resting=await page.evaluate(compareScale)
    await page.evaluate(()=>study.eye.blinkNow())
    await step(33)
    const closing=await page.evaluate(compareScale)
    await step(530)
    stats.comparison={resting,closing}
    console.log(stats.comparison)
  }
  if (mode === 'edges') {
    // Blink and gaze motion are sampled separately, so a blink cannot hide a bad pose.
    await page.evaluate(()=>{study.eye.nextBlink=1e5;study.eye.lastBlink=study.eye.time})
    const poses = [[7,9],[1432,9],[1432,889],[8,882]]
    for (const [i,[x,y]] of poses.entries()) {
      await page.mouse.move(x,y)
      await shot('edge-'+i,463)
    }
    await page.mouse.move(941,309)
    await step(410)
    await page.mouse.down()
    await shot('16-torch',547)
    await page.mouse.move(1193,437)
    await shot('17-temple',408)
    await page.mouse.move(498,493)
    await shot('18-duct',443)
    await page.mouse.up()
    await page.keyboard.press('Escape')
    await step(1100)
    await page.setViewportSize({width:390,height:844})
    await page.waitForTimeout(120)
    await shot('19-phone',200)
    await page.mouse.move(326,670)
    await shot('20-phone-side',400)
    await page.setViewportSize({width:1160,height:473})
    await page.waitForTimeout(100)
    await page.mouse.move(512,272)
    await shot('21-wide',408)
    await page.setViewportSize(desktop)
    await page.waitForTimeout(100)
  } else if (mode === 'corners') {
    stats.open=await inspectCorners(page,output,'folds')
    await page.mouse.move(417,561)
    await page.mouse.down()
    await step(978)
    stats.inner=await inspectCorners(page,output,'inner')
    await page.mouse.move(1109,469)
    await step(634)
    stats.outer=await inspectCorners(page,output,'outer')
    await page.mouse.up()
    await step(890)
  } else if (mode === 'arc') {
    stats.closure=await blinkStrip(page,output,'blink')
    await page.mouse.move(1113,326)
    await step(410)
    await page.mouse.down()
    await step(830)
    stats.lit=await blinkStrip(page,output,'under-light')
    await page.mouse.up()
    await page.keyboard.press('Escape')
    await step(850)
    for(let i=0;i<7;i++) await page.keyboard.press('=')
    await step(880)
  } else if (mode === 'focus') {
    stats.focus=await inspectFocus(page,output)
    stats.blink=await blinkStrip(page,output,'close-lash')
  } else if (mode === 'optics') {
    stats.comparison=await inspectOptics(page,shot,step)
    console.log(stats.comparison)
  } else if (mode === 'tears') {
    await tears(page,shot,step)
  } else if (mode === 'sequence') {
    stats.reflex=await sequence(page,shot,step)
    console.log(stats.reflex)
  } else if (mode === 'motion') {
    await page.evaluate(()=>study.eye.blinkNow())
    const times = [0,16,30,46,61,83,130,165,190,210,231,251]
    let previous = 0
    for (const t of times) {
      await shot('lid-'+String(t).padStart(3,'0'),t-previous)
      previous = t
    }
  } else if (portfolio) {
    await shot('01-contact',59)
    await page.mouse.move(1272,298)
    await shot('02-attention',451)
    await page.mouse.move(933,379)
    await step(346)
    await page.mouse.down()
    // The light remains off-axis. Capture the first time the eye chooses
    // to look at the viewer instead of the reflection of the lamp.
    await step(2190)
    const met=await page.evaluate(()=>{
      const eye=study.eye
      for(let i=0;i<105;i++) {
        if(eye.time<eye.meetUntil && !eye.blink && eye.contact>.8 && Math.hypot(...eye.look)<.018) return true
        study.step(34)
      }
      return false
    })
    assert.ok(met,'direct gaze during sustained illumination')
    await shot('03-glare')
    for (let i=0;i<7;i++) await page.keyboard.press('=')
    await page.mouse.move(608,574)
    await step(820)
    await page.mouse.up()
    await step(3174)
    for(let i=0;i<24;i++) {
      if (await page.evaluate(()=>!study.eye.blink && Math.abs(study.eye.look[0])<.09)) break
      await step(42)
    }
    await shot('04-close')
    await page.keyboard.press('Escape')
    await step(3264)
    await page.evaluate(()=>study.eye.blinkNow())
    const blink=await page.evaluate(()=>study.eye.blink.duration)
    await shot('05-blink',blink*147)
    await step(630)
    await page.setViewportSize({width:390,height:844})
    await page.waitForTimeout(140)
    await page.mouse.move(207,392)
    await shot('06-portrait',402)
    await page.setViewportSize(desktop)
    await page.waitForTimeout(120)
  } else if (save && !arrival && !['camera','mic','verify','idle','rehearsal'].includes(mode)) {
    await shot('01-regard',210)
    await page.mouse.move(1268,382)
    await shot('02-side',396)
    await page.mouse.move(650,472)
    await page.mouse.down()
    await shot('03-light',990)
    await page.mouse.up()
    await page.mouse.wheel(0,-441)
    await page.waitForTimeout(80)
    await shot('04-near',730)
    await page.keyboard.press('Escape')
    await step(900)
    await page.evaluate(()=>study.eye.blinkNow())
    await shot('05-blink',37)
    await shot('06-shut',49)
    await step(350)
  }
  stats.ext = await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
    return {timer: !!timer, error: gl.getError()}
  })
  console.log(stats.ext)
  const profile = bench && await page.evaluate(beginProfile)
  await page.evaluate(()=>{study.samples.length=0; study.resume()})
  if (mode === 'rehearsal') {
    stats.take=await rehearse(page,output)
    console.log({frames:stats.take.frames,captured:stats.take.samples.length})
  } else if (mode === 'travel') {
    stats.travel=await travel(page)
    console.log(stats.travel)
  } else if (mode === 'edges' || bench) {
    await page.mouse.move(480,370)
    await page.mouse.down()
    await page.mouse.move(1010,530,{steps:49})
    await page.mouse.move(270,374,{steps:63})
    await page.mouse.up()
    if (bench) {
      // Sample a series of full saccades as well as smooth pursuit.
      for (let i=0;i<8;i++) {
        await page.mouse.move(i%2 ? 257 : 1166,i%2 ? 327 : 569)
        await page.waitForTimeout(289)
      }
    }
  }
  await page.waitForTimeout(mode === 'motion' ? 1100 : 3600)
  stats.timing = await page.evaluate(()=>{
    const samples = study.samples.slice(12)
    function summary(a) {
      a.sort((a,b)=>a-b)
      return {
        count:a.length, median:a[Math.floor(.5*a.length)], p95:a[Math.floor(.95*a.length)],
        mean:a.reduce((a,b)=>a+b,0)/a.length, over25:a.filter(x=>x>25).length,
      }
    }
    return {
      rafMs:summary(samples.map(row=>row[0])),submitMs:summary(samples.map(row=>row[1])),
      scale:study.scale, drawingBuffer:study.size,
    }
  })
  if (profile) { stats.profile = await page.evaluate(()=>endProfile()); console.log(stats.profile) }
  console.log(stats.timing)
  if (mode==='verify') {
    await page.goto(origin+mount)
    await page.locator('main.live').waitFor()
    assert.equal(await page.evaluate(()=>typeof window.study),'undefined')
    await page.mouse.move(820,447)
    await page.mouse.down()
    await page.waitForTimeout(774)
    await page.screenshot({path:output+'/public-light.png',scale:'css'})
    await page.mouse.up()
    stats.checks.public=true
    // Exercise the non-interactive first-load path without launching a
    // second browser or disabling acceleration for the previous tests.
    await page.addInitScript(()=>{
      const original=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(kind,...args) {
        return kind==='webgl2' ? null : original.call(this,kind,...args)
      }
    })
    await page.reload()
    await page.locator('main.fallback').waitFor()
    assert.match(await page.locator('#status').textContent(),/WebGL 2/)
    assert.equal(await page.locator('#camera').isVisible(),false)
    assert.equal(await page.locator('#mic').isVisible(),false)
    await page.screenshot({path:output+'/no-webgl.png',scale:'css'})
    stats.checks.simulatedNoWebGL=true
  }
  assert.deepEqual(outbound,[])
  await writeFile(output+'/study.json',JSON.stringify(stats,null,2)+'\n')
  assert.deepEqual(errors,[])
  await context.close()
}
