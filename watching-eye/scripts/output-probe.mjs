// Test-only taps on the playback graph. The page itself never records audio.
// The worklet has no output port and receives only the speaker mix or a
// single panned sound. It never has access to a physical device.
export const meterSource = `
class Meter extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.record = options.processorOptions.record
    this.block = new Int16Array(1024)
    this.cursor = 0
  }
  process(inputs) {
    const l=inputs[0][0],r=inputs[0][1] || l
    if (!l) return true
    if (!this.record) {
      if (this.heard) return false
      let sum=0
      for(let i=0;i<l.length;i++) sum+=l[i]**2+r[i]**2
      if (sum/(l.length*2) >= 1e-5) {
        this.heard=true
        this.port.postMessage(currentTime)
        return false
      }
      return true
    }
    for(let i=0;i<l.length;i++) {
      this.block[this.cursor++] = Math.round(Math.max(-1,Math.min(1,l[i]))*32767)
      this.block[this.cursor++] = Math.round(Math.max(-1,Math.min(1,r[i]))*32767)
      if(this.cursor===this.block.length){
        this.port.postMessage({samples:this.block,time:currentTime},[this.block.buffer])
        this.block=new Int16Array(1024)
        this.cursor=0
      }
    }
    return true
  }
}
registerProcessor('monitor',Meter)
`

export function installProbe() {
  const p = window.probe = { events:[], chunks:[], contexts:0 }
  const link = new WeakMap()
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (target,...args) {
    if (target===this.context.destination) {
      p.context = this.context
      p.master = this
      p.contexts++
    }
    if (target instanceof AudioNode) link.set(this,target)
    return connect.call(this,target,...args)
  }
  p.record = async()=>{
    const c=p.context
    await c.audioWorklet.addModule('monitor.js')
    const tap = new AudioWorkletNode(c,'monitor',{numberOfOutputs:0,processorOptions:{record:true}})
    tap.port.onmessage = ({data})=>{
      if(!p.chunks.length) p.zero = data.time-384/c.sampleRate
      p.chunks.push(data.samples)
    }
    p.master.connect(tap)
    p.recording = true
    p.events = []
  }
  // Mark the actual update on the audio renderer's clock, independently
  // of when a sample is requested. Count the light at the input event.
  p.trace = ()=>{
    const eye=study.eye,light=eye.light,advance=eye.advance
    p.marks={}
    eye.light=function(on) {
      p.marks[on?'down':'up']=p.context?.currentTime || 0
      return light.call(this,on)
    }
    eye.advance=function(dt) {
      const t=p.context?.currentTime || 0
      const lid=this.upper,pupil=this.pupil
      const result=advance.call(this,dt)
      if(dt<=0) return result
      const speed=(this.upper-lid)/dt
      if (speed>.1 && p.lid!==1) { p.marks.lash=t; p.lid=1 }
      if (speed<-.1 && p.lid!==-1) { p.marks.lash=t; p.lid=-1 }
      if (this.pupil>pupil && !p.dilating) p.marks.air=t
      p.dilating=this.pupil>pupil
      p.marks.cloth=t
      return result
    }
  }
  const start = AudioBufferSourceNode.prototype.start
  AudioBufferSourceNode.prototype.start = function(at,offset,...args) {
    if (this.context===p.context && this.buffer) {
      const eye=window.study?.eye
      const type=this.buffer.numberOfChannels===2 ? 'room' : this.buffer.duration>5.76 ? 'air'
        : offset<.95 ? 'down' : offset<1.85 ? 'up' : offset<3.25 ? 'lash' : 'cloth'
      const event={
        type, at, offset, rate:this.playbackRate.value,
        mark:p.marks?.[type], wall:performance.now(),
        scene:eye?.time, lid:eye?.upper, zoom:eye?.zoom, pupil:eye?.pupil, held:eye?.held,
      }
      p.events.push(event)
      if (p.recording && type!=='room') {
        const channel=link.get(link.get(this))
        const tap=new AudioWorkletNode(this.context,'monitor',{numberOfOutputs:0,processorOptions:{record:false}})
        tap.port.onmessage=({data})=>{event.heard ??= data}
        channel.connect(tap)
        this.addEventListener('ended',()=>tap.port.close())
      }
    }
    return start.call(this,at,offset,...args)
  }
  p.finish = async()=>{
    const file = new Blob(p.chunks,{type:'application/octet-stream'})
    const raw = await new Promise(resolve=>{
      const reader=new FileReader()
      reader.onload=()=>resolve(reader.result.split(',')[1])
      reader.readAsDataURL(file)
    })
    return {raw,events:p.events,rate:p.context.sampleRate,zero:p.zero,
      base:p.context.baseLatency,output:p.context.outputLatency}
  }
}

export function asWav(raw,rate) {
  const pcm=Buffer.from(raw,'base64')
  const h=Buffer.alloc(44)
  h.write('RIFF',0)
  h.writeUInt32LE(36+pcm.length,4)
  h.write('WAVEfmt ',8)
  h.writeUInt32LE(16,16)
  h.writeUInt16LE(1,20)
  h.writeUInt16LE(2,22)
  h.writeUInt32LE(rate,24)
  h.writeUInt32LE(rate*4,28)
  h.writeUInt16LE(4,32)
  h.writeUInt16LE(16,34)
  h.write('data',36)
  h.writeUInt32LE(pcm.length,40)
  return Buffer.concat([h,pcm])
}
