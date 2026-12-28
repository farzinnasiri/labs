// Fixed 20 ms hops at 12 kHz. Only the most recent 40 ms of PCM and a small
// sequence of measurements survive the call to push().
export const RATE=12000
export const HOP=240
export const STEP=HOP/RATE
const COUNT=2*HOP
const FFT=512
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v))
const hann=Float32Array.from({length:COUNT},(_,i)=>.5-.5*Math.cos(i*2*Math.PI/(COUNT-1)))
const cosine=Float32Array.from({length:FFT/2},(_,i)=>Math.cos(i*2*Math.PI/FFT))
const sine=Float32Array.from({length:FFT/2},(_,i)=>Math.sin(i*2*Math.PI/FFT))

function spectrum(signal,re,im) {
  // Iterative radix-two transform, with a Hann window and 32 zero samples.
  re.fill(0)
  im.fill(0)
  for(let i=0,j=0;i<COUNT;i++) {
    re[j]=signal[i]*hann[i]
    let bit=FFT>>1
    while(j&bit){ j^=bit; bit>>=1 }
    j|=bit
  }
  for(let width=2;width<=FFT;width*=2){
    const shift=FFT/width, half=width/2
    for(let i=0;i<FFT;i+=width) {
      for(let j=0;j<half;j++){
        const a=i+j,b=a+half,c=cosine[j*shift],s=sine[j*shift]
        const x=re[b]*c+im[b]*s, y=im[b]*c-re[b]*s
        re[b]=re[a]-x
        im[b]=im[a]-y
        re[a]+=x
        im[a]+=y
      }
    }
  }
  let sum=0,center=0,upper=0
  for(let i=3;i<FFT/2;i++) {
    const magnitude=Math.sqrt(re[i]*re[i]+im[i]*im[i])
    sum+=magnitude
    center+=i*magnitude
    if(i>100) upper+=magnitude
  }
  return {centroid:center*RATE/FFT/(sum+1e-12),air:upper/(sum+1e-12)}
}

function fundamental(x,diff) {
  // Cumulative normalized difference (YIN). Prefer the first strong minimum
  // over a deeper minimum at a multiple of the fundamental period.
  const limit=188
  let sum=0,best=0
  for(let lag=1;lag<=limit;lag++) {
    let d=0
    for(let i=0;i<COUNT-limit;i++) {
      const t=x[i]-x[i+lag]
      d+=t*t
    }
    sum+=d
    diff[lag]=sum ? d*lag/sum : 1
    if(lag>20 && (!best || diff[lag]<diff[best])) best=lag
    if(lag>21 && diff[lag-1]<.14 && diff[lag]>=diff[lag-1]) {
      best=lag-1
      break
    }
  }
  const harmonic=clamp(1-diff[best])
  if(harmonic<.52) return {pitch:0,harmonic}
  let period=best
  if(best<limit) {
    const a=diff[best-1],b=diff[best],c=diff[best+1]
    period+=clamp(.5*(a-c)/(a-2*b+c || 1),-.5,.5)
  }
  return {pitch:RATE/period,harmonic}
}

export class VoiceAnalysis {
  constructor(inputRate) {
    if(!Number.isFinite(inputRate) || inputRate<=0) throw Error('Invalid sample rate')
    this.ratio=inputRate/RATE
    this.frames=[]
    this.signal=new Float32Array(COUNT)
    this.cursor=0
    this.area=0
    this.remaining=this.ratio
    this.re=new Float32Array(FFT)
    this.im=new Float32Array(FFT)
    this.diff=new Float32Array(190)
    this.dc=0
  }
  push(samples) {
    // Integrate over each output sample. Retaining the fractional remainder
    // makes the answer independent of worklet or file chunk boundaries.
    for(let i=0;i<samples.length;i++){
      const s=Number.isFinite(samples[i]) ? samples[i] : 0
      let left=1
      while(left>1e-9) {
        const take=Math.min(this.remaining,left)
        this.area+=take*s
        left-=take
        this.remaining-=take
        if(this.remaining<1e-9) {
          const v=this.area/this.ratio
          this.dc+=(v-this.dc)*.023
          this.signal[this.cursor++]=v-this.dc
          if(this.cursor===COUNT) this.measure()
          this.remaining=this.ratio
          this.area=0
        }
      }
    }
    return this.frames
  }
  measure(){
    const x=this.signal
    let energy=0
    for(let i=0;i<COUNT;i++) energy+=x[i]*x[i]
    const db=10*Math.log10(energy/COUNT+1e-12)
    const frame={db, pitch:0, harmonic:0, centroid:0, air:0}
    if(db>-68) Object.assign(frame,spectrum(x,this.re,this.im),fundamental(x,this.diff))
    this.frames.push(frame)
    x.copyWithin(0,HOP)
    this.cursor=HOP
  }
}

export function analysePCM(samples,sampleRate){
  return new VoiceAnalysis(sampleRate).push(samples)
}

const mean=(frames,key)=>frames.reduce((n,f)=>n+f[key],0)/Math.max(1,frames.length)
function quantile(frames,key,q){
  if(!frames.length) return 0
  const values=frames.map(f=>f[key]).sort((a,b)=>a-b)
  return values[Math.round((values.length-1)*q)]
}

export function summarize(frames){
  const voice=frames.filter(f=>f.pitch>0 && f.harmonic>.64)
  const pitch=quantile(voice,'pitch',.5)
  return {
    pitch,
    voiced:voice.length/Math.max(1,frames.length),
    harmonic:mean(frames,'harmonic'),
    db:mean(frames,'db'),
    dynamic:quantile(frames,'db',.89)-quantile(frames,'db',.11),
    centroid:quantile(frames,'centroid',.5),
    air:mean(frames,'air'),
    range:pitch ? Math.log2(quantile(voice,'pitch',.9)/quantile(voice,'pitch',.1)) : 0,
  }
}
