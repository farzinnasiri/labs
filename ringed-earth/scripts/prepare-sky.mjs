import sharp from 'sharp'
import { source } from './source.mjs'

sharp.concurrency(1)
sharp.cache(false)

// The cirrus and the cumulus decks drift at different speeds. Store both
// opacities and the premultiplied modelling light in a single RGB texture.
const width = 4096, height = width / 4
const out = Buffer.alloc(width * height * 3)
const clamp = x => Math.min(1, Math.max(0, x))
for (const [layer, id] of ['scythian_tombs_puresky', 'kloofendal_48d_partly_cloudy_puresky'].entries()) {
  const img = source(id).extract({left:0,top:0,width:8192,height:2048}).resize(width)
  const src = await img.clone().raw().toBuffer()
  const blur = await img.clone().blur(layer ? 18 : 58).raw().toBuffer()
  for (let i=0; i<out.length; i+=3) {
    const y = Math.floor(i/3/width)/height
    const x = (i/3%width)/width
    const r = src[i], g = src[i+1], b = src[i+2]
    const dr = r - blur[i], dg = g - blur[i+1], db = b - blur[i+2]
    const detail = dr*.9 + dg*.4 - db*.3
    if (layer === 0) {
      const t = clamp((y-.08)*3)*clamp((1-y)*12)
      out[i] = 255 * t * clamp((detail+3)*.016 + (r-b+18)*.006)
    } else {
      // Key against the changing blue of the air column. Feather out the
      // original solar disc so only the simulated Sun lights these clouds.
      const sun = Math.hypot((x-.594)*4, y-.46)
      const fade = clamp((y-.13)*5)*clamp((.97-y)*16)*clamp((sun-.072)*7)
      const air = 70-41*clamp((y-.68)/.27)
      const alpha = clamp((air*.86-(b-r)+.21*detail)/(air*.64))*fade
      const light = clamp(.51+(r-185)*.010+detail*.006)
      out[i+1] = 255 * alpha
      out[i+2] = 255 * alpha * light
    }
  }
}
const img = sharp(out,{raw:{width,height,channels:3}})
await img.clone().webp({quality:95, effort:3,smartSubsample:true}).toFile('public/clouds.webp')
await img.clone().resize(1500).jpeg({quality:90}).toFile('.work/clouds.jpeg')
