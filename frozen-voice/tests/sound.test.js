import test from 'node:test'
import assert from 'node:assert/strict'
import {VoiceAnalysis,analysePCM,summarize} from '../src/sound.js'
import {toRecipe,encodeRecipe,decodeRecipe,Growth} from '../src/recipe.js'
import {growCrystal} from '../src/crystal.js'

function tone(frequency,rate=44100,duration=1) {
  return Float32Array.from({length:Math.floor(rate*duration)},(_,i)=>{
    const phase=i*2*Math.PI*frequency/rate
    return .25*(Math.sin(phase)+.43*Math.sin(phase*2)+.18*Math.sin(phase*3))
  })
}
test('fundamental follows pitch across common rates',()=>{
  for(const [hz,rate] of [[85,24000],[145,44100],[283,48000],[440,16000]]) {
    const stats=summarize(analysePCM(tone(hz,rate),rate))
    assert.ok(Math.abs(stats.pitch-hz)<hz*.004,JSON.stringify(stats))
    assert.ok(stats.harmonic>.96)
  }
})
test('silent or too-short input does not make an arbitrary crystal',()=>{
  assert.equal(toRecipe(analysePCM(new Float32Array(48000),48000)),null)
  assert.equal(toRecipe(analysePCM(tone(114,44100,.08),44100)),null)
  assert.equal(new Growth().finish(),null)
})
test('file and stream agree, including fractional resampling and a final partial window',()=>{
  const pcm=tone(193,44100,3.8)
  const file=toRecipe(analysePCM(pcm,44100))
  for(const size of [128,257,1024,8128]){
    const mic=new VoiceAnalysis(44100)
    const growth=new Growth()
    let last=null
    for(let i=0;i<pcm.length;i+=size){
      growth.update(mic.push(pcm.subarray(i,i+size)))
      if(growth.recipe && growth.recipe!==last) {
        const previous=growCrystal(growth.recipe).data
        assert.deepEqual(previous,growCrystal(file).data.slice(0,previous.length))
        last=growth.recipe
      }
    }
    assert.deepEqual(growth.finish(),file)
  }
})
test('a different pitch changes the geometry, not only the seed',()=>{
  const low=toRecipe(analysePCM(tone(97),44100)),high=toRecipe(analysePCM(tone(258),44100))
  assert.ok(high.width<low.width)
  assert.ok(high.feather>low.feather)
  assert.ok(growCrystal(low).data.every(Number.isFinite))
  assert.ok(growCrystal(high).data.every(Number.isFinite))
  assert.notDeepEqual(growCrystal(low).data,growCrystal(high).data)
})
test('recipe is bounded, round trips through a URL and rejects unrelated fragments',()=>{
  const recipe=toRecipe(analysePCM(tone(176),44100))
  const tag=encodeRecipe(recipe)
  assert.equal(tag.length,63)
  assert.deepEqual(decodeRecipe(tag),recipe)
  for(const malformed of ['',null,'BAD','!!'.repeat(30)+'abc','A'.repeat(5000),'A'.repeat(63)])
    assert.equal(decodeRecipe(malformed),null)
})

test('two phrases with the same attack keep the core but grow different branches',()=>{
  const base=tone(154,24000,1.3)
  const emphatic=base.slice()
  for(let i=9600;i<emphatic.length;i++) emphatic[i]*=.08
  const loud=toRecipe(analysePCM(base,24000))
  const quiet=toRecipe(analysePCM(emphatic,24000))
  assert.equal(quiet.seed,loud.seed)
  assert.equal(quiet.heart,loud.heart)
  assert.equal(quiet.notes[0],loud.notes[0])
  assert.ok(quiet.notes[3]<loud.notes[3])
  assert.notDeepEqual(growCrystal(loud).data,growCrystal(quiet).data)
})

test('tiny and sustained phrases have a complete shareable recipe at release',()=>{
  const row={db:-22,centroid:1800,pitch:222,harmonic:.74,air:.3}
  for(const n of [5,7,12,13,16,19,20,110,255,399,400]){
    const growth=new Growth()
    growth.update(Array(n).fill(row))
    const result=growth.finish()
    assert.deepEqual(decodeRecipe(encodeRecipe(result)),result)
    const full=growCrystal(result).data
    assert.ok(full.every(Number.isFinite))
    if(growth.recipe){
      const partial=growCrystal(growth.recipe).data
      assert.deepEqual(partial,full.slice(0,partial.length))
    }
  }
})

