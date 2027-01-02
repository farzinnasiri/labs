// The 84 x 48 display. Everything in the game is drawn here first; the world inside is this buffer standing up.
export const W = 84, H = 48, N = W * H;
const F = '0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649552250 0005030000 001C224100 0041221C00 14083E0814 08083E0808 0050300000 0808080808 0060600000 2010080402 3E5149453E 00427F4000 4261514946 2141454B31 1814127F10 2745454539 3C4A494930 0171090503 3649494936 064949291E 0036360000 0056360000 0814224100 1414141414 0041221408 0201510906 324979413E 7E1111117E 7F49494936 3E41414122 7F4141221C 7F49494941 7F09090901 3E4149497A 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F020C027F 7F0408107F 3E4141413E 7F09090906 3E4151215E 7F09192946 4649494931 01017F0101 3F4040403F 1F2040201F 3F4038403F 6314081463 0708700807 6151494543 007F414100 0204081020 0041417F00 0402010204 4040404040 0001020400 2054545478 7F48444438 3844444420 384444487F 3854545418 087E090102 0C5252523E 7F08040478 00447D4000 2040443D00 7F10284400 00417F4000 7C04180478 7C08040478 3844444438 7C14141408 081414187C 7C08040408 4854545420 043F444020 3C4040207C 1C2040201C 3C4030403C 4428102844 0C5050503C 4464544C44'.split(' ');
const glyph = {};
F.forEach((h, i) => { let c = h.match(/../g).map(x => parseInt(x, 16)); while (c.length > 1 && !c.at(-1)) c.pop(); while (c.length > 1 && !c[0]) c.shift(); if (!i) c = [0, 0]; glyph[String.fromCharCode(32 + i)] = c; });
// doubled strokes close the gaps in these two, so bold has its own
const BOLD = { M: [127, 127, 6, 12, 6, 127, 127], m: [124, 124, 4, 124, 124, 4, 124, 120] };

export class LCD {
  on = new Uint8Array(N);          // what the chip asked for
  level = new Float32Array(N);     // what the crystal is doing: it lags, which is the ghosting
  tall = new Uint8Array(N);        // how high a lit pixel stands in the world
  clear() { this.on.fill(0); this.tall.fill(0); }
  px(x, y, v = 1, t = 1) { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= W || y >= H) return; const i = y * W + x; if (v === 2) this.on[i] ^= 1; else this.on[i] = v; this.tall[i] = this.on[i] ? t : 0; }
  rect(x, y, w, h, v = 1, t = 1) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, v, t); }
  frame(x, y, w, h, t = 1) { this.rect(x, y, w, 1, 1, t); this.rect(x, y + h - 1, w, 1, 1, t); this.rect(x, y, 1, h, 1, t); this.rect(x + w - 1, y, 1, h, 1, t); }
  width(s, bold) { let n = 0; for (const c of s) n += bold && BOLD[c] ? BOLD[c].length + 1 : (glyph[c] || glyph['?']).length + 1 + (bold ? 1 : 0); return n - 1; }
  text(s, x, y, { bold = 0, v = 1, tall = 4, align = 0 } = {}) {
    if (align) x -= Math.round(this.width(s, bold) * align);
    for (const c of s) {
      const own = bold && BOLD[c], g = own || glyph[c] || glyph['?'], fat = bold && !own ? 1 : 0;
      for (let i = 0; i < g.length + fat; i++) { const b = (g[i] || 0) | (fat ? g[i - 1] || 0 : 0); for (let j = 0; j < 8; j++) if (b >> j & 1) this.px(x + i, y + j, v, tall); }
      x += g.length + 1 + fat;
    }
    return x;
  }
  step(dt) { const a = 1 - Math.exp(-dt / .045), b = 1 - Math.exp(-dt / .11); for (let i = 0; i < N; i++) { const d = this.on[i] - this.level[i]; this.level[i] += d * (d > 0 ? a : b); } }
}
