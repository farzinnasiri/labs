precision highp float;
precision highp int;
precision highp sampler2D;

uniform sampler2D uBands;
uniform sampler2D uOrbit;
uniform sampler2D uFold;
uniform sampler2D uStroma;
uniform sampler2D uVessels;
uniform sampler2D uWindow;
uniform sampler2D uGrain;
uniform sampler2D uVisitor;

uniform vec4 uView;     // optical axis and viewport extent, in skin units
uniform vec4 uGaze;     // xy rotation, pupil radius fraction, upper lid closure
uniform vec4 uLid;      // lower lid, squint, surprise, time since blink
uniform vec4 uTorch;    // position on the skin plane, intensity, exposure adaptation
uniform vec4 uShutter;  // displacement during exposure, xy globe, zw lid margins
uniform vec4 uMotion;   // time, zoom, ocular torsion, wetness
uniform vec4 uTear;     // reservoir centre, volume, wave front and amplitude
uniform vec2 uSize;
uniform vec2 uMirror;
uniform vec2 uPresence; // reflected visitor, room luminance

const vec2 CENTER = vec2(756., 499.);
const vec2 ATLAS = vec2(1536., 1024.);
const float R = 531.;
const float CAP = 309.;
const float OFFSET = 271.7;
const float IRIS = 222.5;
const float PLANE = 472.;

float saturate(float x) { return clamp(x, 0., 1.); }
float sq(float x) { return x*x; }
float squareLength(vec2 v) { return dot(v, v); }

vec3 axis() {
  return vec3(uGaze.xy, sqrt(1. - dot(uGaze.xy, uGaze.xy)));
}

vec4 section(float x) {
  float i = clamp(x, 0., 1535.99);
  return mix(texelFetch(uBands, ivec2(int(i), 0), 0),
             texelFetch(uBands, ivec2(int(i)+1, 0), 0), fract(i));
}

// The plate reaches the corners before the middle rolls over the dome.
// The off-centre crest travels with the cornea. Zero and full closure
// remain the exact registered guide positions at every longitude.
float phaseBias(float x) {
  float crest = CENTER.x-63.+207.*uGaze.x;
  return .174+.11*smoothstep(825.,1150.,x)-.769*exp(-sq((x-crest)/306.));
}

float upperPhase(float x) {
  return uGaze.w + phaseBias(x)*uGaze.w*(1.-uGaze.w);
}

// The wet corners straddle two separate meshes. Move their material
// and the shutter mask in the same frame of reference on both sides.
float nasalPull(float x) { return smoothstep(318.,441.,x); }

float marginMotion(float x, float mobile, bool upper) {
  float inner = smoothstep(254.,342.,x)*(1.-smoothstep(392.,450.,x));
  float outer = smoothstep(916.,1183.,x)*(1.-smoothstep(1201.,1320.,x));
  float velocity = upper ? 1.+(1.-2.*uGaze.w)*phaseBias(x) : 1.;
  return min(1.,max(.61*outer + .48*inner,mobile*velocity));
}

// Rotation around the globe, with the canthi pinned at either end.
// Looking down lowers the leading edge before the rest of the skin follows.
vec2 edges(float x, vec4 band) {
  float span = band.y - band.x;
  float weight = smoothstep(0., 69., span);
  float tissue = sin(3.14159265*saturate((x-260.)/974.));
  float bulge = exp(-sq((x - CENTER.x - 392.*uGaze.x) / 210.));
  float gaze = uGaze.y * (uGaze.y > 0. ? 336. : 217.);
  float tension = 2.4*sin(uMotion.x*1.67) + 1.2*sin(uMotion.x*3.86);
  vec2 open = band.xy + weight * vec2(
    (gaze + tension - 15.*uLid.z + 27.*uLid.y) * tissue - 6.*bulge,
    (84.*uGaze.y + .6*tension - 20.*uLid.y + 3.*uLid.z) * tissue + 2.2*bulge
  );
  float radius = sqrt(max(96000., R*R - sq(x-CENTER.x)));
  vec2 a = asin(clamp((open - CENTER.y)/radius, -.98, .98));
  float close = asin(clamp((band.z-CENTER.y)/radius, -.98, .98));
  vec2 result = CENTER.y + radius*sin(mix(a, vec2(close), vec2(upperPhase(x), uLid.x)));
  return span < .001 ? band.xy : result;
}

