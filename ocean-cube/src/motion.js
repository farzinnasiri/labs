import * as T from 'three'
import { INSIDE } from './water.js'
import { sin, cos, clamp, exp, max, min, abs, smooth, mix } from './math.js'

const cornerHeight = (m) => (abs(m[1]) + abs(m[4]) + abs(m[7]) - 1) * 0.928

// The camera stays in the room. Transform it into the cube to render the
// interior in local coordinates; invert again to sample the stationary studio.
export class Motion {
  constructor(canvas, water) {
    this.water = water
    this.canvas = canvas
    this.pullBack = 0
    this.zoom = this.zoomTarget = 1
    this.pan = new T.Vector2()
    this.projection = new T.Vector2()
    this.frameOffset = new T.Vector2()
    this.demonstration = 0
    this.panTarget = new T.Vector2()
    this.roomEye = new T.Vector3(3.35, 2.64, 6.8)
    this.forward = new T.Vector2(3.35, 6.8).normalize()
    this.portrait = 0
    this.close = false
    this.coldLift = 0
    this.camera = new T.PerspectiveCamera(26, 1, 3.8, 16)
    this.rotation = new T.Quaternion()
    this.localToRoom = new T.Matrix3()
    this.center = new T.Vector3()
    this.drag = null
    this.pitch = this.roll = this.yaw = 0
    this.speedX = this.speedZ = this.speedY = this.lift = 0
    this.push = new T.Vector2()

    this.flickWait = 0
    this.carried = false
    this.fall = null
    this.contactLead = 0
    this.shakeTime = 10
    this.ripples = Array.from({ length: 4 }, () => new T.Vector4(0, 0, 0, 10))
    this.nextRipple = 0
    this.dark = false
    this.night = 0
    this.keys = new Set()
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    this.update(0, 0)
    this.bind()
  }

  resize(w, h, panelBottom = 240) {
    const aspect = w / h
    this.camera.aspect = aspect
    // A taller, more frontal portrait composition buys the water depth
    // without losing the corners or distorting the geometry of the cube.
    const f = (this.portrait = smooth(1.01, 0.57, aspect))
    this.roomEye.set(mix(3.35, 0.675, f), mix(2.64, 3.61, f), mix(6.8, 7.08, f))
    this.forward.set(this.roomEye.x, this.roomEye.z).normalize()
    // A fixed safe area keeps opening the features panel from moving
    // the glass. In portrait the short rail sits above the water.
    const overhead = aspect <= 1.05
    const top = overhead ? min(panelBottom + 11, h * 0.53) : 0
    const bottom = overhead ? min(h * 0.18, w * 0.39) : 0
    const inset = overhead ? 0 : clamp(2 * (300 + h * 0.435) - w, 0, min(292, w * 0.4))
    const rise = max(0, top - (h - min(h * 0.93, w * 1.17)) * 0.5)
    this.frameOffset.set(inset / w, overhead ? min(rise * 2, top - bottom) / h : 0)
    const frame = max(mix(1.875, 1.705, f), mix(1.62, 1.13, f) * h / (w - inset),
      overhead && rise > 0 ? 1.54 * h / (h - top - bottom) : 0)
    this.camera.fov = (2 * Math.atan(frame / this.roomEye.length()) * 180) / Math.PI
    this.camera.updateProjectionMatrix()
    this.unit = min(w, h)
  }

