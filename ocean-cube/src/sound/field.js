import { clamp, random, smooth } from '../math.js'
import { INSIDE, LEVEL } from '../water.js'

// Listen at the boundary, in the same local coordinates as the wave solver.
// Inputs are notifications of physical events or measurements taken after the
// frame. Nothing here changes the simulation or consumes its random numbers.
export class SoundField {
  constructor(motion, engine, emit, seed) {
    this.motion = motion
    this.engine = engine
    this.emit = emit
    this.rand = random(seed)
    this.time = 0
    this.paneTop = new Float32Array(motion.water.panes.length / 4)
    this.pairs = null
    this.nextCall = null
    this.synchronize()

    motion.onLand = ({ lift, tilt, speed, incoming = 0, x = 0, z = 0 }) => {
      // Combine the short vertical drop with the angular energy of the
      // incoming edge. A slow return stays soft even after a long hold.
      const drop = 0.17 * Math.sqrt(lift / 0.113) + 0.18 * clamp(incoming, 0, 1)
      const swing = 0.57 * (speed / 3.03) ** 0.68 + 0.27 * (tilt / 0.51) ** 0.72
      const radius = Math.max(0.55, Math.hypot(x, z))
      const pan = this.position(x / radius, z / radius, -1) * 0.65
      this.emit('land', Math.min(1.06, drop + swing), pan)
    }

    motion.onWaterTap = (x, z, y) => {
      const pan = this.position(x, z, y)
      const depth = motion.water.height(x, z) - y
      if (depth > 0.1) this.emit('bubbles', 0.93 - 0.37 * smooth(0.4, 1.25, depth), pan)
      else this.emit('tap', 0.92, pan)
    }
    const ice = motion.water.ice
    ice.onCrack = (x, z, hit) => this.emit('crack', 0.68 + 0.12 * hit, this.position(x, z))
    ice.onBreak = (x, z, amount) => {
      this.emit('break', Math.sqrt(amount), this.position(x, z))
      // Disappearing coverage on impact is different from a gradual thaw.
      this.lastIce = this.coverage = this.lastGrowth = 0
      this.resetPairs()
    }
  }

  // Snapshot state when turning sound back on. A sand pulse, frozen
  // surface or passing whale from the muted interval is not a new event.
  synchronize() {
    const { water } = this.motion
    const { ice } = water
    this.sand = this.engine.sediment.index
    this.lastIce = ice.amount
    let solid = 0
    for (let i = 0; i < ice.mask.length; i += 37) solid += ice.mask[i]
    this.coverage = this.lastGrowth = solid / Math.ceil(ice.mask.length / 37)
    for (let i = 0; i < this.paneTop.length; i++) this.paneTop[i] = water.panes[4 * i]
    this.due = {}
    this.quiet = 0
    this.flow = this.pan = this.film = this.drops = 0
    this.ripple = this.ripplePan = 0
    this.touch = -1
    this.side = this.lastPush = 0
    if (this.nextCall !== null && this.engine.whale.progress > this.nextCall) this.nextCall = null
    this.resetPairs()
  }

  position(x, z, y = 0.57) {
    const right = this.motion.camera.matrixWorld.elements
    return clamp((x * right[0] + y * right[1] + z * right[2]) * 0.69, -0.78, 0.78)
  }

  hit(name, force, pan, gap) {
    if (this.due[name] > this.time) return
    this.due[name] = this.time + gap
    this.emit(name, clamp(force, 0.04, 1.18), pan)
  }

  update(dt) {
    if (dt <= 0) return
    this.time += dt
    const { water, night, zoom } = this.motion
    const { ice } = water
    this.night = night
    this.zoom = zoom
    this.flow = smooth(0.013, 0.93, water.energy) ** 0.68
    this.boundary(water, dt)
    if (ice.amount > 0 || this.lastIce) this.freeze(ice)
    if (ice.sinceBreak < 5.52 && this.engine.floes.visible) this.plates(water, dt)

    const { whale, sediment } = this.engine
    if (this.sand !== sediment.index) {
      this.sand = sediment.index
      const { pulses } = sediment
      const p = pulses[(this.sand + pulses.length - 1) % pulses.length]
      if (p.w > 0.5) this.hit('sand', p.w, this.position(p.x, p.y, -0.72), 0.53)
    }

    // Phrases follow the animal's path, leaving at least most of a lap
    // between calls. Wait for the storm to die down so it needn't shout.
    if (this.nextCall === null) this.nextCall = whale.progress + this.rand(2, 2.72)
    this.quiet = this.flow < 0.115 && this.coverage < 0.63 ? this.quiet + dt : 0
    if (whale.progress > this.nextCall && this.quiet > 0.45) {
      const p = whale.pos
      this.emit('whale', this.rand(0.76, 1) * (1 + 0.1 * night), this.position(p.x, p.z, p.y))
      this.nextCall = whale.progress + this.rand(5.96, 9.91)
    }
  }

