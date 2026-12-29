import { Controls } from './controls.js'
import { FrameBudget } from './quality.js'
import { Water } from './water.js'
import { Motion } from './motion.js'
import { OceanSound } from './sound/index.js'
import { Engine, UnsupportedTarget } from './render.js'

const canvas = document.getElementById('ocean')
const notice = document.getElementById('notice')
const water = new Water()
const motion = new Motion(canvas, water)
const params = new URLSearchParams(location.search)

function start() {
  const engine = new Engine(canvas, motion)
  const sound = new OceanSound(motion)
  const controls = new Controls(motion, engine)
  let previous,
    handle,
    lost = false
  let elapsed = 0
  let ticks = 0
  const samples = []
  const budget = new FrameBudget()
  const forced = params.has('test') && Number(params.get('scale'))
  if (params.has('test') && params.has('tier')) {
    budget.factor = Math.min(1, Math.max(0.56, Number(params.get('tier')) || 1))
  }
  function resize() {
    motion.resize(innerWidth, innerHeight, controls.panel.offsetHeight + controls.nav.offsetTop)
    controls.resize()
    const ratio = budget.resize(innerWidth, innerHeight, devicePixelRatio)
    engine.resize(innerWidth, innerHeight, forced ? Math.max(0.4, Math.min(forced, 2)) : ratio, budget.factor)
  }
  function draw(dt) {
    elapsed += dt
    controls.update(dt)
    motion.update(dt, elapsed)
    engine.update(dt, elapsed)
    engine.draw(dt, elapsed)
    sound.update(dt)
    ticks++
  }
  function frame(now) {
    if (lost || document.hidden) return
    const delta = previous ? now - previous : 16.67
    if (params.has('test') && samples.length < 5000) samples.push(delta)
    const scale = forced ? 0 : budget.measure(delta)
    if (scale) engine.resize(innerWidth, innerHeight, scale, budget.factor)
    previous = now
    draw(Math.min(0.05, delta / 1000))
    handle = requestAnimationFrame(frame)
  }
  function resume() {
    cancelAnimationFrame(handle)
    previous = null
    if (!document.hidden && !lost && !(params.has('test') && params.has('step')))
      handle = requestAnimationFrame(frame)
  }
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    lost = true
    notice.hidden = false
    notice.textContent = 'Restoring the ocean…'
    cancelAnimationFrame(handle)
  })
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false
    // Three resets the clear alpha on restore. If it stays opaque, the empty
    // parts of the particle layer hide the entire reef behind black pixels.
    engine.renderer.setClearColor(0, 0)
    engine.renderer.info.autoReset = false
    notice.hidden = true
    resize()
    resume()
  })
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', resume)
  resize()
  draw(0)
  resume()
  if (params.has('test')) {
    window.__pelagic = {
      controls,
      sound,
      motion,
      engine,
      water,
      samples,
      get elapsed() {
        return elapsed
      },
      get frames() {
        return ticks
      },
      advance(n = 1) {
        for (let i = 0; i < n - 1; i++) {
          elapsed += 1 / 60
          controls.update(1 / 60)
          motion.update(1 / 60, elapsed)
          engine.update(1 / 60, elapsed)
        }
        draw(1 / 60)
      },
      reset() {
        samples.length = 0
      },
    }
  }
}

try {
  start()
} catch (error) {
  const unsupported = error instanceof UnsupportedTarget
  if (!unsupported) console.error(error)
  document.body.classList.add('unsupported')
  canvas.tabIndex = -1
  notice.hidden = false
  notice.textContent = unsupported
    ? error.message
    : 'Ocean Cube needs WebGL 2. Try a browser with hardware acceleration enabled.'
}
