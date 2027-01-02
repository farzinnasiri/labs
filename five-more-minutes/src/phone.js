import * as T from 'three';
import { CODEC, NOISE, GOBO, SKY } from './glsl.js';

export const LCD_Z = 7.8, LCD_CY = 15.3, PX = .375;
const inWin = `float wy=(27.05-vL.y)/24.26;float wx=mix(17.45,16.5,wy);bool win=wy>0.&&wy<1.&&abs(vL.x)<wx;
 {vec2 c=vec2(wx-.9,clamp(vL.y,3.7,26.15));vec2 q=vec2(abs(vL.x),vL.y)-c;if(win&&q.x>0.&&length(q)>.9)win=false;}`;

export function parse(buf) { // [u32 header length][json][geometry]
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), base = 4 + n; const out = {};
  for (const h of head) {
    const g = new T.BufferGeometry(), q = new Int16Array(buf, base + h.p, h.v * 4), N = h.nn === undefined ? null : new Int8Array(buf, base + h.nn, h.v * 4);
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(h.v * 3).map((_, i) => q[(i / 3 | 0) * 4 + i % 3] * h.s), 3));
    if (N) g.setAttribute('normal', new T.BufferAttribute(new Float32Array(h.v * 3).map((_, i) => N[(i / 3 | 0) * 4 + i % 3] / 127), 3));
    g.setIndex(new T.BufferAttribute(h.w === 4 ? new Uint32Array(buf, base + h.i, h.n) : new Uint16Array(buf, base + h.i, h.n), 1)); g.userData = h; out[h.name] = g;
  }
  return out;
}

