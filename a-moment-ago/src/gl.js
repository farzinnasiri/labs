// The few pieces of WebGL 2 that are needed, and nothing else.
export function context(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance', desynchronized: false });
  if (!gl || !gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;
  gl.getExtension('OES_texture_float_linear'); return gl;
}
export function kit(gl) {
  const FSQ = '#version 300 es\nout vec2 u;void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);u=p;gl_Position=vec4(p*2.-1.,0.,1.);}', none = gl.createVertexArray();
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const program = (fs, vs = FSQ) => {
    const p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, vs), b = sh(gl.FRAGMENT_SHADER, '#version 300 es\nprecision highp float;precision highp int;\n' + fs); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error((gl.getShaderInfoLog(a) || '') + (gl.getShaderInfoLog(b) || '') + (gl.getProgramInfoLog(p) || ''));
    const loc = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const q = gl.getActiveUniform(p, i), k = q.name.replace('[0]', ''); loc[k] = { l: gl.getUniformLocation(p, q.name), t: q.type, a: q.size > 1 }; }
    return { p, loc };
  };
  const set = (pr, un) => {
    gl.useProgram(pr.p); let unit = 0; for (const k in un) { const q = pr.loc[k]; if (!q) continue; const v = un[k]; switch (q.t) {
      case gl.SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.t || v); gl.uniform1i(q.l, unit++); break;
      case gl.FLOAT: q.a ? gl.uniform1fv(q.l, v) : gl.uniform1f(q.l, v); break; case gl.INT: gl.uniform1i(q.l, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(q.l, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(q.l, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(q.l, v); break; } }
  };
  const into = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); gl.viewport(0, 0, t ? t.w : gl.drawingBufferWidth, t ? t.h : gl.drawingBufferHeight); };
  const full = (pr, un, to) => { into(to); set(pr, un); gl.bindVertexArray(none); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const target = (w, h, { half = true, mips = false, wrap = false } = {}) => {
    const t = gl.createTexture(), f = gl.createFramebuffer(), lv = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1; gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, lv, half ? gl.RGBA16F : gl.RGBA8, w, h);
    const wr = wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE; for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, wr], [gl.TEXTURE_WRAP_T, wr]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { t, f, w, h, mips };
  };
  const drop = (t) => { if (t) { gl.deleteTexture(t.t); gl.deleteFramebuffer(t.f); } }, mip = (t) => { gl.bindTexture(gl.TEXTURE_2D, t.t); gl.generateMipmap(gl.TEXTURE_2D); };
  const picture = (w = 1, h = 1, px = null) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px); for (const a of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, a, gl.LINEAR); for (const a of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, a, gl.CLAMP_TO_EDGE); return { t, w, h }; };
  const load = (t, src) => { gl.bindTexture(gl.TEXTURE_2D, t.t); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); t.w = src.videoWidth || src.width; t.h = src.videoHeight || src.height; };
  const blank = (t) => { gl.bindTexture(gl.TEXTURE_2D, t.t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255])); };
  return { blank, program, set, into, full, target, drop, mip, picture, load, none };
}
