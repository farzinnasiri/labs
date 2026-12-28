varying vec2 vOld;
varying vec2 vNew;
void main(){
  vec2 p = position.xy * 3.6;
  vec4 f = water(p);
  // Compress steep slopes before projecting. The collimated rays through
  // a breaker would otherwise make a hard, overbright ribbon on the bed.
  vec2 bendSlope=f.gb/(1.+1.68*length(f.gb));
  vec2 n=wind(p,uTime)*.86+bendSlope*.26;
  n+=.038*sin(vec2(12.,17.)*p.yx + vec2(5.,-7.)*p - uTime*1.5);
  n+=.173*wind(p*2.39+.017*f.gb,uTime*.89);
  n*=1.-.94*smoothstep(.0,.98,uThermal.x);
  vec3 ray = refract(-uSun,normalize(vec3(n.x,1,n.y)),.75);
  vec2 bend = ray.xz/max(.38,-ray.y) + uSun.xz*.72;
  vOld = p;
  vNew = p + bend * (1.13 + .25*(f.r-.57));
  gl_Position = vec4(vNew/1.8,0.,1.);
}
