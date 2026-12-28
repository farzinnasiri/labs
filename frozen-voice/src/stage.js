import {makeRenderer} from './render.js'
import {lightFor} from './crystal.js'
import {accentFor,inputLevel} from './playback.js'

const clamp=(value,lo,hi)=>Math.max(lo,Math.min(hi,value))
const ease=(a,b,k)=>a+(b-a)*k
const narrow=matchMedia('(max-width: 700px)')
const compact=matchMedia('(max-height: 545px) and (orientation: landscape)')
const reduced=matchMedia('(prefers-reduced-motion: reduce)')

export async function createStage(canvas,{onFrame,onMotion,onHidden,onLost,onRestore,onInspect,onGift,canInspect}) {
  let scene=await makeRenderer(canvas)
  const state={x:-.194,y:-.218,z:-.18,time:0,panX:0,panY:0,progress:1.26,
    zoom:1,pulse:0,accent:0,seal:0,radius:.4,centerX:0,centerY:.035}
  state.trace=new Float32Array(40*4)
  let heard=0,phase=0,soundOn=false,accent=0
  let opening=1,priming=null,gift=false
  let recipe,tint,scale=1,lost=false,paused=false,frame=null,previous=0
  let zoom=1,spin=-.18,velocity=0,tiltX=0,tiltY=0,px=0,py=0
  let target=1.26,level=0,lastTap=null
  let baseY=.035,shiftX=0,shiftY=0,inspecting=false,previousDiameter=0
  const pointers=new Map()
  const samples=[]

  function resize(){
    const w=canvas.clientWidth,h=canvas.clientHeight
    if(!w || !h) return
    const ratio=scale*Math.min(devicePixelRatio,narrow.matches?2.45:1.8,
      Math.sqrt(4200000/(w*h)),4096/Math.max(w,h))
    const width=Math.round(w*ratio),height=Math.round(h*ratio)
    if(canvas.width!==width) canvas.width=width
    if(canvas.height!==height) canvas.height=height
    const stacked=narrow.matches && !compact.matches
    const top=stacked?80:compact.matches?28:61
    const bottom=stacked?174:compact.matches?81:132
    const diameter=Math.min(w*.963,Math.max(h*.43,h-top-bottom))
    if(previousDiameter){
      shiftX*=diameter/previousDiameter
      shiftY*=diameter/previousDiameter
    }
    previousDiameter=diameter
    baseY=(bottom-top)/h
    state.centerY=baseY+shiftY*2/h
    state.centerX=shiftX*2/w
    state.radius=diameter*.5/Math.min(w,h)
    resume()
  }
  function setRecipe(next){
    if(!next || next===recipe) return
    recipe=next
    tint=lightFor(recipe)
    if(!state.light || paused || reduced.matches) state.light=tint.slice()
    if(!lost) scene.setRecipe(recipe)
    resume()
  }
  function trace(frames,count,floor) {
    if(!frames) {
      heard=0
      accent=0
      phase=0
      soundOn=false
      return
    }
    if(!heard) state.trace.fill(0)
    while(heard<count) {
      const row=frames[heard++]
      const level=row.level??inputLevel(row,floor)
      if(level>0) accent=Math.max(accent,row.accent??accentFor(frames,heard-1))
      phase+=.279+Math.min(390,row.pitch||153)*.00265
      state.trace.copyWithin(4,0)
      state.trace[0]=level
      state.trace[1]=phase
      state.trace[2]=row.air
      state.trace[3]=1-row.harmonic
    }
    soundOn=true
  }
  function endOpening(){
    opening=1
    if(gift) {
      gift=false
      state.seal=0
      onGift(false)
    }
  }
  window.addEventListener('keydown',()=>{if(gift) endOpening()})
  function reveal(shared=false){
    if(!reduced.matches){
      gift=shared
      if(gift) onGift(true)
      opening=0
      state.progress=gift?.24:.57
      state.zoom=gift?1.54:1.28
      state.x=.256
      state.y=-.408
      state.z=-.49
    }
    // Metal builds render pipelines on their first draw. Present the opening
    // pose once, then start the move when that pose is actually available.
    // Avoid enqueuing a backlog of unseen frames while the driver compiles.
    if(lost) return
    scene.draw(state)
    const gl=scene.gl
    if(priming) gl.deleteSync(priming)
    priming=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
    gl.flush()
  }
  function grow(value,amplitude=0,immediate=false,seal=0) {
    endOpening()
    target=value
    level=amplitude
    state.seal=reduced.matches?0:seal
    if(immediate) state.progress=target
  }
  function reset(){
    endOpening()
    setZoom(1)
    tiltX=tiltY=velocity=0
    px=py=0
  }
  function pan(x,y){
    const limit=(zoom-1)*Math.min(canvas.clientWidth,canvas.clientHeight)*state.radius
    shiftX=clamp(x,-limit,limit)
    shiftY=clamp(y,-limit,limit)
  }
  function setZoom(z,anchor={x:0,y:0}){
    if(z>1 && !canInspect()) return
    endOpening()
    const before=zoom
    zoom=clamp(z,1,2.7)
    const factor=zoom/before
    pan(anchor.x+(shiftX-anchor.x)*factor,anchor.y+(shiftY-anchor.y)*factor)
    resume()
    if(inspecting!==(zoom>1.085)){
      inspecting=zoom>1.085
      onInspect(inspecting)
    }
  }
  function scaleBy(v,anchor){setZoom(zoom*v,anchor)}
  function pairDistance(){
    const [a,b]=pointers.values()
    return Math.hypot(a.x-b.x,a.y-b.y)
  }
  function point(e) {
    const x=e.clientX-canvas.clientWidth/2
    const y=canvas.clientHeight*(1-baseY)*.5-e.clientY
    return {x,y,angle:Math.atan2(y,x)}
  }
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0) return
    endOpening()
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,{...point(e),moved:false})
    if(pointers.size>1) for(const p of pointers.values()) p.moved=true
    canvas.classList.add('held')
    velocity=0
  })
  canvas.addEventListener('pointermove',e=>{
    const now=point(e),before=pointers.get(e.pointerId)
    if(!before){
      if(e.pointerType==='mouse' && !reduced.matches){
        px=clamp(now.x*2/canvas.clientWidth,-1,1)
        py=clamp(now.y*2/canvas.clientHeight,-1,1)
      }
      return
    }
    resume()
    const distance=pointers.size===2?pairDistance():0
    const dx=now.x-before.x,dy=now.y-before.y
    pointers.set(e.pointerId,{...now,moved:before.moved||Math.abs(dx)+Math.abs(dy)>2})
    if(pointers.size===2 && distance>1) {
      const [a,b]=pointers.values()
      // Each pointer event moves half of the two-finger midpoint.
      // Keep the old midpoint anchored, then translate by this event's share.
      scaleBy(pairDistance()/distance,{x:(a.x+b.x-dx)*.5,y:(a.y+b.y-dy)*.5})
      if(inspecting) pan(shiftX+dx*.5,shiftY+dy*.5)
      return
    }
    if(inspecting) return pan(shiftX+dx,shiftY+dy)
    const range=Math.min(canvas.clientHeight,canvas.clientWidth)
    const inner=Math.hypot(now.x,now.y)<range*.12
    const a=now.angle-before.angle
    const da=inner?dx*1.5/range:Math.atan2(Math.sin(a),Math.cos(a))
    spin+=da
    velocity=clamp(da*32,-2.6,2.6)
    tiltX=clamp(tiltX-dy*1.72/range,-.71,.89)
    tiltY=clamp(tiltY+dx*1.54/range,-.69,.99)
    px=py=0
  })
  function end(e){
    const p=pointers.get(e.pointerId)
    pointers.delete(e.pointerId)
    if(!pointers.size) canvas.classList.remove('held')
    if(p && !p.moved && e.type==='pointerup'){
      const same=lastTap && Math.hypot(lastTap.x-p.x,lastTap.y-p.y)<35
      if(same && e.timeStamp-lastTap.time<340){
        setZoom(inspecting?1:1.9,p)
        lastTap=null
      } else lastTap={x:p.x,y:p.y,time:e.timeStamp}
    }
  }
  canvas.addEventListener('pointerup',end)
  canvas.addEventListener('pointercancel',end)
  canvas.addEventListener('lostpointercapture',end)
  canvas.addEventListener('pointerleave',()=>{px=py=0})
  canvas.addEventListener('wheel',e=>{
    e.preventDefault()
    const unit=e.deltaMode===1?16:e.deltaMode===2?canvas.clientHeight:1
    scaleBy(Math.exp(-clamp(e.deltaY*unit,-150,150)*(e.ctrlKey?.009:.0026)),point(e))
  },{passive:false})
  canvas.addEventListener('keydown',e=>{
    if(e.key==='ArrowLeft') spin+=.11
    else if(e.key==='ArrowRight') spin-=.11
    else if(e.key==='ArrowUp') tiltX=Math.min(.91,tiltX+.1)
    else if(e.key==='ArrowDown') tiltX=Math.max(-.71,tiltX-.1)
    else if(e.key==='+' || e.key==='=') scaleBy(1.15)
    else if(e.key==='-') scaleBy(1/1.15)
    else if(e.key==='0') reset()
    else return
    resume()
    e.preventDefault()
  })

  function tick(ms){
    frame=null
    if(lost || paused || document.hidden) return
    if(priming){
      const gl=scene.gl
      if(gl.clientWaitSync(priming,0,0)===gl.TIMEOUT_EXPIRED){
        frame=requestAnimationFrame(tick)
        return
      }
      gl.deleteSync(priming)
      priming=null
      previous=0
    }
    const dt=previous?clamp((ms-previous)*.001,.001,.1):1/60
    previous=ms
    if(dt<.08 && samples.length<100) samples.push(dt)
    if(samples.length===100) {
      // Ignore isolated long frames (including screenshots and permission
      // prompts). Reduce fragment cost only for sustained slow presentation.
      if(samples.filter(t=>t>.022).length>34 && scale>.65){
        scale*=.85
        resize()
      }
      samples.length=0
    }
    onFrame(dt)
    // Slow the whole optical system as the final reflection passes. Once
    // the tips freeze, even the suspended dust hangs still for a beat.
    const motion=1-clamp((state.seal-.33)*2.3,0,1)
    if(!reduced.matches) state.time+=dt*motion
    const t=state.time
    if(!pointers.size && !reduced.matches) {
      spin+=(inspecting?0:.013+velocity)*dt*motion
      velocity*=Math.exp(-dt*5.2)
      tiltX*=Math.exp(-dt*.63)
      tiltY*=Math.exp(-dt*.63)
    }
    const follow=reduced.matches?1:1-Math.exp(-dt*6.8)
    const travel=reduced.matches?1:1-Math.exp(-dt*12.3)
    // Keep the environment continuous when the first voiced tier arrives.
    if(tint){
      for(let i=0;i<2;i++) state.light[i]=ease(state.light[i],tint[i],follow)
    }
    state.centerX=ease(state.centerX,shiftX*2/canvas.clientWidth,travel)
    state.centerY=ease(state.centerY,baseY+shiftY*2/canvas.clientHeight,travel)
    state.panX=ease(state.panX,px,follow)
    state.panY=ease(state.panY,py,follow)
    state.x=ease(state.x,-.194+.057*Math.sin(t*.38)-state.panY*.21+tiltX,follow)
    state.y=ease(state.y,-.218+.074*Math.sin(t*.48)+state.panX*.27+tiltY,follow)
    state.z=ease(state.z,spin,reduced.matches?1:1-Math.exp(-dt*15.3))
    state.progress=ease(state.progress,target,1-Math.exp(-dt*17.4))
    state.voice=reduced.matches?0:ease(state.voice||0,soundOn?1:0,1-Math.exp(-dt*7))
    state.pulse=reduced.matches?level:ease(state.pulse,level,1-Math.exp(-dt*14))
    state.accent=reduced.matches?0:ease(state.accent,accent,1-Math.exp(-dt*39))
    accent*=Math.exp(-dt*10.4)
    const push=reduced.matches?1:1+.68*(1-clamp(state.progress,0,1))**1.67
    state.zoom=ease(state.zoom,zoom*push,reduced.matches?1:1-Math.exp(-dt*8.6))
    if(opening<1) {
      opening=Math.min(1,opening+dt/(gift?2.65:1.94))
      const phase=gift?Math.min(1,opening*1.41):opening
      const glide=(1-phase)**2.32
      state.zoom=1+(gift?.54:.28)*glide
      state.progress=1.25-(gift?1.01:.68)*(1-phase)**1.39
      state.x=-.194+.057*Math.sin(t*.38)+.45*glide
      state.y=-.218+.074*Math.sin(t*.48)-.19*glide
      state.z=spin-.31*glide
      state.pulse=.23*Math.sin(phase*Math.PI)
      if(gift) state.seal=clamp((opening-.51)/.281,0,1)
      if(opening===1) endOpening()
    }
    onMotion(state,scene.branches,dt)
    scene.draw(state)
    // A settled, reduced-motion view has no animated background, camera
    // or sparkles. Draw again only after input, resize, or a mode change.
    if(reduced.matches && canInspect()) previous=0
    else resume()
  }
  function suspend(){
    cancelAnimationFrame(frame)
    frame=null
    previous=0
  }
  function resume(){
    if(!lost && !paused && !document.hidden && frame===null) frame=requestAnimationFrame(tick)
  }
  canvas.addEventListener('webglcontextlost',event=>{
    event.preventDefault()
    lost=true
    priming=null
    suspend()
    onLost()
  })
  canvas.addEventListener('webglcontextrestored',async()=>{
    try {
      scene=await makeRenderer(canvas)
      if(recipe) scene.setRecipe(recipe)
      lost=false
      resize()
      onRestore()
      resume()
    } catch (error) {
      onRestore(error)
    }
  })
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){suspend();onHidden()}
    else resume()
  })
  window.addEventListener('pagehide',()=>{suspend();onHidden()})
  window.addEventListener('pageshow',resume)
  reduced.addEventListener('change',()=>{
    if(reduced.matches){
      endOpening()
      state.progress=target
      velocity=px=py=0
    }
    resume()
  })
  new ResizeObserver(resize).observe(canvas)
  window.addEventListener('resize',resize)
  resize()

  function exportPNG() {
    return new Promise((resolve,reject)=>{
      if(lost || !recipe) return reject(Error('Wait for the crystal to return.'))
      // Render at export resolution into the same context. toBlob takes its
      // snapshot now, so the live viewport can be restored before next paint.
      try {
        canvas.width=canvas.height=2400
        scene.draw({...state,zoom:1,centerX:0,centerY:0,radius:.438,portrait:true,progress:1.32,pulse:0,accent:0,seal:0,voice:0,grainAmount:0})
        canvas.toBlob(blob=>blob?resolve(blob):reject(Error('Couldn’t save this image.')),'image/png')
      } finally {
        resize()
        scene.draw(state)
      }
    })
  }
  return {setRecipe,grow,trace,reveal,reset,exportPNG,wake:resume,get scene(){return scene},state,get recipe(){return recipe},
    pause(){paused=true;suspend()},resume(){paused=false;resume()}}
}
