varying vec2 vUv;
uniform vec2 uSize;
uniform sampler2D uImage;
uniform sampler2D uGlow;
uniform sampler2D uHalo;
float tone(vec3 c){return dot(c,vec3(.26,.64,.10));}
vec3 antialias(vec2 uv) {
  vec2 d=1./uSize;
  vec3 c=texture2D(uImage,uv).rgb;
  float m=tone(c);
  float a=tone(texture2D(uImage,uv+vec2(-.65,.65)*d).rgb);
  float b=tone(texture2D(uImage,uv+vec2(.65,.65)*d).rgb);
  float e=tone(texture2D(uImage,uv+vec2(-.65,-.65)*d).rgb);
  float f=tone(texture2D(uImage,uv+vec2(.65,-.65)*d).rgb);
  float lo=min(m,min(min(a,b),min(e,f)));
  float hi=max(m,max(max(a,b),max(e,f)));
  if(hi-lo<max(.04,hi*.112))return c;
  vec2 axis=vec2((e+f)-(a+b),(b+f)-(a+e));
  axis=clamp(axis/(min(abs(axis.x),abs(axis.y))+.03+hi*.061),vec2(-5.),vec2(5.))*d;
  vec3 nearCol=(texture2D(uImage,uv+axis*.167).rgb+texture2D(uImage,uv-axis*.167).rgb)*.5;
  vec3 wide=nearCol*.5+.25*(texture2D(uImage,uv+axis*.48).rgb+texture2D(uImage,uv-axis*.48).rgb);
  float l=tone(wide);
  return mix(c,(l<lo||l>hi)?nearCol:wide,.68);
}
vec3 printCurve(vec3 c){
  c=max(c,vec3(0.));
  c=c*(1.15-.12*min(c,1.2))-.023;
  c=max(c,vec3(.0));
  c=mix(vec3(tone(c)),c,1.023);
  vec3 roll=max(c-.835,vec3(0.));
  c=min(c,.835)+.185*(1.-exp(-roll*5.45));
  return c+vec3(.007,.012,.024)*(1.-smoothstep(.0,.48,tone(c)));
}
void main(){
  vec3 col=antialias(vUv);
  vec3 glow=texture2D(uGlow,vUv).rgb;
  vec3 halo=texture2D(uHalo,vUv).rgb;
  col+=glow*(.068+.184*uNight)+halo*(.056+.183*uNight);
  col=printCurve(col);
  float grain=fract(52.982*.01*100.*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor=vec4(col+(grain-.5)*.009,1.);
}
