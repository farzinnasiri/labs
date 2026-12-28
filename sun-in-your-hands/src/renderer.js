import { projection } from './motion.js'
import { compile, atlas, target, draw } from './gl.js'
import shared from './shaders/shared.glsl?raw'
import horizon from './shaders/horizon.glsl?raw'
import weather from './shaders/weather.glsl?raw'
import starfield from './shaders/starfield.glsl?raw'
import sky from './shaders/sky.glsl?raw'
import flight from './shaders/flight.glsl?raw'
import light from './shaders/light.glsl?raw'
import world from './shaders/world.glsl?raw'
import scatter from './shaders/scatter.glsl?raw'
import blur from './shaders/blur.glsl?raw'
import boat from './shaders/boat.glsl?raw'
import shore from './shaders/shore.glsl?raw'
import lake from './shaders/lake.glsl?raw'

export async function createRenderer(canvas, signal) {
  const gl = canvas.getContext('webgl2', {
    powerPreference:'high-performance', alpha:false, antialias:false,
    stencil:false, depth:false, preserveDrawingBuffer:false
  })
  if (!gl) throw new Error('This view needs WebGL 2')
  const hdr = Boolean(gl.getExtension('EXT_color_buffer_float'))
  const limit = Math.min(4096,gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE))
  const header = '#version 300 es\n' + (hdr ? '#define FLOAT_TARGET\n' : '') + shared + '\n'
  const daylight = horizon+'\n'+weather+'\n'
  const passes = { starfield, light:daylight+light,
    world:daylight+sky+'\n'+flight+'\n'+world, scatter, blur, lake:boat+'\n'+shore+'\n'+lake }
  const linking = Object.entries(passes).map(([name, source]) => [name,compile(gl,name,header+source)])
  const maps = await atlas(gl,true,signal)
  let high=null, startTime=null
  async function refine() {
    if (navigator.connection?.saveData || limit<4096) return false
    const detail = await atlas(gl,false,signal)
    signal.throwIfAborted()
    high = { ...maps,...detail }
    return true
  }
  // Fade live shading instead of interpolating packed normals, depths or
  // window IDs. Both landscapes answer the same pointer on the same frame.
  function focus(time,reduced) {
    if (!high) return 1
    startTime ??= time
    const t = reduced ? 1 : (time-startTime)/.416
    if (t<1) return t*t*(3-2*t)
    for (const [name,texture] of Object.entries(high)) {
      if (texture===maps[name]) continue
      gl.deleteTexture(maps[name])
      maps[name]=texture
    }
    high=null
    return 1
  }
  const pass = Object.fromEntries(linking.map(([name, finish])=>[name,finish()]))
  gl.disable(gl.DITHER)
  // The Milky Way is distant enough to cache. Rotate and attenuate it in
  // the sky shader, instead of evaluating four star grids on every frame.
  const starWidth = Math.min(3072,limit)
  const stars = target(gl,starWidth,Math.round(starWidth*1.93/3.28),false)
  draw(gl,pass.starfield,stars,{},maps)
  maps.starMap = stars.texture
  gl.deleteFramebuffer(stars.buffer)
  gl.deleteProgram(pass.starfield.program)
  let lightField, scene, shafts, glow, size, view
  function resize(quality) {
    const w=Math.max(canvas.clientWidth,1), h=Math.max(canvas.clientHeight,1), aspect=w/h
    const scale=Math.min(devicePixelRatio,2,Math.sqrt(5184000/(w*h)),limit/Math.max(w,h))*quality
    const width=Math.max(2,Math.round(w*scale)), height=Math.max(2,Math.round(h*scale))
    if (scene && width===canvas.width && height===canvas.height) return
    size=[width,height]
    view=projection(aspect)
    canvas.width=width
    canvas.height=height
    for (const t of [lightField,scene,shafts,glow]) t?.dispose()
    lightField=target(gl,Math.ceil(width/6),Math.ceil(height/6),false)
    scene=target(gl,width,Math.ceil(height*.90),hdr)
    shafts=target(gl,Math.ceil(width/4),Math.ceil(height*.9/4),hdr)
    glow=target(gl,Math.ceil(width/16),Math.ceil(height*.9/16),hdr)
  }
  function frame(time,sun,held,rings,warmth,reduced) {
    const reveal=focus(time,reduced)
    const active=high ?? maps
    const params={ time,sun,held,view,size,warmth }
    draw(gl,pass.light,lightField,params,active)
    if(high) {
      draw(gl,pass.world,scene,params,{...maps,lightMap:lightField.texture})
      gl.enable(gl.BLEND)
      gl.blendColor(0,0,0,reveal)
      gl.blendFunc(gl.CONSTANT_ALPHA,gl.ONE_MINUS_CONSTANT_ALPHA)
    }
    draw(gl,pass.world,scene,params,{...active,lightMap:lightField.texture})
    if(high)gl.disable(gl.BLEND)
    draw(gl,pass.scatter,shafts,params,{scene:scene.texture,turbulenceMap:maps.turbulenceMap,lightMap:lightField.texture})
    draw(gl,pass.blur,glow,params,{source:shafts.texture,scene:scene.texture})
    draw(gl,pass.lake,null,{...params,rings,reveal},{
      scene:scene.texture,shafts:shafts.texture,glow:glow.texture,
      turbulenceMap:active.turbulenceMap,shoreMap:active.shoreMap,lightMap:lightField.texture,
      mirrorMap:active.mirrorMap,wavesMap:active.wavesMap,smallMirror:maps.mirrorMap,smallWaves:maps.wavesMap
    })
  }
  return { resize, frame, refine, get transitioning() { return Boolean(high) } }
}
