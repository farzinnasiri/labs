import * as T from 'three'
import { windowLight } from './light.js'
import { halfFieldUploads } from './fields.js'
import { random, min, max } from './math.js'
import { iceCells, frostTexture, fractureTexture, FloeGeometry } from './floes.js'
import iceCode from './shaders/ice.glsl?raw'
import floeVert from './shaders/floe.vert?raw'
import floeFrag from './shaders/floe.frag?raw'
import { Plankton } from './plankton.js'
import planktonVert from './shaders/plankton.vert?raw'
import planktonFrag from './shaders/plankton.frag?raw'
import { Sediment } from './sediment.js'
import sandVert from './shaders/sediment.vert?raw'
import sandFrag from './shaders/sediment.frag?raw'
import { Bubbles } from './bubbles.js'
import bubblesVert from './shaders/bubbles.vert?raw'
import bubblesFrag from './shaders/bubbles.frag?raw'
import { Humpback } from './whale.js'
import whaleVert from './shaders/whale.vert?raw'
import whaleFrag from './shaders/whale.frag?raw'
import { Shoals } from './shoals.js'
import shoalsVert from './shaders/shoals.vert?raw'
import shoalsFrag from './shaders/shoals.frag?raw'
import { School } from './fish.js'
import fishFrag from './shaders/fish.glsl?raw'
import { makeReef } from './reef.js'
import common from './shaders/common.glsl?raw'
import waveVert from './shaders/wave.vert?raw'
import waveFrag from './shaders/wave.frag?raw'
import focusVert from './shaders/focus.vert?raw'
import focusFrag from './shaders/focus.frag?raw'
import reefVert from './shaders/reef.vert?raw'
import reefFrag from './shaders/reef.frag?raw'
import surface from './shaders/surface.glsl?raw'
import bloom from './shaders/bloom.frag?raw'
import finish from './shaders/finish.frag?raw'
import compose from './shaders/compose.frag?raw'
import room from './shaders/room.glsl?raw'

const screenVert = `
varying vec2 vUv;
void main(){
  vUv=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`

function target(size, depth = false, half = false) {
  const rt = new T.WebGLRenderTarget(size, size, {
    type: half ? T.HalfFloatType : T.UnsignedByteType,
    depthBuffer: depth,
    minFilter: T.LinearFilter,
    magFilter: T.LinearFilter,
  })
  if (depth && !half) rt.depthTexture = new T.DepthTexture(size, size)
  return rt
}

function noiseTexture() {
  const rng = random(1732)
  const d = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < d.length; i++) d[i] = rng(0, 256)
  const tex = new T.DataTexture(d, 256, 256)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.magFilter = T.LinearFilter
  tex.generateMipmaps = true
  tex.needsUpdate = true
  return tex
}

export class UnsupportedTarget extends Error {}

