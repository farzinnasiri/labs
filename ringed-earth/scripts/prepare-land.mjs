// Optional asset build. Inputs are the 8k tonemapped 360° CC0 panoramas.
// The app ships with the results. At runtime the sky and lake are WebGL.
import sharp from 'sharp'
import { mkdirSync } from 'node:fs'
import { source } from './source.mjs'
sharp.concurrency(1)
sharp.cache(false)
mkdirSync('.work', { recursive: true })
mkdirSync('public/land', { recursive: true })

const clamp = x => Math.min(1, Math.max(0, x))
const key = (v, threshold, width) => clamp(0.5 + (threshold - v) / width)
const linear = (x, points) => {
  for (let i = 2; i < points.length; i += 2) {
    if (x < points[i]) {
      const t = clamp((x - points[i - 2]) / (points[i] - points[i - 2]))
      return points[i - 1] + t * (points[i + 1] - points[i - 1])
    }
  }
  return points.at(-1)
}

// Hand-tuned keys work on the original equirectangular pixel coordinates.
// Keep the tiny railings, masts, lanterns and tree branches in silhouette.
function cape(x, y, r, g, b) {
  if (y > 2043) return 1
  if (y < 1550 || (x < 4340 && y < 2009)) return 0
  if (y < 1887) {
    const tower = x > 4991 && x < 5105
    const mast = x > 5154 && x < 5181 && y > 1792
    if (!tower && !mast) return 0
    if (y > 1572 && y < 1596 && x > 5028 && x < 5072) return 1
    return key(r, y < 1650 ? 216 : 227, 26)
  }
  if (x > 4760 && x < 5500) return key(r * .7 + g * .3, 234, 28)
  if (y < (x < 4900 ? 1998 : 1932)) return 0
  return key(g * .6 + b * .4, x < 4480 || x > 6590 ? 210 : 226, 26)
}

function venice(x, y, r, g, b) {
  if (y > 2047) return 1
  if (y < 1725 || (y < 1875 && x < 4950)) return 0
  const p = clamp((y - 1890) / 140)
  if (x < 6030) {
    const red = linear(x, [3850,222, 4080,237, 5150,233, 5480,225, 5680,211, 5880,196, 6030,187])
    const score = Math.min(r - red + p * (x < 5280 ? 21 : 18), g - 165 + p * 3)
    const a = key(score, 0, 17)
    if (y < 1906 && x > 5200 && x < 5395 && g < 185) return 1
    if (x > 4884 && x < 4942 && y < 2004) return 0
    if (y > 2036 && x > 4400 && x < 5300) return Math.max(a, clamp((y - 2036) * .18))
    return a
  }
  const threshold = linear(x,[6030,181, 6330,174, 6690,168, 6900,161, 7200,158, 7400,157, 7946,161])
  return key(.72 * g + .28 * r, threshold - p * 3, 11)
}

const pier = [2105,3280, 2117,3360, 2146,3459, 2190,3550, 2300,3654,
  2445,3806, 2590,3926, 2710,4034, 2880,4243, 3072,4480]
const shore = [3300,2094, 3500,2091, 3980,2069, 4145,2066, 4156,2060, 4160,2054,
  4630,2055, 5500,2057, 6300,2053, 6640,2052]
function harbour(x, y, r, g, b) {
  if (y < 1850) return 0
  if (y < 2035) {
    const threshold = linear(x,[2500,168, 3070,171, 3630,186, 4000,201, 4460,208,
      4700,212, 4970,211, 5260,209, 5480,198, 6120,178, 6800,174])
    return key(g, threshold, 12)
  }
  if (x < 3270) return 1
  if (y < 2105) return key(y, linear(x, shore), 2)
  return key(x, linear(y, pier), 3)
}
const sites = {
  cape: ['seal_point_lighthouse', 2980, cape],
  venice: ['venice_sunrise', 3850, venice],
  harbour: ['small_harbour_sunset', 2500, harbour],
}
for (const [site, [id,left,matte]] of Object.entries(sites)) {
  if (process.argv[2] && !process.argv.includes(site)) continue
  const rect = {left, top: 1440, width: 4096, height: 1536}
  const rgba = await source(id).extract(rect).ensureAlpha().raw().toBuffer()
  for (let i = 0; i < rgba.length; i += 4) {
    const x = left + (i / 4) % rect.width
    const y = rect.top + Math.floor(i / 4 / rect.width)
    const a = matte(x, y, rgba[i], rgba[i + 1], rgba[i + 2])
    rgba[i + 3] = Math.round(255 * a)
  }
  const img = sharp(rgba, {raw: {width: rect.width, height: rect.height, channels:4}})
  const info = await img.clone().webp({quality: 91, alphaQuality: 99, effort: 3}).toFile('public/land/'+ site +'.webp')
  console.log(site, info.size)
  await img.clone().resize(1800).extract({left:0,top:26,width:1800,height:385}).flatten({background:'#163569'}).jpeg({quality:90}).toFile('.work/'+site+'-mask.jpeg')
}
