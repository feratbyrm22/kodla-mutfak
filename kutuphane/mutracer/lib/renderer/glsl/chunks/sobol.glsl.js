import { zSobolPackedPermutations, sobolD1Steps } from '../../sampling.js';
export default /* glsl */ `
uint reverseBits(uint x){
x=((x&0x55555555u)<<1u)|((x>>1u)&0x55555555u);
x=((x&0x33333333u)<<2u)|((x>>2u)&0x33333333u);
x=((x&0x0f0f0f0fu)<<4u)|((x>>4u)&0x0f0f0f0fu);
x=((x&0x00ff00ffu)<<8u)|((x>>8u)&0x00ff00ffu);
return(x<<16u)|(x>>16u);
}

const uint CAMERA_PIXEL=0u;
const uint CAMERA_LENS=1u;
const uint CAMERA_WAVELENGTH=2u;
const uint CAMERA_BEVEL_BASE=3u;
const uint LIGHT_SELECT=0u;
const uint LIGHT_POSITION=1u;
const uint BSDF_LOBE=2u;
const uint BSDF_DIRECTION=3u;
const uint MEDIUM_CHANNEL=4u;
const uint MEDIUM_DISTANCE=5u;
const uint PHASE_DIRECTION=6u;
const uint RUSSIAN_ROULETTE=7u;
const uint BOUNCE_STRIDE=64u;

uvec2 aJ;
uint aC;
uint samplingBounce=0u;
uint hashedCounter=0u;
uint cD(uint lv){
uint x=lv;
x^=x>>16u;x*=0x7feb352du;
x^=x>>15u;x*=0x846ca68bu;
return x^(x>>16u);
}
uint am(uint a,uint b){
return cD(a^cD(b+0x9e3779b9u));
}
uint je(uint lv,uint seed){
uint x=lv+seed;
x^=x*0x6c50b47cu;x^=x*0xb82f1e52u;
x^=x*0xc7afe638u;x^=x*0x8d22f6e6u;
return x;
}
uint vG(uint x,uint seed){
return reverseBits(je(reverseBits(x),seed));
}

uint tM(uint lv){
uint r=reverseBits(lv);
${sobolD1Steps.map(([shift, mask]) => `r^=(r<< ${shift}u)&0x${mask.toString(16)}u;`).join("\n  ")}
return r;
}
vec2 zY(uint index,uint seed){
uint i=vG(index,am(seed,0u));
uint x=reverseBits(je(i,am(seed,1u)));
uint y=vG(tM(i),am(seed,2u));
return vec2(float(x>>8u),float(y>>8u))*(1.0/16777216.0);
}
uint wy(uvec2 p){
uvec2 v=p&uvec2(255u);
v=(v|(v<<uvec2(4u)))&uvec2(0x0f0fu);
v=(v|(v<<uvec2(2u)))&uvec2(0x3333u);
v=(v|(v<<uvec2(1u)))&uvec2(0x5555u);
return v.x|(v.y<<1u);
}
${zSobolPackedPermutations.map((v, i) => `const uint Z_PERM_${i} = ${v}u;`).join("\n")}
uint lB(uint wF){
uint group=wF>>2u;
uint word=Z_PERM_5;
${[0, 1, 2, 3, 4].map(i => `word=group== ${i}u?Z_PERM_${i} :word;`).join("\n  ")}
return(word>>((wF&3u)*8u))&255u;
}
uint rZ(uint lW,uint dim,uint logSPP){
uint odd=logSPP&1u;
uint xR=8u+((logSPP+1u)>>1u);
uint result=0u;
for(int digit=int(xR)-1;digit>=int(odd);digit--){
uint shift=2u*uint(digit)-odd;

uint vm=0u;
if(shift<30u){vm=lW>>(shift+2u);}
uint wF=(cD(vm^(0x55555555u*dim))>>24u)%24u;
uint d=(lW>>shift)&3u;
result|=((lB(wF)>>(2u*d))&3u)<<shift;
}
if(odd!=0u){
result|=(lW&1u)^(cD((lW>>1u)^(0x55555555u*dim))&1u);
}
return result;
}

uint aZ(uint slot){
return CAMERA_BEVEL_BASE+uint(BEVEL_SAMPLES)+samplingBounce*BOUNCE_STRIDE+slot;
}

uvec4 hC;
uint hD;
bool fM=false;
bool da=false;
uint dD;
uint gM;
vec2 eU;
void dm(uint dim){

uint kW=aJ.x+aJ.y*uint(round(1.0/pixelSize.x));
uvec4 key=uvec4(dim,aC,kW,uint(sequenceSeed));
if(fM&&all(equal(hC,key))&&hD==uint(zSobolLogSPP)){return;}
hC=key;hD=uint(zSobolLogSPP);
fM=true;da=false;
uint seed=am(am(kW,dim),uint(sequenceSeed));
uint index=aC;
if(samplingPattern==1){
uint logSPP=uint(zSobolLogSPP);
if(index==0u){logSPP=0u;}
else{index-=1u;}

uint jJ=index>>logSPP;
uint mask=(1u<<logSPP)-1u;
uint lW=(wy(aJ)<<logSPP)|(index&mask);
index=rZ(lW,dim,logSPP);
uvec2 tile=aJ>>uvec2(8u);
seed=am(am(dim,uint(sequenceSeed)),am(tile.x,tile.y));

if(aC!=0u){jJ+=1u;}
seed=am(seed,jJ);
}
dD=vG(index,am(seed,0u));
gM=seed;
uint x=reverseBits(je(dD,am(seed,1u)));
eU.x=float(x>>8u)*(1.0/16777216.0);
}
vec2 mf(uint dim){
dm(dim);
if(!da){
uint y=vG(tM(dD),am(gM,2u));
eU.y=float(y>>8u)*(1.0/16777216.0);
da=true;
}
return EPS+(1.0-2.0*EPS)*eU;
}
float sample1D(uint dim){
if(samplingPattern==2){return EPS+(1.0-2.0*EPS)*rand();}
dm(dim);
return EPS+(1.0-2.0*EPS)*eU.x;
}
vec2 sample2D(uint dim){
if(samplingPattern==2){
float x=sample1D(dim);float y=sample1D(dim);
return vec2(x,y);
}
return mf(dim);
}

float cm(uint slot){
uint dim=am(am(samplingBounce,slot),hashedCounter)|0x80000000u;
hashedCounter+=1u;
if(samplingPattern==2){return EPS+(1.0-2.0*EPS)*rand();}

uint kW=aJ.x+aJ.y*uint(round(1.0/pixelSize.x));
uint seed=am(am(kW,dim),uint(sequenceSeed));
uint i=vG(aC,am(seed,0u));
uint x=reverseBits(je(i,am(seed,1u)));
return EPS+(1.0-2.0*EPS)*(float(x>>8u)*(1.0/16777216.0));
}
`;
