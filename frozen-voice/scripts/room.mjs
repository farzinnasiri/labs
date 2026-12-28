// Feed every macOS test voice through the same low, steady background.
// The 600ms of noise before speech must not determine all seven centres.
import assert from 'node:assert/strict'
import {examples} from './fixtures.mjs'
import {analysePCM} from '../src/sound.js'
import {Growth,toRecipe} from '../src/recipe.js'
import {randomSequence} from '../src/crystal.js'

const voices=Object.values(await examples())
assert.equal(voices.length,7)
const rate=24000
for(const db of [-60,-53,-44]){
  const random=randomSequence(1986)
  const gain=10**(db/20)
  let history=0
  const room=Float32Array.from({length:6*rate},()=>{
    history=history*.81+(random()-.5)*1.98
    return gain*history
  })
  assert.equal(toRecipe(analysePCM(room,rate)),null)
  const seeds=new Set()
  for(const voice of voices) {
    assert.equal(voice.rate,rate)
    const clip=room.slice()
    for(let i=0;i<voice.pcm.length;i++) clip[rate*.6+i]+=voice.pcm[i]*.32
    const frames=analysePCM(clip,rate)
    const live=new Growth()
    for(let n=0;n<frames.length+5;n+=5) live.update(frames.slice(0,n))
    const result=toRecipe(frames)
    assert.ok(result)
    assert.deepEqual(live.finish(),result)
    assert.ok(live.seen-live.lastSound>55,'Speech tail must release the microphone')
    seeds.add(result.seed)
  }
  assert.equal(seeds.size,voices.length)
  console.log(db,'dB generator gain, noise rejected, distinct onsets',seeds.size)
}
