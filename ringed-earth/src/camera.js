import { DEG, clamp } from './astronomy.js'
import { framing, waterPoint } from './projection.js'
import { atPlace } from './places.js'

export function camera(canvas, state, ui, reduced, splash) {
  const pointers = new Map()
  const aspect = () => innerWidth/innerHeight
  const getFrame = () => framing(innerWidth,innerHeight,goal.zoom)
  let origin, pinching, ignoreTap = false, tapped = false
  let goal = {pan:state.pan,pitch:state.pitch,zoom:state.zoom}
  function touchWater(e) {
    if (reduced || !['venice','harbour','ocean'].includes(state.site.id)) return
    const point = waterPoint(state,innerWidth,innerHeight,e.clientX,e.clientY)
    if (point) splash(point)
  }
  let initial = true
  let priorAspect = aspect()
  function limits() {
    goal.zoom = clamp(goal.zoom,.91,2.4)
    const {maxPan,minPitch,maxPitch} = getFrame()
    if (state.site.left) goal.pan = clamp(goal.pan,-maxPan,maxPan)
    goal.pitch = clamp(goal.pitch,minPitch,maxPitch)
  }
  function home(intro = false) {
    initial = true
    const {pan,pitch,zoom} = atPlace(state.site,aspect())
    goal = {pan,pitch,zoom}
    limits()
    if (intro && !reduced) {
      // Pull back from the spire to reveal the second arch in the water.
      const quay = state.site.id==='venice'
      Object.assign(state,quay ? {pan:pan-(aspect()<.8?2:11),pitch:6.3,zoom:zoom*1.39}
                               : {pan:pan+1.8,pitch:pitch-1.6,zoom:zoom*.968})
    }
  }
  function position(e) {
    return {x:e.clientX,y:e.clientY}
  }
  function startPoint(p) {
    return {...p,...goal,...getFrame()}
  }
  function pinch() {
    const [a,b] = pointers.values()
    return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,distance:Math.max(4,Math.hypot(a.x-b.x,a.y-b.y))}
  }
  // Same shifted Panini lens as view.glsl. Solve for the pitch that
  // keeps the grabbed ray at the same elevation, then match its azimuth.
  function direction(frame,x,y,pitch) {
    const u = (x/innerWidth-.5)*frame.fx
    const shift = clamp(pitch,-7,15)
    const v = (.5-y/innerHeight)*frame.fy + Math.tan(shift*DEG)
    const w = 1-u*u*.25
    const tilt = (pitch-shift)*DEG
    const z = w*Math.cos(tilt)-v*Math.sin(tilt)
    return {alt:(v*Math.cos(tilt)+w*Math.sin(tilt))/Math.hypot(u,v,w),
            az:Math.atan2(u,z)/DEG}
  }
  function moveLook(start,x,y) {
    initial = false
    limits()
    const frame = getFrame()
    const anchor = direction(start,start.x,start.y,start.pitch)
    let low = frame.minPitch, high = frame.maxPitch
    for (let i=0;i<17;i++) {
      const mid = (low+high)*.5
      if (direction(frame,x,y,mid).alt<anchor.alt) low=mid
      else high=mid
    }
    goal.pitch = (low+high)*.5
    goal.pan = start.pan+anchor.az-direction(frame,x,y,goal.pitch).az
    limits()
    Object.assign(state,goal)
  }
  function beginLook() {
    pinching = startPoint(pinch())
    ui.gesture(true)
    tapped = false
  }
  canvas.addEventListener('contextmenu',e=>e.preventDefault())
  canvas.addEventListener('pointerdown',e=>{
    if (e.button!==0 && e.button!==2) return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,position(e))
    if (pointers.size===1) {
      ignoreTap = ui.dismiss() || e.button!==0
      tapped = true
      sync()
      initial = false
      origin = startPoint(position(e))
      if (!ignoreTap) touchWater(e)
    } else if (pointers.size===2) beginLook()
  })
  canvas.addEventListener('pointermove',e=>{
    if (!pointers.has(e.pointerId)) return
    pointers.set(e.pointerId,position(e))
    if (pointers.size===2) {
      const current = pinch()
      goal.zoom = pinching.zoom*current.distance/pinching.distance
      moveLook(pinching,current.x,current.y)
    } else if (pointers.size===1) {
      const dx = e.clientX-origin.x, dy = e.clientY-origin.y
      if (tapped) {
        if (Math.hypot(dx,dy)<4) return
        ui.gesture(true)
        tapped = false
      }
      moveLook(origin,e.clientX,e.clientY)
      touchWater(e)
    }
  })
  function end(e) {
    if (!pointers.delete(e.pointerId)) return
    if (pointers.size===0) {
      if (tapped && !ignoreTap && e.type==='pointerup') ui.tap()
      else if (!tapped) ui.gesture(null)
    } else if (pointers.size===1) {
      const [p] = pointers.values()
      origin = startPoint(p)
    } else if (pointers.size===2) beginLook()
  }
  canvas.addEventListener('pointerup',end)
  canvas.addEventListener('pointercancel',end)
  canvas.addEventListener('lostpointercapture',end)
  canvas.addEventListener('dblclick',()=>home())
  canvas.addEventListener('wheel',e=>{
    e.preventDefault()
    initial = false
    const step = e.deltaMode===1 ? 18 : 1
    goal.zoom *= Math.exp(-e.deltaY*step*(e.ctrlKey?.009:.0018))
    limits()
  },{passive:false})
  window.addEventListener('resize',()=>{
    if (initial && Math.abs(priorAspect-aspect())>.08) home()
    priorAspect = aspect()
    limits()
  })
  function step(dt) {
    const gain = reduced?1:1-Math.exp(-dt*(initial?1.23:pointers.size?23:12))
    for (const prop of ['pan','pitch','zoom']) {
      const difference = goal[prop]-state[prop]
      state[prop] += Math.abs(difference)<.0001 ? difference : difference*gain
    }
  }
  function sync() {
    const {pan,pitch,zoom} = state
    goal = {pan,pitch,zoom}
    initial = true
  }
  return {home,step,sync}
}
