// Things drawn once with 2D canvas: the lettering on the back of each sheet, the glyph atlas and the equation atlas.
import { gl, texture } from './gl.js';
import equations from './equations.json';

const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d', { willReadFrequently: true })]; };
function upload(c, flip) {
  const t = texture({ w: c.width, h: c.height, mips: true, wrap: gl.CLAMP_TO_EDGE, aniso: 8, internal: gl.R8, format: gl.RED });
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RED, gl.UNSIGNED_BYTE, c); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}

// One line of print per sheet; the shader repeats it along the roll
export function backs(words) {
  return words.map(([word, fact]) => {
    const H = 128, big = '800 92px Archivo', small = '500 34px Archivo', [, m] = canvas(8, 8), wide = (font, t, stretch) => { m.font = font; m.fontStretch = stretch; return m.measureText(t).width; };
    const a = wide(big, word, 'expanded'), b = wide(small, fact, 'normal'), [c, g] = canvas(Math.ceil(a + b + 110), H);
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, H); g.fillStyle = '#fff'; g.textBaseline = 'alphabetic'; g.font = big; g.fontStretch = 'expanded'; g.fillText(word, 20, 97); g.font = small; g.fontStretch = 'normal'; g.fillText(fact, a + 58, 97);
    return Object.assign(upload(c, true), { ratio: c.width / H, mid: (20 + a / 2) / H });
  });
}

export function glyphs() {
  const cw = 60, ch = 112, [c, g] = canvas(cw * 16, ch * 6);
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.font = '92px Mono'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (let i = 0; i < 95; i++) g.fillText(String.fromCharCode(32 + i), ((i % 16) + 0.5) * cw, (Math.floor(i / 16) + 0.76) * ch);
  return upload(c, false);
}

export async function equationAtlas() {
  const H = 144, [c, g] = canvas(H * 16, H * 28), hMax = Math.max(...equations.map((e) => e.h)), wMax = Math.max(...equations.map((e) => e.w));
  const k = Math.min((H * 0.94) / hMax, (H * 15.6) / wMax), widths = new Float32Array(28).fill(1);
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  await Promise.all(equations.map(async (e, i) => {
    const im = new Image(); im.src = 'data:image/svg+xml,' + encodeURIComponent(e.svg.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ').replace(/(xmlns="[^"]*" )(.*?)xmlns="[^"]*"/, '$1$2')); await im.decode();
    widths[i] = (e.w * k) / H; g.drawImage(im, 0, i * H + (H - e.h * k) / 2, e.w * k, e.h * k);
  }));
  return { tex: upload(c, false), widths };
}

// The program's own source, cut up so that every material knows which passages draw it. Order matches MAT in world.js, then the sky.
export function sourceTexture(shaders, world, teapot) {
  const clean = (t) => t.replace(/[^\x20-\x7e]+/g, ' ').replace(/ {2,}/g, ' '), cut = (t, a, b) => { const i = t.indexOf(a), j = t.indexOf(b, i + a.length); if (i < 0 || j < 0) throw new Error('source passage not found: ' + a); return clean(t.slice(i, j)); };
  const look = (m) => cut(shaders, `if (m == ${m}`, 'else if (m =='), geo = (a, b) => cut(world, a, b), last = cut(shaders, 'else if (m == 14)', '  return o;');
  const revolve = geo('const revolve', 'const curve'), petals = geo('const branch', '  const m = add(vase'), tubes = geo('const tube', 'const basis');
  const parts = [look(0) + geo('put(MAT.table', '\n'), look(1) + geo('const archPoint', '  const lip'), look(2) + geo('export function bezierPatch', '// Catmull') + clean(teapot.slice(teapot.indexOf('export const POINTS'))), cut(shaders, 'vec3 teaGlass', '`;') + geo('  const cup =', '  // Lemons'), cut(shaders, 'export const STEAM_FS', '`;') + geo('put(MAT.tea', '\n'), look(5) + geo('const lemonAt', '  lemonAt('), look(6) + geo('if (cut) put', '\n'), look(7) + geo('  const vase', '  // Bougain') + revolve, look(8) + petals, look(9) + petals, look(10) + tubes, look(11) + geo('export function curtain', 'const bern'),
    cut(shaders, 'vec3 seaNormal', '`;') + cut(shaders, 'if (m == 12) {', '#ifdef') + geo('put(MAT.sea', '\n'), cut(shaders, '} else if (m == 13) {', '#ifdef') + geo('const ridge', '  ridge('), last + petals, look(1) + geo('put(MAT.sill', '\n'), cut(shaders, 'export const SKY =', '`;')];
  const s = parts.map((p) => p + ' ').join(''), h = Math.ceil(s.length / 1024), d = new Uint8Array(1024 * h).fill(32); for (let i = 0; i < s.length; i++) d[i] = s.charCodeAt(i);
  const lengths = parts.map((p) => p.length + 1), starts = []; lengths.reduce((a, l, i) => ((starts[i] = a), a + l), 0);
  return { tex: texture({ w: 1024, h, internal: gl.R8, format: gl.RED, data: d, filter: gl.NEAREST }), starts: new Float32Array(starts), lengths: new Float32Array(lengths) };
}
