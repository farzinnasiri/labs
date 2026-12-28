// One bounded, headless browser job. From the project root run under ../heavy.
import { burst } from './burst.mjs'
import { visitor } from './visitor.mjs'
import { constrainDevice, budget } from './budget.mjs'
import { gestures } from './gesture.mjs'
import { handover } from './handover.mjs'
import { startup, earlyGrab, loadingDrag, interruptTransfer } from './startup.mjs'
import { instrument, lifecycle } from './lifecycle.mjs'
import { sweep } from './sweep.mjs'
import { profile } from './profile.mjs'
import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const args=process.argv.slice(2)
const opt=(name, fallback)=>args.find(s=>s.startsWith('--'+name+'='))?.split('=')[1] ?? fallback
const prod=args.includes('--prod')
const folder=opt('out','.work/check')
const deviceScaleFactor=Number(opt('dpr',2))
const width=Number(opt('width',1440)),height=Number(opt('height',900))
const directory=path.resolve(folder)
await mkdir(directory,{recursive:true})
const host={host:'127.0.0.1',port:5202,strictPort:true}
const base=opt('base','/')
const vite=prod ? await preview({preview:host,base}) : await createServer({server:host,base})
if(!prod)await vite.listen()
let browser
try {
  browser=await chromium.launch({
    channel:'chrome',headless:true,
    ignoreDefaultArgs:args.includes('--qa')?['--disable-backgrounding-occluded-windows','--disable-renderer-backgrounding','--disable-background-timer-throttling']:[],
    args:['--use-angle=metal','--no-first-run','--disable-background-networking']
  })
  const context=await browser.newContext({
    viewport:{width,height},deviceScaleFactor,hasTouch:args.includes('--touch')||args.includes('--qa'),
    reducedMotion:args.includes('--still')?'reduce':'no-preference'
  })
  const page=await context.newPage()
  const limited=args.includes('--limited')
  if(args.includes('--qa')||args.includes('--fixed')||limited) await instrument(page,args.includes('--fixed'),limited)
  const errors=[]
  page.on('request',req=>{
    if((args.includes('--save-data')||limited) && /\/atlas\/(?!crests|shore)/.test(req.url())) errors.push('Unexpected detail transfer '+req.url())
    if(!['127.0.0.1',''].includes(new URL(req.url()).hostname)) errors.push('Unexpected request '+req.url())
  })
  page.setDefaultTimeout(11000)
  page.on('pageerror',err=>{errors.push(err.message);console.error(err)})
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text())
    if(['warning','error'].includes(m.type()))console.log(m.text())
  })
  page.on('requestfailed',r=>console.log('Request failed',r.url(),r.failure()))
  const url='http://127.0.0.1:5202'+base
  const interrupt=args.includes('--interrupt')?await interruptTransfer(page):null
  const swap=args.includes('--handover')?await handover(page,directory):null
  if(args.includes('--budget'))await constrainDevice(page)
  await startup(page,args)
  await page.goto(url)
  const ready=page.locator('canvas[data-ready]')
  await page.waitForFunction(()=>document.querySelector('canvas[data-ready]')||!document.querySelector('#status')?.hidden)
  if(errors.length) throw new Error(errors[0])
  await ready.waitFor()
  if(interrupt)await interrupt()
  if(swap)await swap()
  const grab=args.includes('--network')?await earlyGrab(page,directory):null
  const streamingDrag=args.includes('--network')&&args.includes('--stream-drag')?await loadingDrag(page):null
  const level=limited||args.includes('--damaged')||args.includes('--save-data')?'first':'full'
  await page.locator('canvas[data-detail="'+level+'"]').waitFor()
  const info=await page.evaluate(()=>{
    const canvas=document.querySelector('canvas'), gl=canvas.getContext('webgl2')
    const debug=gl.getExtension('WEBGL_debug_renderer_info')
    return {
      readyMs: Math.round(window.readyTime), detailMs: Math.round(window.fullTime),
      level:canvas.dataset.detail,width:canvas.width,height:canvas.height,
      renderer:debug?gl.getParameter(debug.UNMASKED_RENDERER_WEBGL):'unavailable',
      devicePixelRatio,
      float:Boolean(gl.getExtension('EXT_color_buffer_float')),
      shaderErrors:gl.getError()
    }
  })
  if(limited && Math.max(info.width,info.height)>2048)throw new Error('Exceeded the simulated render target limit')
  console.log('Ready',info)
  if (grab || level==='first') {
    await writeFile(path.join(directory,'startup.json'),JSON.stringify({prod,width,height,info,grab,streamingDrag,errors},null,2)+'\n')
  }
  async function shot(name){
    if(args.includes('--bench')) return
    if(args.includes('--sun-detail')){
      const [x,y]=await page.evaluate(()=>{
        const gl=document.querySelector('canvas').getContext('webgl2')
        const program=gl.getParameter(gl.CURRENT_PROGRAM)
        return Array.from(gl.getUniform(program,gl.getUniformLocation(program,'sun')))
      })
      const clip={x:Math.max(0,Math.round(width*x)-175),y:Math.max(0,Math.round(height*y)-105),width:350,height:210}
      await page.screenshot({path:path.join(directory,name+'-sun.png'),clip})
      return
    }
    if(args.includes('--detail')) {
      const area={x:Math.floor(width*.53),y:Math.floor(height*.427),width:Math.floor(width*.46),height:Math.floor(height*.37)}
      await page.screenshot({path:path.join(directory,name+'-village.png'),clip:area})
      return
    }
    await page.screenshot({path:path.join(directory,name+'.png'),scale:args.includes('--native')?'device':'css',timeout:12000})
    console.log('Captured',name)
  }
  async function drag(x,y){
    await page.mouse.move(width*x,height*y,{steps:6})
    await page.waitForTimeout(162)
  }
  await page.waitForTimeout(317)
  await shot('01-gold')
  if(args.includes('--budget')){
    const levels=await budget(page)
    await writeFile(path.join(directory,'budget.json'),JSON.stringify(levels,null,2)+'\n')
  } else if(args.includes('--gestures')){
    await gestures(page,directory)
  } else if(args.includes('--visitor')) {
    const records=await visitor(page)
    await writeFile(path.join(directory,'visitor.json'),JSON.stringify({prod,width,height,info,records},null,2)+'\n')
  } else if(args.includes('--burst')) {
    const throughput=await burst(page,args.includes('--phases'))
    await writeFile(path.join(directory,'throughput.json'),JSON.stringify(throughput,null,2)+'\n')
  } else if(args.includes('--qa')) {
    await lifecycle(page,shot)
  } else if(args.includes('--idle')){
    for(const seconds of [3,8,14,21]){
      await page.waitForFunction(t=>performance.now()>t*1000,seconds)
      await shot('idle-'+seconds)
      console.log('Hint opacity at '+seconds+'s',await page.locator('#hint').evaluate(e=>getComputedStyle(e).opacity))
    }
  } else if(['--sweep','--limb','--shadow','--water'].some(flag=>args.includes(flag))){
    const mode=['limb','shadow','water'].find(flag=>args.includes('--'+flag))
    await sweep(page,width,height,directory,mode)
  } else if(args.includes('--touch')){
    const cdp=await page.context().newCDPSession(page)
    const touch=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:width*x,y:height*y}]})
    await touch('touchStart',.565,.417)
    for(let i=1;i<=16;i++) await touch('touchMove',.565+i*.012,.417+i*.028)
    await touch('touchEnd')
    await page.waitForTimeout(335)
    await shot('touch-night')
    await page.touchscreen.tap(width*.32,height*.235)
    await page.waitForTimeout(350)
    await shot('touch-return')
  } else {
    await page.mouse.move(.565*width,.417*height)
    await page.mouse.down()
    await drag(.493,.159)
    await shot('02-noon')
    await drag(.553,.493)
    await shot('03-ridge')
    await drag(.467,.742)
    await shot('04-dusk')
    await drag(.419,.865)
    await page.mouse.up()
    await page.waitForTimeout(540)
    await shot('05-night')
    if(!args.includes('--quick')){
      await page.mouse.move(.438*width,.871*height)
      await page.mouse.down()
      await drag(.784,.382)
      await page.mouse.up()
      await shot('06-return')
      const stats=await page.evaluate(async () => {
        const dt=[]
        let last=0
        while(dt.length<120){
          const now=await new Promise(r=>requestAnimationFrame(r))
          if(last)dt.push(now-last)
          last=now
        }
        dt.sort((a,b)=>a-b)
        return { samples:dt.length,mean:dt.reduce((s,n)=>s+n,0)/dt.length,median:dt[60],p95:dt[114],slow:dt.filter(x=>x>20).length }
      })
      console.log('Frame ms',stats)
      const dragTiming=args.includes('--profile')?await profile(page,width,height,args.includes('--phases')):null
      await writeFile(path.join(directory,'metrics.json'),JSON.stringify({prod,width,height,info,stats,dragTiming,errors},null,2)+'\n')
    }
  }
  if(errors.length)throw new Error('Browser errors: '+errors.join('\n'))
} finally {
  await browser?.close()
  await vite.close()
}
