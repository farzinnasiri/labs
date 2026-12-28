import {STEP} from './sound.js'
import {isAudible,audibleFrames} from './recipe.js'

const levelFor=db=>Math.max(0,Math.min(1,(db+57)/42))
export const inputLevel=(frame,floor)=>isAudible(frame,floor)?levelFor(frame.db):0

// A consonant or the entry into a vowel has a quick rise above the last
// 120 ms of sound. Share this detector between streaming and decoded clips.
export function accentFor(frames,index) {
  const prior=n=>Math.max(-59,frames[index-n]?.db??-59)
  const base=(prior(2)+prior(4)+prior(6))/3
  const db=frames[index].db
  return Math.min(1,Math.max(0,(db-base-2.5)/13))*levelFor(db+10)
}

// Locate the phrase without cutting up the pauses inside it. The acoustic
// recipe has already used the full input. Only the replay is trimmed.
export function phrase(frames) {
  const audible=audibleFrames(frames)
  if(!audible.length) return null
  const peak=Math.max(...audible.map(f=>f.db))
  const strong=audible.filter(f=>f.db>=peak-16)
  const power=strong.reduce((s,f)=>s+10**(f.db/10),0)/strong.length
  const trim=Math.max(-15,Math.min(17,-22-10*Math.log10(power)))
  const first=Math.max(0,frames.indexOf(strong[0])-5)
  const end=Math.min(frames.length,frames.lastIndexOf(strong.at(-1))+10)
  const seconds=(end-first+1)*STEP
  // Weight by acoustic stress so a word swells quickly and the growth
  // almost stops between syllables. Keep a little movement during a breath.
  const detected=new Set(audible)
  let sum=0
  const path=frames.slice(first,end).map((frame,i)=>{
    const {db,pitch,air,harmonic}=frame
    const level=detected.has(frame)?levelFor(db+trim):0
    const accent=level>0?accentFor(frames,first+i):0
    sum+=.025+level**2.8+.28*accent
    return {level,accent,progress:sum,pitch,air,harmonic}
  })
  for(const entry of path) entry.progress/=sum
  return {path,seconds,offset:first*STEP,gain:10**(trim/20)}
}

// Keep every decoded channel below clipping, including at a sharp attack.
// This applies only to the local player, never to the microphone or analysis.
export function sampleGain(audio,{gain,seconds,offset}) {
  const start=Math.floor(offset*audio.sampleRate)
  const end=Math.min(audio.length,Math.ceil((offset+seconds)*audio.sampleRate))
  let peak=0
  for(let i=0;i<audio.numberOfChannels;i++) {
    const channel=audio.getChannelData(i)
    for(let n=start;n<end;n++) peak=Math.max(peak,Math.abs(channel[n]))
  }
  return Math.min(gain,.91/Math.max(peak,.0001))
}
