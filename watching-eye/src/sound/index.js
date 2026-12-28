import { EyeMix } from './mix.js'

const preference = 'watching-eye:muted'

function readMute() {
  try { return localStorage.getItem(preference) === '1' }
  catch { return false }
}

// Vite emits three lazy, same-origin modules. This keeps connect-src 'none'
// intact for a page with access to a microphone and camera. Decode once.
async function decode(context, module) {
  const {default:url} = await module
  const data = url.slice(url.indexOf(',')+1)
  let bytes
  if (Uint8Array.fromBase64) bytes = Uint8Array.fromBase64(data)
  else {
    const raw = atob(data)
    bytes = new Uint8Array(raw.length)
    for (let i=0;i<raw.length;i++) bytes[i] = raw.charCodeAt(i)
  }
  return context.decodeAudioData(bytes.buffer)
}

export class EyeSound {
  constructor(eye,canvas) {
    this.eye = eye
    this.button = document.querySelector('#sound')
    this.muted = readMute()
    this.failed = typeof AudioContext !== 'function'
    if (this.failed) return
    this.showState()
    this.button.addEventListener('click',e=>{
      this.toggle()
      if (e.detail) canvas.focus({preventScroll:true})
    })
    const gesture = e=>{
      if (!this.available || this.failed || !e.isTrusted) return
      if (e.type==='keydown') {
        if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return
        if (e.key.toLowerCase()==='m' || e.code==='KeyM') {
          this.toggle()
          return
        }
      }
      if (!this.button.contains(e.target) && !this.playing) this.unlock()
    }
    // Some mobile browsers only grant activation at the end of a touch.
    for (const type of ['pointerdown','pointerup','touchend','keydown']) {
      window.addEventListener(type,gesture,{capture:true,passive:true})
    }
    const visibility = hidden=>{
      this.hidden = hidden
      if (hidden) this.pause()
      else if (this.context) this.unlock()
    }
    document.addEventListener('visibilitychange',()=>visibility(document.hidden))
    window.addEventListener('pagehide',()=>visibility(true))
    window.addEventListener('pageshow',()=>visibility(document.hidden))
  }

  ready(available) {
    this.available = available
    this.button.hidden = !available || this.failed
    if (!available) this.pause()
    else if (this.context) this.unlock()
    // The tiny switch bank can warm only once the eye is fully visible.
    // The room and breathing stay off the network until the first gesture.
    else if (!this.failed && !this.muted) setTimeout(()=>{
      if (this.enabled()) this.prepareTouch()
    },350)
  }

  enabled() {
    return this.available && !this.failed && !this.muted && !this.hidden && !document.hidden
  }

  showState() {
    const label = this.failed ? 'Sound unavailable' : this.muted ? 'Unmute sound' : 'Mute sound'
    this.button.classList.toggle('muted',this.muted || this.failed)
    this.button.setAttribute('aria-label',label)
    document.querySelector('#sound-help').textContent = this.failed ? label : label+' · M'
  }

  toggle() {
    if (this.failed) return
    this.muted = !this.muted
    try { localStorage.setItem(preference,this.muted ? '1' : '0') } catch {}
    this.showState()
    this.button.classList.add('feedback')
    clearTimeout(this.feedbackTimer)
    this.feedbackTimer = setTimeout(()=>this.button.classList.remove('feedback'),1300)
    if (this.muted) this.pause()
    else this.unlock()
  }

  prepareTouch() {
    if (!this.touch) {
      // Offline decoding cannot open a speaker or start playback.
      this.touch = import('./touch.mp3?inline').then(module=>{
        const decoder = this.context ?? new OfflineAudioContext(1,1,48000)
        return decode(decoder,module)
      }).catch(()=>null)
    }
    return this.touch
  }

  async load() {
    try {
      const touch = await this.prepareTouch()
      if (!touch) throw new Error('Missing touch sounds')
      this.mix.touch = touch
      this.flush()
      // Decode in sequence so a first press never waits behind the room.
      this.mix.room = await decode(this.context,import('./window.mp3?inline'))
      this.mix.air = await decode(this.context,import('./air.mp3?inline'))
    } catch { this.disable() }
  }

  unlock() {
    if (!this.enabled()) return
    clearTimeout(this.suspendTimer)
    try {
      if (!this.context) {
        const c = this.context = new AudioContext({latencyHint:'interactive'})
        this.mix = new EyeMix(c)
        this.mix.listening(this.mic)
        c.onstatechange = ()=>{
          if (c.state==='closed') this.disable()
          else if (c.state==='running') {
            if (this.enabled()) this.start()
            else this.pause()
          } else if (this.playing) this.pause()
        }
        this.load()
      }
      if (this.context.state==='running') this.start()
      else this.context.resume().then(()=>this.start(),()=>{})
    } catch { this.disable() }
  }

  start() {
    if (this.playing || !this.enabled() || this.context.state!=='running') return
    this.playing = true
    this.mix.start(this.eye)
    this.flush()
  }

  flush() {
    if (this.pending && this.playing && this.mix.touch) {
      if (performance.now()-this.pending.when<24) this.mix.light(this.pending.on,this.pending.x)
      this.pending = null
    }
  }

  pause() {
    this.pending = null
    this.playing = false
    const c = this.context
    if (!this.mix || this.failed || c.state==='closed') return
    clearTimeout(this.suspendTimer)
    this.mix.stop(c.state!=='running')
    this.suspendTimer = setTimeout(()=>{
      if (!this.playing && c.state==='running') c.suspend().catch(()=>{})
    },56)
  }

  disable() {
    if (this.failed) return
    this.failed = true
    this.playing = false
    clearTimeout(this.suspendTimer)
    if (this.context && this.context.state!=='closed') this.context.close().catch(()=>{})
    this.showState()
    this.button.disabled = true
  }

  listening(on) {
    this.mic = on
    if (this.mix && !this.failed) this.mix.listening(on)
  }

  light(on) {
    if (!this.context || !this.enabled()) return
    const x = this.eye.pointer[0]
    if (this.playing && this.mix.touch) this.mix.light(on,x)
    else this.pending = {on,x,when:performance.now()}
  }

  update() {
    if (!this.playing) return
    try { this.mix.follow(this.eye) }
    catch { this.disable() }
  }
}