  update(dt, time) {
    const { drag, keys } = this
    const target = this.dark ? 1 : 0
    this.night += (target - this.night) * (1 - exp(-dt * (this.reduced ? 14 : 2.83)))
    if (abs(target - this.night) < 0.001) this.night = target
    for (const ripple of this.ripples) ripple.w += dt
    const fingerX = drag ? drag.x : this.demonstration
    const fingerY = drag ? drag.y : -this.demonstration * 0.34
    let x = fingerX + 0.19 * (keys.has('ArrowRight') - keys.has('ArrowLeft'))
    let y = fingerY + 0.19 * (keys.has('ArrowDown') - keys.has('ArrowUp'))
    const previousShake = this.shakeTime
    this.shakeTime += dt
    const t = this.shakeTime
    const burst = t < 1.15 ? Math.min(1, (1.15 - t) * 2.35) : 0
    if (burst) {
      // A single sweep and a short catch throw most of the water
      // together. The reflected waves do the rest of the breaking.
      const sweep = smooth(0, 0.125, t) - smooth(0.172, 0.424, t)
      const catchWave = smooth(0.217, 0.436, t) - smooth(0.494, 0.837, t)
      x += 0.53 * sweep - 0.42 * catchWave + 0.112 * burst * smooth(0.62, 0.86, t)
      y += 0.112 * sweep - 0.247 * catchWave + 0.053 * burst
      if (previousShake < 0.44 && t >= 0.44) {
        this.water.splash(0.81, -0.25, 3.2)
        this.onDisturb?.(0.81, -0.25, 0.89)
      }
    }
    const len = Math.hypot(x, y)
    if (len > 0.445) {
      x *= 0.445 / len
      y *= 0.445 / len
    }
    const hold = !!(drag && drag.dist > 4) || !!burst || !!keys.size || !!this.demonstration
    if (hold) {
      // The tap recogniser tolerates a little fingertip travel. Only a
      // deliberate lift arms a landing, and a new grip catches a rocking cube.
      this.carried = drag?.dist >= 6 || !!burst || !!keys.size
      this.fall = null
    } else if (this.carried) {
      this.carried = false
      const tilt = Math.hypot(this.pitch, this.roll)
      const incoming = -(this.pitch * this.speedX + this.roll * this.speedZ) / max(tilt, 0.05)
      const duration = clamp(0.082 + 0.20 * Math.sqrt(tilt) - 0.018 * incoming, 0.082, 0.255)
      this.fall = {
        tilt, incoming, duration, age: 0, pitch: this.pitch, roll: this.roll, yaw: this.yaw,
        vx: this.speedX, vz: this.speedZ, lift: this.lift,
      }
    }
    const rate = hold ? 19 : 10
    const damping = (hold ? 1.55 : 1.98) * rate
    const prevX = this.speedX
    const prevZ = this.speedZ
    const { x: across, y: along } = this.forward
    let contact
    if (this.fall && dt) contact = this.setDown(dt)
    else {
      const n = Math.ceil(dt * 120)
      // The mass of water shifts the center of gravity toward the high crest.
      const { h: heights, ice } = this.water
      const mid = ice.n >> 1
      const loadX = hold ? 0.022 * (heights[mid * ice.n + ice.n - 1] - heights[mid * ice.n]) : 0
      const loadZ = hold ? 0.022 * (heights[ice.n * (ice.n - 1) + mid] - heights[mid]) : 0
      for (let i = 0; i < n; i++) {
        const h = dt / n
        this.speedX += ((y * along - x * across + loadZ - this.pitch) * rate ** 2 - this.speedX * damping) * h
        this.speedZ += ((-x * along - y * across - loadX - this.roll) * rate ** 2 - this.speedZ * damping) * h
        this.speedY += ((-x * 0.08 - this.yaw) * rate ** 2 - this.speedY * damping) * h
        this.pitch += this.speedX * h
        this.roll += this.speedZ * h
        this.yaw += this.speedY * h
        this.lift = burst ? this.lift + (0.009 - this.lift) * 12 * h : 0
      }
    }
    this.rotation.setFromEuler(new T.Euler(this.pitch, this.yaw, this.roll, 'ZXY'))
    this.localToRoom.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(this.rotation))
    const m = this.localToRoom.elements
    const inv = this.rotation.clone().invert()
    const base = cornerHeight(m)
    // The rounded cube is a 0.928 half-extent core plus a 0.072 radius.
    // Pin the lowest core corner to its initial position on the tabletop.
    const sx = -Math.sign(m[1]), sz = -Math.sign(m[7])
    const yaw = this.yaw
    this.center.set(
      0.928 * ((cos(yaw) - m[0]) * sx + m[3] + (sin(yaw) - m[6]) * sz),
      base + this.lift,
      0.928 * ((-sin(yaw) - m[2]) * sx + m[5] + (cos(yaw) - m[8]) * sz),
    )
    if (contact) this.onLand?.(contact)
    const cam = this.camera
    cam.position.copy(this.roomEye)
    this.coldLift += ((this.water.ice?.amount ?? 0) - this.coldLift) * (1 - exp(-dt * 3.4))
    cam.position.y += 0.18 * this.coldLift
    // The camera is anchored to the desk. A little headroom keeps it
    // stationary until a projected glass corner reaches the safe margin.
    const aim = new T.Vector3(0, mix(0.035, -0.057, this.portrait), 0)
    cam.position.add(aim)
    cam.up.set(0, 1, 0).applyQuaternion(inv)
    cam.position.sub(this.center).applyQuaternion(inv)
    cam.lookAt(aim.sub(this.center).applyQuaternion(inv))
    cam.updateMatrixWorld()