export function makePhone(geo, tex, U) {
  const root = new T.Group(), keys = {};
  const mat = isKey => {
    const m = new T.MeshPhysicalMaterial({ color: 0xffffff, roughness: .4, metalness: 0, clearcoat: isKey ? .3 : .16, clearcoatRoughness: isKey ? .25 : .14 }); m.userData.hot = { value: new T.Vector3() };
    m.defines.ISKEY = isKey ? 1 : 0;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { nT: { value: tex.n }, mT: { value: tex.m }, scrT: { value: tex.scratch }, sunRoom: U.sunRoom, lampOn: U.lampOn, back: U.back, lift: U.lift, sunC: U.sunC, deskC: U.deskC, hot: m.userData.hot, bakeT: U.bakeT, bakeT2: U.bakeT2, bakeM: U.bakeM, bakeW: U.bakeW, bakeE: U.bakeE, bakeC: U.bakeC, mixT: U.mixT, });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL;varying vec3 vR;varying vec3 vNL;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL=position;vNL=normal;vR=(modelMatrix*vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vL;varying vec3 vR;varying vec3 vNL;uniform sampler2D nT,mT,scrT,bakeT,bakeT2;uniform float back,lift,bakeW,mixT;uniform vec3 deskC,hot,bakeE,sunC;uniform mat4 bakeM;uniform vec4 bakeC;uniform mat3 normalMatrix;${CODEC}${NOISE}${GOBO}
float cav,ringM,keyM,inkM,gold,front;`)
        .replace('#include <map_fragment>', `
 vec2 uv=vec2(vL.x/51.2+.5,vL.y/115.2+.5);front=smoothstep(.12,.3,vNL.z);vec4 nx=texture2D(nT,uv);vec4 mk=texture2D(mT,uv);cav=mix(1.,nx.b,front);ringM=mk.r*front;keyM=mk.g*front;inkM=mk.b*front;gold=0.;
 ${isKey ? '' : inWin + 'if(win&&vNL.z>.5)discard;'}
 float sc=texture2D(scrT,vL.xy/38.+.13).r,sc2=texture2D(scrT,vL.yx/61.+vL.z*.02).g;float sm=vn(vL.xy*.23+vL.z*.2)*.6+vn(vL.xy*.9)*.4;
 vec3 navy=mix(vec3(.0125,.0185,.050),vec3(.016,.023,.058),sm),silver=vec3(.37,.38,.40),col=navy;float ro=.37+.10*sm;
 if(ISKEY==1){col=vec3(.40,.41,.435);ro=.42+.08*sm;bool logo=false;vec3 inkc=vL.y>-6.&&abs(vL.x)<6.&&vL.y>-7.5?vec3(.03,.33,.66):vec3(.006,.022,.020);col=mix(col,inkc,min(1.,inkM*1.25));}
 else{col=mix(col,silver,ringM);ro=mix(ro,.34,ringM);col=mix(col,vec3(.72,.73,.75),inkM*step(vL.y,40.)*step(30.,vL.y));
  float seam=1.-smoothstep(.0,.25,abs(vL.z-front*99.-.0)-.1);
  // charging end: a pale insert with its socket and gold contacts
  float e=step(vL.y,-54.9);vec2 b=vec2(vL.x,vL.z+2.2);float ins=smoothstep(.12,-.12,max(abs(b.x)-15.+max(0.,-b.y)*.35,abs(b.y)-3.4))*smoothstep(-54.,-55.,vL.y)*step(vNL.z,.75);
  vec3 ic=vec3(.52,.53,.54);float hole=min(length(b-vec2(-7.4,0.))-1.55,min(length(b-vec2(5.2,.2))-1.15,length(b-vec2(9.6,.2))-.5));ic*=mix(.05,1.,smoothstep(-.05,.1,hole));
  float gd=max(abs(abs(b.x+1.)-1.3)-.85,abs(b.y)-1.5);gold=ins*smoothstep(.08,-.08,gd);ic=mix(ic,vec3(.80,.55,.20),gold);ic*=.35+.65*smoothstep(.0,.25,abs(max(abs(b.x)-15.+max(0.,-b.y)*.35,abs(b.y)-3.4)));col=mix(col,ic,ins);}
 col=mix(col,vec3(.030,.024,.018),(1.-cav)*.72);                         // grime lives in the seams
 float edge=smoothstep(.9,.45,vNL.z)*front*(1.-ringM)*(1.-keyM);          // rubbed corners
 col+=edge*vec3(.020,.024,.034)*smoothstep(.35,.8,sm+sc*.5);
 col+=vec3(.045,.05,.06)*sc*(ISKEY==1?.4:1.)*cav+vec3(.10)*pow(sc2,2.)*.5*(ISKEY==1?0.:1.);ro=clamp(ro-sc*.12+(1.-cav)*.35,.16,.95);
 float dust=step(.985,hash(floor(vL.xy*5.5)))*smoothstep(.16,.02,length(fract(vL.xy*5.5)-.5+.25*hash(floor(vL.xy*5.5+9.))))*(1.-keyM);col+=dust*.10;
 diffuseColor.rgb=col;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=ro;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=max(gold,ringM*.25*(ISKEY==1?0.:1.));')
        .replace('#include <normal_fragment_maps>', `{vec2 q=nx.rg*2.-1.;vec3 no=vec3(q,sqrt(max(.02,1.-dot(q,q))));vec3 nl=normalize(mix(normalize(vNL),no,front));
 float fw=fwidth(vL.x)+fwidth(vL.y);float k=.030*(1.-smoothstep(.06,.3,fw))*(ISKEY==1?.35:1.);vec2 gp=vL.xy*vec2(6.5)+vL.z*5.;nl.xy+=k*(vec2(vn(gp),vn(gp+37.))-.5)*2.;normal=normalize(normalMatrix*normalize(nl));}`)
        .replace('#include <lights_fragment_begin>', T.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );directLight.color*=gobo(vR)*mix(.35,1.,cav);'))
        .replace('#include <aomap_fragment>', `{float ao=mix(.12,1.,cav);float under=mix(smoothstep(-2.,26.,vR.y),1.,lift);ao*=mix(.45,1.,under);reflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=mix(.25,1.,cav)*mix(.6,1.,under);
 reflectedLight.indirectDiffuse+=diffuseColor.rgb*deskC*max(0.,-inverseTransformDirection(normal,viewMatrix).y)*.28;
 // in the hand it also catches the light coming back off the bedroom walls
 {vec3 wn=inverseTransformDirection(normal,viewMatrix);float fl=lift*dot(sunC,vec3(.3,.5,.2))*(.5+.5*dot(wn,normalize(vec3(-.5,.35,.8))));reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.84,.95,1.16)*fl*.066;vec3 h=normalize(normalize(vec3(-.55,.75,.5))+normalize(cameraPosition-vR));reflectedLight.indirectSpecular+=vec3(.9,.97,1.1)*fl*.013*pow(max(0.,dot(wn,h)),9.);}}`)
        .replace('#include <emissivemap_fragment>', `if(ISKEY==1)totalEmissiveRadiance+=hot*(1.-inkM*.9)*(.35+.65*cav);if(ISKEY==1)totalEmissiveRadiance+=vec3(.30,.62,.08)*back*.085*(1.-inkM*.93)*(.55+.45*cav);else totalEmissiveRadiance+=vec3(.30,.62,.08)*back*.05*(1.-cav)*step(vL.y,-4.);`)
        .replace('#include <opaque_fragment>', `if(bakeW>0.){float nv=dot(normalize(vNL),normalize(bakeE-vL));vec4 b=bakeM*vec4(vL-normalize(vNL)*.45*pow(1.-clamp(nv,0.,1.),2.),1.);vec2 q=(b.xy/b.w*.5+.5-bakeC.xy)/bakeC.zw;float w=bakeW*smoothstep(.02,.14,nv);if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.&&w>0.){vec3 k=dec(texture2D(bakeT,q).rgb);if(mixT>0.)k=mix(k,dec(texture2D(bakeT2,q).rgb),mixT);outgoingLight=mix(outgoingLight,k+totalEmissiveRadiance,w);}}
#include <opaque_fragment>
gl_FragColor.a=vViewPosition.z;`);
    };
    m.customProgramCacheKey = () => 'phone' + isKey; return m;
  };
  const bodyM = mat(false), keyM = mat(true), own = { navi: mat(true), c: mat(true) };
  for (const [n, g] of Object.entries(geo)) { const o = new T.Mesh(g, n === 'body' ? bodyM : own[n] || keyM); o.castShadow = o.receiveShadow = true; root.add(o); if (n !== 'body') { keys[n] = o; o.userData = { name: n, down: 0, v: 0, held: 0, c: g.userData.c, hot: own[n]?.userData.hot.value }; } else root.body = o; }

  // the clear window: same surface as the body, reflection only
  const lens = new T.Mesh(geo.body, new T.ShaderMaterial({
    uniforms: { ...U, scrT: { value: tex.scratch }, fade: { value: 1 } }, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor,
    vertexShader: 'varying vec3 vL,vR,vNL;void main(){vL=position;vNL=normal;vec4 w=modelMatrix*vec4(position,1.);vR=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
    fragmentShader: `precision highp float;varying vec3 vL,vR,vNL;uniform sampler2D scrT;uniform float fade,sunk,bakeW,mixT;uniform vec3 sunC,deskC;uniform sampler2D bakeT,bakeT2;uniform mat4 bakeM;uniform vec4 bakeC;uniform mat4 modelMatrix;${CODEC}${NOISE}${SKY}${GOBO}
void main(){if(vNL.z<.5)discard;${inWin}if(!win)discard;vec3 nl=normalize(vec3(vNL.xy*.55,1.));mat3 M=mat3(normalize(vec3(modelMatrix[0])),normalize(vec3(modelMatrix[1])),normalize(vec3(modelMatrix[2])));
 vec3 n=normalize(M*nl),v=normalize(vR-cameraPosition),r=reflect(v,n);float f=.04+.96*pow(1.-max(0.,-dot(v,n)),5.);
 vec2 uv=vec2(atan(r.x,-r.z)*.15915494+.5,asin(clamp(r.y,-1.,1.))*.31830989+.5);vec3 c=min(dec(textureLod(pano,uv,1.5).rgb),vec3(5.))*f;
 float s=texture2D(scrT,vL.xy/23.).r+.5*texture2D(scrT,vL.yx/41.+.3).g;float smudge=smoothstep(.45,.85,vn(vL.xy*.32+4.))*.5+.3*vn(vL.xy*1.7);float g=gobo(vR);
 vec3 h=normalize(sunRoom-v);c+=sunC*g*(pow(max(0.,dot(n,h)),60.)*.10*smudge+s*.018+smudge*.0035);c+=dec(textureLod(pano,uv,6.).rgb)*(s*.05+smudge*.012);
 // at rest, the sheen on the glass comes from the path-traced phone
 if(bakeW>0.){vec4 b=bakeM*vec4(vL,1.);vec2 q=(b.xy/b.w*.5+.5-bakeC.xy)/bakeC.zw;vec3 k=dec(texture2D(bakeT,q).rgb);if(mixT>0.)k=mix(k,dec(texture2D(bakeT2,q).rgb),mixT);c=mix(c,c*.5+max(k-vec3(.010,.012,.022),0.)*.85,bakeW);}
 // the border printed on the back of the window, which is what really frames the display
 vec2 hs=vec2(wx-.80,11.25),pc=abs(vec2(vL.x,vL.y-15.0))-hs+1.5;float bd=length(max(pc,0.))+min(max(pc.x,pc.y),0.)-1.5,aw=max(fwidth(bd),1e-3);float bo=smoothstep(-aw*.7,aw*.7,bd)*(1.-smoothstep(1.,7.,sunk));
 float e=min(wx-abs(vL.x),min(wy,1.-wy)*24.);c+=vec3(.02)*smoothstep(.35,.0,e);c+=bo*(vec3(.0045,.0055,.0095)+deskC*.006);gl_FragColor=vec4(c*fade,max((f+.05*smudge*.3),bo)*fade);}` }));
  // dark plate the display is mounted in
  const plate = new T.Mesh(new T.PlaneGeometry(38, 30).translate(0, LCD_CY, 5.4), new T.ShaderMaterial({ vertexShader: 'varying float z;void main(){vec4 v=modelViewMatrix*vec4(position,1.);z=-v.z;gl_Position=projectionMatrix*v;}', fragmentShader: 'varying float z;void main(){gl_FragColor=vec4(.006,.007,.010,z);}' })); root.add(plate); root.plate = plate;
  lens.renderOrder = 5; root.add(lens); root.lens = lens; root.keys = keys;
  return root;
}

