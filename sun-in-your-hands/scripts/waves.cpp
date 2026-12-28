#include "math.h"
// Sum a wind-aligned spectrum on a torus. Integer wave numbers make the slopes
// match across texture seams. Separate spatial bands can then move at different
// speeds in the lake shader.
int main(){
    constexpr int n=512;
    struct Slope {float x=0,y=0,h=0,k=0;};
    vector<Slope> samples(n*n);
    const int waves=123;
    float energy=0;
    for(int q=0;q<waves;q++){
        float f=exp(range(log(5.f),log(106.f)));
        float a=range(-.91f,.86f)*range(.33f,1.04f);
        int x=round(f*sin(a)),y=round(f*cos(a));
        float r=range(.53f,1.41f)*pow(f/13.f,.055f);
        float start=range(-pi,pi);
        energy+=r*r*.5f;
        for(int j=0;j<n;j++)for(int i=0;i<n;i++){
            float phase=(2*pi/n)*(i*x+j*y)+start;
            float height=r*sin(phase),s=r*cos(phase);
            auto& g=samples[i+j*n];
            g.x+=s*x/f; g.y+=s*y/f;
            g.h+=height*12/f; g.k+=height*f/49.f;
        }
    }
    vector<Color> pixel(n*n);
    for(size_t k=0;k<pixel.size();k++){
        auto g=samples[k];
        float inv=1/sqrt(energy);
        pixel[k]={toByte(.5f+.387f*g.x*inv),toByte(.5f+.183f*g.y*inv),
                  toByte(.5f+.164f*g.h*inv),toByte(.5f+.166f*g.k*inv)};
        for(int c=0;c<4;c++)pixel[k][c]=quantize(pixel[k][c],c<2?2:4);
    }
    save(".work/atlas/waves.png",pixel.data(),n,n);
}
