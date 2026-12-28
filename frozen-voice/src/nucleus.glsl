uniform vec4 nucleus;

// Fold one sector without an angular discontinuity or trigonometry.
vec2 fold(vec2 p) {
  vec2 h=abs(p);
  return h.x<.57735027*h.y ? h :
    vec2(abs(.8660254*h.y-.5*h.x),.8660254*h.x+.5*h.y);
}

// A migrating pocket of trapped air leaves a negative crystal. X is the
// signed distance to its rim. Y is the distance to the next growth step.
vec2 pocket(vec2 p) {
  float shape=nucleus.y;
  float turn=nucleus.z;
  float width=nucleus.w;
  vec2 h=fold(p);
  vec2 k=fold(p.yx);
  float raised=.077+.064*turn;
  float edge=.0;
  float stepEdge=.0;
  if(shape<.5) {
    // Layered hexagonal plate, a deep hollow capillary in its middle.
    float pin=h.y-.077-.15*turn;
    float branch=k.x+abs(k.y-.53)*(.29+.29*width)-.047;
    edge=min(pin,branch);
    stepEdge=abs(h.y-.613-.19*width)-.027;
  } else if(shape<1.5) {
    // Capillaries fan out under the raised rim.
    float channel=abs(h.x-(h.y-.227)*(.24+.175*width));
    edge=max(channel+abs(h.y-.45)*.15-.049,abs(h.y-.48)-.245);
    edge=min(edge,k.y-.105-.069*turn);
    stepEdge=max(k.y-.69-.09*width,.113-k.x);
  } else if(shape<2.5) {
    // Pitch excursions open a star of narrow, outward-bending channels.
    edge=max(abs(k.y-.54+.64*k.x)-.048,k.x-.076-.091*turn);
    stepEdge=abs(h.y-.42*h.x-.54)-.042;
  } else if(shape<3.5) {
    // Fine, paired channels along a tapered ridge in the airy forms.
    edge=abs(h.x-.101)+abs(h.y-.515)*(.106+.072*turn)-.048;
    stepEdge=k.y-.73;
  } else if(shape<4.5) {
    edge=k.x+abs(k.y-.544)*(.408+.09*turn)-raised;
    stepEdge=max(abs(h.y-.775)-.033,.135-h.x);
  } else {
    edge=min(k.y-.114,abs(h.y-.53-.42*h.x)-.043);
    stepEdge=abs(h.y-.34)-.038;
  }
  return vec2(edge,stepEdge);
}
