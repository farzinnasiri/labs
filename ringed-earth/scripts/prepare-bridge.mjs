// The bridge is a photographic panorama. Remove the baked-in long exposure
// traffic using the empty part of the near carriageway. Keep the
// barriers, grassy banks, lane markings and only the most distant cars.
import sharp from 'sharp'
import { source } from './source.mjs'

sharp.cache(false)
sharp.concurrency(1)
const left = 2230, top = 1440, width=4096, height=1536
const original = await source('highway_bridge_sunset').extract({left,top,width,height}).ensureAlpha().raw().toBuffer()
const image = Buffer.from(original)
const signals = Buffer.alloc(width*height*3)
const clamp = x=>Math.min(1,Math.max(0,x))
const ramp = (a,b,x)=>clamp((x-a)/(b-a))
const key = (v,level,w)=>clamp(.5+(level-v)/w)
const index = (x,y)=>(y-top)*width+x-left
function skyline(x,y,r,g,b) {
  if(y>2046) return 1
  if(y<1504) return 0
  if(x<3335 || x>5940) {
    const threshold = 168+13*ramp(1580,1950,y)
    if(y<1975 || x<3290 || x>5990) return key(g,threshold,38)
  }
  if(Math.abs(x-3598)<68 && y<2023) return key(.69*g+.31*r,167+13*ramp(1500,1960,y),35)
  if (y<1988) return 0
  // Bright zinc roofs sit below the far ridge. Their colour is nearly
  // identical to the sunset sky, so keep the traced horizon above them.
  if (x>=4220 && x<5092) {
    const roofline = 2026+15*ramp(4340,4890,x)
    if (y>=roofline) return 1
  }
  if (x>=5092 && x<5420 && y>=2043-.25*Math.min(x-5092,61)) return 1
  const ridge = key(Math.min(r-183,g-165),0,17)
  const roof = x>5090 && x<5410 && y>2018 ? key(r-b,15,12) : 0
  return Math.max(ridge,roof,ramp(2039,2047,y))
}