vec4 project(vec3 p) {
  // Near-telecentric macro lens. Z sets physical surface depth and focus.
  vec2 xy = (p.xy - uView.xy) / uView.zw;
  return vec4(xy * vec2(2., -2.), clamp(.9 - p.z * .0024, -.99, .99), 1.);
}

float shellDepth(vec2 p) {
  vec2 d = p - CENTER;
  float base = sqrt(max(0., R*R - dot(d,d)));
  float cap = OFFSET*axis().z + sqrt(max(0., CAP*CAP - squareLength(d-OFFSET*uGaze.xy)));
  return max(base, cap);
}

// A slightly tilted focal plane passes through the apparent depth of
// the iris. The rim intersects it on the nasal side. Measure each hair
// segment and the rolling skin against the same plane.
float focusLoss(vec3 p) {
  float plane = 510. + dot(p.xy-CENTER,vec2(.045,.018));
  return smoothstep(7.,111.,abs(p.z-plane));
}

#ifdef FRAGMENT
out vec4 fragColor;

vec2 windowCoord(vec3 reflected) {
  vec3 forward = normalize(vec3(-.692,-.401,.614));
  vec3 right = normalize(cross(vec3(0.,1.,0.), forward));
  vec3 down = cross(forward, right);
  float denom = max(.16, dot(reflected, forward));
  vec2 uv = vec2(dot(reflected,right), dot(reflected,down)) / denom;
  return uv * vec2(1.055, 1.18) + vec2(.51,.49);
}

float noiseAt(vec2 uv) { return texture(uGrain, uv / 256.).r - .5; }

// Momentary spot lighting is computed in scene units so its size stays
// consistent on retina screens and it narrows when the viewer steps back.
float beam(vec2 p) {
  if (uTorch.z < .0001) return 0.;
  vec2 d = (p - uTorch.xy) / 231.;
  float r2 = dot(d,d);
  float core = exp(-1.41*r2);
  float reflector = .22*(1.-smoothstep(.31,1.26,r2));
  float spill = .13/(1.+r2);
  return uTorch.z * (.9*core + reflector + spill);
}

// Shared by the globe and lower-lid materials along their contact edge.
// Texture coordinates are in the resting skin atlas on both surfaces.
vec3 wetRim(vec2 uv, float spot) {
  return textureLod(uOrbit,uv,.56).rgb*(.94+.49*spot);
}

vec3 cornerSkin(vec2 uv, float spot) {
  vec3 skin = textureLod(uOrbit,uv,max(.09,log2(uView.z/uSize.x))).rgb;
  return skin*(.92+.645*spot);
}

vec3 finishColor(vec3 c, vec2 p) {
  vec2 frame = (gl_FragCoord.xy / uSize - .5) * 2.;
  float vignette = 1. - .36 * smoothstep(.32, 1.87, dot(frame, frame));
  vec2 face = (p-CENTER) / vec2(740., 461.);
  vignette *= 1. - .42*smoothstep(.22, 1.84, dot(face, face));
  // The visitor's room softly lights both iris and skin. The same
  // metered signal moves the pupil more slowly. When a penlight is near
  // the camera, its own output dominates the room's contribution.
  float room = (uPresence.y-.45)*(1.-.86*uTorch.w);
  c *= 1.+vec3(.34,.404,.46)*room;
  // A dim room falls out of the exposure as the penlight comes on.
  float falloff = 1.-exp(-squareLength((p-uTorch.xy)/vec2(304.,299.)));
  c *= 1. - uTorch.w*(.14 + .26*falloff);
  c = max(c, vec3(0.));
  c = mix(c, c*c*(3.-2.*min(c,1.)), .11);
  c *= vignette;
  float lift = 1.-smoothstep(.03,.46,c.g);
  c = c * vec3(1.014,.983,.966) + vec3(.009,.014,.021)*lift;
  vec3 shoulder = max(c-.838, 0.);
  c = min(c, .838) + shoulder / (1.+5.9*shoulder);
  // Fine stable emulsion with a smaller, variable exposure component.
  vec2 jitter = floor(uMotion.x*22.) * vec2(167., 113.);
  float grain = texelFetch(uGrain, ivec2(gl_FragCoord.xy + jitter) & 255, 0).g - .5;
  float stable = texelFetch(uGrain, ivec2(p * 1.79) & 255, 0).b - .5;
  return c + (grain*.014 + stable*.013) * (.54 + .46*smoothstep(.0,.28,c.g));
}
#endif
