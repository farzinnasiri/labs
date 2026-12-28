import { clamp, damp, mix, randomSource, smooth } from './math.js'

const distance = (x,y) => Math.hypot(x,y)
const minimumJerk = t => t*t*t*(10 + t*(-15 + 6*t))

export class Eye {
  constructor({ seed = (Math.random() * 4294967296) >>> 0, reduced = false } = {}) {
    this.random = randomSource(seed)
    this.reduced = reduced
    this.time = 0
    this.lastMove = -100
    this.lastInput = -100
    this.lastLarge = -10
    this.trail = []
    this.tracking = true
    this.contactAt = -10
    this.seekAt = null
    this.meetUntil = -1
    this.contact = 0
    this.remembered = null
    this.avertAt = Infinity
    this.avertUntil = -1
    this.avert = [0,0]
    this.glareAt = [.5,.5]
    this.lastBlink = -1
    this.lastFixation = 0
    this.nextBlink = 2.85 + this.random() * 1.3
    this.nextAside = 4.1 + this.random()*1.3
    this.nextTremor = .76
    this.pointer = [.5,.5]
    this.visitor = [.5,.5]
    this.visitUntil = -100
    this.camera = false
    this.roomLight = this.ambient = .45
    this.reflection = 0
    this.intent = [0,0]
    this.look = reduced ? [0,0] : [-.231,-.043]
    this.mini = [0,0]
    this.aside = [0,0]
    this.returnAt = .34
    this.noticeAt = reduced ? 0 : .36
    this.torch = 0
    this.exposure = 0
    this.held = false
    this.switchTime = -2
    this.lux = 0
    this.pupil = .382
    this.water = 0
    this.wind = 0
    this.lastGust = -10
    this.puff = null
    this.squeeze = 0
    this.alarm = 0
    this.zoom = 1
    this.zoomTo = 1
    this.pan = [0,0]
    this.shutter = [0,0,0,0]
    this.flick = null
    this.blink = null
    this.upper = 0
    this.lower = 0
  }

  startle(interval, latency) {
    if (this.reduced || this.time-this.lastLarge <= interval) return
    this.alarm = 1
    this.meetUntil = -1
    this.lastLarge = this.time
    // A natural blink is over in roughly a quarter second. Allow a new
    // protective response once it has reopened and briefly settled. The
    // separate lastLarge interval prevents repeats during a frantic sweep.
    if (!this.puff && this.time-this.lastBlink > .53) this.nextBlink = this.time+latency
  }

  point(u,v) {
    u = clamp(u)
    v = clamp(v)
    const gap = this.time - this.lastMove
    const travel = distance(this.pointer[0]-u, this.pointer[1]-v)
    if (gap > .23 || travel > .27) {
      this.noticeAt = this.time + (this.reduced ? 0 : .068 + this.random()*.038)
    }
    // Compare the whole swept arc with a rolling history. A quick
    // movement can span many pointer events, or arrive as one large jump.
    while(this.trail.length && this.time-this.trail[0].t>.126) this.trail.shift()
    const first=this.trail[0], last=this.trail.at(-1)
    if ((first && distance(first.u-u,first.v-v)>.48) ||
        (this.lastMove>=0 && gap<2.8 && travel>.61)) this.startle(1.27,.087)
    if (!last || this.time-last.t>.009) this.trail.push({t:this.time,u,v})
    // A slowly moving lamp can cross the field in tiny increments.
    // Compare with its position when the gaze first broke away.
    if (this.time<this.avertUntil && distance(u-this.glareAt[0],v-this.glareAt[1])>.043) {
      this.avertUntil = -1
    }
    this.pointer = [u,v]
    this.lastMove = this.lastInput = this.time
    this.returnAt = this.time + 1.86 + .38 * this.random()
    this.nextAside = this.time + 3.78 + 2.2 * this.random()
  }

