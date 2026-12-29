varying vec2 vOld;
varying vec2 vNew;
void main(){
  vec2 p = position.xy * 3.6;
  vec4 f = water(p);
  // Compress steep slopes before projecting. The collimated rays through
  // a breaker would otherwise make a hard, overbright ribbon on the bed.
  vec3 up=vec3(uFrame[0].y,uFrame[1].y,uFrame[2].y);
  vec2 gradient=f.gb-up.xz/up.y;
  vec2 bendSlope=gradient/(1.+1.68*length(gradient));
  vec2 n=wind(p,uTime)*.86+bendSlope*.43;
  n+=.038*sin(vec2(12.,17.)*p.yx + vec2(5.,-7.)*p - uTime*1.5);
  n+=.173*wind(p*2.39+.017*f.gb,uTime*.89);
  n*=1.-.94*smoothstep(.0,.98,uThermal.x);
  vec3 air=transpose(uFrame)*normalize(uWindowRay);
  vec3 ray=refract(-air,normalize(up+vec3(n.x,0.,n.y)),1./1.333);
  // Only the wave-induced deviation belongs in the texture. The
  // receivers already project along the mean refracted direction.
  vec2 bend=1.2*(ray+uSun).xz;
  vOld = p;
  vNew = p + bend * (1.13 + .25*(f.r-.57));
  gl_Position = vec4(vNew/1.8,0.,1.);
}
