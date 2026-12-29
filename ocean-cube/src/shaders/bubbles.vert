attribute vec4 aTraits;
attribute vec4 aVelocity;
uniform vec2 uSize;
varying vec4 vGlass;
varying vec3 vFlow;
void main(){
  vFlow = vec3(0.,1.,1.);
  gl_Position = projectionMatrix*viewMatrix*vec4(position,1.);
  float px = uSize.y*projectionMatrix[1].y*aTraits.x/gl_Position.w;
  vGlass=vec4(aTraits.y*min(px,1.), aTraits.z, px, aTraits.w);
  if(gl_VertexID>=583)vGlass.x*=uSplashes;
  float diameter=max(1.25,px);
  if(aTraits.z>1.5){
    // Project velocity onto the image plane to stretch a sunlit droplet
    // along its trajectory for a short virtual shutter interval.
    vec2 flow=(mat3(viewMatrix)*aVelocity.xyz).xy*vec2(1.,-1.);
    float speed=max(.001,length(flow));
    float exposure=speed*uSize.y*projectionMatrix[1].y/(gl_Position.w*158.);
    float stretch=1.+min(3.72,exposure/diameter);
    vFlow=vec3(flow/speed,stretch);
    diameter*=stretch;
  }
  gl_PointSize=diameter;
  if(aTraits.x==0.)gl_Position=vec4(-5.,-5.,0.,1.);
}
