import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {MAX_SECONDS} from '../src/recipe.js'

const code=readFileSync(new URL('../src/capture-worklet.js',import.meta.url),'utf8')

// Exercise the exact processor Chrome imports, including buffer transfer and
// the last partial packet. A silent graph does not need a browser for this.
function capture(rate) {
  let Capture
  const received=[]
  runInNewContext(code,{
    sampleRate:rate,
    AudioWorkletProcessor:class {
      port={postMessage(data,transfer){
        received.push(structuredClone(data,{transfer}))
      }}
    },
    registerProcessor(name,processor){
      assert.equal(name,'voice-capture')
      Capture=processor
    },
  })
  const processor=new Capture({processorOptions:{seconds:MAX_SECONDS}})
  const frame=[new Float32Array(128).fill(.25),new Float32Array(128).fill(-.125)]
  const finish=()=>processor.port.onmessage({data:'finish'})
  return {received,finish,process:()=>processor.process([frame])}
}

test('manual release flushes the last mono samples exactly once',()=>{
  const {process,finish,received}=capture(48000)
  for(let i=0;i<11;i++) assert.equal(process(),true)
  finish()
  assert.equal(process(),false)
  assert.equal(received[0].length,1024)
  assert.equal(received[1].length,384)
  assert.equal(received[2],'end')
  assert.ok(received[0].every(sample=>sample===.0625))
})

test('the worklet stops at eight seconds, including mid-quantum',()=>{
  for(const rate of [44100,48000]){
    const {process,finish,received}=capture(rate)
    let blocks=0
    while(process() && ++blocks<rate*MAX_SECONDS/128+4) {}
    assert.equal(process(),false)
    finish()
    assert.equal(received.at(-1),'end')
    assert.equal(received.slice(0,-1).reduce((count,chunk)=>count+chunk.length,0),rate*MAX_SECONDS)
  }
})
