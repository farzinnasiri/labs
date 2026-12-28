import sharp from 'sharp'
import { source } from './source.mjs'

sharp.concurrency(1)
sharp.cache(false)
const width = 4096, height = 1024, left = 3850, top = 1536
const image = await source('venice_sunrise').extract({left,top,width,height}).removeAlpha().raw().toBuffer()
const signal = new Float32Array(width*height*3)
const clamp = x => Math.max(0, Math.min(1,x))
const index = (x,y)=>((y-top)*width+x-left)*3
const ramp = (a,b,x)=>clamp((x-a)/(b-a))
let seed = 1268241
const random = ()=>((seed = (Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)

// Glazing, torchlight and reflected pools at the actual positions of the
// street lamps. RGB pack three unrelated masks, so use lossless storage.
function spot(x,y,w,h,energy,channel=0) {
  for (let j=Math.max(top,Math.floor(y-3*h));j<Math.min(top+height,y+3*h);j++) {
    for(let i=Math.max(left,Math.floor(x-3*w));i<Math.min(left+width,x+3*w);i++) {
      const d = ((i-x)/w)**2+((j-y)/h)**2
      if (d>9) continue
      signal[index(i,j)+channel] += energy*Math.exp(-d)
    }
  }
}

function windowLight(x,y,w,h,e) {
  spot(x,y,w,h,e)
  spot(x,y,w*3.4,h*2.9,e*.058)
  spot(x,y,w*7,h*6,e*.01)
}

// The island of San Giorgio Maggiore, from the campanile to the convent.
for(const [x,y,w,h,e] of [
  [5605,1933,12,16,1.08],[5607,1978,12,39,.33],[5733,2014,49,28,.26],
  [5774,2028,31,24,.89],[5682,2032,130,16,.22],[5716,1976,12,21,.68],
  [5656,1981,6,16,.65],[6518,2020,32,19,.49],[7628,1976,53,51,.55],
  [7576,2006,113,28,.45],[7467,2016,90,16,.72],[3937,2003,175,48,.51],
]) spot(x,y,w,h,e,2)
for (const x of [5596,5602,5609,5615]) windowLight(x,1931,1.8,4,.27)
for(const [start,count,dx,y] of [
  [5519,10,7.6,2037],[5620,12,8.5,2038],[5822,13,9,2031],
  [6160,16,7.4,2041],[6360,30,7.3,2038],[6590,14,7.5,2036],
  [7434,26,8.8,2007],[3860,30,6,2009],[3940,33,6.3,2029],[4117,13,7.8,2022],
]) {
  for(let i=0;i<count;i++) if (random()>.56) {
    windowLight(start+dx*i,y+(random()-.5)*1.3,1+random()*.83,1.6+random()*1.9,.05+.39*random())
  }
}
// Quay lights, disrupted by posts, roofs and boats.
for (const [a,b,y,step] of [[3870,4460,2040,22],[4510,4900,2040,33],[4930,5340,2045,31],
  [5350,5950,2048,26],[6105,6670,2046,21],[7270,7770,2032,14]]) {
  for (let x=a;x<b;x+=step) {
    if(random()<.18) continue
    const px=x+random()*2
    const k=index(Math.round(px),y)
    if(image[k+1]<102) continue
    const e=.05+random()**2*.92
    windowLight(px,y+random()*2,1.3,1,e)
    spot(px,2065,2.1,18,e*.15,2)
  }
}
for(const [x,y,s] of [[4380,1928,1],[4366,1960,.9],[4395,1956,.92],[4155,1978,.64],
  [4075,2003,.56],[4543,2015,.61],[4736,2006,.73],[4358,2025,.36],[4249,2025,.38],
  [7112,2013,.6],[7224,2015,.55],[7555,1955,.72],[7549,1980,.56],[7564,1978,.56],[7705,1995,.61]]) {
  windowLight(x,y,5*s,8*s,1.65)
  spot(x,y,22*s,24*s,.115)
  spot(x,y,55*s,55*s,.035)
}
for(const [x,y,w,h,e] of [
  [5302,2250,182,46,.92],[5300,2300,370,108,.4],[4380,2120,126,37,.74],
  [7085,2186,182,47,.88],[7562,2120,121,26,.58],[6062,2183,155,80,.23],
  [5410,2161,142,58,.21],[5725,2170,74,65,.19],[6818,2068,48,152,.31],
]) spot(x,y,w,h,e,2)

// Foreground water under and between individual gondolas.
for(let x=4160; x<7530; x++) {
  for(let y=2048; y<=2236; y++) {
    const k = index(x,y)
    const r=image[k], g=image[k+1], b=image[k+2]
    const promenade = 2238 - (x-5700)**2*.000060
    const skyWater = ramp(2049,2055,y)*ramp(2134,2091,y)*ramp(99,168,g)
    let wake = ramp(69,130,g)*ramp(-8,24,b-r)*ramp(6,19,g-r)
    if (x<5080) wake=.5*ramp(158,211,g)
    if (g-b < -30 || r-g > 61) wake=0
    signal[k+1] = Math.max(skyWater,wake*.82)*ramp(promenade,promenade-7,y)
  }
}
const data = Buffer.alloc(image.length)
for (let i=0;i<data.length;i+=3) {
  data[i] = Math.round(255*Math.sqrt(clamp(signal[i]/2)))
  data[i+1] = Math.round(255*clamp(signal[i+1]))
  data[i+2] = Math.round(255*Math.sqrt(clamp(signal[i+2]/1.5)))
}
const out=sharp(data,{raw:{width,height,channels:3}})
await out.webp({lossless:true,effort:3}).toFile('public/land/venice-light.webp')
