// One consent and lifetime per button. The camera and microphone never
// request each other's tracks and neither needs to wait for the other.
export class LocalInput {
  constructor(constraints, onChange) {
    this.constraints = constraints
    this.onChange = onChange
    this.state = 'off'
    this.token = 0
    this.stream = null
  }

  async start() {
    if (this.state !== 'off' || document.hidden) return
    const token = ++this.token
    const audio = Boolean(this.constraints.audio)
    const label = audio ? 'Mic' : 'Camera'
    this.state = 'waiting'
    this.onChange('waiting')
    try {
      // The Web Audio context has to start within the click gesture.
      this.begin?.()
      const stream = await navigator.mediaDevices.getUserMedia(this.constraints)
      // Permission UI can resolve after a cancellation, a different
      // request, a tab change or a lost context. Discard such a grant.
      if (token !== this.token || document.hidden) {
        for (const track of stream.getTracks()) track.stop()
        if (token === this.token) this.stop()
        return
      }
      this.stream = stream
      const tracks = audio ? stream.getAudioTracks() : stream.getVideoTracks()
      if (!tracks.some(track => track.readyState === 'live')) throw new Error('Empty stream')
      for (const track of tracks) {
        track.addEventListener('ended', () => {
          if (token === this.token) this.stop(label + ' disconnected.')
        }, {once: true})
      }
      await this.attach(stream)
      if (token !== this.token) return
      this.state = 'on'
      this.onChange('on')
    } catch (error) {
      if (token !== this.token) return
      const refused = error.name === 'NotAllowedError'
      if (audio) this.stop(refused ? 'Mic off.' : 'Mic unavailable.')
      else this.stop(refused
        ? 'Camera off. You can still move or hold for light.'
        : 'No camera available. Move or hold for light.')
    }
  }

  stop(reason = '') {
    if (this.state === 'off') return
    this.token++
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop()
      this.stream = null
    }
    this.detach()
    this.state = 'off'
    this.onChange('off',reason)
  }
}
