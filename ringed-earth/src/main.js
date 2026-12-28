import './style.css'
import { createRenderer } from './renderer.js'
import { atPlace, places } from './places.js'
import { wrap, clamp, smooth, mix } from './astronomy.js'
import { controls } from './controls.js'
import { camera } from './camera.js'

const canvas = document.querySelector('#sky')
const status = document.querySelector('#status')
const params = new URLSearchParams(location.search)
const inspect = params.has('inspect')
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const opening = !params.has('site') && !reduced && !inspect
const startPlace = places.find(p=>p.id === (params.get('site') || 'venice')) || places[0]
const state = atPlace(startPlace,innerWidth/innerHeight)
let render, ready = false, previous = 0, seconds = 0, raf = 0, info
let auto = false, lost = false, targetRing = 1, still = null, scrub = null
let scale = Number(params.get('scale')) || Math.min(1.6,devicePixelRatio)
let estimate = 16.7, lastAdjustment = 0, selection = 0
const frameTimes = [], cpuTimes = []
const trips = new Map()
function travel(property,to,duration) {
  if (reduced || !duration) {
    trips.delete(property)
    state[property] = to
  } else {
    trips.set(property,{from:state[property],to,duration,elapsed:0})
  }
}

// Follow Earth's shadow across the campanile as dusk deepens.
// The first gesture takes over at the current exposure.
if (opening) {
  state.hour = 20.51
  travel('hour',startPlace.hour,2.95)
  for (const type of ['pointerdown','keydown','wheel']) {
    window.addEventListener(type,()=>trips.delete('hour'),{once:true,capture:true,passive:true})
  }
}

function resize() {
  const ratio = Math.min(scale,Math.sqrt(4e6 / (innerWidth * innerHeight)))
  const w = Math.round(innerWidth * ratio), h = Math.round(innerHeight * ratio)
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
}

async function changePlace(site,overrides = {},instant = false) {
  const id = ++selection
  status.hidden = true
  try {
    const remember = (instant||reduced) ? null : ()=>render.draw(state,seconds)
    if (site !== state.site && !await render.loadSite(site,remember,()=>id===selection)) return
    if (id!==selection || lost) return
    trips.clear()
    scrub = null
    Object.assign(state,atPlace(site,innerWidth/innerHeight),{ringAmount:targetRing},overrides)
    look.home(!instant)
  } catch (error) {
    status.hidden = false
    status.textContent = 'Could not load this view. Try another location.'
    console.error(error)
  }
}
const ui = controls(state,{
  place:changePlace,
  time:hour=>{scrub=null; state.hour=hour},
  sky:(hour,first)=>{
    scrub = first || reduced ? null : hour
    if (scrub===null) state.hour=hour
  },
  play:active=>{scrub=null; auto=active},
  rings:visible=>{targetRing=visible?1:0},
  latitude:(lat,preset)=>travel('latitude',lat,preset?1.12:0),
  date:(day,preset)=>travel('day',day,preset?.86:0),
  shadow:()=>changePlace(places[0],{day:172,hour:20.55}),
  gap:()=>changePlace(places[1],{day:172,hour:14.03}),
},opening)
const look = camera(canvas,state,ui,reduced,point=>render?.splash(point,seconds))
look.home(!inspect)

