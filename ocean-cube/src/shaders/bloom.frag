varying vec2 vUv;
uniform sampler2D uSource;
uniform vec2 uOffset;
vec3 glow(vec2 p) {
  vec3 c=texture2D(uSource,p).rgb;
  #ifdef ISOLATE
  float l=dot(c,vec3(.27,.57,.16));
  float hot=max(l,max(c.r,c.b)*.71);
  return c*smoothstep(.922-uNight*.405,1.33-uNight*.41,hot);
  #else
  return c;
  #endif
}
void main(){
  vec2 d=uOffset;
  vec3 col;
  #ifdef ISOLATE
    col=(glow(vUv+d)+glow(vUv-d)+glow(vUv+vec2(-d.x,d.y))+glow(vUv+vec2(d.x,-d.y)))*.25;
  #else
    col=glow(vUv)*.22;
    col+=(glow(vUv-d*1.35)+glow(vUv+d*1.35))*.26;
    col+=(glow(vUv-d*3.13)+glow(vUv+d*3.13))*.13;
  #endif
  gl_FragColor=vec4(col,1.);
}