// Top edge of the steel railing in the source equirectangular view.
const lip = [
  [2230,2050],[2345,2148],[2420,2228],[2528,2321],[2680,2450],
  [2770,2521],[2858,2581],[3008,2678],[3105,2731],[3255,2801],
  [3440,2865],[3590,2900],[3740,2935],[3930,2972],[4140,2990],
  [4500,2987],[4810,2948],[5000,2884],[5260,2791],[5450,2703],
  [5680,2579],[5910,2420],[6330,2180],
]
function rail(x) {
  const i=lip.findIndex(p=>p[0]>=x)
  if(i<1)return lip[0][1]
  const [a,b]=lip[i-1],[c,d]=lip[i]
  return b+(d-b)*(x-a)/(c-a)
}
const cuts = Array.from({length:width},(_,i)=>rail(i+left))
const rays = Array.from({length:width},(_,i)=>{
  const t=(i+left-3601)*Math.PI/4096
  return [Math.sin(t),Math.cos(t)]
})
// The outer shoulders diverge from different points at the crest.
// Distances here are pixels from the centre of the reservation.
const shoulders = [
  [2112,46,41],[2128,65,58],[2140,84,76],[2158,123,111],
  [2176,161,148],[2203,214,198],[2227,264,248],[2250,316,300],[2317,455,437],
]
function shoulder(y,right) {
  const high = shoulders.findIndex(pair=>pair[0]>=y)
  if (high<1) return 1
  const a=shoulders[high-1], b=shoulders[high], k=right?2:1
  return a[k]+ramp(a[0],b[0],y)*(b[k]-a[k])
}
const blend=(a,b,f)=>Math.round(a*(1-f)+b*f)
for(let row=0; row<height; row++) {
  const y=top+row
  const tangent = Math.tan((y-2048)*Math.PI/4096)
  const rightWidth=shoulder(y,true), leftWidth=shoulder(y,false)
  const sampleY = 2286+Math.round(.812*(y-2125))
  const sampleDip = Math.tan((sampleY-2048)*Math.PI/4096)
  for(let col=0; col<width; col++) {
    const x=left+col
    const i=row*width+col,k=i*4
    image[k+3]=Math.round(255*skyline(x,y,image[k],image[k+1],image[k+2]))
    if (y<2098 || y>cuts[col]+6) continue
    const [s,c]=rays[col]
    const across=s/(tangent-.037*c)
    const guard = ramp(cuts[col]+2,cuts[col]-4,y)
    const road = guard * ramp(2.26,1.71,Math.abs(across)) * ramp(2098,2125,y)
    signals[i*3+1] = Math.round(road*255)
    if (x<3601 && across<=-.25 && across>=-1.92) {
      const mask = guard*ramp(2170,2228,y)*ramp(.25,.36,-across)*ramp(1.86,1.63,-across)
      const from = index(7202-x,y)*4
      for(let n=0;n<3;n++) image[k+n]=blend(image[k+n],original[from+n],mask)
    }
    if (y<2123 || y>2306) continue

    // A lorry above the far shoulder crosses the grass and the asphalt.
    // Reconstruct the bank first, leaving room for the road below.
    if (x>3664 && x<3712 && y<=2179) {
      const cover=ramp(3664,3673,x)*ramp(3712,3704,x)*ramp(2123,2129,y)*ramp(2179,2161,y)
      const bank=index(x+67,y)*4
      for(let n=0;n<3;n++) image[k+n]=blend(image[k+n],original[bank+n],cover)
    }
    const distance=Math.abs(x-3601), edge=x>3601?rightWidth:leftWidth
    if (distance>=edge) continue
    const cover=ramp(2123,2147,y)*ramp(2306,2271,y)*ramp(.156,.27,Math.abs(across))*ramp(edge,edge-5,distance)
    if (cover<=0) continue
    // Reproject clean asphalt back down the road along its perspective.
    // Invert sin(bearing)/(tan(dip) - grade*cos(bearing)) at sampleY.
    // Fall off before the verge. Use a gentle bend here instead of
    // clamping every outer pixel to the same horizontal sample.
    const u=Math.abs(across)
    const lane=u<1.43?u:1.43+.23*Math.tanh((u-1.43)*3.2)
    const b=.037*lane
    const a=Math.asin(lane*sampleDip/Math.sqrt(1+b*b))-Math.atan(b)
    const sourceX=3601+a*4096/Math.PI
    const base=Math.floor(sourceX), fraction=sourceX-base
    const offset=index(base,sampleY)*4
    const soften=.22*ramp(2282,2153,y)
    for(let n=0;n<3;n++) {
      const haze=(2306-y)*.033
      const value=blend(original[offset+n],original[offset+n+4],fraction)*(1-2*soften)
                  +(original[offset+n-4]+original[offset+n+8])*soften+haze
      image[k+n]=blend(image[k+n],value,cover)
    }
  }
}