  boundary(water, dt) {
    const n = water.ice.n
    const { data, h, v, panes } = water
    // Listen for the little wind waves at the two front panes. Removing
    // the bulk displacement keeps a steady tilt from making them louder.
    const left = n * (n - 1) + Math.floor(n * 0.18)
    const right = n - 1 + n * Math.floor(n * 0.64)
    const a = smooth(0.0013, 0.0038, data[4 * left] - h[left] - LEVEL)
    const b = smooth(0.0013, 0.0038, data[4 * right] - h[right] - LEVEL)
    this.ripple = Math.max(a, b)
    this.ripplePan = a * this.atCell(left, n) + b * this.atCell(right, n)
    let rise = 0,
      moment = 0,
      weight = 0
    let wallPan = 0,
      trail = 0,
      trailPan = 0
    let spray = 0,
      sprayPan = 0,
      mark = 0,
      markPan = 0
    for (let face = 0; face < 4; face++) {
      for (let i = 0; i < n; i += 2) {
        const k = face === 0 ? (n - 1) * n + i : face === 1 ? n - 1 + i * n : face === 2 ? i : i * n
        const j = face * n + i
        const a = j * 4
        const top = panes[a],
          speed = panes[a + 1],
          thickness = panes[a + 2]
        const y = data[4 * k]
        const pressure = Math.max(0, v[k]) * (0.32 + Math.max(0, y - 0.55) * 2.7)
        const above = Math.max(0, top - y)
        const falling = above * thickness * Math.max(0, -speed)
        const wet = panes[a + 3] - Math.max(top, 0.59)
        if (wet > mark) {
          mark = wet
          markPan = this.atCell(k, n)
        }
        if (pressure > 0.012 || falling > 0.008 || top > 0.95) {
          const pan = this.atCell(k, n)
          weight += pressure
          moment += pressure * pan
          if (pressure > rise) {
            rise = pressure
            wallPan = pan
          }
          if (falling > trail) {
            trail = falling
            trailPan = pan
          }
          if (top >= 0.951 && this.paneTop[j] < 0.948 && thickness > spray) {
            spray = thickness
            sprayPan = pan
          }
        }
        this.paneTop[j] = top
      }
    }
    this.pan = weight > 0.4 ? clamp((1.34 * moment) / weight, -0.66, 0.66) : 0
    this.film = Math.min(1, trail * 5)
    const pressure = water.lidSpeed
    const force = Math.max(pressure * 0.47, spray * 0.74)
    if (force > 0.18) {
      // A held tilt can keep the same crest pressed against the lid for
      // seconds. Require a release, a new side or a distinct second surge.
      const pan = pressure > 0.34 ? this.atCell(water.lidCell, n) : sprayPan
      if (this.time - this.touch > 0.12 || Math.abs(this.side - pan) > 0.52 || force > this.lastPush + 0.44) {
        this.hit('lid', force, pan, 0.235)
      }
      this.touch = this.time
      this.side = pan
      this.lastPush = force
      this.due.wall = this.time + 0.092
    } else if (rise > 0.6 && water.energy > 0.151) {
      this.hit('wall', 0.13 + rise * 0.35, wallPan, this.rand(0.219, 0.357))
    }
    if (trail > 0.015) this.hit('drain', 0.21 + this.film * 0.75, trailPan, this.rand(0.38, 0.78))
    // The high-water mark persists above the retreating film, leaving a few
    // individual beads after the broad wash has already become quiet.
    const beads = smooth(0.035, 0.24, mark) * (1 - this.coverage)
    if (this.film + beads > 0.02) {
      this.drops += (2.92 * this.film + 1.77 * beads) * dt
      if (this.drops > 1) {
        this.drops -= this.rand(0.74, 1.29)
        this.hit(
          'drop',
          this.rand(0.33, 0.69) + 0.21 * this.film,
          this.film > 0.41 ? trailPan : markPan,
          0.116,
        )
      }
    } else this.drops = 0
  }

