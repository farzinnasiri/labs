import { Eye } from './behavior.js'
import { connectInput } from './input.js'
import { makeRenderer } from './render.js'
import { Presence } from './presence.js'
import { BreathInput } from './breath.js'
import { EyeSound } from './sound/index.js'
import { clamp } from './math.js'
import { FrameBudget, bufferSize } from './quality.js'

const canvas = document.querySelector('#eye')
const root = document.querySelector('main')
const status = document.querySelector('#status')
const camera = document.querySelector('#camera')
const mic = document.querySelector('#mic')
const notice = document.querySelector('#notice span')
const puff = document.querySelector('#puff')
const hasCamera = Boolean(navigator.mediaDevices?.getUserMedia)
const hasMic = hasCamera && typeof AudioContext === 'function'
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const inspect = new URLSearchParams(location.search).has('inspect')
const eye = new Eye({ seed: inspect ? 173 : undefined, reduced: reduce.matches })
const sound = new EyeSound(eye,canvas)
const gl = canvas.getContext('webgl2', {
  alpha: false, antialias: false, depth: false, stencil: false,
  preserveDrawingBuffer: false, powerPreference: 'high-performance',
})

let renderer, raf, previous
let lost = false, frozen = false
let aspect = 1, generation = 0
const budget = new FrameBudget()
const limit = gl ? Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), ...gl.getParameter(gl.MAX_VIEWPORT_DIMS)) : 4096
const recent = []
let dismissNotice
const instruction = 'Blow gently toward the mic.'
function message(text='',offerPuff=false) {
  clearTimeout(dismissNotice)
  notice.textContent = text
  puff.hidden = !offerPuff
  if (text) dismissNotice = setTimeout(()=>message(),offerPuff ? 9000 : 4200)
}

function indicate(button, name, state) {
  button.setAttribute('aria-pressed',String(state !== 'off'))
  button.querySelector('span').textContent =
    state === 'on' ? 'Stop '+name : state === 'waiting' ? 'Cancel' : 'Use '+name
}

const presence = new Presence((state,reason) => {
  indicate(camera,'camera',state)
  if (state === 'on' && !eye.held) {
    // Look up from the button as soon as the visitor enters the reflection.
    eye.returnAt = 0
    eye.noticeAt = eye.time+.08
  }
  if (state === 'off') {
    eye.sense(null)
    renderer?.setVisitor()
  }
  message(reason)
})

const breath = new BreathInput((state,reason) => {
  sound.listening(state !== 'off')
  indicate(mic,'mic',state)
  if (state==='on' && !eye.held) eye.returnAt=0
  message(state==='on' ? instruction : reason,Boolean(reason))
})

for (const [button,source] of [[camera,presence],[mic,breath]]) {
  button.addEventListener('click', () => {
    if (source.state === 'off') source.start()
    else source.stop()
  })
}
puff.addEventListener('click', () => {
  // A declined request still leaves the reflex available, without
  // touching the device again or pretending to have detected a sound.
  message()
  canvas.focus({preventScroll:true})
  eye.blow(.86)
})
function stopDevices() {
  presence.stop()
  breath.stop()
  message()
}
const {release,cues} = connectInput(canvas,eye,stopDevices,on=>sound.light(on))

function sizeBuffer() {
  const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight)
  aspect = w/h
  const [width,height] = bufferSize(w,h,devicePixelRatio,budget.scale,limit,budget.pixels)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
}

function resize() {
  sizeBuffer()
  if (frozen && renderer && !lost) paint()
}

function paint(fullExposure=false) {
  if (budget.focus(eye.zoom)) sizeBuffer()
  const frame = eye.frame(aspect)
  renderer.draw(frame,budget.scale>.72,fullExposure)
  cues(root)
  return frame
}

function tick(timestamp) {
  if (lost || frozen || document.hidden || !renderer) return
  const delta = previous ? timestamp-previous : 0
  previous = timestamp
  const start = inspect && performance.now()
  if (eye.time>.65 && budget.sample(delta)) resize()
  const frame = presence.read(timestamp)
  if (frame) {
    eye.sense(frame.motion)
    renderer.setVisitor(frame.pixels)
  }
  const pressure = breath.read(timestamp)
  if (pressure>0) {
    if (notice.textContent===instruction) message()
    eye.blow(pressure)
  }
  eye.advance(clamp(delta * .001,0,.068))
  sound.update()
  paint()
  if (inspect && delta > 0) {
    if (recent.length >= 720) recent.shift()
    recent.push([delta, performance.now()-start, budget.scale])
  }
  raf = requestAnimationFrame(tick)
}

function run() {
  cancelAnimationFrame(raf)
  previous = 0
  if (document.hidden || frozen || lost || !renderer) return
  raf = requestAnimationFrame(tick)
}

window.addEventListener('pagehide',()=>{ release(); stopDevices() })
window.addEventListener('resize',resize)
new ResizeObserver(resize).observe(canvas)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    release()
    stopDevices()
  }
  budget.reset()
  run()
})
reduce.addEventListener('change', () => { eye.reduced = reduce.matches })

function unavailable(message) {
  sound.ready(false)
  camera.hidden = mic.hidden = true
  root.classList.add('fallback')
  root.classList.remove('live','invite')
  status.hidden = false
  status.textContent = message
}
async function initialize() {
  const current = ++generation
  if (!gl) {
    unavailable('This eye needs WebGL 2 to move.')
    return
  }
  try {
    const next = await makeRenderer(gl)
    if (current !== generation || gl.isContextLost()) return
    renderer = next
    lost = false
    status.hidden = true
    root.classList.remove('fallback')
    resize()
    paint()
    root.classList.add('live')
    camera.hidden = !hasCamera
    mic.hidden = !hasMic
    sound.ready(true)
    run()
  } catch (error) {
    if (gl.isContextLost()) return
    console.error(error)
    unavailable('The eye could not load. Reload to try again.')
  }
}
canvas.addEventListener('webglcontextlost', e => {
  e.preventDefault()
  release()
  lost = true
  renderer = null
  stopDevices()
  cancelAnimationFrame(raf)
  unavailable('Restoring the eye…')
})
canvas.addEventListener('webglcontextrestored', initialize)

if (inspect) {
  // Opt-in deterministic stepping for motion studies. The scene and its
  // drawing path are unchanged, only the simulation clock is controlled.
  window.study = {
    eye,
    get ready() { return Boolean(renderer && !lost) },
    get samples() { return recent },
    get camera() { return presence.state },
    get mic() { return breath.state },
    get triangles() { return renderer?.triangles },
    get scale() { return budget.scale },
    get size() { return [canvas.width,canvas.height] },
    freeze() { frozen = true; cancelAnimationFrame(raf); return paint() },
    step(ms,fullExposure=false) {
      if (!frozen) throw new Error('Freeze the clock before stepping')
      while (ms > .001) {
        const d = Math.min(ms, 1000/120)
        eye.advance(d/1000)
        ms -= d
      }
      return paint(fullExposure)
    },
    resume() { frozen = false; run() },
  }
}
initialize()
