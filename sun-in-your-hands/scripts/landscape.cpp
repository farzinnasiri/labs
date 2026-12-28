// Fixed-camera geometry authoring tool for Put the Sun in your hands.
// Units are arbitrary, projection has a focal length of one screen height.
// X is right, Y is up, Z points into the valley.
#include "math.h"
constexpr float horizon = .635f, eye = .032f;
constexpr float x0 = -1.2f, atlasY = .06f, width = 2.4f, height = .84f;
constexpr int W = 4096, H = int(W * height/width+.5f);
constexpr float scale = W/width;
constexpr int pixelCount = W*H;
constexpr int mirrorH=int((1.21f-atlasY)*W/width);
constexpr float nearZ = .126f, farZ = 18.f;
constexpr int steps = 7130;
const float logSpan = log(farZ/nearZ);
float angle(int i){return x0+(i+.5f)/scale;}
float screenY(int j){return atlasY+(j+.5f)/scale;}
int px(float x){return int((x-x0)*scale);}
int py(float y){return int((y-atlasY)*scale);}
float project(float y,float z){return horizon+(eye-y)/z;}
float reflectY(float y,float z){return horizon+(eye+y)/z;}
float depthAt(int j){return nearZ*exp(j*(logSpan/steps));}
struct Knot{float x,h;};
// The skyline gives each ridge its own rhythm. Its two sides are displaced
// independently in 3D before projection and occlusion.
struct Ridge {
    float z, front, back, rough;
    vector<Knot> knots;
    float profile(float x) const {
        for(size_t k=1;k<knots.size();k++){
            if(x<knots[k].x){
                auto a=knots[k-1],b=knots[k];
                float t=clamp01((x-a.x)/(b.x-a.x));
                return mixf(a.h,b.h,mixf(t,cubic(t),.11f));
            }
        }
        return knots.back().h;
    }
};
const vector<Ridge> ridges = {
    // A close point at the left, then the wooded island of the village.
    {.241f,.81f,1.3f,.126f,{{-1.6f,.37f},{-.91f,.23f},{-.83f,.15f},{-.76f,.095f},{-.67f,.06f},{-.60f,.025f},{-.54f,.01f},{-.50f,-.015f},{0,-.8f},{1.6f,-.9f}}},
    {.421f,.45f,.81f,.116f,{{-1.6f,-.8f},{.025f,-.02f},{.135f,-.006f},{.185f,.011f},{.245f,.014f},{.274f,.032f},{.325f,.035f},{.371f,.032f},{.417f,.057f},{.475f,.075f},{.545f,.064f},{.63f,.09f},{.74f,.154f},{.83f,.179f},{1.1f,.19f},{1.5f,.28f}}},
    {.745f,.61f,.85f,.19f,{{-1.6f,.33f},{-.87f,.21f},{-.76f,.153f},{-.692f,.16f},{-.56f,.103f},{-.485f,.105f},{-.37f,.051f},{-.26f,.038f},{-.19f,.015f},{-.12f,.01f},{-.07f,-.013f},{.43f,-.25f},{1.6f,-.2f}}},
    {1.38f,.74f,.85f,.25f,{{-1.65f,-.14f},{-.185f,-.03f},{.014f,-.015f},{.094f,.02f},{.177f,.047f},{.232f,.042f},{.27f,.087f},{.326f,.11f},{.395f,.12f},{.51f,.20f},{.575f,.19f},{.682f,.26f},{.85f,.295f},{1.6f,.32f}}},
    {2.28f,1.06f,1.28f,.42f,{{-1.6f,.43f},{-.79f,.325f},{-.66f,.287f},{-.52f,.185f},{-.4f,.165f},{-.312f,.12f},{-.208f,.081f},{-.14f,.041f},{-.092f,.036f},{.034f,-.006f},{.27f,-.1f},{.69f,.18f},{1.6f,.36f}}},
    // The asymmetric great north face and the saddles on either side.
    {4.05f,1.13f,1.58f,.78f,{{-1.6f,.26f},{-.83f,.286f},{-.70f,.33f},{-.635f,.291f},{-.568f,.277f},{-.49f,.303f},{-.473f,.33f},{-.422f,.344f},{-.401f,.357f},{-.371f,.403f},{-.349f,.423f},{-.333f,.453f},{-.29f,.419f},{-.255f,.354f},{-.219f,.291f},{-.208f,.268f},{-.155f,.232f},{-.1f,.165f},{-.028f,.111f},{.031f,.034f},{.141f,-.023f},{.23f,-.12f},{.473f,.164f},{.552f,.209f},{.7f,.27f},{1.6f,.303f}}},
    {6.62f,1.066f,1.36f,.74f,{{-1.6f,.51f},{-.81f,.392f},{-.673f,.372f},{-.587f,.334f},{-.46f,.28f},{-.32f,.198f},{-.2f,.17f},{-.144f,.21f},{.006f,.079f},{.063f,.026f},{.145f,.065f},{.196f,.132f},{.243f,.172f},{.291f,.184f},{.365f,.271f},{.41f,.252f},{.455f,.304f},{.489f,.34f},{.512f,.335f},{.549f,.35f},{.582f,.32f},{.618f,.33f},{.712f,.37f},{.804f,.43f},{1.6f,.36f}}},
    {10.5f,.937f,1.3f,.58f,{{-1.6f,.5f},{-.44f,.24f},{-.152f,.226f},{-.094f,.161f},{-.052f,.154f},{.023f,.082f},{.082f,.063f},{.16f,.115f},{.193f,.176f},{.238f,.19f},{.297f,.223f},{.48f,.21f},{1.6f,.46f}}},
    {15.21f,1.56f,1.4f,.48f,{{-1.6f,.34f},{-.097f,.185f},{-.025f,.142f},{.034f,.164f},{.09f,.124f},{.124f,.152f},{.176f,.14f},{.235f,.206f},{1.6f,.36f}}}
};
float surface(float sx,float z,int layer) {
    const Ridge& r=ridges[layer];
    float q=z/r.z-1;
    float x=sx*(1+.48f*q)+q*(layer%2?.13f:-.13f);
    float idx=layer*8.15f;
    float u=4.27f*x+idx, v=4.27f*q+idx*1.71f;
    float rough=r.rough;
    float wx=fractal(u*2.9f,v*2.4f,4,.473f);
    float wq=fractal(u*1.8f+4.7f,v*1.9f,4,.435f);
    bool alpine=layer>=5;
    x+=rough*((alpine?.012f:.022f)*wx+.043f*noise(u,v));
    q+=rough*((alpine?.018f:.032f)*wq+.029f*noise(u+5,v+988));
    if(alpine) {
        // A fan of lateral spurs breaks the fall line beneath the crest.
        // Leave the summit still, shear the eroded foot along the valley.
        float fall=max(.0f,-q);
        float tributary=fractal(x*8.15f+idx,fall*9.7f+idx,4,.48f);
        float spine=noise(x*11.f+idx+.14f*wq,fall*4.3f+idx);
        float bed=smooth(.008f,.144f,fall);
        x+=bed*(.017f*tributary+.018f*spine);
        q+=bed*(.014f*spine-.012f*tributary);
    }
    float high=r.profile(x);
    if(layer<5) {
        float s=.029f;
        high=.34f*high+.21f*(r.profile(x-s)+r.profile(x+s))+.12f*(r.profile(x-2*s)+r.profile(x+2*s));
    }
    else {
        // Rounded saddles between the facets of a broken, broader crest.
        const float span=.013f;
        high=.55f*high+.16f*(r.profile(x-span)+r.profile(x+span))
              +.065f*(r.profile(x-span*2)+r.profile(x+span*2));
    }
    float delta=abs(q)*(q<0?r.front:r.back);
    if(layer>1 && layer<5) delta*=.71f+min(.3f,1.63f*abs(q));
    if(high-delta < -.115f*rough) return -.002f;
    // Folded, intersecting spurs. The high frequencies are stretched down
    // the fall line, leaving long grooves broken up by small fractured ledges.
    float p=x*17.82f+q*7.6f+idx+wx*.28f, d=q*11.7f-x*4.3f+wq*.21f+idx;
    // Ravines fan out from the watershed. Their broad branches follow the
    // fall line, while smaller ledges cut across the faces at another angle.
    if(alpine) {
        float fall=max(.0f,-q);
        float divide=layer==5?-.333f:mixf(-.722f,.532f,smooth(-.172f,.226f,x));
        float radial=divide+(x-divide)/(1+1.91f*fall);
        float channel=radial*26.73f+idx+.49f*wq+.17f*wx;
        float bed=noise(channel,fall*5.8f+idx);
        float fork=noise(channel*1.72f+fall*7.f,fall*10.4f);
        float gully=1.f-smooth(.019f,.42f,abs(bed+.35f*fork));
        high+=rough*smooth(.0f,.052f,fall)*(.019f*bed-.037f*gully);
        p=radial*17.f+fall*3.1f+idx+.16f*wx;
        d=q*17.f-x*4.3f+wq*.135f+idx;
    }
    float n=0,amp=alpine?.049f:.056f;
    for(int k=0;k<8;k++){
        float f=noise(p,d);
        n+=amp*(.43f-abs(f));
        float a=p*2.05f+d*.43f;
        d=d*2.05f-p*.43f+21.48f; p=a+5.51f;
        amp*=alpine?.468f:.526f;
    }
    float folded=fractal(x*43+q*18+idx+wx*.44f,q*16+idx,6,.49f);
    float shape=high-delta +rough*(n+(alpine?.009f:.014f)*folded);
    float start=layer==0 ? nearZ : mixf(ridges[layer-1].z,r.z,.357f);
    float t=clamp01((r.z-z)/(r.z-start));
    float ramp=t*t*t;
    shape-=.46f*ramp*ramp;
    if(alpine && shape>-.024f) {
        // Bedding planes cut the steep lower cliffs at a shallower angle
        // than the branching gullies. Small ledges trap ribbons of snow.
        float lower=smooth(.014f,.131f,-q);
        float plane=shape*36.f+x*(layer%2?7.4f:-8.1f)+.39f*wx;
        float beds=fractal(x*5.7f+idx,plane+idx,4,.44f);
        float bench=1-smooth(.027f,.317f,abs(beds));
        shape+=rough*lower*(.0091f*beds+.0068f*bench+.011f*wx);
    }
    return r.z*shape;
}
struct Pixel {
    Vec normal;
    Vec color;
    float z=1e4f,ao=1;
    u8 kind=0;
};
enum: u8 { STONE=10, SNOW=22, EARTH=36, PINE=50, TRUNK=58, WALL=70, ROOF=80, GLASS=100, METAL=85, LAMP=236, LIGHT=247 };
vector<Pixel> frame(pixelCount);
vector<float> grid;
vector<float> depths(steps);
vector<int> layerOf(steps);
vector<float> mirrorMap(W*mirrorH,0);
vector<float> mirrorDepth(W*mirrorH,1e4f);
float gridAt(int i,int j){return grid[clamp(i,0,W-1)+clamp(j,0,steps-1)*W];}
void fillMirror(int i,int j,float z,float src){
    if(j<0 || j>=mirrorH || i<0 || i>=W) return;
    auto k=i+j*W;
    if(z<mirrorDepth[k]){mirrorDepth[k]=z;mirrorMap[k]=src;}
}
void plot(int i,int j,Pixel pix,bool reflect=true){
    if(i<0||i>=W||j<0||j>=H||pix.z<=.01f) return;
    if(pix.z<=frame[i+j*W].z) frame[i+j*W]=pix;
    if(reflect) fillMirror(i,py(2*(horizon+eye/pix.z)-screenY(j)),pix.z,screenY(j));
}
float ambient(int i,int j,float y,Vec N){
    // Approximate solid angle subtended by the surrounding heightfield.
    float open=0;
    for (auto dir : array<array<int,2>,6>{{{0,-1},{1,0},{-1,0},{0,1},{1,-1},{-1,-1}}}){
        float wall=0;
        for(int s=2; s<=130; s=s*2+1){
            float dz=depths[clamp(j+dir[1]*s,0,steps-1)]-depths[j];
            float dx=dir[0]*(s/scale)*depths[j]+angle(i)*dz;
            float dy=gridAt(i+dir[0]*s,j+dir[1]*s)-y;
            Vec v=Vec{dx,dy,dz}.unit();
            wall=max(wall,v.dot(N));
        }
        open+=1-wall;
    }
    return clamp01(open*(1.f/6.f));
}
void terrain() {
    grid.resize(W*steps);
    for(int j=0;j<steps;j++){
        float z=depthAt(j);
        int l=0;
        while(size_t(l+1)<ridges.size()&& z>mixf(ridges[l].z,ridges[l+1].z,.357f)) l++;
        layerOf[j]=l; depths[j]=z;
        for(int i=0;i<W;i++) grid[i+j*W]=surface(angle(i),z,l);
    }
    fprintf(stderr,"Heightfield complete\n");
    for(int i=0;i<W;i++) {
        float x=angle(i);
        int top=H, bottom=0;
        for(int j=1;j<steps-1;j++){
            if(layerOf[j]!=layerOf[j-1]) bottom=0;
            float z=depths[j],y=gridAt(i,j);
            if(y<0) continue;
            float base=horizon+eye/z;
            int land=py(project(y,z)), flip=py(reflectY(y,z));
            int end=min(top,py(base)+1);
            if(flip>=bottom){
                for(int r=max(bottom,py(base));r<=min(flip,mirrorH-1);r++) fillMirror(i,r,z,2*base-screenY(r));
                bottom=max(bottom,flip+1);
            }
            if(land>=end) continue;
            top=land;
            float dx=(gridAt(i+1,j)-gridAt(i-1,j))*.5f*scale/z;
            float dz=(gridAt(i,j+1)-gridAt(i,j-1))/(depths[j+1]-depths[j-1])-x*dx;
            Vec N=Vec{-dx,1,-dz}.unit();
            float ao=ambient(i,j,y,N);
            float absx=x*z, n=fractal(absx*5.f+y*2.6f,z*5.f,4);
            float grit=noise(absx*307.f,z*307.f)+.56f*hash2(i,j);
            float bands=fractal(absx*19.f+z*3.f,(y-absx*.19f-z*.36f)*47.f+.84f*n,5,.55f);
            float rockLight=clamp01(.56f+n*.23f+bands*.149f+grit*.12f);
            Vec rock=mixv({.175f,.187f,.211f},{.562f,.493f,.41f},rockLight);
            float forest=smooth(.82f,.185f,y+n*.055f)*smooth(.24f,.68f,N.y+.209f*grit);
            // The broad slope determines whether snow can settle. Wind scours
            // convex ridges and piles snow in concave gullies and ledges.
            constexpr int span=9;
            float sx=(gridAt(i+span,j)-gridAt(i-span,j))*scale/(2*span*z);
            float sz=(gridAt(i,j+span)-gridAt(i,j-span))/
                (depths[min(steps-1,j+span)]-depths[max(0,j-span)])-x*sx;
            Vec macro=Vec{-sx,1,-sz}.unit();
            float hollow=(gridAt(i+span,j)+gridAt(i-span,j)+gridAt(i,j+span)+gridAt(i,j-span)-4*y)*31.f/z;
            float heightline=y/(1.f+.137f*max(0.f,z-4.1f))-.967f+.15f*n+.082f*bands;
            float drift=.18f*clamp(heightline,-.8f,.94f)+.27f*(1-ao)+.52f*N.y+.33f*macro.y
                       +.129f*clamp(hollow,-1.f,1.f)+.046f*grit+.142f*bands;
            float snow=smooth(-.326f,.108f,heightline)*smooth(.308f,.562f,drift);
            if(layerOf[j]>=5) N=mixv(N,macro,.19f+.23f*snow).unit();
            float wet=smooth(.004f,.02f,y);
            float meadow=smooth(-.23f,.25f,n+.26f*grit);
            Vec conifer=mixv({.088f,.129f,.115f},{.279f,.30f,.139f},meadow);
            Vec col=mixv(rock,conifer,forest*wet);
            col=mixv(col,Vec{.935f,.967f,1.f}*(.96f+.05f*bands),snow);
            u8 tag=snow>.58f?SNOW:(forest>.5f?EARTH:STONE);
            for (int r=max(0,land);r<end;r++){
                float speck=1+hash2(i,r)*.067f;
                Vec facet=N;
                if(layerOf[j]>=5 && end-land>1){
                    float a=angle(i),b=screenY(r);
                    float seam=noise(a*371.f+b*162.f,b*466.f);
                    float split=noise(a*601.f-b*114.f,b*677.f);
                    facet=Vec{N.x+.099f*seam,max(0.f,N.y+.118f*split),N.z-.084f*seam}.unit();
                    speck*=1+.063f*seam;
                }
                plot(i,r,{facet,col*(speck*(.655f+.345f*wet)),z,ao,tag},false);
            }
        }
    }
    fprintf(stderr,"Terrain normals and materials complete\n");
}

