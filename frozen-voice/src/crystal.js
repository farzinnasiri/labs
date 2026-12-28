// One radial arm, mirrored across its spine and repeated six times. Coordinates
// are in crystal radii. Angles are measured clockwise from the positive Y axis.
const turn = Math.PI / 3
const sin60 = Math.sin(turn)
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))

export function randomSequence(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let x = Math.imul(s ^ s >>> 15, 1 | s)
    x ^= x + Math.imul(x ^ x >>> 7, 61 | x)
    return ((x ^ x >>> 14) >>> 0) / 4294967296
  }
}

export const study = {
  seed: 1638, spread: 0.82, plate: 0.25, density: 0.66,
  heart: 0.37, width: 0.38, feather: 0.89,
  notes: [0.34, 0.84, 0.36, 0.55, 0.72, 0.3, 0.9, 0.7, 0.4, 0.26, 0.84, 0.46],
}

export function growCrystal(recipe) {
  const { seed, spread, plate, density, heart, width, feather, notes } = recipe
  const rand = randomSequence(seed)
  const facet = randomSequence(seed ^ 214)
  const pieces = [], branches=[]
  // A hexagonal bevelled prism, its growth interval and taper. Kinds 0, 1, 2
  // and 3 distinguish needles, plates, core and primary veins.
  function prism(x,y,angle,length,radius,z,depth,kind,start,end,
      foot=1, tip=1, point=.57735, unique=false) {
    if (length < 0.002 || radius < 0.0007) return
    radius = Math.min(radius, length * 0.43301)
    const variant = facet()
    for (let arm = 0; arm < (unique ? 1 : 6); arm++) {
      const t = arm * turn, c = Math.cos(t), s = Math.sin(t)
      pieces.push(x*c+y*s, y*c-x*s, Math.cos(t+angle), Math.sin(t+angle),
        length, radius, z, depth, kind, variant, start, end, foot,tip,point,Number(unique))
    }
  }

  function plaque(x, y, angle, r, z, depth, kind, time, unique) {
    prism(x - Math.sin(angle)*r, y - Math.cos(angle)*r,
      angle, 2*r, r*sin60, z, depth, kind, Math.max(0,time-r*.52), time+r*.6,
      1,1,.57735,unique)
  }

  // The crystal habit is continuous. A steady low note fills the valleys
  // between arms. Bright air separates them into ferns, changing pitch grows
  // a second star and a strong attack spreads material out to the tips.
  function ramp(a,b,x) {
    const t=clamp((x-a)/(b-a),0,1)
    return t*t*(3-2*t)
  }
  const steady=1-ramp(.14,.46,spread)
  const solid=ramp(.45,.6,plate)*steady
  const sector=ramp(.39,.57,plate)*(1-solid)*(1-.83*ramp(.68,1,spread))
  const fern=ramp(.44,.9,feather)*(1-ramp(.41,.82,spread))
  const star=ramp(.29,.83,heart)*(1-.74*sector)
  const cap=(1-ramp(.14,.37,density))*(1-sector)*(1-solid)*(1-.6*steady)
  const bloom=ramp(.34,.86,spread)*(1-star)*(1-cap)
  // A larger dynamic range sends more material into the broad faces.
  // Steady, breathy input still branches into a lace of narrow ferns.
  const sheet=ramp(.11,.84,bloom)*(1-.52*sector)
  const needle=ramp(.21,.5,density)*steady
  const spear=steady*(1-ramp(.2,.35,heart))*ramp(.2,.34,density)
  const stem=.033+.032*width+.008*bloom+.014*sheet-.02*fern-.012*star-.008*spear
  const core=.113+.117*heart+.126*needle+.055*bloom+.029*cap+.046*spear-.048*fern+.059*sector+.064*solid+.033*sheet
  const rows=12
  const span=.94-core
  const spacing=span/rows
  const rhythm=2+Math.floor((1-density)*1.6+rand()*.9+1.12*sheet)
  const offset=Math.floor(rand()*rhythm)
  const tipRadius=.048+.041*width+.167*cap+.026*bloom+.041*sheet-.035*fern-.043*spear
  const flare=.97+.26*width+.42*bloom

  // Basal plates, primary ribs and the six terminal caps have a continuous
  // path to the nucleus. Fan geometry added later cannot disturb this base.
  if(solid>.03){
    const r=core+(1-core)*solid
    plaque(0,0,0,r,-.009,.013,1,r*.48,true)
    plaque(0,0,0,r*.904,-.005,.011,1,r*.47,true)
    plaque(0,0,turn*.5,r*.701,-.003,.011,1,r*.395,true)
  }
  if(sector+solid>.05){
    const origin=.06+.21*(1-sector)
    const length=.96-origin
    const radius=.049+.207*sector+.097*solid
    prism(0,origin,0,length,radius,-.005,.013,1,origin,.99,.105,1.14)
    prism(0,origin+.02,0,length*.88,radius*.7,.0002,.011,1,origin+.03,.91,.12,1.,1.732)
  }
  const rib=stem*(1-.37*solid)
  prism(0,0,0,1,rib,.003-.009*solid,.008+stem*.108,3,0,1,
    1.1+.34*needle+.31*sector,.49+.38*width-.19*spear,1.732)
  prism(0,core*.51,0,.95-core*.51,rib*.44,.008-.008*solid,.007,3,core*.51,.96,1,.62,1.732)
  if(tipRadius>.042 && solid<.64) {
    const y=1-tipRadius
    if(cap>.36 || solid>.39) plaque(0,y,0,tipRadius,.001,.012,1,y)
    else prism(0,1-3.1*tipRadius,0,3.1*tipRadius,tipRadius,.001,.011,1,
      1-3.1*tipRadius,1,.41,1.,.57735)
    if(tipRadius>.112) plaque(0,y,0,tipRadius*.73,.006,.009,1,y+.008)
    if(cap>.36){
      // A contracting stem flares out beneath the terminal cap. Small
      // rhomboid twins can split from it where the pitch is rising.
      const rise=tipRadius*(1.68+.46*heart)
      prism(0,y-rise,0,rise+tipRadius*.26,tipRadius*.77,-.002,.013,
        1,y-rise,y+tipRadius*.26,.16,1.08,1.732)
      for(const hand of [-1,1]){
        const at=y-tipRadius*.79
        const reach=tipRadius*(.77+.68*heart)
        const wide=tipRadius*(.197+.36*heart)
        prism(0,at,hand*turn,reach,wide,.004,.009,1,at,at+reach*.86,.4,1.18,.57735)
      }
    }
  }
  if(bloom>.3) {
    // A rapid swelling sound feeds a thin transparent web between the ribs.
    const base=core*.58
    const len=.966-base
    const w=stem*(1.65+.54*bloom)
    prism(0,base,0,len,w,-.005,.014,1,base,.966,.14,.95,1.732)
    prism(0,base,0,len*.98,w*.79,.008,.012,1,base,.952,.24,1.1,1.732)
    prism(0,base,0,len*.98,stem*.72,.013,.009,3,base,.952,.77,.57,1.732)
  }
  if(bloom>.1 || fern>.14) {
    const length=.23+.115*bloom
    prism(0,1-length,0,length,stem*.92,.012,.006,1,1-length,1,.49,1.23,1.732)
  }

  // At large pitch excursions a second, shorter set of axes appears between
  // the primary six. Its length records the size of the interval.
  if(star>.04) {
    const len=core+.387*star
    const a=turn*.5,dx=Math.sin(a),dy=Math.cos(a)
    const w=stem*.72+.029*star
    prism(0,0,a,len,w,-.007,.014,1,0,len,.65,.76,1.732)
    if(star>.35) {
      const base=core*.58
      prism(dx*base,dy*base,a,len-base,w*(1.57+.69*star),-.01,.014,1,
        base,len,.33,1.12,1.732)
      prism(0,0,a,len*.94,w*.49,.001,.009,3,0,len*.94,.55,.39,1.732)
    } else {
      prism(0,0,a,len*.81,w*1.73,-.012,.013,1,0,len*.81,.24,.92,1.732)
    }
    for(const hand of [-1,1]){
      for(let j=0;j<3;j++){
        const at=core*.9+(len-core)*(.26+j*.26)
        const d=(len-at)*(.28+.34*star)*(j===1?.85:1)
        const wide=w*(j===1?.46:.83)
        prism(at*dx,at*dy,a+hand*turn,d,wide,-.012,.011,1,at,at+d,.36,.91,1.732)
      }
    }
    if(star<=.35) plaque(dx*(len-.046),dy*(len-.046),a,w*1.39,-.006,.013,1,len-.04)
  }
  // Thick plates carry a ring of hoar just under the surface. The arms
  // have grown into one another, trapping mirrored seams in the basal plane.
  if(solid>.36 || sector>.49) {
    const reach=core+(.9-core)*(.61*solid+.42*sector)
    const w=stem*.61
    prism(0,0,turn*.5,reach,w,-.002,.013,0,.01,reach,.56,.81)
    for(const hand of [-1,1]){
      const len=(reach-core)*.76
      for(let j=0;j<3;j++){
        const at=core*.85+len*(.31+j*.29)
        const d=(.906-at)*(.49+.11*solid)
        prism(0,at,hand*turn,d,w*.48,.001,.012,3,at,at+d,.56,1.06,1.732)
      }
    }
  }
  const heartTurn=(heart>.4 || cap>.7) ? 0 : turn*.5
  plaque(0,0,0,core*1.29,.004,.014,1,core*.55,true)
  plaque(0,0,heartTurn,core,.012,.013,2,core*.42,true)
  plaque(0,0,0,core*(.16+.15*density+.14*cap+.11*star),.021,.009,1,core*.17,true)
  prism(0,core*.16,0,core*1.09,core*(.079+.088*needle+.053*bloom+.11*star),.017,.009,
    0,core*.16,core*1.24,.39,1.,1.732)
  if(needle>.16 || solid>.18 || bloom>.18){
    const reach=core*(1.34+.76*needle+.51*bloom+.49*spear)+.17*solid+.11*sheet
    prism(0,0,turn*.5,reach,core*(.36-.046*sheet),.002,.013,1,.01,reach,.095,1.06,1.732)
    prism(0,0,turn*.5,reach*.92,core*(.11+.028*sheet),.008,.01,0,.01,reach*.92,.24,.68)
  }

  for(let i=0;i<notes.length;i++) {
    const volume=notes[i]
    const air=recipe.air?.[i]??feather
    const tone=recipe.tone?.[i]??(1-width)
    const rise=volume-(notes[i-1]??.39)
    const speech=clamp(.65*volume+.92*rise+.29*air,.04,1)
    const emphasis=(i+offset)%rhythm===0 || rise>.27
    const spacingJitter=rand()*.47
    const fraction=(i+.28+spacingJitter)/rows
    const y=core*.86+span*Math.pow(fraction,1.17-.24*width)
    const envelope=Math.min(.599*y,(1-y)*.92,.36)
    const peak=.46+.05*spread+.085*heart
    const focus=1-.58*ramp(.145,.475,Math.abs(y-peak))
    const breadth=1.03-.07*bloom-.16*sheet-.06*fern-.16*star-.32*cap-.56*sector-.23*spear
    const previousTone=recipe.tone?.[i-1]??tone
    const inflection=clamp((tone-previousTone)*2,-.55,.55)
    const alternate=emphasis ? .66+.39*speech : (.18+speech*.39)*(1-.69*spear)*(1-.55*sheet)
    const len=envelope*breadth*alternate*focus*(1-.64*solid)*(1+.22*inflection)
    const w=(.014+.019*volume+.007*width+.004*bloom+.011*sector)
      *(1-.47*fern)*(emphasis?1:.73)*(1.12-.26*tone)*(1+.21*bloom-.19*inflection)
    const flareAtTip=.49+.47*volume+.19*bloom+.32*cap
    const sideZ=(rand()-.5)*.004-.003*sheet
    const angleCut=rand()>.64?1.732:.57735
    const mainPlate=emphasis || rise>.09 || (volume>.62 && fern<.28)
    const end=y+len*.85
    const buds=Math.round(len*(4+3.1*air+12*fern)*(emphasis?1.25:.69)*(1-.68*solid)*(1-.61*sheet))
    const phase=rand()*6.28
    const second=rand()
    if(len<.013 || (sheet>.45 && !mainPlate && len<stem*1.1)) continue
    // Match the first full-width bevel in ice.vert. The six copies open
    // together, so expose a single event for each primary whorl.
    if(emphasis) branches.push({at:y+.19*(end-y),y,len,w,speech,row:i})
    for(const hand of [-1,1]){
      const a=turn*hand
      const x=hand*sin60*len
      prism(0,y,a,len+w,w,sideZ,.004+w*.21,0,y,end,
        .72,flareAtTip,angleCut)
      if(mainPlate && len>.07) {
        const r=w*(.93+.49*volume+second*.48+.48*bloom+.2*sheet)
        prism(0,y,a,len*(.82+.17*second),r,sideZ-.003,.006+w*.18,1,y,end,
          .16,flareAtTip,1.732)
      }
      if(cap>.4 && mainPlate && len>.102 && rise>.03){
        const r=Math.min(w*(1.21+cap+.33*bloom),len*.269)
        const at=1-r/len*.64
        plaque(x*at,y+len*at*.5,a,r,sideZ+.003,.009,1,end-r*.29)
      }
      // A hierarchy of short, staggered side branches. Prefer empty space
      // between fans to a uniform row of fine, equally long needles.
      for(let j=0;j<buds;j++) {
        const u=(j+.85+.23*Math.sin(phase+j*4.05))/(buds+.95)
        const t=y+len*.85*u
        const baseY=y+.5*len*u
        const beat=.49+.51*(.5+.5*Math.sin(phase+j*2.9))
        const size=Math.min(.4,u*.83,(1-u)*1.27)*len
        const r=Math.min(w*(.46+.33*beat),len/(buds+1)*.39)
        for(const side of [-1,1]){
          if(j%2 && beat<.6 && side<0) continue
          const room=side>0 ? (.48*baseY-Math.abs(x*u)-.015)/1.106 : 1-baseY
          const d=Math.min(room,size*beat*(side<0?.86:1.04)+w*.74)
          if(d<w*.88) continue
          const b=a+turn*hand*side
          prism(x*u,baseY,b,d,r,sideZ-.003,.003+r*.25,0,t,t+d*.96,
            .94,.53+.4*second,angleCut)
          if(fern>.23 && d>.061 && beat>.69) {
            for(let k=1;k<4;k++){
              const v=.15+k*.18
              const tip=Math.min(d*(1-v)*.79,d*.4)
              prism(x*u+Math.sin(b)*d*v,baseY+Math.cos(b)*d*v,a,tip,r*.53,
                sideZ-.005,.003,0,t+d*v,t+d*v+tip,.8,.41)
            }
          }
        }
      }
    }
    if(mainPlate || volume>.57){
      const h=spacing*(1.62+1.23*volume)
      prism(0,y-h*.51,0,h,stem*flare,.004,.011,1,
        y-h*.51,y+h*.49,.44,.95,1.732)
    }
  }
  // A solid habit stays compact. The more open forms grow farther before
  // the same volume of ice is spent. The scale is fixed by the attack alone.
  const scale=1-.118*solid-.096*cap-.014*sector-.047*fern
  if(scale<1){
    for(let i=0;i<pieces.length;i+=16){
      pieces[i]*=scale
      pieces[i+1]*=scale
      pieces[i+4]*=scale
      pieces[i+5]*=scale
    }
  }
  const data = new Float32Array(pieces)
  // Shared by the relief pass and the surface shader. The distances of the
  // sealed air channels are in crystal coordinates, even across plate edges.
  const layout=solid+sector>.52 ? 0 : cap>.44 ? 1 : star>.41 ? 2 :
    fern>.38 || spear>.37 ? 3 : bloom>.38 ? 4 : 5
  const nucleus=[core*scale, layout, .6*heart+.4*width, .5*density+.5*spread]
  return { data, branches, count: data.length / 16, nucleus, foundation:[solid,scale] }
}

// Keep the light attached to the same acoustic traits as the morphology.
// Width weighs toward amber, bright attacks toward the cool end of the silk.
export function lightFor(recipe) {
  const warmth=clamp((recipe.width-.32)*3.25,0,1)*(1-.78*recipe.feather)
  const lilac=clamp((recipe.heart-.31)*1.78,0,1)*(1-warmth)
  return [warmth,lilac]
}
