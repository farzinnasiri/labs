attribute vec3 aPaint;
attribute vec3 aInfo;
varying vec3 vPaint;
varying vec3 vInfo;
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vPoint;
void main(){
  vec3 p=position;
  vec3 n=normal;
  vLocal=p;
  vInfo=aInfo;
  vPaint=aPaint;
  float fin=step(1.5,aInfo.x)*(1.-step(2.5,aInfo.x))*aInfo.y;
  // A traveling vertical fluke stroke and shallow lateral turn. Damp the
  // displacement at the shoulders so the rostrum glides through each stroke.
  float spine=max(.12-p.x,0.)*(1.-fin);
  float phase=uTime*1.83+p.x*5.48+3.78;
  float roll=smoothstep(.22,.53,spine)*(.21+.21*sin(uTime*1.31));
  mat2 twist=mat2(cos(roll),-sin(roll),sin(roll),cos(roll));
  p.yz=twist*p.yz;
  n.yz=twist*n.yz;
  float bend=.377*spine*spine;
  float derivative=5.48*cos(phase)*bend-.754*spine*sin(phase);
  p.y+=bend*sin(phase);
  p.z+=spine*spine*(.072*sin(phase*.42+.5)-.29);
  p.y+=fin*fin*.066*sin(uTime*1.24+sign(p.z)*.49);
  p.z+=fin*.022*sin(uTime*1.24)*sign(p.z);
  n.x-=n.y*derivative-.53*n.z*spine;
  vNormal=normalize(mat3(modelMatrix)*n);
  vPoint=(modelMatrix*vec4(p,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(vPoint,1.);
}
