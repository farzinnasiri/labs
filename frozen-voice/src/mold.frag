#version 300 es
precision highp float;
in vec3 localOverW;
in vec4 worldOverW;
flat in vec4 dimensions;
flat in vec4 cuts;
flat in vec4 detail;
out vec4 color;
uniform vec2 foundation;
#include <nucleus>

float bell(float x) {return exp(-x*x);}

// A pair of continuous reliefs across the whole crystal. MAX blending lifts
// each local surface out of the surrounding ice and buries internal edges.
// R is the near surface, G the far one, B trapped growth lines, A coverage.
void main(){
  // The relief is orthographic (W = 1).
  vec3 world=worldOverW.xyz;
  vec3 local=localOverW;
  #include <cuts>
  float edge=max(0.,d*w);
  float variant=detail.y;
  float rim=1.-exp(-edge*265.);
  float face=1.-exp(-edge*34.);
  float bevel=smoothstep(.02,.19,d);
  float width=min(w,.16);
  float column=abs(p.x)/w;
  float junction=bell(column*4.4);
  float plate=step(.5,detail.x)*(1.-step(2.5,detail.x));
  float spine=step(2.5,detail.x);
  float lip=bell((d-.18)*19.);
  float ridge=bell((d-.47)*12.);
  float core=.135+min(.33,world.z*8.6)+width*.62;
  float relief=core+.184*rim+.075*bevel+.155*face;
  relief+=.025*lip-.016*ridge+.048*junction*(1.-plate);
  relief+=.026*variant*clamp(p.y/l,0.,1.);
  relief+=.066*spine*bell((column-.53)*3.2);
  float farFace=.073+.284*rim+.26*face+.059*variant+.095*junction;
  farFace+=.032*bell((d-.365)*18.)-.026*bell((d-.28)*21.);
  float vein=(1.-plate)*(.56*bell(column*17.)+.36*bell((column-.72)*33.));
  float terrace=(.48*lip+.26*ridge+.25*bell((d-.26)*44.))*(.53+.47*variant);
  // Plates that have grown all the way across the valleys retain fronts
  // from the six sectors that merged. The traces live under the ice and
  // perturb the exit ray as a series of very shallow directional lenses.
  if(foundation.x>.25){
    vec2 h=fold(world.xy/foundation.y);
    float hex=h.y+.57735027*h.x;
    float front=bell((hex-.928)*128.)+.63*bell((hex-.886)*184.);
    float rise=h.y-.57735027*h.x;
    float branch=abs(h.x-.25*abs(h.y-.455));
    float lance=bell((branch-.029)*105.)*smoothstep(.21,.35,rise)*(1.-smoothstep(.57,.76,rise));
    float tooth=bell((rise-.49)*91.)+.43*bell((rise-.56)*105.);
    float gate=smoothstep(.35,.91,foundation.x)*(1.-smoothstep(.94,.99,hex));
    float flank=bell((h.x-.12*(1.-hex))*167.)*smoothstep(.34,.8,hex);
    relief+=gate*(.026*front+.031*tooth+.049*lance+.033*flank);
    farFace+=gate*(.078*front-.084*tooth-.107*lance+.11*flank);
    terrace+=gate*(.23*front+.15*tooth+.21*flank);
  }
  if(dot(world.xy,world.xy)<1.17*nucleus.x*nucleus.x) {
    vec2 gap=pocket(world.xy/nucleus.x);
    float hollow=1.-smoothstep(-.044,.021,gap.x);
    float stepRidge=bell(gap.y*39.);
    relief+=.042*bell((gap.x-.017)*49.)+.022*stepRidge-.047*hollow;
    farFace+=.095*stepRidge-.225*hollow;
    terrace+=.31*stepRidge;
  }
  color=vec4(relief,farFace,vein+terrace,1.);
}
