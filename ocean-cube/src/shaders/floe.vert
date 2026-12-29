uniform sampler2D uReleased;
attribute vec3 aCenter;
attribute vec2 aIce;
attribute vec4 aRaft;
varying vec3 vPoint;
varying vec2 vRest;
varying vec3 vPlate;
varying float vLayer;
varying vec2 vSlope;

void main(){
  vec2 center=aCenter.xy;
  float seed=aCenter.z;
  float age=uThermal.y;
  vec2 radial=center-uThermal.zw;
  float impact=smoothstep(.0,.16,age-.083*length(radial));
  float dissolve=smoothstep(.29+2.72*seed,1.18+4.27*seed,age);
  float shrink=(1.-dissolve)*(1.-(.068+.22*(1.-seed))*impact);
  // During an interrupted freeze, only release plates inside the frozen band.
  shrink*=smoothstep(.07,.82,texture2D(uReleased,toField(center)).r);
  if(uThermal.x>.0)shrink*=1.-iceAt(center);
  // The footprint contracts inside the moving shared cell. Adjacent
  // floes can pitch and heave independently without crossing in plan.
  vec2 p=aRaft.zw;
  vec2 local=(aRaft.xy-p)*shrink;
  // Ragged melting at the edge, staying within the shared fan.
  local*=1.-dissolve*.39*(.5+.5*sin(dot(position.xz,vec2(26.,38.))+seed*8.));
  vec2 q=p+local;
  float phase=seed*23.+age*(1.16+.82*seed);
  vec4 sampleWave=water(p);
  vec2 slope=-sampleWave.gb;
  slope/=1.+.52*length(slope);
  vec2 pitch=vec2(cos(phase),sin(phase*1.73))*(.04+.102*seed)*impact;
  slope+=pitch;
  float bob=.008*sin(phase*3.)+.006*impact*seed;
  float lift=.009+.018*impact*exp(-age*2.13)*seed;
  float y=sampleWave.r+dot(local,slope)+position.y*shrink+lift+bob;
  // Rigid in the gentle motion, a little compliance in the surf keeps
  // plates from hovering over a fast trough or cutting through a crest.
  vec4 surface=water(q);
  y=mix(y,surface.r+position.y*shrink+lift+bob,.28+.41*min(1.,uEnergy));
  // A fragment reflects as one piece even where the flexed underside
  // follows the shape of the wave beneath it.
  vSlope=mix(-slope,surface.gb,.18+.12*min(1.,uEnergy));
  vPoint=vec3(q.x,min(.956,y-.044*dissolve),q.y);
  vRest=position.xz;
  vPlate=vec3(aIce,seed);
  vLayer=-position.y/(.024+.024*seed);
  gl_Position=projectionMatrix*viewMatrix*vec4(vPoint,1.);
  if(shrink<.018)gl_Position=vec4(-4.,-4.,0.,1.);
}
