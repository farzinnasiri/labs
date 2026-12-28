import * as T from 'three'
import { Batch, V } from './geometry.js'
import { TAU, sin, cos, clamp, random, exp, sqrt, min } from './math.js'

// The small fish are only a few pixels long in the wide shot. Elliptical
// sections and a forked, fluttering tail still read as a fish at full zoom.
function sardine() {
  const b = new Batch()
  const profile = [
    [-0.324, 0.022, 0.013],
    [-0.103, 0.084, 0.042],
    [0.132, 0.102, 0.056],
    [0.294, 0.082, 0.046],
    [0.464, 0.008, 0.003],
  ]
  const silver = [1, 1, 1]
  b.rings(4, 6, (t, a, i) => {
    const [x, h, w] = profile[i]
    b.point(V(x, h * cos(a), w * sin(a)), silver)
  })
  for (const s of [-1, 1]) {
    const a = b.point(V(-0.25, 0.017 * s, 0), silver, 1)
    b.point(V(-0.536, 0.142 * s, 0), silver, 1)
    b.point(V(-0.378, 0, 0), silver, 1)
    b.point(V(-0.301, -0.016 * s, 0), silver, 1)
    b.quad(a, a + 1, a + 2, a + 3)
  }
  return b.geometry()
}

const up = V(0, 1, 0),
  across = V(),
  above = V(),
  a = V(),
  b = V(),
  mat = new T.Matrix4(),
  scale = V()

export class Shoals {
  constructor(scene, material) {
    const rng = random(53746)
    const counts = [119, 94, 105]
    const total = counts.reduce((sum, n) => sum + n, 0)
    const geo = sardine()
    this.mesh = new T.InstancedMesh(geo, material, total)
    this.mesh.frustumCulled = false
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    // Keep silhouettes below the texel footprint out of the depth and
    // top-down passes. All 318 fish are a single draw in the color pass.
    this.mesh.layers.set(1)
    scene.add(this.mesh)
    this.fish = []
    this.time = 0
    const seeds = new T.InstancedBufferAttribute(new Float32Array(total * 3), 3)
    geo.setAttribute('aSeed', seeds)
    for (const [group, count] of counts.entries()) {
      for (let j = 0; j < count; j++) {
        // Layered phyllotaxis keeps the section full at the bend. The
        // school rounds a turn from head to tail, like a wave of mirrors.
        const along = 2 * ((j + 0.5) / count) - 1
        const thick = sqrt(1 - along * along)
        const r = sqrt(rng(0.02, 1)) * thick
        const az = j * 2.39996 + rng(-0.1, 0.1)
        const f = {
          group,
          along,
          offset: r * cos(az),
          height: r * sin(az),
          phase: rng(0, TAU),
          length: rng(0.032, 0.055) * [1.04, 0.89, 0.73][group],
          pos: V(),
          dir: V(),
          kick: V(),
        }
        seeds.setXYZ(this.fish.length, group, f.phase, rng(0.64, 1.08))
        this.aim(f, f.pos, 0)
        this.aim(f, a, 0.02)
        f.dir.subVectors(a, f.pos).normalize()
        this.fish.push(f)
      }
    }
  }

  aim(f, target, t) {
    const { group, along, offset, height, phase } = f
    const jitter = 0.016 * sin(t * 1.35 + phase)
    if (group === 0) {
      const k = 0.48 * t - 1.1 + 0.755 * along
      const x = 0.638 * sin(k) + offset * 0.088
      const arc = 0.121 * sin(k * 2.11 + 0.54)
      const y = -0.202 + arc + 0.097 * height + jitter
      const z = 0.466 + 0.207 * cos(k) + offset * 0.132 + 0.027 * cos(k * 4)
      target.set(x, y, z)
    } else if (group === 1) {
      const k = 0.396 * t - 0.994 + 0.815 * along
      target.set(
        -0.633 * sin(k) + 0.122 * offset,
        0.136 + 0.104 * height + 0.093 * cos(k * 2.5) + jitter,
        -0.164 + 0.337 * cos(k) + 0.144 * offset,
      )
    } else {
      const k = 0.546 * t + 3.01 + 0.748 * along
      target.set(
        0.647 * sin(k) + 0.086 * offset,
        -0.035 + 0.107 * height + 0.107 * sin(1.7 * k) + jitter,
        -0.229 + 0.31 * cos(k) + 0.102 * offset,
      )
    }
  }

  disturb(x, z, strength) {
    for (const f of this.fish) {
      const dx = f.pos.x - x,
        dz = f.pos.z - z
      const d = Math.hypot(dx, dz)
      const weight = strength * exp(-d * 1.89)
      f.kick.x += weight * ((2.08 * dx) / (d + 0.05) + 0.71 * sin(f.phase))
      f.kick.z += weight * ((2.08 * dz) / (d + 0.05) + 0.71 * cos(f.phase))
      f.kick.y += weight * (0.88 * f.height - 0.75)
    }
  }

  update(dt, t, { water, speedZ, speedX, roll }, whale) {
    this.time += dt * (1 + min(1.23, water.energy * 2.15))
    const turn = 1 - exp(-dt * 9.2),
      decay = exp(-dt * 3.1)
    const forward = 1 - exp(-dt * 7.4)
    for (let i = 0; i < this.fish.length; i++) {
      const f = this.fish[i]
      const { pos: p, dir: d, kick, phase } = f
      this.aim(f, a, this.time)
      a.x += 0.028 * speedZ
      a.z -= 0.028 * speedX
      whale.avoid(a, 0.043)
      const surface = water.height(p.x, p.z) - 0.046
      a.y = min(a.y, surface)
      b.subVectors(a, p).multiplyScalar(forward).addScaledVector(kick, dt)
      p.add(b)
      p.x = clamp(p.x, -0.913, 0.913)
      p.z = clamp(p.z, -0.913, 0.913)
      p.y = clamp(p.y, -0.517, surface)
      kick.multiplyScalar(decay)
      if (b.lengthSq() > 1e-8) {
        const lift = 0.56 * sqrt(b.x * b.x + b.z * b.z)
        b.y = clamp(b.y, -lift, lift)
        d.lerp(b.normalize(), turn).normalize()
      }
      across.crossVectors(d, up).normalize()
      above.crossVectors(across, d)
      const bank =
        0.18 * sin(this.time * 2.04 + phase * 0.39) +
        0.32 * sin(f.along * 2.59 - this.time * 2.59) +
        0.41 * roll
      a.copy(above).multiplyScalar(cos(bank)).addScaledVector(across, sin(bank))
      b.crossVectors(d, a)
      mat.makeBasis(d, a, b).scale(scale.setScalar(f.length)).setPosition(p)
      this.mesh.setMatrixAt(i, mat)
    }
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
