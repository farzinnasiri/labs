import { clamp, smooth } from './math.js'

const effects = [
  ['Light', 'Light through glass'],
  ['Shadows', 'Shadows'],
  ['Beams', 'Sunbeams'],
  ['Splashes', 'Splashes'],
  ['Reflections', 'Reflections'],
  ['Rainbow', 'Rainbow edges'],
]

const steps = [
  ['drag', 'Drag to tilt'],
  ['tap', 'Tap the water'],
  ['shake', 'Shake the cube'],
  ['freeze', 'Freeze the surface'],
]
const record = 'ocean-cube:guided'
const byId = (id) => document.getElementById(id)

export class Controls {
  constructor(motion, engine) {
    this.motion = motion
    this.guide = byId('guide')
    this.pointer = byId('pointer')
    this.label = byId('instruction')
    this.arrow = byId('route')
    this.panel = byId('panel')
    this.nav = this.panel.parentElement
    this.features = byId('features')
    this.effects = effects.map(([key, name]) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.setAttribute('role', 'switch')
      button.setAttribute('aria-checked', 'true')
      button.setAttribute('aria-label', name)
      button.textContent = name
      this.panel.append(button)
      const effect = { target: 1, uniform: engine.u['u' + key], button, name }
      button.onclick = () => {
        effect.target = 1 - effect.target
        button.setAttribute('aria-checked', String(!!effect.target))
      }
      return effect
    })
    this.features.onclick = (event) => {
      this.showPanel(this.panel.inert)
      if (!event.detail && !this.panel.inert) this.panel.firstChild.focus()
    }
    byId('replay').onclick = () => {
      this.showPanel(false)
      motion.canvas.focus({ preventScroll: true })
      motion.inspect(1)
      this.start()
    }
    byId('skip').onclick = () => {
      this.stop()
      motion.canvas.focus({ preventScroll: true })
    }
    window.addEventListener('keydown', (event) => {
      if (event.code === 'Escape' && !this.panel.inert) {
        event.preventDefault()
        this.showPanel(false)
        this.features.focus({ preventScroll: true })
      }
      if (['KeyN', 'KeyM', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract'].includes(event.code))
        this.stop()
      if (event.code === 'KeyH') {
        this.stop()
        this.showPanel(false)
      }
    }, true)
    const closeOutside = (event) => {
      if (!this.panel.inert && !this.nav.contains(event.target) && event.target !== motion.canvas)
        this.showPanel(false)
    }
    document.addEventListener('focusin', closeOutside)
    document.addEventListener('pointerdown', (event) => {
      if (!this.nav.contains(event.target)) this.showPanel(false)
    }, true)
    for (const id of ['eclipse', 'sound']) byId(id).addEventListener('click', () => this.stop())
    motion.canvas.addEventListener('wheel', () => this.stop(), { passive: true })
    motion.canvas.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary) this.stop()
    })
    window.addEventListener('pointermove', (event) => {
      if (this.guide.hidden || event.pointerType !== 'mouse') return
      this.cursorX = event.clientX
      this.cursorY = event.clientY
    }, { passive: true })
    motion.onGesture = (type) => {
      if (this.guide.hidden) return
      if (this.step !== type) return this.stop()
      if (this.done) return
      this.done = true
      this.guide.classList.add('done')
      this.age = 3.42
      motion.demonstration = 0
    }
    try {
      if (localStorage.getItem(record)) return
    } catch { /* The guide still works with storage disabled. */ }
    this.start()
  }

  resize() {
    this.compact = innerWidth <= innerHeight * 1.05
    for (const { button, name } of this.effects) {
      button.textContent = this.compact ? name.replace(' through glass', '').replace(' edges', '') : name
    }
    if (!this.guide.hidden) this.position()
  }

  showPanel(show) {
    if (show === !this.panel.inert) return
    if (show) this.stop()
    this.panel.inert = !show
    this.features.setAttribute('aria-expanded', String(show))
    this.nav.classList.toggle('open', show)
  }

  start() {
    this.cursorX = this.cursorY = -100
    this.guide.hidden = false
    this.next(0)
    this.age = -0.5
  }

  stop() {
    if (this.guide.hidden) return
    this.guide.hidden = true
    this.motion.demonstration = 0
    try { localStorage.setItem(record, '1') } catch { /* Private browsing. */ }
  }

  next(index) {
    if (index >= steps.length) return this.stop()
    this.index = index
    this.step = steps[index][0]
    this.label.textContent = steps[index][1]
    this.guide.className = this.step
    this.guide.style.opacity = '0'
    this.done = this.triggered = false
    this.age = 0
    this.position()
  }

  position() {
    const w = innerWidth, h = innerHeight
    const unit = Math.min(w, h)
    const { frameOffset, portrait } = this.motion
    const cx = w * (1 - frameOffset.x) / 2
    const cy = h * (1 + frameOffset.y) / 2
    this.span = Math.min(150, unit * 0.255)
    this.x = cx
    this.y = cy
    let lx = cx, ly = cy + unit * 0.126
    if (this.step === 'drag') {
      this.arrow.style.setProperty('--length', this.span + 'px')
      this.arrow.style.left = (cx - this.span / 2) + 'px'
      this.arrow.style.top = (cy - this.span * 0.18) + 'px'
    } else if (this.step === 'tap') {
      this.y -= unit * (0.193 + portrait * 0.12)
      ly = this.y - 46
    } else {
      const button = byId(this.step === 'freeze' ? 'freeze' : 'swell')
      const box = button.getBoundingClientRect()
      this.x = box.left + box.width / 2
      this.y = box.top + box.height / 2
      lx = box.left - 100
      ly = this.y
    }
    this.label.style.left = clamp(lx, 95, w - 95) + 'px'
    this.label.style.top = clamp(ly, 35, h - 40) + 'px'
  }

  update(dt) {
    const m = this.motion
    for (const { uniform, target } of this.effects) {
      if (uniform.value !== target)
        uniform.value += clamp(target - uniform.value, -dt * 3.6, dt * 3.6)
    }
    if (this.guide.hidden) return
    this.age += dt
    if (this.age >= 3.98) {
      m.demonstration = 0
      this.next(this.index + 1)
      return
    }
    const age = Math.max(0, this.age)
    this.guide.style.opacity = Math.min(1, age * 4, (3.98 - age) * 4)
    if (this.done) return
    const drag = this.step === 'drag'
    const progress = m.reduced ? 0 : smooth(0.74, 2.24, age)
    const press = m.reduced ? 0 : smooth(0.42, 0.73, age) * (1 - smooth(drag ? 2.23 : 0.86, drag ? 2.51 : 1.13, age))
    let x = this.x, y = this.y
    if (drag) {
      x += this.span * (-0.47 + progress * 0.91)
      y += this.span * (0.15 - 0.62 * progress + 0.34 * progress * progress)
    } else if (!m.reduced) {
      x -= 24 * (1 - smooth(0, 0.65, age))
      y += 14 * (1 - smooth(0, 0.65, age))
    }
    this.pointer.hidden = Math.hypot(this.cursorX - x, this.cursorY - y) < 46
    this.pointer.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + (1 - press * 0.13) + ')'
    this.pointer.style.setProperty('--press', m.reduced ? 1 : 0.76 + press * 0.67)
    this.pointer.style.setProperty('--pulse', m.reduced ? 0.7 : press * 0.9)
    if (m.reduced || m.drag || m.keys.size || m.shakeTime < 1.2 || m.close) return
    if (drag) {
      m.demonstration = 0.167 * progress * (1 - smooth(2.31, 2.85, age))
    } else if (!this.triggered && age > 0.7) {
      this.triggered = true
      const { water } = m
      if (this.step === 'tap' && !water.ice.target) {
        water.impulse(0, 0, 0.102, 4.52)
        m.onDisturb?.(0, 0, 0.65)
      } else if (this.step === 'shake' && !water.ice.target) {
        water.throwSurge(0.55)
        m.onDisturb?.(-0.74, 0.39, 0.83)
      }
    }
    if (this.step === 'shake' && !m.reduced)
      m.demonstration = 0.14 * Math.sin(12 * (age - 0.7)) * smooth(0.7, 0.85, age) * (1 - smooth(1.05, 1.68, age))
  }
}
