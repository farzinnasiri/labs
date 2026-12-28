#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <vector>
#include <png.h>

using namespace std;
using u8 = unsigned char;
using Color = array<u8,4>;
constexpr float pi = 3.14159265359f;
float clamp01(float x) { return clamp(x,0.f,1.f); }
// Preserve material identifiers, camera depth and coverage separately.
// Normals and tightly filtered colours tolerate smaller integer palettes.
u8 quantize(int value,int step=4){return u8(min(255,((value+step/2)/step)*step));}
float mixf(float x,float y,float a){return x+(y-x)*a;}
float cubic(float x){return x*x*(3-2*x);}
float smooth(float a,float b,float x){return cubic(clamp01((x-a)/(b-a)));}
u8 toByte(float f) {return u8(255*clamp01(f)+.5f);}
struct Vec {
    float x,y,z;
    Vec operator*(float s)const{return {x*s,y*s,z*s};}
    Vec operator+(Vec v)const{return {x+v.x,y+v.y,z+v.z};}
    Vec operator-(Vec v)const{return {x-v.x,y-v.y,z-v.z};}
    float length()const{return sqrt(x*x+y*y+z*z);}
    Vec unit()const{return *this*(1.f/(length()+1e-10f));}
    float dot(Vec v)const{return x*v.x+y*v.y+z*v.z;}
    Vec cross(Vec b)const{return {y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
};
Vec mixv(Vec a, Vec b, float s){return a*(1-s)+b*s;}
mt19937 rng(421729);
float rand01(){return rng()*(1.f/4294967296.f);}
float range(float a,float b){return mixf(a,b,rand01());}
unsigned hashU(unsigned h) {
    h ^= h>>16; h*=0x7feb352du; h^=h>>15; h*=0x846ca68bu; return h^(h>>16);
}
float hash2(int i,int j) {
    return hashU(0x9e3779b9u*unsigned(i)+0x5d588b65u*unsigned(j))*(2.f/4294967296.f)-1.f;
}
float noise(float x, float y) {
    int i=int(floor(x)),j=int(floor(y)); float u=cubic(x-i),v=cubic(y-j);
    return mixf(mixf(hash2(i,j),hash2(i+1,j),u),mixf(hash2(i,j+1),hash2(i+1,j+1),u),v);
}
float fractal(float x,float y,int n,float gain=.5f) {
    float sum=0,amp=1;
    for(int k=0;k<n;k++){
        sum+=amp*noise(x,y);
        float xx=x*1.86f+y*.89f+11; y=y*1.86f-x*.89f+7; x=xx;
        amp*=gain;
    }
    return sum;
}
void save(const char* file, const void* src, int w, int h, int format=PNG_FORMAT_RGBA) {
    png_image img{}; img.version=PNG_IMAGE_VERSION;
    img.width=w;img.height=h;img.format=format;
    if(!png_image_write_to_file(&img,file,0,src,0,NULL)){
        fprintf(stderr,"%s: %s\n",file,img.message);exit(1);
    }
    fprintf(stderr,"  %s  %d x %d\n",file,w,h);
}

