/*
 * OpenPBR energy-compensation, EON and thin-film portions Copyright 2026 Adobe.
 * Licensed under the Apache License, Version 2.0.
 * https://www.apache.org/licenses/LICENSE-2.0
 */
/*
 * Renderer-specific OpenPBR layered BSDF.
 *
 * The prepare/eval/sample/pdf organization and fixed-lobe composition follow:
 * - https://github.com/adobe/openpbr-bsdf
 * - https://github.com/portsmouth/OpenPBR-viewer
 *
 * This compact GPU implementation reuses the renderer's GGX VNDF and volume
 * integrator. Adobe's opaque-dielectric energy tables are used for the base
 * rough-diffuse/specular coupling; fuzz still uses an analytic approximation.
 */
import { OPENPBR_METAL_ENERGY_LUT_ROW, OPENPBR_METAL_ENERGY_LUT_AVERAGE_ROW, OPENPBR_DIELECTRIC_ENERGY_LUT_ROW, OPENPBR_DIELECTRIC_ENERGY_LUT_AVERAGE_ROW, OPENPBR_DIELECTRIC_REFLECTION_RATIO_LUT_ROW } from '../../decodeOpenPbrEnergyLut.js';
const LOBE_INDICES = [0, 1, 2, 3, 4, 5, 6];
export function createOpenPbrBsdfWgsl(hasAnisotropyDirections = true, hasCoatNormals = false, materialHooks = {}) {
    // Preserve the existing member position: bit 0 is texture/rotation; bit 1 is MaterialX.
    const directionFlags = !!(materialHooks.graph || materialHooks.materialXNormals);
    return /* wgsl */ `
const OPENPBR_LOBE_FUZZ:i32=0;
const OPENPBR_LOBE_COAT:i32=1;
const OPENPBR_LOBE_METAL:i32=2;
const OPENPBR_LOBE_SPECULAR:i32=3;
const OPENPBR_LOBE_TRANSMISSION:i32=4;
const OPENPBR_LOBE_DIFFUSE:i32=5;
const OPENPBR_LOBE_SUBSURFACE:i32=6;
const OPENPBR_LOBE_COUNT:i32= ${LOBE_INDICES.length};

struct OpenPbrBasis{
tangent:vec3f,
bitangent:vec3f,
normal:vec3f,
};

struct OpenPbrPreparedBsdf{
material:OpenPbrResolvedMaterial,
basis:OpenPbrBasis,
${hasAnisotropyDirections ? /* wgsl */ `
coatBasis:OpenPbrBasis,
directionFrames:bool,
` : /* wgsl */ ``}
${hasCoatNormals ? /* wgsl */ `    coatViewLocal:vec3f,` : ''}
viewLocal:vec3f,
diffuseColor:vec3f,
specularEtaTOverEtaI:f32,
refractionEtaTOverEtaI:f32,
transmissionReflectionIor:f32,
thinFilmExteriorIor:f32,
thinFilmBaseIor:f32,
specularAlpha:f32,
diffuseSpecularEnergyCompensation:f32,
coatBaseScale:vec3f,
metalMsScale:vec3f,
metalMsFactor:f32,
metalMsProbability:f32,

dielectricMsReflectionScale:vec3f,
dielectricMsTransmissionScale:vec3f,
dielectricMsViewLoss:f32,
dielectricMsReflectionRatio:f32,
dielectricMsProbability:f32,

weights:array<f32,OPENPBR_LOBE_COUNT>,
probabilities:array<f32,OPENPBR_LOBE_COUNT>,
};

fn aB(color:vec3f)->f32{
return dot(color,vec3f(0.212671,0.715160,0.072169));
}

fn cS(bs:f32)->f32{
let value=(bs-1.0)/(bs+1.0);
return value*value;
}

fn bf(
bs:f32,
specularWeight:f32
)->f32{
let vM=min(
cS(bs)*specularWeight,
0.9999
);
let vO=sqrt(vM);
let mz=(1.0+vO)/(1.0-vO);
return select(mz,1.0/mz,bs<1.0);
}

fn ae(cw:f32,relativeIor:f32)->f32{
if(abs(relativeIor-1.0)<1e-6){
return 0.0;
}
return sampling_dielectric_fresnel(cw,relativeIor);
}

fn aF(ior:f32)->f32{
if(ior<1.0){
return 15.0-((1.0/ior-1.0)/1.5)*15.0;
}
return 16.0+((ior-1.0)/1.5)*15.0;
}

fn F(uY:i32,row:i32)->f32{
return textureLoad(openPbrEnergyLut,vec2i(uY,row),0).r;
}

fn gs(
dH:f32,
bN:f32,
iz:f32
)->f32{
let bA=clamp(dH,0.0,31.0);
let aK=clamp(bN,0.0,31.0);
let br=clamp(iz,0.0,31.0);
let dT=i32(floor(bA));
let aP=i32(floor(aK));
let cH=i32(floor(br));
let hW=min(dT+1,31);
let ci=min(aP+1,31);
let eV=min(cH+1,31);
let cj=bA-f32(dT);
let cu=aK-f32(aP);
let lO=br-f32(cH);

let yp=F(cH,dT*32+aP);
let yq=F(eV,dT*32+aP);
let yr=F(cH,dT*32+ci);
let ys=F(eV,dT*32+ci);
let yt=F(cH,hW*32+aP);
let yu=F(eV,hW*32+aP);
let yv=F(cH,hW*32+ci);
let yw=F(eV,hW*32+ci);
let v00=mix(yp,yt,cj);
let v01=mix(yq,yu,cj);
let v10=mix(yr,yv,cj);
let v11=mix(ys,yw,cj);
return mix(
mix(v00,v10,cu),
mix(v01,v11,cu),
lO
);
}

fn gU(dH:f32,bN:f32)->f32{
let bA=clamp(dH,0.0,31.0);
let aK=clamp(bN,0.0,31.0);
let dT=i32(floor(bA));
let aP=i32(floor(aK));
let hW=min(dT+1,31);
let ci=min(aP+1,31);
let cj=bA-f32(dT);
let cu=aK-f32(aP);
let v00=F(aP,1024+dT);
let v01=F(ci,1024+dT);
let v10=F(aP,1024+hW);
let v11=F(ci,1024+hW);
return mix(
mix(v00,v10,cj),
mix(v01,v11,cj),
cu
);
}

fn ej(
dH:f32,
bN:f32,
iz:f32
)->f32{
let bA=clamp(dH,0.0,31.0);
let aK=clamp(bN,0.0,31.0);
let br=clamp(iz,0.0,31.0);
let dT=i32(floor(bA));
let aP=i32(floor(aK));
let cH=i32(floor(br));
let hW=min(dT+1,31);
let ci=min(aP+1,31);
let eV=min(cH+1,31);
let cj=bA-f32(dT);
let cu=aK-f32(aP);
let lO=br-f32(cH);

let yp=F(cH, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +dT*32+aP);
let yq=F(eV, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +dT*32+aP);
let yr=F(cH, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +dT*32+ci);
let ys=F(eV, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +dT*32+ci);
let yt=F(cH, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +hW*32+aP);
let yu=F(eV, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +hW*32+aP);
let yv=F(cH, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +hW*32+ci);
let yw=F(eV, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +hW*32+ci);
let v00=mix(yp,yt,cj);
let v01=mix(yq,yu,cj);
let v10=mix(yr,yv,cj);
let v11=mix(ys,yw,cj);
return mix(
mix(v00,v10,cu),
mix(v01,v11,cu),
lO
);
}

fn ei(dH:f32,bN:f32)->f32{
let bA=clamp(dH,0.0,31.0);
let aK=clamp(bN,0.0,31.0);
let dT=i32(floor(bA));
let aP=i32(floor(aK));
let hW=min(dT+1,31);
let ci=min(aP+1,31);
let cj=bA-f32(dT);
let cu=aK-f32(aP);
let v00=F(aP, ${OPENPBR_DIELECTRIC_ENERGY_LUT_AVERAGE_ROW} +dT);
let v01=F(ci, ${OPENPBR_DIELECTRIC_ENERGY_LUT_AVERAGE_ROW} +dT);
let v10=F(aP, ${OPENPBR_DIELECTRIC_ENERGY_LUT_AVERAGE_ROW} +hW);
let v11=F(ci, ${OPENPBR_DIELECTRIC_ENERGY_LUT_AVERAGE_ROW} +hW);
return mix(
mix(v00,v10,cj),
mix(v01,v11,cj),
cu
);
}

fn eM(dH:f32,bN:f32)->f32{
let bA=clamp(dH,0.0,31.0);
let aK=clamp(bN,0.0,31.0);
let dT=i32(floor(bA));
let aP=i32(floor(aK));
let hW=min(dT+1,31);
let ci=min(aP+1,31);
let cj=bA-f32(dT);
let cu=aK-f32(aP);
let v00=F(aP, ${OPENPBR_DIELECTRIC_REFLECTION_RATIO_LUT_ROW} +dT);
let v01=F(ci, ${OPENPBR_DIELECTRIC_REFLECTION_RATIO_LUT_ROW} +dT);
let v10=F(aP, ${OPENPBR_DIELECTRIC_REFLECTION_RATIO_LUT_ROW} +hW);
let v11=F(ci, ${OPENPBR_DIELECTRIC_REFLECTION_RATIO_LUT_ROW} +hW);
return mix(
mix(v00,v10,cj),
mix(v01,v11,cj),
cu
);
}

fn aX(ior:f32,alpha:f32,cosine:f32)->f32{
return ej(aF(ior),sqrt(alpha)*31.0,cosine*31.0);
}
fn bb(ior:f32,alpha:f32)->f32{
return ei(aF(ior),sqrt(alpha)*31.0);
}
fn bW(ior:f32,alpha:f32)->f32{
return eM(aF(ior),sqrt(alpha)*31.0);
}

fn aR(alpha:f32,cosine:f32)->f32{
let iN=clamp(sqrt(alpha)*31.0,0.0,31.0);
let br=clamp(cosine*31.0,0.0,31.0);
let r0=i32(floor(iN));
let c0=i32(floor(br));
let r1=min(r0+1,31);
let c1=min(c0+1,31);
return mix(
mix(F(c0, ${OPENPBR_METAL_ENERGY_LUT_ROW} +r0),F(c1, ${OPENPBR_METAL_ENERGY_LUT_ROW} +r0),fract(br)),
mix(F(c0, ${OPENPBR_METAL_ENERGY_LUT_ROW} +r1),F(c1, ${OPENPBR_METAL_ENERGY_LUT_ROW} +r1),fract(br)),
fract(iN));
}

fn cn(alpha:f32)->f32{
let index=clamp(sqrt(alpha)*31.0,0.0,31.0);
let i0=i32(floor(index));
return mix(F(i0, ${OPENPBR_METAL_ENERGY_LUT_AVERAGE_ROW}),
F(min(i0+1,31), ${OPENPBR_METAL_ENERGY_LUT_AVERAGE_ROW}),fract(index));
}

fn ba(value:f32,ior:f32)->f32{
if((ior>2.5)|(ior<0.4)){
let xo=cS(2.5);
let progress=(cS(ior)-xo)/(1.0-xo);
return(1.0-progress)*value;
}
return value;
}

fn au(
ior:f32,
alpha:f32,
cosine:f32
)->f32{
let value=gs(
aF(ior),
sqrt(alpha)*31.0,
cosine*31.0
);
return ba(value,ior);
}

fn ck(ior:f32,alpha:f32)->f32{
let value=gU(
aF(ior),
sqrt(alpha)*31.0
);
return ba(value,ior);
}

fn openpbr_to_world(basis:OpenPbrBasis,direction:vec3f)->vec3f{
return direction.x*basis.tangent
+direction.y*basis.bitangent
+direction.z*basis.normal;
}

fn openpbr_to_local(basis:OpenPbrBasis,direction:vec3f)->vec3f{
return vec3f(
dot(direction,basis.tangent),
dot(direction,basis.bitangent),
dot(direction,basis.normal)
);
}

fn fu(
aV:vec3f,
normal:vec3f,
anisotropy:f32
)->OpenPbrBasis{
var basis:OpenPbrBasis;
basis.normal=normal;
var tangent=aV;
var bitangent=vec3f(0.0);
if((dot(tangent,tangent)<0.001)|(anisotropy<=0.0)){
sampling_orthonormal_basis(normal,&tangent,&bitangent);
}
else{
bitangent=normalize(cross(normal,tangent));
tangent=normalize(cross(bitangent,normal));
}
basis.tangent=tangent;
basis.bitangent=bitangent;
return basis;
}

fn kS(
aw:f32,
aj:f32,
J:f32,
ad:f32
)->f32{
return(aw*J-aj*ad)
/(aw*J+aj*ad);
}

fn kR(
aw:f32,
aj:f32,
J:f32,
ad:f32
)->f32{
return(aj*J-aw*ad)
/(aw*ad+aj*J);
}

fn hv(
aw:f32,
aj:f32,
J:f32,
ad:f32
)->f32{
return 2.0*aw*J
/(aw*J+aj*ad);
}

fn hu(
aw:f32,
aj:f32,
J:f32,
ad:f32
)->f32{
return 2.0*aw*J
/(aw*ad+aj*J);
}

fn aW(a:vec2f,b:vec2f)->vec2f{
return vec2f(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);
}

fn bh(a:vec2f,b:vec2f)->vec2f{
let ai=max(dot(b,b),1e-9);
return vec2f(
(a.x*b.x+a.y*b.y)/ai,
(a.y*b.x-a.x*b.y)/ai
);
}

fn iI(value:vec2f)->vec2f{
let gT=length(value);
let vL=sqrt(max(0.0,0.5*(gT+value.x)));
let fp=sqrt(max(0.0,0.5*(gT-value.x)));
return vec2f(vL,select(-fp,fp,value.y>=0.0));
}

fn bS(
J:f32,
aw:f32,
aj:vec2f,
sZ:bool
)->vec2f{
let qf=sqrt(max(0.0,1.0-J*J));
let vq=bh(vec2f(aw,0.0),aj);
let hQ=vq*qf;
var ad=iI(
vec2f(1.0,0.0)-aW(hQ,hQ)
);
if(aW(aj,ad).y<0.0){
ad=-ad;
}

let fV=vec2f(aw*J,0.0);
let eC=aW(aj,ad);
if(sZ){
let bY=aj*J;
let bV=ad*aw;
return bh(
bY-bV,
bY+bV
);
}
return bh(
fV-eC,
fV+eC
);
}

fn er(
jj:f32,
ha:f32,
qw:f32,
oz:f32,
kY:vec2f,
phase:f32
)->f32{
let pb=vec2f(cos(phase),sin(phase));
let iL=aW(kY,pb);
let jh=iL*(ha*oz);
let ai=vec2f(1.0,0.0)-iL*qw;
let hP=vec2f(jj,0.0)
+bh(jh,ai);
return dot(hP,hP);
}

fn aq(
J:f32,
wavelength:f32,
thickness:f32,
aN:f32,
cc:f32,
ew:vec2f
)->f32{
let di=clamp(abs(J),1e-5,1.0);
let hI=pow(aN/cc,2.0)
*(1.0-di*di);
if(hI>=1.0){
return 1.0;
}
let cR=sqrt(1.0-hI);
let mq=kS(
aN,cc,di,cR
);
let mp=kR(
aN,cc,di,cR
);
let jS=hv(
aN,cc,di,cR
);
let jR=hu(
aN,cc,di,cR
);
let gI=cc*cR
/max(aN*di,1e-9);
let phase=2.0*PI*(2.0*cc*thickness*cR)/wavelength;
var reflectance=0.0;

for(var kX=0u;kX<(rtUniform.loopUnrollGuard>>1u);kX++){
let jj=select(mq,mp,kX==1u);
let ha=select(jS,jR,kX==1u);
let kY=bS(
cR,cc,ew,kX==1u);
reflectance+=er(jj,ha,
-jj,ha*gI,kY,phase);
}
return clamp(0.5*reflectance,0.0,1.0);
}

fn openpbr_metal_fresnel(cosine:f32,f0:vec3f,tint:vec3f)->vec3f{
let tK=mix(f0,vec3f(1.0),aI(cosine));
if(all(tint==vec3f(1.0))){return tK;}
let df=1.0/7.0;
let nO=1.0-df;
let fT=mix(f0,vec3f(1.0),aI(df));
let dc=1.0-cosine;
let sJ=cosine*aI(cosine)*dc
/(df*pow(nO,6.0));
return clamp(tK-sJ*(fT-tint*fT),vec3f(0.0),vec3f(1.0));
}

fn cM(f0:f32,wt:f32)->vec2f{
let dO=clamp(f0,0.0,0.99);
let gZ=sqrt(dO);
let sX=(1.0-dO)/(1.0+dO);
let sU=(1.0+gZ)/max(1.0-gZ,1e-9);
let ior=mix(sU,sX,clamp(wt,0.0,1.0));
let kC=(
(ior+1.0)*(ior+1.0)*dO
-(ior-1.0)*(ior-1.0)
)/max(1.0-dO,1e-9);
return vec2f(ior,sqrt(max(kC,0.0)));
}

fn bK(thickness:f32,weight:f32)->f32{
return clamp(weight,0.0,1.0)*smoothstep(1e-9,30.0,thickness);
}

fn bC(
material:OpenPbrResolvedMaterial,
color:vec3f,
viewLocal:vec3f,
lightLocal:vec3f,
fE:f32,
pdf:ptr<function,f32>
)->vec3f{
*pdf=0.0;
if(lightLocal.z<=0.0){
return vec3f(0.0);
}

let roughness=material.diffuseRoughness;
let hn=0.5-2.0/(3.0*PI);
let qb=2.0/3.0-28.0/(15.0*PI);
let qo=lightLocal.z;
let og=viewLocal.z;
let directional=dot(lightLocal,viewLocal)-qo*og;
let hk=select(
directional,
directional/max(max(qo,og),1e-7),
directional>0.0
);
let iS=1.0/(1.0+hn*roughness);
let pi=color*INVPI*iS
*(1.0+roughness*hk);

let cY=1.0-qo;
let outputComplement=1.0-og;
let qg=cY*(
0.0571085289+cY*(
0.491881867+cY*(
-0.332181442+cY*0.0714429953
)
)
);
let outputGOverPi=outputComplement*(
0.0571085289+outputComplement*(
0.491881867+outputComplement*(
-0.332181442+outputComplement*0.0714429953
)
)
);
let rt=(1.0+roughness*qg)
/(1.0+hn*roughness);
let outputAlbedo=(1.0+roughness*outputGOverPi)
/(1.0+hn*roughness);
let gj=iS*(1.0+qb*roughness);
let hY=color*color*gj
/max(vec3f(1e-7),vec3f(1.0)-color*(1.0-gj));
let mQ=hY*INVPI
*max(1e-7,1.0-outputAlbedo)
*max(1e-7,1.0-rt)
/max(1e-7,1.0-gj);
*pdf=lightLocal.z*INVPI;
return(pi+mQ)*fE;
}

fn aQ(viewCosine:f32,roughness:f32)->f32{
let x=clamp(viewCosine,0.0,1.0);
let y=clamp(roughness,0.01,1.0);
let scale=y*(0.0206607+1.58491*y)
/(0.0379424+y*(1.32227+y));
let mean=y*(-0.193854+y*(-1.14885+y*(1.7932-0.95943*y*y)))
/(0.046391+y);
let offset=y*(0.000654023+(-0.0207818+0.119681*y)*y)
/(1.26264+y*(-1.92021+y));
let gaussian=exp(-0.5*pow((x-mean)/scale,2.0))
/(scale*sqrt(2.0*PI));
return max(gaussian+offset,0.0);
}

fn kQ(
material:OpenPbrResolvedMaterial,
viewLocal:vec3f,
lightLocal:vec3f,
pdf:ptr<function,f32>
)->vec3f{
*pdf=0.0;
if((viewLocal.z<=0.0)|(lightLocal.z<=0.0)){
return vec3f(0.0);
}
let albedo=aQ(
viewLocal.z,
material.fuzzRoughness
);
*pdf=lightLocal.z*INVPI;
return material.fuzzColor*albedo*INVPI;
}

fn ak(
material:OpenPbrResolvedMaterial,
viewLocal:vec3f,
lightLocal:vec3f,
aa:vec3f,
fresnel:vec3f,
pdf:ptr<function,f32>
)->vec3f{
*pdf=0.0;
if(lightLocal.z<=0.0){
return vec3f(0.0);
}

let alpha=vec2f(material.alphaX,material.alphaY);
let distribution=sampling_ggx_ndf(aa,alpha);
let kN=aD(viewLocal,alpha);
let eg=kN
*aD(lightLocal,alpha);

*pdf=kN*distribution/(4.0*max(viewLocal.z,1e-8));
return fresnel*distribution*eg
/(4.0*max(lightLocal.z*viewLocal.z,1e-8));
}

fn dg(
material:OpenPbrResolvedMaterial,
relativeIor:f32,
tint:vec3f,
viewLocal:vec3f,
lightLocal:vec3f,
aa:vec3f,
fresnel:vec3f,
pdf:ptr<function,f32>
)->vec3f{
*pdf=0.0;
if(lightLocal.z>=0.0){
return vec3f(0.0);
}

let lightHalf=dot(lightLocal,aa);
let viewHalf=dot(viewLocal,aa);

if((viewHalf<=0.0)|(lightHalf>=0.0)){
return vec3f(0.0);
}
let alpha=vec2f(material.alphaX,material.alphaY);
let distribution=sampling_ggx_ndf(aa,alpha);
let kN=aD(viewLocal,alpha);
let eg=kN
*aD(lightLocal,alpha);
var ai=lightHalf+viewHalf*relativeIor;
ai*=ai;
let rA=abs(lightHalf)/max(ai,1e-8);
let kf=relativeIor*relativeIor;

*pdf=kN*max(0.0,viewHalf)*distribution*rA
/max(viewLocal.z,1e-8);
return tint*(vec3f(1.0)-fresnel)*distribution*eg
*abs(viewHalf)*rA*kf
/max(abs(lightLocal.z*viewLocal.z),1e-8);
}

fn bd(material:OpenPbrResolvedMaterial)->vec3f{
if(HAS_MEDIUM&(material.mediumType>0)){
return vec3f(1.0);
}
return material.transmissionColor;
}

fn cO(ag:f32)->f32{
return 2.0*ag/(1.0+ag);
}

fn ar(
ag:vec3f,
transmissionWeight:f32
)->vec3f{
let gC=2.0*ag
/(vec3f(1.0)+ag);
return mix(
ag,
gC,
clamp(transmissionWeight,0.0,1.0)
);
}

fn bG(
material:OpenPbrResolvedMaterial,
J:f32,
bs:f32
)->vec3f{
let tint=bd(material);
if(!material.thinWalled){
return tint;
}
let jm=max(0.0,1.0-J*J);
let dQ=jm
/max(bs*bs,1e-9);
if(dQ>=1.0){
return vec3f(0.0);
}
let ad=sqrt(1.0-dQ);
return pow(max(tint,vec3f(0.0)),vec3f(1.0/max(ad,1e-5)));
}

fn dN(
material:OpenPbrResolvedMaterial,
viewLocal:vec3f,
lightLocal:vec3f,
pdf:ptr<function,f32>
)->vec3f{
*pdf=0.0;
if((viewLocal.z<=0.0)|(lightLocal.z>=0.0)){
return vec3f(0.0);
}
let ad=-lightLocal.z;
let pY=sampling_dielectric_fresnel(
viewLocal.z,
material.relativeIor
);
*pdf=ad*INVPI;
return vec3f(1.0-pY)*INVPI;
}

fn dV(prepared:ptr<function,OpenPbrPreparedBsdf>){

let ue=min(OPENPBR_LOBE_COUNT,i32(rtUniform.loopUnrollGuard*2u));
var total=(*prepared).probabilities[OPENPBR_LOBE_FUZZ];
for(var lobe=1;lobe<ue;lobe++){
total+=(*prepared).probabilities[lobe];
}
if(total<=1e-8){
for(var lobe=0;lobe<ue;lobe++){
(*prepared).probabilities[lobe]=0.0;
}
return;
}
let qi=1.0/total;
for(var lobe=0;lobe<ue;lobe++){
(*prepared).probabilities[lobe]*=qi;
}
}

fn bI(eta:f32)->f32{
if(abs(eta-1.0)<1e-6){return 0.0;}
if(eta>1.0){return(eta-1.0)/(4.08567+1.00071*eta);}
return 0.997118+0.1014*eta-0.965241*eta*eta-0.130607*eta*eta*eta;
}

fn bL(f0:vec3f,tint:vec3f)->vec3f{
let df=1.0/7.0;
let fT=mix(f0,vec3f(1.0),aI(df));
let b=fT*(vec3f(1.0)-tint)/(df*pow(1.0-df,6.0));
return clamp(f0+(vec3f(1.0)-f0)/21.0-b/126.0,vec3f(0.0),vec3f(1.0));
}

fn cC(material:OpenPbrResolvedMaterial,cosine:f32)->vec3f{
if(cosine<=0.0){return vec3f(1.0);}
let mS=sqrt(max(0.0,1.0-(1.0-cosine*cosine)/(material.coatIor*material.coatIor)));
let wE=pow(max(material.coatColor,vec3f(0.0)),vec3f(0.5/max(mS,1e-5)));
return mix(vec3f(1.0),wE,material.coatWeight);
}

fn gH(material:OpenPbrResolvedMaterial,cosine:f32)->f32{
if(material.coatRoughness<=ROUGHNESS_MIN){
return ae(cosine,1.0/material.coatIor);
}

return clamp(1.0-au(material.coatIor,
material.coatRoughness*material.coatRoughness,cosine),0.0,1.0);
}

fn ht(prepared:OpenPbrPreparedBsdf)->vec3f{
let material=prepared.material;
let dielectric=1.0-material.baseMetalness;
let opaque=dielectric*(1.0-material.transmissionWeight)*(1.0-material.subsurfaceWeight);
let sss=dielectric*(1.0-material.transmissionWeight)*material.subsurfaceWeight;
let xJ=dielectric*material.transmissionWeight;
let fZ=bI(prepared.specularEtaTOverEtaI);
let mh=bI(1.0/prepared.transmissionReflectionIor);
let rQ=clamp(opaque*fZ+(sss+xJ)*mh+material.baseMetalness,0.0,1.0);
let jX=mix(1.0,material.specularRoughness,rQ);
let ks=bI(material.coatIor);
let kr=1.0-(1.0-ks)/(material.coatIor*material.coatIor);
let k=mix(ks,kr,jX);
let eb=material.baseMetalness*material.specularWeight*bL(material.baseWeight*material.baseColor,material.specularColor)
+opaque*mix(material.baseWeight*material.baseColor,vec3f(1.0),fZ)
+sss*material.subsurfaceColor+vec3f(xJ);
let delta=vec3f(1.0-k)/max(vec3f(1.0)-eb*k,vec3f(1e-6));
return mix(vec3f(1.0),delta,material.coatWeight*material.coatDarkening);
}

fn cq(prepared:OpenPbrPreparedBsdf,mC:f32)->vec3f{
if(prepared.material.coatWeight<=0.0){return vec3f(1.0);}
if(prepared.material.inside){

return cC(prepared.material,-mC);
}

return prepared.coatBaseScale*cC(prepared.material,mC);
}

${hasAnisotropyDirections ? /* wgsl */ `
fn bJ(fallback:OpenPbrBasis,tangent:vec3f,bitangent:vec3f,direction:vec2f)->OpenPbrBasis{
var t=tangent-fallback.normal*dot(fallback.normal,tangent);
if(dot(t,t)<1e-8){t=fallback.tangent;}
t=normalize(t);
let b=cross(fallback.normal,t)*select(1.0,-1.0,dot(cross(fallback.normal,t),bitangent)<0.0);
t=t*direction.x+b*direction.y;
if(dot(t,t)<1e-8){return fallback;}
var basis=fallback;
basis.tangent=normalize(t);
basis.bitangent=normalize(cross(basis.normal,basis.tangent));
basis.tangent=normalize(cross(basis.bitangent,basis.normal));
return basis;
}

` : /* wgsl */ ``}
fn bX(
tangent:vec3f,
material:OpenPbrResolvedMaterial,
bF:vec3f,
normal:vec3f
)->OpenPbrPreparedBsdf{
var prepared:OpenPbrPreparedBsdf;
prepared.material=material;
prepared.basis=fu(
tangent,
normal,
max(material.specularAnisotropy,material.coatAnisotropy)
);
${hasAnisotropyDirections ? /* wgsl */ `
${directionFlags ? `    if((material.anisotropyDirectionEnabled&2u)!=0u&&max(material.specularAnisotropy,material.coatAnisotropy)>0.0){
prepared.basis=bJ(prepared.basis,material.geometryTangent,material.geometryBitangent,vec2f(1.0,0.0));
}
` : ''}prepared.coatBasis=prepared.basis;
prepared.directionFrames=false;
${hasCoatNormals ? /* wgsl */ `
if(material.coatNormalEnabled){
prepared.coatBasis=fu(material.geometryTangent,material.coatNormal,material.coatAnisotropy);
prepared.directionFrames=true;
}
` : ''}
if((material.specularAnisotropy>0.0)& ${directionFlags ? "((material.anisotropyDirectionEnabled & 1u) != 0u)" : "material.anisotropyDirectionEnabled"}){
prepared.basis=bJ(prepared.basis,material.directionTangent,material.directionBitangent,material.anisotropyDirection);
prepared.directionFrames=true;
}
if((material.coatAnisotropy>0.0)&(material.coatAnisotropyRotation!=0.0)){
prepared.coatBasis=bJ(prepared.coatBasis,material.geometryTangent,material.geometryBitangent,vec2f(cos(material.coatAnisotropyRotation),sin(material.coatAnisotropyRotation)));
prepared.directionFrames=true;
}
` : /* wgsl */ ``}
prepared.viewLocal=openpbr_to_local(prepared.basis,bF);
${hasCoatNormals ? /* wgsl */ `    prepared.coatViewLocal=openpbr_to_local(prepared.coatBasis,bF);` : ''}
prepared.diffuseColor=material.baseColor;

let cA=1.0-material.baseMetalness;
let dM=cA
*(1.0-material.transmissionWeight);
prepared.weights[OPENPBR_LOBE_FUZZ]=material.fuzzWeight;
prepared.weights[OPENPBR_LOBE_COAT]=material.coatWeight;
if(material.inside){prepared.weights[OPENPBR_LOBE_COAT]=0.0;}
prepared.weights[OPENPBR_LOBE_METAL]=material.baseMetalness;
prepared.weights[OPENPBR_LOBE_SPECULAR]=cA;
prepared.weights[OPENPBR_LOBE_TRANSMISSION]=cA
*material.transmissionWeight;
prepared.weights[OPENPBR_LOBE_DIFFUSE]=dM
*(1.0-material.subsurfaceWeight)*material.baseWeight;
prepared.weights[OPENPBR_LOBE_SUBSURFACE]=dM
*material.subsurfaceWeight;

prepared.specularEtaTOverEtaI=bf(
1.0/material.relativeIor,
material.specularWeight
);
prepared.material.relativeIor=1.0/prepared.specularEtaTOverEtaI;
prepared.refractionEtaTOverEtaI=prepared.specularEtaTOverEtaI;
prepared.transmissionReflectionIor=prepared.material.relativeIor;

if(material.coatWeight>0.0){
var bZ=1.0;
if(!material.inside){bZ=mix(1.0,material.coatIor,material.coatWeight);}
let bp=bZ*bf(
material.specularIor/bZ,material.specularWeight);
var eu=bp/bZ;
if((bZ>bp)&(bp>=1.0)){
eu=1.0/eu;
}
prepared.specularEtaTOverEtaI=eu;
prepared.transmissionReflectionIor=1.0/eu;
prepared.refractionEtaTOverEtaI=bp;
if(material.inside){
prepared.refractionEtaTOverEtaI=1.0/bp;
prepared.transmissionReflectionIor=bp;
}
prepared.material.relativeIor=1.0/prepared.refractionEtaTOverEtaI;
}

prepared.thinFilmExteriorIor=1.0;
prepared.thinFilmBaseIor=prepared.specularEtaTOverEtaI;
if(material.coatWeight>0.0){
if(material.inside){
prepared.thinFilmExteriorIor=1.0/prepared.refractionEtaTOverEtaI;
prepared.thinFilmBaseIor=1.0;
}
else{
prepared.thinFilmExteriorIor=mix(1.0,material.coatIor,material.coatWeight);
prepared.thinFilmBaseIor=prepared.refractionEtaTOverEtaI;
}
}
prepared.specularAlpha=material.specularRoughness
*material.specularRoughness;
let viewCosine=abs(prepared.viewLocal.z);
let ag=ae(
viewCosine,
1.0/prepared.specularEtaTOverEtaI
);
let fK=material.specularColor*select(
ag,
mix(
ag,
cO(ag),
material.transmissionWeight
),
material.thinWalled
);
let iF=material.specularWeight*openpbr_metal_fresnel(
viewCosine,
material.baseWeight*material.baseColor,
material.specularColor
);
let eT=select(
ae(viewCosine,prepared.transmissionReflectionIor),
cO(ae(viewCosine,prepared.transmissionReflectionIor)),
material.thinWalled
);
let hb=bG(
material,
viewCosine,
prepared.refractionEtaTOverEtaI
);
let iV=au(
prepared.specularEtaTOverEtaI,
prepared.specularAlpha,
viewCosine
);
let gJ=ck(
prepared.specularEtaTOverEtaI,
prepared.specularAlpha
);
prepared.diffuseSpecularEnergyCompensation=iV
/max(gJ,1e-12);

prepared.probabilities[OPENPBR_LOBE_FUZZ]=prepared.weights[OPENPBR_LOBE_FUZZ]
*aB(material.fuzzColor)
*max(aQ(
viewCosine,
material.fuzzRoughness
),0.02);
prepared.probabilities[OPENPBR_LOBE_COAT]=0.0;
prepared.coatBaseScale=vec3f(1.0);
if((material.coatWeight>0.0)&!material.inside){
${hasCoatNormals ? /* wgsl */ `let coatViewCosine=select(viewCosine,max(prepared.coatViewLocal.z,0.0),material.coatNormalEnabled);` : ''}
let lL=gH(material, ${hasCoatNormals ? 'coatViewCosine' : 'viewCosine'});
prepared.probabilities[OPENPBR_LOBE_COAT]=prepared.weights[OPENPBR_LOBE_COAT]*lL;
prepared.coatBaseScale=cC(material, ${hasCoatNormals ? 'coatViewCosine' : 'viewCosine'})
*(1.0-prepared.weights[OPENPBR_LOBE_COAT]*lL)*ht(prepared);
}
prepared.probabilities[OPENPBR_LOBE_METAL]=prepared.weights[OPENPBR_LOBE_METAL]
*aB(iF);
prepared.metalMsScale=vec3f(0.0);
prepared.metalMsFactor=0.0;
prepared.metalMsProbability=0.0;

if((material.specularRoughness>=0.04)&(prepared.weights[OPENPBR_LOBE_METAL]>0.0)){
let il=bL(material.baseWeight*material.baseColor,material.specularColor);
prepared.metalMsScale=material.specularWeight*il*il;
let rV=aR(prepared.specularAlpha,viewCosine);
prepared.metalMsFactor=rV/max(cn(prepared.specularAlpha),1e-12);
let ft=prepared.weights[OPENPBR_LOBE_METAL]*aB(prepared.metalMsScale)*rV;
prepared.probabilities[OPENPBR_LOBE_METAL]+=ft;
prepared.metalMsProbability=ft/max(prepared.probabilities[OPENPBR_LOBE_METAL],1e-12);
}
prepared.probabilities[OPENPBR_LOBE_SPECULAR]=prepared.weights[OPENPBR_LOBE_SPECULAR]
*aB(fK);
prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]=prepared.weights[OPENPBR_LOBE_TRANSMISSION]
*(1.0-eT)
*aB(hb);

prepared.dielectricMsReflectionScale=vec3f(0.0);
prepared.dielectricMsTransmissionScale=vec3f(0.0);
prepared.dielectricMsViewLoss=0.0;
prepared.dielectricMsReflectionRatio=0.0;
prepared.dielectricMsProbability=0.0;
if(!material.thinWalled&(material.transmissionWeight>0.0)&
(prepared.specularAlpha>=0.0016)&(prepared.weights[OPENPBR_LOBE_TRANSMISSION]>0.0)&
(abs(prepared.refractionEtaTOverEtaI-1.0)>1e-6)){
let mR=prepared.weights[OPENPBR_LOBE_TRANSMISSION]+prepared.weights[OPENPBR_LOBE_SUBSURFACE];
prepared.dielectricMsReflectionScale=select(material.specularColor,vec3f(1.0),material.inside)*mR;
prepared.dielectricMsTransmissionScale=hb*prepared.weights[OPENPBR_LOBE_TRANSMISSION]
+vec3f(prepared.weights[OPENPBR_LOBE_SUBSURFACE]);
prepared.dielectricMsReflectionRatio=bW(prepared.refractionEtaTOverEtaI,prepared.specularAlpha);
prepared.dielectricMsViewLoss=aX(prepared.refractionEtaTOverEtaI,prepared.specularAlpha,viewCosine);
let pP=mix(prepared.dielectricMsTransmissionScale,prepared.dielectricMsReflectionScale,prepared.dielectricMsReflectionRatio);
let ft=aB(pP)*prepared.dielectricMsViewLoss;
prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]+=ft;
prepared.dielectricMsProbability=ft/max(prepared.probabilities[OPENPBR_LOBE_TRANSMISSION],1e-12);
}
prepared.probabilities[OPENPBR_LOBE_DIFFUSE]=prepared.weights[OPENPBR_LOBE_DIFFUSE]
*aB(prepared.diffuseColor)
*prepared.diffuseSpecularEnergyCompensation;
prepared.probabilities[OPENPBR_LOBE_SUBSURFACE]=prepared.weights[OPENPBR_LOBE_SUBSURFACE]
*(1.0-eT)
*aB(material.subsurfaceColor)
*prepared.diffuseSpecularEnergyCompensation;

if((material.coatWeight>0.0)&HAS_THIN_FILM&(material.thinFilmWeight>0.0)){
let mA=0.02*bK(material.thinFilmThickness,material.thinFilmWeight);
prepared.probabilities[OPENPBR_LOBE_SPECULAR]=max(prepared.probabilities[OPENPBR_LOBE_SPECULAR],prepared.weights[OPENPBR_LOBE_SPECULAR]*mA);
prepared.probabilities[OPENPBR_LOBE_METAL]=max(prepared.probabilities[OPENPBR_LOBE_METAL],prepared.weights[OPENPBR_LOBE_METAL]*material.specularWeight*mA);
}
if((material.coatWeight>0.0)&!material.inside){
let gK=max(max(prepared.coatBaseScale.x,prepared.coatBaseScale.y),prepared.coatBaseScale.z);
prepared.probabilities[OPENPBR_LOBE_METAL]*=gK;
prepared.probabilities[OPENPBR_LOBE_SPECULAR]*=gK;
prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]*=gK;
prepared.probabilities[OPENPBR_LOBE_DIFFUSE]*=gK;
prepared.probabilities[OPENPBR_LOBE_SUBSURFACE]*=gK;
}
dV(&prepared);
return prepared;
}

fn cN(prepared:OpenPbrPreparedBsdf,cosine:f32,reflection:bool)->f32{
if(prepared.material.coatWeight<=0.0){
return ae(cosine,prepared.material.relativeIor);
}
let lq=ae(cosine,prepared.transmissionReflectionIor);
if(!reflection){return lq;}
let pa=ae(cosine,1.0/prepared.specularEtaTOverEtaI);
let uh=prepared.material.transmissionWeight+(1.0-prepared.material.transmissionWeight)*prepared.material.subsurfaceWeight;
return mix(pa,lq,uh);
}

fn ol(
prepared:OpenPbrPreparedBsdf,
lightDirection:vec3f,
he:i32,
pdf:ptr<function,f32>
)->vec3f{
let material=prepared.material;
let viewLocal=prepared.viewLocal;
let lightLocal=openpbr_to_local(prepared.basis,lightDirection);
let reflection=lightLocal.z*viewLocal.z>0.0;
${hasCoatNormals ? /* wgsl */ `
let independentCoat=material.coatNormalEnabled;
let geometricReflection=dot(material.geometricNormal,lightDirection)>0.0;
let coatLightCosine=dot(prepared.coatBasis.normal,lightDirection);
let coatReflection=geometricReflection&(prepared.coatViewLocal.z>0.0)&(coatLightCosine>0.0);
` : ''}

var aa:vec3f;
if(reflection){
aa=normalize(lightLocal+viewLocal);
}
else{
aa=normalize(lightLocal+viewLocal*material.relativeIor);
}
if(aa.z<0.0){
aa=-aa;
}

var response=vec3f(0.0);
*pdf=0.0;
var lobePdf=0.0;
let nH=he<0;
let yN=nH|(he==OPENPBR_LOBE_FUZZ);
let wc=nH|(he==OPENPBR_LOBE_COAT);
let uP=nH|(he==OPENPBR_LOBE_METAL);
let sq=nH|(he==OPENPBR_LOBE_SPECULAR);
let kq=nH|(he==OPENPBR_LOBE_TRANSMISSION);
let wh=nH|(he==OPENPBR_LOBE_DIFFUSE);
let qL=nH|(he==OPENPBR_LOBE_SUBSURFACE);
let viewHalf=abs(dot(viewLocal,aa));

var thinWallHalf=aa;
var dielectricViewHalf=viewHalf;
if(!reflection&material.thinWalled){
thinWallHalf=normalize(vec3f(lightLocal.xy,-lightLocal.z)+viewLocal);
if(thinWallHalf.z<0.0){thinWallHalf=-thinWallHalf;}
dielectricViewHalf=abs(dot(viewLocal,thinWallHalf));
}
let nT=
(reflection&(prepared.weights[OPENPBR_LOBE_SPECULAR]>0.0)&sq)|
(!reflection&(prepared.weights[OPENPBR_LOBE_TRANSMISSION]>0.0)&kq);
let sv=reflection&(prepared.weights[OPENPBR_LOBE_METAL]>0.0)&uP;
var po:array<vec3f,2>;
if(nT){
po[0]=vec3f(cN(prepared,dielectricViewHalf,reflection));
}
if(sv){
po[1]=openpbr_metal_fresnel(viewHalf,material.baseWeight*material.baseColor,material.specularColor);
}
if(HAS_THIN_FILM&(material.thinFilmWeight>0.0)){
let xK=vec3f(620.0,540.0,450.0);

for(var mg=0u;mg<(rtUniform.loopUnrollGuard>>1u);mg++){
if(!select(nT,sv,mg==1u)){continue;}
var yV=vec3f(0.0);
let J=select(dielectricViewHalf,viewHalf,mg==1u);
for(var channel=0u;channel+1u<rtUniform.loopUnrollGuard;channel++){
var ior=vec2f(prepared.thinFilmBaseIor,0.0);
if(mg==1u){
ior=cM(material.baseWeight*material.baseColor[channel],material.specularColor[channel]);
}
yV[channel]=aq(J,
xK[channel],material.thinFilmThickness,prepared.thinFilmExteriorIor,material.thinFilmIor,ior);
}
po[mg]=mix(po[mg],yV,
bK(material.thinFilmThickness,material.thinFilmWeight));
}
}
let ek=po[0];
let diffuseSpecularEnergyCompensation=
prepared.diffuseSpecularEnergyCompensation
*au(
prepared.specularEtaTOverEtaI,
prepared.specularAlpha,
abs(lightLocal.z)
);

${hasCoatNormals ? /* wgsl */ `
if(!independentCoat|((lightLocal.z!=0.0)&(reflection==geometricReflection))){
` : ''}
if(reflection){
if((prepared.weights[OPENPBR_LOBE_DIFFUSE]>0.0)&wh){
response+=prepared.weights[OPENPBR_LOBE_DIFFUSE]*bC(
material,
prepared.diffuseColor,
viewLocal,
lightLocal,
diffuseSpecularEnergyCompensation,
&lobePdf
);
*pdf+=prepared.probabilities[OPENPBR_LOBE_DIFFUSE]*lobePdf;
}

if((prepared.weights[OPENPBR_LOBE_SUBSURFACE]>0.0)&material.thinWalled&qL){
response+=0.5*prepared.weights[OPENPBR_LOBE_SUBSURFACE]*bC(
material,
material.subsurfaceColor,
viewLocal,
lightLocal,
diffuseSpecularEnergyCompensation,
&lobePdf
);
*pdf+=prepared.probabilities[OPENPBR_LOBE_SUBSURFACE]*0.5*lobePdf;
}

if((prepared.weights[OPENPBR_LOBE_SPECULAR]>0.0)&sq){
var cl=ek;
if(material.thinWalled){
cl=ar(
cl,
material.transmissionWeight
);
}
let fresnel=material.specularColor*cl;
response+=prepared.weights[OPENPBR_LOBE_SPECULAR]*ak(
material,
viewLocal,
lightLocal,
aa,
fresnel,
&lobePdf
);
*pdf+=prepared.probabilities[OPENPBR_LOBE_SPECULAR]*lobePdf;
}

if((prepared.weights[OPENPBR_LOBE_METAL]>0.0)&uP){
let fresnel=material.specularWeight*po[1];
response+=prepared.weights[OPENPBR_LOBE_METAL]*ak(
material,
viewLocal,
lightLocal,
aa,
fresnel,
&lobePdf
);
if(prepared.metalMsFactor>0.0){
let factor=min(prepared.metalMsFactor*aR(prepared.specularAlpha,lightLocal.z),1.0/max(lightLocal.z,1e-8));
response+=prepared.weights[OPENPBR_LOBE_METAL]*prepared.metalMsScale*factor*INVPI;
lobePdf=mix(lobePdf,0.5*INVPI,prepared.metalMsProbability);
}
*pdf+=prepared.probabilities[OPENPBR_LOBE_METAL]*lobePdf;
}
}
else{
let fresnel=ek;
if((prepared.weights[OPENPBR_LOBE_TRANSMISSION]>0.0)&kq){
if(material.thinWalled){
let mn=vec3f(lightLocal.xy,-lightLocal.z);
let gC=ar(
ek,
1.0
);
let tint=bG(
material,
abs(viewLocal.z),
prepared.refractionEtaTOverEtaI
);
response+=prepared.weights[OPENPBR_LOBE_TRANSMISSION]
*ak(
material,
viewLocal,
mn,
thinWallHalf,
tint*(vec3f(1.0)-gC),
&lobePdf
);
}
else{
response+=prepared.weights[OPENPBR_LOBE_TRANSMISSION]
*dg(
material,
material.relativeIor,
bd(material),
viewLocal,
lightLocal,
aa,
fresnel,
&lobePdf
);
}
if(prepared.dielectricMsProbability>0.0){
lobePdf*=1.0-prepared.dielectricMsProbability;
}
*pdf+=prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]*lobePdf;
}
if((prepared.weights[OPENPBR_LOBE_SUBSURFACE]>0.0)&qL){
if(material.thinWalled){
let qa=vec3f(lightLocal.xy,-lightLocal.z);
response+=0.5*prepared.weights[OPENPBR_LOBE_SUBSURFACE]
*bC(
material,
material.subsurfaceColor,
viewLocal,
qa,
diffuseSpecularEnergyCompensation,
&lobePdf
);
lobePdf*=0.5;
}
else{
response+=prepared.weights[OPENPBR_LOBE_SUBSURFACE]*dN(
material,
viewLocal,
lightLocal,
&lobePdf
);
}
*pdf+=prepared.probabilities[OPENPBR_LOBE_SUBSURFACE]*lobePdf;
}
}

if((prepared.dielectricMsProbability>0.0)&kq){
let cosine=abs(lightLocal.z);
if(cosine>0.0){
let ior=select(1.0/prepared.refractionEtaTOverEtaI,prepared.refractionEtaTOverEtaI,reflection);
let ratio=select(1.0-prepared.dielectricMsReflectionRatio,prepared.dielectricMsReflectionRatio,reflection);
let pZ=prepared.dielectricMsViewLoss*aX(ior,prepared.specularAlpha,cosine)
/max(bb(ior,prepared.specularAlpha),1e-12);
let factor=min(pZ*ratio,1.0/cosine);
let scale=select(prepared.dielectricMsTransmissionScale,prepared.dielectricMsReflectionScale,reflection);
response+=scale*factor*INVPI;
*pdf+=prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]*prepared.dielectricMsProbability*ratio*0.5*INVPI;
}
}

${hasCoatNormals ? /* wgsl */ `    } ` : ''}
if(material.coatWeight>0.0){
response*=cq(prepared, ${hasCoatNormals ? 'select(lightLocal.z, coatLightCosine, independentCoat)' : 'lightLocal.z'});
}
${hasCoatNormals ? /* wgsl */ `
if(independentCoat){response*=abs(lightLocal.z);}
` : ''}

${hasAnisotropyDirections ? /* wgsl */ `
if(${hasCoatNormals ? 'select(reflection, coatReflection, independentCoat)' : 'reflection'} &(prepared.weights[OPENPBR_LOBE_COAT]>0.0)){
var dG=viewLocal;
var lN=lightLocal;
var coatHalf=aa;
var coatViewHalf=viewHalf;
if(prepared.directionFrames){
dG= ${hasCoatNormals ? 'select(openpbr_to_local(prepared.coatBasis, openpbr_to_world(prepared.basis, viewLocal)), prepared.coatViewLocal, independentCoat)' : 'openpbr_to_local(prepared.coatBasis, openpbr_to_world(prepared.basis, viewLocal))'};
lN=openpbr_to_local(prepared.coatBasis,lightDirection);
coatHalf=normalize(lN+dG);
if(coatHalf.z<0.0){coatHalf=-coatHalf;}
coatViewHalf=abs(dot(dG,coatHalf));
}

let my=vec3f(ae(
coatViewHalf,
1.0/material.coatIor
));
var dF=material;
let kj=aL(material.coatRoughness,material.coatAnisotropy);
dF.alphaX=kj.x;
dF.alphaY=kj.y;
if(wc){
response+=prepared.weights[OPENPBR_LOBE_COAT]${hasCoatNormals ? ' * select(1.0, max(coatLightCosine, 0.0), independentCoat)' : ''} *ak(
dF,
dG,
lN,
coatHalf,
my,
&lobePdf
);
*pdf+=prepared.probabilities[OPENPBR_LOBE_COAT]*lobePdf;
}
}
` : /* wgsl */ `
if(${hasCoatNormals ? 'select(reflection, coatReflection, independentCoat)' : 'reflection'} &(prepared.weights[OPENPBR_LOBE_COAT]>0.0)){
let my=vec3f(ae(
viewHalf,
1.0/material.coatIor
));
var dF=material;
let kj=aL(material.coatRoughness,material.coatAnisotropy);
dF.alphaX=kj.x;
dF.alphaY=kj.y;
if(wc){
response+=prepared.weights[OPENPBR_LOBE_COAT]${hasCoatNormals ? ' * select(1.0, max(coatLightCosine, 0.0), independentCoat)' : ''} *ak(
dF,
viewLocal,
lightLocal,
aa,
my,
&lobePdf
);
*pdf+=prepared.probabilities[OPENPBR_LOBE_COAT]*lobePdf;
}
}
`}

if(${hasCoatNormals ? 'select(reflection, geometricReflection, independentCoat)' : 'reflection'} &(prepared.weights[OPENPBR_LOBE_FUZZ]>0.0)){
let sO=aQ(
abs(viewLocal.z),
material.fuzzRoughness
);
response*=max(
vec3f(0.0),
vec3f(1.0-prepared.weights[OPENPBR_LOBE_FUZZ]*sO)
);
if(yN){
response+=prepared.weights[OPENPBR_LOBE_FUZZ]${hasCoatNormals ? ' * select(1.0, max(lightLocal.z, 0.0), independentCoat)' : ''} *kQ(
material,
viewLocal,
lightLocal,
&lobePdf
);
*pdf+=prepared.probabilities[OPENPBR_LOBE_FUZZ]*lobePdf;
}
}

return response* ${hasCoatNormals ? 'select(abs(lightLocal.z), 1.0, independentCoat)' : 'abs(lightLocal.z)'};
}

fn openpbr_eval_prepared(
prepared:OpenPbrPreparedBsdf,
lightDirection:vec3f,
pdf:ptr<function,f32>
)->vec3f{
return ol(prepared,lightDirection,-1,pdf);
}

fn tF(
tangent:vec3f,
material:OpenPbrResolvedMaterial,
bF:vec3f,
normal:vec3f,
lightDirection:vec3f,
pdf:ptr<function,f32>
)->vec3f{
let prepared=bX(
tangent,
material,
bF,
normal
);
return openpbr_eval_prepared(prepared,lightDirection,pdf);
}

fn jE(
prepared:OpenPbrPreparedBsdf,ce:vec3f,
lightDirection:ptr<function,vec3f>,isTransmissionEvent:ptr<function,bool>,
aO:ptr<function,f32>,bm:ptr<function,bool>,
cE:ptr<function,bool>,bk:ptr<function,u32>
)->bool{
let material=prepared.material;
let viewLocal=prepared.viewLocal;
var ct=ce.x;
let fH=ce.y;
let bn=ce.z;
*isTransmissionEvent=false;
*aO=1.0;
*bm=false;
*cE=false;
*bk=u32(OPENPBR_LOBE_DIFFUSE);
*lightDirection=prepared.basis.normal;

var cdf:array<f32,OPENPBR_LOBE_COUNT>;
cdf[OPENPBR_LOBE_FUZZ]=prepared.probabilities[OPENPBR_LOBE_FUZZ];
${LOBE_INDICES.slice(1).map(i => /* wgsl */ `cdf[${i}]=cdf[${i - 1}]+prepared.probabilities[${i}];`).join('\n    ')}
if(cdf[OPENPBR_LOBE_SUBSURFACE]<=0.0){
return false;
}

var lightLocal:vec3f;
if((bn<cdf[OPENPBR_LOBE_FUZZ])|(
(bn>=cdf[OPENPBR_LOBE_TRANSMISSION])&(bn<cdf[OPENPBR_LOBE_DIFFUSE])
)){
let rN=bn<cdf[OPENPBR_LOBE_FUZZ];
*aO=select(
1.0,
material.fuzzRoughness,
rN
);
*cE=!rN;
*bk=select(
u32(OPENPBR_LOBE_DIFFUSE),
u32(OPENPBR_LOBE_FUZZ),
rN
);
lightLocal=aM(vec2f(ct,fH));
}
${hasAnisotropyDirections ? /* wgsl */ `
else if(bn<cdf[OPENPBR_LOBE_COAT]){
*aO=material.coatRoughness;
*bm=true;
*bk=u32(OPENPBR_LOBE_COAT);
var dG=viewLocal;
if(prepared.directionFrames){dG= ${hasCoatNormals ? 'select(openpbr_to_local(prepared.coatBasis, openpbr_to_world(prepared.basis, viewLocal)), prepared.coatViewLocal, material.coatNormalEnabled)' : 'openpbr_to_local(prepared.coatBasis, openpbr_to_world(prepared.basis, viewLocal))'};}
var aa=aA(
dG,

aL(material.coatRoughness,material.coatAnisotropy),
vec2f(ct,fH)
);
if(aa.z<0.0){
aa=-aa;
}
lightLocal=normalize(reflect(-dG,aa));
${hasCoatNormals ? /* wgsl */ `
if(material.coatNormalEnabled){

*lightDirection=openpbr_to_world(prepared.coatBasis,lightLocal);
return(lightLocal.z>0.0)&(dot(material.geometricNormal,*lightDirection)>0.0);
}
` : ''}
if(prepared.directionFrames){lightLocal=openpbr_to_local(prepared.basis,openpbr_to_world(prepared.coatBasis,lightLocal));}
}
` : /* wgsl */ `
else if(bn<cdf[OPENPBR_LOBE_COAT]){
*aO=material.coatRoughness;
*bm=true;
*bk=u32(OPENPBR_LOBE_COAT);
var aa=aA(
viewLocal,

aL(material.coatRoughness,material.coatAnisotropy),
vec2f(ct,fH)
);
if(aa.z<0.0){
aa=-aa;
}
lightLocal=normalize(reflect(-viewLocal,aa));
}
`}
else if(bn<cdf[OPENPBR_LOBE_SPECULAR]){
*aO=material.specularRoughness;
*bm=true;
*bk=select(
u32(OPENPBR_LOBE_SPECULAR),
u32(OPENPBR_LOBE_METAL),
bn<cdf[OPENPBR_LOBE_METAL]
);
let wv=bn<cdf[OPENPBR_LOBE_METAL];
let uf=(bn-cdf[OPENPBR_LOBE_COAT])/max(prepared.probabilities[OPENPBR_LOBE_METAL],1e-12);
if(wv&(uf<prepared.metalMsProbability)){
let z=ct;
let dr=sqrt(max(0.0,1.0-z*z));
let azimuth=TWOPI*fH;
lightLocal=vec3f(dr*cos(azimuth),dr*sin(azimuth),z);
}
else{
var aa=aA(
viewLocal,
vec2f(material.alphaX,material.alphaY),
vec2f(ct,fH)
);
if(aa.z<0.0){
aa=-aa;
}
lightLocal=normalize(reflect(-viewLocal,aa));
}
}
else if(bn<cdf[OPENPBR_LOBE_TRANSMISSION]){
*aO=material.specularRoughness;
*bm=true;
*isTransmissionEvent=true;
*bk=u32(OPENPBR_LOBE_TRANSMISSION);

let ye=(bn-cdf[OPENPBR_LOBE_SPECULAR])/max(prepared.probabilities[OPENPBR_LOBE_TRANSMISSION],1e-12);
if((prepared.dielectricMsProbability>0.0)&(ye<prepared.dielectricMsProbability)){
let ratio=prepared.dielectricMsReflectionRatio;
let nE=ct<ratio;
var z:f32;
if(nE){z=min(ct/ratio,0.99999994);}
else{z=-min((ct-ratio)/(1.0-ratio),0.99999994);}
let dr=sqrt(max(0.0,1.0-z*z));
let azimuth=TWOPI*fH;
lightLocal=vec3f(dr*cos(azimuth),dr*sin(azimuth),z);
*isTransmissionEvent=!nE;
*bk=select(u32(OPENPBR_LOBE_TRANSMISSION),u32(OPENPBR_LOBE_SPECULAR),nE);
}
else{
var aa=aA(
viewLocal,
vec2f(material.alphaX,material.alphaY),
vec2f(ct,fH)
);
if(aa.z<0.0){
aa=-aa;
}
if(material.thinWalled){
let iK=normalize(reflect(-viewLocal,aa));
lightLocal=vec3f(iK.xy,-iK.z);
}
else{
lightLocal=refract(
-viewLocal,
aa,
prepared.material.relativeIor
);
if(dot(lightLocal,lightLocal)<=1e-8){
*isTransmissionEvent=false;
return false;
}
lightLocal=normalize(lightLocal);
}
}
}
else{
*aO=1.0;
*cE=true;
*isTransmissionEvent=true;
*bk=u32(OPENPBR_LOBE_SUBSURFACE);
if(material.thinWalled){
let rT=ct>=0.5;
if(rT){
ct=(ct-0.5)*2.0;
}
else{
ct*=2.0;
}
lightLocal=aM(vec2f(ct,fH));
if(rT){
lightLocal.z=-lightLocal.z;
}
else{
*isTransmissionEvent=false;
}
}
else{
lightLocal=aM(vec2f(ct,fH));
lightLocal.z=-lightLocal.z;
}
}

*lightDirection=openpbr_to_world(prepared.basis,lightLocal);

if((lightLocal.z==0.0)|((lightLocal.z<0.0)!=*isTransmissionEvent)){
return false;
}
${hasCoatNormals ? /* wgsl */ `
if(material.coatNormalEnabled&
((dot(material.geometricNormal,*lightDirection)<=0.0)!=*isTransmissionEvent)){return false;}
` : ''}
return true;
}

fn openpbr_sample_prepared(
prepared:OpenPbrPreparedBsdf,
ce:vec3f,
lightDirection:ptr<function,vec3f>,
pdf:ptr<function,f32>,
isTransmissionEvent:ptr<function,bool>,
aO:ptr<function,f32>,
bm:ptr<function,bool>,
cE:ptr<function,bool>,
bk:ptr<function,u32>,
marginalPdf:ptr<function,f32>,
kD:ptr<function,vec3f>
)->vec3f{
*pdf=0.0;
*marginalPdf=0.0;
*kD=vec3f(0.0);

if(!prepared.material.thinWalled&
(abs(prepared.material.relativeIor-1.0)<=1e-6)&
(prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]>=1.0-1e-6)){
*lightDirection=openpbr_to_world(
prepared.basis,
-prepared.viewLocal
);
let pv=bd(prepared.material)
*cq(prepared, ${hasCoatNormals ? 'select(-prepared.viewLocal.z, dot(prepared.coatBasis.normal, *lightDirection), prepared.material.coatNormalEnabled)' : '-prepared.viewLocal.z'});
*pdf=1.0;
*marginalPdf=1.0;
*kD=pv;
*isTransmissionEvent=true;
*aO=0.0;
*bm=true;
*cE=false;
*bk=u32(OPENPBR_LOBE_TRANSMISSION);
return pv;
}
if(!jE(prepared,ce,lightDirection,
isTransmissionEvent,aO,bm,
cE,bk)){return vec3f(0.0);}
let response=openpbr_eval_prepared(prepared,*lightDirection,pdf);
*marginalPdf=*pdf;
*kD=response;
return response;
}

fn vE(
tangent:vec3f,
material:OpenPbrResolvedMaterial,
ce:vec3f,
bF:vec3f,
normal:vec3f,
lightDirection:ptr<function,vec3f>,
pdf:ptr<function,f32>,
isTransmissionEvent:ptr<function,bool>,
aO:ptr<function,f32>,
bm:ptr<function,bool>,
cE:ptr<function,bool>,
bk:ptr<function,u32>,
marginalPdf:ptr<function,f32>
)->vec3f{
let prepared=bX(
tangent,
material,
bF,
normal
);
var kD=vec3f(0.0);
return openpbr_sample_prepared(
prepared,
ce,
lightDirection,
pdf,
isTransmissionEvent,
aO,
bm,
cE,
bk,
marginalPdf,
&kD
);
}`;
}
export default createOpenPbrBsdfWgsl();
