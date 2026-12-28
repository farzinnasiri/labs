import { water } from './check-water.mjs'
import { inputTiming } from './check-input-timing.mjs'
import { recovery } from './check-recovery.mjs'
import { travel } from './check-travel.mjs'
import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { opening } from './check-opening.mjs'
import { layout } from './check-layout.mjs'
import { motion } from './check-motion.mjs'
import { interactions } from './check-interactions.mjs'

const args = new Set(process.argv.slice(2))
const prod = args.has('--prod')
const config = {host:'127.0.0.1',port:5201,strictPort:true}
const folder = process.env.SHOTS || '.work/views'
await mkdir(folder,{recursive:true})
const server = prod ? await preview({preview:config,logLevel:'error'}) : await createServer({server:config,logLevel:'error'})
if (!prod) await server.listen()
let browser
const errors = []
const sleepFrames = (page,n) => page.evaluate(count=>new Promise(resolve=>{
  function next(){if(--count>0) requestAnimationFrame(next); else resolve()}
  requestAnimationFrame(next)
}),n)
const percentile = (a,p) => {
  const sorted = a.slice().sort((x,y)=>x-y)
  const v = sorted[Math.floor(p*(sorted.length-1))]
  return Number.isFinite(v) ? +v.toFixed(3) : null
}
const summary = a=>({n:a.length,p50:percentile(a,.5),p95:percentile(a,.95),mean:a.length?+(a.reduce((x,y)=>x+y,0)/a.length).toFixed(3):null})
const reports = []
const scenes = {
  first: [
    ['cape',{id:'cape'}],['cape-day',{id:'cape',hour:12}],['cape-night',{id:'cape',hour:22.3}],
    ['venice',{id:'venice'}], ['venice-20',{id:'venice',day:152,hour:20.1}],
    ['lake',{id:'harbour'}],['ocean',{id:'ocean'}],['bridge',{id:'bridge'}],
  ],
}

try {
  browser = await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=metal']})
  const page = await browser.newPage({viewport:{width:+process.env.WIDTH||1440,height:+process.env.HEIGHT||900},deviceScaleFactor:2,hasTouch:args.has('--opening') || args.has('--smoke') || args.has('--water')})
  page.on('console',msg=>{
    if (msg.type()==='error' || msg.text().includes('GL_INVALID')) errors.push(msg.text())
    if (['error','warning'].includes(msg.type())) console.log(msg.type(),msg.text().slice(0,800))
  })
  page.on('pageerror',error=>{errors.push(error.message); console.error(error)})
  page.on('response',resp=>{
    if (resp.status()>=400) errors.push(resp.status()+' '+resp.url())
  })
  page.on('request',req=>{
    if (/^https?:/.test(req.url()) && !req.url().startsWith('http://127.0.0.1:5201/')) errors.push('External request '+req.url())
  })
  page.on('requestfailed',req=>console.log('failed',req.url(),req.failure()))
  if (args.has('--opening')) await opening(page,folder)
  await page.goto('http://127.0.0.1:5201/?inspect&site=venice'+(process.env.SCALE?'&scale='+process.env.SCALE:''),{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.rings && window.rings.details(),null,{timeout:10000})
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(430)
  console.log('Chrome',browser.version(), await page.evaluate(()=>{
    const gl=document.querySelector('canvas').getContext('webgl2')
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'Unknown GPU'
  }))
  if (args.has('--water')) await water(page,folder)
  if (args.has('--travel')) await travel(page,folder)
  if (args.has('--smoke')) await interactions(page,folder)
  if (args.has('--input')) await inputTiming(page,folder,summary)
  if (args.has('--motion')) await motion(page,folder)
  if (args.has('--layout')) await layout(page,folder)
  if (args.has('--recovery')) await recovery(page,folder)
  const shots = ['--water','--input','--recovery','--travel','--opening','--smoke','--motion','--layout'].some(flag=>args.has(flag)) ? [] : process.env.SCENES ? JSON.parse(process.env.SCENES) : scenes.first
  let hidden = false
  for (const [name,{viewport,...opts}] of shots) {
    if (viewport) {
      await page.setViewportSize({width:viewport[0],height:viewport[1]})
      await sleepFrames(page,3)
    }
    const selected = await page.evaluate(async o=>{
      await window.rings.setView(o)
      return window.rings.state.site.id
    },opts)
    if (opts.id && opts.id!==selected) throw Error('Failed to select '+opts.id+' for '+name)
    if (opts.hide!==undefined && opts.hide!==hidden) {
      hidden = opts.hide
      await page.waitForTimeout(410)
    }
    await sleepFrames(page,4)
    const details = await page.evaluate(()=>window.rings.details())
    console.log(name,details)
    if (!args.has('--no-shots')) {
      const ext=args.has('--png')?'png':'jpg'
      await page.screenshot({path:path.join(folder,name+'.'+ext),scale:args.has('--native')?'device':'css',...(ext==='jpg'?{quality:94}:{})})
    }
    if ((reports.length===0 || args.has('--each')) && !args.has('--quick')) {
      await page.evaluate(()=>{window.rings.play(true);window.rings.reset()})
      await sleepFrames(page,Number(process.env.FRAMES)||125)
      const {frameTimes,cpuTimes,gpuTimes,...other}=await page.evaluate(()=>{window.rings.play(false);return window.rings.stats()})
      const report = {name,viewport:page.viewportSize(),...other,raf:summary(frameTimes.slice(5)),cpu:summary(cpuTimes.slice(5)),gpu:summary(gpuTimes.slice(5))}
      console.log(JSON.stringify(report))
      if (report.glError) errors.push('WebGL error '+report.glError+' at '+name)
      reports.push(report)
    }
  }
  if (reports.length) await writeFile(path.join(folder,'timings.json'),JSON.stringify(reports,null,2)+'\n')
  if (errors.length) throw Error(errors.join('\n'))
} finally {
  await browser?.close()
  await server.close()
}
