import assert from 'node:assert/strict'
import {study} from '../src/crystal.js'
import {toRecipe,encodeRecipe,decodeRecipe} from '../src/recipe.js'
import {examples} from './fixtures.mjs'
import {writeFile} from 'node:fs/promises'
import path from 'node:path'

// Run with node scripts/capture.mjs .cache/check --stability.
// Add --extended after generating WAVs with voices.sh for the 16-shape run.
const stress={
  caps:{seed:8235,spread:.56,plate:.12,density:.114,heart:.82,width:.41,feather:.37},
  bass:{seed:452,spread:.57,plate:.32,density:.09,heart:.24,width:.88,feather:.2},
  star:{seed:421,spread:.61,plate:.12,density:.76,heart:.94,width:.52,feather:.34},
  fern:{seed:36294,spread:.25,plate:.11,density:.61,heart:.27,width:.47,feather:1},
  solid:{seed:1902,spread:.11,plate:.94,density:.24,heart:.18,width:.85,feather:.18},
  sectors:{seed:7643,spread:.48,plate:.83,density:.21,heart:.88,width:.77,feather:.16},
}
export function studies(){
  return Object.entries(stress).map(([name,params])=>[name,decodeRecipe(encodeRecipe({
    ...study,...params,air:study.notes.map(()=>params.feather),tone:study.notes.map(()=>1-params.width)
  }))])
}

