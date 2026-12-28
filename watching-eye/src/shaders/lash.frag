in vec4 vPigment;
in vec2 vHairPoint;
in float vGlint;
in float vFocus;
void main() {
  float s = vPigment.x, radius = vPigment.y;
  float age = vPigment.w;
  float alpha = (1.-smoothstep(radius*.64, 1., abs(s))) * min(.99, radius*2.35);
  if (uMirror.x > .5) {
    vec2 delta = vHairPoint-CENTER;
    vec2 xy = (delta-OFFSET*uGaze.xy)/CAP;
    vec3 n = vec3(xy,sqrt(max(0.,1.-dot(xy,xy))));
    vec2 uv = windowCoord(reflect(vec3(0.,0.,-1.),n));
    float day = 1.-smoothstep(.42,.526,max(abs(uv.x-.5),abs(uv.y-.5)));
    float cover = smoothstep(-2.,12.,CAP*n.z+OFFSET*axis().z-sqrt(max(0.,R*R-dot(delta,delta))));
    fragColor = vec4(.048,.039,.037,alpha*(.069+.72*day)*cover*smoothstep(.0,.13,age));
    return;
  }
  float stray = 1.-smoothstep(.012,.061,vPigment.z);
  float macro = smoothstep(1.17,2.38,uMotion.y);
  float nearLash = macro*.099 + vFocus*(.28+.21*smoothstep(.17,.95,vPigment.z));
  alpha *= mix(.112 + nearLash + .295*stray,.93,smoothstep(.009,.17,uGaze.w));
  // Hair emerges gradually from a soft follicle. Eliminate the straight
  // ends of the ribbons and let the highlight start above the wet root.
  float temple = smoothstep(1070.,1220.,vHairPoint.x);
  float root = smoothstep(.0,.045+.035*vPigment.z+.087*temple,age);
  float shaft = smoothstep(.016,.194,age) * (1.-smoothstep(.59,.98,age));
  float shine = exp(-sq((s-.33)*3.9)) * (.27+vGlint*.92) * vPigment.z * shaft;
  float spot = beam(vHairPoint);
  vec3 cortex = vec3(.068,.038,.023) * (.62+.83*vPigment.z);
  cortex += vec3(.41,.37,.31)*shine*(.68 + spot*1.25 + .57*vFocus);
  float thread = exp(-sq((s-.39)*6.8))*shaft*(.36+.64*vGlint);
  cortex += vec3(.385,.33,.287)*thread*vFocus;
  float glimmer = smoothstep(.051,.214,uGaze.w)*(1.-smoothstep(.29,.69,uGaze.w));
  cortex += vec3(.16,.137,.127)*glimmer*vGlint*shaft*smoothstep(.22,.91,vPigment.z);
  fragColor = vec4(cortex, alpha * root * (1.-.24*age*age));
}
