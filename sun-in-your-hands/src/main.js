import './style.css'
import { Sound } from './sound/index.js'
import { createRenderer } from './renderer.js'
import { Drag, FrameBudget, Wake, home } from './motion.js'

const canvas = document.querySelector('canvas')
const hint = document.getElementById('hint')
const status = document.getElementById('status')
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const budget = new FrameBudget(navigator.deviceMemory <= 4 || navigator.hardwareConcurrency <= 4 ? 1 : 0)
const drag = new Drag()
const wake = new Wake()
const sound = new Sound(drag, wake)
let renderer, session, request = 0, last = 0, time = 0
let lost = false, used = false, resizeNeeded = true

function interact() {
  sound.unlock(true)
  used = true
  hint.classList.remove('show')
  animate()
}
function move(event) {
  if (event.pointerId === drag.active) {
    drag.move(event.clientX / innerWidth, event.clientY / innerHeight, innerWidth / innerHeight, event.timeStamp)
    animate()
  }
}
function cancelDrag() {
  drag.stop()
  animate()
}
canvas.addEventListener('pointerdown', event => {
  if (drag.active !== null || event.button !== 0 || !event.isPrimary) return
  canvas.setPointerCapture(event.pointerId)
  drag.grab(event.pointerId, event.clientX / innerWidth, event.clientY / innerHeight, innerWidth / innerHeight, event.timeStamp)
  interact()
})
canvas.addEventListener('pointermove', move)
canvas.addEventListener('pointerup', event => {
  if (event.pointerId !== drag.active) return
  move(event)
  drag.release(event.timeStamp)
  sound.unlock()
})
for (const name of ['pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(name, event => {
    if (event.pointerId === drag.active) cancelDrag()
  })
}
canvas.addEventListener('contextmenu', event => event.preventDefault())
window.addEventListener('blur', cancelDrag)
window.addEventListener('keydown', event => {
  if (event.metaKey || event.ctrlKey || event.altKey) return
  const d = event.shiftKey ? .065 : .018
  let [x, y] = drag.target
  switch (event.key) {
    case 'ArrowLeft': x -= d; break
    case 'ArrowRight': x += d; break
    case 'ArrowUp': y -= d; break
    case 'ArrowDown': y += d; break
    case 'Home': [x, y] = home; break
    default: return
  }
  event.preventDefault()
  drag.stop()
  drag.aim(x, y, innerWidth / innerHeight)
  interact()
})

function animate() {
  if (!request && renderer && !lost && !document.hidden) request = requestAnimationFrame(tick)
}
function tick(now) {
  request = 0
  if (lost || document.hidden || !renderer) return
  const elapsed = last ? now - last : 1000 / 60
  const dt = Math.min(elapsed * .001, .064)
  last = now
  if (resizeNeeded || (!reduce.matches && budget.observe(elapsed))) {
    renderer.resize(budget.quality)
    resizeNeeded = false
  }
  if (!reduce.matches) time += dt
  drag.advance(dt, reduce.matches)
  wake.advance(dt, drag, innerWidth / innerHeight, reduce.matches)
  renderer.frame(time, drag.position, drag.pressure, wake.rings, drag.warmth, reduce.matches)
  sound.frame(time)
  if (!canvas.dataset.ready) {
    document.getElementById('opening')?.remove()
    canvas.dataset.ready = 'true'
    if (!used) hint.classList.add('show')
    sharpen(renderer)
  }
  if (renderer.detail && !renderer.transitioning && !canvas.dataset.detail) canvas.dataset.detail = renderer.detail
  if (!reduce.matches) animate()
}
function stop() {
  cancelAnimationFrame(request)
  request = last = 0
  drag.stop()
  budget.reset()
}
function message(text) {
  status.textContent = text
  status.hidden = !text
}
async function sharpen(active) {
  try {
    active.detail = await active.refine() ? 'full' : 'first'
  } catch (error) {
    if (active !== renderer) return
    active.detail = 'first'
    console.warn('Using the smaller landscape.',error)
  }
  if (active === renderer) animate()
}
async function start() {
  session = new AbortController()
  const { signal } = session
  try {
    const next = await createRenderer(canvas,signal)
    if (signal.aborted) return
    renderer = next
    message('')
    resizeNeeded = true
    animate()
  } catch (error) {
    if (signal.aborted) return
    message('The landscape couldn’t load. Try reloading with WebGL 2 enabled.')
    console.error(error)
  }
}
document.addEventListener('visibilitychange', () => document.hidden ? stop() : animate())
window.addEventListener('resize', () => {
  resizeNeeded = true
  budget.reset()
  animate()
})
reduce.addEventListener('change', animate)
canvas.addEventListener('webglcontextlost', event => {
  event.preventDefault()
  stop()
  lost = true
  sound.pause(true)
  session.abort()
  renderer = null
  delete canvas.dataset.ready
  delete canvas.dataset.detail
  message('Restoring the landscape…')
})
canvas.addEventListener('webglcontextrestored', () => {
  lost = false
  start()
})
start()
