#include "math.h"
#include <fstream>
#include <string>
#include <webp/decode.h>

// A small, fully playable scene to display while high resolution maps arrive.
// Decoding the published files keeps this independent of the preceding bake.
struct Source {
    int w,h;
    Color* data;
    Source(const string& name) {
        string path="public/atlas/"+name+".webp";
        ifstream file(path, ios::binary);
        vector<unsigned char> bytes((istreambuf_iterator<char>(file)),{});
        data=(Color*)WebPDecodeRGBA(bytes.data(),bytes.size(),&w,&h);
        if(!data){fprintf(stderr,"Cannot decode %s\n",path.c_str());exit(1);}
    }
    Color operator()(int x,int y)const{return data[w*y+x];}
    ~Source(){WebPFree(data);}
};
void small(const string& name,int w,int h) {
    Source src(name);
    vector<Color> dst(w*h);
    bool land=name=="normal" || name=="material";
    bool mirror=name=="mirror";
    int step=(name=="normal" || name=="horizon")?8:(name=="clouds"?1:4);
    for(int y=0;y<h;y++)for(int x=0;x<w;x++){
        int i=int((x+.5)*src.w/w),j=int((y+.5)*src.h/h);
        auto pixel=src(i,j);
        // Keep the 16-bit source ray intact across breaks in the shoreline.
        if(mirror)pixel[3]=255;
        else if(!land || pixel[3]){
            // Never mix depth layers, window IDs or material codes. A small
            // footprint of matching neighbours helps preserve subtle colours.
            int sum[4]={},n=0;
            int y0=round(y*double(src.h)/h),y1=round((y+1)*double(src.h)/h);
            int x0=round(x*double(src.w)/w),x1=round((x+1)*double(src.w)/w);
            for(int v=y0;v<y1;v++)for(int u=x0;u<x1;u++){
                auto q=src(u,v);
                if(land && pixel[3]!=q[3])continue;
                for(int c=0;c<4;c++)sum[c]+=q[c];
                n++;
            }
            if(n)for(int c=0;c<(land?3:4);c++)pixel[c]=quantize((sum[c]+n/2)/n,step);
        }
        dst[x+y*w]=pixel;
    }
    save((".work/first/"+name+".png").c_str(),dst.data(),w,h);
}
int main(){
    small("normal",1366,478);
    small("material",1366,478);
    small("horizon",384,405);
    small("mirror",1024,245);
    small("clouds",768,288);
    small("turbulence",192,192);
    small("waves",192,192);
}
