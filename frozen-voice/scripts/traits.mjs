import {readFile} from 'node:fs/promises'
import {examples} from './fixtures.mjs'
import {summarize} from '../src/sound.js'
import {toRecipe,audibleFrames} from '../src/recipe.js'
import {growCrystal} from '../src/crystal.js'
import {comparisons,coverage} from './shapes.mjs'

const clips={...await examples(),...JSON.parse(await readFile('.cache/sample-frames.json'))}
const rounded=rec=>Object.fromEntries(Object.entries(rec).map(([k,v])=>[k,Number(v.toFixed(2))]))
const values=Object.entries(clips).map(([name,{frames}])=>[name,audibleFrames(frames)])
for(const size of [13,400]){
  console.log('First',size,'audible hops')
  console.table(Object.fromEntries(values.map(([name,frames])=>[name,rounded(summarize(frames.slice(0,size)))])))
}
const recipes=values.map(([name,frames])=>[name,toRecipe(frames)])
console.table(Object.fromEntries(recipes.map(([name,r])=>{
  const {seed,notes,tone,air,...traits}=r
  const curve=keys=>keys.map(n=>Math.floor(n*9)).join('')
  return [name,{...rounded(traits),notes:curve(notes),tone:curve(tone),air:curve(air),prisms:growCrystal(r).count}]
})))
function radialFill(recipe) {
  const mask=coverage(recipe)
  const radii=Array.from({length:10},(_,i)=>(i+.5)*.1)
  const n=360
  return radii.map(r=>{
    let count=0
    for(let i=0;i<n;i++){
      const a=i/n*2*Math.PI
      const x=Math.round(127.5+125.44*r*Math.sin(a))
      const y=Math.round(127.5+125.44*r*Math.cos(a))
      count+=mask[y*256+x]
    }
    return Math.round(count*100/n).toString().padStart(3)
  }).join(' ')
}
for(const [name,r] of recipes) console.log(name.padEnd(10),radialFill(r))
const pairs=comparisons(recipes)
console.table(pairs.slice(0,7))
console.log('Median',pairs[Math.floor(pairs.length/2)].overlap)
