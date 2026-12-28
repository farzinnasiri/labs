import { clamp, randomSource, smooth } from './math.js'

// All distances are in the local coordinates of the skin material, +Y down.
// Columns locate the margin of each lid, their line of contact and the fold.
// The lacrimal caruncle on the left stays exposed through most of a blink.
const sections = [
  //   x  upper lower  shut fold
  [    0,  575,  575,  575, 405],
  [  200,  575,  575,  575, 386],
  [  260,  569,  569,  569, 351],
  [  283,  557,  589,  585, 330],
  [  310,  539,  633,  601, 310],
  [  344,  517,  661,  613, 286],
  [  370,  494,  662,  618, 268],
  [  400,  471,  663,  622, 251],
  [  440,  446,  665,  627, 235],
  [  475,  423,  671,  632, 221],
  [  511,  404,  678,  636, 207],
  [  550,  384,  686,  642, 194],
  [  600,  362,  696,  651, 180],
  [  645,  347,  702,  658, 174],
  [  685,  337,  710,  664, 170],
  [  730,  331,  714,  670, 167],
  [  764,  329,  716,  672, 166],
  [  801,  329,  715,  672, 166],
  [  840,  332,  712,  670, 168],
  [  880,  338,  707,  664, 170],
  [  920,  346,  699,  656, 174],
  [  960,  361,  689,  646, 180],
  [ 1000,  378,  675,  636, 188],
  [ 1040,  398,  659,  625, 199],
  [ 1080,  424,  640,  610, 210],
  [ 1118,  444,  619,  592, 222],
  [ 1155,  466,  590,  570, 241],
  [ 1185,  491,  562,  549, 260],
  [ 1210,  510,  536,  529, 278],
  [ 1234,  519,  519,  519, 294],
  [ 1390,  527,  527,  527, 340],
  [ 1536,  530,  530,  530, 368],
]

export function lidTable() {
  const out = new Float32Array(1537 * 4)
  for (let i = 0; i + 1 < sections.length; i++) {
    const a = sections[Math.max(0, i - 1)], b = sections[i]
    const c = sections[i + 1], d = sections[Math.min(i + 2, sections.length - 1)]
    const width = c[0] - b[0]
    for (let x = b[0]; x <= c[0]; x++) {
      const t = (x - b[0]) / width
      for (let k = 1; k < 5; k++) {
        const m0 = width * (c[k] - a[k]) / (c[0] - a[0])
        const m1 = width * (d[k] - b[k]) / (d[0] - b[0])
        const y = b[k] + t * (m0 + t * (3 * (c[k] - b[k]) - 2 * m0 - m1 +
          t * (2 * (b[k] - c[k]) + m0 + m1)))
        out[x * 4 + k - 1] = y
      }
      const j = x * 4
      if (x < 260 || x > 1234) out[j + 1] = out[j + 2] = out[j]
      out[j + 2] = clamp(out[j + 2], out[j], out[j + 1])
    }
  }
  return out
}

const columns = 256
const spacing = 1536 / columns

// Bound the optical pass with the same samples as the skin, so expensive
// cornea rays are only evaluated inside the current palpebral opening.
export function aperture() {
  const vertices = [], indices = []
  for (let x = spacing*42; x <= spacing*207; x += spacing) {
    const n = vertices.length / 2
    vertices.push(x, 0, x, 1)
    if (n) indices.push(n-2,n-1,n,n,n-1,n+1)
  }
  return { vertices, indices, sizes: [2] }
}

// The two half shells share their angular guide but roll independently.
// Sampling is dense near each wet margin where curvature changes fastest.
export function tissue() {
  const vertices = [], indices = []
  const nx = columns, ny = 24
  for (const side of [-1, 1]) {
    const offset = vertices.length / 3
    for (let j = 0; j <= ny; j++) {
      const t = j / ny
      for (let i = 0; i <= nx; i++) {
        vertices.push(i * 1536 / nx, t * (.19 + .81 * t), side)
        if (!i || !j) continue
        const n = offset + j * (nx + 1) + i
        indices.push(n - nx - 2, n - 1, n, n, n - nx - 1, n - nx - 2)
      }
    }
  }
  return { vertices, indices, sizes: [3] }
}

// Clumps, not evenly spaced bristles. Individual strips pivot toward the
// viewer as the tarsal plate rolls, then down when the lids meet.
export function lashes() {
  const random = randomSource(814)
  const vertices = [], indices = [], roots = []
  const steps = 15
  for (let k = 0; k < 82; k++) {
    const root = 290 + 928 * (k + random()) / 82
    const u = (root - 290) / 928
    const span = Math.sin(Math.PI * u) ** .42
    const length = (52 + 133 * span) * (.68 + .52 * random())
    const swing = (u - .375) * 1.51 + (random() - .5) * .37
    const curl = .6 + .38 * random()
    const count = 3 + Math.floor(random() * 3)
    for (let l = 0; l < count; l++) {
      const offset = vertices.length / 8
      const x = root + random() * 16 - 8
      // The lash line thins into fine short hairs before the tear duct.
      // Keep that taper on the strands, their reflections and shadows.
      const taper = smooth(286,408,x) * (1.-.94*smooth(1102,1222,x))
      const len = length * (l === 0 ? .15 + random() * .39 : .72 + random() * .39) * (.58+.42*taper)
      const dx = swing + (random() - .5) * .35
      const width = (.60 + random() * 1.05)*(.067+.933*taper)
      const phase = random()
      const curvature = curl + (random() - .5) * .36
      roots.push({x,len,dx,width,phase,curvature})
      for (let j = 0; j <= steps; j++) {
        for (const side of [-1, 1]) {
          vertices.push(x, j / steps, side, phase, len, dx, width, curvature)
        }
        if (!j) continue
        const n = offset + 2 * j
        indices.push(n - 2, n - 1, n, n, n - 1, n + 1)
      }
    }
  }
  return { vertices, indices, sizes: [4, 4], roots }
}
