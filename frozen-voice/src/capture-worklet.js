// Copies small mono packets to the analyser. The output stays silent.
class VoiceCapture extends AudioWorkletProcessor {
  constructor({processorOptions}) {
    super()
    this.remaining=Math.floor(sampleRate*processorOptions.seconds)
    this.packet=new Float32Array(1024)
    this.used=0
    this.done=false
    this.port.onmessage=({data})=>{
      if(data==='finish') this.finish()
    }
  }
  finish(){
    if(this.done) return
    this.done=true
    if(this.used) this.send()
    this.port.postMessage('end')
  }
  send() {
    const packet=this.used===this.packet.length ? this.packet : this.packet.slice(0,this.used)
    this.port.postMessage(packet,[packet.buffer])
    this.packet=new Float32Array(1024)
    this.used=0
  }
  process(inputs){
    if(this.done) return false
    const channels=inputs[0]
    if(!channels?.length) return true
    // Enforce the capture limit on the audio thread even if rendering or
    // permission UI temporarily stalls the page.
    const count=Math.min(channels[0].length,this.remaining)
    for(let i=0;i<count;i++) {
      let sample=0
      for(const channel of channels) sample+=channel[i]
      this.packet[this.used++]=sample/channels.length
      if(this.used===this.packet.length) this.send()
    }
    this.remaining-=count
    if(this.remaining===0) this.finish()
    return !this.done
  }
}
registerProcessor('voice-capture',VoiceCapture)