// Dev test only. Label the fragments that actually win the depth test in
// the renderer's ice target. Keep the vertex positions and depth writes.
export async function labelPlates(page){
  await page.addInitScript(()=>{
    const api=WebGL2RenderingContext.prototype
    const original=api.shaderSource
    api.shaderSource=function(shader,src){
      // R and G store a 16-bit instance number. B approximates exposed
      // luminance before the lens. A distinguishes tops from walls.
      if(src.includes('flat out vec4 dimensions;')) {
        src=src.replace('void main()', 'flat out highp int plateId; flat out highp int sideFace;\nvoid main()')
          .replace(/void main\(\)\s*\{/, '$& plateId=gl_InstanceID+1; sideFace=gl_VertexID<12?0:1;')
      }
      if(src.includes('vec3 studio(')) {
        src=src.replace('void main()', 'flat in highp int plateId; flat in highp int sideFace;\nuniform bool identify;\nvoid main()')
        const end=src.lastIndexOf('}')
        src=src.slice(0,end)+'if(identify){float v=dot(color.rgb,vec3(.24,.62,.14))*2.61;'+
          'v=min(v,.56+.42*(1.-exp(-max(0.,v-.56)*2.14)));'+
          'color=vec4(vec2(plateId&255,plateId>>8)/255.,v,sideFace==1?.5:1.);}}'
      }
      original.call(this,shader,src)
    }
  })
}

export async function stability({page,out,extended}) {
  const fixtures=studies()
  if(extended) for(const [name,{frames}] of Object.entries(await examples())) fixtures.push([name,toRecipe(frames)])
  const result=await page.evaluate(async({fixtures,extended})=>{
    const {stage,scene,state,example,current}=window.lab
    stage.pause()
    const {gl}=scene
    const {canvas}=gl
    const [w,h]=[canvas.width,canvas.height]
    const normal=gl.drawArraysInstanced
    const steps=extended?9:5
    const n=extended?896:640
    const neighbors=[4,-4,4*n,-4*n]
    const buffers=Array.from({length:3},()=>new Uint8Array(4*n*n))
    const poses=[
      ['idle',-.093,-.159,.239,1.26,1],
      ['growing',.146,-.374,-.39,.679,1.08],
      ['tilted',-.82,.716,1.089,1.26,1],
      ['macro',-.231,-.184,-.421,1.26,2.4],
    ]
    if(extended) {
      poses.push(['reveal',.202,-.366,-.452,.371,1.47],['portrait',.438,-.32,.743,1.32,1])
      const clips=await Promise.all([0,1,2].map(n=>example(n)))
      clips.forEach((v,i)=>fixtures.push([['love','hello','laugh'][i],v.recipe]))
    }
    let buffer,location
    gl.drawArraysInstanced=function(mode,start,count,instances){
      if(mode!==gl.TRIANGLES || count!==48) return normal.call(gl,mode,start,count,instances)
      if(!location) location=gl.getUniformLocation(gl.getParameter(gl.CURRENT_PROGRAM),'identify')
      if(!location) throw Error('Missing plate IDs')
      gl.uniform1i(location,1)
      normal.call(gl,mode,start,count,instances)
      gl.readPixels(0,0,n,n,gl.RGBA,gl.UNSIGNED_BYTE,buffer)
      gl.uniform1i(location,0)
    }
    const rows=[]
    try{
      canvas.width=canvas.height=n
      for(const [name,recipe] of fixtures){
        const pieces=scene.setRecipe(recipe)
        for(const [pose,x,y,z,progress,zoom] of poses) {
          let count=0,flips=0,flashes=0,stableFlashes=0,top=0,patches=0
          for(let i=0;i<steps;i++){
            buffer=buffers[i%3]
            scene.draw({...state,x:x+.00011*i,y:y+.00021*i,z:z+.00019*i,
              centerX:0,centerY:0,progress,zoom,radius:.45,light:undefined,time:2.6,portrait:pose==='portrait'})
            if(i<2) continue
            // At these steps even a tip moves only a fraction of a pixel.
            // Count A → B → A at the same sample, never across open sky.
            const a=buffers[(i+1)%3],b=buffers[(i+2)%3],c=buffer
            for(let j=4*n+4;j<c.length-4*n-4;j+=4){
              if(!a[j+3] || !b[j+3] || !c[j+3]) continue
              ++count
              const id=a[j]+256*a[j+1]
              if(id!==c[j]+256*c[j+1]) continue
              const middle=b[j]+256*b[j+1]
              const flash=Math.abs(a[j+2]-c[j+2])<=12 && Math.abs(a[j+2]-b[j+2])>=60
              if(id===middle) {
                if(flash) stableFlashes++
                continue
              }
              ++flips
              if(a[j+3]===255 && b[j+3]===255 && c[j+3]===255) ++top
              // Exclude subpixel boundary crossings. Count only reversals
              // also seen at all four adjacent pixels on the same pair.
              if(neighbors.every(d=>a[j+d]+256*a[j+d+1]===id &&
                c[j+d]+256*c[j+d+1]===id && b[j+d]+256*b[j+d+1]===middle)) ++patches
              if(flash) ++flashes
            }
          }
          if(!location || !count || gl.getError()) throw Error('No valid samples for '+name+' '+pose)
          rows.push({name,pose,pieces,count,flips,top,patches,flashes,stableFlashes})
        }
        await new Promise(requestAnimationFrame)
      }
    } finally {
      gl.drawArraysInstanced=normal
      canvas.width=w; canvas.height=h
      scene.setRecipe(current.recipe)
      stage.resume()
    }
    return {n,steps,rows,fixtures}
  },{fixtures,extended})
  await writeFile(path.join(out,'stability.json'),JSON.stringify(result,null,2))
  const table={}
  for(const row of result.rows){
    for(const key of [row.name,'total']){
      table[key]??={}
      for(const metric of ['count','flips','top','patches','flashes','stableFlashes']){
        table[key][metric]=(table[key][metric]||0)+row[metric]
      }
    }
  }
  console.table(table)
  console.log('Caps at rest',result.rows[0])
  // A thin moving boundary can cover a single sample for just one frame.
  // Allow for subpixel rasterization differences between drivers, while
  // rejecting broad reversals like the ones on the overlapping caps.
  for(const row of result.rows){
    const label=row.name+' / '+row.pose
    assert.ok(row.flips<row.count*.001, 'Unstable plate order on '+label)
    assert.ok(row.patches<=Math.max(3,row.count*.00001), 'Flickering patch on '+label)
  }
}