    // Allow portrait phones to keep a close resting view. At a steep tilt
    // back away only as far as the nearest projected corner demands.
    const stretch = cam.projectionMatrix.elements
    const corner = new T.Vector3()
    if (this.portrait > 0) {
      // A horizontal reframe equalizes the margins while the nearest glass
      // corner swings from one side to the other. The vertical lift stays.
      let left = 1,
        right = -1
      for (let i = 0; i < 8; i++) {
        corner.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).applyMatrix4(cam.matrixWorldInverse)
        const x = corner.x / -corner.z
        left = min(left, x)
        right = max(right, x)
      }
      cam.translateX(this.portrait * (left + right) * 0.493 * cam.position.length())
      cam.updateMatrixWorld()
    }
    let required = 0
    for (let i = 0; i < 8; i++) {
      corner.set(i & 1 ? 0.928 : -0.928, i & 2 ? 0.928 : -0.928, i & 4 ? 0.928 : -0.928)
        .applyMatrix4(cam.matrixWorldInverse)
      const extent = max((abs(corner.x) + 0.075) * stretch[0], (abs(corner.y) + 0.075) * stretch[5])
      required = max(required, corner.z + extent / ((0.94 + 0.026 * this.portrait) * cam.zoom))
    }
    this.pullBack = max(required, this.pullBack * exp(-dt * 4.7))
    if (this.pullBack > 0.0001) {
      cam.translateZ(this.pullBack)
      cam.updateMatrixWorld()
    }
    const ease = 1 - exp(-dt * (this.reduced ? 29 : 12))
    this.zoom += (this.zoomTarget - this.zoom) * ease
    this.pan.lerp(this.panTarget, ease)
    if (this.zoom < 1.0001 && this.zoomTarget === 1) {
      this.zoom = 1
      this.pan.set(0, 0)
    }
    if (this.close !== this.zoom > 1.32) {
      this.close = this.zoom > 1.32
      document.body.classList.toggle('inspecting', this.close)
    }
    cam.zoom = this.zoom
    cam.updateProjectionMatrix()
    this.projection.copy(this.pan).addScaledVector(this.frameOffset, max(0, 2 - this.zoom))
    cam.projectionMatrix.elements[8] = this.projection.x
    cam.projectionMatrix.elements[9] = this.projection.y
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert()
    const accel = dt ? 0.0038 / dt : 0
    // Angular acceleration excites the surface before the slower hydrostatic
    // response catches up. Limit extremes from interrupted gestures.
    this.push.set(
      clamp((this.speedZ - prevZ) * accel, -0.46, 0.46),
      clamp((prevX - this.speedX) * accel, -0.46, 0.46),
    )
    this.flickWait = max(0, this.flickWait - dt)
    const speed = Math.hypot(this.speedZ, this.speedX)
    if (drag && drag.dist > 4 && speed > 3.32 && !this.flickWait && this.water.ice?.amount === 0) {
      const side = (0.837 * this.speedZ) / speed
      const end = (-0.837 * this.speedX) / speed
      const power = min(1.31, speed * 0.175)
      this.water.splash(side, end, 2.38 * power)
      this.onDisturb?.(side, end, power)
      this.flickWait = 0.225
    }
    this.water.update(dt, time, -m[1] / m[4] + this.push.x, -m[7] / m[4] + this.push.y)
  }

  // A loaded edge accelerates toward the desk. Preserve the hand velocity
  // briefly, then dissipate all but a small fraction at the first contact.
  setDown(dt) {
    const f = this.fall
    f.age += dt
    const t = min(1, f.age / f.duration)
    const drop = 1 - t * t
    const carry = f.duration * t * (1 - t) ** 2
    const rebound = f.tilt > 0.34 && !this.reduced
    const r = clamp((f.age - f.duration) / 0.128, 0, 1)
    const tilt = drop - (rebound ? 0.033 * 4 * r * (1 - r) : 0)
    const pitch = f.pitch * tilt + f.vx * carry
    const roll = f.roll * tilt + f.vz * carry
    this.speedX = (pitch - this.pitch) / dt
    this.speedZ = (roll - this.roll) / dt
    this.speedY = 0
    this.pitch = pitch
    this.roll = roll
    this.yaw = f.yaw * drop
    this.lift = f.lift * drop
    let contact
    const output = f.age + this.contactLead
    if (!f.landed && output >= f.duration) {
      f.landed = true
      contact = { speed: 2 * f.tilt / f.duration, x: f.roll, lift: f.lift, rock: false }
    }
    if (rebound && !f.rock && output >= f.duration + 0.128) {
      f.rock = true
      contact = { speed: 0.132 * f.tilt / 0.128, x: -f.roll, lift: 0, rock: true }
    }
    if (t === 1 && (!rebound || r === 1)) {
      // The desk absorbs the remaining angular momentum. Letting it enter
      // the free spring would start a second, unintended bounce.
      this.speedX = this.speedZ = 0
      this.fall = null
    }
    return contact
  }

  tap(u, v) {
    const cam = this.camera
    const dir = new T.Vector3(u * 2 - 1, 1 - v * 2, 0).unproject(cam).sub(cam.position).normalize()
    const ray = new T.Ray(cam.position.clone(), dir)
    const point = ray.intersectBox(
      new T.Box3(new T.Vector3(-1, -1, -1), new T.Vector3(1, 1, 1)),
      new T.Vector3(),
    )
    if (!point) return
    // Match the flat-face refraction and cavity transform in compose.frag.
    // The thin outer bevel clamps to the nearest point in the water.
    const normal = new T.Vector3(
      Math.abs(point.x) > 0.99999 ? Math.sign(point.x) : 0,
      Math.abs(point.y) > 0.99999 ? Math.sign(point.y) : 0,
      Math.abs(point.z) > 0.99999 ? Math.sign(point.z) : 0,
    ).normalize()
    const cosine = -dir.dot(normal)
    const eta = 1 / 1.492
    const bend = eta * cosine - Math.sqrt(1 - eta * eta * (1 - cosine * cosine))
    dir.multiplyScalar(eta).addScaledVector(normal, bend)
    const stretch = new T.Vector3(INSIDE / 0.888, INSIDE / 0.832, INSIDE / 0.888)
    point.y -= 0.056
    point.multiply(stretch)
    dir.multiply(stretch).normalize()
    const inner = new T.Box3(new T.Vector3().setScalar(-INSIDE), new T.Vector3().setScalar(INSIDE))
    const entry = new T.Ray(point, dir).intersectBox(inner, new T.Vector3())
    if (entry) point.copy(entry)
    else inner.clampPoint(point, point)
    dir.subVectors(point, cam.position).normalize()
    const mark = this.ripples[this.nextRipple]
    this.nextRipple = (this.nextRipple + 1) % this.ripples.length
    const depth = point.y
    // Intersect the actual sloping surface seen through the lid. A side
    // tap below the waterline still sends its bubbles up that same wall.
    if (depth > this.water.height(point.x, point.z) && dir.y < -0.02) {
      let lo = 0, hi = (depth + INSIDE) / -dir.y
      for (let i = 0; i < 10; i++) {
        const t = (lo + hi) / 2
        const height = this.water.height(point.x + dir.x * t, point.z + dir.z * t)
        if (depth + dir.y * t > height) lo = t
        else hi = t
      }
      point.addScaledVector(dir, hi)
    }
    const x = clamp(point.x, -0.913, 0.913)
    const z = clamp(point.z, -0.913, 0.913)
    mark.set(x, point.y, z, 0)
    if (depth > 0.422 && this.water.ice.solidAt(x, z)) {
      mark.w = 10
      if (this.water.ice.crack(x, z)) {
        this.syncIce()
        this.water.splash(x, z, 3.8)
        this.water.impulse(x, z, 0.217, -3.44)
        this.onDisturb?.(x, z, 1.1)
      }
      return
    }
    this.onGesture?.('tap')
    this.water.impulse(x, z, 0.102, 4.52)
    this.onWaterTap?.(x, z, depth)
    this.onDisturb?.(x, z, 0.65, depth)
  }

  // Zoom around the point under the fingers, with a small framing margin.
  inspect(zoom, point = new T.Vector2(), anchor = null) {
    const next = clamp(zoom, 1, 2.12)
    const source = anchor ?? point.clone().add(this.panTarget).divideScalar(this.zoomTarget)
    this.panTarget.copy(source).multiplyScalar(next).sub(point)
    const maxX = (next - 1) * 0.84 * min(1, 1 / this.camera.aspect)
    const maxY = (next - 1) * 0.84 * min(1, this.camera.aspect)
    this.panTarget.x = clamp(this.panTarget.x, -maxX, maxX)
    this.panTarget.y = clamp(this.panTarget.y, -maxY, maxY)
    this.zoomTarget = next
  }

  shake() {
    this.onGesture?.('shake')
    this.inspect(1)
    this.water.ice.shatter()
    this.syncIce()
    this.shakeTime = 0
    this.water.throwSurge()
    this.water.splash(-0.68, 0.38, 3.9)
    this.onDisturb?.(-0.68, 0.38, 1.6)
  }

  syncIce() {
    const cold = this.water.ice.target
    const button = document.getElementById('freeze')
    button.setAttribute('aria-pressed', String(cold))
    button.dataset.caption = cold ? 'Thaw' : 'Freeze'
    document.body.classList.toggle('freezing', cold)
    document.getElementById('swell').dataset.caption = cold ? 'Break the ice' : 'Shake'
  }

  toggleIce() {
    this.onGesture?.('freeze')
    this.water.ice.toggle()
    this.syncIce()
  }

  toggleLight() {
    this.dark = !this.dark
    document.body.classList.toggle('night', this.dark)
    const button = document.getElementById('eclipse')
    button.setAttribute('aria-pressed', String(this.dark))
    button.dataset.caption = this.dark ? 'Daylight' : 'Moonlight'
    if (!this.reduced) this.water.impulse(-0.38, 0.13, 0.24, 1.7)
  }

  bind() {
    const c = this.canvas
    const contacts = new Map()
    let pinch = null
    const ndc = (x, y) => new T.Vector2((2 * x) / innerWidth - 1, 1 - (2 * y) / innerHeight)
    const measure = () => {
      const [a, b] = contacts.values()
      return { distance: max(1, a.distanceTo(b)), center: ndc((a.x + b.x) * 0.5, (a.y + b.y) * 0.5) }
    }
    c.addEventListener(
      'wheel',
      (e) => {
        if (!e.deltaY) return
        e.preventDefault()
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1
        this.inspect(
          this.zoomTarget * exp(-e.deltaY * unit * (e.ctrlKey ? 0.009 : 0.0018)),
          ndc(e.clientX, e.clientY),
        )
      },
      { passive: false },
    )
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || contacts.size > 1) return
      c.setPointerCapture(e.pointerId)
      contacts.set(e.pointerId, new T.Vector2(e.clientX, e.clientY))
      if (contacts.size === 2) {
        const { distance, center } = measure()
        pinch = {
          distance,
          zoom: this.zoomTarget,
          anchor: center.add(this.panTarget).divideScalar(this.zoomTarget),
        }
        this.drag = null
        return
      }
      this.drag = { id: e.pointerId, u: e.clientX, v: e.clientY, x: 0, y: 0, dist: 0 }
      this.shakeTime = 10
    })
    c.addEventListener('pointermove', (e) => {
      contacts.get(e.pointerId)?.set(e.clientX, e.clientY)
      if (pinch && contacts.size === 2) {
        const { distance, center } = measure()
        this.inspect((pinch.zoom * distance) / pinch.distance, center, pinch.anchor)
        return
      }
      const d = this.drag
      if (!d || d.id !== e.pointerId) return
      const x = e.clientX - d.u,
        y = e.clientY - d.v
      d.dist = max(d.dist, Math.hypot(x, y))
      if (d.dist > 16) this.onGesture?.('drag')
      d.x = (1.42 * x) / this.unit
      d.y = (1.42 * y) / this.unit
    })
    const release = (e) => {
      contacts.delete(e.pointerId)
      if (contacts.size < 2) pinch = null
      if (!this.drag || e.pointerId !== this.drag.id) return
      if (e.type === 'pointerup' && this.drag.dist < 6)
        this.tap(e.clientX / innerWidth, e.clientY / innerHeight)
      this.drag = null
    }
    c.addEventListener('pointerup', release)
    c.addEventListener('lostpointercapture', release)
    c.addEventListener('pointercancel', release)
    const bindButton = (id, act) => {
      document.getElementById(id).addEventListener('click', (event) => {
        act()
        // Pointer presses return keyboard shortcuts to the glass. Tab and
        // keyboard button activation preserve the native focus order.
        if (event.detail) c.focus({ preventScroll: true })
      })
    }
    bindButton('freeze', () => this.toggleIce())
    bindButton('eclipse', () => this.toggleLight())
    bindButton('swell', () => this.shake())
    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      if (e.code === 'KeyH' && !e.repeat) {
        c.focus({ preventScroll: true })
        document.body.classList.toggle('clean')
      }
      if (e.code === 'KeyF' && !e.repeat) this.toggleIce()
      if (e.code === 'KeyN' && !e.repeat) this.toggleLight()
      if (e.code === 'Equal' || e.code === 'NumpadAdd') this.inspect(this.zoomTarget * 1.22)
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') this.inspect(this.zoomTarget / 1.22)
      if (e.code === 'Escape' || e.code === 'Digit0') this.inspect(1)
      if (e.target instanceof HTMLButtonElement && e.code === 'Space') return
      if (e.code === 'Space') {
        e.preventDefault()
        if (!e.repeat) this.shake()
      } else if (e.code.startsWith('Arrow')) {
        e.preventDefault()
        this.onGesture?.('drag')
        this.keys.add(e.code)
      }
    })
    window.addEventListener('keyup', (e) => this.keys.delete(e.code))
    window.addEventListener('blur', () => {
      this.drag = pinch = null
      contacts.clear()
      this.keys.clear()
    })
  }
}
