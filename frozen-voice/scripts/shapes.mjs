import {pathToFileURL} from 'node:url'
import {growCrystal} from '../src/crystal.js'
import {toRecipe} from '../src/recipe.js'
import {examples} from './fixtures.mjs'

// Compare silhouettes with the same radius and orientation, independently of
// lighting and focus. Scan-convert each convex prism footprint as in ice.vert.
export function coverage(recipe,side=256,progress=1.3) {
  const {data}=growCrystal(recipe)
  const mask=new Uint8Array(side*side)
  const unit=side*.49,origin=(side-1)*.5
  for(let i=0;i<data.length;i+=16){
    const growth=Math.min(1,(progress-data[i+10])/(data[i+11]-data[i+10]))
    if(growth<=0) continue
    const centered=data[i+15]!==0
    const len=data[i+4]*(centered?Math.sqrt(growth):growth)
    const t=Math.min(1,growth/.19)
    const w=Math.min(data[i+5]*t*t*(3-2*t),len*.4330127)
    const shift=centered?(data[i+4]-len)*.5:0
    const cos=data[i+2],sin=data[i+3]
    const x=data[i]+shift*sin,y=data[i+1]+shift*cos
    const root=w*data[i+12],tip=w*data[i+13]
    const a=Math.min(len*.49,root*.57735027),b=len-Math.min(len*.49,tip*data[i+14])
    const shape=[[0,0],[root,a],[tip,b],[0,len],[-tip,b],[-root,a]]
      .map(([u,v])=>[origin+unit*(x+cos*u+sin*v),origin+unit*(y-sin*u+cos*v)])
    const rows=shape.map(p=>p[1])
    const lo=Math.max(0,Math.ceil(Math.min(...rows))),hi=Math.min(side,Math.ceil(Math.max(...rows)))
    for(let row=lo;row<hi;row++){
      let left=side,right=-1
      for(let j=0;j<6;j++){
        const [u,v]=shape[j],[r,s]=shape[(j+1)%6]
        if((row<v)===(row<s)) continue
        const at=u+(r-u)*(row-v)/(s-v)
        left=Math.min(left,at)
        right=Math.max(right,at)
      }
      if(right>=left) mask.fill(1,row*side+Math.max(0,Math.ceil(left)),row*side+Math.min(side,Math.floor(right)+1))
    }
  }
  return mask
}

export function comparisons(recipes){
  const masks=recipes.map(([name,recipe])=>[name,coverage(recipe)])
  const pairs=[]
  for(const [index,[a,x]] of masks.entries()){
    for(const [b,y] of masks.slice(0,index)){
      let union=0,intersection=0
      for(let i=0;i<x.length;i++){
        union+=x[i]|y[i]
        intersection+=x[i]&y[i]
      }
      pairs.push({a,b,overlap:+(intersection/union).toFixed(3)})
    }
  }
  return pairs.sort((a,b)=>b.overlap-a.overlap)
}

if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const recipes=Object.entries(await examples()).map(([name,value])=>[name,toRecipe(value.frames)])
  const pairs=comparisons(recipes)
  console.log('Frontal mask intersection over union, highest overlap first')
  console.table(pairs.slice(0,8))
  console.log('Median',pairs[Math.floor(pairs.length/2)].overlap)
}