export class Engine {
  constructor(canvas, motion) {
    this.motion = motion
    const { camera, water } = motion
    const renderer = (this.renderer = new T.WebGLRenderer({
      canvas,
      alpha: false,
      antialias: false,
      powerPreference: 'high-performance',
    }))
    if (
      !renderer.extensions.has('EXT_color_buffer_float') &&
      !renderer.extensions.has('EXT_color_buffer_half_float')
    ) {
      renderer.dispose()
      throw new UnsupportedTarget(
        'This graphics device cannot render Ocean Cube’s water. Try another browser with hardware acceleration enabled.',
      )
    }
    renderer.setClearColor(0, 0)
    renderer.info.autoReset = false
    this.scene = new T.Scene()
    this.world = target(1, true)
    this.backdrop = target(1)
    this.wave = target(1, true, true)
    this.drift = target(1)
    this.dive = target(704, true)
    this.dive.texture.generateMipmaps = true
    this.dive.texture.minFilter = T.LinearMipmapLinearFilter
    this.inspection = new T.PerspectiveCamera()
    this.diveCam = new T.OrthographicCamera(-1.68, 1.68, 1.68, -1.68, 0.1, 7)
    this.diveCam.up.set(0, 0, -1)
    this.focus = target(896, false)
    this.focus.texture.generateMipmaps = true
    this.focus.texture.minFilter = T.LinearMipmapLinearFilter
    this.shadow = target(1024, true)
    this.shadow.texture.generateMipmaps = true
    this.shadow.texture.minFilter = T.LinearMipmapLinearFilter
    this.image = target(1, false, true)
    this.bloomTargets = Array.from({ length: 5 }, () => target(1))
    this.lightCam = new T.OrthographicCamera(-1.57, 1.57, 1.57, -1.57, 0.1, 7)
    this.sun = new T.Vector3()
    this.windowRay = new T.Vector3()
    this.submergedRay = new T.Vector3()
    const cells = iceCells()
    this.u = {
      uThermal: { value: new T.Vector4(0, 10, 0, 0) },
      uFrost: { value: frostTexture(cells) },
      uFracture: { value: fractureTexture() },
      uIceGrid: { value: water.ice.field },
      uReleased: { value: water.ice.releaseField },
      uCracks: { value: water.ice.cracks },
      uLight: { value: 1 },
      uShadows: { value: 1 },
      uBeams: { value: 1 },
      uSplashes: { value: 1 },
      uReflections: { value: 1 },
      uRainbow: { value: 1 },
      uTime: { value: 0 },
      uRimSamples: { value: 5 },
      uBeamSteps: { value: 14 },
      uRoomForward: { value: motion.forward },
      uRoomScale: { value: 1 },
      uWindow: { value: new T.Vector3() },
      uWindowRay: { value: this.windowRay },
      uNight: { value: 0 },
      uLume: { value: water.lume },
      uTaps: { value: motion.ripples },
      uImage: { value: this.image.texture },
      uBackdrop: { value: this.backdrop.texture },
      uGlow: { value: this.bloomTargets[2].texture },
      uHalo: { value: this.bloomTargets[4].texture },
      uEnergy: { value: 0 },
      uField: { value: water.texture },
      uWet: { value: water.wet },
      uNoise: { value: noiseTexture() },
      uFoci: { value: this.focus.texture },
      uWave: { value: this.wave.texture },
      uDrift: { value: this.drift.texture },
      uScene: { value: this.world.texture },
      uDepth: { value: this.world.depthTexture },
      uCasters: { value: this.shadow.texture },
      uShadow: { value: this.shadow.depthTexture },
      uDiveClip: { value: new T.Matrix4() },
      uDiveScene: { value: this.dive.texture },
      uDiveDepth: { value: this.dive.depthTexture },
      uLightClip: { value: new T.Matrix4() },
      uSun: { value: this.sun },
      uEye: { value: camera.position },
      uPan: { value: motion.projection },
      uFrame: { value: motion.localToRoom },
      uView: { value: new T.Matrix3() },
      uClip: { value: new T.Matrix4() },
      uCenter: { value: motion.center },
      uRange: { value: new T.Vector2(camera.near, camera.far) },
      uSize: { value: new T.Vector2() },
      uInteriorScale: { value: new T.Vector2() },
      uInteriorSize: { value: new T.Vector2() },
      uFov: { value: new T.Vector2() },
    }
    const make = (this.make = (vs, fs, extra = {}) =>
      new T.ShaderMaterial({
        uniforms: this.u,
        vertexShader: common + vs,
        fragmentShader: common + fs,
        side: T.DoubleSide,
        ...extra,
      }))
    this.focusMesh = new T.Mesh(
      new T.PlaneGeometry(1, 1, 206, 206),
      make(focusVert, focusFrag, {
        depthTest: false,
        depthWrite: false,
        blending: T.AdditiveBlending,
        transparent: true,
        forceSinglePass: true,
      }),
    )
    this.focusMesh.frustumCulled = false
    this.waveMesh = new T.Mesh(new T.PlaneGeometry(1, 1, 166, 166), make(waveVert, waveFrag))
    this.waveMesh.frustumCulled = false
    this.denseSurface = this.waveMesh.geometry
    this.floes = new T.Mesh(new FloeGeometry(cells), make(floeVert, floeFrag))
    this.floes.frustumCulled = false
    this.waveMesh.add(this.floes)
    const roomCode = compose.slice(0, compose.indexOf('// ROOM')) + room
    this.environment = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      make(
        screenVert,
        roomCode +
          `
      void main(){
        vec3 rd=normalize(uView*vec3((vUv*2.-1.+uPan)*uFov,-1.));
        gl_FragColor=vec4(desk(uEye,rd),1.);
      }`,
        { depthWrite: false, depthTest: false },
      ),
    )
    this.environment.frustumCulled = false
    this.pass = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      make(screenVert, compose.replace('// ROOM', room).replace('// SURFACE', iceCode + surface), {
        depthTest: false,
        depthWrite: false,
      }),
    )
    this.pass.frustumCulled = false
    this.bloom = this.bloomTargets.map((rt, i) => {
      const source = i === 0 ? this.image : this.bloomTargets[i - 1]
      const mat = make(screenVert, bloom, {
        uniforms: {
          uSource: { value: source.texture },
          uOffset: { value: new T.Vector2() },
          uNight: this.u.uNight,
        },
        defines: i === 0 ? { ISOLATE: 1 } : {},
        depthWrite: false,
        depthTest: false,
      })
      const mesh = new T.Mesh(this.pass.geometry, mat)
      mesh.frustumCulled = false
      return mesh
    })
    this.finish = new T.Mesh(
      this.pass.geometry,
      make(screenVert, finish, { depthWrite: false, depthTest: false }),
    )
    this.finish.frustumCulled = false
    this.reefSurfaces = makeReef()
    this.reef = new T.Mesh(this.reefSurfaces.full, make(reefVert, reefFrag))
    this.scene.add(this.reef)
    camera.layers.enable(1)
    this.shoals = new Shoals(this.scene, make(shoalsVert, shoalsFrag))
    this.whale = new Humpback(this.scene, make(whaleVert, whaleFrag), this.reefSurfaces.full)
    this.school = new School(
      this.scene,
      make(reefVert, reefFrag.replace('// PATTERNS', fishFrag), { defines: { FISH: 1 } }),
    )
    this.air = new T.Scene()
    const sedimentUniforms = { ...this.u }
    this.sediment = new Sediment(
      this.air,
      make(sandVert, sandFrag, {
        uniforms: sedimentUniforms,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        forceSinglePass: true,
      }),
    )
    if (!renderer.extensions.has('OES_texture_float_linear')) {
      this.packFields = halfFieldUploads([
        water.texture,
        water.wet,
        water.lume,
        water.ice.field,
        sedimentUniforms.uBed.value,
      ])
    }
    this.bubbles = new Bubbles(
      this.air,
      make(bubblesVert, bubblesFrag, {
        transparent: true,
        depthTest: false,
        depthWrite: false,
        forceSinglePass: true,
      }),
      make(waveVert, waveFrag, { defines: { SHEET: 1 } }),
    )
    this.waveMesh.add(this.bubbles.sheets)
    this.plankton = new Plankton(
      this.air,
      make(planktonVert, planktonFrag, {
        transparent: true,
        blending: T.AdditiveBlending,
        premultipliedAlpha: true,
        depthTest: false,
        depthWrite: false,
        forceSinglePass: true,
      }),
    )
    motion.onDisturb = (x, z, strength, depth) => {
      this.sediment.disturb(x, z, strength, depth)
      this.school.disturb(x, z, strength)
      this.shoals.disturb(x, z, strength)
      if (depth !== undefined && depth < water.height(x, z) - 0.1) {
        this.bubbles.plume(x, z, depth)
      } else if (this.u.uSplashes.value) this.bubbles.burst(x, z, strength, water)
    }
    // The light sees the same fin, tail and leaf deformation as the eye.
    // Depth is used by the reef and volume. The colour attachment carries
    // caster coverage for the softer, longer projection onto the table.
    this.lightCam.layers.enable(1)
    this.casters = [this.reef, this.whale.mesh, ...this.school.groups, this.shoals.mesh].map((mesh, i) => {
      const kind = i === 0 ? '1.,0.,0.' : i === 1 ? '0.,1.,0.' : '0.,0.,1.'
      const vertex = i === 1 ? whaleVert : mesh === this.shoals.mesh ? shoalsVert : reefVert
      return {
        mesh,
        surface: mesh.material,
        depth: make(vertex, `void main(){gl_FragColor=vec4(${kind},1.-gl_FragCoord.z);}`, {
          defines: i > 1 && vertex === reefVert ? { FISH: 1 } : {},
        }),
      }
    })
  }

  crop(sx, sy) {
    // Only the central square can contain the cube. Crop all three aligned
    // buffers, keeping identical pixel centers and the full camera projection.
    this.expanded = this.motion.zoom > 1.001
    const shift = this.motion.frameOffset
    const limit = (sx < sy ? 1.61 : 1.13) * Math.min(sx, sy)
    const cap = this.expanded ? Math.max(sx, sy) : Math.ceil(limit + shift.x * sx + shift.y * sy)
    const dx = Math.max(0, Math.floor((sx - cap) / 2)),
      dy = Math.max(0, Math.floor((sy - cap) / 2))
    const iw = sx - 2 * dx,
      ih = sy - 2 * dy
    for (const rt of [this.world, this.wave, this.drift]) {
      rt.setSize(iw, ih)
      rt.viewport.set(-dx, -dy, sx, sy)
    }
    this.u.uInteriorSize.value.set(iw, ih)
  }

  resize(w, h, ratio, quality = 1) {
    // When sustained misses reduce pixel load, also reduce fixed work.
    // Reuse both geometries on recovery instead of reuploading every tier.
    // Keep the rear window within a narrow phone view while the camera
    // moves around to face the larger front pane.
    const portrait = this.motion.portrait
    this.u.uRoomScale.value = 1 + 1.53 * portrait
    windowLight(this.motion.forward, this.u.uRoomScale.value, this.u.uWindow.value,
      this.windowRay, this.submergedRay)
    this.u.uBeamSteps.value = quality > 0.9 ? 18 : quality > 0.7 ? 10 : 6
    this.u.uRimSamples.value = quality > 0.9 ? 5 : quality > 0.7 ? 3 : 1
    if (quality < 0.85) {
      this.simpleSurface ??= new T.PlaneGeometry(1, 1, 111, 111)
      this.waveMesh.geometry = this.simpleSurface
    } else this.waveMesh.geometry = this.denseSurface
    const resolution = Math.max(0.56, quality)
    for (const [rt, size] of [
      [this.shadow, 1024],
      [this.focus, 896],
      [this.dive, 704],
    ]) {
      const dim = Math.round(size * resolution)
      rt.setSize(dim, dim)
    }
    const sx = Math.round(w * ratio),
      sy = Math.round(h * ratio)
    this.renderer.setSize(sx, sy, false)
    this.crop(sx, sy)
    this.image.setSize(sx, sy)
    this.backdrop.setSize(Math.ceil(0.58 * sx), Math.ceil(0.58 * sy))
    this.bloomTargets.forEach((rt, i) => {
      const factor = i < 3 ? 4 : 8
      rt.setSize(Math.ceil(sx / factor), Math.ceil(sy / factor))
      const spread = i === 0 ? 1 : i < 3 ? 3.5 : 12
      this.bloom[i].material.uniforms.uOffset.value.set(
        i === 0 || i % 2 ? spread / sx : 0,
        i % 2 ? 0 : spread / sy,
      )
    })
    this.u.uSize.value.set(sx, sy)
    this.ratio = ratio
  }

  update(dt, time) {
    this.whale.update(dt, time, this.motion)
    this.school.update(dt, time, this.motion, this.whale)
    this.shoals.update(dt, time, this.motion, this.whale)
    this.sediment.update(dt, time, this.motion)
    this.bubbles.update(dt, time, this.motion, this.u.uSplashes.value)
    this.plankton.update(dt, time, this.motion.night, this.school, this.whale)
  }

  draw(dt, time) {
    const r = this.renderer
    const { water, camera, rotation } = this.motion
    const u = this.u
    this.packFields?.()
    r.info.reset()
    if (this.expanded !== this.motion.zoom > 1.001) this.crop(u.uSize.value.x, u.uSize.value.y)
    const e = camera.projectionMatrix.elements
    u.uFov.value.set(1 / e[0], 1 / e[5])
    const ice = water.ice
    u.uThermal.value.set(ice.amount, ice.sinceBreak, ice.origin.x, ice.origin.y)
    // A draw with all shards culled in the vertex shader warms their
    // program on startup, rather than at the instant a user breaks the ice.
    this.floes.visible = time === 0 || ice.sinceBreak < 5.52
    if (ice.sinceBreak < 5.52) {
      const frame = this.motion.localToRoom.elements
      this.floes.geometry.update(water, frame[1], frame[7])
    }
    u.uTime.value = time
    u.uNight.value = this.motion.night
    u.uEnergy.value = water.energy
    u.uView.value.setFromMatrix4(camera.matrixWorld)
    u.uClip.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this.sun.copy(this.submergedRay).applyQuaternion(rotation.clone().invert())
    if (u.uShadows.value > 0) {
      this.lightCam.position.copy(this.sun).multiplyScalar(3.2)
      this.lightCam.lookAt(0, 0, 0)
      this.lightCam.updateMatrixWorld()
      u.uLightClip.value.multiplyMatrices(this.lightCam.projectionMatrix, this.lightCam.matrixWorldInverse)
      this.reef.geometry = this.reefSurfaces.proxy
      r.setRenderTarget(this.shadow)
      for (const c of this.casters) c.mesh.material = c.depth
      r.render(this.scene, this.lightCam)
      for (const c of this.casters) c.mesh.material = c.surface
    }
    r.setRenderTarget(this.focus)
    r.render(this.focusMesh, camera)
    // At close range the bevel refracts geometry beyond the screen.
    // Widen the three aligned passes without growing their render targets.
    let inside = camera
    const scale = u.uInteriorScale.value.copy(u.uSize.value).divide(u.uInteriorSize.value)
    if (this.expanded) {
      inside = this.inspection.copy(camera, false)
      const width = 1 - Math.min(0.19, (this.motion.zoom - 1) * 0.19)
      scale.multiplyScalar(width)
      const projection = inside.projectionMatrix.elements
      for (const i of [0, 5, 8, 9]) projection[i] *= width
      inside.projectionMatrixInverse.copy(inside.projectionMatrix).invert()
    }
    r.setRenderTarget(this.wave)
    r.render(this.waveMesh, inside)
    const center = new T.Vector3(0, 0.15, 0)
    const v = camera.position.clone().normalize().multiplyScalar(0.498)
    v.y = Math.sqrt(1 - v.x * v.x - v.z * v.z)
    this.diveCam.position.copy(center).addScaledVector(v, 3.8)
    this.diveCam.lookAt(center)
    this.diveCam.updateMatrixWorld()
    u.uDiveClip.value.multiplyMatrices(this.diveCam.projectionMatrix, this.diveCam.matrixWorldInverse)
    r.setRenderTarget(this.dive)
    r.render(this.scene, this.diveCam)
    this.reef.geometry = this.reefSurfaces.full
    r.setRenderTarget(this.world)
    r.render(this.scene, inside)
    r.setRenderTarget(this.drift)
    r.render(this.air, inside)
    r.setRenderTarget(this.backdrop)
    r.render(this.environment, camera)
    r.setRenderTarget(this.image)
    r.render(this.pass, camera)
    for (let i = 0; i < this.bloom.length; i++) {
      r.setRenderTarget(this.bloomTargets[i])
      r.render(this.bloom[i], camera)
    }
    r.setRenderTarget(null)
    r.render(this.finish, camera)
  }
}
