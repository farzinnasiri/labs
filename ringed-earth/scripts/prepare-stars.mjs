import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import sharp from 'sharp'

// Source: NASA / Goddard Space Flight Center Scientific Visualization Studio.
// Luminance only, stored as a single channel for an 11 MiB mipmapped atlas.
mkdirSync('.work',{recursive:true})
const file = '.work/stars.exr'
const url = 'https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004800/a004851/starmap_2020_4k.exr'
if (!existsSync(file)) execFileSync('curl',['-LsSf',url,'-o',file])
const width = 4096, height = 2048, n = width*height
const job = spawn('ffmpeg',['-v','error','-threads','1','-i',file,'-pix_fmt','gbrpf32le','-threads','1','-f','rawvideo','-'],{stdio:['ignore','pipe','inherit']})
const pixels = new Float32Array(n)
let i = 0, tail = Buffer.alloc(0)
const weights = [.715,.072,.213]
for await(const chunk of job.stdout) {
  const data = tail.length ? Buffer.concat([tail,chunk]) : chunk
  for (let j=0;j+4<=data.length;j+=4) {
    pixels[i%n] += data.readFloatLE(j)*weights[Math.floor(i/n)]
    i++
  }
  tail = data.subarray(data.length-data.length%4)
}
if (i !== n*3) throw Error('Star map decode incomplete')
const out = Buffer.alloc(n)
for (let i=0;i<n;++i) {
  // Suppress faint noise while retaining the structure of the Milky Way.
  out[i] = Math.round(255*Math.pow(Math.min(1,Math.max(0,pixels[i])),.94))
}
sharp.concurrency(1)
await sharp(out,{raw:{width,height,channels:1}}).webp({quality:92,effort:3}).toFile('public/starlight.webp')
