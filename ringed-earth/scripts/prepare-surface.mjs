// A small, deliberately shallow relief map for each photograph. Local
// luminance and larger changes in tone suggest the folds of the beach,
// stone and grasses. Structural normals and shadows are handled at runtime.
// R/G are lateral and depth slopes. B is a crevice / open surface weight.
import sharp from 'sharp'
sharp.concurrency(1)
sharp.cache(false)
const clamp = (x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x))
for (const name of ['cape','harbour','venice','bridge']) {
  if(process.argv[2] && !process.argv.includes(name)) continue
  const w = name==='cape'?2048:1536
  const h = w*3/8
  const raw={width:w,height:h,channels:1}
  const base=await sharp('public/land/'+name+'.webp').resize(w).removeAlpha().greyscale().raw().toBuffer()
  const blur = radius=>sharp(base,{raw}).greyscale().blur(radius).raw().toBuffer()
  const fine = await blur(.95), mid = await blur(3.2), broad = await blur(14)
  const out=Buffer.alloc(w*h*3)
  for(let y=0;y<h;y++) {
    for(let x=0;x<w;x++){
      const i=y*w+x
      const gain = name==='venice'?.71:name==='harbour'?.95:1.
      const detail = gain*clamp((y/h-.3)*7)
      const normal = (step)=>{
        const local = (fine[i+step]-fine[i-step])*.004
        const large = (mid[i+step*4]-mid[i-step*4])*.0027
        const extra = (broad[i+step*9]-broad[i-step*9])*.002
        return clamp((local+large+extra)*detail,-.46,.46)
      }
      const dx = x<9||x>=w-9 ? 0 : normal(1)
      const dy = y<9||y>=h-9 ? 0 : normal(w)
      const cavity = .64 + detail*((base[i]-mid[i])*.0062+(fine[i]-broad[i])*.0065)
      out[i*3] = Math.round(128-246*dx)
      out[i*3+1] = Math.round(128+246*dy)
      out[i*3+2] = Math.round(255*clamp(cavity))
    }
  }
  const info=await sharp(out,{raw:{width:w,height:h,channels:3}})
    .webp({quality:79,effort:3,smartSubsample:true}).toFile('public/land/'+name+'-surface.webp')
  console.log(name,info.size)
}
