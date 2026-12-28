import { initGL, gl, caps, shared, program, texture, target, mesh, fullscreen, FULLSCREEN_VS, mat, norm, sub } from './gl.js';
import { tessellate, ATLAS, rng } from './world.js';
import { buildBVH } from './bvh.js';
import { sunPaths } from './rays.js';
import { SUN, SUN_COLOR, ALBEDO } from './light.js';
import { Sheet } from './sheet.js';
import { backs, glyphs, equationAtlas, sourceTexture } from './print.js';
import * as G from './shaders.js';
import * as sound from './sound.js';
import shaderText from './shaders.js?raw';
import worldText from './world.js?raw';
import teapotText from './teapot.js?raw';
import lightURL from '/light.bin?url';
import causticsURL from '/caustics.bin?url';

const canvas = document.getElementById('view'), nothing = document.getElementById('nothing'), lines = [...nothing.children], say = document.getElementById('say');
const WORLD = 0, CLAY = 1, NORMAL = 2, WIRE = 3, POINT = 4, MATH = 5, CODE = 6, NOTHING = 7;
const EDGE = [[1, 1, 0.98, 1], [0.93, 0.9, 0.85, 1], [0.95, 0.96, 1, 1], [0.8, 0.88, 1, 0.9], [0.6, 0.65, 0.75, 0.6], [1, 0.98, 0.93, 1], [1, 0.45, 0.2, 1]];
const THICK = [0.0035, 0.011, 0.002, 0.003, 0.002, 0.003, 0.003];
const CORNERS = [[1, -1], [-1, -1], [1, 1], [1, -1], [-1, 1], [1, -1], [-1, -1]];
const S = { crowd: false, calm: 0, timers: [], from: [0.5, 0.5], gust: -99, open: 0, depth: 0, mode: 'peel', time: 0, sheets: [], scale: 1, stats: { cpu: 0, sim: 0, gpu: 0, frames: 0, layers: 0 } };

function fail(m) { const f = document.getElementById('fail'); f.textContent = m; f.hidden = false; canvas.hidden = true; }

