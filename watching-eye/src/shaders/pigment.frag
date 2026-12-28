// One pass at material resolution, once when the renderer is created.
// The supplied stroma has a few very regular marks. Replace their pigment
// with adjacent fibres and let small, uneven deposits sit between bundles.
vec3 fibres(vec2 px) {
  return textureLod(uStroma,px/1254.,0.).rgb;
}

vec3 deposit(vec3 tissue, vec2 p, vec2 center, float radius, vec2 size, float angle) {
  vec2 d = p-center;
  if (dot(d,d) > radius*radius*4.) return tissue;
  vec2 axis = vec2(cos(angle),sin(angle));
  vec2 q = vec2(dot(d,axis),dot(d,vec2(-axis.y,axis.x)));
  vec2 adjacent = normalize(vec2(623.-center.y,center.x-623.));
  vec3 recovered = fibres(p + adjacent * 2.4*radius);
  vec3 c = mix(recovered,tissue,smoothstep(radius,radius*1.78,length(d)));
  // A soft translucent stain, two joined lobes and a smaller satellite.
  vec2 lobes = q/size;
  float noise = noiseAt(p*.28)+.37*noiseAt(p*.64);
  float boundary = length(lobes + vec2(.21*noise,.13*noise));
  float pigment = .62*(1.-smoothstep(.38,1.08,boundary+.22*noise));
  pigment += .34*exp(-2.8*squareLength(lobes+vec2(.52,-.43)));
  pigment += .31*exp(-6.1*squareLength(lobes-vec2(1.11,.86)));
  vec3 umber = vec3(.185,.094,.035)+c*vec3(.39,.21,.13)+noise*.027;
  c *= 1.-vec3(.09,.15,.23)*exp(-.51*boundary*boundary);
  return mix(c,umber,saturate(pigment));
}

void main() {
  vec2 p = gl_FragCoord.xy;
  vec2 relative = p-vec2(623.,623.);
  float r = length(relative);
  vec2 radial = relative/max(1.,r);
  float region = smoothstep(.49,.86,abs(radial.y))*smoothstep(333.,436.,r)
                * (1.-smoothstep(535.,595.,r));
  vec3 mat = fibres(p);
  mat = deposit(mat,p,vec2(1011.,717.),16.,vec2(8.7,5.6),-.61);
  mat = deposit(mat,p,vec2(1043.,919.),11.,vec2(3.9,5.6),.54);
  mat = deposit(mat,p,vec2(423.,1077.),12.,vec2(6.6,4.2),.9);
  mat = deposit(mat,p,vec2(138.,716.),11.,vec2(3.8,5.3),-.66);
  mat = deposit(mat,p,vec2(343.,324.),11.,vec2(3.6,5.2),.48);
  if (region>.001) {
    // Soften the regular radial frequency without flattening the fine
    // filaments running through it. Bend and break the remaining arcs.
    float stops = smoothstep(12.,32.,length(p-vec2(423.,1077.)));
    float a = noiseAt(p/76.)*.85 + noiseAt(p/32.)*.21;
    float b = noiseAt(vec2(p.x*.0081,p.y*.015));
    float vary = (18.*a+17.*b+7.*sin(.037*p.x+.012*p.y));
    vec2 sampleAt = p+radial*vary*region*stops;
    vec3 field = fibres(sampleAt);
    vec3 low = textureLod(uStroma,sampleAt/1254.,3.4).rgb;
    vec3 band0 = textureLod(uStroma,(sampleAt-16.*radial)/1254.,3.73).rgb;
    vec3 band1 = textureLod(uStroma,(sampleAt+16.*radial)/1254.,3.73).rgb;
    vec3 attenuated = field - (low-.5*(band0+band1))*(.76+.18*a);
    mat = mix(mat,attenuated,region*stops);
  }
  fragColor = vec4(mat,1.);
}
