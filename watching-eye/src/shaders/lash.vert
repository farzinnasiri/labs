layout(location = 0) in vec4 aVertex;
layout(location = 1) in vec4 aHair;
out vec4 vPigment;
out vec2 vHairPoint;
out float vGlint;
out float vFocus;

vec3 strand(float t, vec3 base, float rotation) {
  // Integrate an arc originating in the lash follicle. The guide tangent
  // turns toward the surface at the tips, and fans out at the temples.
  float phase = aVertex.w - .5;
  float mid = 4.*uGaze.w*(1.-uGaze.w);
  float sweep = clamp(uShutter.z*.010,-.139,.165);
  // Distal ends trail the follicles. A sweep toward the nose and the
  // temporal fan cause the tips to cross rather than hang in parallel.
  float a = rotation + aHair.w*t*(.6-.13*mid) + sweep*t*t;
  float fan = aHair.y;
  float angle = fan * (.55 + .52*t + .21*mid*t) + .26*phase*sin(t*3.1);
  angle += mid*((.41*phase-.28)*t-.08+.086*sin(aVertex.x*.061));
  vec3 direction = vec3(sin(angle), -sin(a)*cos(angle), cos(a)*cos(angle));
  vec3 tip = direction * (aHair.x*t*(1.-.08*t*t));
  tip.x += (phase - fan*.52)*31.*t*(1.-t);
  tip.y += (phase*69.-14.)*t*t*(1.-t);
  return base + tip;
}

// Solve the specular point on a convex spherical mirror. For a point at
// (rho, z) relative to the cornea, the reflected ray makes twice the
// normal's polar angle. Three Newton steps converge over the visible cap.
vec3 mirror(vec3 hair) {
  vec3 origin = vec3(CENTER,0.) + OFFSET*axis();
  vec3 q = hair-origin;
  float rho = max(.01,length(q.xy));
  float theta = .64 * atan(rho,q.z);
  for (int i=0; i<3; i++) {
    float f = rho*cos(2.*theta)-q.z*sin(2.*theta)+CAP*sin(theta);
    float slope = -2.*rho*sin(2.*theta)-2.*q.z*cos(2.*theta)+CAP*cos(theta);
    theta -= f/min(-1.,slope);
  }
  return origin + CAP*vec3(q.xy/rho*sin(theta),cos(theta));
}

void main() {
  float x = aVertex.x, t = aVertex.y;
  vec4 b = section(x);
  vec2 e = edges(x, b);
  float phase = aVertex.w;
  float plate = mix(uGaze.w,upperPhase(x),.22);
  float pitch = 1.735*plate + .268*4.*plate*(1.-plate);
  float curl = .071 + (phase-.5)*(.51+.22*plate) - pitch + .1*uLid.z - .09*uLid.y;
  // Different root inclinations spread out the instant at which a
  // foreshortened hair points directly into the lens.
  float turn = smoothstep(.011,.166,plate)*(1.-smoothstep(.28,.65,plate));
  curl += turn*((phase-.44)*.67 + .127*sin(x*.056) + .62*(aHair.w-.76));
  // A few lashes grow across the aperture instead of all curling upward.
  float stray = 1.-smoothstep(.012,.061,phase);
  curl -= .353*stray*(1.-uGaze.w);
  float row = smoothstep(.032,.39,plate);
  vec2 anchor = vec2(x, e.x-2.-phase*4.-row*(2.45+5.9*phase)-2.5*sin(3.14159*plate));
  vec3 base = vec3(anchor, shellDepth(anchor) + 32.);
  vec3 hair = strand(t, base, curl);
  vec3 next = strand(t+.013, base, curl);
  if (uMirror.x > .5) {
    hair = mirror(hair);
    next = mirror(next);
  }
  vec3 tangent = normalize(next - hair);
  vec2 across = normalize(vec2(tangent.y, -tangent.x));
  float width = aHair.z * (1.-.91*pow(t, 1.16));
  float soft = .69 + 1.84*t*t;
  vFocus = 0.;
  if (uMirror.x > .5) { width *= .58; soft *= .77; }
  else {
    // At very close range the hair bows out of the shallow focal plane.
    float macro = smoothstep(1.09,2.4,uMotion.y);
    float away = focusLoss(hair);
    // The light comes from high on the nasal side. Hairs in a bundle
    // have similar directions but only a few catch the window.
    float streak = .5+.5*cos(.274*x+16.*aHair.w+3.1*phase);
    float window = 1.-.49*smoothstep(763.,1030.,x);
    vFocus = macro*(1.-away)*window*(.27+.82*streak);
    soft = mix(soft,.28+.56*t+.19*phase+3.46*away,macro);
    soft += .59*exp(-18.*t)*uGaze.w;
    soft += min(1.,abs(uShutter.z)*.077) * (1.42+1.14*t) * smoothstep(990.,1250.,x);
  }
  hair.xy += across*aVertex.z*(width + soft);
  float strength = width / (width+soft);
  vPigment = vec4(aVertex.z, strength, phase, t);
  vHairPoint = hair.xy;
  vGlint = pow(max(.0, 1.-abs(dot(tangent,normalize(vec3(-.46,-.21,.93))))),3.);
  gl_Position = project(hair);
}
