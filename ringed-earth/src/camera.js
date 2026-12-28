import { DEG, clamp, wrap } from './astronomy.js'
import { framing } from './projection.js'
import { atPlace } from './places.js'

export function camera(canvas, state, ui, reduced) {
  const pointers = new Map()
  const aspect = () => innerWidth/innerHeight
  const getFrame = () => framing(innerWidth,innerHeight,goal.zoom)
  let origin, pinching, ignoreTap = false, tapped = false, mode
  let goal = {pan:state.pan,pitch:state.pitch,zoom:state.zoom}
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
    if (intro && !reduced) Object.assign(state,{pan:pan+1.8,pitch:pitch-1.6,zoom:zoom*.968})
  }
  function position(e) {
    return {x:e.clientX,y:e.clientY}
  }
  function startPoint(p) {
    return {...p,...goal,...getFrame(),hour:state.hour}
  }
  function pinch() {
    const [a,b] = pointers.values()
    return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,distance:Math.max(4,Math.hypot(a.x-b.x,a.y-b.y))}
  }
  function moveLook(start,x,y) {
    initial = false
    goal.pan = start.pan-(x-start.x)*start.fx/innerWidth/DEG
    goal.pitch = start.pitch+(y-start.y)*start.fy/innerHeight/DEG
    limits()
  }
  function beginLook() {
    pinching = startPoint(pinch())
    mode = 'look'
    ui.gesture(mode)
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
      origin = startPoint(position(e))
      mode = e.button===2 || e.shiftKey ? 'look' : null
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
      const first = tapped
      if (tapped) {
        if (Math.hypot(dx,dy)<6) return
        // Lock the gesture once. A slight vertical drift while moving the
        // Sun must never tilt the camera, even after crossing midnight.
        mode ??= Math.abs(dx)>Math.abs(dy) ? 'time' : 'look'
        ui.gesture(mode)
        tapped = false
      }
      if (mode==='time') ui.seek(wrap(origin.hour+6*dx/innerWidth,24),first)
      else moveLook(origin,e.clientX,e.clientY)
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
      mode = 'look'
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
    const gain = reduced?1:1-Math.exp(-dt*(initial?1.4:pointers.size?23:12))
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
