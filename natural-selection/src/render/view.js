import * as THREE from 'three';
import { COMMON, LIGHT, U, material } from './glsl.js';

const FS = 'out vec2 vUv; void main(){ vUv = position.xy*.5+.5; gl_Position = vec4(position.xy, 0., 1.); }';
const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

export class View {
  constructor(canvas, dpr) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', depth: false, stencil: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; this.renderer.autoClear = false; this.renderer.info.autoReset = false;
    this.scene = new THREE.Scene(); this.scene.matrixAutoUpdate = false;
    this.camera = new THREE.PerspectiveCamera(30, 1, 1, 420);
    this.dpr = dpr; this.shade = 0; this.scale = 1;
    // sky
    this.uMoon = { value: new THREE.Vector4(0.3, 0.4, -0.8, 0.04) };
    const sky = new THREE.Mesh(tri, material({ depthWrite: false, depthFunc: THREE.LessEqualDepth, uniforms: { uInv: { value: new THREE.Matrix4() }, uMoon: this.uMoon, uSunDisc: (this.uSunDisc = { value: new THREE.Vector3() }), uGrab: (this.uGrab = { value: new THREE.Vector2() }) },
      vertexShader: 'uniform mat4 uInv; out vec3 vD; void main(){ vec4 a = uInv*vec4(position.xy,1.,1.); vD = a.xyz/a.w - cameraPosition; gl_Position = vec4(position.xy, 1., 1.); }',
      fragmentShader: /* glsl */ `in vec3 vD; uniform vec4 uMoon; uniform vec3 uSunDisc; uniform vec2 uGrab;
      void main(){ vec3 d = normalize(vD); vec3 c = mix(uSkyLow, uSkyTop, 1. - exp(-max(d.y,0.)*9.)); float s = max(dot(d, uSunDisc), 0.);
        c += uSunCol*(pow(s,6.)*.07 + pow(s,30.)*.12 + pow(s,260.)*.3);
        float dr = uTime*.004*(1.+uRush*26.); for (int i = 0; i < 2; i++) { float hh = i == 0 ? .10 : .20; vec2 q = d.xz/(d.y + hh)*(i == 0 ? .85 : 1.5) + vec2(dr*(1.+float(i)), float(i)*7.); vec2 k = vec2(.55, 1.7); vec2 wq = q*k + .7*vec2(fbm2(q*k*.7), fbm2(q*k*.7+3.));
          float a0 = fbm2(wq), a1 = fbm2(wq + (uSunDisc.xz - d.xz)*.28); float w = smoothstep(.50,.74,a0)*smoothstep(.015,.10,d.y); float edge = clamp((a0 - a1)*3.4 + .42, 0., 1.);
          vec3 shade = mix(uSkyTop*.75 + uSkyLow*.32, uSkyLow*.8, .35), lite = uSunCol*(.36 + .5*pow(s, 5.)) + uSkyLow*.45; c = mix(c, mix(shade, lite, edge), w*(i == 0 ? .82 : .5)); }
        if (uNight > .001) { // stars wheel round a pole; each second is years, so they are drawn as arcs
          vec3 pole = normalize(vec3(.10,.62,-.78)), e1 = normalize(cross(pole, vec3(0.,1.,0.))), e2 = cross(e1, pole); float cp = acos(clamp(dot(d, pole), -1., 1.)), an = atan(dot(d, e2), dot(d, e1)) + uStars; float st = 0.;
          for (int i = 0; i < 2; i++) { float rk = (cp + float(i)*.37)*(i == 0 ? 95. : 150.), ri = floor(rk), hh = hash2(vec2(ri, 7. + float(i)*31.)); float cells = floor(14. + cp*40.), ak = (an/6.28318 + hh)*cells, ai = floor(ak); float s1 = hash2(vec2(ri*1.7 + 3., mod(ai, cells) + float(i)*57.)); float on = step(.80, s1), lane = exp(-pow((fract(rk) - .5)*(4.6 - 2.*s1), 2.)*3.2), arc = smoothstep(0.,.75, fract(ak))*smoothstep(1.,.96, fract(ak)); st += on*lane*arc*(.25 + 1.1*fract(s1*37.)); }
          c += vec3(.62,.74,1.)*st*.55*uNight*smoothstep(.0,.16,d.y); }
        float r = acos(clamp(dot(d, normalize(uMoon.xyz)),-1.,1.))/uMoon.w; if (r < 1.) { vec3 m = normalize(uMoon.xyz), x = normalize(cross(vec3(0,1,0),m)), y = cross(m,x); vec2 p = vec2(dot(d,x),dot(d,y))/uMoon.w; vec3 n = vec3(p, sqrt(max(0.,1.-dot(p,p)))); float g = fbm2(p*2.6+4.), g2 = fbm2(p*7.);
          float l = clamp(dot(n, normalize(mix(vec3(.65,.35,.55), vec3(sin(uStars*1.6), .18, -cos(uStars*1.6)*.9 + .1), uNight))),0.,1.); vec3 mc = mix(c, vec3(.92,.87,.80)*(.62+.6*g)*(.85+.3*g2)*(.1+l)*.95, mix(.45,.9,l)); mc *= 1. + uNight*.25; c = mix(c, mc, smoothstep(1.,.985,r)); }
        c += vec3(1.,.9,.7)*uGrab.y*.12*exp(-pow(max(r-1.,0.)*9.,1.))*step(1.,r);
        float sr = acos(min(1.,dot(d,uSunDisc)))/.034; c = mix(c, uSunCol*3.4 + vec3(.6), smoothstep(1.,.9,sr)); c += uSunCol*uGrab.x*.5*exp(-max(sr-1.,0.)*3.)*step(1.,sr);
        outColor = vec4(c,1.); }` }));
    sky.frustumCulled = false; sky.renderOrder = 20; this.sky = sky; this.scene.add(sky);
    // shadow
    const SZ = 2048; this.shadow = new THREE.WebGLRenderTarget(SZ, SZ, { depthBuffer: true, depthTexture: new THREE.DepthTexture(SZ, SZ, THREE.UnsignedIntType) });
    this.shadow.depthTexture.compareFunction = THREE.LessEqualCompare; this.shadow.depthTexture.minFilter = this.shadow.depthTexture.magFilter = THREE.LinearFilter; U.uShadowMap.value = this.shadow.depthTexture;
    this.sunCam = new THREE.OrthographicCamera(-30, 30, 22, -22, 1, 140);
    this.quadScene = new THREE.Scene(); this.quad = new THREE.Mesh(tri, null); this.quad.frustumCulled = false; this.quadScene.add(this.quad); this.ortho = new THREE.Camera();
    const pass = (fragmentShader, uniforms, full) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: full ? { ...U, ...uniforms } : uniforms, vertexShader: FS, fragmentShader: (full ? COMMON + LIGHT : 'precision highp float;') + 'in vec2 vUv; layout(location=0) out vec4 outColor;' + fragmentShader });
    this.water = pass(/* glsl */ `uniform sampler2D tC, tD; uniform mat4 uInv, uVP; uniform float uGrabSea; uniform vec4 uMoon;
      vec3 at(vec2 uv, float z){ vec4 a = uInv*vec4(vec3(uv,z)*2.-1.,1.); return a.xyz/a.w; }
      void main(){
        float z = texture(tD, vUv).r; vec3 col = texture(tC, vUv).rgb, ro = cameraPosition, far = at(vUv, 1.), rd = normalize(far - ro); float ts = z >= 1. ? 1e4 : length(at(vUv, z) - ro);
        float t0 = (-.03 - ro.z)/rd.z; vec3 P0 = ro + rd*t0; float w0 = uSea + wave(vec2(P0.x, 0.)); bool front = P0.y < w0 && t0 > 0.; float te; vec3 n; 
        if (front) te = t0; else { if (rd.y >= -1e-4) { outColor = vec4(col,1.); return; } te = (uSea - ro.y)/rd.y; for (int i=0;i<2;i++){ vec3 q = ro + rd*te; te = (uSea + wave(q.xz)*smoothstep(90.,30.,te) - ro.y)/rd.y; } }
        if (te > ts || te < 0. || te > 330.) { outColor = vec4(col,1.); return; }
        vec3 P = ro + rd*te; float ex = 0.;
        if (front) { n = vec3((vnoise(P.xy*1.3 + uTime*.35) - .5)*.10, (vnoise(P.xy*1.6 - uTime*.3 + 9.) - .5)*.10, 1.); }
        else { float e = .06 + te*.0025; vec2 f1 = P.xz*2.3 + uTime*vec2(.5,.33), f2 = P.xz*5.1 - uTime*vec2(.6,.2); float a = vnoise(f1)*.05 + vnoise(f2)*.02; float fade = smoothstep(70.,14.,te)*.55;
          n = normalize(vec3(-(wave(P.xz+vec2(e,0.))-wave(P.xz-vec2(e,0.)))/(2.*e) - (vnoise(f1+vec2(.1,0))*.05+vnoise(f2+vec2(.2,0))*.02 - a)*8.*fade, 1., -(wave(P.xz+vec2(0.,e))-wave(P.xz-vec2(0.,e)))/(2.*e) - (vnoise(f1+vec2(0,.1))*.05+vnoise(f2+vec2(0,.2))*.02 - a)*8.*fade)); }
        vec2 uv2 = vUv + (front ? n.xy*.045 : n.xz*vec2(.05,.035)*min(1., 26./te)); float z2 = texture(tD, uv2).r; float t2 = z2 >= 1. ? 1e4 : length(at(uv2, z2) - ro); vec2 uu = uv2; if (t2 < te + .02) { uu = vUv; t2 = ts; }
        vec3 bed = texture(tC, uu).rgb; float tx = t2; if (rd.y > 1e-3) tx = min(tx, (uSea - ro.y)/rd.y); float L = clamp(tx - te, 0., 60.), dep = max(0., uSea - P.y); if (!front) n = normalize(mix(vec3(0.,1.,0.), n, clamp(26./te, .22, 1.)));
        vec3 turb = mix(vec3(.050,.215,.225), vec3(.16,.25,.30), uSnow*.6); turb = mix(turb, vec3(.12,.24,.15), uDry*.5); float bright = dot(uSunCol, vec3(.33))*.42 + dot(uSkyTop, vec3(.33))*.8;
        float shaft = 0.; if (front) { float sx = P.x - uSun.x/max(.25,uSun.y)*(-dep); shaft = smoothstep(.45,.9, vnoise(vec2(sx*.55 + uTime*.07, uTime*.13)))*.9 + smoothstep(.5,.9,vnoise(vec2(sx*1.6 - uTime*.1, 3.)))*.4; shaft *= exp(-dep*.24); }
        vec3 T = exp(-L*vec3(.24,.085,.075)*.75); float midY = max(0., dep + max(0.,-rd.y)*min(L,8.)*.5); vec3 ins = turb*bright*(1.15*exp(-midY*.17) + .16)*(1. + shaft*.8);
        vec3 c = bed*T + ins*(1. - exp(-L*.13)) ; if (t2 > 9e3 && front) c = ins;
        if (front) { float m = abs(P0.y - w0); float px = fwidth(P0.y)*1.2; c += (uSkyLow*.75 + uSunCol*.15)*(smoothstep(.055 + px, .0, m)*.75 + smoothstep(.6,.0,m)*.10); c += uSkyLow*.03; c += uNight*(vec3(.30,.42,.60)*smoothstep(.05 + px, 0., m)*.55 + vec3(.010,.030,.045)*exp(-dep*.25)); c += vec3(1.,.85,.6)*uGrabSea*(smoothstep(.12+px,0.,m)*.9 + smoothstep(1.4,0.,m)*.12); }
        else { vec3 V = -rd, r = reflect(rd, n); r.y = abs(r.y); float fr = .025 + .975*pow(1. - max(dot(n,V),0.), 5.); vec3 sk = skyColor(normalize(r));
          vec3 q = P + r*(hash2(gl_FragCoord.xy)*.5); float st = .5, hit = 0.; vec3 rc = sk; for (int i = 0; i < 14; i++) { q += r*st; st *= 1.28; vec4 s = uVP*vec4(q,1.); vec2 su = s.xy/s.w*.5+.5; if (su.x<0.||su.x>1.||su.y>1.) break; float sz = texture(tD, su).r, sd = length(at(su, sz) - ro), qd = length(q - ro); if (sz < 1. && sd < qd && qd - sd < st*2.2) { rc = texture(tC, su).rgb; vec2 eg = smoothstep(0., .08, su)*smoothstep(1., .92, su); hit = eg.x*eg.y*smoothstep(75., 30., te); break; } }
          c = mix(c, mix(sk, rc, hit), clamp(fr*1.05, 0., 1.)); vec3 H = normalize(uSun + V); c += uSunCol*pow(max(dot(n,H),0.), 420.)*2.2*(1.-hit);
          float sh = smoothstep(.20,.0, L*max(-rd.y,.15)) * smoothstep(.3,.7, vnoise(P.xz*2.2 + uTime*.3)); c = mix(c, uSkyLow*.75 + uSunCol*.2, sh*.45); c += vec3(1.,.85,.6)*uGrabSea*.04; c = haze(c, P); }
        outColor = vec4(c, 1.); }`, { tC: { value: null }, tD: { value: null }, uInv: { value: new THREE.Matrix4() }, uVP: { value: new THREE.Matrix4() }, uGrabSea: (this.uGrabSea = { value: 0 }), uMoon: this.uMoon }, true);
    this.down = pass(`uniform sampler2D tC; uniform vec2 uPx; uniform float uFirst; void main(){ vec3 s = vec3(0.); for (int x=-1;x<=1;x+=2) for (int y=-1;y<=1;y+=2) { vec3 c = texture(tC, vUv + vec2(x,y)*uPx).rgb; if (uFirst > .5) { float l = max(c.r,max(c.g,c.b)); c *= smoothstep(.85, 1.9, l); c = min(c, vec3(9.)); } s += c; } outColor = vec4(s*.25, 1.); }`, { tC: { value: null }, uPx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.up = pass(`uniform sampler2D tC, tB; uniform vec2 uPx; void main(){ vec3 s = texture(tC, vUv).rgb*4.; for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) if (x!=0||y!=0) s += texture(tC, vUv + vec2(x,y)*uPx).rgb*(x==0||y==0?2.:1.); outColor = vec4(texture(tB, vUv).rgb + s/16.*.85, 1.); }`, { tC: { value: null }, tB: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.final = pass(/* glsl */ `uniform sampler2D tC, tB, tD; uniform mat4 uInv; uniform vec2 uRes; uniform vec4 uFocus, uWave; uniform vec3 uSunS; uniform float uFade, uFlash;
      vec3 aces(vec3 x){ return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      float dist(vec2 uv){ float z = texture(tD, uv).r; vec4 a = uInv*vec4(vec3(uv,z)*2.-1.,1.); return length(a.xyz/a.w - cameraPosition); }
      void main(){ vec2 uv0 = vUv; float asp = uRes.x/uRes.y; if (uWave.w > .001) { vec2 q = (vUv - uWave.xy)*vec2(asp,1.); float r = length(q), b = exp(-pow((r - uWave.z)*(11. - 6.*min(1.,uWave.z)), 2.)); uv0 -= normalize(q + 1e-5)/vec2(asp,1.)*b*.055*uWave.w; }
        vec3 c = texture(tC, uv0).rgb;
        if (uFocus.y > .01) { float d = dist(vUv), coc = clamp(abs(d - uFocus.x)/d*uFocus.y*26., 0., 12.); if (coc > .6) { vec3 s = c; float w = 1., r0 = hash2(gl_FragCoord.xy)*6.283; for (int i = 1; i < 22; i++) { float r = sqrt(float(i)/22.)*coc, a = float(i)*2.39996 + r0; vec2 u = vUv + vec2(cos(a),sin(a))*r/uRes*uRes.y/900.; float dd = dist(u), cc = clamp(abs(dd - uFocus.x)/dd*uFocus.y*26.,0.,12.); float k = dd < d - .8 ? smoothstep(0.,1.,cc - r + 1.) : 1.; s += min(texture(tC,u).rgb, vec3(6.))*k; w += k; } c = s/w; } }
        c += texture(tB, uv0).rgb*.05;
        if (uSunS.z > .001) { vec2 st = (uSunS.xy - vUv); float r0 = hash2(gl_FragCoord.xy), g = 0.; for (int i = 0; i < 18; i++) { vec2 u = vUv + st*(float(i) + r0)/18.*.92; float z = texture(tD, u).r; g += (z >= 1. ? 1. : 0.)*(1. - float(i)/22.); } g /= 11.; float dd = length(st*vec2(asp,1.)); c += uSunCol*g*uSunS.z*(.085*exp(-dd*2.4) + .014*exp(-dd*.8)); }
        if (uWave.w > .001) { vec2 q = (vUv - uWave.xy)*vec2(asp,1.); c += vec3(1.,.55,.22)*exp(-pow((length(q) - uWave.z)*16., 2.))*.35*uWave.w*smoothstep(-.06, .04, q.y); } vec2 q = vUv - .5; c *= 1. - dot(q,q)*.55; c = aces(c*1.12);
        c = pow(c, vec3(1./2.2)); float l = dot(c, vec3(.3,.6,.1)); c = mix(vec3(l), c, 1.16); c *= mix(vec3(.90,.98,1.10), vec3(1.05,1.0,.94), smoothstep(.12,.62,l)); c = mix(c, c*c*(3.-2.*c), .45); c += (vec3(.012,.006,.0) - vec3(.0,.004,.012))*(1.-l);
        c += (hash2(gl_FragCoord.xy + fract(uTime)*91.) - .5)*.009; c = mix(c, vec3(1.,.96,.88), min(1., uFlash)); c *= uFade; outColor = vec4(c, 1.); }`, { tC: { value: null }, tB: { value: null }, tD: { value: null }, uInv: { value: new THREE.Matrix4() }, uRes: { value: new THREE.Vector2() }, uFocus: { value: new THREE.Vector4(40, 0, 0, 0) }, uWave: { value: new THREE.Vector4(0, 0, 0, 0) }, uSunS: { value: new THREE.Vector3() }, uFade: { value: 1 }, uFlash: { value: 0 } }, true);
    this.resize();
  }

  resize() {
    const w = Math.max(2, innerWidth), h = Math.max(2, innerHeight), pw = Math.round(w * this.dpr), ph = Math.round(h * this.dpr); this.w = w; this.h = h;
    this.renderer.setPixelRatio(1); this.renderer.setSize(pw, ph, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.final.uniforms.uRes.value.set(pw, ph); this.pw = pw; this.ph = ph; this.alloc();
  }
  // The world is drawn at `scale` of the canvas and enlarged at the very end, so detail can move in steps too small to see.
  alloc() {
    const pw = Math.max(2, Math.round(this.pw * this.scale)), ph = Math.max(2, Math.round(this.ph * this.scale));
    for (const t of [this.main, this.wet, ...(this.mips || []), ...(this.ups || [])]) t?.dispose(); this.main?.depthTexture?.dispose();
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(pw, ph, { type: THREE.HalfFloatType, samples: this.samples ?? 4, depthTexture: new THREE.DepthTexture(pw, ph, THREE.UnsignedIntType) });
    this.wet = new THREE.WebGLRenderTarget(pw, ph, half); this.mips = []; for (let i = 1; i <= 6; i++) this.mips.push(new THREE.WebGLRenderTarget(Math.max(2, pw >> i), Math.max(2, ph >> i), half));
    this.ups = null; U.uA2C.value = (this.samples ?? 4) > 0 ? 1 : 0;
  }
  blit(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.quadScene, this.camera); }

  render(focusX, focusZ) {
    const r = this.renderer, cam = this.camera; r.info.reset(); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), inv = vp.clone().invert();
    // shadow, snapped to whole texels so edges do not crawl
    const s = this.sunCam, sun = U.uSun.value, span = this.shadowSpan || 30; s.left = -span; s.right = span; s.top = span * 0.8; s.bottom = -span * 0.8; const c = new THREE.Vector3(focusX, 1, focusZ);
    s.position.copy(c).addScaledVector(sun, 70); s.lookAt(c); s.updateMatrixWorld(); s.updateProjectionMatrix(); const tx = span * 2 / 2048, ty = span * 1.6 / 2048, l = c.clone().applyMatrix4(s.matrixWorldInverse);
    const o = new THREE.Vector3(0, 0, 0).applyMatrix4(s.matrixWorldInverse); const sx = o.x % tx, sy = o.y % ty; s.left += sx; s.right += sx; s.top += sy; s.bottom += sy; s.updateProjectionMatrix(); void l;
    U.uShadowMat.value.multiplyMatrices(s.projectionMatrix, s.matrixWorldInverse);
    const list = this.scene.children, vis = list.map((m) => m.visible), mats = list.map((m) => m.material); U.uShadowMap.value = null;
    list.forEach((m) => { if (m.userData.depth) { m.material = m.userData.depth; if (m.userData.only) m.visible = true; } else m.visible = false; });
    r.setRenderTarget(this.shadow); r.clear(true, true, false); r.render(this.scene, s);
    list.forEach((m, i) => { m.visible = vis[i]; m.material = mats[i]; }); U.uShadowMap.value = this.shadow.depthTexture;
    this.sky.material.uniforms.uInv.value.copy(inv);
    r.setRenderTarget(this.main); r.clear(true, true, false); r.render(this.scene, cam);
    const w = this.water.uniforms; w.tC.value = this.main.texture; w.tD.value = this.main.depthTexture; w.uInv.value.copy(inv); w.uVP.value.copy(vp); this.blit(this.water, this.wet);
    let src = this.wet; const d = this.down.uniforms; this.mips.forEach((m, i) => { d.tC.value = src.texture; d.uPx.value.set(0.5 / src.width, 0.5 / src.height); d.uFirst.value = i === 0 ? 1 : 0; this.blit(this.down, m); src = m; });
    this.ups ||= this.mips.slice(0, -1).map((m) => new THREE.WebGLRenderTarget(m.width, m.height, { type: THREE.HalfFloatType, depthBuffer: false }));
    const u = this.up.uniforms; let low = this.mips.at(-1); for (let i = this.mips.length - 2; i >= 0; i--) { u.tC.value = low.texture; u.tB.value = this.mips[i].texture; u.uPx.value.set(1 / low.width, 1 / low.height); this.blit(this.up, this.ups[i]); low = this.ups[i]; }
    const f = this.final.uniforms, sd = this.uSunDisc.value, sv = new THREE.Vector3().copy(cam.position).addScaledVector(sd, 200).project(cam); f.uSunS.value.set(sv.x * .5 + .5, sv.y * .5 + .5, sv.z < 1 ? Math.max(0, 1.4 - Math.max(Math.abs(sv.x), Math.abs(sv.y)) * .55) * (1 - this.shade) : 0); f.tC.value = this.wet.texture; f.tB.value = low.texture; f.tD.value = this.main.depthTexture; f.uInv.value.copy(inv); this.blit(this.final, null);
  }
}
