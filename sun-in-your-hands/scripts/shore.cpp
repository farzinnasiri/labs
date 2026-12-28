#include "math.h"

// One corner of the near shore. Orthographic camera rays intersect fractured
// slabs twice, directly and through the water plane. The second layer holds
// flexible grass, which can move independently of the stone underneath.
constexpr int W=832,H=512;
vector<Color> field(2*W*H);
vector<float> zbuffer(W*H,-1e5f);
struct Plane { Vec n; float distance; };
constexpr float s=.317f,c=.948424f;

void slab(float x0,float foot,float rx,float ry,float rz,float sink) {
    vector<Plane> planes;
    auto cut=[&](Vec n,float distance){
        n=n.unit();
        planes.push_back({{n.x/rx,n.y/ry,n.z/rz},distance});
    };
    float tilt=range(-.34f,.23f);
    cut({tilt,1,range(-.21f,.31f)},.827f);
    cut({0,-1,0},1);
    for(int k=0;k<8;k++){
        float a=(k+rand01()*.61f)*(pi/4);
        cut({cos(a),range(-.13f,.19f),sin(a)},range(.804f,1.14f));
        cut({cos(a),range(.46f,1.23f),sin(a)},range(.81f,1.07f));
    }
    const float hue=range(.62f,.98f),offset=range(3,234);
    for(int j=max(0,int(foot-ry-1.6f*rz)); j<min(H,int(foot+ry*1.41f+rz)); j++)
    for(int i=max(0,int(x0-1.48f*rx));i<min(W,int(x0+1.48f*rx));i++){
        const int k=i+j*W;
        float strata=fractal(i*.022f+offset,(j-tilt*i)*.062f,4,.63f);
        float grain=noise(.54f*i+offset,j*.685f);
        float x=i-x0+min(rx*.043f,3.8f)*strata;
        float y=j-foot+min(ry*.071f,3.2f)*fractal(i*.041f,j*.067f+offset,4,.56f);
        for(float side:{1.f,-1.f}){
            Vec origin{x,side*y*c+sink,-y*s}, ray{0,side*s,c};
            float back=-1e5f,front=1e5f;
            Vec norm{};
            for(auto& plane:planes){
                float den=plane.n.dot(ray);
                float t=(plane.distance-plane.n.dot(origin))/(den+1e-10f);
                if(den<0)back=max(back,t);
                else if(t<front){front=t;norm=plane.n;}
            }
            if(back>front)continue;
            Vec hit=origin+ray*front;
            float altitude=hit.y-sink;
            if(altitude<0)continue;
            float distance=front-foot/s;
            if(distance<zbuffer[k])continue;
            zbuffer[k]=distance;
            // Wet dark fractures, finer broken edges and a chalk vein across
            // the exposed upper planes. Quantize only after the perturbation.
            float fault=abs(noise(i*.014f+offset,j*.135f+i*.049f)+.23f*strata+.05f*grain);
            float wet=smooth(2,10,altitude+.98f*strata);
            float sunken=.38f+.62f*smooth(0,ry*.68f,altitude);
            Vec n=(norm.unit()+Vec{strata,grain,noise(i*.19f,j*.123f)}*(.18f+.13f*grain)).unit();
            float shade=hue*(.83f+.24f*grain+.155f*strata)*(.87f+.13f*wet);
            shade*=.517f+.483f*smooth(0,.091f,fault);
            shade+=.31f*(1.f-smooth(0,.047f,abs(fault-.412f)))*smooth(0,.49f,n.y);
            field[k]={quantize(toByte(.5f+.5f*n.x)),quantize(toByte(.5f+.5f*n.z)),
                      quantize(toByte(shade*sunken)),u8(side<0?89:wet<.69f?189:255)};
        }
    }
}

