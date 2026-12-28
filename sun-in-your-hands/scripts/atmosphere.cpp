#include "math.h"
namespace air {
float at(int i,int j,int k){
    return hashU(0x9e3779b9u*unsigned(i)+0x5d588b65u*unsigned(j)+0x8910bcabu*unsigned(k))*(2.f/4294967296.f)-1.f;
}
float volume(float x,float y,float z){
    int i=floor(x),j=floor(y),k=floor(z);
    float u=cubic(x-i),v=cubic(y-j),w=cubic(z-k);
    float a=mixf(mixf(at(i,j,k),at(i+1,j,k),u),mixf(at(i,j+1,k),at(i+1,j+1,k),u),v);
    float b=mixf(mixf(at(i,j,k+1),at(i+1,j,k+1),u),mixf(at(i,j+1,k+1),at(i+1,j+1,k+1),u),v);
    return mixf(a,b,w);
}
float tile(float x,float y,int frequency){
    x*=frequency;y*=frequency;
    int i=floor(x),j=floor(y);
    float u=cubic(x-i),v=cubic(y-j);
    int m=frequency-1;
    return mixf(mixf(hash2(i&m,j&m),hash2((i+1)&m,j&m),u),
        mixf(hash2(i&m,(j+1)&m),hash2((i+1)&m,(j+1)&m),u),v);
}
void turbulence(){
    const int size=512;
    vector<Color> field(size*size);
    for(int j=0;j<size;j++)for(int i=0;i<size;i++){
        float x=i/float(size),y=j/float(size);
        float a=0, b=0;
        for(int octave=0;octave<7;octave++){
            int f=4<<octave;
            a+=tile(x,y,f)*powf(.563f,octave);
            b+=(.41f-abs(tile(y+.4313f,x-.335f,f)))*powf(.607f,octave);
        }
        field[i+j*size]={toByte(.5f+.348f*a),toByte(.5f+.502f*b),0,255};
    }
    save(".work/atlas/turbulence.png",field.data(),size,size);
}
struct Bank{float x,y,w,h,body;};
const vector<Bank> banks={
    {-1.24f,.014f,.83f,.177f,1.3f},
    {-.642f,.063f,.32f,.107f,1.27f},
    {-.315f,.009f,.46f,.085f,1.03f},
    {-.282f,.128f,.36f,.050f,.73f},
    {-.114f,.146f,.218f,.047f,.78f},
    {.227f,.111f,.18f,.035f,.763f},
    {.576f,.15f,.377f,.112f,1.32f},
    {.812f,.062f,.396f,.11f,1.17f},
    {1.154f,-.05f,.59f,.16f,1.28f},
    {-.596f,.254f,.245f,.043f,1.14f},
    {-.155f,.292f,.192f,.038f,.881f},
    {.053f,.301f,.092f,.022f,.719f},
    {.364f,.268f,.122f,.046f,.92f},
    {.574f,.291f,.294f,.047f,.92f},
    {.706f,.296f,.212f,.062f,1.13f},
    {-.198f,.397f,.294f,.04f,1.163f},
    {.009f,.428f,.154f,.020f,.71f},
    {.368f,.407f,.17f,.033f,.931f},
    {.189f,.496f,.287f,.022f,.89f}
};
constexpr int w=2560,h=960,length=w*h,steps=49;
struct Shape{float body,x,y;};
struct Sample{float alpha=0;Vec lighting={},transmission={1,1,1};};
vector<Shape> shape(length);
vector<Sample> front(length),back(length);
void clouds(){
    vector<int> active;
    for(int j=0;j<h;j++)for(int i=0;i<w;i++){
        int id=j*w+i;
        float x=(i+.5f)*2.8f/w-1.4f, y=(j+.5f)*2.8f/w-.39f;
        float v=y+.026f*fractal(4.5f*x,8.9f*y,5)+.011f*fractal(x*24.f,y*22.f,5);
        float u=x+.073f*fractal(x*6.37f-9.17f,y*8.15f-18,5);
        float body=-10.f;
        for(auto bank:banks){
            float dx=(u-bank.x)/bank.w,dy=(v-bank.y)/bank.h;
            body=max(body,bank.body-.61f*(dx*dx+dy*dy));
        }
        body+=fractal(x*6.7f,y*15.3f,4,.477f)*.38f;
        if(body>.01f)active.push_back(id);
        float distance=1+.8f*smooth(.0f,.46f,y);
        shape[id]={body,14.18f*u*distance,17.1f*v*distance};
    }
    fprintf(stderr,"Integrating %zu active rays\n",active.size());
    for(int step=0;step<steps;step++){
        float z=step/(steps-1.f)-.5f;
        for(int id:active){
            auto& in=back[id];
            auto& out=front[id];
            out=in;
            auto [body,x,y]=shape[id];
            float base=body-.76f-z*z*4.4f;
            Vec t={back[clamp(id-w*2-4,0,length-1)].transmission.x,
                   back[clamp(id-w*2+4,0,length-1)].transmission.y,
                   back[max(0,id-w*5)].transmission.z};
            out.transmission=t;
            if(base<-.746f)continue;
            float a=0,amp=.49f,d=z*3.5f;
            for(int k=0;k<6;k++){
                float b=volume(x,y,d);
                a+=amp*(k==0 ? b : .4f-abs(b));
                float u=1.617f*x+.93f*y+.863f*d;
                float v=-1.24f*x+1.444f*y+.758f*d;
                d=-.28f*x-1.082f*y+1.707f*d+7.61f;
                x=u+18.46f;y=v;
                amp*=.542f;
            }
            float density=max(0.f,base+a);
            if(density<.0005f)continue;
            float opacity=1-exp(-density*.48f);
            float extinction=exp(-.385f*density);
            out.alpha=in.alpha*(1-opacity)+opacity;
            out.lighting=in.lighting*(1-opacity)+t*(opacity*sqrt(extinction));
            out.transmission=t*extinction;
        }
        front.swap(back);
    }
    vector<Color> file(length),study(w*h/4);
    for(int j=0;j<h;j++)for(int i=0;i<w;i++){
        int id=i+j*w;
        auto& p=back[id];
        // A square-root encoding gives shaded cloud interiors more of the
        // eight-bit range. Leave integrated extinction linear.
        file[id]={toByte(sqrt(p.lighting.x)),toByte(sqrt(p.lighting.y)),
                  toByte(sqrt(p.lighting.z)),toByte(p.alpha)};
        if((i%2==0)&&(j%2==0)){
            Vec c=Vec{.27f,.52f,.75f}*(1-p.alpha)+Vec{.26f,.208f,.24f}*p.alpha+Vec{1.7f,1.31f,.81f}*p.lighting.x;
            study[i/2+j/2*(w/2)]={toByte(c.x),toByte(c.y),toByte(c.z),255};
        }
    }
    save(".work/atlas/clouds.png",file.data(),w,h);
    save(".work/cloud-study.png",study.data(),w/2,h/2);
}
}
int main(){air::turbulence();air::clouds();}
