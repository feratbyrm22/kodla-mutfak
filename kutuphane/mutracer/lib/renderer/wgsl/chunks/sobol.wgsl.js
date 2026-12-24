import { zSobolPackedPermutations, sobolD1Steps } from '../../sampling.js';
export default /* wgsl */ `
const CAMERA_PIXEL=0u;
const CAMERA_LENS=1u;
const CAMERA_WAVELENGTH=2u;
const CAMERA_BEVEL_BASE=3u;
const LIGHT_SELECT=0u;
const LIGHT_POSITION=1u;
const BSDF_LOBE=2u;
const BSDF_DIRECTION=3u;
const MEDIUM_CHANNEL=4u;
const MEDIUM_DISTANCE=5u;
const PHASE_DIRECTION=6u;
const RUSSIAN_ROULETTE=7u;
const BOUNCE_STRIDE=64u;

var<private>aJ:vec2u;
var<private>aC:u32;
var<private>samplingBounce:u32=0u;
var<private>hashedCounter:u32=0u;
fn cD(lv:u32)->u32{
var x=lv;
x^=x>>16u;x*=0x7feb352du;
x^=x>>15u;x*=0x846ca68bu;
return x^(x>>16u);
}
fn am(a:u32,b:u32)->u32{
return cD(a^cD(b+0x9e3779b9u));
}
fn je(lv:u32,seed:u32)->u32{
var x=lv+seed;
x^=x*0x6c50b47cu;x^=x*0xb82f1e52u;
x^=x*0xc7afe638u;x^=x*0x8d22f6e6u;
return x;
}
fn vG(x:u32,seed:u32)->u32{
return reverseBits(je(reverseBits(x),seed));
}

fn tM(lv:u32)->u32{
var r=reverseBits(lv);
${sobolD1Steps.map(([shift, mask]) => `r^=(r<< ${shift}u)&0x${mask.toString(16)}u;`).join("\n  ")}
return r;
}
fn zY(index:u32,seed:u32)->vec2f{
let i=vG(index,am(seed,0u));
let x=reverseBits(je(i,am(seed,1u)));
let y=vG(tM(i),am(seed,2u));
return vec2f(f32(x>>8u),f32(y>>8u))*(1.0/16777216.0);
}
fn wy(p:vec2u)->u32{
var v=p&vec2u(255u);
v=(v|(v<<vec2u(4u)))&vec2u(0x0f0fu);
v=(v|(v<<vec2u(2u)))&vec2u(0x3333u);
v=(v|(v<<vec2u(1u)))&vec2u(0x5555u);
return v.x|(v.y<<1u);
}
${zSobolPackedPermutations.map((v, i) => `const Z_PERM_${i} = ${v}u;`).join("\n")}
fn lB(wF:u32)->u32{
let group=wF>>2u;
var word=Z_PERM_5;
${[0, 1, 2, 3, 4].map(i => `word=select(word,Z_PERM_${i},group== ${i}u);`).join("\n  ")}
return(word>>((wF&3u)*8u))&255u;
}
fn rZ(lW:u32,dim:u32,logSPP:u32)->u32{
let odd=logSPP&1u;
let xR=8u+((logSPP+1u)>>1u);
var result=0u;
for(var digit=i32(xR)-1;digit>=i32(odd);digit--){
let shift=2u*u32(digit)-odd;

var vm=0u;
if(shift<30u){vm=lW>>(shift+2u);}
let wF=(cD(vm^(0x55555555u*dim))>>24u)%24u;
let d=(lW>>shift)&3u;
result|=((lB(wF)>>(2u*d))&3u)<<shift;
}
if(odd!=0u){
result|=(lW&1u)^(cD((lW>>1u)^(0x55555555u*dim))&1u);
}
return result;
}

fn aZ(slot:u32)->u32{
return CAMERA_BEVEL_BASE+u32(BEVEL_SAMPLES)+samplingBounce*BOUNCE_STRIDE+slot;
}
fn lightDim(candidate:u32,slot:u32)->u32{
if(candidate==0u){
if(slot==2u){return aZ(8u);}
return aZ(slot);
}
return aZ(9u+(candidate-1u)*3u+slot);
}

var<private>hC:vec4u;
var<private>hD:u32;
var<private>fM:bool=false;
var<private>da:bool=false;
var<private>dD:u32;
var<private>gM:u32;
var<private>eU:vec2f;
fn dm(dim:u32){

let kW=aJ.x+aJ.y*u32(rtUniform.outputSize.x);
let key=vec4u(dim,aC,kW,rtUniform.sequenceSeed);
if(fM&&all(hC==key)&&hD==rtUniform.zSobolLogSPP){return;}
hC=key;hD=rtUniform.zSobolLogSPP;
fM=true;da=false;
var seed=am(am(kW,dim),rtUniform.sequenceSeed);
var index=aC;
if(SAMPLING_PATTERN==1){
var logSPP=rtUniform.zSobolLogSPP;
if(index==0u){logSPP=0u;}
else{index-=1u;}

var jJ=index>>logSPP;
let mask=(1u<<logSPP)-1u;
let lW=(wy(aJ)<<logSPP)|(index&mask);
index=rZ(lW,dim,logSPP);
let tile=aJ>>vec2u(8u);
seed=am(am(dim,rtUniform.sequenceSeed),am(tile.x,tile.y));

if(aC!=0u){jJ+=1u;}
seed=am(seed,jJ);
}
dD=vG(index,am(seed,0u));
gM=seed;
let x=reverseBits(je(dD,am(seed,1u)));
eU.x=f32(x>>8u)*(1.0/16777216.0);
}
fn mf(dim:u32)->vec2f{
dm(dim);
if(!da){
let y=vG(tM(dD),am(gM,2u));
eU.y=f32(y>>8u)*(1.0/16777216.0);
da=true;
}
return EPS+(1.0-2.0*EPS)*eU;
}
fn sample1D(dim:u32)->f32{
if(SAMPLING_PATTERN==2){return EPS+(1.0-2.0*EPS)*rand();}
dm(dim);
return EPS+(1.0-2.0*EPS)*eU.x;
}
fn sample2D(dim:u32)->vec2f{
if(SAMPLING_PATTERN==2){
let x=sample1D(dim);let y=sample1D(dim);
return vec2f(x,y);
}
return mf(dim);
}

fn cm(slot:u32)->f32{
let dim=am(am(samplingBounce,slot),hashedCounter)|0x80000000u;
hashedCounter+=1u;
if(SAMPLING_PATTERN==2){return EPS+(1.0-2.0*EPS)*rand();}

let kW=aJ.x+aJ.y*u32(rtUniform.outputSize.x);
let seed=am(am(kW,dim),rtUniform.sequenceSeed);
let i=vG(aC,am(seed,0u));
let x=reverseBits(je(i,am(seed,1u)));
return EPS+(1.0-2.0*EPS)*(f32(x>>8u)*(1.0/16777216.0));
}
`;
