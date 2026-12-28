import * as T from 'three'
import { random, sin, cos, TAU, exp } from './math.js'

// Cold-water light: drifting seeds, surface specks and a short wake of motes
// released from the humpback’s flukes and two small fish. The shader handles flow and light.
const free = 1470
const surface = 1670
const trail = 512
const total = free + surface + trail
const rng = random(84218)

export class Plankton {
  constructor(scene, material) {
    this.p = new Float32Array(3 * total)
    this.a = new Float32Array(4 * total)
    this.head = 0
    this.debt = 0
    for (let i = 0; i < total; i++) {
      const j = i * 4
      this.p[i * 3] = rng(-0.91, 0.91)
      this.p[i * 3 + 1] = rng(-0.68, 0.54)
      this.p[i * 3 + 2] = rng(-0.91, 0.91)
      this.a[j] = i < free ? 0 : i < free + surface ? 1 : 2
      this.a[j + 1] = rng(0, TAU)
      this.a[j + 2] = rng()
      this.a[j + 3] = -10
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage))
    geo.setAttribute('aSeed', new T.BufferAttribute(this.a, 4).setUsage(T.DynamicDrawUsage))
    this.mesh = new T.Points(geo, material)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 10
    scene.add(this.mesh)
  }

  update(dt, t, night, school, whale) {
    this.mesh.visible = night > 0.001
    if (!this.mesh.visible) return
    this.debt += dt * 41
    while (this.debt >= 1) {
      this.debt--
      for (let j = 0; j < 5; j++) {
        const f = school.animals[j]
        const i = free + surface + this.head
        this.head = (this.head + 1) % trail
        const reach = f.length * 0.388
        this.p[i * 3] = f.pos.x - f.dir.x * reach + rng(-0.012, 0.012)
        this.p[i * 3 + 1] = f.pos.y - f.dir.y * reach + rng(-0.024, 0.024)
        this.p[i * 3 + 2] = f.pos.z - f.dir.z * reach + rng(-0.019, 0.019)
        if (j < 3) {
          const drift = rng(-0.111, 0.111)
          this.p[i * 3] = whale.tail.x + whale.side.x * drift + rng(-0.023, 0.022)
          this.p[i * 3 + 1] = whale.tail.y + rng(-0.015, 0.018)
          this.p[i * 3 + 2] = whale.tail.z + whale.side.z * drift + rng(-0.021, 0.021)
        }
        this.a[i * 4 + 3] = t
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true
    this.mesh.geometry.attributes.aSeed.needsUpdate = true
  }
}
