import {readFile, writeFile} from 'node:fs/promises'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import assert from 'node:assert/strict'

const dir='.cache/sync'
const {frames,events,draws,zero,rate}=JSON.parse(await readFile(dir+'/capture.json'))
const pcm=await readFile(dir+'/bus.raw')
const listening=draws.filter(d=>d.mode==='listening')
assert(listening.length)
const first=listening[0].t,last=listening.at(-1).t
assert(pcm.subarray(Math.ceil(first*rate)*4,Math.floor(last*rate)*4).every(x=>!x))
const lastIdle=draws.find(d=>d.t>events.at(-1).t && d.mode==='idle')
assert(pcm.subarray(Math.ceil(lastIdle.t*rate)*4).every(x=>!x))
const log=['Chrome silent sink, seconds from AudioContext start. Onsets measured on each gain output above -60 dBFS.','Visual time is the first WebGL frame crossing the specified growth threshold. Positive = audio later.','Section | Event | Threshold | Visual s | Audio s | Delta ms']
const deltas=[]
for(const ev of events){
  const nearby=draws.filter(d=>Math.abs(d.t-ev.t)<.4)
  const isSweep=ev.kind==='sweep'
  const field=isSweep?'seal':'growth'
  // Identify the rib by reconstructing its playback rate from uploaded
  // prism dimensions, independently of the measured sound onset.
  let cut,frame
  if(ev.kind==='voice'){
    cut=.035
    frame=nearby.find(d=>d.growth<=.035001)
  } else {
    if(isSweep) cut=.22/1.49
    else {
      const match=nearby.at(-1).buds.filter(b=>Math.abs(b.speed-ev.speed)<.00001)
      assert.equal(match.length,1,JSON.stringify({ev,rows:nearby.at(-1).buds}))
      cut=match[0].cut
    }
    frame=nearby.find((d,i)=>i && nearby[i-1][field]<cut && d[field]>=cut)
  }
  assert(frame && ev.on,JSON.stringify({ev,cut}))
  const stage=ev.t<first?'sample':ev.t<events.find(e=>e.t>last && e.mode==='playing')?.t?'microphone':'replay'
  function logEvent(name,threshold,visual,audio){
    const ms=(audio-visual)*1000
    deltas.push(Math.abs(ms))
    log.push([stage,name,threshold.toFixed(5),visual.toFixed(4),audio.toFixed(4),ms.toFixed(1)].join(' | '))
  }
  logEvent(ev.kind,cut,frame.t,ev.on)
  if(isSweep){
    const end=draws.find(d=>d.t>frame.t && d.seal>=1.22/1.49)
    logEvent('sweep end',1.22/1.49,end.t,ev.off)
  }
}
log.push('Silence verified during microphone capture and turn.','Physical speaker and panel latency excluded.')
console.log(log.join('\n'))
await writeFile('progress/sound/sync.txt',log.join('\n')+'\n')
assert(Math.max(...deltas)<50)
assert.equal(events.filter(e=>e.kind==='sweep').length,3)
const delay=Math.round((zero-frames[0].t)*rate/1000)
assert(delay>=0)
const ff=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-threads','1','-f','mjpeg','-framerate','60','-i','pipe:0',
  '-f','s16le','-ar',String(rate),'-ac','2','-i',dir+'/bus.raw','-af','adelay='+delay+'S:all=1',
  '-c:v','libx264','-preset','veryfast','-threads','2','-crf','16','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k',
  '-movflags','+faststart','-shortest','progress/sound/sync.mp4'],{stdio:['pipe','ignore','inherit']})
const done=once(ff,'exit')
let index=0,bytes=await readFile(frames[0].file)
for(let i=0;i<60*(frames.at(-1).t-frames[0].t)/1000;i++){
  const t=frames[0].t+i*1000/60
  while(index+1<frames.length && frames[index+1].t<=t) bytes=await readFile(frames[++index].file)
  if(!ff.stdin.write(bytes)) await once(ff.stdin,'drain')
}
ff.stdin.end()
assert.equal((await done)[0],0)
