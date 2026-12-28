import { lidTable, aperture, tissue, lashes } from './anatomy.js'
import { grain, vessels, windowLight, lashShadow } from './maps.js'
import { cameraWidth, cameraHeight } from './presence.js'
import { exposureScale } from './quality.js'
import shared from './shaders/shared.glsl?raw'
import globeVert from './shaders/globe.vert?raw'
import globeFrag from './shaders/globe.frag?raw'
import lidVert from './shaders/lid.vert?raw'
import lidFrag from './shaders/lid.frag?raw'
import lashVert from './shaders/lash.vert?raw'
import lashFrag from './shaders/lash.frag?raw'
import exposureVert from './shaders/exposure.vert?raw'
import exposureFrag from './shaders/exposure.frag?raw'
import pigmentFrag from './shaders/pigment.frag?raw'

const floats = {
  uView: 4, uGaze: 4, uLid: 4, uTorch: 4, uMotion: 4, uSize: 2, uMirror: 2, uPresence: 2, uShutter: 4, uTear: 4,
}

function compile(gl, type, body) {
  const shader = gl.createShader(type)
  const define = type === gl.FRAGMENT_SHADER ? '#define FRAGMENT\n' : ''
  gl.shaderSource(shader, '#version 300 es\n' + define + shared + '\n' + body)
  gl.compileShader(shader)
  return shader
}

function layer(gl, vert, frag, shape, samplers) {
  const program = gl.createProgram()
  const shaders = [compile(gl, gl.VERTEX_SHADER, vert), compile(gl, gl.FRAGMENT_SHADER, frag)]
  for (const shader of shaders) gl.attachShader(program, shader)
  gl.linkProgram(program)
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  const vbo = gl.createBuffer()
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(shape.vertices), gl.STATIC_DRAW)
  const stride = shape.sizes.reduce((a,b) => a+b, 0) * 4
  let offset = 0
  for (const [location, size] of shape.sizes.entries()) {
    gl.enableVertexAttribArray(location)
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset)
    offset += size * 4
  }
  const ibo = gl.createBuffer()
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo)
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(shape.indices), gl.STATIC_DRAW)
  gl.bindVertexArray(null)
  const count = shape.indices.length

  const active = []
  function prepare() {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error([...shaders.map(shader => gl.getShaderInfoLog(shader)),
        gl.getProgramInfoLog(program)].filter(Boolean).join('\n'))
    }
    for (const shader of shaders) gl.deleteShader(shader)
    gl.useProgram(program)
    for (const [unit, name] of samplers.entries()) {
      const loc = gl.getUniformLocation(program, name)
      if (loc) gl.uniform1i(loc, unit)
    }
    for (const [name, size] of Object.entries(floats)) {
      const loc = gl.getUniformLocation(program, name)
      if (loc) active.push({loc, name, size})
    }
  }

  function draw(state) {
    gl.useProgram(program)
    gl.bindVertexArray(vao)
    for (const {loc, name, size} of active) {
      if (size === 2) gl.uniform2fv(loc, state[name])
      else gl.uniform4fv(loc, state[name])
    }
    gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0)
  }
  function dispose() {
    gl.deleteBuffer(vbo)
    gl.deleteBuffer(ibo)
    gl.deleteVertexArray(vao)
    gl.deleteProgram(program)
  }
  return { prepare, draw, dispose, triangles: count / 3 }
}

function boundTexture(gl, i) {
  gl.activeTexture(gl.TEXTURE0 + i)
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  return tex
}