  sense(signal) {
    if (!signal) {
      this.camera = false
      this.visitUntil = -100
      this.roomLight = .45
      this.reflection = 0
      return
    }
    const {x,y,movement,brightness} = signal
    this.camera = true
    this.roomLight = brightness
    if (movement < .004 || this.held || this.time < this.returnAt) return
    const renewed = this.time > this.visitUntil
    const amount = renewed ? 1 : .41
    this.visitor[0] = mix(this.visitor[0],x,amount)
    this.visitor[1] = mix(this.visitor[1],y,amount)
    if (renewed) this.noticeAt = this.time+.084
    this.visitUntil = this.time + 1.37
    this.nextAside = this.time + 3.8
    if (movement > .159) this.startle(2.4,.091)
  }

  light(on) {
    if (this.held === on) return
    this.held = on
    this.switchTime = this.time
    this.lastInput = this.time
    // A glance already in flight cannot reverse the instant a light
    // switches off. Finish it, then look back toward the visitor.
    if (!on && this.time<this.avertUntil) {
      this.avertUntil = Math.min(this.avertUntil,this.time+.262)
      this.returnAt = this.avertUntil
    } else this.avertUntil = -1
    this.avertAt = on && !this.reduced ? this.time + 1.4 + this.random()*.61 : Infinity
    if (on) {
      this.meetUntil = -1
      this.alarm = .83
      this.noticeAt = this.time + .074
      this.returnAt = this.time + 2.5
      if (!this.reduced && this.time-this.lastBlink > 1.38 && this.random() < .47) {
        this.nextBlink = this.time + .147
      }
    }
  }

  approach(z) {
    const near = clamp(z,1,2.52)
    // A looming object gives a short, involuntary flinch. The difference
    // from the eased lens position integrates a burst of small wheel or
    // pinch events while leaving a slow approach alone.
    if (near > this.zoomTo && near-this.zoom > .41) this.startle(2.4,.118)
    this.zoomTo = near
    this.lastInput = this.time
  }

  // Called on positive microphone samples only. Noise that never lets
  // up cannot lock the eye shut or trigger an endless train of blinks.
  blow(strength) {
    if (!(strength>0)) return
    const now=this.time
    if (!this.puff && now-this.lastGust>.51) {
      this.meetUntil = -1
      this.puff = { start:now, until:now+.139, force:0 }
      this.lastBlink = now
      this.nextBlink = now + 3.18 + this.random()*1.93
      this.nextAside = now + 4.8
      this.alarm = 0
      if (!this.held) this.returnAt = Math.min(this.returnAt,now+.186)
    }
    this.lastGust = now
    if (this.puff) {
      const puff=this.puff
      puff.force = Math.max(puff.force,clamp(strength))
      puff.until = Math.min(puff.start+1.67,Math.max(puff.until,now+.088))
    }
  }

  blinkNow(deep = 1) {
    const duration = .224 + .072*this.random()
    this.blink = {start: this.time, duration, deep}
    this.lastBlink = this.time
    this.nextBlink = this.time + 2.39 + 4.38*this.random()
    if (deep === 1 && this.random() < .095) this.nextBlink = this.time + duration + .118
  }

