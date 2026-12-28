import { ValleyMix } from './mix.js'
import { firstTouch } from './touch.js'
import bank from './valley.mp3?url'

const preference = 'sun-in-your-hands:muted'

export class Sound {
  constructor(drag, wake) {
    this.drag = drag
    this.wake = wake
    this.button = document.getElementById('sound')
    this.muted = false
    this.clock = 0
    try { this.muted = localStorage.getItem(preference) === '1' } catch {}
    this.reflect()
    this.button.addEventListener('click', () => this.toggle())
    window.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat) return
      if (event.code === 'KeyM' || event.key.toLowerCase() === 'm') this.toggle()
    })
    // Some mobile browsers only grant audio activation at the end of a tap.
    document.querySelector('canvas').addEventListener('touchend', () => this.unlock(), { passive: true })
    const visibility = hidden => {
      this.away = hidden
      if (hidden) this.pause()
      else if (this.context) this.unlock()
    }
    document.addEventListener('visibilitychange', () => visibility(document.hidden))
    window.addEventListener('pagehide', () => visibility(true))
    window.addEventListener('pageshow', () => visibility(document.hidden))
  }

  get enabled() {
    return !this.failed && !this.muted && !this.away && !document.hidden
  }

  reflect() {
    this.button.setAttribute('aria-pressed', String(!this.muted && !this.failed))
    this.button.title = this.failed ? 'Sound unavailable' : (this.muted ? 'Unmute sound (M)' : 'Mute sound (M)')
    this.button.disabled = !!this.failed
    if (this.failed) this.button.setAttribute('aria-label', this.button.title)
  }

  toggle() {
    if (this.failed) return
    this.muted = !this.muted
    try { localStorage.setItem(preference, this.muted ? '1' : '0') } catch {}
    this.reflect()
    if (this.muted) this.pause()
    else this.unlock()
  }

  async load() {
    if (this.loading || this.buffer || performance.now() < this.retryAfter) return
    this.loading = true
    try {
      const response = await fetch(bank, { priority: 'low' })
      if (!response.ok) throw new Error('Audio response ' + response.status)
      this.buffer = await this.context.decodeAudioData(await response.arrayBuffer())
      if (this.mix) this.mix.buffer = this.buffer
    } catch {
      // The short touch samples remain playable. Retry on a later gesture.
      this.retryAfter = performance.now() + 5000
    } finally {
      this.loading = false
    }
  }

  // Called directly from a gesture, never by the animation loop on its own.
  unlock(gesture = false) {
    if (!this.enabled) return
    clearTimeout(this.suspendTimer)
    if (gesture) this.gesture = true
    try {
      if (!this.context) {
        const c = this.context = new AudioContext({ latencyHint: 'interactive' })
        this.touch = firstTouch(c)
        c.onstatechange = () => {
          if (c.state === 'running') {
            if (this.enabled) this.start()
            else this.pause()
          } else if (c.state === 'closed') this.disable()
          else if (this.mix) this.pause()
        }
      }
      const c = this.context
      if (c.state !== 'running') c.resume().then(() => this.start(), () => {})
      else this.start()
      if (this.ready) this.load()
    } catch {
      this.disable()
    }
  }

  start() {
    const c = this.context
    if (!this.enabled || !this.ready || this.mix || c.state !== 'running') return
    try {
      this.mix = new ValleyMix(c, this.buffer, this.touch)
      this.mix.sync(this.clock, this.drag, this.wake, innerWidth / innerHeight)
      // A late audio device or mobile activation must never replay an old hit.
      if (this.pending != null && performance.now() - this.pending < 24) {
        this.mix.contact(c.currentTime, this.drag, this.wake)
      }
      this.pending = null
      this.mix.schedule(c.currentTime)
      this.timer = setInterval(() => {
        try { this.mix?.schedule(c.currentTime) } catch { this.disable() }
      }, 100)
    } catch {
      this.disable()
    }
  }

  frame(time) {
    this.clock = time
    if (!this.ready) {
      this.ready = true
      if (this.context) this.unlock()
    }
    if (!this.enabled || !this.context) return
    if (this.mix) {
      try {
        this.mix.listen(this.context.currentTime, time, this.drag, this.wake, innerWidth / innerHeight, this.gesture)
      } catch {
        this.disable()
      }
    } else if (this.gesture) this.pending = performance.now()
    this.gesture = false
  }

  pause(lost = false) {
    if (lost) this.ready = false
    clearInterval(this.timer)
    clearTimeout(this.suspendTimer)
    this.pending = null
    this.gesture = false
    const c = this.context
    const mix = this.mix
    this.mix = null
    if (mix) {
      if (c.state === 'running') {
        mix.fade(c.currentTime)
        setTimeout(() => mix.disconnect(), 65)
      } else mix.disconnect()
    }
    if (c?.state === 'running') {
      this.suspendTimer = setTimeout(() => {
        if (!this.mix) c.suspend().catch(() => {})
      }, 70)
    }
  }

  disable() {
    if (this.failed) return
    this.failed = true
    this.pause()
    this.reflect()
    if (this.context && this.context.state !== 'closed') this.context.close().catch(() => {})
  }
}
