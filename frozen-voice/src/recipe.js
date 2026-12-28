import {summarize} from './sound.js'

const clamp=x=>Math.min(1,Math.max(0,x))
const byte=x=>Math.round(clamp(x)*255)
const quantize=x=>byte(x)/255
const gates=[13,20,29,39,51,66,85,110,142,184,255,400]
const parameters=['spread','plate','density','heart','width','feather']
const VERSION=1
const LENGTH=1+4+parameters.length+gates.length*3
export const AUDIBLE_DB=-56
export const MIN_FRAMES=5
export const MAX_SECONDS=8

function seedFor(frames){
  // Modulates faceting and the rhythm of large branches. Keep this stable once
  // the seed appears. Later syllables can only add to an existing crystal.
  let hash=2166136261
  for(const f of frames) {
    for(const n of [f.db/2,f.centroid/55,f.pitch/6,f.harmonic*15]) {
      hash=Math.imul(hash^Math.round(n),16777619)
    }
  }
  return hash>>>0
}

function traits(stats) {
  const high=stats.voiced>.18 && stats.pitch
    ? clamp(Math.log2(stats.pitch/84)/1.62)
    : .49+.3*stats.air
  const breath=clamp((.9-stats.harmonic)*1.87)
  const bright=clamp((stats.centroid-490)/1230*.73+stats.air*.99)
  const level=clamp((stats.db+52)/37)
  return {high,breath,bright,level}
}

function root(frames) {
  const stats=summarize(frames)
  const {high,breath,bright,level}=traits(stats)
  // The range of the attack, its spectral colour and the motion of the
  // pitch need independent controls. In particular a very quiet start can
  // still have a wide dynamic range.
  return {
    seed:seedFor(frames),
    spread:quantize(stats.dynamic/24),
    plate:quantize(1-1.17*high+.18*level-.55*(1-stats.harmonic)),
    density:quantize((stats.centroid-460)/1750*.74+.83*stats.air),
    heart:quantize(.045+1.77*stats.range+.22*(1-stats.voiced)),
    width:quantize(1-high),
    feather:quantize(.68*breath+.28*high+.21*bright),
  }
}

function addRow(recipe,frames,reference) {
  const stats=summarize(frames)
  const {high,breath,bright,level}=traits(stats)
  // Loud sections lengthen the arms. Breath and treble divide them into
  // finer needles. Sustained pitched sounds produce larger clear plates.
  const emphasis=clamp((stats.db-reference+6)/10)
  recipe.notes.push(quantize(.67*emphasis+.13*level+.20*clamp(stats.dynamic/15)))
  recipe.air.push(quantize(.57*bright+.25*breath+.18*high))
  recipe.tone.push(quantize(.54*high+.29*breath+.17*clamp(stats.range)))
}

function recipeFor(active,complete) {
  const base=active.slice(0,gates[0])
  const recipe={...root(base),notes:[],air:[],tone:[]}
  const reference=summarize(base).db
  // Growing time windows favor the attack. At release, finish the outer
  // tiers by replaying the phrase in finer slices, even for one short word.
  const next=gates.findIndex(n=>active.length<n)
  let locked=next===-1?gates.length:next
  if(complete && locked<gates.length && active.length>(gates[locked-1]??0)+2) locked++
  for(let i=0;i<locked;i++) {
    addRow(recipe,active.slice(gates[i-1]??0,gates[i]),reference)
  }
  if(complete){
    const missing=gates.length-locked
    for(let i=0;i<missing;i++) {
      const start=Math.floor(active.length*i/missing)
      const end=Math.ceil(active.length*(i+1)/missing)
      addRow(recipe,active.slice(start,end),reference)
    }
  }
  return recipe
}

// An isolated packet above the floor is usually a click or decoder
// transient. A consistent, pitched tone can still be heard under that floor.
export function isAudible(f,floor=AUDIBLE_DB) {
  return f && (f.db>floor || (f.db>-60 && f.harmonic>.64))
}

