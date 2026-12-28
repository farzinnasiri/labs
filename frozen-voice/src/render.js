import { randomSequence, growCrystal, lightFor } from './crystal.js'
import iceVert from './ice.vert?raw'
import cuts from './cuts.glsl?raw'
import nucleusGLSL from './nucleus.glsl?raw'
import iceSource from './ice.frag?raw'
import moldSource from './mold.frag?raw'
const fragment=source=>source.replace('#include <cuts>',cuts).replace('#include <nucleus>',nucleusGLSL)
const iceFrag=fragment(iceSource)
const moldFrag=fragment(moldSource)
import skyVert from './sky.vert?raw'
import skyFrag from './sky.frag?raw'
import lensFrag from './lens.frag?raw'
import dustVert from './motes.vert?raw'
import dustFrag from './motes.frag?raw'
import sparkVert from './sparks.vert?raw'
import sparkFrag from './sparks.frag?raw'
import breathVert from './breath.vert?raw'
import breathFrag from './breath.frag?raw'

function submit(gl, vertex, fragment) {
  const id = gl.createProgram()
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex],[gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(id, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(id)
  return id
}

function reflect(gl,id) {
  if(!gl.getProgramParameter(id,gl.LINK_STATUS)){
    const errors=gl.getAttachedShaders(id).map(shader=>gl.getShaderInfoLog(shader))
    throw Error([...errors,gl.getProgramInfoLog(id)].filter(Boolean).join('\n'))
  }
  const uniforms = {}
  const count=gl.getProgramParameter(id,gl.ACTIVE_UNIFORMS)
  for (let i=0;i<count;i++) {
    const {name}=gl.getActiveUniform(id,i)
    uniforms[name]=gl.getUniformLocation(id,name)
  }
  return {id, uniforms, vao:gl.createVertexArray()}
}

function attribute(gl, buffer, index, floats, stride, offset=0, divisor=0) {
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer)
  gl.enableVertexAttribArray(index)
  gl.vertexAttribPointer(index,floats,gl.FLOAT,false,stride*4,offset*4)
  gl.vertexAttribDivisor(index,divisor)
}

function buffer(gl, values) {
  const b = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER,b)
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(values),gl.STATIC_DRAW)
  return b
}

function prism() {
  const corners = [[0,0],[1,1],[1,2],[0,3],[-1,2],[-1,1]]
  const pts = []
  function point(i,z=1) { pts.push(...corners[i%6],z) }
  for (let i=1;i<5;i++) {
    point(0);point(i);point(i+1)
  }
  for (let i=0;i<6;i++) {
    point(i); point(i,-1); point(i+1)
    point(i,-1); point(i+1,-1); point(i+1)
  }
  return pts
}

// Column-major Y tilt, X tilt and axial spin.
export function rotate(ax,ay,az) {
  const a=Math.cos(ax), b=Math.sin(ax), c=Math.cos(ay), d=Math.sin(ay)
  const e=Math.cos(az), f=Math.sin(az)
  return [c*e+d*b*f, a*f, -d*e+c*b*f,
    -c*f+d*b*e, a*e, d*f+c*b*e,
    a*d, -b, a*c]
}

