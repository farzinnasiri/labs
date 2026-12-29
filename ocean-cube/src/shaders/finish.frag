varying vec2 vUv;
uniform vec2 uSize;
uniform sampler2D uImage;
uniform sampler2D uGlow;
uniform sampler2D uHalo;
float tone(vec3 c){return dot(c,vec3(.26,.64,.10));}
vec3 antialias(vec2 uv) {
  vec2 d=1./uSize;
  vec4 sampleColor=texture2D(uImage,uv);
  vec3 c=sampleColor.rgb;
  if(sampleColor.a>.001){
    // Filter the projected footprint of compressed details, keeping
    // high-intensity reflections and the polished edge in focus.
    vec2 spread=d*vec2(1.09,1.64)*sampleColor.a;
    vec3 blur=.172*c;
    for(int i=1;i<=3;i++){
      vec2 r=spread*float(i);
      vec2 l=vec2(r.x,-r.y);
      float weight=.099-.015*float(i);
      blur+=weight*(texture2D(uImage,uv+r).rgb+texture2D(uImage,uv-r).rgb+
                    texture2D(uImage,uv+l).rgb+texture2D(uImage,uv-l).rgb);
    }
    float preserve=smoothstep(.29,.64,min(c.r,c.b));
    vec3 clear=mix(c,blur,sampleColor.a*(1.-.91*preserve));
    // Only the curved glass has a nonzero footprint. Sample opposite
    // shoulders of that footprint for the longer and shorter wavelengths.
    if(uRainbow==0.)return clear;
    vec2 spreadRGB=vec2(3.43,2.11)*d;
    vec2 ends=vec2(texture2D(uImage,uv-spreadRGB).r,texture2D(uImage,uv+spreadRGB).b);
    clear.rb+=uRainbow*clamp(ends-c.rb,vec2(-.34),vec2(.34))*(.86*sqrt(sampleColor.a));
    return clear;
  }
  float m=tone(c);
  float a=tone(texture2D(uImage,uv+vec2(-.65,.65)*d).rgb);
  float b=tone(texture2D(uImage,uv+vec2(.65,.65)*d).rgb);
  float e=tone(texture2D(uImage,uv+vec2(-.65,-.65)*d).rgb);
  float f=tone(texture2D(uImage,uv+vec2(.65,-.65)*d).rgb);
  float lo=min(m,min(min(a,b),min(e,f)));
  float hi=max(m,max(max(a,b),max(e,f)));
  if(hi-lo<max(.032,hi*.097))return c;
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
  vec3 roll=max(c-.792,vec3(0.));
  c=min(c,.792)+.213*(1.-exp(-roll*4.73));
  return c+vec3(.007,.012,.024)*(1.-smoothstep(.0,.48,tone(c)));
}
void main(){
  vec3 col=antialias(vUv);
  vec3 glow=texture2D(uGlow,vUv).rgb;
  vec3 halo=texture2D(uHalo,vUv).rgb;
  col+=glow*(.068+.184*uNight)+halo*(.056+.183*uNight);
  col=printCurve(col);
  float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  gl_FragColor=vec4(col+(grain-.5)*.011,1.);
}
