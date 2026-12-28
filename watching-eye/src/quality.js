const wide = 5200000, close = 3370000, macro = 2420000

// Keep a 1.5× shutter target for both normal and intermediate views at
// 1440×900. Crossing that boundary need not reallocate the blur texture.
export function exposureScale(width,height) {
  return Math.min(1,Math.sqrt(2916000/(width*height)))
}

// Judge sustained misses over real elapsed time. One slow frame (for
// example a window resize) should never change the image on its own.
export class FrameBudget {
  constructor() {
    this.scale = 1
    this.pixels = wide
    this.reset()
  }

  reset() {
    this.elapsed = this.frames = this.missed = this.severe = 0
    this.costly = this.healthy = 0
  }

  // At close range the entire stroma texture covers about a thousand
  // CSS pixels. Reduce oversampling there, never on a small display.
  // Leave a dead band to avoid reallocation on small trackpad reversals.
  focus(zoom) {
    const previous = this.pixels
    if (zoom > (previous===macro ? 1.49 : 1.68)) this.pixels = macro
    else if (zoom > (previous===wide ? 1.135 : 1.054)) this.pixels = close
    else this.pixels = wide
    if (previous===this.pixels) return false
    return true
  }

  sample(ms) {
    if (!(ms > 0)) return false
    this.elapsed += Math.min(ms, 180)
    this.frames++
    if (ms > 21.5) this.missed++
    this.severe = ms > 48 ? this.severe + 1 : 0
    if (this.severe < 8 && (this.elapsed < 990 || this.frames < 12)) return false

    const ratio = this.missed / this.frames
    this.costly = ratio > .22 ? this.costly + 1 : 0
    this.healthy = ratio < .05 ? this.healthy + 1 : 0
    this.elapsed = this.frames = this.missed = 0
    const old = this.scale
    if (this.severe >= 8 || this.costly >= 2) {
      this.scale = Math.max(.56, old * (this.severe >= 8 ? .75 : .83))
      this.reset()
    } else if (this.healthy >= 12) {
      this.scale = Math.min(1, old + .075)
      this.reset()
    }
    return this.scale !== old
  }
}

// Match CSS dimensions while staying within the device's texture limit
// and a shared budget for both direct and motion-resolved frames.
export function bufferSize(w, h, dpr, scale, limit, pixels = wide) {
  const ratio = Math.min(dpr, 2, Math.sqrt(pixels/(w*h)), limit/Math.max(w,h)) * scale
  return [Math.max(1,Math.round(w*ratio)), Math.max(1,Math.round(h*ratio))]
}