export async function makeRenderer(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:false, antialias:false, depth:false,
    powerPreference:'high-performance', preserveDrawingBuffer:false})
  if (!gl) throw Error('WebGL 2 is unavailable')
  // Queue every program before querying link status. Synchronous shader
  // checks in this loop would serialize the driver's independent compiles.
  const parallel=gl.getExtension('KHR_parallel_shader_compile')
  const programs=[
    [skyVert,skyFrag],[iceVert,iceFrag],[skyVert,lensFrag],[dustVert,dustFrag],
    [iceVert,moldFrag],[sparkVert,sparkFrag],[breathVert,breathFrag],
  ].map(([vert,frag])=>submit(gl,vert,frag))
  const noise=gl.createTexture()
  const rand=randomSequence(77124)
  const grain=new Uint8Array(256*256*4)
  for(let i=0;i<grain.length;i++) grain[i]=rand()*256
  gl.bindTexture(gl.TEXTURE_2D, noise)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,256,0,gl.RGBA,gl.UNSIGNED_BYTE,grain)
  gl.generateMipmap(gl.TEXTURE_2D)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  if(parallel){
    gl.flush()
    while(!gl.isContextLost() && programs.some(id=>!gl.getProgramParameter(id,parallel.COMPLETION_STATUS_KHR))){
      await new Promise(requestAnimationFrame)
    }
  }
  const [sky,ice,lens,dust,mold,sparks,breath]=programs.map(id=>reflect(gl,id))
  gl.bindVertexArray(ice.vao)
  const mesh=prism()
  attribute(gl,buffer(gl,mesh),0,3,3)
  const instances=gl.createBuffer()
  for(let i=0;i<4;i++) attribute(gl,instances,i+1,4,16,i*4,1)

  gl.bindVertexArray(sparks.vao)
  for(let i=0;i<4;i++) attribute(gl,instances,i+1,4,16,i*4,1)
  const dustData=[]
  for(let i=0;i<1140;i++){
    const large=i<106
    const radius=large ? .017+rand()**2*.148 : .0012+rand()**4*.0084
    const brightness=large ? .012+rand()**3*.078 : .084+rand()**2*.52
    dustData.push(rand(),rand(),rand()*2-1,radius,
      (rand()-.5)*.8,-.25-rand()*.52,brightness,rand())
  }
  gl.bindVertexArray(dust.vao)
  const motes=buffer(gl,dustData)
  attribute(gl,motes,0,4,8)
  attribute(gl,motes,1,4,8,4)
  gl.bindVertexArray(null)
  let branches=[],count=0,palette=[0,0],coldBreath=true,nucleus=[1,0,0,0],foundation=[0,1]
  const side=1536
  let stamp=-1
  const map=gl.createTexture()
  const moldTarget=gl.createFramebuffer()
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D,map)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,side,side,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  gl.bindFramebuffer(gl.FRAMEBUFFER,moldTarget)
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,map,0)
  gl.bindFramebuffer(gl.FRAMEBUFFER,null)
  gl.activeTexture(gl.TEXTURE0)

  function cast(progress) {
    stamp=progress
    gl.bindFramebuffer(gl.FRAMEBUFFER,moldTarget)
    gl.viewport(0,0,side,side)
    gl.clearColor(0,0,0,0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.CULL_FACE)
    gl.enable(gl.BLEND)
    gl.blendEquation(gl.MAX)
    gl.useProgram(mold.id)
    gl.bindVertexArray(ice.vao)
    const u=mold.uniforms
    gl.uniform2f(u.extent,.92,.92)
    gl.uniform2f(u.center,0,0)
    gl.uniformMatrix3fv(u.orientation,false,rotate(0,0,0))
    gl.uniform1f(u.perspective,0)
    gl.uniform1f(u.growth,progress)
    gl.uniform4fv(u.nucleus,nucleus)
    gl.uniform2fv(u.foundation,foundation)
    gl.drawArraysInstanced(gl.TRIANGLES,0,12,count)
    gl.bindVertexArray(null)
    gl.blendEquation(gl.FUNC_ADD)
    gl.disable(gl.BLEND)
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.activeTexture(gl.TEXTURE1)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.activeTexture(gl.TEXTURE0)
  }

  function setRecipe(recipe) {
    const result=growCrystal(recipe)
    count=result.count
    branches=result.branches
    nucleus=result.nucleus
    foundation=result.foundation
    palette=lightFor(recipe)
    gl.bindBuffer(gl.ARRAY_BUFFER,instances)
    gl.bufferData(gl.ARRAY_BUFFER,result.data,gl.DYNAMIC_DRAW)
    stamp=-1
    return count
  }

  // Only the crystal goes through the macro lens. The clear pixels around it
  // are transparent so the independently drifting snow stays out of focus.
  const plate=gl.createTexture()
  const depth=gl.createRenderbuffer()
  const frame=gl.createFramebuffer()
  let targetWidth=0,targetHeight=0
  function resize(w,h){
    if(w===targetWidth && h===targetHeight) return
    targetWidth=w
    targetHeight=h
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D,plate)
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
    gl.bindFramebuffer(gl.FRAMEBUFFER,frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,plate,0)
    gl.bindRenderbuffer(gl.RENDERBUFFER,depth)
    gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,w,h)
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth)
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.activeTexture(gl.TEXTURE0)
  }

  // A low-frequency layer behind the ice. The lens sees it directly and
  // facets sample it again where the refracted exit ray meets this layer.
  const background=gl.createTexture()
  const backFrame=gl.createFramebuffer()
  let backWidth=0,backHeight=0
  function beginBackground(w,h){
    const ratio=.67
    const width=Math.ceil(w*ratio),height=Math.ceil(h*ratio)
    gl.bindFramebuffer(gl.FRAMEBUFFER,backFrame)
    if(backWidth!==width || backHeight!==height){
      backWidth=width
      backHeight=height
      gl.activeTexture(gl.TEXTURE3)
      gl.bindTexture(gl.TEXTURE_2D,background)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,background,0)
      gl.activeTexture(gl.TEXTURE0)
    }
    gl.viewport(0,0,width,height)
    return width/w
  }

  function draw({x,y,z,light=palette,progress=1.3, time, zoom=1, panX=0,panY=0,pulse=0,accent=0,seal=0,trace,voice=0,portrait=false,grainAmount=1,centerX=0,centerY=.035, radius=.409}) {
    const w=canvas.width, h=canvas.height
    const size=Math.min(w,h)*radius*zoom
    // Keep a margin for the lens halo, but don't allocate the whole wide
    // or tall viewport just to mipmap empty pixels. Zoom uses the full frame.
    const side=Math.ceil(2.45*Math.min(w,h)*radius)
    const close=zoom>1.095 && progress>.72
    const frameW=close?w:Math.min(w,side)
    const frameH=close?h:Math.min(h,side)
    // In close-up a pixel in the relief map covers multiple display pixels
    // and only a thin band is in focus. Keep the final composite at full size.
    const filmScale=close?Math.min(1,Math.sqrt(2650000/(frameW*frameH))):1
    const texW=Math.round(frameW*filmScale)
    const texH=Math.round(frameH*filmScale)
    const offsetX=frameW===w?centerX:0,offsetY=frameH===h?centerY:0
    const mapX=w/frameW,mapY=h/frameH,deltaX=(offsetX-centerX*mapX)*.5,deltaY=(offsetY-centerY*mapY)*.5
    resize(texW,texH)
    const mark=Math.min(1.13,progress)
    if(stamp<0 || Math.abs(mark-stamp)>.002 || (mark===1.13 && stamp!==mark)) cast(mark)
    const dustScale=beginBackground(w,h)
    gl.disable(gl.DEPTH_TEST)
    gl.disable(gl.BLEND)
    gl.useProgram(sky.id)
    gl.bindVertexArray(sky.vao)
    gl.uniform2f(sky.uniforms.resolution,w,h)
    gl.uniform2f(sky.uniforms.center,centerX*.09,centerY*.18)
    gl.uniform2f(sky.uniforms.pan,panX,panY)
    gl.uniform1f(sky.uniforms.time,time)
    gl.uniform1f(sky.uniforms.pulse,pulse*.81+accent*.31+Math.sin(seal*Math.PI)*.42)
    gl.uniform2fv(sky.uniforms.lightColor,light)
    gl.drawArrays(gl.TRIANGLES,0,3)

    gl.useProgram(dust.id)
    gl.bindVertexArray(dust.vao)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE,gl.ONE)
    gl.uniform2f(dust.uniforms.resolution,backWidth,backHeight)
    gl.uniform2f(dust.uniforms.pan,panX,panY)
    gl.uniform1f(dust.uniforms.time,time)
    gl.drawArrays(gl.POINTS,0,dustData.length/8)

    // A single transparent point in the first frame allows ANGLE to compile
    // this pipeline with the others, before anyone opens the microphone.
    if((coldBreath || voice>.01) && trace){
      gl.useProgram(breath.id)
      gl.bindVertexArray(breath.vao)
      const b=breath.uniforms
      gl.uniform2f(b.center,centerX,centerY)
      gl.uniform2f(b.extent,2*size/w,2*size/h)
      gl.uniform1f(b.time,time)
      gl.uniform1f(b.growth,progress)
      gl.uniform1f(b.unitSize,size*dustScale)
      gl.uniform1f(b.strength,voice*(1.16+.45*accent))
      gl.uniform4fv(b['sound[0]'],trace)
      gl.drawArrays(gl.POINTS,0,voice>.01?18000:1)
      coldBreath=false
    }

    const orientation=rotate(x,y,z)
    gl.bindFramebuffer(gl.FRAMEBUFFER,frame)
    gl.viewport(0,0,texW,texH)
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.CULL_FACE)
    gl.disable(gl.BLEND)
    gl.enable(gl.DEPTH_TEST)
    gl.useProgram(ice.id)
    gl.bindVertexArray(ice.vao)
    const u=ice.uniforms
    gl.uniform1i(u.mold,1)
    gl.uniform1i(u.background,3)
    gl.uniform2f(u.screenCenter,centerX*.5+.5,centerY*.5+.5)
    gl.uniform2f(u.screenScale,size/w,size/h)
    gl.uniform2fv(u.lightColor,light)
    gl.uniform2f(u.extent,2*size/frameW,2*size/frameH)
    gl.uniform2f(u.center,offsetX,offsetY)
    gl.uniformMatrix3fv(u.orientation,false,orientation)
    gl.uniform1f(u.perspective,.14)
    gl.uniform1f(u.growth,progress)
    gl.uniform4fv(u.nucleus,nucleus)
    gl.uniform1f(u.time,time)
    gl.uniform2f(u.cadence,accent,seal)
    gl.drawArraysInstanced(gl.TRIANGLES,0,mesh.length/3,count)
    gl.disable(gl.CULL_FACE)
    gl.viewport(0,0,w,h)
    gl.invalidateFramebuffer(gl.FRAMEBUFFER,[gl.DEPTH_ATTACHMENT])
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.activeTexture(gl.TEXTURE2)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.activeTexture(gl.TEXTURE0)
    gl.disable(gl.DEPTH_TEST)
    gl.useProgram(lens.id)
    gl.bindVertexArray(lens.vao)
    gl.disable(gl.BLEND)
    const v=lens.uniforms
    gl.uniform1i(v.image,2)
    gl.uniform1i(v.background,3)
    gl.uniform1f(v.grainAmount,grainAmount)
    gl.uniform4f(v.crop,mapX,mapY,deltaX,deltaY)
    gl.uniform2f(v.center,centerX,centerY)
    gl.uniform2f(v.radius,2*size/w,2*size/h)
    gl.uniform3f(v.plane,...orientation.slice(6))
    // Focus follows the central plane in close-up. At rest the focus ring
    // slowly shifts across the arms, proportional to their actual depth.
    const [nx,ny,nz]=orientation.slice(6)
    const lean=Math.hypot(nx,ny)
    const anchor=(nx*centerX*w+ny*centerY*h)/(2*size*Math.max(nz,.21))
    const focusShift=anchor/Math.max(.5,1+.14*anchor)
    const rack=.46*Math.min(.31,lean)*Math.sin(time*.49-1.24)
    const macro=Math.max(0,Math.min(1,(zoom-1.09)/.72))
    // Stop down for a still portrait. Keep the centre crisp and cap the
    // defocus at the farthest tip even when the crystal is tilted steeply.
    const focus=portrait?.012:.78*focusShift+rack*(.76-.42*macro)*Math.min(1,progress+.16)
    const aperture=portrait?.184/Math.max(.29,lean):size/680*(1+.23*macro)
    gl.uniform1f(v.aperture,aperture*filmScale)
    gl.uniform1f(v.focus,focus)
    gl.drawArrays(gl.TRIANGLES,0,3)

    gl.enable(gl.BLEND)
    gl.useProgram(sparks.id)
    gl.bindVertexArray(sparks.vao)
    gl.blendFunc(gl.ONE,gl.ONE)
    const s=sparks.uniforms
    gl.uniform1i(s.image,2)
    gl.uniform4f(s.crop,mapX,mapY,deltaX,deltaY)
    gl.uniform2f(s.center,centerX,centerY)
    gl.uniform2f(s.extent,2*size/w,2*size/h)
    gl.uniform1f(s.unitSize,size)
    gl.uniform1f(s.focus,focus)
    gl.uniform1f(s.aperture,aperture)
    gl.uniform1f(s.time,time)
    gl.uniform1f(s.growth,progress)
    gl.uniform1f(s.pulse,pulse)
    gl.uniform2f(s.cadence,accent,seal)
    gl.uniformMatrix3fv(s.orientation,false,orientation)
    gl.uniform1i(s.mode,0)
    gl.drawArraysInstanced(gl.POINTS,0,1,count)
    if(progress<1.09 && count){
      gl.uniform1i(s.mode,1)
      // A plate has far fewer instances than a fern. Keep the approaching
      // frost visible across both habits with a bounded number of points.
      const grains=Math.min(7,Math.max(1,Math.round(1840/count)))
      gl.drawArraysInstanced(gl.POINTS,0,grains,count)
    }
    gl.bindVertexArray(null)
  }
  return {setRecipe,draw,gl,get branches(){return branches},get count(){return count}}
}