  lids(dt) {
    if (!this.puff && this.time >= this.nextBlink) this.blinkNow(this.random() < .085 ? .72 : 1)
    if (this.blink) {
      const {start,duration,deep} = this.blink
      const t = (this.time-start)/duration
      this.upper = deep * smooth(0,.274,t) * (1.-smooth(.407,.995,t))
      this.lower = deep * smooth(.022,.268,t) * (1.-smooth(.438,.943,t))
      if (t >= 1) this.blink = null
    } else {
      this.upper = 0
      this.lower = 0
    }
    let pressure=0
    if (this.puff) {
      const {start,until,force}=this.puff
      const t=this.time-start, release=this.time-until
      pressure=release<0 ? force : 0
      // The cornea is protected quickly. Peek under a prolonged gust,
      // then reopen tentatively with a smaller, incomplete second blink.
      const close=smooth(0,.052,t)
      const peek=this.reduced ? 0 : smooth(.27,.64,t)*(.124+.055*Math.sin(t*21.9))
      const flutter=this.reduced ? 0 : (.25+.472*force)*smooth(.14,.258,release)*(1-smooth(.26,.401,release))
      const cover=close*(1.-peek)*(1.-smooth(.007,.229,release))
      const lower=close*(1.-.56*peek)*(1.-smooth(.026,.216,release))
      this.upper=Math.max(this.upper,mix(cover,1,flutter))
      this.lower=Math.max(this.lower,mix(lower,.76,flutter))
      this.lastBlink=Math.max(this.lastBlink,Math.min(this.time,until)-.091)
      if (release>.415) this.puff=null
    }
    this.wind=damp(this.wind,pressure,dt,pressure>this.wind ? .042 : .382)
    this.alarm = damp(this.alarm,0,dt,.235)
    const protect = this.time < this.avertUntil ? .57 : 0
    const tension = Math.min(1.59,this.lux*.96 + (this.zoom-1)*.075 + protect + this.wind*1.42)
    this.squeeze = damp(this.squeeze, tension, dt, this.wind>.09 ? .074 : this.held ? .136 : .56)
  }

