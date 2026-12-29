// Adapt to sustained missed refreshes, never a single expensive first frame.
// Long pauses and browser throttling are excluded from GPU pressure estimates.
export class FrameBudget {
  factor = 1
  stable = 0
  missed = 0
  count = 0

  resize(width, height, dpr) {
    this.base = Math.min(2, dpr, Math.sqrt(3960000 / (width * height)))
    this.stable = this.missed = this.count = 0
    return this.scale
  }

  // The first drop removes beam samples, geometry and bevel taps. Only
  // sustained misses after that start reducing the output resolution.
  get scale() {
    return this.base * Math.min(1, this.factor / 0.82)
  }

  measure(ms) {
    if (ms > 126 || ms < 2) return 0
    this.count++
    if (ms > 21) this.missed++
    if (this.count < 60) return 0
    const before = this.factor
    if (this.missed > 11) {
      this.factor = Math.max(0.56, this.factor * 0.82)
      this.stable = 0
    } else if (this.missed <= 2 && this.factor < 1) {
      this.stable++
      if (this.stable >= 10) {
        this.factor = Math.min(1, this.factor / 0.82)
        this.stable = 0
      }
    } else this.stable = 0
    this.count = this.missed = 0
    return before !== this.factor ? this.scale : 0
  }
}
