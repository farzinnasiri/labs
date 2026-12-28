import { clamp, smooth } from '../math.js'

// [start, length] in seconds. Each cut has its own fades and a silent
// guard on both sides for decoder padding. No part plays in a loop.
// Start just before the attack, not at the start of the studio take.
const cuts = {
  down: [[.122,.118],[.355,.107],[.565,.109],[.779,.123]],
  up: [[1.027,.087],[1.221,.117],[1.485,.088],[1.686,.108]],
  lash: [[1.887,.118],[2.102,.138],[2.354,.118],[2.563,.138],[2.784,.166],[3.035,.175]],
  cloth: [[3.309,.211],[3.621,.356],[4.074,.356],[4.575,.415],[5.165,.334]],
  room: [[.100,4.980],[5.157,4.420]],
  air: [[.302,1.338],[1.916,1.049],[3.262,.964],[4.574,1.092]],
}

function ramp(param,level,t,duration) {
  const value = param.value
  param.cancelScheduledValues(t)
  param.setValueAtTime(value,t)
  param.linearRampToValueAtTime(level,t+duration)
}

export class EyeMix {
  constructor(context,random=Math.random) {
    const c = this.context = context
    this.random = random
    this.active = new Set()
    this.previous = {}
    this.master = c.createGain()
    this.master.gain.value = 0
    this.master.connect(c.destination)
    this.scene = c.createGain()
    this.scene.connect(this.master)

    this.outside = c.createGain()
    this.aperture = c.createBiquadFilter()
    this.aperture.type = 'lowpass'
    this.aperture.Q.value = -3
    this.balance = c.createStereoPanner()
    this.outside.connect(this.aperture).connect(this.balance).connect(this.scene)

    // The microphone listens for sustained wind with energy below 585 Hz.
    // While armed, leave the room to the visitor. Only short switch and
    // lash sounds remain, attenuated and well above that band. No audio
    // nodes, streams or detector state are shared with the input graph.
    let output = this.listeningPath = c.createGain()
    output.gain.value = .38
    for (let i=0;i<3;i++) {
      const high = c.createBiquadFilter()
      high.type = 'highpass'
      high.frequency.value = 1390
      high.Q.value = -2.8
      output = output.connect(high)
    }
    output.connect(this.master)
  }

  listening(on) {
    this.mic = Boolean(on)
    const t = this.context.currentTime
    ramp(this.scene.gain,on ? 0 : 1,t,on ? .024 : .29)
    if (on) {
      this.retire(t+.03)
      this.dilating = false
    }
    this.leavesAt = t
  }

  start(eye) {
    const t = this.context.currentTime
    this.lastTime = eye.time
    this.zoom = eye.zoom
    this.upper = eye.upper
    this.pupil = eye.pupil
    this.lampX = eye.pointer[0]
    this.lampY = eye.pointer[1]
    this.moving = this.falling = false
    this.lastClick = this.lastStroke = this.lastBrush = this.lastAir = -10
    this.dilating = false
    this.leavesAt = t
    this.outside.gain.value = 0
    ramp(this.master.gain,2.5,t,t<.05 ? .008 : .038)
  }

  retire(t) {
    for (const source of this.active) source.stop(t)
    this.active.clear()
  }

  stop(immediate) {
    const t = this.context.currentTime
    ramp(this.master.gain,0,t,immediate ? 0 : .033)
    this.retire(t+(immediate ? 0 : .038))
  }

  // Select without immediate repetition, independently for each material.
  pick(name) {
    const list = cuts[name]
    const last = this.previous[name]
    let i = Math.floor(this.random()*(list.length-(last===undefined ? 0 : 1)))
    if (i>=last) i++
    this.previous[name] = i
    return list[i]
  }

  play(name,level,rate,pan,edge=.006) {
    const c = this.context
    const outside = name==='room'
    const buffer = outside ? this.room : name==='air' ? this.air : this.touch
    if (!buffer || (this.mic && (outside || name==='air' || name==='cloth'))) return 0
    const [offset,length] = this.pick(name)
    const at = c.currentTime+.002
    const source = c.createBufferSource()
    source.buffer = buffer
    source.playbackRate.value = rate
    const envelope = c.createGain()
    const position = c.createStereoPanner()
    position.pan.value = clamp(pan,-1,1)
    const target = this.mic ? this.listeningPath : outside ? this.outside : this.scene
    if (name==='cloth') this.cloth = position
    source.connect(envelope).connect(position).connect(target)
    const duration = Math.min(this.mic ? .122 : Infinity, length/rate)
    const fade = Math.min(edge,duration*.48)
    envelope.gain.setValueAtTime(0,at)
    envelope.gain.linearRampToValueAtTime(level,at+fade)
    envelope.gain.setValueAtTime(level,at+duration-fade)
    envelope.gain.linearRampToValueAtTime(0,at+duration)
    source.onended = ()=>{
      if (this.cloth===position) this.cloth = null
      this.active.delete(source)
      source.disconnect()
      envelope.disconnect()
      position.disconnect()
    }
    this.active.add(source)
    source.start(at,offset)
    source.stop(at+duration)
    return duration
  }

