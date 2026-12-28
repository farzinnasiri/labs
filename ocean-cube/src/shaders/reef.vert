#ifdef FISH
attribute vec3 aSpecies;
varying vec3 vSpecies;
#endif
attribute vec3 aPaint;
attribute vec3 aInfo;
varying vec3 vPoint;
varying vec3 vNormal;
varying vec3 vPaint;
varying vec3 vInfo;
varying vec3 vLocal;
varying vec3 vTangent;
void main(){
  vec3 pos = position;
  vec3 n = normal;
  vLocal = pos;
  vTangent = vec3(1,0,0);
  #ifdef FISH
    vSpecies = aSpecies;
    float phase = aSpecies.y - uTime*(7.1+aSpecies.x*1.6) + instanceMatrix[3].x*2.;
    if (aInfo.x>.5 && aInfo.x<1.5 && abs(pos.z)>.03) pos.z+=sign(pos.z)*sin(phase)*aInfo.z*.024;
    float flex = 1.65*max(0.,.26-pos.x);
    float d = pos.x*5.2 + phase;
    pos.z += sin(d)*.12*flex*flex;
    n.x += n.z*flex*.5*sin(d);
    mat3 basis = mat3(instanceMatrix);
    pos = (instanceMatrix * vec4(pos,1.)).xyz;
    n = normalize(basis*n);
    vTangent = normalize(basis[0]);
  #else
    float bend = aInfo.y;
    if(bend > 0.){
      float wave = sin(4.*pos.z+uTime*1.39+pos.y*3.1)+.46*sin(7.*pos.x-uTime*2.);
      pos.xz += bend * (vec2(.045*wave,.023*sin(pos.x*3.+pos.y*2.+uTime)) - vec2(uFrame[0].y,uFrame[2].y)*.21);
    }
  #endif
  vPoint=pos;
  vNormal=n;
  vPaint=aPaint;
  vInfo=aInfo;
  gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
}
