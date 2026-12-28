import { clamp, mix, smooth, wrap } from './astronomy.js'

const { sin, cos, atan2, asin, hypot, PI } = Math
// Offsets along the flight path (s), lateral spread, height, glide phase,
// body scale. The observer is at ground level in the photograph's frame.
const flock = [
  [0,0,15,0,1.04], [1.32,-3,17,1.7,.91], [1.77,-9,16.3,3.8,.93],
  [2.83,6,19.5,2.4,.84], [4.1,7,18.3,1.8,.91],
]

export function gulls(gl, program) {
  const {prog,u} = program
  const bones = new Float32Array(20)
  gl.useProgram(prog)
  gl.uniform1i(u.land,4)
  return function draw(seconds,frame) {
    const {sunHeight,opacity,yaw,tilt,lens,fx,fy,width,height} = frame
    const light = smooth(-.206,-.125,sunHeight)*opacity
    if (light<.01) return
    const now = wrap(seconds+10.5,29)-9
    if (now>18) return
    const cosY = cos(yaw), sinY = sin(yaw), cosT = cos(tilt), sinT = sin(tilt)
    const exposure = smooth(-.05,.49,sunHeight)
    gl.useProgram(prog)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
    gl.uniform2f(u.windowSize,width,height)
    gl.uniform3f(u.ink,.102+.124*exposure,.107+.144*exposure,.15+.135*exposure)

    for (const [delay,spread,altitude,seed,size] of flock) {
      const t = now-delay
      const fade = light*smooth(-9,-5,t)*(1-smooth(11,13.8,t))
      if (fade<.01) continue
      const bank = .31*sin(.96*t+seed) + .128*cos(.47*t)
      const x = 20-8.3*t + spread + 1.1*sin(t*.71+seed)
      const z = 75-6.1*t - .75*spread + sin(.67*t + seed)*1.7
      const y = altitude+1.31*sin(.8*t+seed)
      const distance = hypot(x,y,z)
      const screenRadius = width/fx/distance*size
      const angle = atan2(x,z)
      if (Math.abs(angle-yaw)>1.78) continue

      function joint(id, span, up, forward) {
        const a = size*(span*cos(bank)-up*sin(bank))
        const b = size*(span*sin(bank)+up*cos(bank))
        const px = x-.595*a-.804*size*forward
        const py = y+b
        const pz = z+.804*a-.595*size*forward
        const rx = px*cosY-pz*sinY, q = px*sinY+pz*cosY
        const ry = py*cosT-q*sinT, rz = py*sinT+q*cosT
        // Inverse of the shifted Panini projection in view.glsl.
        const k = 2/Math.max(.0001,hypot(rx,rz)+rz)
        bones[id*2] = width*(.5+rx*k/fx)
        bones[id*2+1] = height*(.5+(ry*k-lens)/fy)
      }
      joint(0,0,0,0)
      const cx = bones[0], cy = bones[1], radius = 1.28*screenRadius+1
      if (cx < -radius || cx>width+radius || cy < -radius || cy>height+radius) continue
      joint(1,0,.047,.179)
      joint(2,0,.035,.28)
      joint(3,0,-.013,-.27)
      const flap = t*(15.5 + .6*seed) + 2.71*seed
      const strength = smooth(.4,.96,cos(t*1.72+seed))
      for (const side of [-1,1]) {
        const i = side===1?4:7
        const wrist = .11 + .281*strength*sin(flap-.35)
        const tip = .006 + .53*strength*sin(flap-.78)
        joint(i,side*.312,.084+.116*strength*sin(flap),-.047)
        joint(i+1,side*(.525-.25*wrist*wrist),wrist,.051)
        joint(i+2,side*(.859-.49*tip*tip),tip-.02*sin(seed+t),-.165)
      }
      gl.uniform3f(u.box,cx,cy,radius)
      gl.uniform2fv(u['bone[0]'],bones)
      gl.uniform2f(u.locationUV,.5+angle/PI,608/1536-asin(clamp(y/distance,-1,1))*.84883)
      gl.uniform1f(u.opacity,fade*mix(.97,.77,smooth(60,140,distance)))
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
    }
    gl.disable(gl.BLEND)
  }
}
