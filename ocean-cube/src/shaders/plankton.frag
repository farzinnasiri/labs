uniform vec2 uSize;
uniform sampler2D uDepth;
varying vec3 vGlow;
void main(){
  if(gl_FragCoord.z>texture2D(uDepth,gl_FragCoord.xy/uInteriorSize).x)discard;
  vec2 p=gl_PointCoord*2.-1.;
  float d=dot(p,p);
  float glint=1.84*exp(-97.*d)+.17*exp(-12.*d)+.04*exp(-3.9*d);
  gl_FragColor=vec4(vGlow*glint,0.);
}