  attention(dt) {
    const now = this.time
    const manual = this.held || now < this.returnAt
    const active = manual || now < this.visitUntil
    // Looking for the person behind the light is a first encounter, not
    // an idle cycle. The short introductory wait does not count as input.
    if (this.seekAt===null && active && !this.reduced && (this.held || this.lastMove>=0 || now<this.visitUntil)) {
      this.seekAt = now + 2.67 + 1.53*this.random()
    }
    if (this.tracking && !active && !this.reduced) {
      // The visitor has stopped moving. Find them, hold the new fixation
      // before scanning it and remember where the movement disappeared.
      this.contactAt = now
      this.mini = [0,-.004]
      this.nextTremor = now+.65+.35*this.random()
      this.nextBlink = Math.max(this.nextBlink,now+.99+.44*this.random())
      this.nextAside = Math.max(this.nextAside,now+2.55)
      this.remembered = distance(...this.look)>.088 ? this.look.slice() : null
      if (this.seekAt!==null) this.seekAt = Infinity
      this.meetUntil = -1
    }
    this.tracking = active
    // Take a moment out of sustained pursuit. Give a reflex, a glance
    // away and the following re-fixation time to finish first.
    if (active && !this.reduced && this.seekAt!==null && now>=this.seekAt &&
        (this.held || Math.max(this.returnAt,this.visitUntil)-now>1.08) &&
        !this.flick && !this.blink && !this.puff && now-this.lastLarge>.41 &&
        now-this.avertUntil>.23 && now-this.lastBlink>.37 && now-this.lastFixation>.115 &&
        (distance(...this.look)>.088 || now-this.seekAt>1.08)) {
      this.seekAt = Infinity
      this.contactAt = now
      this.meetUntil = now + .58 + .24*this.random()
      this.mini = [0,-.004]
      this.nextTremor = this.meetUntil+.07
      this.nextBlink = Math.max(this.nextBlink,this.meetUntil+.19)
      this.avertAt = Math.max(this.avertAt,this.meetUntil+.53)
    }
    const checking = now<this.meetUntil && !this.reduced
    const meetsEye = (!active || checking) && !this.reduced && now-this.contactAt<.37
    this.contact = damp(this.contact, meetsEye ? 1 : 0, dt, meetsEye ? .093 : .58)
    // Briefly break fixation under a sustained, near-central light. A
    // moving lamp wins back attention before the scheduled return.
    if (this.held && now>=this.avertAt && this.lux>.47 && now-this.lastMove>.32) {
      const direction = this.pointer[0]>.5 ? -1 : 1
      this.avert = [direction*(.116+.069*this.random()), .035+.041*this.random()]
      this.glareAt = this.pointer
      this.avertUntil = now + .34 + .29*this.random()
      this.avertAt = now + 3.5 + 2.9*this.random()
    }
    if (active) this.asideUntil = -1
    if (now >= this.nextAside && !active && !this.reduced && now-this.lastBlink>.41) {
      if (this.remembered) {
        this.aside = this.remembered.map(v => v*.89)
        this.remembered = null
      } else {
        this.aside = [(this.random()<.54 ? 1 : -1)*(.113 + this.random()*.127),
          (.5-this.random())*.175-.021]
      }
      this.asideUntil = now + .32 + this.random()**1.5*.683
      this.nextAside = now + 3.84 + 4.65*this.random()
      // Leave enough of a glimpse to see what caught the eye.
      this.nextBlink = Math.max(this.nextBlink,now+.31)
    }
    if (now >= this.nextTremor && !this.reduced) {
      // In stillness, alternate small fixations across the viewer's eyes.
      const scan = !active && this.random()<.48 ? (this.look[0]>.0 ? -.021 : .021) : 0
      this.mini = [scan+(this.random()-.5)*.021,(this.random()-.5)*.011]
      this.nextTremor = now + .23 + this.random()*1.14
    }
    if (checking) {
      this.intent = [0,0]
    } else if (now >= this.noticeAt) {
      if (now<this.avertUntil) {
        this.intent = this.avert
      } else if (active) {
        const [u,v] = manual ? this.pointer : this.visitor
        this.intent = [
          .32*Math.tanh((u-.5)*3.11) / Math.sqrt(this.zoom),
          .217*Math.tanh((v-.5)*2.83) / Math.sqrt(this.zoom),
        ]
      } else {
        this.intent = (now < this.asideUntil) ? this.aside : [0,0]
      }
    }
    let [x,y] = this.intent
    // Near fixation rotates slightly toward the nasal corner.
    const convergence = .018*smooth(1.14,2.44,this.zoom)
    x += this.mini[0] - convergence
    y += this.mini[1]
    const delta = distance(x-this.look[0],y-this.look[1])
    if (!this.flick && (checking || now >= this.noticeAt) && delta > .038 && now - this.lastFixation > .112) {
      this.flick = {
        x: this.look[0], y: this.look[1], dx: x-this.look[0], dy: y-this.look[1],
        start: now, span: .041 + .098*delta,
      }
      this.lastFixation = now
    }
    if (this.flick) {
      const f = this.flick
      const t = clamp((now - f.start)/f.span)
      const s = 1.023*minimumJerk(t)
      this.look[0] = f.x+f.dx*s
      this.look[1] = f.y+f.dy*s
      if (t>=1) this.flick = null
    } else if (now>=this.noticeAt || now>.4) {
      const tau = active ? .054 : .023
      this.look[0] = damp(this.look[0], x, dt, tau)
      this.look[1] = damp(this.look[1], y, dt, tau)
    }
  }

