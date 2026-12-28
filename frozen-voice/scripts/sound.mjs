// Run after scripts/voices.sh and pnpm build. Capture only the stereo output
// bus, never the microphone. The tap and silent sink exist only in this test.
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {mkdir, writeFile} from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'

const folder='progress/sound'
await mkdir(folder,{recursive:true})
const base='/frozen-voice/'
const server=await preview({base,preview:{host:'127.0.0.1',port:5205,strictPort:true}})
let browser
try {
  browser=await chromium.launch({channel:'chrome',headless:true,args:[
    '--use-angle=metal','--no-first-run','--disable-background-networking',
    '--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture='+path.resolve('.cache/audio/daniel.wav')+'%noloop',
  ]})
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:2,permissions:['microphone']})
  page.setDefaultTimeout(10500)
  const errors=[]
  let requests=0
  page.on('pageerror',err=>{errors.push(err.message);console.error(err)})
  page.on('request',req=>{if(req.url().endsWith(base+'frost.wav')) requests++})
  await page.addInitScript(()=>{
    window.AudioContext=class extends AudioContext {
      constructor(options){
        super({sinkId:{type:'none'}})
        if(options?.sinkId) return
        const rate=this.sampleRate, pcm=new Int16Array(rate*80)
        const capture=window.capture={pcm,n:0,rate,ctx:this,peak:0,marks:[],frames:[]}
        const create=this.createGain.bind(this)
        this.createGain=()=>{
          this.createGain=create
          const bus=create(), tap=this.createScriptProcessor(1024,2,2)
          bus.connect(tap).connect(this.destination)
          tap.onaudioprocess=e=>{
            const left=e.inputBuffer.getChannelData(0), right=e.inputBuffer.getChannelData(1)
            for(let i=0;i<left.length;i++){
              capture.peak=Math.max(capture.peak,Math.abs(left[i]),Math.abs(right[i]))
              pcm[capture.n++]=Math.round(32767*left[i])
              pcm[capture.n++]=Math.round(32767*right[i])
            }
          }
          return bus
        }
        new MutationObserver(()=>capture.marks.push([document.body.dataset.mode,capture.n]))
          .observe(document.body,{attributes:true,attributeFilter:['data-mode']})
        let last
        requestAnimationFrame(function tick(t){
          if(last) capture.frames.push(t-last)
          last=t
          requestAnimationFrame(tick)
        })
      }
    }
  })
  const wait=ms=>page.waitForTimeout(ms)
  const mode=value=>page.waitForFunction(value=>document.body.dataset.mode===value,value)
  const turn=async(direction=1,steps=60)=>{
    await page.mouse.move(940,410)
    await page.mouse.down()
    for(let i=1;i<=steps;i++){
      const a=i/steps*Math.PI*direction
      await page.mouse.move(720+220*Math.cos(a),410+175*Math.sin(a))
      await wait(14)
    }
    await page.mouse.up()
  }
  const play=async id=>{
    await page.click('#'+id)
    await mode('playing')
    await mode('idle')
  }
  await page.goto('http://127.0.0.1:5205'+base)
  await mode('idle')
  await wait(2200)
  assert.equal(requests,0)
  assert.equal(await page.evaluate(()=>!!window.capture),false)
  await page.screenshot({path:folder+'/speaker.png'})
  await play('play')
  await wait(600)
  await turn()
  await wait(820)
  await play('next')
  await wait(520)
  await turn(-1,46)
  await page.click('#record')
  await mode('listening')
  await page.keyboard.press('m')
  await wait(400)
  await page.keyboard.press('m')
  await wait(1750)
  await page.click('#record')
  await mode('idle')
  assert.equal(await page.textContent('#title'),'Your voice')
  await wait(820)
  await play('play')
  await wait(420)
  await turn(1,63)
  await wait(2700)
  const {rate,n,peak,marks,frames}=await page.evaluate(()=>{
    const {rate,n,peak,marks,frames}=capture
    return {rate,n,peak,marks,frames}
  })
  frames.sort((a,b)=>a-b)
  const quantile=q=>frames[Math.floor(frames.length*q)].toFixed(2)
  console.log({rate,seconds:n/(2*rate),peak,marks:marks.map(([m,i])=>[m,i/(2*rate)]),
    frames:frames.length,median:quantile(.5),p95:quantile(.95),max:frames.at(-1),over20:frames.filter(t=>t>20).length})
  assert(n>=40*rate && n<=80*rate && peak<1 && peak>.05)
  assert.equal(requests,1)
  const data=Buffer.alloc(44+2*n)
  data.write('RIFF')
  data.writeUInt32LE(data.length-8,4)
  data.write('WAVEfmt ',8)
  data.writeUInt32LE(16,16)
  data.writeUInt16LE(1,20)
  data.writeUInt16LE(2,22)
  data.writeUInt32LE(rate,24)
  data.writeUInt32LE(rate*4,28)
  data.writeUInt16LE(4,32)
  data.writeUInt16LE(16,34)
  data.write('data',36)
  data.writeUInt32LE(n*2,40)
  for(let offset=0;offset<n*2;offset+=196608){
    const block=await page.evaluate(([offset,total])=>{
      const bytes=new Uint8Array(capture.pcm.buffer,offset,Math.min(196608,total-offset))
      let str=''
      for(let j=0;j<bytes.length;j+=16384) str+=String.fromCharCode(...bytes.subarray(j,j+16384))
      return btoa(str)
    },[offset,2*n])
    Buffer.from(block,'base64').copy(data,44+offset)
  }
  const listening=marks.findIndex(([mode])=>mode==='listening')
  assert(listening>=0)
  const start=marks[listening][1], end=marks[listening+1][1]
  assert(end-start>rate*3)
  assert(data.subarray(44+start*2,44+end*2).every(byte=>byte===0))
  console.log('Silent stereo frames during capture:',(end-start)/2)
  await writeFile(folder+'/demo.wav',data)
  await page.keyboard.press('m')
  assert.equal(await page.getAttribute('#speaker','data-muted'),'true')
  await page.reload()
  await mode('idle')
  assert.equal(await page.getAttribute('#speaker','data-muted'),'true')
  await play('play')
  assert.equal(requests,1)
  assert.equal(await page.evaluate(()=>capture.peak),0)
  await page.click('#speaker')
  await wait(130)
  assert.equal(await page.getAttribute('#speaker','data-muted'),'false')
  assert.equal(await page.evaluate(()=>capture.peak),0)
  await play("play")
  assert(await page.evaluate(()=>capture.peak>0))
  for(const hidden of [true,false]){
    await page.evaluate(hidden=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:hidden})
      document.dispatchEvent(new Event('visibilitychange'))
    },hidden)
    await page.waitForFunction(state=>capture.ctx.state===state,hidden?'suspended':'running')
  }
  assert.deepEqual(errors,[])
  console.log('Lazy texture, stored mute, button, M, hidden and visible passed')
} finally {
  await browser?.close()
  await server.close()
}
