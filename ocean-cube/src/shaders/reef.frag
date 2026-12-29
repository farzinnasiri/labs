#ifdef FISH
varying vec3 vSpecies;
#endif
varying vec3 vPoint;
varying vec3 vNormal;
varying vec3 vPaint;
varying vec3 vInfo;
varying vec3 vLocal;
varying vec3 vTangent;
uniform mat4 uLightClip;
uniform sampler2D uShadow;

float shade(vec3 p, vec3 n){
  vec3 q = (uLightClip*vec4(p+n*.005+uSun*.004,1.)).xyz*.5+.5;
  float visible = 0.;
  for(int i=0;i<5;i++){
    float a = float(i)*2.39996;
    vec2 sampleUV = q.xy + vec2(cos(a),sin(a))*sqrt(float(i))*.0018;
    float depth = texture2D(uShadow,sampleUV).r;
    visible += .2*smoothstep(-.002,.0015,depth-q.z+.001);
  }
  return visible;
}

void main(){
  vec3 p=vPoint;
  vec3 eye=normalize(cameraPosition-p);
  vec3 n=normalize(vNormal);
  if(dot(n,eye)<0.)n=-n;
  vec3 paint = vPaint;
  float rough = 24.;
  float spec = .045;
  float glow = 0.;
  float translucency = .0;
  float occlusion = vInfo.z;
  #ifdef FISH
    // PATTERNS

  #else
    vec2 s = p.xz + vec2(.37,.84)*p.y;
    float type = vInfo.x;
    if(type<1.5){
      // A sand skin over dark, compacted, wet sediment at the cut edge.
      vec4 grain = noise4(s*294.);
      float mineral = noise(s*96.)*.13+noise(s*19.)*.18;
      float shell = smoothstep(.83,.97,grain.y);
      paint *= .63 + mineral + grain.x*.29 + shell*.23;
      paint *= 1. - .49*smoothstep(.76,.98,grain.z);
      n = normalize(n+.125*(grain.xyz-.5));
      spec=.14;
      rough=90.;
    }else if(type<2.5){
      vec4 grit=noise4(s*183.);
      vec4 patches=noise4(s*48.);
      float moss=noise(s*13.);
      n=normalize(n + (patches.xyz-.5)*.51 + .19*(grit.xyz-.5));
      paint *= (.49+.37*patches.w+.27*grit.y+.36*moss);
      paint = mix(paint,vec3(.31,.43,.28),smoothstep(.59,.87,moss)*max(n.y,0.));
    }else if(type<3.5){
      float polyp = smoothstep(.59,.86,noise(s*320.));
      paint *= .85+.25*noise(s*81.)+.29*polyp;
      paint *= vec3(1.081,.939,.928)*(.94+.28*noise(s*19.));
      vec3 pores=noise4(s*272.).xyz;
      n=normalize(n+.17*(pores-.5));
      occlusion*=.64+.39*smoothstep(-.72,-.1,p.y);
      glow = .137+polyp*.046;
      translucency=.17;
      spec=.15;
    }else if(type<4.5){
      translucency=.30;
      spec=.11;
    }else if(type<5.5){
      // Softly ribbed shell nacre, cooler as the angle becomes shallow.
      paint*=vec3(1.,.92,.88)*(.74+.22*noise(s*110.));
      paint+=vec3(.04,.078,.099)*pow(1.-sat(dot(n,eye)),2.);
      glow=.076;
      rough=47.;
      spec=.17;
    }else{
      paint*=.86+.25*noise(s*183.);
      glow=.104;
      spec=.06;
    }
  #endif

  // Sunlight is projected through the same animated water that draws the crest.
  float light=uShadows>0.?mix(1.,shade(p,n),uShadows):1.;
  float caustics=caustic(focusUV(p));
  float diffuse = max(dot(n,uSun),0.);
  float backlight = max(dot(-n,uSun),0.);
  float up=.5+.5*n.y;
  float facing = sat(dot(n,eye));
  float rim=pow(1.-facing,3.);
  vec3 ambient=mix(vec3(.215,.27,.39),vec3(.46,.606,.68),up)*occlusion;

  vec3 key = vec3(1.,.945,.84)*light*(diffuse+.10+translucency*backlight);
  #ifdef FISH
    ambient += vec3(.083,.068,.067)*up;
    key *= .55+caustics*1.72;
  #else
    if(vInfo.x<1.5){
      ambient*=vec3(.78,.826,.84);
      key *= .29+caustics*2.18;
    }else{
      key *= .37+caustics*2.3;
    }
  #endif
  vec3 col=paint * (ambient + glow + key);
  col+=spec*pow(max(0.,dot(n,normalize(eye+uSun))),rough)*light*(1.+caustics*4.);
  col+=vec3(.34,.88,.92)*rim*(.074+.06*up+glow*.42)*occlusion;
  col+=paint*translucency*(.32+.54*rim);
  // A narrow sand gully opens into a blue trench behind the two shelves.
  #ifndef FISH
    float trench=smoothstep(.0,.31,-p.y-.56)*smoothstep(-.5,.51,-p.z);
    col=mix(col,vec3(.006,.051,.131),trench*.87);
    if(vInfo.x<1.5 && abs(vNormal.y)<.45){
      vec2 section=vec2(p.x+p.z,p.y);
      float height=sat((vInfo.z-.49)/.44);
      float bed=height+.075*sin(section.x*11.)+.047*cos(section.x*23.+.6);
      float seam=.091*exp(-sq((bed-.29)/.085))+.067*exp(-sq((bed-.64)/.073));
      vec3 strata=mix(vec3(.497,.438,.335),vec3(.884,.837,.664),height)-seam;
      vec2 cell=section*147.;
      vec4 grain=noise4(floor(cell)+.5);
      vec2 local=fract(cell)-.5+.29*(grain.xy-.5);
      float grit=1.-smoothstep(.14,.46,length(local));
      col=strata*(.888+.19*grain.z+.16*grit-.27*step(.91,grain.w));
      // Small oval inclusions, with a bright upper lip and a buried edge.
      vec2 grid=section*vec2(23.,31.);
      vec4 shell=noise4(floor(grid)+.5);
      vec2 q=fract(grid)-.5+.32*(shell.xy-.5);
      q.y+=q.x*(shell.z-.5);
      float stone=length(q*vec2(1.,1.24));
      vec3 mineral=mix(vec3(.42,.369,.27),vec3(.98,.944,.82),shell.z);
      col=mix(col,mineral+.37*q.y,(1.-smoothstep(.148,.26,stone))*step(.846,shell.w));
    }
  #endif
  if (p.y > sea(p.xz)+.005) col *= vec3(1.09,.92,.78);
  if(uNight>.0){
    float gleam=texture2D(uLume,toField(p.xz)).r;
    vec3 night=col*vec3(.118,.26,.46);
    night+=vec3(.006,.29,.45)*caustics*light*up*(.44+gleam);
    #ifdef FISH
      float flank=sat(1.-abs(n.y));
      vec3 lamp=mix(vec3(.095,.28,.59),vec3(.33,.51,.68),flank);
      night=col*lamp;
      night+=paint*vec3(.023,.16,.264)*smoothstep(.48,.91,paint.b);
      night+=paint*vec3(.36,.15,.13)*max(paint.r-paint.b,0.);
      night+=vec3(.09,.84,1.)*rim*(.45+.56*gleam);
      if(vInfo.x<.5 && vSpecies.x>=2.5)night+=paint*vec3(.09,.45,.6);
    #else
      float branching=1.-step(3.5,vInfo.x);
      float luminous=smoothstep(.35,.91,max(paint.r,max(paint.g,paint.b)));
      if(vInfo.x>2.5 && vInfo.x<4.5){
        float flecks=smoothstep(.43,.88,noise(p.xy*93.+p.z*117.));
        vec3 pigment=vec3(.062,.66,.85);
        pigment=mix(pigment,vec3(.46,.20,1.14),smoothstep(.0,.32,paint.b-paint.r));
        pigment=mix(pigment,vec3(.95,.155,.39),smoothstep(.075,.57,paint.r-paint.b));
        pigment=mix(pigment,vec3(1.,.537,.193),smoothstep(.22,.62,paint.g-paint.b));
        float shimmer=.26+.43*flecks+.29*rim+.17*gleam+.074*sin(p.x*11.+p.z*6.+uTime*1.41);
        shimmer+=.26*light*diffuse+.31*smoothstep(.86,1.12,luminous);
        night+=pigment*luminous*shimmer*(.26+.65*branching);
      }
    #endif
    col=mix(col,night,uNight);
  }
  #ifdef FISH
  gl_FragColor = vec4(col,.33);
  #else
  gl_FragColor = vec4(col,vInfo.x>2.5 && vInfo.x<4.5?.66:1.);
  #endif
}