function surfaceTexture(gl, i, source, repeat = false) {
  const tex = boundTexture(gl, i)
  const t = gl.TEXTURE_2D
  if (repeat) {
    gl.texImage2D(t, 0, gl.RGBA, 256, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, source)
  } else {
    gl.texImage2D(t, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
  }
  for (const side of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) {
    gl.texParameteri(t, side, repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE)
  }
  gl.texParameteri(t, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(t, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  gl.generateMipmap(t)
  return tex
}

// The irregularity of the pigment is attached to the fibres, independent
// of light, diameter and rotation. Resolve it once, before the first frame.
function preparePigment(gl, pass, source, image, spareUnit) {
  const {width,height} = image
  const t = gl.TEXTURE_2D
  const target = boundTexture(gl, spareUnit)
  gl.texImage2D(t,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
  for(const param of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(t,param,gl.CLAMP_TO_EDGE)
  const fbo=gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo)
  gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,t,target,0)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE) {
    gl.viewport(0,0,width,height)
    pass.draw({})
    gl.bindVertexArray(null)
    gl.useProgram(null)
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.generateMipmap(t)
    gl.texParameteri(t,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
    gl.bindTexture(t,null)
    gl.activeTexture(gl.TEXTURE0+3)
    gl.bindTexture(t,target)
    gl.deleteTexture(source)
  } else {
    gl.bindFramebuffer(gl.FRAMEBUFFER,null)
    gl.deleteTexture(target)
  }
  pass.dispose()
  gl.deleteFramebuffer(fbo)
}

function geometryTexture(gl, i) {
  boundTexture(gl, i)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1537, 1, 0, gl.RGBA, gl.FLOAT, lidTable())
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
}

async function material(name) {
  const img = new Image()
  img.src = import.meta.env.BASE_URL + 'materials/' + name + '.webp'
  await img.decode()
  return img
}

export async function makeRenderer(gl) {
  const maps = Promise.all(['orbit', 'fold', 'stroma'].map(material))
  const samplers = ['uBands','uOrbit','uFold','uStroma','uVessels','uWindow','uGrain','uVisitor','uShadow']
  const globe = layer(gl,globeVert,globeFrag,aperture(),samplers)
  const lids = layer(gl,lidVert,lidFrag,tissue(),samplers)
  const strands = lashes()
  const hair = layer(gl,lashVert,lashFrag,strands,samplers)
  const screen = {vertices: [-1,-1,3,-1,-1,3], indices: [0,1,2], sizes:[2]}
  const resolve = layer(gl,exposureVert,exposureFrag,screen,[...samplers,'uSharp'])
  const pigment = layer(gl,exposureVert,pigmentFrag,screen,samplers)
  // At rest we draw directly to the screen. Only moving frames need this
  // extra color target, and alpha doubles as a compact motion mask.
  const shutterBuffer = gl.createFramebuffer()
  const sharp = gl.createTexture()
  let targetWidth = 0, targetHeight = 0, available = true
  function beginExposure(width,height) {
    if (!available) return false
    gl.bindFramebuffer(gl.FRAMEBUFFER,shutterBuffer)
    if (targetWidth !== width || targetHeight !== height) {
      gl.activeTexture(gl.TEXTURE0+samplers.length)
      gl.bindTexture(gl.TEXTURE_2D,sharp)
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null)
      for (const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) {
        gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE)
      }
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,sharp,0)
      available = gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE
      if (!available) gl.bindFramebuffer(gl.FRAMEBUFFER,null)
      targetWidth = width
      targetHeight = height
    }
    return available
  }

  geometryTexture(gl, 0)
  surfaceTexture(gl, 4, vessels())
  surfaceTexture(gl, 5, windowLight())
  surfaceTexture(gl, 6, grain(), true)
  surfaceTexture(gl, 8, lashShadow(strands.roots))
  boundTexture(gl,7)
  const blank = new Uint8Array(cameraWidth*cameraHeight*4)
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,cameraWidth,cameraHeight,0,gl.RGBA,gl.UNSIGNED_BYTE,blank)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
  const photos = await maps
  const textures = photos.map((photo,i)=>surfaceTexture(gl,i+1,photo))
  for (const pass of [globe,lids,hair,resolve,pigment]) pass.prepare()
  preparePigment(gl,pigment,textures[2],photos[2],samplers.length)
  gl.disable(gl.DEPTH_TEST)
  gl.disable(gl.CULL_FACE)
  gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE)
  gl.clearColor(.05,.022,.021,1)

  const state = Object.fromEntries(Object.entries(floats).map(([k,n]) => [k, new Float32Array(n)]))
  function draw(frame,allowShutter=true,fullExposure=false) {
    const {view, gaze, lid, torch, motion} = frame
    const width = gl.drawingBufferWidth, height = gl.drawingBufferHeight
    state.uView.set(view)
    state.uGaze.set(gaze)
    state.uLid.set(lid)
    state.uTorch.set(torch)
    state.uMotion.set(motion)
    state.uPresence.set(frame.presence)
    state.uTear.set(frame.tear)
    state.uShutter.set(frame.shutter)
    const moving = frame.shutter.some(v=>Math.abs(v)*width/view[2]>1.45)
    // A fast, blurred frame has less recoverable high-frequency detail.
    // Cap only its intermediate image. Resolve back to the full canvas
    // without resizing the visible surface on each blink or saccade.
    const ratio = moving && !fullExposure ? exposureScale(width,height) : 1
    const expose = allowShutter && moving &&
      beginExposure(Math.round(width*ratio),Math.round(height*ratio))
    state.uSize[0] = expose ? targetWidth : width
    state.uSize[1] = expose ? targetHeight : height
    gl.viewport(0,0,state.uSize[0],state.uSize[1])
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.disable(gl.BLEND)
    globe.draw(state)
    gl.enable(gl.BLEND)
    state.uMirror[0] = 1
    hair.draw(state)
    state.uMirror[0] = 0
    gl.disable(gl.BLEND)
    lids.draw(state)
    gl.enable(gl.BLEND)
    hair.draw(state)
    if (expose) {
      gl.disable(gl.BLEND)
      gl.bindFramebuffer(gl.FRAMEBUFFER,null)
      state.uSize[0] = width
      state.uSize[1] = height
      gl.viewport(0,0,width,height)
      resolve.draw(state)
    }
    gl.bindVertexArray(null)
  }
  function setVisitor(pixels = blank) {
    gl.activeTexture(gl.TEXTURE0+7)
    gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,cameraWidth,cameraHeight,gl.RGBA,gl.UNSIGNED_BYTE,pixels)
  }
  return { draw, setVisitor, triangles: globe.triangles + lids.triangles + 2*hair.triangles }
}