  // Take the switch from the actual light state, including a long press
  // and Space. A tap can begin and end between two animation frames.
  light(on,x) {
    const t = this.context.currentTime
    this.dilating = !on && !this.mic && this.pupil<.30
    if (t-this.lastClick<.052) return
    const pan = (x-.5)*1.23
    const size = t-this.lastClick<.22 ? .58 : 1
    this.play(on ? 'down' : 'up',size*(on ? .244 : .155),.82+.14*this.random(),pan,.0035)
    this.lastClick = t
  }

  follow(eye) {
    const dt = eye.time-this.lastTime
    if (dt<=0) return
    const t = this.context.currentTime
    const near = smooth(1,2.52,eye.zoom)
    const gaze = eye.look[0]
    const speed = (eye.upper-this.upper)/dt
    const closing = speed>.1 && !this.falling
    const opening = speed<-.1 && this.falling
    if (closing || opening) this.falling = closing
    if ((closing || opening) && t-this.lastStroke>.068) {
      const strength = smooth(.75,15,Math.abs(speed))
      const weight = (.131+.107*near+.055*eye.wind)*(.88+.32*strength)
      this.play('lash',weight*(closing ? 1 : .51),
        (closing ? .93 : .71)+strength*.27+this.random()*.13,
        gaze*.95+(closing ? -.027 : .042),.008)
      this.lastStroke = t
    }
    if (!this.mic) {
      this.window(eye,t,near,gaze)
      this.hand(eye,t,dt,near)
      this.breathe(eye,t,near)
    }
    this.upper = eye.upper
    this.zoom = eye.zoom
    this.lastTime = eye.time
    this.lampX = eye.pointer[0]
    this.lampY = eye.pointer[1]
    this.pupil = eye.pupil
  }

  window(eye,t,near,gaze) {
    if (!this.room) return
    // The reflected window moves across the cornea. As the eye turns to
    // face you, briefly let the outside world drop away.
    const hush = 1-.64*eye.contact
    const distance = 1-.51*near
    const opening = 1-.79*eye.upper
    this.outside.gain.setTargetAtTime(.083*distance*hush*opening*(1-.18*eye.torch),t,.043)
    this.aperture.frequency.setTargetAtTime(530+(5300-2250*near)*opening*hush,t,.026)
    this.balance.pan.setTargetAtTime(-.13+.56*gaze,t,.072)
    if (t>=this.leavesAt) {
      const rate = .89+this.random()*.2
      const length = this.play('room',.92+this.random()*.16,rate,this.random()*.34-.17,1.38)
      this.leavesAt = t+length-1.6
    }
  }

  hand(eye,t,dt,near) {
    // Let a sleeve shift just once as the visitor leans in, or sweeps
    // the light. Ordinary eye movements don't make a sound of their own.
    const dz = Math.abs(eye.zoom-this.zoom)/dt
    const drift = Math.hypot(eye.pointer[0]-this.lampX,eye.pointer[1]-this.lampY)/dt
    const moving = dz>.32 || (eye.held && drift>.24)
    const pan = (eye.pointer[0]-.5)*1.32
    if (moving && !this.moving && t-this.lastBrush>.54) {
      const force = smooth(.2,2,dz+Math.min(drift,1.5))
      this.play('cloth',(.056+.046*force)*(1+.31*near),.76+.13*this.random()+.09*force,pan,.009)
      this.lastBrush = t
    }
    this.cloth?.pan.setTargetAtTime(pan,t,.022)
    this.moving = moving
  }

  breathe(eye,t,near) {
    // Release the held breath on the frame the pupil actually starts
    // opening. Brief taps and spontaneous pupil drift don't qualify.
    if (!this.dilating || eye.pupil<=this.pupil) return
    this.dilating = false
    if (eye.puff || eye.blink || eye.held || t-this.lastAir<1.6) return
    this.play('air',(.113+.068*near)*(.89+this.random()*.18),
      1.01+.12*this.random(),-.08+.4*eye.look[0],.014)
    this.lastAir = t
  }
}