#include "forest.h"
#include "village.h"
#include "shadows.h"

void exportBuffers() {
    vector<Color> normals(pixelCount),paint(pixelCount);
    vector<Color> mirror(W*(mirrorH-py(horizon)));
    for(int j=0;j<H;j++) for(int i=0;i<W;i++){
        auto& p=frame[i+j*W];
        if(p.kind) {
            normals[i+j*W]={toByte(.5f+p.normal.x*.5f),toByte(.5f+p.normal.z*.5f),toByte(p.ao),u8(1+253*clamp01(log(p.z/nearZ)/logSpan))};
            for(int k=0;k<3;k++)normals[i+j*W][k]=quantize(normals[i+j*W][k],8);
            paint[i+j*W]={toByte(p.color.x),toByte(p.color.y),toByte(p.color.z),p.kind};
        }
    }
    for(int i=0;i<W;i++){
        float edge=horizon;
        for(int j=py(horizon);j<mirrorH;j++){
            float y=screenY(j);
            if(j<H && frame[i+j*W].kind)edge=y;
            float src=mirrorMap[i+j*W];
            if(src<=0) src=2*horizon-y;
            // Where a peninsula hides the source behind a tree, constrain the
            // lookup to the background instead of reflecting a foreground tree
            // into a strip of water that lies several ridges behind it.
            int row=clamp(py(src),0,H-1);
            float waterZ=eye/max(.0001f,y-horizon);
            if(frame[i+row*W].z<waterZ*.95f){
                for(int diff=1;diff<192;diff++){
                    int up=max(0,row-diff),down=min(H-1,row+diff);
                    if(frame[i+up*W].z>waterZ*.95f && frame[i+up*W].kind){
                        src=screenY(up);break;
                    }
                    if(frame[i+down*W].z>waterZ*.95f && frame[i+down*W].kind){
                        src=screenY(down);break;
                    }
                }
            }
            // A 14-bit source coordinate is within 0.06 px at 1800p.
            int v=min(65535,int(clamp01(src)*16383.75f+.5f)*4);
            int k=i+(j-py(horizon))*W;
            mirror[k]={u8(v>>8),u8(v&255),toByte((edge-horizon)*4.f),255};
        }
    }
    save(".work/atlas/normal.png",normals.data(),W,H);
    save(".work/atlas/material.png",paint.data(),W,H);
    save(".work/atlas/mirror.png",mirror.data(),W,mirrorH-py(horizon));
}
void relief() {
    int w=W/2,h=H/2;
    vector<Color> file(w*h);
    for(int j=0;j<h;j++) for(int i=0;i<w;i++){
        auto p=frame[i*2+j*2*W]; Vec c={.54f,.7f,.8f};
        if(p.kind){
            float light=max(0.f,p.normal.dot(Vec{.86f,.45f,.25f}.unit()));
            float haze=1-exp(-p.z*.14f);
            c=mixv(p.color*(.4f+1.05f*light)*p.ao,{.78f,.79f,.83f},haze);
        } else if(screenY(j*2)>horizon) c={.15f,.31f,.42f};
        file[i+j*w]={toByte(c.x),toByte(c.y),toByte(c.z),255};
    }
    save(".work/relief.png",file.data(),w,h);
}

int main(){
    terrain();
    village();
    forest();
    stands();
    waterfront();
    relief();
    exportBuffers();
    shadows();
}
