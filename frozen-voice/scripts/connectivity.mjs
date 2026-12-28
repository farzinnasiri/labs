// Look for visible detached tips while the same geometry is growing.
// Rasterized, eight-connected masks can miss stems below one pixel in width.
import {readFile} from 'node:fs/promises'
import {coverage} from './shapes.mjs'
import {examples} from './fixtures.mjs'
import {toRecipe} from '../src/recipe.js'

function islands(mask,side) {
  const queue=new Int32Array(mask.length)
  const deltas=[1,-1,side,side+1,side-1,-side,-side+1,-side-1]
  const areas=[]
  for(let i=0;i<mask.length;i++) {
    if(!mask[i]) continue
    let next=1
    queue[0]=i
    mask[i]=0
    for(let n=0;n<next;n++) {
      const current=queue[n]
      for(const delta of deltas){
        const index=current+delta
        if(!mask[index])continue
        queue[next++]=index
        mask[index]=0
      }
    }
    areas.push(next)
  }
  return areas.sort((a,b)=>b-a)[1]??0
}

const samples=await readFile('.cache/sample-frames.json','utf8').then(JSON.parse).catch(()=>({}))
const side=256
for(const [id,{frames}] of Object.entries({...await examples(),...samples})){
  const recipe=toRecipe(frames)
  const gaps={}
  for(let i=1;i<=29;i++) {
    const t=i*.04
    const area=islands(coverage(recipe,side,t),side)
    if(area>1) gaps[t.toFixed(2)]=area
  }
  console.log(id,gaps)
}
