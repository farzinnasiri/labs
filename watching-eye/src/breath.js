import { clamp, damp, smooth } from './math.js'
import { LocalInput } from './local-input.js'

// Wind hitting a microphone typically produces a strong, diffuse low
// rumble with some higher-frequency air noise. This is a relative energy
// test, not a speech classifier. Keep only the floor and a short envelope.
export class BreathDetector {
  constructor(sampleRate,fftSize) {
    const bin = hz=>Math.ceil(hz*fftSize/sampleRate)
    this.start = bin(46)
    this.bass = bin(585)
    this.middle = bin(2650)
    this.end = Math.min(fftSize/2,bin(6400))
    this.last = null
    this.age = this.evidence = this.level = 0
    this.active = false
  }

  measure(spectrum,ms) {
    let bass=0,mid=0,air=0,peak=0,peakMid=0
    for (let i=this.start;i<this.end;i++) {
      const power=10**(spectrum[i]*.1)
      if (i<this.bass) bass+=power
      else if (i<this.middle) {
        mid+=power
        peakMid=Math.max(peakMid,power)
      } else air+=power
      peak=Math.max(peak,power)
    }
    const total=bass+mid+air
    const db=10*Math.log10(total+1e-12)
    if (this.last===null) {
      this.floor=clamp(db,-85,-34)
      this.last=ms
      return 0
    }
    const dt=clamp((ms-this.last)*.001,0,.074)
    this.last=ms
    this.age+=dt
    const ambient=clamp(db,-85,-34)
    if(this.age<.228) {
      this.floor=damp(this.floor,ambient,dt,.076)
      return 0
    }
    const gate=Math.max(-60,this.floor+9.5)
    const broad=bass>.105*total && mid>.004*total && air>.00012*total &&
      peak<.54*total && peakMid<.24*mid
    const possible=broad && db>gate
    // Let brief knocks, keyboard taps and isolated tones fall through.
    // Once a gust begins, give it hysteresis across dips in the noise.
    this.evidence=clamp(this.evidence+(possible ? dt : -1.32*dt),0,.172)
    if (this.evidence>.103) this.active=true
    if (this.evidence<.023) this.active=false
    if (!possible && !this.active) {
      this.floor=damp(this.floor,ambient,dt,ambient>this.floor ? 1.78 : .49)
    }
    const strength=possible ? .43+.57*smooth(gate,gate+26,db) : 0
    this.level=damp(this.level,strength,dt,possible ? .042 : .175)
    return this.active ? this.level : 0
  }
}

export class BreathInput extends LocalInput {
  constructor(onChange) {
    super({
      video:false,
      audio:{channelCount:{ideal:1},echoCancellation:false,autoGainControl:false,noiseSuppression:false},
    },onChange)
  }

  begin() {
    this.context=new AudioContext()
    this.ready=this.context.resume().then(()=>true,()=>false)
  }

  async attach(stream) {
    const context=this.context
    if (!await this.ready || this.context!==context) throw new Error('Audio unavailable')
    const source=this.source=context.createMediaStreamSource(stream)
    const analyser=this.analyser=context.createAnalyser()
    analyser.fftSize=2048
    analyser.smoothingTimeConstant=.24
    // Deliberately leave the analyser's output disconnected. No playback,
    // microphone monitor, recording, transcript or audio history.
    source.connect(analyser)
    this.spectrum=new Float32Array(analyser.frequencyBinCount)
    this.detector=new BreathDetector(context.sampleRate,analyser.fftSize)
    this.last=-100
  }

  read(ms) {
    if (this.state!=='on' || ms-this.last<30) return 0
    if (this.context.state!=='running') {
      this.stop('Mic paused.')
      return 0
    }
    this.last=ms
    this.analyser.getFloatFrequencyData(this.spectrum)
    return this.detector.measure(this.spectrum,ms)
  }

  detach() {
    this.source?.disconnect()
    this.analyser?.disconnect()
    this.context?.close().catch(()=>{})
    this.spectrum?.fill(-Infinity)
    this.source=this.analyser=this.context=this.ready=this.detector=this.spectrum=null
  }
}