test('isolated transients never choose a seed, and a quiet pitched onset is kept',()=>{
  const blip={db:-25,centroid:2010,pitch:0,harmonic:.2,air:.79}
  const silent={...blip,db:-90}
  const voice={db:-58,centroid:550,pitch:128,harmonic:.84,air:.15}
  const clean=Array(40).fill(voice)
  const noisy=[blip,silent,blip,silent,...clean.slice(0,21),silent,blip,silent,...clean.slice(21),silent,blip]
  const streaming=new Growth()
  for(let n=1;n<=noisy.length;n++) streaming.update(noisy.slice(0,n))
  assert.ok(streaming.recipe)
  assert.deepEqual(streaming.active,clean)
  assert.deepEqual(streaming.finish(),toRecipe(noisy))
  assert.deepEqual(toRecipe(noisy),toRecipe(clean))
})

test('replay trims quiet margins, keeps pauses and limits every audio channel',async()=>{
  const {phrase,sampleGain}=await import('../src/playback.js')
  const loud={db:-39,pitch:222,air:.12,harmonic:.9}
  const silent={...loud,pitch:0,harmonic:0,db:-90}
  const margin=Array(40).fill(silent)
  const word=Array(10).fill(loud)
  const before=toRecipe([...margin,...word,...margin,...word,...margin])
  const route=phrase([...margin,...word,...margin,...word,...margin])
  assert.equal(phrase(margin),null)
  assert.ok(route.offset>.4)
  assert.ok(route.seconds>1.2 && route.seconds<2)
  assert.ok(route.path[30].level===0 && route.path[60].level>0)
  assert.equal(route.path.at(-1).progress,1)
  assert.ok(route.path.every((p,i)=>!i || p.progress>route.path[i-1].progress))
  assert.ok(route.gain>1)
  const audio={numberOfChannels:2,length:300,sampleRate:100,
    getChannelData(n){return new Float32Array(300).fill(n?.5:.045)}}
  assert.equal(sampleGain(audio,route),.91/.5)
  assert.deepEqual(before,toRecipe([...margin,...word,...margin,...word,...margin]))
})

test('growth follows the stress of a syllable and the onset subsides on a held note',async()=>{
  const {phrase,accentFor}=await import('../src/playback.js')
  const rows=db=>Array.from({length:12},()=>({db,pitch:146,harmonic:.83,air:.16,centroid:530}))
  const frames=[...rows(-30),...rows(-17),...rows(-30)]
  assert.ok(accentFor(frames,12)>.7)
  assert.equal(accentFor(frames,22),0)
  assert.equal(accentFor(frames,24),0)
  const path=phrase(frames).path
  const growth=(a,b)=>path[b].progress-path[a].progress
  assert.ok(growth(12,21)>growth(24,33)*2)
  assert.equal(path[12].accent,accentFor(frames,12))
  assert.equal(path.at(-1).progress,1)
})

test('a steady room noise bed cannot choose the seed or keep a take open',()=>{
  let seed=24681,noise=0
  const room=Float32Array.from({length:24000*3},()=>{
    seed=Math.imul(seed,1664525)+1013904223>>>0
    noise=.81*noise+(seed/2**32-.5)*.012
    return noise
  })
  const background=analysePCM(room,24000)
  assert.ok(background[2].db>-56)
  assert.equal(toRecipe(background),null)
  const seeds=new Set()
  for(const hz of [128,188,253]){
    const pcm=room.slice()
    const sample=tone(hz,24000,.92)
    for(let i=0;i<sample.length;i++) pcm[14400+i]+=sample[i]*.32
    const frames=analysePCM(pcm,24000)
    const file=toRecipe(frames)
    seeds.add(file.seed)
    for(const chunk of [1,4,50,400]){
      const growth=new Growth()
      for(let n=chunk;n<frames.length;n+=chunk) growth.update(frames.slice(0,n))
      growth.update(frames)
      assert.ok(growth.active[0].db>-38)
      assert.ok(growth.seen-growth.lastSound>55)
      assert.deepEqual(growth.finish(),file)
    }
  }
  assert.equal(seeds.size,3)
})

test('the first quiet whisper and a soft sustained tone survive noise calibration',()=>{
  const hiss={db:-46,centroid:1804,pitch:0,harmonic:.25,air:.3}
  const swells=[-50,-47,-44,-41,-36,-38,-41,-43,-45,-46,-43,-38,-35,-42,-48]
  const whisper=swells.map(db=>({...hiss,db}))
  const calm=Array(20).fill({...hiss,pitch:176,harmonic:.96,db:-57})
  const room=Array(23).fill(hiss)
  assert.ok(toRecipe(whisper)?.feather>.85)
  assert.ok(toRecipe([...room,...whisper,...room])?.feather>.85)
  assert.deepEqual(toRecipe([...room,...calm,...room]),toRecipe(calm))
})
