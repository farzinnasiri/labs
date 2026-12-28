import {readFile,readdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {analysePCM,summarize} from '../src/sound.js'

export async function examples(){
  const dir='.cache/audio/'
  const result={}
  for(const name of (await readdir(dir)).filter(n=>n.endsWith('.wav'))){
    const wav=await readFile(dir+name)
    const data=wav.indexOf('data')+8
    const fmt=wav.indexOf('fmt ')+8
    if(wav.readUInt16LE(fmt+2)!==1 || wav.readUInt16LE(fmt+14)!==16) throw Error('Need 16-bit mono')
    const rate=wav.readUInt32LE(fmt+4)
    const pcm=Float32Array.from(new Int16Array(wav.buffer,wav.byteOffset+data,wav.readUInt32LE(data-4)/2),s=>s/32768)
    result[name.split('.')[0]]={pcm,rate,frames:analysePCM(pcm,rate)}
  }
  return result
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const fixtures=await examples()
  for (const n of [12,1e9]){
    const results={}
    for(const [name,{frames}] of Object.entries(fixtures)){
      const audible=frames.filter(f=>f.db>-58).slice(0,n)
      const row={n:audible.length,...summarize(audible)}
      results[name]=Object.fromEntries(Object.entries(row).map(([k,v])=>[k,+v.toFixed(2)]))
    }
    console.table(results)
  }
}