export function scratchTexture() { // r: hairlines, g: few deep ones
  const c = new OffscreenCanvas(1024, 1024), g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024); g.globalCompositeOperation = 'lighter'; let s = 11; const R = () => (s = s * 16807 % 2147483647) / 2147483647;
  const line = (col, w, L, n) => { for (let i = 0; i < n; i++) { const x = R() * 1024, y = R() * 1024, a = R() * 6.28, l = L * (.2 + R() * R() * 1.6), b = (R() - .5) * l * .25; g.strokeStyle = col(R()); g.lineWidth = w * (.5 + R()); for (const ox of [-1024, 0, 1024]) for (const oy of [-1024, 0, 1024]) { const X = x + ox, Y = y + oy; if (X < -l || Y < -l || X > 1024 + l || Y > 1024 + l) continue; g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + Math.cos(a) * l * .5 - Math.sin(a) * b, Y + Math.sin(a) * l * .5 + Math.cos(a) * b, X + Math.cos(a) * l, Y + Math.sin(a) * l); g.stroke(); } } };
  line(r => `rgb(${30 + r * r * 190 | 0},0,0)`, 1.1, 170, 620); line(r => `rgb(${60 + r * 120 | 0},0,0)`, 1.3, 40, 700); line(r => `rgb(0,${90 + r * 165 | 0},0)`, 2, 150, 34);
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; t.colorSpace = T.NoColorSpace; return t;
}