  atCell(k, n) {
    const x = ((k % n) * 2) / (n - 1) - 1
    const z = (Math.floor(k / n) * 2) / (n - 1) - 1
    return this.position(INSIDE * x, INSIDE * z)
  }

  freeze(ice) {
    const { amount, mask, n } = ice
    if (amount === this.lastIce) return
    const cooling = amount > this.lastIce
    this.lastIce = amount
    let solid = 0,
      samples = 0,
      choice = 0,
      count = 0
    // A coprime stride samples the moving boundary on all four sides.
    // Reservoir sampling gives every currently forming crystal a voice.
    for (let i = 0; i < mask.length; i += 37) {
      solid += mask[i]
      samples++
      if (mask[i] > 0.06 && mask[i] < 0.94 && this.rand() * ++count < 1) choice = i
    }
    this.coverage = solid / samples
    if (!count) return
    const pan = this.atCell(choice, n)
    if (Math.abs(this.coverage - this.lastGrowth) > 0.018) {
      this.lastGrowth = this.coverage
      if (cooling) {
        this.hit('freeze', 0.52 + Math.min(0.47, count * 0.011), pan, this.rand(0.51, 0.93))
        if (this.coverage > 0.13) this.hit('creak', this.rand(0.6, 0.89), pan, this.rand(1.45, 2.1))
      } else {
        this.hit('thaw', this.rand(0.63, 1), pan, this.rand(0.41, 0.82))
      }
    }
  }

  resetPairs() {
    if (this.pairs) for (const pair of this.pairs) pair.distance = 0
  }

  // Match triangles across each shared edge just once. Many small
  // triangular wedges can belong to the same pair of neighbouring floes.
  neighbours(n) {
    const { fans, rest } = this.engine.floes.geometry
    const edges = new Map(),
      pairs = new Map()
    const index = (i) => Math.round((rest[i] / INSIDE + 1) * (n - 1) * 0.5)
    const cell = (i) => index(i) + n * index(i + 1)
    for (let i = 0; i < fans.length; i += 3) {
      const a = fans[i],
        p = fans[i + 1],
        q = fans[i + 2]
      const b = edges.get(q * rest.length + p)
      if (b === undefined) edges.set(p * rest.length + q, a)
      else {
        const key = a * rest.length + b
        if (!pairs.has(key)) pairs.set(key, { a, b, u: cell(a), v: cell(b), distance: 0 })
      }
    }
    return [...pairs.values()]
  }

  // The renderer leaves fine channels between floes. Use the rate at
  // which neighbouring centres approach as a proxy for a knock.
  plates(water, dt) {
    const { released, n, sinceBreak: age, mask } = water.ice
    const { sheet } = this.engine.floes.geometry
    this.pairs ??= this.neighbours(n)
    let closing = 0,
      pan = 0
    for (const pair of this.pairs) {
      const { a, b, u, v } = pair
      if (released[u] < 96 || released[v] < 96 || mask[u] > 0.5 || mask[v] > 0.5) {
        pair.distance = 0
        continue
      }
      const dx = sheet[b] - sheet[a],
        dz = sheet[b + 1] - sheet[a + 1]
      const distance = Math.sqrt(dx * dx + dz * dz)
      const squeeze = (pair.distance - distance) / (Math.max(0.06, distance) * dt)
      pair.distance = distance
      if (squeeze > closing) {
        closing = squeeze
        pan = this.position(sheet[a] + dx * 0.5, sheet[a + 1] + dz * 0.5)
      }
    }
    if (age > 0.105 && closing > 0.115) {
      const strength = (1 - smooth(0.75, 4.65, age)) * Math.min(1, closing * 0.57 + 0.16)
      if (strength > 0.085) this.hit('plates', strength, pan, this.rand(0.117, 0.248) + 0.056 * age)
    }
  }
}
