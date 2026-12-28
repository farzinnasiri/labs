// Fraction of a finite solar disc above the local skyline. Integrate across
// vertical chords for four projected radii. The display shader interpolates
// these on the fly, so shadows have a soft far edge and a crisp contact edge.
void penumbra(const vector<float>& crests,int w,int count) {
    constexpr int outW=512,rows=192;
    constexpr int taps=23;
    vector<Color> trans(outW*rows*count);
    for(int k=0;k<count;k++)for(int x=0;x<outW;x++) {
        for(int channel=0;channel<4;channel++){
            float r=.002f+.014f*channel;
            float area=0,light[rows]={};
            for(int q=0;q<taps;q++) {
                float dx=(q+.5f)*2/taps-1;
                float chord=r*sqrt(1-dx*dx);
                area+=2*chord;
                float u=clamp(((x+.5f)/outW+dx*r/width)*w-.5f,0.f,float(w-1));
                int ix=int(u);
                float y=mixf(crests[ix+k*w],crests[min(ix+1,w-1)+k*w],u-ix);
                int start=max(0,int((y-chord+.18f)*rows/.84f)-1);
                for(int j=start;j<rows;j++){
                    float a=(j+.5f)*.84f/rows-.18f;
                    light[j]+=clamp(a+chord-y,0.f,2*chord);
                }
            }
            for(int y=0;y<rows;y++){
                trans[(y+k*rows)*outW+x][channel]=quantize(toByte(light[y]/area));
            }
        }
    }
    save(".work/atlas/crests.png",trans.data(),outW,rows*count);
}