async function boot() {
  if (!initGL(canvas) || !caps.float) return fail('This piece needs WebGL 2 with floating point render targets, which this browser does not provide.');
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); location.reload(); });
  const fonts = ['800 84px Archivo', '500 25px Archivo', '92px Mono'].map((f) => document.fonts.load(f));
  const load = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u + ': ' + r.status); return r.arrayBuffer(); }), light = load(lightURL), caust = load(causticsURL);
  const W = tessellate(), bvh = buildBVH(W);

  // Programs
  const P = {
    world: program('world', G.WORLD_VS, G.LIT_FS(false)), clay: program('clay', G.WORLD_VS, G.LIT_FS(true)), normal: program('normal', G.WORLD_VS, G.NORMAL_FS), wire: program('wire', G.WORLD_VS, G.WIRE_FS),
    point: program('point', G.POINT_VS, G.POINT_FS), math: program('math', G.WORLD_VS, G.MATH_FS), depth: program('depth', G.WORLD_VS, 'precision highp float; void main() {}'),
    sheet: program('sheet', G.SHEET_VS, G.SHEET_FS), edge: program('edge', G.SHEET_VS, G.EDGE_FS), cast: program('cast', G.CAST_VS, G.CAST_FS), dust: program('dust', G.DUST_VS, G.DUST_FS),
  };
  for (const [k, fs] of Object.entries({ sky: G.SKY_FS(false), claySky: G.SKY_FS(true), mathSky: G.MATH_SKY_FS })) P[k] = program(k, G.FAR_VS, fs);
  P.pile = program('pile', G.PILE_VS, G.PILE_FS); P.ray = program('ray', G.RAY_VS, G.RAY_FS); P.steam = program('steam', G.STEAM_VS, G.STEAM_FS); P.mote = program('mote', G.MOTE_VS, G.MOTE_FS); P.mirror = program('mirror', G.WORLD_VS, G.LIT_FS(false, true)); P.disc = program('disc', G.NEAR_VS, G.DISC_FS); P.mask = program('mask', G.MASK_VS, 'precision highp float; void main() {}');
  for (const [k, fs] of Object.entries({ code: G.CODE_FS, finish: G.FINISH_FS, blur: G.BLUR_FS, shade: G.SHADE_FS, multiply: G.MULTIPLY_FS, copy: G.COPY_FS, ring: G.RING_FS })) P[k] = program(k, FULLSCREEN_VS, fs);

  // The world, as triangles, as vertices, and as a tree for rays
  const world = mesh([{ loc: 0, data: W.pos, size: 3 }, { loc: 1, data: W.nor, size: 3 }, { loc: 2, data: W.uv, size: 4 }, { loc: 3, data: W.lm, size: 2 }, { loc: 4, data: W.info, size: 4 }]);
  const f32 = (a) => new Float32Array(a), solid = mesh([{ loc: 0, data: f32(W.one.pos), size: 3 }, { loc: 1, data: f32(W.one.nor), size: 3 }, { loc: 2, data: f32(W.one.uv), size: 4 }, { loc: 3, data: f32(W.one.lm), size: 2 }, { loc: 4, data: f32(W.one.info), size: 4 }], W.idx); // the same triangles with shared corners; the wireframe needs them separate
  { const h = new Float32Array(65536), d = new Float32Array(131072), r = rng(99); for (let i = 0; i < 65536; i++) h[i] = r(); for (let i = 0; i < 65536; i++) { d[i * 2] = h[i]; d[i * 2 + 1] = h[(((i >> 8) + 17) & 255) * 256 + ((i + 37) & 255)]; } shared.grain = texture({ w: 256, h: 256, internal: gl.RG16F, format: gl.RG, type: gl.FLOAT, data: d, wrap: gl.REPEAT }); }
  { S.shiny = []; let a = 0; for (const s of W.surfaces) { const n = s.nu * s.nv * 6; if (s.mat === 0) { const l = S.shiny.at(-1); if (l && l[0] + l[1] === a) l[1] += n; else S.shiny.push([a, n]); } a += n; } }
  const nv = W.verts.length / 11, va = new Float32Array(nv * 4), vb = new Float32Array(nv * 4), vc = new Float32Array(nv * 4), pa = new Float32Array(nv * 8), pb = new Float32Array(nv * 8), pc = new Float32Array(nv * 8);
  for (let i = 0; i < nv; i++) { const o = i * 11, g = (d, s, n) => d.set(W.verts.subarray(o + s, o + s + n), i * 4); g(va, 0, 4); g(vb, 4, 4); g(vc, 8, 3); for (const [d, q] of [[pa, va], [pb, vb], [pc, vc]]) { d.set(q.subarray(i * 4, i * 4 + 4), i * 8); d.set(q.subarray(i * 4, i * 4 + 4), i * 8 + 4); } }
  const cloud = mesh([{ loc: 0, data: va, size: 4 }, { loc: 1, data: vb, size: 4 }, { loc: 2, data: vc, size: 4 }], null, gl.POINTS), pile = mesh([{ loc: 0, data: pa, size: 4 }, { loc: 1, data: pb, size: 4 }, { loc: 2, data: pc, size: 4 }], null, gl.LINES), rays = (([a, b]) => mesh([{ loc: 0, data: a, size: 4 }, { loc: 1, data: b, size: 4 }], null, gl.LINES))(sunPaths(W, bvh));
  const floats = (texels) => { const h = Math.ceil(texels.length / 4096), d = new Float32Array(4096 * h); d.set(texels); return texture({ w: 1024, h, internal: gl.RGBA32F, type: gl.FLOAT, data: d, filter: gl.NEAREST }); };
  const nd = new Float32Array(bvh.count * 8), td = new Float32Array(bvh.ids.length * 20);
  for (let i = 0; i < bvh.count; i++) { nd.set(bvh.box.subarray(i * 6, i * 6 + 3), i * 8); nd[i * 8 + 3] = bvh.node[i * 2]; nd.set(bvh.box.subarray(i * 6 + 3, i * 6 + 6), i * 8 + 4); nd[i * 8 + 7] = bvh.node[i * 2 + 1]; }
  bvh.ids.forEach((t, i) => { for (let v = 0; v < 3; v++) td.set(W.pos.subarray(t * 9 + v * 3, t * 9 + v * 3 + 3), i * 20 + v * 4); td[i * 20 + 3] = W.info[t * 12]; td.set(W.lm.subarray(t * 6, t * 6 + 6), i * 20 + 12); });
  const nodes = floats(nd), tris = floats(td), albedos = new Float32Array(ALBEDO.flat());

  await Promise.all(fonts);
  const buf = new Uint32Array(await light), lightmap = texture({ w: ATLAS, h: buf.length / ATLAS, internal: gl.RGB9_E5, format: gl.RGB, type: gl.UNSIGNED_INT_5_9_9_9_REV, data: buf });
  const caustics = texture({ w: 256, h: 384, internal: gl.RGB8, format: gl.RGB, data: new Uint8Array(await caust), mips: true, aniso: 8 });
  const eq = await equationAtlas(), glyph = glyphs(), source = sourceTexture(shaderText, worldText, teapotText), program_ = Object.values(import.meta.glob('./*.js', { query: '?raw', import: 'default', eager: true })).join('');
  const n = (x) => x.toLocaleString('en-US');
  const WORDS = [['PICTURE', 'this side was never lit'], ['LIGHT', 'the same sun, falling on white paint'], ['DIRECTION', 'x is red, y is green, z is blue'], ['TRIANGLES', n(W.tris)], ['POINTS', `${n(nv)} of them`], ['MATH', `${n(W.surfaces.length)} surfaces`], ['TEXT', `the program: ${n(program_.length)} characters`]];

  // Sun
  const SM = 2048, sunDepth = texture({ w: SM, h: SM, internal: gl.DEPTH_COMPONENT24, format: gl.DEPTH_COMPONENT, type: gl.UNSIGNED_INT, filter: gl.LINEAR });
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const sunTarget = target(SM, SM, [], { depthTex: sunDepth });
  const mid = [0.3, 1.6, 0.6], sunVP = mat.mul(mat.ortho(-6.6, 5.6, -4.6, 4.6, 1, 34), mat.lookAt(mid.map((x, i) => x + SUN[i] * 16), mid));

  // Screen sized things
  let R = null;
  const layerFormat = { mips: true, aniso: 4 };
  function size() {
    const cw = innerWidth, ch = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2), cap = Math.min(1, Math.sqrt(3.7e6 / (cw * ch * dpr * dpr)));
    const w = Math.max(2, Math.round(cw * dpr * cap)), h = Math.max(2, Math.round(ch * dpr * cap)), fine = S.scale * (S.crowd ? Math.min(1, Math.sqrt(2.2e6 / (w * h))) : 1), lw = Math.round(w * fine), lh = Math.round(h * fine), aspect = cw / ch, soft = Math.min(1, Math.sqrt((S.crowd ? 1.3e6 : 2.1e6) / (lw * lh))), ww = Math.round(lw * soft), wh = Math.round(lh * soft);
    if (R && R.w === w && R.h === h && R.lw === lw) return;
    const old = R; canvas.width = w; canvas.height = h; const ms = Math.min(4, caps.maxSamples);
    if (old) { old.free.forEach((t) => t.free()); if (old.pictures) old.pictures.forEach((t) => t && t.free()); }
    const sh = 256, sw = Math.round(sh * Math.min(2.5, aspect)), f16 = { internal: gl.RGBA16F, type: gl.HALF_FLOAT };
    R = { w, h, lw, lh, ww, wh, aspect, px: h / 900, lpx: lh / 900, pictures: Array(8).fill(null), screen: target(w, h, [{}], { samples: ms, depth: true }),
      hdr: target(ww, wh, [{ ...f16, mips: true }], { samples: ms, depth: true }), ms: target(lw, lh, [{}], { samples: ms, depth: true }),
      cast: target(sw, sh, [f16]), mini: target(Math.round(lw * 0.45), Math.round(lh * 0.45), [{ ...f16, mips: true }], { depth: true }), miniOut: target(Math.round(lw * 0.45), Math.round(lh * 0.45), [layerFormat]), mirror: target(ww >> 1, wh >> 1, [{ ...f16, filter: gl.NEAREST }], { depth: true }), a: target(sw, sh, [f16]), b: target(sw, sh, [f16]), wa: target(sw >> 1, sh >> 1, [f16]), wb: target(sw >> 1, sh >> 1, [f16]), shade: target(sw, sh, [{}]) };
    R.free = [R.screen, R.mirror, R.mini, R.miniOut, R.hdr, R.ms, R.cast, R.a, R.b, R.wa, R.wb, R.shade];
    if (!old || Math.abs(old.aspect - aspect) > 0.004) {
      S.backs ||= backs(WORDS);
      for (let k = S.depth; k < 7; k++) freshSheet(k, aspect);
      held = null;
    }
  }
  const picture = (k) => (R.pictures[k] ||= k ? target(R.lw, R.lh, [layerFormat]) : target(R.ww, R.wh, [layerFormat]));

  const snap = (s) => sound.event('snap', { kind: s.kind, pan: Math.max(-1, Math.min(1, s.p[(s.key || 0) * 3] / R.aspect)) });
  // A gust crosses the room from the left. Every layer that shows answers when it gets there, at the place where it shows.
  const blow = (least = 4) => { if (S.time - S.gust < least) return; S.gust = S.time; const L = []; let from = -1; for (let k = S.depth; k < 7; k++) { const r = S.sheets[k].roll, to = r ? Math.min(1, -r.f / R.aspect + 0.1) : 1; L.push([k, Math.max(-0.9, Math.min(0.9, (from + to) / 2))]); from = to; if (!S.sheets[k].touched) break; } sound.event('gust', { layers: L }); };
  function freshSheet(k, aspect = R.aspect) {
    const old = S.sheets[k]; if (old) freeSheet(old);
    const s = (S.sheets[k] = new Sheet(k, aspect)); s.born = S.time;
    if (k > 0 && S.sheets[k - 1]) s.cover = S.sheets[k - 1]; if (S.sheets[k + 1]) S.sheets[k + 1].cover = s;
  }
  function freeSheet(s) { if (s.gpu) { gl.deleteVertexArray(s.gpu.vao); s.gpu.buffers.forEach((b) => gl.deleteBuffer(b)); gl.deleteVertexArray(s.edge.vao); s.edge.buffers.forEach((b) => gl.deleteBuffer(b)); s.gpu = null; } }
  function sheetMesh(s) {
    const D = gl.DYNAMIC_DRAW;
    if (!s.gpu) {
      s.gpu = mesh([{ loc: 0, data: s.p, size: 3, usage: D }, { loc: 1, data: s.normal, size: 3, usage: D }, { loc: 2, data: s.rest, size: 2 }, { loc: 3, data: s.bend, size: 1, usage: D }], s.indices);
      s.edgeP = new Float32Array(s.rim.length * 9); s.edgeN = new Float32Array(s.rim.length * 9);
      s.edge = mesh([{ loc: 0, data: s.edgeP, size: 3, usage: D }, { loc: 1, data: s.edgeN, size: 3, usage: D }]);
    }
    [s.p, s.normal, null, s.bend].forEach((d, i) => { if (d) { gl.bindBuffer(gl.ARRAY_BUFFER, s.gpu.buffers[i]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, d); } });
    const t = Math.max(THICK[s.kind] / 2, 0.55 / R.h * 2), E = s.edgeP, EN = s.edgeN; let c = 0;
    for (let i = 0; i < s.rim.length; i += 2) {
      const a = s.rim[i], b = s.rim[i + 1]; if (s.stuck[a] && s.stuck[b]) continue;
      for (const [k, q] of [[a, 1], [a, -1], [b, 1], [b, 1], [a, -1], [b, -1]]) { for (let e = 0; e < 3; e++) { E[c + e] = s.p[k * 3 + e] + s.normal[k * 3 + e] * q * t; EN[c + e] = s.normal[k * 3 + e]; } c += 3; }
    }
    gl.bindVertexArray(s.gpu.vao); s.seen(); gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, 0, s.shown, 0, s.shownCount); gl.bindVertexArray(null);
    s.edgeCount = c / 3; gl.bindBuffer(gl.ARRAY_BUFFER, s.edge.buffers[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, E, 0, c); gl.bindBuffer(gl.ARRAY_BUFFER, s.edge.buffers[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, EN, 0, c);
  }

  // Dust, letters and points that come loose at the peel front
  const MAXD = 1400, da = new Float32Array(MAXD * 4), db = new Float32Array(MAXD * 4), dv = new Float32Array(MAXD * 3), dk = new Uint8Array(MAXD), dust = mesh([{ loc: 0, data: da, size: 4, usage: gl.DYNAMIC_DRAW }, { loc: 1, data: db, size: 4, usage: gl.DYNAMIC_DRAW }]);
  let dn = 0;
  function shed(s) {
    const rate = s.feel.dust || 0; if (!rate) return;
    for (const k of s.brokeAt) for (let c = Math.floor(rate + Math.random()); c-- > 0 && dn < MAXD; ) {
      const i = dn++; const x = s.p[k * 3] + (Math.random() - 0.5) * 0.04, y = s.p[k * 3 + 1] + (Math.random() - 0.5) * 0.04;
      da.set([x, y, s.p[k * 3 + 2] + 0.01, 0.6 + Math.random() * 1.1], i * 4); db.set([x / R.aspect / 2 + 0.5, y / 2 + 0.5, s.kind + 0.99 * Math.random(), s.kind === 6 ? 15 : s.kind === 4 ? 2 + Math.random() * 3.5 : 1.5 + Math.random() ** 3 * 9], i * 4);
      const g = s.grab, a = Math.random() * 6.28, q = Math.random() * 0.5; dv.set([(g ? g.vx * 0.25 : 0) + Math.cos(a) * q, (g ? g.vy * 0.25 : 0) + Math.sin(a) * q + 0.2, Math.random() * 0.8], i * 3); dk[i] = s.kind;
    }
  }
  function moveDust(dt, real) {
    for (let i = 0; i < dn; i++) {
      const g = dk[i] === 4 ? 0.25 : 2.4; dv[i * 3 + 1] -= g * dt; const f = Math.exp(-dt * 1.4); for (let e = 0; e < 3; e++) { dv[i * 3 + e] *= f; da[i * 4 + e] += dv[i * 3 + e] * dt; }
      if ((da[i * 4 + 3] -= real) <= 0 || da[i * 4 + 1] < -1.1) { dn--; da.copyWithin(i * 4, dn * 4, dn * 4 + 4); db.copyWithin(i * 4, dn * 4, dn * 4 + 4); dv.copyWithin(i * 3, dn * 3, dn * 3 + 3); dk[i] = dk[dn]; i--; }
    }
  }

  // The wind: seconds since the last gust began, and its strength now
  const wind = () => { const a = S.time - S.gust; return a > 7 ? [99, 0] : [a, Math.min(1, a / 0.7) * Math.exp(-Math.max(0, a - 1.1) * 0.75)]; };

  // Camera: one, shared by every layer
  const look = { x: 0, y: 0, tx: 0, ty: 0 }; let cam;
  function camera(t) {
    // The more of the picture is open, the further the viewer may walk around the table
    const k = Math.max(1, 1.62 / R.aspect), reach = 0.11 + 0.17 * S.open, yaw = (0.045 + 0.13 * S.open) * Math.sin(t * (0.21 + 0.0 * S.open)) + look.x * reach, lift = 0.1 * Math.sin(t * 0.13 + 1) + look.y * (0.3 + 0.35 * S.open), dist = 10.2 - 0.5 * S.open;
    const at = [0.05 - 0.3 * Math.min(1, k - 1), 1.86, 0], eye = [at[0] + Math.sin(yaw) * dist, 2.75 + lift, Math.cos(yaw) * dist], fov = 2 * Math.atan(Math.min(0.95, 0.268 * Math.min(k, 1.6)));
    const VP = mat.mul(mat.perspective(fov, R.aspect, 0.8, 4000), mat.lookAt(eye, at)); cam = { eye, VP, invVP: invert(VP), pan: [-yaw / (fov * R.aspect), (2.75 + lift - at[1]) / dist / -fov] };
  }

  const blend = (on) => { if (on) { gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); } else gl.disable(gl.BLEND); };
  const depth = (on, func = gl.LESS) => { if (on) { gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(func); } else gl.disable(gl.DEPTH_TEST); };
  const common = () => ({ VP: cam.VP, eye: cam.eye, time: S.time, sunDir: SUN, sunCol: SUN_COLOR, sunVP, lightmap, caustics, gust: wind(), focus: [9.3, 9.5], ids: 0, shadowMap: sunDepth, shadowTaps: S.scale < 0.7 ? 6 : 12, invVP: cam.invVP, nodes, tris, albedos, tracing: S.scale < 0.6 ? 0 : 1, px: R.lpx, equations: eq.tex, widths: eq.widths, res: [R.lw, R.lh], pan: cam.pan });

  function drawShadow() {
    sunTarget.bind(); depth(true); blend(false); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    P.depth.use({ VP: sunVP, time: S.time, gust: wind() }); solid.draw(gl.TRIANGLES, W.solid); solid.draw(gl.TRIANGLES, W.loose - W.inside, W.inside); gl.disable(gl.POLYGON_OFFSET_FILL);
  }
  // Renders layer k of the scene. box limits the work to the part that is exposed.
  function drawLayer(k, box, mini) {
    const out = mini ? R.miniOut : picture(k), U = { ...common(), ids: mini ? 1 : 0, ...(k === WORLD ? { px: R.wh / 900 } : {}) }, T = mini ? R.mini : k === WORLD ? R.hdr : R.ms; if (k === WORLD && mini) U.mirror = R.mirror.t[0];
    if (box && k === WORLD && !mini) box = box.map((v, i) => Math.max(0, Math.floor((v * R.ww) / R.lw) + (i > 1 ? 2 : -1)));
    if (k === WORLD && !mini) { // reflections first, one ray for every four pixels
      R.mirror.bind(); depth(true); blend(false); gl.clearColor(0, 0, 0, -1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); mask(k); gl.colorMask(false, false, false, false); P.depth.use(U); solid.draw(); gl.colorMask(true, true, true, true); gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
      P.mirror.use(U); for (const [a, n] of S.shiny) solid.draw(gl.TRIANGLES, n, a); gl.depthMask(true); U.mirror = R.mirror.t[0];
    }
    if (box) { gl.enable(gl.SCISSOR_TEST); gl.scissor(...box); }
    if (k === CODE) {
      out.bind(); depth(false); blend(false); P.code.use({ ...U, world: R.miniOut.t[0], ids: R.mini.t[0], glyphs: glyph, source: source.tex, starts: source.starts, lengths: source.lengths }); fullscreen();
    } else {
      T.bind(); depth(true); blend(false);
      const bg = k === NORMAL ? [0.3, 0.36, 0.86, 1] : k === WIRE ? [0.018, 0.075, 0.42, 0.16] : k === POINT ? [0.006, 0.008, 0.016, 0.3] : [0, 0, 0, 1];
      gl.clearColor(...bg); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if (!mini) mask(k); const back = { [WORLD]: P.sky, [CLAY]: P.claySky, [MATH]: P.mathSky }[k];
      if (k === POINT) { gl.depthMask(false); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); P.point.use(U); cloud.draw(); blend(false); }
      else {
        // Depth first, so that each pixel is shaded once
        if (k <= CLAY || k === MATH) { gl.colorMask(false, false, false, false); P.depth.use(U); solid.draw(); gl.colorMask(true, true, true, true); gl.depthMask(false); gl.depthFunc(gl.LEQUAL); }
        [P.world, P.clay, P.normal, P.wire, null, P.math][k].use(U); (k === WIRE ? world : solid).draw(); if (k === NORMAL) { P.pile.use(U); pile.draw(); } if (k === CLAY) { gl.depthMask(false); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE); P.ray.use(U); rays.draw(); gl.disable(gl.BLEND); } }
      if (back) { gl.depthMask(false); gl.depthFunc(gl.LEQUAL); back.use(U); fullscreen(true); }
      T.resolve();
      if (k === WORLD) { T.t[0].mipmap(); out.bind(); depth(false); P.finish.use({ hdr: T.t[0], res: [out.w, out.h], taps: mini ? 0 : S.scale > 0.8 ? (S.crowd ? 20 : 30) : S.scale > 0.6 ? 18 : 0, time: S.time }); fullscreen(); if (!mini) { blend(true); P.steam.use(U); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); P.mote.use(U); gl.drawArrays(gl.POINTS, 0, 260); blend(false); } }
      else { gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo); gl.viewport(0, 0, R.lw, R.lh); depth(false); P.blit ||= program('blit', FULLSCREEN_VS, 'precision highp float; in vec2 uv; uniform sampler2D src; out vec4 color; void main() { color = texture(src, uv); }'); P.blit.use({ src: T.t[0] }); fullscreen(); }
    }
    gl.disable(gl.SCISSOR_TEST); if (mini || S.sheets[k].touched) out.t[0].mipmap();
  }
  // What of layer k can be seen? Nothing past the peel line of the sheet above, and nothing its own finished roll has carried away.
  function mask(k) {
    if (S.nomask) return; if (S.mode === 'ring') { const [a, b] = ringRadii(k); gl.colorMask(false, false, false, false); gl.depthFunc(gl.ALWAYS); P.disc.use({ radii: [a - 0.01, b + 0.01], aspect: R.aspect, from: S.from }); fullscreen(true); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LESS); return; }
    const quad = (d, f, side) => { P.mask.use({ line: [d[0], d[1], f], aspect: R.aspect, side }); gl.bindVertexArray(null); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }; gl.colorMask(false, false, false, false); gl.depthFunc(gl.ALWAYS);
    const above = k > S.depth ? S.sheets[k - 1] : null, own = S.sheets[k]; if (above) quad(above.dir, above.reach() + 0.06, 1);
    if (own.roll && own.roll.set) quad(own.roll.d, own.roll.f - own.roll.r * 2.1 - 0.06, -1);
    gl.colorMask(true, true, true, true); gl.depthFunc(gl.LESS);
  }
  function exposed(s) { // bounding box, in pixels, of what a sheet has let go of
    const { stuck, nx, ny, rest } = s; let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (let k = 0; k < s.n; k++) if (!stuck[k]) { const x = rest[k * 2], y = rest[k * 2 + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < x0) return [0, 0, 1, 1]; const m = 0.035, a = Math.max(0, Math.floor((x0 - m) * R.lw)), b = Math.max(0, Math.floor((y0 - m) * R.lh));
    return [a, b, Math.min(R.lw, Math.ceil((x1 + m) * R.lw)) - a, Math.min(R.lh, Math.ceil((y1 + m) * R.lh)) - b];
  }

  function drawFlapShadows(flaps) {
    R.cast.bind(); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); depth(false); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
    for (const s of flaps) { P.cast.use({ aspect: R.aspect, lift: 0, side: 1, picture: picture(s.kind).t[0], see: s.kind === WIRE || s.kind === POINT ? 0.75 : 0 }); s.gpu.draw(gl.TRIANGLES, s.shownCount); }
    blend(false); const pass = (src, dst, dir) => { dst.bind(); P.blur.use({ src: src.t[0], dir: [dir[0] / dst.w, dir[1] / dst.h] }); fullscreen(); };
    pass(R.cast, R.a, [0.7, 0]); pass(R.a, R.b, [0, 0.7]); pass(R.b, R.wa, [1.5, 0]); pass(R.wa, R.wb, [0, 1.5]); pass(R.wb, R.wa, [2.6, 0]); pass(R.wa, R.wb, [0, 2.6]);
    R.shade.bind(); P.shade.use({ tight: R.b.t[0], wide: R.wb.t[0] }); fullscreen();
  }

  // The way back: text first, then every layer inside the last, until the picture closes over them
  const RING = 6.4, ringRadii = (k) => { const t = S.time - S.ring, R1 = 1.17 * Math.hypot(R.aspect * Math.max(S.from[0], 1 - S.from[0]), Math.max(S.from[1], 1 - S.from[1])), // far enough to reach the furthest corner
     rad = (j) => { const a = Math.max(0, t - (6 - j) * 0.52) / 2.75; return a > 1 ? 9 : R1 * a * a * (1.6 - 0.6 * a); }; return [k ? rad(k - 1) : 0, rad(k)]; };
  function drawRings() {
    drawShadow(); const live = []; for (let k = 6; k >= 0; k--) { const [a, b] = ringRadii(k); if (b > 0 && a < 8) live.push([k, a, b]); }
    if (live.some(([k]) => k === CODE)) drawLayer(WORLD, null, true);
    for (const [k, , b] of live) { const r = b * 1.06 + 0.01, cut = (c, h, n) => { const lo = Math.max(0, Math.floor((c - h) * n)); return [lo, Math.min(n, Math.ceil((c + h) * n)) - lo]; }, [x, w] = cut(S.from[0], r / R.aspect, R.lw), [y, h] = cut(S.from[1], r, R.lh); drawLayer(k, [x, y, w, h]); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, R.w, R.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); depth(false); blend(true);
    for (const [k, a, b] of live) { P.ring.use({ src: picture(k).t[0], radii: [a, b], aspect: R.aspect, from: S.from, gap: k === CODE ? 0 : 0.12 }); fullscreen(); } blend(false);
    if (S.time - S.ring > RING) { S.mode = 'peel'; S.hintAt = S.time + 0.6; }
  }
  function render() {
    camera(S.time); if (S.mode === 'ring') return drawRings();
    const stack = []; for (let k = S.depth; k <= NOTHING; k++) { stack.push(k); if (k === NOTHING || !S.sheets[k].touched) break; }
    S.stats.layers = stack.length; const flaps = stack.filter((k) => k < NOTHING && S.sheets[k].touched).map((k) => S.sheets[k]);
    drawShadow(); const needs = stack.filter((k) => k < NOTHING); if (needs.includes(CODE)) drawLayer(WORLD, S.depth < CODE ? exposed(S.sheets[CODE - 1]).map((v, i) => Math.max(0, Math.floor(v * 0.45 + (i > 1 ? 9 : -4)))) : null, true);
    for (const k of needs) drawLayer(k, k > S.depth ? exposed(S.sheets[k - 1]) : null);
    for (const s of flaps) if (!s.print) s.setPrint(S.backs[s.kind].ratio, S.backs[s.kind].mid);
    const lid = (s) => (s.cover && !s.cover.gone && !s.cover.letGo ? s.cover.free : -1), stale = flaps.filter((s) => s.dirty || !s.gpu || s.cover?.dirty || s.lid !== lid(s)); for (const s of stale) { s.lid = lid(s); sheetMesh(s); } for (const s of flaps) s.dirty = false; if (flaps.length) drawFlapShadows(flaps);

    R.screen.bind(); gl.clearColor(0, 0, 0, 1); depth(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); blend(false);
    const base = stack[stack.length - 1]; if (base < NOTHING) { P.copy.use({ src: picture(base).t[0], level: 1 }); fullscreen(); if (flaps.length) { blend(true); P.multiply.use({ shade: R.shade.t[0] }); fullscreen(); } }
    blend(true);
    for (const s of flaps.slice().reverse()) {
      const k = s.kind, U = { aspect: R.aspect, side: 1, lift: 0.0015 * (7 - k), picture: picture(k).t[0], print: S.backs[k], ratio: S.backs[k].ratio, set: s.print, axis: s.axis, shade: R.shade.t[0], kind: k, time: S.time, res: [R.lw, R.lh], edge: EDGE[k], top: k === S.depth ? 1 : 0 };
      depth(true, gl.LEQUAL); P.sheet.use(U); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); s.gpu.draw(gl.TRIANGLES, s.shownCount); gl.cullFace(gl.FRONT); s.gpu.draw(gl.TRIANGLES, s.shownCount); gl.disable(gl.CULL_FACE);
      P.edge.use(U); if (s.edgeCount) s.edge.draw(gl.TRIANGLES, s.edgeCount);
    }
    if (dn) {
      gl.bindBuffer(gl.ARRAY_BUFFER, dust.buffers[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, da, 0, dn * 4); gl.bindBuffer(gl.ARRAY_BUFFER, dust.buffers[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, db, 0, dn * 4); depth(false);
      for (const k of new Set(dk.subarray(0, dn))) { P.dust.use({ aspect: R.aspect, px: R.px, picture: picture(k).t[0], glyphs: glyph, kind: k }); dust.draw(gl.POINTS, dn); }
    }
    blend(false); depth(false); R.screen.resolve(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, R.w, R.h);
    P.copy.use({ src: R.screen.t[0], level: Math.min(1, S.fade) }); fullscreen();
  }

  // Hands
  let held = null;
  const place = (e) => [((e.clientX / innerWidth) * 2 - 1) * R.aspect, 1 - (e.clientY / innerHeight) * 2];
  function find(x, y) {
    let best = null;
    for (let k = S.depth; k < NOTHING; k++) { const s = S.sheets[k]; if (s.letGo) { if (!s.touched) break; continue; }
      const X = Math.max(-R.aspect, Math.min(R.aspect, x)), i = s.pick(X, y, s.touched ? 1.5 : 1.2); if (i >= 0) { const z = s.p[i * 3 + 2], flat = s.stuck[i] === 1; if (flat && s.covered(i)) continue; if (!best || z > best.z + 0.03) best = { s, i, z }; if (flat) break; }
      if (!s.touched) break;
      // A sheet that is only just open is still the one being reached for, even if the hand lands on the gap beside its flap
      if (!s.roll && (s.count === 1 || s.free / s.n < 0.1) && s.uncovers(X, y)) { const j = best && best.s === s ? best.i : s.tip(X, y); return { s, i: j, z: s.p[j * 3 + 2] }; } }
    // Tape hanging loose somewhere else on its strip still answers a stroke from the edge
    const last = S.sheets[S.depth]; if (!best && S.depth === 6 && last && !last.letGo) { const i = last.pick(Math.max(-R.aspect, Math.min(R.aspect, x)), y, 999); if (i >= 0) return { s: last, i, z: last.p[i * 3 + 2] }; }
    // Nothing here to hold, or only text pinned under a roll: the hand takes the top roll
    const top = S.sheets.find((s, k) => k >= S.depth && !s.letGo);
    if (top && top.roll && (!best || (best.s.feel.strips && best.s !== top))) { const i = top.pick(x, y, 999); if (i >= 0) return { s: top, i, z: top.p[i * 3 + 2] }; }
    return best;
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (S.mode !== 'peel' || held || e.button) return; const [x, y] = place(e), f = find(x, y); sound.start(); if (!f) return; sound.event('touch', { pan: x / R.aspect });
    if (S.hint) { S.hint.s.drop(); S.hint = null; } S.hintAt = Infinity;
    f.s.hold(f.i, x, y); held = { s: f.s, id: e.pointerId, x, y }; canvas.setPointerCapture(e.pointerId); canvas.classList.add('held');
  });
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = place(e); look.tx = x / R.aspect; look.ty = y;
    if (!held || held.id !== e.pointerId || !held.s.grab) return; const g = held.s.grab; g.tx = x; g.ty = y; const dx = Math.abs(x - g.sx), dy = Math.abs(y - g.sy), m = Math.hypot(dx, dy); if (m > 0.02) held.s.curlDir = [0.25 + 0.75 * (dx / m), 0.25 + 0.75 * (dy / m)];
  });
  const letGo = (e) => {
    if (!held || held.id !== e.pointerId) return; const s = held.s, g = s.grab; held = null; canvas.classList.remove('held'); if (!g) return; const v = [g.fx, g.fy], tape = s.feel.strips ? s.strip[(s.key / s.nx) | 0] : -1, pulled = Math.hypot(g.tx - g.sx, g.ty - g.sy) > 0.8 * R.aspect, blink = pulled && g.frames < 8;
    // Leave it gently and it stays, half open. Flick it, or open it far enough, and it comes off.
    const fast = Math.hypot(v[0], v[1]) > 1.6, c = (x) => Math.max(-3, Math.min(3, x)), pinned = s.cover && !s.cover.gone && !s.cover.letGo; let off = false; // nothing slides out from under the sheet above it
    // Tape goes by what the hand did, not by how far the simulation got: on a slow machine a whole stroke can pass within a few frames
    if (tape >= 0 && pulled && !pinned && !s.loose[tape]) { for (const { q } of g.list) s.release(q); s.drop(); s.detach(tape, c(g.tx - g.sx), c(g.ty - g.sy)); off = true; } else s.drop();
    // The same for whole sheets: a long pull the simulation hardly saw takes off the sheet on top
    if (blink && !off) { const t = S.sheets.find((o) => !o.letGo); if (t && !t.feel.strips) { t.detach(0, c(g.tx - g.sx), c(g.ty - g.sy)); snap(t); S.owed = S.time + 0.7; if (t !== s) s.settle(); return; } }
    for (let i = 0; i < s.count; i++) if (!pinned && !s.loose[i] && s.freed[i] / s.size[i] > (fast ? 0.1 : s.count > 1 ? 0.4 : 0.72)) { s.detach(i, c(v[0]), c(v[1])); off = true; }
    // With every layer already open, a flick at the text takes the top roll with it instead
    if (pinned && fast && s.feel.strips) { const t = S.sheets.find((o) => !o.letGo); if (t !== s) { t.detach(0, c(v[0]), c(v[1])); snap(t); return; } }
    if (off) { snap(s); S.owed = S.time + 0.7; } else { s.settle(); if (s.roll) { sound.event('roll', { kind: s.kind, pan: s.p[s.key * 3] / R.aspect }); S.owed = S.time + 0.7; } }
  };
  canvas.addEventListener('pointerup', letGo); canvas.addEventListener('pointercancel', letGo); canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // An untouched sheet lifts one corner by itself, which is the only instruction given
  function hint() {
    if (S.hint) { const h = S.hint, a = (S.time - h.t) / 1.5, g = h.s.grab; if (!g || a >= 1) { h.s.drop(); S.hint = null; return; } const e = a * a * (3 - 2 * a); g.tx = g.sx - h.c[0] * 0.62 * e; g.ty = g.sy - h.c[1] * 0.46 * e; return; }
    if (held || S.time < S.hintAt || S.depth >= NOTHING) return; S.hintAt = Infinity; const s = S.sheets[S.depth]; if (s.touched) return;
    const c = CORNERS[S.depth], k = (c[1] > 0 ? s.ny - 1 : 0) * s.nx + (c[0] > 0 ? s.nx - 1 : 0); s.hold(k, c[0] * R.aspect, c[1]); s.curlDir = [0.8, 0.6]; S.hint = { s, c, t: S.time };
  }

  function end() {
    S.mode = 'nothing'; S.owed = 0; held = null; dn = 0; canvas.classList.remove('held'); sound.event('nothing');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    document.title = '\u200b'; say.textContent = ''; S.timers.forEach(clearTimeout); nothing.className = ''; lines.forEach((l) => l.classList.remove('on')); nothing.hidden = false;
    // Each line is given its silence. From here on this page draws nothing: what can be read is ordinary text, set by the browser.
    S.timers = [1700, 4700, 7900].map((t, i) => setTimeout(() => { lines[i].classList.add('on'); say.textContent = lines[i].textContent; if (i) { nothing.classList.add('open'); nothing.focus({ preventScroll: true }); } }, t));
  }
  // The answer: everything comes back out of the point that was pressed, and text comes first
  function restart(x = innerWidth / 2, y = innerHeight / 2) {
    if (S.mode !== 'nothing' || !nothing.classList.contains('open')) return; S.timers.forEach(clearTimeout); nothing.className = 'gone'; nothing.blur(); S.timers = [setTimeout(() => { nothing.hidden = true; }, 800)];
    S.from = [x / innerWidth, 1 - y / innerHeight]; say.textContent = 'Everything comes back.'; document.title = 'Peel Reality'; S.depth = 0; for (let k = 0; k < 7; k++) freshSheet(k);
    S.mode = 'ring'; S.ring = S.time; S.fade = 1; S.hintAt = Infinity; sound.start(); sound.event('return'); S.rung = 7; last = performance.now(); schedule();
  }
  nothing.addEventListener('click', (e) => (e.detail ? restart(e.clientX, e.clientY) : restart()));
  addEventListener('keydown', (e) => { if (S.mode === 'nothing' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (!e.repeat) restart(); } });

  // GPU timing and automatic quality
  const queries = []; let busy = 0, slow = 16, count = 0, lastChange = 0, patience = 8;
  function measure(run) {
    if (!caps.timer) return run(); const q = queries.length < 4 ? gl.createQuery() : null; if (q) gl.beginQuery(caps.timer.TIME_ELAPSED_EXT, q); run(); if (q) { gl.endQuery(caps.timer.TIME_ELAPSED_EXT); queries.push(q); }
    while (queries.length && gl.getQueryParameter(queries[0], gl.QUERY_RESULT_AVAILABLE)) { const r = queries.shift(); if (!gl.getParameter(caps.timer.GPU_DISJOINT_EXT)) { const ms = gl.getQueryParameter(r, gl.QUERY_RESULT) / 1e6; S.stats.gpu = ms; } gl.deleteQuery(r); }
  }
  function adapt(interval) {
    if (S.fixed || S.time < 3) return; if (interval < 100) { slow += (interval - slow) * 0.04; busy += (S.stats.cpu - busy) * 0.04; } if (++count < 90 || S.time - lastChange < 2.5) return;
    // Judged by late frames that the CPU cannot explain. The GPU timer is no use for this: here it reports two to four times the wall time of the same work.
    const over = slow > 19.5 && busy < 11, steps = [1, 0.85, 0.72, 0.58, 0.45], i = steps.indexOf(S.scale), under = i > 0 && slow < 17.2 && S.time - lastChange > patience;
    if ((over && i < steps.length - 1) || under) { S.scale = steps[over ? i + 1 : i - 1]; if (under) patience *= 2; lastChange = S.time; // each climb back has to be earned for twice as long
      count = 0; slow = 16; for (const s of S.sheets) if (s.gpu) sheetMesh(s); size(); }
  }

  // Several versions of the world at once share the pixels one would get. Decided when the second sheet is touched, while nothing moves yet, and undone once a single one has been left in peace for a while.
  function crowded() {
    let n = 0; for (let k = S.depth; k < NOTHING; k++) if (S.sheets[k].touched) n++; const many = n > 1 || S.mode === 'ring';
    if (many) { S.crowd = true; S.calm = S.time; } else if (S.crowd && !held && S.time - S.calm > 1.5) S.crowd = false;
  }
  let last = performance.now(), raf = 0, warm = 1;
  const schedule = () => { if (!raf) raf = requestAnimationFrame((t) => { raf = 0; try { frame(t); } catch (e) { cancelAnimationFrame(raf); S.mode = 'failed'; crashed(e); } }); };
  function frame(now) {
    if (S.mode === 'nothing' || S.mode === 'failed' || document.hidden) return; schedule();
    if (S.crowd && now - last < 9.5) return; // on a 120 Hz display a crowd is drawn at every second refresh: an even 60 is calmer to look at than 120 with holes in it
    const interval = now - last, dt = Math.min(1 / 30, Math.max(0.001, interval / 1000)), t0 = performance.now(); last = now; S.time += dt; crowded(); size();
    if (warm < 7) { camera(S.time); if (warm === 1) { drawShadow(); drawLayer(0); drawLayer(0, null, true); } drawLayer(warm++); for (const k of ['sheet', 'edge', 'cast', 'dust', 'ring', 'blur', 'shade', 'multiply']) if (warm === 7) P[k].ready(); }
    else S.fade = Math.min(1, S.fade + dt / 0.7);
    const f = held ? 0.25 : 1; look.x += (look.tx * f - look.x) * (1 - Math.exp(-dt * 1.8)); look.y += (look.ty * f - look.y) * (1 - Math.exp(-dt * 1.8));
    { let o = 0; for (let k = S.depth; k < 7; k++) { const s = S.sheets[k]; if (s.roll) o++; } const goal = S.mode === 'peel' ? Math.min(1, o / 5) : 0; S.open += (goal - S.open) * (1 - Math.exp(-dt * 0.9)); }
    // Every sheet that is opened or thrown is owed a gust. It comes when the hand rests, so nobody who stops to look can miss it.
    if (S.mode === 'peel') { if (held) S.owed = S.owed && Math.max(S.owed, S.time + 0.7); else if (S.owed && S.time > S.owed && S.time - S.gust > 4) { S.owed = 0; blow(); } blow(S.open > 0.3 ? 9 : 15); }
    Sheet.gust = wind()[1]; hint(); let broke = 0, speed = 0, kind = S.depth;
    for (let k = S.depth; k < NOTHING; k++) { const s = S.sheets[k]; if (!s.touched) break; s.step(dt, S.time); if (s.letGo && (s.away = (s.away || 0) + interval / 1000) > 4) s.gone = true; shed(s); // off the screen within four seconds of real time, however slow the machine
      broke += s.broke; if (s.broke) kind = k; speed = Math.max(speed, s.speed); if (s.grab && held?.s === s && s.count === 1 && s.free / s.n > 0.93) s.bond.fill(0); }
    // A roll that has been pushed most of the way across has nothing left to hold on to
    const top = S.sheets.find((s, k) => k >= S.depth && !s.letGo); if (top && top.roll && top.roll.set && top.free / top.n > 0.72) { top.detach(0, top.dir[0] * 1.8, top.dir[1] * 1.8); snap(top); }
    S.stats.sim = performance.now() - t0; moveDust(dt, interval / 1000); { const s = S.sheets[Math.min(kind, 6)], k = s.key || 0, [age, g] = wind(); sound.update({ kind: s.kind, broke, speed, tension: s.tension, pan: Math.max(-1, Math.min(1, s.p[k * 3] / R.aspect)), depth: S.depth, gust: g, age }); }
    if (S.mode === 'ring') while (S.rung > 0 && S.time - S.ring > (7 - S.rung) * 0.52) sound.event('ring', { kind: --S.rung });
    while (S.depth < NOTHING && S.sheets[S.depth].gone) { freeSheet(S.sheets[S.depth]); S.sheets[S.depth].cover = null; S.depth++; S.hintAt = S.time + 1.1; }
    if (!dn) for (let k = 0; k < S.depth; k++) if (R.pictures[k]) { R.pictures[k].free(); R.pictures[k] = null; }
    if (S.depth >= NOTHING && !dn) return end();
    measure(render); S.stats.cpu = performance.now() - t0; S.stats.frames++; S.stats.interval = interval; adapt(interval);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { last = performance.now(); schedule(); } });
  { const s = new Sheet(0, 1.6), k = s.nx - 1; s.hold(k, 1.6, -1); for (let i = 0; i < 24; i++) { s.grab.tx -= 0.05; s.grab.ty += 0.03; s.step(1 / 60, i / 60); } s.drop(); s.settle(); for (let i = 0; i < 12; i++) s.step(1 / 60, i / 60); } // practise once, so that the first touch is not the slow one
  S.fade = 0; S.hintAt = 1.6; size(); schedule();
  window.peel = { S, render, sound, blow, caps, W, get R() { return R; }, gl };
}
function invert(m) { // general 4x4 inverse
  const a = Array.from({ length: 4 }, (_, r) => [...Array.from({ length: 4 }, (_, c) => m[c * 4 + r]), ...[0, 1, 2, 3].map((c) => (c === r ? 1 : 0))]);
  for (let i = 0; i < 4; i++) { let p = i; for (let r = i + 1; r < 4; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r; [a[i], a[p]] = [a[p], a[i]]; const d = a[i][i]; for (let c = 0; c < 8; c++) a[i][c] /= d; for (let r = 0; r < 4; r++) if (r !== i) { const f = a[r][i]; for (let c = 0; c < 8; c++) a[r][c] -= f * a[i][c]; } }
  const o = new Float32Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) o[c * 4 + r] = a[r][c + 4]; return o;
}
function crashed(e) { console.error(e); fail('Something failed: ' + e.message.slice(0, 200)); }
boot().catch(crashed);