function tick(t) {
  const dt = previous ? t - previous : 0
  previous = t
  const delta = Math.min(.075,dt/1000)
  if (!reduced) seconds += delta
  if (scrub!==null) {
    // The first sample is direct. A short time constant absorbs pointer
    // jitter thereafter. Take the short path through local midnight and
    // settle exactly on the chosen time, without post-release drift.
    const deltaHours = wrap(scrub-state.hour+12,24)-12
    if (Math.abs(deltaHours)<.00025) {
      state.hour = scrub
      scrub = null
    } else state.hour = wrap(state.hour+deltaHours*(1-Math.exp(-delta/.018)),24)
  }
  if (auto) {
    const altitude = info?.altitude ?? 0
    const pace = .23 + .66*smooth(3,18,Math.abs(altitude))
    // Give the crossing of the Cassini Division time to register, even
    // when it happens near midday at the fastest point in the time-lapse.
    const nearGap = 1-smooth(.056,.097,Math.abs((info?.solarRadius??Infinity)-1.989))
    const speed = pace * (1-.76*nearGap*smooth(3,14,altitude))
    state.hour = wrap(state.hour + delta*speed,24)
  }
  for (const [property,trip] of trips) {
    trip.elapsed += delta
    state[property] = mix(trip.from,trip.to,smooth(0,trip.duration,trip.elapsed))
    if (trip.elapsed>=trip.duration) {
      state[property] = trip.to
      trips.delete(property)
    }
  }
  look.step(delta)
  const diff = targetRing - state.ringAmount
  state.ringAmount += reduced || Math.abs(diff)<.001 ? diff : diff*(1-Math.exp(-7*delta))
  const start = performance.now()
  // In reduced-motion mode the water, clouds and foreground also stop.
  // Leave the composited frame in place until the scene actually changes.
  if (!still || still.width!==canvas.width || still.height!==canvas.height ||
      Object.keys(state).some(key=>state[key]!==still[key])) {
    info = render.draw(state,seconds)
    if (reduced) still = {...state,width:canvas.width,height:canvas.height}
  }
  ui.sync(info)
  if (inspect && dt>0) {
    frameTimes.push(dt)
    cpuTimes.push(performance.now()-start)
  }
  // Delegate only pixel count to adaptation. Geometry, shadows, text and
  // controls always use full precision, including on small screens.
  if (dt>3 && dt<100 && !params.has('scale')) {
    estimate += (dt-estimate)*.035
    if (t-lastAdjustment>2000 && estimate>22 && scale>.8) {
      scale = clamp(scale*.84,.8,2)
      lastAdjustment = t
      estimate = 16.7
      resize()
    }
  }
  raf = requestAnimationFrame(tick)
}
function updateLoop() {
  cancelAnimationFrame(raf)
  previous = 0
  if (!document.hidden && ready && !lost) raf = requestAnimationFrame(tick)
}
async function setView(opts = {}) {
  const {id,hide,elapsed,...rest} = opts
  scrub=null
  if (elapsed!==undefined) seconds = elapsed
  if (id) {
    const next = places.find(p=>p.id===id)
    if (!next) throw Error('Unknown view')
    await changePlace(next,{},true)
  }
  if (hide!==undefined) ui.clean(hide)
  if (rest.ringAmount!==undefined) targetRing = rest.ringAmount
  Object.assign(state,rest)
  look.sync()
}
function showError(error) {
  status.hidden = false
  status.textContent = error.message
  console.error(error)
}
async function start() {
  still = null
  render = createRenderer(canvas,inspect)
  resize()
  await Promise.all([render.preparePrograms(),render.loadSky(),render.loadSite(state.site)])
  ready = true
  lost = false
  updateLoop()
  status.hidden = true
  document.getElementById('interface').classList.remove('loading')
  if (!opening) ui.wake()
  // Let first-time visitors see the two drag directions after the reveal.
  // Never bring the interface back over an active gesture or recording.
  else if (trips.has('hour')) {
    const hint = setTimeout(()=>ui.wake(),3400)
    for (const type of ['pointerdown','keydown','wheel']) {
      window.addEventListener(type,()=>clearTimeout(hint),{once:true,capture:true,passive:true})
    }
  }
  if (inspect) {
    window.rings = {
      setView, state, details:()=>info,
      play(value){ui.togglePlay(value)},
      scale(value){scale=value; resize()},
      reset(){frameTimes.length=cpuTimes.length=render.gpuTimes.length=0},
      stats(){return {frameTimes,cpuTimes,gpuTimes:render.gpuTimes,width:canvas.width,height:canvas.height,half:render.half,glError:render.gl.getError()}},
    }
  }
}
window.addEventListener('resize',resize)
canvas.addEventListener('webglcontextlost',event=>{
  event.preventDefault()
  lost = true
  selection++
  status.textContent = 'Restoring the sky…'
  status.hidden = false
  updateLoop()
})
canvas.addEventListener('webglcontextrestored',()=>start().catch(showError))
document.addEventListener('visibilitychange',updateLoop)
// Avoid flashing a loading message over a quick first draw.
const loading = setTimeout(()=>{if (!ready) status.hidden=false},650)
start().catch(showError).finally(()=>clearTimeout(loading))
