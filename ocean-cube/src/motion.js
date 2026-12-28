import * as T from 'three'
import { sin, cos, clamp, exp, max, min, abs, smooth, mix } from './math.js'

const contactAngles = new T.Euler(0, 0, 0, 'ZXY')
const contactMatrix = new T.Matrix4()
const contactBasis = new T.Matrix3()
const cornerHeight = (m) => (abs(m[1]) + abs(m[4]) + abs(m[7]) - 1) * 0.985

// The camera stays in the room. Transform it into the cube to render the
// interior in local coordinates; invert again to sample the stationary studio.
export class Motion {
  constructor(canvas, water) {
    this.water = water
    this.canvas = canvas
    this.pullBack = 0
    this.zoom = this.zoomTarget = 1
    this.pan = new T.Vector2()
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
    this.drift = new T.Vector2()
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

  resize(w, h) {
    const aspect = w / h
    this.camera.aspect = aspect
    // A taller, more frontal portrait composition buys the water depth
    // without losing the corners or distorting the geometry of the cube.
    const f = (this.portrait = smooth(1.01, 0.57, aspect))
    this.roomEye.set(mix(3.35, 0.675, f), mix(2.64, 3.61, f), mix(6.8, 7.08, f))
    this.forward.set(this.roomEye.x, this.roomEye.z).normalize()
    const frame = max(1.705, mix(1.62, 1.13, f) / aspect)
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
    const fingerX = drag ? drag.x : 0
    const fingerY = drag ? drag.y : 0
    let x = fingerX + 0.19 * (keys.has('ArrowRight') - keys.has('ArrowLeft'))
    let y = fingerY + 0.19 * (keys.has('ArrowDown') - keys.has('ArrowUp'))
    const previousShake = this.shakeTime
    this.shakeTime += dt
    const t = this.shakeTime
    const burst = t < 1.15 ? Math.min(1, (1.15 - t) * 2.35) : 0
    if (burst) {
      x += burst * 0.63 * sin(13.5 * t)
      y += burst * 0.32 * sin(9.8 * t)
      for (const [at, side, z] of [
        [0.19, 0.76, 0.44],
        [0.43, -0.75, -0.53],
        [0.68, 0.74, -0.08],
        [0.91, -0.77, 0.57],
      ]) {
        if (previousShake < at && t >= at) {
          this.water.impulse(side, z, 0.239, -3.38)
          this.water.splash(side, z, 3.8)
          this.onDisturb?.(side, z, 0.93)
        }
      }
    }
    const len = Math.hypot(x, y)
    if (len > 0.51) {
      x *= 0.51 / len
      y *= 0.51 / len
    }
    const hold = !!(drag && drag.dist > 4) || !!burst || !!keys.size
    if (hold) {
      // The tap recogniser tolerates a little fingertip travel. Only a
      // deliberate lift arms a landing, and a new grip catches a rocking cube.
      this.carried = drag?.dist >= 6 || !!burst || !!keys.size
      this.fall = null
    } else if (this.carried) {
      this.carried = false
      const tilt = Math.hypot(this.pitch, this.roll)
      const incoming = -(this.pitch * this.speedX + this.roll * this.speedZ) / max(tilt, 0.05)
      this.fall = { lift: this.lift, tilt, incoming, speed: 0, rock: false }
    }
    const rate = hold ? 19 : 10
    const damping = (hold ? 1.55 : 0.86) * rate
    const prevX = this.speedX
    const prevZ = this.speedZ
    const { x: across, y: along } = this.forward
    const azimuth = this.reduced ? 0 : 0.034 * sin(0.3 * time)
    const n = Math.ceil(dt * 120)
    for (let i = 0; i < n; i++) {
      const h = dt / n
      this.speedX += ((y * along - x * across - this.pitch) * rate ** 2 - this.speedX * damping) * h
      this.speedZ += ((-x * along - y * across - this.roll) * rate ** 2 - this.speedZ * damping) * h
      this.speedY += ((-x * 0.5 - this.yaw) * rate ** 2 - this.speedY * damping) * h
      this.pitch += this.speedX * h
      this.roll += this.speedZ * h
      this.yaw += this.speedY * h
      this.lift += ((hold ? 0.113 : 0) - this.lift) * 12 * h
    }
    if (this.fall && dt) this.checkLanding(azimuth, dt)
    this.rotation.setFromEuler(new T.Euler(this.pitch, this.yaw + azimuth, this.roll, 'ZXY'))
    this.localToRoom.setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(this.rotation))
    const m = this.localToRoom.elements
    const inv = this.rotation.clone().invert()
    const base = cornerHeight(m)
    this.drift.lerp(new T.Vector2(x * 0.34, y * 0.26), 1 - exp(-dt * (hold ? 11 : 8)))
    this.center.set(
      this.drift.x * along + this.drift.y * across,
      base + this.lift,
      -this.drift.x * across + this.drift.y * along,
    )
    const cam = this.camera
    cam.position.copy(this.roomEye)
    this.coldLift += ((this.water.ice?.amount ?? 0) - this.coldLift) * (1 - exp(-dt * 3.4))
    cam.position.y += 0.68 * this.coldLift
    const aim = new T.Vector3(0, this.center.y * 0.78 - 0.137, 0)
    cam.position.multiplyScalar(1 + 0.21 * base + 0.23 * this.lift)
    cam.position.y += aim.y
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
      corner.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).applyMatrix4(cam.matrixWorldInverse)
      const extent = max(abs(corner.x) * stretch[0], abs(corner.y) * stretch[5])
      required = max(required, corner.z + extent / ((0.94 + 0.026 * this.portrait) * cam.zoom))
    }
    this.pullBack = max(required, this.pullBack * exp(-dt * 6.8))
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
    cam.projectionMatrix.elements[8] = this.pan.x
    cam.projectionMatrix.elements[9] = this.pan.y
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

  // Follow the same bottom corners as the renderer, just far enough
  // ahead for the attack to reach the output. Looking at tilt alone can
  // mistake a mid-air direction change for a landing on diagonal flicks.
  checkLanding(azimuth, dt) {
    const fall = this.fall
    let { pitch, roll, yaw, speedX, speedZ, speedY, lift } = this
    // One extra frame lets us confirm that the previous pose was a minimum.
    const lead = this.contactLead + dt
    const n = Math.ceil(lead * 120)
    for (let i = 0; i < n; i++) {
      const h = lead / n
      speedX -= (100 * pitch + 8.6 * speedX) * h
      speedZ -= (100 * roll + 8.6 * speedZ) * h
      speedY -= (100 * yaw + 8.6 * speedY) * h
      pitch += speedX * h
      roll += speedZ * h
      yaw += speedY * h
      lift -= 12 * lift * h
    }
    const tilt = Math.hypot(pitch, roll)
    const closing = -(pitch * speedX + roll * speedZ) / max(tilt, 1e-6)
    fall.tilt = max(fall.tilt, tilt)
    if (closing > fall.speed) {
      fall.speed = closing
      fall.x = -speedZ
      fall.z = speedX
    }
    contactAngles.set(pitch, yaw + azimuth, roll)
    contactBasis.setFromMatrix4(contactMatrix.makeRotationFromEuler(contactAngles))
    const height = lift + cornerHeight(contactBasis.elements)
    const turned = fall.descending && height >= fall.height && fall.height < (fall.rock ? 0.045 : 0.095)
    fall.descending = height < fall.height
    fall.height = height
    const level = tilt < 0.002 && lift < 0.009 && fall.speed < 0.085
    if (lift > 0.035 || !(turned || level)) return
    if (!fall.rock || fall.speed > 0.08) this.onLand?.(fall)
    // Only the first rebound of a steep swing can lift the far edge
    // appreciably. Let it rise before looking for a second approach.
    this.fall = !fall.rock && fall.speed > 1.65 ? { lift: 0, tilt: 0, speed: 0, rock: true } : null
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
    const mark = this.ripples[this.nextRipple]
    mark.set(point.x, point.y, point.z, 0)
    this.nextRipple = (this.nextRipple + 1) % this.ripples.length
    const depth = point.y
    if (depth > 0.57 && dir.y < -0.02) {
      point.addScaledVector(dir, (0.57 - depth) / dir.y)
    }
    const x = clamp(point.x, -0.859, 0.859)
    const z = clamp(point.z, -0.859, 0.859)
    if (depth > 0.422 && this.water.ice.solidAt(x, z)) {
      mark.w = 10
      document.getElementById('hint').classList.remove('breaking')
      if (this.water.ice.crack(x, z)) {
        this.syncIce()
        this.water.splash(x, z, 3.8)
        this.water.impulse(x, z, 0.217, -3.44)
        this.onDisturb?.(x, z, 1.1)
      }
      return
    }
    this.water.impulse(x, z, 0.14, 4.45)
    this.onWaterTap?.(x, z, depth)
    this.onDisturb?.(x, z, 1.04, depth)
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
    this.reveal()
  }

  shake() {
    this.inspect(1)
    this.water.ice.shatter()
    this.syncIce()
    this.shakeTime = 0
    this.water.impulse(-0.68, 0.38, 0.32, 2.8)
    this.water.splash(-0.68, 0.38, 3.9)
    this.onDisturb?.(-0.68, 0.38, 1.6)
  }

  syncIce() {
    const cold = this.water.ice.target
    const button = document.getElementById('freeze')
    button.setAttribute('aria-pressed', String(cold))
    button.dataset.caption = cold ? 'Thaw' : 'Freeze'
    document.body.classList.toggle('freezing', cold)
    const hint = document.getElementById('hint')
    hint.classList.toggle('breaking', cold)
    hint.textContent = cold ? 'Tap the ice to crack it' : ''
    document.getElementById('swell').dataset.caption = cold ? 'Break the ice' : 'Shake'
  }

  toggleIce() {
    this.water.ice.toggle()
    this.syncIce()
    this.reveal()
  }

  toggleLight() {
    this.dark = !this.dark
    document.body.classList.toggle('night', this.dark)
    const button = document.getElementById('eclipse')
    button.setAttribute('aria-pressed', String(this.dark))
    button.dataset.caption = this.dark ? 'Daylight' : 'Moonlight'
    if (!this.reduced) this.water.impulse(-0.38, 0.13, 0.24, 1.7)
  }

  reveal() {
    document.getElementById('hint').classList.add('used')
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
      this.reveal()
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
      if (e.altKey || e.ctrlKey || e.metaKey) return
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
        this.reveal()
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
