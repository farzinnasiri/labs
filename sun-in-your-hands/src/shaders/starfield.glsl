// Render the stars and the distant dust once per WebGL context. RGB stores
// the faint extended sky, alpha stores point-source energy on a different
// scale. This lets stars emerge by magnitude before the galactic plane.
float stars(vec2 p,float frequency,float power,float seed) {
  vec2 q=p*frequency+seed, cell=floor(q);
  vec2 r=vec2(hash(cell),hash(cell+84.34));
  vec2 delta=(fract(q)-.12-.76*r);
  float a=hash(cell-13.77);
  float rare=pow(a,72.);
  float sigma=(.000707)*frequency*(.774+1.23*rare);
  float z=dot(delta,delta)/sq(sigma);
  float center=exp(-z)+.048*rare*exp(-z*.065);
  return center*pow(a,power);
}
void main(){
  vec2 q=uv*vec2(3.28,1.93)-vec2(1.64,.907);
  vec2 a=mat2(.622,-.783,.783,.622)*q;
  a.y-=.151+.083*sq(a.x-.145);
  // The Milky Way is a sparse foreground over two much denser populations.
  // Differential extinction carves a long branching rift through those stars.
  vec2 drift=texture(turbulenceMap,a*vec2(1.11,2.32)).rg-.5;
  float dust=fbm(a*vec2(1.32,3.8)+drift*.171);
  float nebula=noise(a*vec2(3.83,6.42)+drift*.106);
  float cloud=fbm(a*vec2(8.81,10.64)+nebula*.088);
  float structure=noise(a*vec2(16.2,21.7)+drift*.226);
  float plane=a.y+.038*drift.x+.017*(cloud-.5);
  float band=exp(-abs(plane)*8.8);
  float bulge=.55+.45*cos((a.x-.199)*6.8);
  float core=exp(-abs(plane)*14.8)*bulge;
  float spine=plane+.011+.074*(dust-.47)+.023*(nebula-.5)+.011*(structure-.5);
  float filaments=spine+.037+.066*drift.x-.028*(cloud-.4);
  float rift=exp(-sq(spine/(.011+.033*cloud)))+.72*exp(-abs(filaments)*76.);
  float extinction=.07+.93*exp(-rift*2.7);
  float clouds=sq(max(0.,dust+.321*nebula+.29*cloud+.22*structure-.226));
  float density=extinction*(.91*band+.89*core)*(.52+.94*clouds);
  vec3 colour=mix(vec3(.543,.765,1.),vec3(1.,.839,.639),.67*core+.28*nebula);
  // Individual small stars are kept in the RGB map with the distant glow.
  // Keeping them out of the foreground alpha channel delays them until dark.
  float clusters=stars(q,338.,4.18,61.7)*.127+stars(q,487.,7.53,79.8)*.173;
  float grain=pow(hash(gl_FragCoord.xy+431.),9.);
  vec3 c=colour*density*(.0058+.0061*clouds+.031*grain+1.12*clusters);
  c+=vec3(.0013,.0021,.0036)*band*(.68+cloud);
  float light=stars(q,176.,8.,37.)*(.101+.476*density)+stars(q,74.,18.,94.)*.632;
  light+=stars(q,32.,17.,44.)*1.394+stars(q,17.,18.,117.)*2.7;
  outColor=vec4(sqrt(c)*2.,sqrt(light*.279));
}
