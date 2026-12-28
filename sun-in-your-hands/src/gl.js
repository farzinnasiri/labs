// A full-screen triangle for each pass. Render targets use top-left coordinates
// throughout the pipeline and only the last pass flips into the display.
const vertexSource = `#version 300 es
out vec2 uv;
uniform bool display;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  if (display) p.y = 1. - p.y;
  gl_Position = vec4(p * 2. - 1., 0., 1.);
}`

export function compile(gl, label, fragmentSource) {
  const program = gl.createProgram()
  const shaders = []
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    shaders.push(shader)
  }
  gl.linkProgram(program)
  return () => {
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error([label, gl.getProgramInfoLog(program), ...shaders.map(s => gl.getShaderInfoLog(s))].join('\n'))
    }
    shaders.forEach(s => gl.deleteShader(s))
    const uniforms = Object.create(null)
    for (let i=0; i<gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(program, i)
      uniforms[name.replace(/\[0\]$/, '')] = gl.getUniformLocation(program, name)
    }
    return { program, uniforms }
  }
}

function makeTexture(gl, smooth, repeat) {
  const t = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, t)
  const filter = smooth ? gl.LINEAR : gl.NEAREST
  const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
  return t
}

async function loadTexture(gl, name, folder, signal, schedule) {
  const response = await fetch(import.meta.env.BASE_URL+folder+'/'+name+'.webp', { signal })
  if (!response.ok) throw new Error('Missing atlas '+name)
  const bitmap = await createImageBitmap(await response.blob(), {
    imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none'
  })
  try {
    if (schedule) await schedule()
    signal.throwIfAborted()
    const repeat = name === 'turbulence' || name === 'waves'
    const texture = makeTexture(gl,true,repeat)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
    if (repeat) {
      gl.generateMipmap(gl.TEXTURE_2D)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
    }
    return texture
  } finally {
    bitmap.close()
  }
}

// Both levels are real geometry. The compact set uses the same coordinate
// system, packed material IDs, 16-bit reflections and solar occlusion curves.
export async function atlas(gl, first, signal) {
  const names = ['normal','material','horizon','clouds','turbulence','mirror','waves']
  if (first) names.push('crests','shore')
  // During refinement, decode in parallel but upload at most once per frame.
  let previous = Promise.resolve()
  const schedule = () => previous = previous.then(() =>
    new Promise(resolve => requestAnimationFrame(resolve)))
  const maps = {}
  const results = await Promise.allSettled(names.map(async name => {
    const folder = first && name !== 'crests' && name !== 'shore' ? 'first' : 'atlas'
    maps[name+'Map'] = await loadTexture(gl,name,folder,signal,first ? null : schedule)
  }))
  signal.throwIfAborted()
  const error = results.find(r => r.status === 'rejected')
  if (error) {
    for (const t of Object.values(maps)) gl.deleteTexture(t)
    throw error.reason
  }
  return maps
}

export function target(gl, width, height, hdr) {
  const texture = makeTexture(gl, true, false)
  const buffer = gl.createFramebuffer()
  gl.texStorage2D(gl.TEXTURE_2D, 1, hdr ? gl.RGBA16F : gl.RGBA8, width, height)
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    throw new Error('Cannot create a render target')
  }
  return { texture, buffer, width, height, dispose() {
    gl.deleteTexture(texture)
    gl.deleteFramebuffer(buffer)
  }}
}

export function draw(gl, pass, output, parameters, inputs) {
  const { program, uniforms } = pass
  gl.useProgram(program)
  gl.bindFramebuffer(gl.FRAMEBUFFER, output?.buffer ?? null)
  gl.viewport(0,0,output?.width ?? gl.drawingBufferWidth,output?.height ?? gl.drawingBufferHeight)
  gl.uniform1i(uniforms.display, output ? 0 : 1)
  for (const [name,value] of Object.entries(parameters)) {
    if (!uniforms[name]) continue
    if (typeof value === 'number') gl.uniform1f(uniforms[name], value)
    else if (value instanceof Float32Array) gl.uniform4fv(uniforms[name], value)
    else gl.uniform2fv(uniforms[name], value)
  }
  let unit=0
  for (const [name, texture] of Object.entries(inputs)) {
    if (!uniforms[name]) continue
    gl.activeTexture(gl.TEXTURE0+unit)
    gl.bindTexture(gl.TEXTURE_2D,texture)
    gl.uniform1i(uniforms[name], unit++)
  }
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}
