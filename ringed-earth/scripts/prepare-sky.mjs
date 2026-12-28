import sharp from 'sharp'
import { source } from './source.mjs'
sharp.concurrency(1)
sharp.cache(false)

// Extract opacity/detail, never the source sky colour or the original sun.
// Red and green hold the high and low decks. Blue encodes the low deck shading.
const width = 4096, height = width / 4
const out = Buffer.alloc(width * height * 3)
const clamp = x => Math.min(1, Math.max(0, x))
for (const [layer, id] of ['scythian_tombs_puresky', 'kloppenheim_05_puresky'].entries()) {
  const img = source(id).extract({left:0,top:0,width:8192,height:2048}).resize(width)
  const src = await img.clone().raw().toBuffer()
  const blur = await img.clone().blur(layer ? 26 : 58).raw().toBuffer()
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
      const t = clamp((y-.44)*10)*clamp((.99-y)*14)
      // Project the shadowing field only onto visible vapour. The
      // earlier independent high-pass key made transparent wisps catch
      // bright filaments of light when filtered near the Sun.
      const alpha = t * clamp((dr-db + .26*detail-2)*.018)
      const lit = clamp(.43 + .0085*detail)
      out[i+1] = 255 * alpha
      out[i+2] = 255 * alpha * lit
    }
  }
}
// Reduce chroma ringing where a dark cloud meets the thin high layer.
const img = sharp(out,{raw:{width,height,channels:3}}).blur(.78)
await img.clone().webp({quality:93, effort:3,smartSubsample:true}).toFile('public/clouds.webp')
await img.clone().resize(1800).jpeg({quality:90}).toFile('.work/clouds.jpeg')