  advance(dt) {
    this.time += dt
    this.zoom = damp(this.zoom, this.zoomTo, dt, this.reduced ? .045 : .155)
    this.ambient = damp(this.ambient,this.roomLight,dt,.47)
    this.reflection = damp(this.reflection,this.camera ? 1 : 0,dt,.19)
    const x0=this.look[0], y0=this.look[1], top=this.upper, bottom=this.lower
    this.attention(dt)
    this.lids(dt)
    // Distance through a short exposure, in world units. Estimate from the
    // integrator, including during deterministic sub-frame motion studies.
    const exposure = dt>0 && !this.reduced ? .00342/dt : 0
    const dx = this.look[0]-x0, dy = this.look[1]-y0
    this.shutter[0] = exposure*486*dx
    this.shutter[1] = exposure*486*dy
    this.shutter[2] = exposure*(163*(this.upper-top)+253*dy*(1.-this.upper))
    this.shutter[3] = exposure*(-44*(this.lower-bottom)+84*dy*(1.-this.lower))
    const [u,v] = this.pointer
    const lampX = (u-.5)*1.62, lampY = v-.5
    const power = this.held ? .27 + .73*Math.exp(-2.6*(lampX*lampX + lampY*lampY)) : 0
    this.torch = damp(this.torch, this.held ? 1 : 0, dt, this.held ? .039 : .093)
    // Slower camera metering keeps a new beam bright for the first instant.
    this.exposure = damp(this.exposure,this.torch,dt,this.held ? .184 : .366)
    if (this.time-this.switchTime > (this.held ? .134 : .08)) {
      this.lux = damp(this.lux, power, dt, this.held ? .12 : .285)
    }
    // Pool slowly under sustained light, then drain more slowly still.
    this.water = damp(this.water, smooth(.18,.92,this.lux), dt, this.held ? 2.48 : 5.72)
    if (this.wind>.001) this.water=damp(this.water,1,dt*this.wind,.76)
    const breathing = .012*Math.sin(1.71*this.time) + .008*Math.sin(3.13*this.time+.61)
    const dilation = .383 + .018*this.contact - .112*(this.ambient-.45) + breathing*(this.reduced ? 0 : 1) - .226*Math.sqrt(this.lux) - (this.zoom-1)*.014
    this.pupil = damp(this.pupil, clamp(dilation,.137,.454), dt, dilation < this.pupil ? .155 : .87)
    for (let i=0; i<2; i++) this.pan[i] = damp(this.pan[i], this.look[i], dt, .217)
  }

  frame(aspect) {
    const t = this.time, motion = this.reduced ? 0 : 1
    const floatX = 3.26*Math.sin(.93*t) + 1.19*Math.sin(2.16*t+.14)
    const floatY = 3.85*Math.sin(1.35*t+.27) + .86*Math.cos(2.91*t)
    const scale = this.zoom * (1. + motion*(.0036*Math.sin(t*1.35-.68) - .013*this.wind))
    const width = Math.min(1482, 978*aspect)/scale
    const height = width/aspect
    const follow = Math.max(smooth(1,2.42,this.zoom)*.9,1.-smooth(380,798,width))
    const cx = clamp(758+motion*floatX + this.pan[0]*423*follow, width/2,1536-width/2)
    const cy = clamp(511+motion*floatY + this.pan[1]*352*follow, height/2,1024-height/2)
    const [u,v] = this.pointer
    const x = this.look[0] + motion*(.0028*Math.sin(5.3*t) + .00082*Math.sin(t*38.1))
    const y = this.look[1] + motion*(.0022*Math.cos(4.14*t) + .0006*Math.cos(t*33.2)) - .039*this.upper
    const after = this.time-this.lastBlink
    // A blink pushes a pulse of water along the lower margin toward the
    // inner corner. The underlying reservoir drains on a longer clock.
    const filled=smooth(.19,.89,this.water)
    const wave=motion*smooth(.074,.203,after)*Math.exp(-Math.max(0,after-.203)*2.18)
    const poolX=575.-61.*filled + 59.*wave + motion*7.*Math.sin(.74*t)
    const pulseX=470.+486.*Math.exp(-Math.max(0,after-.078)*3.11)
    return {
      view: [cx, cy, width, height],
      gaze: [x, y, this.pupil, this.upper],
      lid: [this.lower, this.squeeze, Math.max(this.alarm,.72*this.contact), after],
      torch: [cx+(u-.5)*width, cy+(v-.5)*height, this.torch, this.exposure],
      presence: [this.reflection,this.ambient],
      tear: [poolX,filled,pulseX,wave],
      shutter: this.shutter.slice(),
      motion: [t, this.zoom, -.48*x*y + motion*.003*Math.sin(2.1*t), .14+.45*Math.exp(-after*2.15)+this.water],
    }
  }
}
