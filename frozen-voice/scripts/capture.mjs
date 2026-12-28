import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import {resilience,responsive} from './resilience.mjs'
import {mobile,sustained,gift} from './interaction.mjs'
import {voiceQA,grainQA} from './audio-qa.mjs'
import {profile,traceStart} from './profile.mjs'
import {sequence} from './sequence.mjs'
import {cost} from './cost.mjs'
import {labelPlates,stability} from './stability.mjs'
import {lightingSweep} from './optics.mjs'
import {examples} from './fixtures.mjs'
import {analysePCM,summarize} from '../src/sound.js'
import {toRecipe,encodeRecipe} from '../src/recipe.js'

const flags=process.argv.slice(2)
const has=arg=>flags.includes('--'+arg)
const prod=has('prod')
const fakeMic=has('sequence-mic')||has('mic')||has('flow')||has('audio')||has('profile')||has('live')
const out=path.resolve(flags.find(a=>!a.startsWith('--')) || '.cache')
const options={host:'127.0.0.1',port:5205,strictPort:true}
const base=prod && has('subpath')?'/frozen-voice/':'/'
const url='http://127.0.0.1:5205'+base
const server=prod ? await preview({base,preview:options}) : await createServer({server:options})
if(!prod) await server.listen()
let browser
try {
  await mkdir(out,{recursive:true})
  const args=['--use-angle=metal','--no-first-run','--disable-background-networking']
  if(fakeMic) args.push('--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture='+path.resolve('.cache/audio/'+(process.env.MIC || 'daniel')+'.wav')+'%noloop')
  browser=await chromium.launch({channel:'chrome',headless:true,args})
  const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:2,
    permissions:fakeMic?['microphone']:[]})
  // Check copied links without modifying the system clipboard.
  await context.addInitScript(()=>{navigator.clipboard.writeText=async link=>{window.copied=link}})
  const page=await context.newPage()
  const errors=[]
  page.setDefaultTimeout(10500)
  page.on('pageerror',err=>{errors.push(err.message);console.error(err)})
  page.on('console',msg=>{if(msg.type()!=='debug') console.log(msg.type(),msg.text())})
  page.on('request',req=>{if(!req.url().startsWith(url) && !req.url().startsWith('blob:')) errors.push(req.url())})
  const frames = async count => page.evaluate(count=>new Promise(resolve=>{
    const values=[]
    let old
    function step(t){
      if(old) values.push(t-old)
      old=t
      if(values.length<count) return requestAnimationFrame(step)
      values.sort((a,b)=>a-b)
      const ms=x=>Math.round(x*100)/100
      resolve({frames:count,mean:ms(values.reduce((a,b)=>a+b)/count),
        median:ms(values[Math.floor(count*.5)]),p95:ms(values[Math.floor(count*.95)]),
        max:ms(values.at(-1)),long:values.filter(f=>f>20).length})
    }
    requestAnimationFrame(step)
  }),count)
  const shot=async(name,scale=has('full')?'device':'css')=>{
    await frames(3)
    const file=path.join(out,name+'.png')
    await page.screenshot({path:file,scale})
    console.log(file)
  }
  const wait=mode=>page.waitForFunction(mode=>document.body.dataset.mode===mode,mode)
  const click=id=>page.locator('#'+id).click()
  const report=label=>page.evaluate(()=>{
    const canvas=document.querySelector('canvas'), gl=canvas.getContext('webgl2')
    const debug=gl.getExtension('WEBGL_debug_renderer_info')
    return {size:[canvas.width,canvas.height],renderer:gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),
      aa:gl.getContextAttributes().antialias,prisms:window.lab?.scene?.count,glError:gl.getError(),
      state:document.body.dataset.mode,title:document.querySelector('#title').textContent,
      status:document.querySelector('#status').textContent}
  }).then(data=>{
    console.log(label,data)
    assert.equal(data.glError,0)
    return data
  })
  const share=async()=>{
    await click('share')
    const link=await page.evaluate(()=>window.copied)
    assert.ok(link.startsWith(locationBase()+'#') && link.split('#')[1].length===63)
    return link
  }
  function locationBase(){return url}
  if(!prod && has('stability')) await labelPlates(page)
  if(has('trace-start')) await traceStart(page)
  if(has('startup')) await page.addInitScript(()=>{
    window.openingFrames=[]
    function record(t){
      window.openingFrames.push([t,document.body?.dataset.mode,window.lab?.state.progress])
      if(window.openingFrames.length<220) requestAnimationFrame(record)
    }
    requestAnimationFrame(record)
  })
  await page.goto(url+(process.env.QUERY || ''))
  await wait('idle')
  await page.evaluate(()=>document.fonts.ready)
  if(has('opening')){
    const start=Date.now()
    for(const t of [0,430,810,1390]) {
      await page.waitForTimeout(Math.max(0,start+t-Date.now()))
      await shot('opening-'+t)
    }
  }
  await page.waitForTimeout(305)
  if(errors.length) throw Error(errors.join('\n'))
  await report('Initial')
  console.log('rAF in ms',await frames(120))
  if(has('startup')){
    const timing=await page.evaluate(()=>{
      const sample=window.openingFrames.filter(([,mode])=>mode==='idle').slice(0,121)
      const delta=sample.slice(1).map(([time],i)=>+(time-sample[i][0]).toFixed(2))
      return {firstIdle:Math.round(sample[0][0]),firstMotion:Math.round(sample.find(([,,progress])=>progress>.57)?.[0])||undefined,n:delta.length,
        p95:delta.slice().sort((a,b)=>a-b)[Math.floor(.95*delta.length)],max:Math.max(...delta),
        over20:delta.map((ms,i)=>({frame:i,ms})).filter(f=>f.ms>20)}
    })
    console.log('Initial load',timing)
  }
  if(has('trace-start')) console.table(await page.evaluate(()=>window.startTrace))
  await shot('first')
  if(!prod && has('stability')) await stability({page,out,extended:has('extended')})
  if(has('live')){
    await click('record')
    await wait('listening')
    console.log('First 144 recording intervals without screenshots',await frames(144))
    await wait('idle')
    assert.equal((await report('First take')).title,'Your voice')
    await page.waitForTimeout(300)
  }
  if(has('portraits') && !has('live')){
    await page.mouse.dblclick(917,326)
    await page.waitForTimeout(730)
    await shot('detail')
    await page.keyboard.press('Escape')
    await page.mouse.move(709,438)
    await page.waitForTimeout(580)
  }
  if(!prod && has('sequence')){
    const suite={page,wait,click,shot}
    await sequence(suite,'love','play',2000)
    await sequence(suite,'hello','next',1650)
    await sequence(suite,'laugh','next',3430)
  }
  if(!prod && has('sequence-mic')) await sequence({page,wait,click,shot},'live','record',4430)
  if(has('story')){
    if(has('live') || has('sequence') || has('sequence-mic')){
      await page.goto(url)
      await wait('idle')
      await page.waitForTimeout(2110)
    }
    assert.equal(await page.locator('#title').textContent(),'“I love you”')
    if(!prod) console.table(await page.evaluate(async()=>{
      const clips=await Promise.all([0,1,2].map(n=>window.lab.example(n)))
      return clips.map(({offset,seconds,gain,audio})=>({offset,seconds,gain,source:audio.duration}))
    }))
    await click('play')
    await wait('playing')
    const then=Date.now()
    for(const t of [460,730,960,1260,1510,1665,1890]){
      await page.waitForTimeout(Math.max(0,t+then-Date.now()))
      await shot('play-'+t)
    }
    await wait('idle')
    await page.mouse.move(716,447)
    await page.waitForTimeout(460)
    await shot('love')
    await click('next')
    await wait('playing')
    await page.waitForTimeout(730)
    await shot('hello-motion')
    await wait('idle')
    await page.mouse.move(716,447)
    await page.waitForTimeout(460)
    await shot('hello')
    await click('next')
    await wait('playing')
    await page.waitForTimeout(1590)
    await shot('laugh-motion')
    await wait('idle')
    await page.mouse.move(716,447)
    await page.waitForTimeout(460)
    await shot('laugh')
  }
  if(!prod && has('profile')) await profile({page,wait,click})
  if(!prod && has('grain')) await grainQA(page)
  if(has('audio')) await voiceQA({page,wait,click,share,report,frames,shot})
  if(!prod && process.env.HABIT){
    const sample=(await examples())[process.env.HABIT]
    const recipe=toRecipe(sample.frames)
    await page.evaluate(r=>window.lab.stage.setRecipe(r),recipe)
    await page.waitForTimeout(475)
    await shot('habit')
    console.log('Set voice fixture for budget test',process.env.HABIT)
  }
  if(!prod && has('budget')) console.log('Synchronized batches omitting each named pass',await cost(page))
  if(has('flow')||has('mic')) {
    await click('record')
    await wait('listening')
    assert.equal(await page.locator('#mic').isVisible(),false)
    const then=Date.now()
    const live=frames(104)
    for(const t of [450,1250,2200]){
      await page.waitForTimeout(Math.max(0,t+then-Date.now()))
      await shot('mic-'+t)
    }
    console.log('recording rAFs incl screenshots',await live)
    await wait('idle')
    await page.mouse.move(716,447)
    await page.waitForTimeout(400)
    const result=await report('Mic result')
    assert.equal(result.title,'Your voice')
    await shot('voice')
    if(has('portraits')){
      await page.mouse.dblclick(760,350)
      await page.waitForTimeout(710)
      await shot('voice-detail')
      await page.keyboard.press('Escape')
      await page.mouse.move(709,438)
      await page.waitForTimeout(580)
    }
  }
  if(has('flow')||has('export')) {
    const download=page.waitForEvent('download')
    await click('save')
    const target=path.resolve('.cache/test-export.png')
    await (await download).saveAs(target)
    const png=await readFile(target)
    assert.equal(png.readUInt32BE(16),2400)
    assert.equal(png.readUInt32BE(20),2400)
    console.log('PNG',png.byteLength)
    await page.route(url+'test-export.png',route=>route.fulfill({path:target}))
    await page.evaluate(async src=>{
      const img=new Image()
      img.id='qa-photo'
      img.src=src
      await img.decode()
      if(img.naturalWidth!==2400 || img.naturalHeight!==2400) throw Error('Bad export')
      img.style='position:fixed;inset:0;width:100%;height:100%;object-fit:contain;z-index:10;background:black'
      document.body.append(img)
    },url+'test-export.png')
    await shot('export-check')
    await page.evaluate(()=>document.getElementById('qa-photo').remove())
  }
  if(has('gift')) await gift({page,wait,shot,share,report,url})
  if(has('flow')){
    const link=await share()
    await page.goto(link)
    await page.reload()
    await wait('idle')
    assert.equal((await report('Shared')).title,'Shared with you')
    assert.equal(await share(),link)
    await page.goto(url)
    await page.reload()
    await wait('idle')
    await click('play')
    await wait('playing')
    await page.waitForTimeout(880)
    await shot('sample-playing')
    await wait('idle')
    await click('next')
    await wait('idle')
    await page.mouse.move(712,417)
    await page.waitForTimeout(455)
    await shot('hello')
    await click('next')
    await wait('idle')
    await page.mouse.move(680,438)
    await page.waitForTimeout(455)
    await shot('laugh')
    if(has('portraits')){
      await page.setViewportSize({width:390,height:844})
      await page.waitForTimeout(480)
      await shot('laugh-phone')
      await page.setViewportSize({width:1440,height:900})
    }
    let repeated
    for(let i=0;i<2;++i){
      await page.locator('#file').setInputFiles('.cache/audio/short.wav')
      await wait('playing')
      await wait('idle')
      const tag=await share()
      if(repeated) assert.equal(tag,repeated)
      repeated=tag
    }
    const short=(await examples()).short
    assert.equal(repeated,url+'#'+encodeRecipe(toRecipe(short.frames)))
    console.log('File twice matched byte-for-byte, also matches standalone JS')
    await page.setViewportSize({width:390,height:844})
    await page.waitForTimeout(320)
    await shot('mobile')
    await click('about')
    await shot('about')
    await page.keyboard.press('Escape')
    await page.setViewportSize({width:844,height:390})
    await shot('landscape')
    await report('Finished')
  }
  if(has('sustained')) await sustained({page,wait,shot,click,frames,report})
  if(has('resilience')) await resilience({page,wait,shot,report,click,url})
  if(has('mobile')) await mobile({page,wait,shot,url,click})
  if(has('responsive')) await responsive({page,shot,url})
  if(!prod && has('sweep')) await lightingSweep({page,shot})
  if(!prod && has('cycle')) await lightingSweep({page,shot},true)
  if(!prod && has('traits')){
    const clips=await page.evaluate(async()=>{
      const clips=await Promise.all([0,1,2].map(n=>window.lab.example(n)))
      return clips.map(({audio},i)=>{
        const pcm=new Float32Array(audio.length)
        for(let c=0;c<audio.numberOfChannels;c++){
          const channel=audio.getChannelData(c)
          for(let n=0;n<pcm.length;n++)pcm[n]+=channel[n]/audio.numberOfChannels
        }
        return [['love','hello','laugh'][i],Array.from(pcm),audio.sampleRate]
      })
    })
    const human=Object.fromEntries(clips.map(([name,pcm,rate])=>[name,{frames:analysePCM(pcm,rate)}]))
    await writeFile('.cache/sample-frames.json',JSON.stringify(human))
    console.table(Object.fromEntries(Object.entries(human).map(([name,{frames}])=>
      [name,summarize(frames.filter(f=>f.db>-59).slice(0,13))])))
  }
  if(!prod && has('voices')){
    await page.setViewportSize({width:1440,height:900})
    await frames(4)
    const recipes=Object.entries(await examples()).map(([name,{frames}])=>[name,toRecipe(frames)])
    console.log(await page.evaluate(async recipes=>{
      const {state,scene,freeze,example}=window.lab
      const samples=await Promise.all([0,1,2].map(n=>example(n)))
      recipes.splice(3,1)
      recipes.push(...samples.map((sample,i)=>[['I love you','hello','laughter'][i],sample.recipe]))
      freeze()
      const photo=document.createElement('canvas')
      photo.width=2160
      photo.height=1350
      photo.style='position:fixed;inset:0;width:100%;height:100%;z-index:100'
      const ctx=photo.getContext('2d')
      const counts={}
      recipes.forEach(([name,recipe],i)=>{
        counts[name]=[scene.setRecipe(recipe),...['width','plate','feather','heart'].map(k=>+recipe[k].toFixed(2))]
        scene.draw({...state,light:undefined,x:-.17,y:-.09,z:-.15,zoom:1.04})
        const x=i%3*720,y=Math.floor(i/3)*450
        ctx.drawImage(scene.gl.canvas,x,y,720,450)
        ctx.fillStyle='white'
        ctx.font='25px system-ui'
        ctx.fillText(name,x+24,y+419)
      })
      document.body.append(photo)
      return counts
    },recipes))
    await shot('voices')
    await page.evaluate(()=>{document.querySelector('canvas:last-of-type').remove();window.lab.scene.setRecipe(window.lab.current.recipe)})
  }
  if(!prod && has('study')){
    for(const [name,opts] of [
      ['macro',{x:.45,y:-.39,z:-.34,zoom:1.75}],
      ['wide',{x:-.07,y:.04,z:.032,zoom:.99,recipe:{seed:1358,width:.84,feather:.34,density:.21,plate:.82,heart:.65}}],
      ['fern',{x:-.26,y:.17,z:.27,zoom:1,recipe:{seed:324,width:.18,feather:1,density:.78,plate:.08,heart:.23}}],
      ['growing',{progress:.61}],
    ]){
      await page.evaluate(opts=>{
        const {state,freeze,stage,study}=window.lab
        freeze()
        Object.assign(state,opts)
        if(opts.recipe) stage.setRecipe({...study,...opts.recipe})
        window.studyFrame=window.studyFrame||function repeat(){
          stage.scene.draw(state)
          requestAnimationFrame(repeat)
        }
        if(!window.drew){window.drew=true;window.studyFrame()}
      },opts)
      await shot(name)
    }
  }
  if(errors.length) throw Error(errors.join('\n'))
} finally {
  await browser?.close()
  await server.close()
}