// A quiet fan or room hiss can sit well above the default threshold.
// Inspect only the first eight candidate hops, before the first tier locks.
// Keep the original floor for any pitched onset or changing breath.
function roomFloor(frames) {
  const start=frames.findIndex((f,i)=>isAudible(f) && isAudible(frames[i+1]))
  if(start<0 || start+8>frames.length) return undefined
  const head=frames.slice(start,start+8)
  if(head.some(f=>f.harmonic>.59)) return AUDIBLE_DB
  const db=head.map(f=>f.db).sort((a,b)=>a-b)
  if(db[6]>-34 || db[6]-db[1]>3 || db[7]-db[6]>5) return AUDIBLE_DB
  return Math.max(AUDIBLE_DB,db[6]+3)
}

export function audibleFrames(frames) {
  const floor=roomFloor(frames)
  return frames.filter((f,i)=>isAudible(f,floor) &&
    (isAudible(frames[i-1],floor) || isAudible(frames[i+1],floor)))
}

export function toRecipe(frames) {
  const active=audibleFrames(frames)
  if(active.length<MIN_FRAMES) return null
  return recipeFor(active,true)
}

// A recorder feeds the same stream of frame measurements as a decoded file.
// Only rebuild geometry on a new tier. No part of an old tier can change.
export class Growth {
  active=[]
  seen=0
  recipe=null
  tiers=0
  progress=0
  lastSound=0
  floor=undefined
  update(frames) {
    if(this.floor===undefined){
      this.floor=roomFloor(frames)
      if(this.floor>AUDIBLE_DB) {
        // Re-evaluate the provisional packets exactly once. No geometry
        // exists yet. The same input now produces the same file and stream.
        this.active.length=0
        this.seen=this.lastSound=0
      }
    }
    while(this.seen<frames.length){
      const i=this.seen++
      if(!isAudible(frames[i],this.floor) || !isAudible(frames[i-1],this.floor)) continue
      // The first packet of each voiced run was waiting for this neighbour.
      if(this.lastSound!==i) this.active.push(frames[i-1])
      this.active.push(frames[i])
      this.lastSound=this.seen
    }
    const n=this.active.length
    let level=0
    while(level<gates.length && n>=gates[level]) level++
    if(level>this.tiers) {
      this.tiers=level
      this.recipe=recipeFor(this.active,false)
    }
    if(!level) this.progress=.055*n/gates[0]
    else {
      const lo=gates[level-1],hi=gates[level]??450
      const part=clamp((n-lo)/(hi-lo))
      this.progress=Math.min(.99,.112+.866*((level-1+part)/gates.length))
    }
    return this
  }
  finish(){
    return this.active.length>=MIN_FRAMES?recipeFor(this.active,true):null
  }
}

// A fixed-size versioned recipe, suitable for a local URL fragment. It
// contains only the crystal dimensions and a seed, never a sound recording.
export function encodeRecipe(recipe) {
  const bytes=new Uint8Array(LENGTH)
  bytes[0]=VERSION
  new DataView(bytes.buffer).setUint32(1,recipe.seed)
  let i=5
  for(const key of parameters) bytes[i++]=byte(recipe[key])
  for(const key of ['notes','air','tone']) {
    if(recipe[key]?.length!==gates.length) throw Error('Incomplete crystal')
    for(const value of recipe[key]) bytes[i++]=byte(value)
  }
  return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
}

export function decodeRecipe(tag) {
  if(typeof tag!=='string' || tag.length!==Math.ceil(LENGTH*4/3) || !/^[\w-]+$/.test(tag)) return null
  const bytes=Uint8Array.from(atob(tag.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))
  if(bytes[0]!==VERSION) return null
  const recipe={seed:new DataView(bytes.buffer).getUint32(1)}
  let i=5
  for(const key of parameters) recipe[key]=bytes[i++]/255
  for(const key of ['notes','air','tone']){
    recipe[key]=Array.from(bytes.slice(i,i+gates.length),n=>n/255)
    i+=gates.length
  }
  return recipe
}
