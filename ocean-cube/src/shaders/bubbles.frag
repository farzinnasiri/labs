uniform sampler2D uDepth;
uniform vec2 uSize;
varying vec4 vGlass;
varying vec3 vFlow;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  if(vGlass.y>1.5){
    vec2 along=vFlow.xy*dot(vFlow.xy,p);
    float taper=.29*(1.-dot(vFlow.xy,p));
    p=along+(p-along)*(vFlow.z+taper);
  }
  float r=length(p);
  if(r>1. || gl_FragCoord.z>texture2D(uDepth,gl_FragCoord.xy/uInteriorSize).r) discard;
  float opacity=vGlass.x;
  vec3 c=vec3(.87,.99,1.);
  float alpha=opacity;
  if(vGlass.y<.5){
    c=mix(vec3(.39,.89,.86),vec3(1.,.984,.75),fract(vGlass.w));
    alpha*=1.-smoothstep(.2,1.05,r);
  }else{
    float rim=smoothstep(.57,.91,r);
    float spec=1.-smoothstep(.13,.41,length(p-vec2(-.34,-.42)));
    float shine=smoothstep(.27,.98,p.y);
    float light=spec+.68*shine+.19*rim;
    float micro=1.-smoothstep(1.,6.,vGlass.z);
    c=mix(vec3(.025,.19,.28),vec3(.9,1.,1.),min(1.,light+.8*micro));
    c+=vec3(.08,.26,.25)*rim;
    alpha*=min(1.,.09+.61*rim+light+.55*micro)*(1.-smoothstep(.91,1.,r));
    if(vGlass.y>1.5){
      float cap=1.-smoothstep(.0,.61,length(p-.39*vFlow.xy));
      float streak=1.-smoothstep(.03,.38,length(p-vFlow.xy*dot(vFlow.xy,p)));
      c=vec3(.068,.27,.374)+vec3(.28,.39,.39)*rim+vec3(.97,1.,1.)*(cap+.54*streak+.48*shine+.46*micro);
      alpha=min(1.,.46+rim*1.17+light)*(1.-smoothstep(.77,1.,r))*opacity;
      c+=vec3(.77,.85,.82)*micro;
      c*=mix(white,vec3(.34,.71,1.),uNight);
      alpha*=1./sqrt(.48+.48*vFlow.z);
    }
  }
  gl_FragColor=vec4(c,alpha);
}
