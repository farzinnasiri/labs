import { randomSource } from './math.js'

function drawing(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { alpha: false })
  ctx.lineCap = 'round'
  return ctx
}

// Vessel angles are laid out in longitude/latitude. Branches taper both
// in diameter and contrast as they approach the avascular cornea.
export function vessels() {
  const ctx = drawing(1800, 1000)
  const random = randomSource(21)
  function twig(x, y, theta, reach, width, order, isolated = true) {
    const n = Math.ceil(reach / 7)
    const points = [x, y]
    let angle = theta
    for (let i = 0; i < n; i++) {
      angle += (random() - .5) * .85 + (theta - angle) * .28
      const step = reach / n * (.53 + .85 * random())
      x += Math.cos(angle) * step
      y += Math.sin(angle) * step
      points.push(x + (random() - .5) * 2.5, y + (random() - .5) * 2.5)
      if (order && i > 0 && i < n * .85 && random() < 3.2 / n) {
        const newAngle = angle + (random() < .5 ? 1 : -1) * (.41 + .89 * random())
        twig(x, y, newAngle, reach * (.16 + .31 * random()), width * .54, order - 1, false)
      }
    }
    const alpha = (.27 + .57 * random()) * Math.min(1, width * .75)
    for (const [spread, opacity] of [[4.2, .14], [1.73, .37], [.87, .85]]) {
      const grad = ctx.createLinearGradient(points[0], points[1], x, y)
      // A trunk coming through the deeper sclera is faint at its root.
      // Daughter vessels instead start at full opacity at their junction.
      const tone = amount => 'rgba(255,255,255,' + alpha * opacity * amount + ')'
      grad.addColorStop(0, tone(isolated ? 0 : 1))
      if (isolated) grad.addColorStop(reach<115 ? .32 : .17, tone(.97))
      grad.addColorStop(.68, tone(.82))
      grad.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.strokeStyle = grad
      ctx.lineWidth = Math.max(.39, width * spread)
      ctx.beginPath()
      ctx.moveTo(points[0], points[1])
      for (let i = 2; i < points.length - 2; i += 2) {
        ctx.quadraticCurveTo(points[i], points[i+1], (points[i] + points[i+2]) / 2,
          (points[i+1] + points[i+3]) / 2)
      }
      ctx.stroke()
    }
  }

  ctx.translate(900, 500)
  for (const side of [-1, 1]) {
    ctx.save()
    ctx.scale(side, 1)
    for (let k = 0; k < 64; k++) {
      const y = random() * 720 - 360
      const x = 440 + 290 * random()
      const a = Math.PI + y * .0009 + (random() - .5) * 1.16
      const r = x - 182 - 155 * random()
      twig(x, y, a, r, k < 25 ? .95 + 1.26 * random() : .44 + random() * .66, 2)
    }
    // Short, fine tangential branches skirt the limbus instead of simply
    // ending all the radial vessels in a perfectly white ring.
    for (let k=0;k<88;k++) {
      const t = (random()-.5)*2.65
      const r = 263+151*random()
      const a = t + (random()<.5 ? -1 : 1)*(.65 + random()) + 3.14
      twig(r*Math.cos(t), r*Math.sin(t),a,21+86*random(),.59+.54*random(),1)
    }
    ctx.restore()
  }
  return ctx.canvas
}

// A small exterior scene, created once. Its projection and occlusion by
// lashes are evaluated in reflection space every frame.
export function windowLight() {
  const ctx = drawing(640, 560)
  const random = randomSource(1300)
  const sky = ctx.createLinearGradient(0, 0, 0, 560)
  sky.addColorStop(0, '#7898bf')
  sky.addColorStop(.38, '#b8dbf5')
  sky.addColorStop(.85, '#fdf9e7')
  sky.addColorStop(1, '#ffe2b2')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, 640, 560)

  function limb(x, y, a, length, depth) {
    const u = x + Math.cos(a) * length, v = y + Math.sin(a) * length
    ctx.strokeStyle = 'rgba(13,25,27,.82)'
    ctx.lineWidth = .4 + depth ** 1.38 * .6
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.quadraticCurveTo((x + u) * .5 + (random() - .5) * 25, (y + v) * .5, u, v)
    ctx.stroke()
    if (depth > 0) {
      for (const sign of [-1, 1]) {
        limb(u, v, a + sign * (.09 + .65 * random()), length * (.5 + .32 * random()), depth - 1)
      }
    } else {
      for (let k = 0; k < 8; k++) {
        ctx.fillStyle = 'rgba(9,24,17,' + (.18 + .73 * random()) + ')'
        ctx.beginPath()
        ctx.ellipse(u + random() * 32 - 16, v + random() * 32 - 16,
          2 + random() * 9, 2 + random() * 4, random() * 3, 0, 6.29)
        ctx.fill()
      }
    }
  }
  limb(-55, 590, -1.08, 162, 7)
  limb(701, 508, -2.02, 151, 6)
  limb(132, 661, -1.27, 119, 5)
  ctx.fillStyle = '#28333b'
  ctx.fillRect(0, 520, 640, 42)
  for (let i = 0; i < 80; i++) {
    const x = random() * 640, height = random() ** 3 * 73
    ctx.fillRect(x, 530 - height, 11 + 70 * random(), 45 + height)
  }
  ctx.fillStyle = '#091116'
  for (const [x, w] of [[-5, 23], [165, 13], [415, 28], [613, 29]]) {
    ctx.fillRect(x, 0, w, 560)
    ctx.fillRect(x - 7, 0, 3, 560)
  }
  ctx.fillRect(0, 395, 640, 24)
  ctx.fillRect(0, 386, 640, 4)
  ctx.fillRect(0, 0, 640, 16)
  ctx.fillRect(0, 537, 640, 29)
  return ctx.canvas
}

export function grain() {
  const random = randomSource(618)
  const data = new Uint8Array(256 * 256 * 4)
  for (let i = 0; i < data.length; i++) data[i] = random() * 256
  return data
}

// Project the foreground filaments from the high, oblique window down
// onto a strip below the moving margin. Mips supply the widening penumbra
// of an area light. The shader deforms this strip as the lid descends.
export function lashShadow(roots) {
  const ctx = drawing(1024,192)
  ctx.translate(-260,0)
  for(const {x,len,dx,width,phase,curvature} of roots) {
    const initial = .071+(phase-.5)*.51
    ctx.strokeStyle = 'rgba(255,255,255,'+(.31+.36*phase)+')'
    ctx.lineWidth = width*1.52
    ctx.beginPath()
    for(let i=0;i<=12;i++) {
      const t=i/12
      const curl=initial+curvature*t*.6
      const fan=dx*(.55+.52*t)+.26*(phase-.5)*Math.sin(t*3.1)
      const reach=len*t*(1-.08*t*t)
      const rise=reach*Math.cos(curl)*Math.cos(fan)
      const castX=x+reach*Math.sin(fan)+.76*rise
      const castY=reach*-Math.sin(curl)*Math.cos(fan)+.91*rise
      if(i) ctx.lineTo(castX,castY)
      else ctx.moveTo(castX,castY)
    }
    ctx.stroke()
  }
  return ctx.canvas
}
