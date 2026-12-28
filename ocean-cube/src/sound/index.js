import { SoundField } from './field.js'
import { OceanMix } from './mix.js'
import recording from './ocean.mp3?url'

const preference = 'ocean-cube:muted'

function isMuted() {
  try {
    return localStorage.getItem(preference) === '1'
  } catch {
    return false
  }
}

// Never start an audio device before a gesture. The small compressed file
// can travel after the opening frame, but decoding and context creation wait.
export class OceanSound {
  constructor(motion, engine) {
    this.button = document.getElementById('sound')
    this.muted = isMuted()
    this.playing = false
    this.pending = []
    this.field = new SoundField(motion, engine, (...cue) => this.cue(...cue), Math.random() * 2 ** 32)
    this.reflect()
    this.button.addEventListener('click', (e) => {
      this.toggle()
      if (e.detail) motion.canvas.focus({ preventScroll: true })
    })
    const gesture = (e) => {
      if (!e.isTrusted || this.failed) return
      if (e.type === 'keydown') {
        if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return
        if (e.code === 'KeyM') {
          this.toggle()
          return
        }
      }
      if (!this.button.contains(e.target) && this.context?.state !== 'running') this.unlock()
    }
    // A non-mouse pointer can gain user activation only on release.
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'keydown'])
      window.addEventListener(type, gesture, { capture: true, passive: true })
    const visibility = (hidden) => {
      this.hidden = hidden
      if (hidden) this.pause()
      else if (this.context) this.unlock()
    }
    document.addEventListener('visibilitychange', () => visibility(document.hidden))
    window.addEventListener('pagehide', () => visibility(true))
    window.addEventListener('pageshow', () => visibility(document.hidden))
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!this.muted && !this.failed && !this.context && !document.hidden) this.fetch()
      }),
    )
  }

  reflect() {
    this.button.setAttribute('aria-pressed', String(this.muted || !!this.failed))
    this.button.dataset.caption = this.failed ? 'Sound unavailable' : this.muted ? 'Unmute' : 'Mute'
    if (this.failed) this.button.setAttribute('aria-label', 'Sound unavailable')
    this.button.disabled = !!this.failed
  }

  toggle() {
    if (this.failed) return
    this.muted = !this.muted
    try {
      localStorage.setItem(preference, this.muted ? '1' : '0')
    } catch {
      // Private browsing can still use the in-memory switch.
    }
    this.reflect()
    if (this.muted) this.pause()
    else {
      this.field.synchronize()
      this.unlock()
    }
  }

  fetch() {
    this.asset ??= fetch(recording, { priority: 'low' })
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null)
    return this.asset
  }

  async load(context) {
    try {
      const file = await this.fetch()
      if (!file) throw new Error('Audio unavailable')
      const buffer = await context.decodeAudioData(file)
      if (this.failed) return
      this.asset = null
      this.mix = new OceanMix(context, buffer, Math.random() * 2 ** 32)
      this.start()
    } catch {
      this.disable()
    }
  }

  unlock() {
    if (this.failed || this.muted || this.hidden || document.hidden) return
    clearTimeout(this.suspendTimer)
    try {
      if (!this.context) {
        const c = (this.context = new AudioContext({ latencyHint: 'interactive' }))
        c.onstatechange = () => {
          if (c.state === 'running') {
            if (this.muted || this.hidden || document.hidden) this.pause()
            else this.start()
          } else if (c.state === 'closed') this.disable()
          else if (this.playing) {
            // An OS interruption can stop the clock in mid-splash.
            this.playing = false
            this.mix.clear(c.currentTime, true)
            this.field.synchronize()
          }
        }
        this.load(c)
      }
      const c = this.context
      if (c.state === 'closed') this.disable()
      else if (c.state !== 'running') {
        // A browser can interrupt audio or reject resume outside activation.
        // Leave the next trusted gesture free to try again.
        c.resume().then(
          () => this.start(),
          () => {},
        )
      } else this.start()
    } catch {
      this.disable()
    }
  }

  start() {
    if (
      !this.mix ||
      this.playing ||
      this.failed ||
      this.muted ||
      this.hidden ||
      document.hidden ||
      this.context.state !== 'running'
    )
      return
    this.playing = true
    const { outputLatency = 0, baseLatency = 0 } = this.context
    // The edits take another 8–13 ms to reach the audible attack. Keep
    // prediction short enough for someone to catch the falling cube.
    this.field.motion.contactLead = Math.min(0.06, outputLatency + baseLatency + 0.011)
    const t = this.context.currentTime
    this.mix.fade(true, t)
    for (const { cue, when } of this.pending) {
      if (performance.now() - when < 560) this.mix.event(...cue, t + 0.01)
    }
    this.pending.length = 0
  }

  cue(...cue) {
    if (!this.context || this.failed || this.muted || this.hidden || document.hidden) return
    if (this.playing) {
      try {
        this.mix.event(...cue, this.context.currentTime + (cue[0] === 'land' ? 0.001 : 0.004))
      } catch {
        this.disable()
      }
    } else if (cue[0] !== 'land') {
      // Never replay an impact after a slow download or device interruption.
      this.pending.push({ cue, when: performance.now() })
      if (this.pending.length > 4) this.pending.shift()
    }
  }

  pause() {
    this.playing = false
    this.pending.length = 0
    clearTimeout(this.suspendTimer)
    const c = this.context
    if (!c || this.failed || c.state === 'closed') return
    this.mix?.fade(false, c.currentTime)
    this.mix?.clear(c.currentTime, c.state !== 'running')
    this.suspendTimer = setTimeout(() => {
      if (!this.playing && c.state === 'running') c.suspend().catch(() => {})
    }, 60)
  }

  disable() {
    if (this.failed) return
    this.failed = true
    clearTimeout(this.suspendTimer)
    this.playing = false
    this.asset = null
    this.pending.length = 0
    if (this.context && this.context.state !== 'closed') this.context.close().catch(() => {})
    this.reflect()
  }

  update(dt) {
    if (!this.playing || dt <= 0) return
    try {
      this.field.update(dt)
      this.mix.update(this.field, this.context.currentTime + 0.004)
    } catch {
      // A broken audio device must never interrupt the rendering loop.
      this.disable()
    }
  }
}
