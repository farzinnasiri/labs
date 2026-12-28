// Small, actual solids on the shore. Inverse-depth interpolation lets buildings
// intersect the terrain and one another at the correct perspective.
struct Point {float x,y,w;};
Point screen(Vec a){
    return {(a.x/a.z-x0)*scale,(project(a.y,a.z)-atlasY)*scale,1/a.z};
}
void triangle(Vec v0, Vec v1, Vec v2, Vec col, u8 tag, float ao=1.f) {
    Vec N=(v1-v0).cross(v2-v0).unit();
    if(N.dot(v0)>0)N=N*-1;
    auto a=screen(v0),b=screen(v1),c=screen(v2);
    float minX=floor(min(a.x,min(b.x,c.x))), maxX=ceil(max(a.x,max(b.x,c.x)));
    float minY=floor(min(a.y,min(b.y,c.y))), maxY=ceil(max(a.y,max(b.y,c.y)));
    float area=(b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    if(abs(area)<1e-4f)return;
    for(int j=minY;j<maxY;j++) for(int i=minX;i<maxX;i++){
        float x=i+.5f-a.x,y=j+.5f-a.y;
        float u=((c.y-a.y)*x-(c.x-a.x)*y)/area;
        float v=((b.x-a.x)*y-(b.y-a.y)*x)/area;
        if(u<0||v<0||u+v>1)continue;
        float z=1/(a.w+(b.w-a.w)*u+(c.w-a.w)*v);
        if(screenY(j)>horizon+eye/z)continue;
        float detail=1.f+.067f*hash2(i,j);
        if(tag==ROOF){
            float row=(eye+(horizon-screenY(j))*z)*1850.f;
            detail*=.824f+.225f*(row-floor(row));
        }
        if(tag==WALL)detail*=.962f+.068f*noise(i*.72f,j*.23f);
        plot(i,j,{N,col*detail,z,ao,tag});
    }
}
void quad(Vec a,Vec b,Vec c,Vec d,Vec color,u8 tag,float ao=1.f) {
    triangle(a,b,c,color,tag,ao);triangle(a,c,d,color,tag,ao);
}
const Vec up={0,1,0};
const Vec wood={.227f,.162f,.121f},zinc={.256f,.291f,.315f},lime={.89f,.834f,.709f},
    stone={.436f,.417f,.373f}, dark={.128f,.138f,.152f};
struct Site{
    Vec base,r,b;
    Site(Vec location,float theta):
        base(location),r{cos(theta),0,sin(theta)},b{-sin(theta),0,cos(theta)}{}
    Vec p(float i,float j,float k)const{return base+r*i+up*j+b*k;}
    void box(float x,float z,float w,float d,float low,float high, Vec col,u8 kind,float ao=1)const{
        auto a=p(x-w,low,z-d),f=p(x+w,low,z-d),h=p(x+w,low,z+d),l=p(x-w,low,z+d);
        auto u=up*(high-low);
        quad(a,f,f+u,a+u,col,kind,ao);
        quad(f,h,h+u,f+u,col*.94f,kind,ao);
        quad(h,l,l+u,h+u,col,kind,ao);
        quad(l,a,a+u,l+u,col*.94f,kind,ao);
        quad(a+u,f+u,h+u,l+u,col,kind,ao);
    }
    void roof(float x,float z,float w,float d,float eave,float ridge,Vec color,Vec wall) const {
        float e=w*.114f;
        auto nose=p(x,ridge,z-d),tail=p(x,ridge,z+d);
        auto a=p(x-w,eave,z-d),h=p(x+w,eave,z-d),f=p(x+w,eave,z+d),l=p(x-w,eave,z+d);
        triangle(a,h,nose,wall,WALL,.81f);
        triangle(f,l,tail,wall,WALL,.78f);
        float y=eave-e*(ridge-eave)/w;
        auto front=p(x,ridge,z-d-e),rear=p(x,ridge,z+d+e);
        auto ra=p(x-w-e,y,z-d-e),rb=p(x+w+e,y,z-d-e),rc=p(x+w+e,y,z+d+e),rd=p(x-w-e,y,z+d+e);
        quad(ra,rd,rear,front,color,ROOF);
        quad(rb,rc,rear,front,color*.95f,ROOF);
        Vec trim=up*(-e*.44f);
        for(auto pair:array<pair<Vec,Vec>,5>{{{ra,front},{front,rb},{rb,rc},{ra,rd},{rear,rc}}}){
            auto [u,v]=pair;
            quad(u,v,v+trim,u+trim,wood,ROOF,.7f);
        }
    }
    void window(Vec center,Vec axis,float w,float h,bool arch=false,float probability=.72f)const{
        Vec l=axis*w,d=up*h;
        u8 kind=(rand01()<probability)?u8(101+int(117*rand01())):GLASS;
        Vec tint=mixv({.118f,.181f,.206f},{.346f,.399f,.429f},rand01());
        quad(center-l-d,center+l-d,center+l+d,center-l+d,tint,kind,.75f);
        // Dark central mullions silhouetted in a lit room.
        if(w>.00043f && !arch && probability>.25f && kind%3) {
            Vec n=axis.cross(up);
            if(n.dot(center)>0)n=n*-1;
            Vec mid=center+n*.000029f,t=l*.127f;
            quad(mid-t-d,mid+t-d,mid+t+d,mid-t+d,wood,WALL,.67f);
        }
        if(arch) for(int i=0;i<5;i++){
            float a=pi*i/5,b=pi*(i+1)/5;
            auto origin=center+d;
            triangle(origin,origin+l*cos(a)+up*(w*sin(a)),origin+l*cos(b)+up*(w*sin(b)),tint,kind);
        }
    }
};
void house(float x,float z,float w,float d,float h,float angle,int floors,float lift=0){
    float y=max(.0014f,ground(x,z)-.00076f)+lift;
    Site s({x*z,y,z},angle);
    buildings.push_back({s.base,s.r,s.b,w,d});
    Vec wallColor=mixv({.535f,.354f,.24f},{.954f,.889f,.733f},rand01());
    if(rand01()<.33f)wallColor=mixv({.392f,.239f,.175f},{.666f,.396f,.239f},rand01());
    Vec tiles=mixv({.319f,.186f,.158f},{.568f,.277f,.166f},rand01());
    if(rand01()<.47f)tiles=zinc*range(.64f,1.31f);
    float top=h+w*range(.661f,1.135f);
    s.box(0,0,w*1.03f,d*1.03f,-y,.00041f,stone,WALL,.68f);
    s.box(0,0,w,d,.0004f,h,wallColor,WALL,.90f);
    s.box(0,0,w+.00013f,d+.00013f,h-.00044f,h,wood,ROOF,.74f);
    if(wallColor.x<.66f) {
        s.box(0,0,w+.00006f,d+.00006f,h*.49f,h*.54f,wood,ROOF,.84f);
        for(int side:{-1,1})s.box(w*side,-d,.00016f,.00014f,.00038f,h,wood,ROOF,.8f);
    }
    s.roof(0,0,w,d,h,top,tiles,wallColor);
    if(rand01()<.87f){
        s.box(w*.49f,d*.42f,.00051f,.00048f,h*.93f,top+.00038f,lime*.71f,WALL);
        s.box(w*.49f,d*.42f,.00063f,.0006f,top+.00038f,top+.00068f,dark,ROOF);
    }
    float win=min(.00053f,h/floors*.139f);
    for(int level=0;level<floors;level++){
        float floor=h*(.52f+level)/floors;
        for(int i=-1;i<=1;i++){
            float xx=.58f*w*i;
            s.window(s.p(xx,floor,-d-.00007f),s.r,win,win*1.48f);
            if(wallColor.x>.56f){
                for(int side:{-1,1})
                    s.box(xx+side*win*1.444f,-d-.00007f,win*.31f,.00010f,floor-win*1.48f,floor+win*1.48f,wood,WALL);
            }
            s.box(xx,-d-.00014f,win*1.34f,.00018f,floor-win*1.82f,floor-win*1.39f,stone,WALL);
        }
        for(int i=-1;i<=1;i++)for(int dir:{-1,1})
            s.window(s.p(dir*(w+.00007f),floor,.63f*i*d),s.b,win,win*1.42f);
        if(level>0&&rand01()<.68f) {
            s.box(0,-d,w*.95f,.000762f,floor-win*2.15f,floor-win*.91f,wood*.85f,WALL,.75f);
            s.box(0,-d-.00081f,w*.98f,.00009f,floor-win*1.04f,floor-win*.7f,wood*1.21f,WALL);
            for(int k=-5;k<=5;k++){
                float xx=w*k*.168f;
                s.box(xx,-d-.00079f,.000063f,.00007f,floor-win*2.09f,floor-win*.88f,wood*1.45f,WALL);
            }
        }
    }
    s.window(s.p(0,h+(top-h)*.31f,-d-.000062f),s.r,win,win*1.2f);
}
void chapel(float x,float z){
    float y=ground(x,z)-.00051f;
    Site s({x*z,y,z},.37f);
    const Vec copper={.161f,.255f,.258f};
    float a=.0068f,d=.013f,h=.012f;
    buildings.push_back({s.base,s.r,s.b,a,d+.004f});
    s.box(0,0,a*1.08f,d*1.03f,-y,.001f,stone,WALL,.77f);
    s.box(0,0,a,d,0,h,lime,73);
    for(int k=-3;k<=3;k++)s.box(-a,k*d*.316f,.00037f,.00023f,.0011f,h,lime*.88f,73);
    s.box(0,0,a*1.025f,d*1.022f,h-.00053f,h,lime*.79f,WALL);
    s.roof(0,0,a,d,h,.0216f,zinc*.94f,lime);
    for(int j=-2;j<=2;j++)
        s.window(s.p(-a-.00008f,.007f,j*d*.34f),s.b,.00074f,.0022f,true,1);
    for(int j:{-1,1})s.window(s.p(j*a*.64f,.0062f,-d-.0001f),s.r,.00072f,.002f,true,1);
    float b=.00365f,t=-d-.00129f,cap=.0296f;
    s.box(0,t,b*1.14f,b*1.145f,-.005f,.0018f,stone,WALL);
    s.box(0,t,b,b,.0018f,cap,lime*1.037f,73);
    for(int k:{-1,1}){
        s.box(b*k,t-b,.000196f,.000251f,.0018f,cap,lime*.82f,WALL,.89f);
        s.box(-b,t+b*k,.00017f,.000203f,.0018f,cap,lime*.78f,WALL,.91f);
    }
    for(float q:{.0163f,.024f,cap}) {
        s.box(0,t,b*1.075f,b*1.075f,q-.00035f,q,lime*.8f,WALL);
        s.box(0,t,b*1.11f,b*1.11f,q,q+.00023f,zinc,ROOF);
    }
    s.window(s.p(0,.0036f,t-b-.0001f),s.r,.0014f,.0024f,true,.0f);
    for(int i:{-1,1}){
        s.window(s.p(i*.00131f,.02641f,t-b-.000094f),s.r,.00073f,.00129f,true,.3f);
        s.window(s.p(-b-.000083f,.02641f,t+i*.00131f),s.b,.00071f,.0013f,true,.3f);
    }
    // Real clock and the dormers of a flared copper spire.
    for(int side=0;side<2;side++){
        Vec face=side?s.p(-b-.00014f,.02005f,t):s.p(0,.02005f,t-b-.00014f);
        Vec right=side?s.b:s.r, out=(side?s.r:s.b)*-.00008f;
        for(int i=0;i<16;i++){
            float u=2*pi*i/16,v=2*pi*(i+1)/16;
            Vec p=right*cos(u)+up*sin(u),q=right*cos(v)+up*sin(v);
            triangle(face,face+p*.00227f,face+q*.00227f,dark,ROOF);
            triangle(face+out,face+out+p*.00182f,face+out+q*.00182f,lime,LAMP);
        }
        triangle(face+out*2-right*.00025f,face+out*2+right*.00016f,face+out*2+up*.00153f,dark,ROOF);
        triangle(face+out*2-up*.00023f,face+out*2+up*.00022f,face+out*2+right*.00135f,dark,ROOF);
    }
    for(int i=0;i<8;i++){
        float a=(i+.5f)*pi*.25f,b=a+pi*.25f;
        auto ring=[&](float k,float w,float h){return s.p(w*sin(k),h,t+w*cos(k));};
        auto p=ring(a,.00541f,cap+.00016f),q=ring(b,.00541f,cap+.00016f);
        auto u=ring(a,.00388f,cap+.00382f),v=ring(b,.00388f,cap+.00382f);
        quad(p,q,v,u,copper,ROOF);
        triangle(u,v,s.p(0,.055f,t),copper,ROOF);
    }
    s.box(0,t,.00023f,.00023f,.054f,.0594f,{.6f,.421f,.196f},METAL);
    s.box(0,t,.0011f,.00015f,.05676f,.05711f,{.67f,.5f,.28f},METAL);
}
void pier(float x,float z,float length,float yaw){
    Site s({x*z,0,z},yaw);
    s.box(0,0,.00161f,length,.00069f,.0011f,wood,WALL);
    for(int k=-1;k<=1;k++)for(int side:{-1,1})
        s.box(side*.00146f,k*length*.93f,.00019f,.00019f,0,.00204f,wood,WALL);
    s.box(.00146f,-length*.93f,.00012f,.00012f,0,.0046f,dark,METAL);
    s.box(.00146f,-length*.93f,.00036f,.00036f,.0046f,.0052f,lime,LIGHT);
}
void village(){
    // House dimensions and the sequence of lit windows must stay independent
    // of the number of boughs drawn in the forest.
    rng.seed(39142);
    chapel(.315f,.422f);
    // Upper farmhouses and the terraces below the belfry.
    for(auto [x,z]:vector<Knot>{{.251f,.423f},{.274f,.438f},{.358f,.431f},{.392f,.427f},{.418f,.428f},{.461f,.422f},{.501f,.421f},{.539f,.434f},{.593f,.407f},{.624f,.398f},{.369f,.414f},{.415f,.413f},{.47f,.408f},{.493f,.398f},{.532f,.406f},{.581f,.396f},{.664f,.393f}}){
        house(x,z,range(.00388f,.00663f),range(.0041f,.0066f),range(.0058f,.0109f),range(-.94f,1.05f),2);
    }
    for(auto [x,z]: vector<Knot>{{.192f,.417f},{.219f,.416f},{.254f,.412f},{.275f,.405f},{.306f,.401f},{.331f,.408f},{.361f,.402f},{.39f,.397f},{.424f,.4f},{.459f,.391f},{.488f,.383f},{.52f,.382f},{.547f,.38f},{.59f,.373f},{.63f,.368f},{.673f,.36f}}){
        house(x,z,range(.00302f,.0048f),range(.00365f,.00551f),range(.0046f,.008f),range(-.88f,1.05f),2);
    }
    for(auto [x,z]:vector<Knot>{{.231f,.401f},{.35f,.392f},{.418f,.385f},{.523f,.366f},{.58f,.362f}})pier(x,z,.012f,range(-.62f,.59f));
    for(auto [x,z]:vector<Knot>{{.175f,.419f},{.23f,.421f},{.279f,.419f},{.353f,.414f},{.377f,.412f},{.398f,.405f},{.486f,.394f},{.488f,.406f},{.553f,.394f},{.633f,.379f}}){
        for(int k=-1;k<=1;k++){
            float u=x+.005f*k;
            fir(u,z,ground(u,z)-.0002f,range(.008f,.022f),range(.59f,.92f));
        }
    }
}

float bankZ(float x) {
    for(float z=.327f;z<.423f;z+=.00032f)if(ground(x,z)>.00017f)return z;
    return .422f;
}
void dory(float x,float z,float length,float yaw){
    Site s({x*z,0,z},yaw);
    Vec hull=rand01()>.35f?lime:Vec{.517f,.104f,.057f};
    float radius=.243f*length;
    auto edge=[&](float a,float r,float y){
        return s.p(length*r*cos(a),y+.00041f*pow(cos(a),4.f),radius*r*sin(a));
    };
    float high=length*.229f;
    for(int i=0;i<18;i++){
        float u=i*pi/9,v=(i+1)*pi/9;
        quad(edge(u,.6f,-.00015f),edge(v,.6f,-.00015f),edge(v,1,high),edge(u,1,high),hull,WALL);
        quad(edge(u,1,high),edge(v,1,high),edge(v,.91f,high+.00014f),edge(u,.91f,high+.00014f),wood,ROOF);
        triangle(edge(u,.91f,high),edge(v,.91f,high),s.p(0,.00013f,0),wood*.62f,WALL);
    }
    if(rand01()>.47f){
        s.box(length*.14f,0,.000095f,.000095f,0,length*1.91f,wood,METAL);
        s.box(0,0,length*.51f,radius*.61f,high,high+.00038f,lime,ROOF);
    }
}
void waterfront(){
    rng.seed(734871);
    // Masons' quay, capped in stone and interrupted by the rocky coves.
    for(float x=.195f;x<.71f;x+=.005f){
        float z=bankZ(x)-.00117f;
        float wave=noise(x*17,4.78f);
        if(wave>-.48f){
            Site s({x*z,0,z},-.27f);
            float cap=.00189f+.00067f*wave;
            s.box(0,0,.00197f,.00176f,-.001f,cap,stone*range(.63f,.896f),WALL,.78f);
            s.box(0,0,.00204f,.00188f,cap,cap+.00019f,stone*1.29f,WALL);
        }
        for(int k=0;k<3;k++){
            float r=range(.00026f,.00114f);
            clump(x+range(-.0021f,.0021f),.21f*r,z-range(.0017f,.0032f),r,range(.43f,.92f),stone*range(.72f,.96f),false);
        }
    }
    for(float x=.196f;x<.67f;x+=range(.021f,.043f)){
        float z=bankZ(x)-.0016f;
        Site s({x*z,0,z},.12f);
        s.box(0,0,.000142f,.000142f,.0009f,.0043f,wood,METAL);
        s.box(0,0,.000311f,.000311f,.0042f,.00482f,lime,LIGHT);
        s.box(0,0,.000401f,.000388f,.00482f,.00502f,wood,METAL);
    }
    for(int i=0;i<240;i++){
        float x=range(.18f,.71f);
        float z=bankZ(x)+range(.00051f,.024f);
        float y=ground(x,z);
        if(y<.0004f)continue;
        if(i%3==0)crown(x,z,y,range(.0013f,.0053f));
        else clump(x,y+.0005f,z,range(.0006f,.00221f),range(.76f,1.31f),{.166f,.271f,.126f},true);
    }
    for(auto [x,z]:vector<Knot>{{.187f,.419f},{.215f,.410f},{.258f,.417f},{.297f,.406f},{.344f,.399f},{.377f,.397f},{.432f,.395f},{.467f,.402f},{.449f,.389f},{.488f,.382f},{.514f,.406f},{.538f,.391f},{.554f,.375f},{.585f,.377f},{.601f,.407f},{.625f,.383f},{.65f,.364f},{.679f,.394f},{.71f,.354f}}){
        crown(x,z,ground(x,z),range(.0041f,.0131f));
    }
    for(auto [x,z]:vector<Knot>{{.242f,.385f},{.281f,.391f},{.368f,.376f},{.444f,.371f},{.519f,.343f},{.56f,.342f}}) {
        dory(x,z,range(.0029f,.00493f),range(-.4f,.821f));
    }
    // A few tiny farms and lanterns on the opposite shore.
    for(int i=0;i<44;i++) {
        float x=range(-.61f,-.155f);
        if(x>-.348f&&x<-.269f) continue;
        float z=.53f;
        while(ground(x,z)<.0001f&&z<.739f) z+=.0015f;
        if(z>.731f) continue;
        z+=range(.0f,.011f);
        float y=ground(x,z);
        Site s({x*z,y,z},range(-1,1));
        s.box(0,0,.0023f,.0021f,-.0015f,.0034f,lime*.71f,WALL);
        s.roof(0,0,.0023f,.0021f,.0034f,.00495f,wood,lime*.57f);
        s.window(s.p(.001f,.00168f,-.00221f),s.r,.000412f,.00061f,false,.79f);
        s.window(s.p(-.001f,.00168f,-.00221f),s.r,.000421f,.00061f,false,.82f);
    }
}
