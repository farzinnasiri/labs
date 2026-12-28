// Typesets the equations that src/world.js and src/shaders.js evaluate. MATH_FS places them by index.
import { mathjax } from 'mathjax-full/js/mathjax.js';
import { TeX } from 'mathjax-full/js/input/tex.js';
import { SVG } from 'mathjax-full/js/output/svg.js';
import { liteAdaptor } from 'mathjax-full/js/adaptors/liteAdaptor.js';
import { RegisterHTMLHandler } from 'mathjax-full/js/handlers/html.js';
import { AllPackages } from 'mathjax-full/js/input/tex/AllPackages.js';
import { writeFileSync } from 'node:fs';
const T = [
  String.raw`S(u,v)=\sum_{i=0}^{3}\sum_{j=0}^{3}B_i(u)\,B_j(v)\,P_{ij}`,
  String.raw`B_i(t)=\tbinom{3}{i}\,t^i(1-t)^{3-i}`,
  String.raw`x=r(v)\cos 2\pi u`,
  String.raw`z=-r(v)\sin 2\pi u`,
  String.raw`y=y(v)`,
  String.raw`z=R\,(1.18\cos\pi v`,
  String.raw`\rho=R\sin\pi v`,
  String.raw`f=0.17\sin(44u+1.1\sin 3v)`,
  String.raw`+\,0.07\sin(83u+2v+2)`,
  String.raw`+\,0.12\,(1-v)\sin(17u-1.3t+3v)`,
  String.raw`h(\mathbf x,t)=\sum_{k}\tfrac{0.11\,a_k}{|\mathbf k_k|}\,e^{\sin(\mathbf k_k\cdot\mathbf x_k+\omega_k t+\varphi_k)-1}`,
  String.raw`\omega_k=0.55\sqrt{9.8\,|\mathbf k_k|}`,
  String.raw`x=(2u-1)\,w(v)`,
  String.raw`w(v)=0.5\,s\,\sin^{1.15}(\pi v^{0.6})+0.003`,
  String.raw`(x-0.95)^2+(y-1.75)^2=2.75^2`,
  String.raw`E(\mathbf x)=\tfrac1\pi\int_{\Omega}L(\omega)\cos\theta\,d\omega`,
  String.raw`E_{\odot}=L_{\odot}\,V(\mathbf x)\max(\mathbf n\cdot\mathbf s,\,0)`,
  String.raw`z=z_0+(1.15-0.4v)\,f+g(u,v,t)`,
  String.raw`y=y_0+h\,n\,\sin\tfrac{\pi v}{2}\,\sin^{0.7}(\pi u)`,
  String.raw`y=-Rv\sin 2\pi u`,
  String.raw`x=Rv\cos 2\pi u`,
  String.raw`{}+0.2\cos^9\!\pi v)`,
  String.raw`{}\times(1+0.012\sin 10\pi u)`,
  String.raw`n=0.35+0.4\sum_{k=0}^{4}0.52^k\sqrt{\sin^2(3\cdot 2.03^k u+\varphi_k(v))+0.03}`,
  String.raw`r(h)=0.355+0.055\sin(5.2h-0.35)+0.12\,h^6`,
  String.raw`n_1\sin\theta_1=n_2\sin\theta_2`,
  String.raw`T=e^{-\sigma d}`,
];
const adaptor = liteAdaptor(); RegisterHTMLHandler(adaptor);
const doc = mathjax.document('', { InputJax: new TeX({ packages: AllPackages }), OutputJax: new SVG({ fontCache: 'none' }) });
const out = T.map((t) => { const s = adaptor.innerHTML(doc.convert(t, { display: true })); const [, , , w, h] = s.match(/viewBox="(\S+) (\S+) (\S+) (\S+)"/).map(Number); return { w, h, svg: s.replace(/width="[^"]*ex" height="[^"]*ex"/, `width="${Math.round(w / 8)}" height="${Math.round(h / 8)}"`).replace(/currentColor/g, '#fff') }; });
writeFileSync(new URL('../src/equations.json', import.meta.url), JSON.stringify(out));
console.log(out.map((o) => (o.w / o.h).toFixed(1)).join(' '), JSON.stringify(out).length);
