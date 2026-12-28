import { LocalInput } from './local-input.js'
import { clamp, smooth } from './math.js'

// The camera has a single purpose: let a visitor appear in the corneal
// reflection and attract a glance. No face detector or identity information.
export const cameraWidth = 160
export const cameraHeight = 120
const cols = cameraWidth / 2, rows = cameraHeight / 2

export class MotionField {
  constructor() {
    this.previous = new Float32Array(cols*rows)
    this.current = new Float32Array(cols*rows)
    this.histogram = new Uint16Array(511)
    this.mean = null
  }

  measure(pixels) {
    // Pool 2x2 samples to suppress the noise in dim camera images.
    const stride = 4*cameraWidth
    this.histogram.fill(0)
    let mean = 0
    for (let j = 0, k = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++, k++) {
        const a = j*stride*2 + i*8, b = a + stride
        const light = (pixels[a]*2 + pixels[a+1]*5 + pixels[a+2] +
          pixels[a+4]*2 + pixels[a+5]*5 + pixels[a+6] +
          pixels[b]*2 + pixels[b+1]*5 + pixels[b+2] +
          pixels[b+4]*2 + pixels[b+5]*5 + pixels[b+6]) / 32
        this.current[k] = light
        this.histogram[255+Math.round(light-this.previous[k])]++
        mean += light
      }
    }
    mean /= cols*rows
    let total = 0, cx = 0, cy = 0
    if (this.mean !== null) {
      // Ignore a global exposure correction, then weight by local contrast
      // change. Both leading and trailing edges contribute to a gesture.
      // The median, unlike the mean, is not pulled along by a bright hand
      // entering on just one side of the image.
      let count = 0, offset = 0
      for (let bin=0; bin<this.histogram.length; bin++) {
        count += this.histogram[bin]
        if (count >= cols*rows/2) {
          offset = bin-255
          break
        }
      }
      for (let j = 0, k = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++, k++) {
          const delta = Math.abs(this.current[k] - this.previous[k] - offset)
          const value = smooth(10,48,delta)
          total += value
          cx += (i+.5)*value
          cy += (j+.5)*value
        }
      }
    }
    this.mean = mean
    const saved = this.previous
    this.previous = this.current
    this.current = saved
    return {
      // Mirror the user's preview left to right, like the reflection.
      x: total ? clamp(.5+( .5-cx/(total*cols))*1.28) : .5,
      y: total ? clamp(.5+( cy/(total*rows)-.5)*1.2) : .5,
      movement: total/(cols*rows), brightness: mean/255,
    }
  }
}

export class Presence extends LocalInput {
  constructor(onChange) {
    super({
      audio: false,
      video: { facingMode: 'user', width:{ideal:320}, height:{ideal:240}, frameRate:{ideal:16,max:24} },
    },onChange)
  }

  async attach(stream) {
    const video = this.video = document.createElement('video')
    video.muted = true
    video.playsInline = true
    video.srcObject = stream
    await video.play()
    if (this.video !== video) return
    const surface = document.createElement('canvas')
    surface.width = cameraWidth
    surface.height = cameraHeight
    this.ctx = surface.getContext('2d',{alpha:false,willReadFrequently:true})
    this.field = new MotionField()
    this.last = -100
  }

  read(timestamp) {
    if (this.state !== 'on' || timestamp-this.last < 1000/16 || this.video.readyState < 2) return
    const {videoWidth:w, videoHeight:h} = this.video
    if (!w || !h) return
    this.last = timestamp
    const scale = Math.min(w/cameraWidth,h/cameraHeight)
    const sw = cameraWidth*scale, sh = cameraHeight*scale
    try {
      this.ctx.drawImage(this.video,(w-sw)/2,(h-sh)/2,sw,sh,0,0,cameraWidth,cameraHeight)
      const pixels = this.ctx.getImageData(0,0,cameraWidth,cameraHeight).data
      return {pixels, motion:this.field.measure(pixels)}
    } catch {
      this.stop('Camera disconnected.')
    }
  }

  detach() {
    if (this.video) {
      this.video.pause()
      this.video.srcObject = null
      this.video = null
    }
    if (this.ctx) {
      this.ctx.clearRect(0,0,cameraWidth,cameraHeight)
      this.ctx = null
      this.field = null
    }
  }
}
