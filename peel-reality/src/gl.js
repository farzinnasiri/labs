// A small WebGL2 layer. No engine underneath: everything drawn on screen goes through these calls.
export let gl;
export const caps = {}, shared = {}; // shared: uniforms every program may ask for

export function initGL(canvas) {
  gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  caps.float = !!gl.getExtension('EXT_color_buffer_float');
  caps.floatLinear = !!gl.getExtension('OES_texture_float_linear');
  caps.aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  caps.timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  caps.maxSamples = gl.getParameter(gl.MAX_SAMPLES);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  return gl;
}

const SAMPLERS = () => ({ [gl.SAMPLER_2D]: gl.TEXTURE_2D, [gl.SAMPLER_CUBE]: gl.TEXTURE_CUBE_MAP, [gl.SAMPLER_2D_SHADOW]: gl.TEXTURE_2D });

export function program(name, vs, fs) {
  const p = gl.createProgram();
  const add = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, '#version 300 es\n' + src);
    gl.compileShader(s);
    gl.attachShader(p, s);
    return s;
  };
  const shaders = [add(gl.VERTEX_SHADER, vs), add(gl.FRAGMENT_SHADER, fs)];
  gl.linkProgram(p);
  let table = null, units = 0;
  const targets = SAMPLERS();
  const ready = () => {
    if (table) return;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = shaders.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p);
      throw new Error(`shader "${name}": ${log}`);
    }
    table = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const u = gl.getActiveUniform(p, i), loc = gl.getUniformLocation(p, u.name), key = u.name.replace('[0]', '');
      if (targets[u.type]) {
        const unit = units++, target = targets[u.type];
        gl.useProgram(p); gl.uniform1i(loc, unit);
        table[key] = (t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target, t.tex || t); gl.bindSampler(unit, t.sampler || null); };
      } else table[key] = {
        [gl.FLOAT]: (v) => (v.length ? gl.uniform1fv(loc, v) : gl.uniform1f(loc, v)), [gl.INT]: (v) => gl.uniform1i(loc, v), [gl.BOOL]: (v) => gl.uniform1i(loc, v ? 1 : 0),
        [gl.FLOAT_VEC2]: (v) => gl.uniform2fv(loc, v), [gl.FLOAT_VEC3]: (v) => gl.uniform3fv(loc, v), [gl.FLOAT_VEC4]: (v) => gl.uniform4fv(loc, v),
        [gl.FLOAT_MAT4]: (v) => gl.uniformMatrix4fv(loc, false, v),
      }[u.type];
    }
  };
  return {
    name,
    ready,
    use(...sets) { ready(); gl.useProgram(p); this.set(shared); for (const s of sets) this.set(s); return this; },
    set(values) { for (const k in values) { const f = table[k]; if (f) f(values[k]); } return this; },
  };
}

export function texture({ w, h, internal = gl.RGBA8, format = gl.RGBA, type = gl.UNSIGNED_BYTE, data = null, filter = gl.LINEAR, min = filter, wrap = gl.CLAMP_TO_EDGE, mips = false, aniso = 1 }) {
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texStorage2D(gl.TEXTURE_2D, mips ? 1 + Math.floor(Math.log2(Math.max(w, h))) : 1, internal, w, h);
  if (data) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, format, type, data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : min);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (aniso > 1 && caps.aniso) gl.texParameterf(gl.TEXTURE_2D, caps.aniso.TEXTURE_MAX_ANISOTROPY_EXT, aniso);
  if (mips && data) gl.generateMipmap(gl.TEXTURE_2D);
  return { tex, w, h, internal, format, type, mips, bytes: 0,
    upload(d) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, w, h, format, type, d); if (mips) gl.generateMipmap(gl.TEXTURE_2D); },
    mipmap() { gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D); },
    free() { gl.deleteTexture(tex); } };
}

// Render target with optional multisampling. Colour attachments are resolved into plain textures.
export function target(w, h, colors, { samples = 0, depth = false, depthTex = null } = {}) {
  const textures = colors.map((c) => texture({ w, h, ...c }));
  const resolve = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, resolve);
  textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.tex, 0));
  const bufs = textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i);
  gl.drawBuffers(bufs.length ? bufs : [gl.NONE]);
  const rbs = [];
  let draw = resolve;
  const rb = (attachment, internal) => {
    const r = gl.createRenderbuffer(); rbs.push(r);
    gl.bindRenderbuffer(gl.RENDERBUFFER, r);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, internal, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, r);
  };
  if (samples) {
    draw = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, draw);
    textures.forEach((t, i) => rb(gl.COLOR_ATTACHMENT0 + i, t.internal));
    gl.drawBuffers(bufs);
  }
  if (depth) rb(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24);
  if (depthTex) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTex.tex, 0);
  return { w, h, t: textures, fbo: draw, bufs,
    bind() { gl.bindFramebuffer(gl.FRAMEBUFFER, draw); gl.viewport(0, 0, w, h); return this; },
    resolve() {
      if (!samples) return;
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, draw); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, resolve);
      bufs.forEach((b, i) => {
        gl.readBuffer(b); gl.drawBuffers(bufs.map((x, j) => (i === j ? x : gl.NONE)));
        gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      });
      gl.drawBuffers(bufs);
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, draw);
      gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, depth ? [...bufs, gl.DEPTH_ATTACHMENT] : bufs);
    },
    free() { textures.forEach((t) => t.free()); rbs.forEach((r) => gl.deleteRenderbuffer(r)); gl.deleteFramebuffer(resolve); if (draw !== resolve) gl.deleteFramebuffer(draw); } };
}

export function mesh(attribs, indices, mode) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const buffers = attribs.map(({ loc, data, size, divisor = 0, usage }) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage || gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    if (divisor) gl.vertexAttribDivisor(loc, divisor);
    return b;
  });
  let ib = null;
  if (indices) { ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW); }
  gl.bindVertexArray(null);
  const count = indices ? indices.length : attribs[0].data.length / attribs[0].size;
  if (ib) buffers.push(ib);
  return { vao, buffers, count,
    draw(m = mode ?? gl.TRIANGLES, n = count, first = 0) { gl.bindVertexArray(vao); if (ib) gl.drawElements(m, n, gl.UNSIGNED_INT, first * 4); else gl.drawArrays(m, first, n); },
    instanced(m, verts, n) { gl.bindVertexArray(vao); gl.drawArraysInstanced(m, 0, verts, n); } };
}

let emptyVAO;
export function fullscreen(keepDepth) { emptyVAO ||= gl.createVertexArray(); gl.bindVertexArray(emptyVAO); if (!keepDepth) gl.disable(gl.DEPTH_TEST); gl.drawArrays(gl.TRIANGLES, 0, 3); }
export const FULLSCREEN_VS = `precision highp float;
out vec2 uv;
void main() { uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2. - 1., 0, 1); }`;

// --- vectors and matrices (column major) ---
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
export const mat = {
  mul(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  perspective(fovy, aspect, n, f) { const t = 1 / Math.tan(fovy / 2); return new Float32Array([t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, (2 * f * n) / (n - f), 0]); },
  ortho(l, r, b, t, n, f) { return new Float32Array([2 / (r - l), 0, 0, 0, 0, 2 / (t - b), 0, 0, 0, 0, -2 / (f - n), 0, -(r + l) / (r - l), -(t + b) / (t - b), -(f + n) / (f - n), 1]); },
  lookAt(eye, at, up = [0, 1, 0]) { const z = norm(sub(eye, at)), x = norm(cross(up, z)), y = cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]); },
};