let seed = 127094
const random = ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
// Channels are warm emission, traffic coverage and indirect lamp light.
// Store square roots so the weakest lights on the ridge survive encoding.
function add(x,y,energy,c=0) {
  const i=index(x,y)*3+c
  const old=signals[i]/255
  signals[i]=Math.round(Math.sqrt(clamp(old*old+energy))*255)
}
function pool(x,y,w,h,energy,c=2) {
  for(let j=Math.max(top,Math.floor(y-3*h));j<Math.min(top+height,y+3*h);j++) {
    for(let i=Math.max(left,Math.floor(x-3*w));i<Math.min(left+width,x+3*w);i++) {
      const t=((i-x)/w)**2+((j-y)/h)**2
      if(t<9) add(i,j,energy*Math.exp(-t),c)
    }
  }
}
function light(x,y,w,e) {
  pool(x,y,w,w*.81,e,0)
  pool(x,y,w*4.1,w*3.4,.046*e,0)
  pool(x,y,w*8.6,w*7.7,.009*e,0)
}
const windows=[]
function windowPane(x,y,w,h,e) {
  windows.push({x:x+w*.5,y:y+h*.5,w,h,phase:32+(x*17+y*79)%222})
  for(let j=0;j<h;j++) for(let i=0;i<w;i++){
    if(i===Math.floor(w*.5) || j===Math.floor(h*.38))continue
    const curtain=.68+.26*Math.sin(i*.94)+.06*random()
    add(x+i,y+j,e*curtain*(.88+.12*j/h))
  }
  pool(x+w*.5,y+h*.5,w*1.35,h*1.35,.043*e,0)
  pool(x+w*.5,y+h*.5,w*3.8,h*2.7,.36*e)
}
// Windows on the three levels of the flats. Leave the majority unlit.
for(const [x,y,w,h,e] of [
  [136,95,5,10,.21],[153,124,5,10,.77],[284,99,7,9,.67],[309,134,6,9,.26],
  [345,99,9,19,.71],[345,135,9,17,.32],[434,110,4,13,.4],[478,143,4,12,.45],
  [594,104,15,22,.86],[631,103,10,14,.34],[675,153,10,11,1.02],
  [730,105,19,17,.24],[738,150,12,20,.61],[851,107,13,39,.32],
  [912,159,9,16,.22],[971,104,12,15,.53],[1032,105,13,14,.82],
  [1088,105,23,22,.66],[1093,162,16,19,.9],[1246,124,16,23,.32],
  [1308,119,5,18,.74],[1353,154,9,18,.25],
])windowPane(4220+Math.round(x/.84),1960+Math.round(y/.84),Math.round(w/.84),Math.round(h/.84),e)
for(const [x,y] of [[4430,2183],[4602,2192],[4850,2212],[5075,2223],[5293,2238],[5558,2240],[5743,2249],[5939,2242]]) {
  light(x,y,2.4,.94)
  pool(x,y+24,47,38,.22)
}
for (const [x,y] of [[2696,2098],[2465,2045],[4017,2080],[4157,2081],[3821,2109]]) {
  light(x,y,2.4,.91)
  pool(x,y+33,41,24,.4)
}
for(let n=0;n<245;n++) {
  const x = 3212+random()*1170, y=2035+random()**1.4*55
  if(image[4*index(Math.round(x),Math.round(y))+3]<252) continue
  light(x,y,.76+random()*.7,.02+random()**3*.62)
}
for(let i=0;i<61;i++) {
  const t=random(), direction=i%2?1:-1
  const x=3601+direction*(7+random()*42)*t
  light(x,2075+t*67,.57+.92*t,.084+random()*.52)
}
pool(3599,2252,211,91,.76)
pool(3599,2545,360,232,.31)
pool(3002,2206,235,88,.19)

// The flats and roadway never overlap here. The green channel above
// the verge can carry a separate dusk schedule for each household.
// Interpolate into the light spilled onto the surrounding walls.
for (let y=2010;y<2180;y++) for (let x=4300;x<5920;x++) {
  const i=index(x,y)*3
  if (!signals[i] && !signals[i+2]) continue
  let total=0, schedule=0
  for (const pane of windows) {
    const d=((x-pane.x)/pane.w)**2+((y-pane.y)/pane.h)**2
    if (d>=18) continue
    const weight=ramp(18,6,d)/(.3+d)**2
    total+=weight
    schedule+=weight*pane.phase
  }
  if (total>0) signals[i+1]=Math.round(schedule/total)
}

const land = sharp(image,{raw:{width,height,channels:4}})
const info = await land.clone().webp({quality:90,alphaQuality:99,effort:3}).toFile('public/land/bridge.webp')
console.log('Bridge',info.size)
await land.clone().resize(1800).flatten({background:'#31223d'}).jpeg({quality:92}).toFile('.work/bridge-mask.jpeg')
const maps=sharp(signals,{raw:{width,height,channels:3}})
const data=await maps.clone().resize(2048).webp({lossless:true,effort:3}).toFile('public/land/bridge-light.webp')
console.log('Light map',data.size)
await maps.clone().resize(1300).jpeg({quality:94}).toFile('.work/bridge-lights.jpeg')
