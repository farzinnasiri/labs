varying vec2 vOld;
varying vec2 vNew;
float jacobian(vec2 p){
  vec2 a = dFdx(p), b = dFdy(p);
  return abs(a.x*b.y - a.y*b.x);
}
void main(){
  float intensity = min(7.,jacobian(vOld)/max(.000001,jacobian(vNew)));
  gl_FragColor = vec4(.174*intensity/(1.+.129*intensity), 0., 0., 1.);
}
