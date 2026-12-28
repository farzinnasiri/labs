// Run through ../heavy after building and generating scripts/voices.sh fixtures.
// Tap the browser's real output and each source independently in sample time.
// Compare to shader inputs at draw submission, without changing the app.
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {mkdir,writeFile} from 'node:fs/promises'
import path from 'node:path'

const dir='.cache/sync', base='/frozen-voice/'
await mkdir(dir,{recursive:true})
const server=await preview({base,preview:{host:'127.0.0.1',port:5205,strictPort:true}})
const frames=[],writes=[]
let browser,rate,zero
try{
  browser=await chromium.launch({channel:'chrome',headless:true,args:[
    '--use-angle=metal','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream',
    '--use-file-for-fake-audio-capture='+path.resolve('.cache/audio/daniel.wav')+'%noloop']})
  const page=await browser.newPage({viewport:{width:1280,height:800},permissions:['microphone']})
  page.setDefaultTimeout(10000)
  page.on('pageerror',console.error)
  await page.addInitScript(()=>{
    const code=`
      registerProcessor('probe',class extends AudioWorkletProcessor{
        process([channels]){
          if(channels.length) this.port.postMessage([currentFrame,channels])
          return true
        }
      })`
    const module=URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
    const events=[],draws=[],links=new WeakMap()
    const proto=WebGL2RenderingContext.prototype
    const {getUniformLocation,uniform1f,uniform2f,bufferData}=proto
    let buds=[],growth
    proto.getUniformLocation=function(p,n){
      const loc=getUniformLocation.call(this,p,n)
      if(loc) links.set(loc,n)
      return loc
    }
    proto.bufferData=function(target,data,...args){
      if(data instanceof Float32Array && args[0]===this.DYNAMIC_DRAW && data.length>500){
        const rows=[]
        for(let i=0;i<data.length;i+=16){
          // First clockwise copy of the side rib at each height.
          if(data[i]===0 && data[i+1]>.05 && data[i+8]===0 &&
             Math.abs(data[i+2]-.5)<.001 && data[i+3]>.86){
            const span=data[i+11]-data[i+10]
            const scale=data[i+1]/data[i+10]
            const len=span/.85, width=data[i+4]/scale-len
            if(width>0) rows.push({cut:data[i+10]+.19*span,
              speed:1.22-.39*(1-Math.exp(-16*Math.sqrt(width*len)))})
          }
        }
        if(rows.length) buds=rows
      }
      return bufferData.call(this,target,data,...args)
    }
    proto.uniform1f=function(loc,x){
      if(links.get(loc)==='growth') growth=x
      return uniform1f.call(this,loc,x)
    }
    proto.uniform2f=function(loc,x,y){
      if(links.get(loc)==='cadence' && window.ctx){
        draws.push({t:ctx.currentTime,wall:performance.timeOrigin+performance.now(),
          growth,seal:y,mode:document.body.dataset.mode,buds})
      }
      return uniform2f.call(this,loc,x,y)
    }
    window.AudioContext=class extends AudioContext {
      constructor(options){
        super({sinkId:{type:'none'}})
        if(options?.sinkId) return
        window.ctx=this
        const ready=this.audioWorklet.addModule(module)
        const pcm=new Int16Array(40*this.sampleRate)
        window.recorded={pcm,events,draws}
        const probe=async(node,event)=>{
          await ready
          const tap=new AudioWorkletNode(this,'probe')
          node.connect(tap).connect(this.destination)
          tap.port.onmessage=({data:[frame,[l,r=l]]})=>{
            for(let i=0;i<l.length;i++){
              if(event){
                if(Math.max(Math.abs(l[i]),Math.abs(r[i]))>.001){
                  event.on??=(frame+i)/this.sampleRate
                  event.off=(frame+i)/this.sampleRate
                }
              } else {
                pcm[2*(frame+i)]=Math.round(32767*l[i])
                pcm[2*(frame+i)+1]=Math.round(32767*r[i])
              }
            }
          }
        }
        const gain=this.createGain.bind(this)
        this.createGain=()=>{
          this.createGain=gain
          const bus=gain()
          probe(bus)
          return bus
        }
        const source=this.createBufferSource.bind(this)
        this.createBufferSource=()=>{
          const node=source(), start=node.start.bind(node)
          let envelope
          const connect=node.connect.bind(node)
          node.connect=dest=>{envelope=dest;return connect(dest)}
          node.start=(t,offset,...args)=>{
            const kind=node.buffer.duration!==.94?'voice':offset===.48?'sweep':'branch'
            const ev={kind,t,offset,speed:node.playbackRate.value,mode:document.body.dataset.mode}
            events.push(ev)
            probe(envelope,ev)
            start(t,offset,...args)
          }
          return node
        }
      }
    }
  })
  await page.goto('http://127.0.0.1:5205'+base)
  const wait=ms=>page.waitForTimeout(ms)
  const mode=m=>page.waitForFunction(m=>document.body.dataset.mode===m,m)
  await mode('idle')
  await wait(2100)
  const cdp=await page.context().newCDPSession(page)
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
    const file=dir+'/'+frames.length+'.jpg'
    frames.push({file,t:metadata.timestamp*1000})
    writes.push(writeFile(file,Buffer.from(data,'base64')))
    cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{})
  })
  await cdp.send('Page.startScreencast',{format:'jpeg',quality:90,everyNthFrame:1})
  await wait(450)
  const play=async()=>{await page.click('#play');await mode('playing');await mode('idle');await wait(550)}
  await play()
  await page.click('#record')
  await mode('listening')
  await wait(2150)
  await page.click('#record')
  await mode('idle')
  await wait(500)
  await play()
  await page.mouse.move(840,400)
  await page.mouse.down()
  for(let i=1;i<=86;i++) await page.mouse.move(640+200*Math.cos(i*.044),400+180*Math.sin(i*.044))
  await page.mouse.up()
  await wait(760)
  await cdp.send('Page.stopScreencast')
  await Promise.all(writes)
  const rec=await page.evaluate(()=>({events:recorded.events,draws:recorded.draws,rate:ctx.sampleRate,n:Math.round(ctx.currentTime*ctx.sampleRate)}))
  rate=rec.rate
  const {events,draws}=rec
  const clocks=draws.filter(d=>d.t>.1).map(d=>d.wall-d.t*1000).sort((a,b)=>a-b)
  zero=clocks[Math.floor(clocks.length/2)]
  console.log('frames',frames.length,'clock spread ms',clocks.at(-1)-clocks[0])
  const audio=Buffer.alloc(rec.n*4)
  for(let i=0;i<audio.length;i+=131072){
    const block=await page.evaluate(([i,n])=>{
      const bytes=new Uint8Array(recorded.pcm.buffer,i,Math.min(n-i,131072))
      let str=''
      for(let j=0;j<bytes.length;j+=8192) str+=String.fromCharCode(...bytes.subarray(j,j+8192))
      return btoa(str)
    },[i,audio.length])
    Buffer.from(block,'base64').copy(audio,i)
  }
  await writeFile(dir+'/bus.raw',audio)
  await writeFile(dir+'/capture.json',JSON.stringify({frames,events,draws,zero,rate}))
} finally {
  await browser?.close()
  await server.close()
}
