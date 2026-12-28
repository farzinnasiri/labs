#include "penumbra.h"
// For each visible surface, integrate the maximum horizon slope along twelve
// compass bearings. Runtime sunlight can then sweep the mountains with three
// bilinear samples instead of tracing a fresh shadow ray for every pixel.
void shadows(){
    constexpr int sw=W/2,sh=H/2,directions=12;
    vector<Color> map(sw*sh*(directions/4));
    for(int j=0;j<H;j++)for(int i=0;i<W;i++){
        Pixel a=frame[i+j*W];
        if(a.kind<PINE || a.z>farZ) continue;
        int line=int(steps*log(a.z/nearZ)/logSpan);
        auto& occluder=grid[i+W*clamp(line,0,steps-1)];
        occluder=max(occluder,eye+(horizon-screenY(j))*a.z);
    }
    // Keep the crest of each ridge separately. A ray from the village,
    // a nearer tree and a point on the lake will cross each ridge at
    // different positions. This field preserves those long moving shadows.
    constexpr int cw=1024, layers=9;
    vector<float> crests(cw*layers,-.25f);
    for(int i=0;i<cw;i++) {
        for(int j=0;j<steps;j++) {
            float h=gridAt(i*4+2,j);
            if(h<=.00001f)continue;
            float& slope=crests[i+layerOf[j]*cw];
            slope=max(slope,(h-eye)/depths[j]);
        }
    }
    penumbra(crests,cw,layers);
    vector<array<float,3>> rays[directions];
    for(int n=0;n<directions;n++){
        float bearing=mixf(-2.2f,2.2f,n/11.f);
        for(float t=.00246f;t<4.64f;t*=1.162f){
            float z=1+t*cos(bearing);
            if(z<.13f)break;
            rays[n].push_back({t*sin(bearing),1/z,t});
        }
    }
    for(int j=0;j<sh;j++)for(int i=0;i<sw;i++){
        int id=(i*2)+j*2*W;
        auto& s=frame[id];
        if(!s.kind)continue;
        float z=s.z,x=angle(i*2),y=eye+(horizon-screenY(j*2))*z;
        int k0=int(steps*log(z/nearZ)/logSpan);
        for(int n=0;n<directions;n++){
            float maxSlope=-.19f;
            for(auto& ray:rays[n]){
                int k=k0-int(steps*log(ray[1])/logSpan);
                int h=px((x+ray[0])*ray[1]);
                if(k<0||k>=steps||h<0||h>=W)break;
                float above=grid[h+k*W]-y-z*(s.kind<PINE?.0031f:.0017f);
                maxSlope=max(maxSlope,above/(ray[2]*z));
            }
            map[i+j*sw+(n/4)*sw*sh][n%4]=toByte((atan(maxSlope)+.2f)/1.8f);
        }
    }
    // Integrate at half resolution, then filter to one texel per four
    // geometry samples. Broad penumbrae tolerate a lower-frequency field.
    constexpr int dw=(W+3)/4,dh=(H+3)/4;
    vector<Color> filtered(dw*dh*3);
    for(int y=0;y<dh*3;y++) for(int x=0;x<dw;x++){
        float a=(x+.5f)*sw/dw-.5f,b=(y+.5f)*sh/dh-.5f;
        int i=int(a),j=int(b),k=i+j*sw;
        for(int q=0;q<4;q++){
            float v=mixf(mixf(map[k][q],map[k+1][q],a-i),mixf(map[k+sw][q],map[k+sw+1][q],a-i),b-j);
            filtered[x+y*dw][q]=quantize(int(v),8);
        }
    }
    save(".work/atlas/horizon.png",filtered.data(),dw,dh*3);
}