struct Pt{float x,y;};
void stroke(Pt a,Pt b,float radius,Vec tint){
    int x0=max(0,int(min(a.x,b.x)-radius-1)),x1=min(W-1,int(max(a.x,b.x)+radius+1));
    int y0=max(0,int(min(a.y,b.y)-radius-1)),y1=min(H-1,int(max(a.y,b.y)+radius+1));
    float vx=b.x-a.x,vy=b.y-a.y,inv=1/(vx*vx+vy*vy+1e-6f);
    for(int j=y0;j<=y1;j++)for(int i=x0;i<=x1;i++){
        float u=clamp01(((i-a.x)*vx+(j-a.y)*vy)*inv);
        float x=i-a.x-vx*u,y=j-a.y-vy*u;
        float alpha=clamp01(radius+.51f-sqrtf(x*x+y*y));
        if(alpha<=0)continue;
        Color &pixel=field[((H+j)*W)+i];
        Vec bg{pixel[0]/255.f,pixel[1]/255.f,pixel[2]/255.f};
        Vec col=mixv(bg,tint,alpha);
        pixel={toByte(col.x),toByte(col.y),toByte(col.z),toByte(mixf(pixel[3]/255.f,1,alpha))};
    }
}
void blade(float x,float y,float dx,float height,float bow,float width,bool seed=false) {
    float sun=range(.32f,.92f),dry=range(.08f,.87f);
    auto point=[&](float t) {
        return Pt{x+dx*t+bow*t*(t-1),y+height*t+(seed?0:abs(dx)*.985f*t*(1-t))};
    };
    Pt p=point(0);
    for(int i=1;i<=29;i++){
        float t=i/29.f;
        Pt q=point(t);
        float fold=.73f+.23f*cosf(11*t+dx*.093f);
        float weight=seed?.9f-.41f*t:powf(1.f-t,.62f);
        float spec=powf(clamp01(fold),5.f);
        stroke(p,q,.117f+width*weight,{sun*(.23f+.77f*t)*fold,dry,spec*.58f});
        p=q;
    }
    if(!seed)return;
    float size=range(.664f,1.36f), tip=range(.707f,.856f);
    for(int k=0;k<89;k++){
        float t=range(tip,1);
        Pt b=point(t);
        float f=pow(clamp01(1.f-t),.62f);
        float wind=range(-14.f,34.f)*f*size;
        Pt e{b.x+wind+(dx+bow)*.049f,b.y+range(3,29)*f+range(1,7)};
        float cover=range(.26f,.96f);
        stroke(b,e,range(.06f,.73f)*size,{.78f*cover,.83f,cover});
    }
}
void clump(float x,float y,float size,int count) {
    for(int k=0;k<count;k++){
        float dx=range(-89,174)*size;
        float h=range(57,219)*size-abs(dx)*.55f;
        blade(x+range(-41,31)*size,y+range(-17,5),dx,h,range(-52,79)*size,range(.8f,3.27f)*size);
    }
}
int main(){
    slab(-15,94,105,47,83,17);
    slab(153,63,92,55,71,26);
    slab(303,43,41,23,36,13);
    slab(427,40,67,39,47,19);
    slab(514,52,24,17,16,11);
    slab(598,44,41,22,32,14);
    slab(669,32,18,11,14,7);
    slab(18,9,147,94,104,17);
    slab(216,4,126,69,76,15);
    slab(366,0,66,33,49,12);
    for(int i=0;i<96;i++){
        float r=range(4,22),x=range(39,526);
        float waterline=53-.087f*x+range(-17,14);
        slab(x,waterline,r,r*range(.33f,.92f),r*.78f,.21f*r);
    }
    clump(79,24,1.34f,29);
    clump(223,-17,.94f,23);
    blade(21,8,138,344,86,1.93f,true);
    blade(14,11,15,222,46,1.62f,true);
    blade(116,20,214,177,106,1.51f,true);
    blade(95,4,145,274,12,1.83f,true);
    blade(41,8,66,286,48,1.26f,true);
    clump(46,-6,.93f,36);
    clump(315,-35,.66f,14);
    save(".work/atlas/shore.png",field.data(),W,H*2);
}
