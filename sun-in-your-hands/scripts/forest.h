// The forest is rasterized into the same depth and material maps as the rock.
// Individual bough normals retain some side light even on a shaded hillside.
float ground(float x, float z) {
    return max(0.f,gridAt(px(x),int(.5f+steps*log(z/nearZ)/logSpan)));
}
// Keep roots away from the footprints of the buildings. In particular a
// far ridge tree can otherwise grow through an overhanging slate roof.
struct Footprint {Vec base,r,b;float w,d;};
vector<Footprint> buildings;
bool occupied(float x,float z) {
    if(z<.331f||z>.458f||x<.149f||x>.722f)return false;
    for(const auto& site:buildings){
        Vec offset=Vec{x*z,0,z}-site.base;
        if(abs(offset.dot(site.r))<site.w+.00081f&&abs(offset.dot(site.b))<site.d+.00081f)return true;
    }
    return false;
}
void fir(float x,float z,float y,float size,float slender) {
    if(occupied(x,z))return;
    int tx=px(x),ty=py(project(y,z));
    int h=max(3,int(size*scale/z));
    float lean=range(-.056f,.056f);
    float number=range(3,10);
    float phase=range(2,34);
    float seed=range(-912,913);
    float root=range(0,.17f);
    float width=range(.081f,.192f)*slender;
    Vec base=mixv({.085f,.156f,.153f},{.231f,.302f,.147f},range(.03f,1));
    float value=range(.64f,1.23f);
    float cut=.2f+range(.08f,.23f);
    for(int r=0;r<=h;r++){
        float f=r/float(h);
        float g=clamp01(f/(1-root));
        int j=ty+r-h;
        int center=tx+int(lean*(h-r)+noise(f*1.52f,phase)*.011f*h);
        float ring=phase+g*number;
        float whorl=.5f+.5f*sin(2*pi*(ring+.3f*noise(ring,phase)));
        float spread=1-(1-g)*(1-g*.38f);
        float a=(1.f-.31f*whorl)+.27f*noise(r*.27f,seed)+.16f*rand01();
        float b=(1.f-.27f*whorl)+.27f*noise(r*.31f,seed-37)+.19f*rand01();
        float w=h*width*spread*(1-.64f*smooth(.83f,1.f,g));
        if(f>(1-root)) w=0;
        int left=int(w*a+.5f),right=int(w*b+.5f);
        if(h>60){
            int trunk=max(1,int(.008f*h*g));
            for(int t=0;t<trunk;t++) plot(center+t,j,{{.6f,.0f,-.8f},{.18f,.128f,.08f},z,.66f,TRUNK});
        }
        if(f>(1-root)) continue;
        for(int d=-left;d<=right;d++){
            float side=d/(w+1.f), tip=abs(side);
            float sprig=noise(d*.27f+seed,r*.43f+tip*3.1f);
            float needle=rand01();
            if(tip>.33f && sprig*.77f+needle < .58f*(tip-.32f)+cut*.45f)continue;
            float brightness=(.79f+.37f*sprig+.27f*needle-.28f*whorl+.2f*tip);
            Vec n=Vec{side*.92f+.35f*sprig,.64f-.38f*whorl+.26f*needle,.05f-.74f*(1-clamp01(tip))}.unit();
            float occ=clamp01(.84f+.22f*tip-.28f*g+.13f*sprig);
            Vec albedo=base*(value*brightness*(1.17f-.33f*g));
            float depth=z-size*.109f*(1-clamp01(tip));
            plot(center+d,j,{n,albedo,depth,occ,PINE});
        }
    }
}
void forest() {
    rng.seed(421729);
    // Stratified distribution gives distinct near trunks instead of a
    // continuous brush. Leave a terrace clear around the village.
    for(int n=0;n<200500;n++){
        float z=exp(range(log(.19f),log(2.42f)));
        float x=range(-1.22f,1.22f);
        float y=ground(x,z);
        if(y<.0019f||y>.458f)continue;
        int i=px(x),j=int(steps*log(z/nearZ)/logSpan);
        float dy=abs(gridAt(i,j-3)-gridAt(i,j+3));
        if(dy>z*.0063f && rand01()>.1f) continue;
        float density=noise(x*z*46.f,z*46.f)*.5f+.6f;
        if(z<.318f) density*=.072f;
        else if(z<.6f) density*=.20f;
        else if(z<1.09f) density*=.51f;
        if(z>.31f && z<.57f && x<.49f && (z<.422f || x<.31f)) density*=.019f;
        if(rand01()>density)continue;
        float age=range(.004f,.0155f)*(1+.18f*noise(x*z*23.f,z*20.f));
        if(z<.31f)age*=1.26f;
        if(z>.55f)age*=.84f;
        if(y<.003f)age*=.61f;
        fir(x,z,y-.0014f,age,range(.72f,1.29f));
    }
    for(auto [x,h]: vector<Knot>{{-.753f,.052f},{-.738f,.049f},{-.704f,.034f},{-.682f,.043f},{-.617f,.036f},{-.579f,.021f},{-.548f,.014f}}){
        float z=.24f;
        if(ground(x,z)<.002f)continue;
        fir(x,z,ground(x,z)-.002f,h,.853f);
    }
}
// A broadleaf canopy, assembled from clumps so its gaps catch the backlight.
// Smaller, flatter ellipsoids share the same contact shading for the moraine.
void clump(float x,float y,float z,float radius,float tall,Vec col,bool leaves){
    float size=radius/z*scale;
    float seed=range(3,3500);
    int h=int(size*tall*1.3f)+1,w=int(size*1.28f)+1;
    int a=px(x),b=py(project(y,z));
    for(int j=-h;j<=h;j++)for(int i=-w;i<=w;i++){
        float u=i/size,v=-j/(size*tall);
        float f=noise(i*.36f+seed,j*.36f);
        float r=noise(u*2.7f,v*3.1f+seed);
        float detail=rand01();
        float circle=u*u+v*v;
        float perturb=.33f*r+.21f*f;
        if(circle+perturb>1 || (leaves&&circle>.65f&&detail<.22f))continue;
        float nz=sqrt(max(.0f,1-circle));
        Vec n=Vec{u+.5f*f,max(.008f,v+.38f*r),-nz+.13f*f}.unit();
        float identity=1+.18f*r+.23f*f+.31f*(detail-.5f);
        float ao=clamp01(.68f+.28f*v+.17f*f);
        float depth=z-radius*(nz-.11f*perturb);
        if(screenY(b+j)>horizon+eye/depth)continue;
        plot(a+i,b+j,{n,col*identity,depth,ao,u8(leaves?PINE:STONE)});
    }
}
void crown(float x,float z,float y,float size){
    Vec leaves=mixv({.146f,.218f,.106f},{.409f,.399f,.17f},rand01());
    if(rand01()<.18f)leaves=mixv({.272f,.142f,.071f},{.493f,.321f,.134f},rand01());
    int trunk=px(x);
    for(int j=py(project(y+size*.7f,z));j<py(project(y,z));j++)
        plot(trunk,j,{{0,.2f,-.98f},{.18f,.128f,.08f},z,.5f,TRUNK});
    for(int i=0;i<14;i++){
        float r=range(.113f,.269f)*size;
        float theta=range(0,2*pi);
        float extent=range(.03f,.30f);
        float u=x+size*cos(theta)*extent/z;
        float h=y+size*(.6f+sin(theta)*extent);
        float q=z+size*range(-.17f,.17f);
        clump(u,h,q,r,range(.82f,1.38f),leaves*range(.75f,1.09f),true);
    }
}
void stands(){
    // Interrupted bands of smaller firs on steep ground. Distant trees are
    // individual geometry too, down to a single pixel against the skyline.
    rng.seed(66152);
    for(int k=0;k<131000;k++){
        float z=range(.599f,1.58f),x=range(-1.16f,1.16f);
        float y=ground(x,z);
        float local=noise(z*8.7f,x*19.4f)+.41f*noise(z*47,x*36);
        if(y<.0019f||y>.354f||local<-.31f)continue;
        float h=range(.0046f,.0166f)*(.77f+local*.246f);
        fir(x,z,y-.0011f,h,range(.87f,1.58f));
    }
    for(int i=0;i<2650;i++){
        float z=range(.185f,.245f),x=range(-1.27f,-.51f);
        float y=ground(x,z);
        if(y<.001f || noise(x*9,z*81)<-.38f)continue;
        float size=range(.004f,.018f);
        if(i%11==0)crown(x,z,y,size*.58f);
        else fir(x,z,y-.00038f,size,range(.83f,1.48f));
    }
    for(int i=0;i<610;i++){
        float x=range(-1.21f,-.515f);
        float z=.171f;
        while(ground(x,z)<.00014f&&z<.242f)z+=.00081f;
        if(z>.24f)continue;
        float r=range(.00031f,.0026f);
        z-=range(.00017f,.0072f);
        clump(x,r*.19f,z,r,range(.43f,1.11f),{.309f,.284f,.258f},false);
    }
    for(int i=0;i<2950;i++){
        float z=range(.34f,.452f),x=range(.278f,1.19f);
        float y=ground(x,z);
        if(y<.002f|| (x<.562f && z<.424f) || (x<.66f && z<.405f))continue;
        if(noise(x*12,z*77)<-.43f)continue;
        fir(x,z,y-.0007f,range(.008f,.025f),range(.81f,1.45f));
    }
    // Let the rocky point continue beyond the village on wider screens.
    // The shallow bank follows the surveyed waterline of this ridge.
    rng.seed(18689);
    for(int i=0;i<689;i++){
        float x=range(.707f,1.205f);
        float z=.273f;
        while(ground(x,z)<.00014f&&z<.423f)z+=.00067f;
        if(z>.422f)continue;
        float scatter=.56f+.38f*noise(x*28,2.77f);
        float r=range(.00038f,.00374f)*scatter;
        float foot=z-range(.001f,.0095f)*scatter;
        clump(x,r*.18f,foot,r,range(.41f,1.16f),{.33f,.301f,.279f},false);
        if(i%2==0){
            float q=z+range(.00008f,.0057f);
            float h=ground(x,q);
            if(h<.00031f)continue;
            if(i%14==0)crown(x,q,h,range(.0031f,.011f));
            else fir(x,q,h-.00044f,range(.0052f,.024f),range(.81f,1.22f));
        }
    }
}
