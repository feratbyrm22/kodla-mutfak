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
import { glsl } from '../../shader.js';
import { OPENPBR_METAL_ENERGY_LUT_ROW, OPENPBR_METAL_ENERGY_LUT_AVERAGE_ROW, OPENPBR_DIELECTRIC_ENERGY_LUT_ROW, OPENPBR_DIELECTRIC_ENERGY_LUT_AVERAGE_ROW, OPENPBR_DIELECTRIC_REFLECTION_RATIO_LUT_ROW } from '../../decodeOpenPbrEnergyLut.js';
export default glsl `
const int OPENPBR_LOBE_FUZZ=0;
const int OPENPBR_LOBE_COAT=1;
const int OPENPBR_LOBE_METAL=2;
const int OPENPBR_LOBE_SPECULAR=3;
const int OPENPBR_LOBE_TRANSMISSION=4;
const int OPENPBR_LOBE_DIFFUSE=5;
const int OPENPBR_LOBE_SUBSURFACE=6;
const int OPENPBR_LOBE_COUNT=7;

struct OpenPbrBasis{
vec3 tangent;
vec3 bitangent;
vec3 normal;
};

struct OpenPbrPreparedBsdf{
OpenPbrResolvedMaterial material;
OpenPbrBasis basis;
OpenPbrBasis coatBasis;
bool directionFrames;
#ifdef USE_COAT_NORMAL_FRAMES
vec3 coatViewLocal;
#endif
vec3 viewLocal;
vec3 diffuseColor;
float specularEtaTOverEtaI;
float refractionEtaTOverEtaI;
float transmissionReflectionIor;
float thinFilmExteriorIor;
float thinFilmBaseIor;
float specularAlpha;
float diffuseSpecularEnergyCompensation;
vec3 coatBaseScale;
vec3 metalMsScale;
float metalMsFactor;
float metalMsProbability;

vec3 dielectricMsReflectionScale;
vec3 dielectricMsTransmissionScale;
float dielectricMsViewLoss;
float dielectricMsReflectionRatio;
float dielectricMsProbability;

float weights[OPENPBR_LOBE_COUNT];
float probabilities[OPENPBR_LOBE_COUNT];
};

float aB(vec3 color){
return dot(color,vec3(0.212671,0.715160,0.072169));
}

float cS(float bs){
float value=(bs-1.0)/(bs+1.0);
return value*value;
}

float bf(
float bs,
float specularWeight
){
float vM=min(
cS(bs)*specularWeight,
0.9999
);
float vO=sqrt(vM);
float mz=(1.0+vO)/(1.0-vO);
return bs<1.0?1.0/mz:mz;
}

float ae(float cw,float relativeIor){
if(abs(relativeIor-1.0)<1e-6){
return 0.0;
}
return sampling_dielectric_fresnel(cw,relativeIor);
}

float aF(float ior){
if(ior<1.0){
return 15.0-((1.0/ior-1.0)/1.5)*15.0;
}
return 16.0+((ior-1.0)/1.5)*15.0;
}

float F(int uY,int row){
return texelFetch(openPbrEnergyLut,ivec2(uY,row),0).r;
}

float gs(
float dH,
float bN,
float iz
){
float bA=clamp(dH,0.0,31.0);
float aK=clamp(bN,0.0,31.0);
float br=clamp(iz,0.0,31.0);
int dT=int(floor(bA));
int aP=int(floor(aK));
int cH=int(floor(br));
int hW=min(dT+1,31);
int ci=min(aP+1,31);
int eV=min(cH+1,31);
float cj=bA-float(dT);
float cu=aK-float(aP);
float lO=br-float(cH);

float yp=F(cH,dT*32+aP);
float yq=F(eV,dT*32+aP);
float yr=F(cH,dT*32+ci);
float ys=F(eV,dT*32+ci);
float yt=F(cH,hW*32+aP);
float yu=F(eV,hW*32+aP);
float yv=F(cH,hW*32+ci);
float yw=F(eV,hW*32+ci);
float v00=mix(yp,yt,cj);
float v01=mix(yq,yu,cj);
float v10=mix(yr,yv,cj);
float v11=mix(ys,yw,cj);
return mix(
mix(v00,v10,cu),
mix(v01,v11,cu),
lO
);
}

float gU(float dH,float bN){
float bA=clamp(dH,0.0,31.0);
float aK=clamp(bN,0.0,31.0);
int dT=int(floor(bA));
int aP=int(floor(aK));
int hW=min(dT+1,31);
int ci=min(aP+1,31);
float cj=bA-float(dT);
float cu=aK-float(aP);
float v00=F(aP,1024+dT);
float v01=F(ci,1024+dT);
float v10=F(aP,1024+hW);
float v11=F(ci,1024+hW);
return mix(
mix(v00,v10,cj),
mix(v01,v11,cj),
cu
);
}

float ej(
float dH,
float bN,
float iz
){
float bA=clamp(dH,0.0,31.0);
float aK=clamp(bN,0.0,31.0);
float br=clamp(iz,0.0,31.0);
int dT=int(floor(bA));
int aP=int(floor(aK));
int cH=int(floor(br));
int hW=min(dT+1,31);
int ci=min(aP+1,31);
int eV=min(cH+1,31);
float cj=bA-float(dT);
float cu=aK-float(aP);
float lO=br-float(cH);

float yp=F(cH, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +dT*32+aP);
float yq=F(eV, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +dT*32+aP);
float yr=F(cH, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +dT*32+ci);
float ys=F(eV, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +dT*32+ci);
float yt=F(cH, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +hW*32+aP);
float yu=F(eV, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +hW*32+aP);
float yv=F(cH, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +hW*32+ci);
float yw=F(eV, ${OPENPBR_DIELECTRIC_ENERGY_LUT_ROW} +hW*32+ci);
float v00=mix(yp,yt,cj);
float v01=mix(yq,yu,cj);
float v10=mix(yr,yv,cj);
float v11=mix(ys,yw,cj);
return mix(
mix(v00,v10,cu),
mix(v01,v11,cu),
lO
);
}

float ei(float dH,float bN){
float bA=clamp(dH,0.0,31.0);
float aK=clamp(bN,0.0,31.0);
int dT=int(floor(bA));
int aP=int(floor(aK));
int hW=min(dT+1,31);
int ci=min(aP+1,31);
float cj=bA-float(dT);
float cu=aK-float(aP);
float v00=F(aP, ${OPENPBR_DIELECTRIC_ENERGY_LUT_AVERAGE_ROW} +dT);
float v01=F(ci, ${OPENPBR_DIELECTRIC_ENERGY_LUT_AVERAGE_ROW} +dT);
float v10=F(aP, ${OPENPBR_DIELECTRIC_ENERGY_LUT_AVERAGE_ROW} +hW);
float v11=F(ci, ${OPENPBR_DIELECTRIC_ENERGY_LUT_AVERAGE_ROW} +hW);
return mix(
mix(v00,v10,cj),
mix(v01,v11,cj),
cu
);
}

float eM(float dH,float bN){
float bA=clamp(dH,0.0,31.0);
float aK=clamp(bN,0.0,31.0);
int dT=int(floor(bA));
int aP=int(floor(aK));
int hW=min(dT+1,31);
int ci=min(aP+1,31);
float cj=bA-float(dT);
float cu=aK-float(aP);
float v00=F(aP, ${OPENPBR_DIELECTRIC_REFLECTION_RATIO_LUT_ROW} +dT);
float v01=F(ci, ${OPENPBR_DIELECTRIC_REFLECTION_RATIO_LUT_ROW} +dT);
float v10=F(aP, ${OPENPBR_DIELECTRIC_REFLECTION_RATIO_LUT_ROW} +hW);
float v11=F(ci, ${OPENPBR_DIELECTRIC_REFLECTION_RATIO_LUT_ROW} +hW);
return mix(
mix(v00,v10,cj),
mix(v01,v11,cj),
cu
);
}

float aX(float ior,float alpha,float cosine){
return ej(aF(ior),sqrt(alpha)*31.0,cosine*31.0);
}
float bb(float ior,float alpha){
return ei(aF(ior),sqrt(alpha)*31.0);
}
float bW(float ior,float alpha){
return eM(aF(ior),sqrt(alpha)*31.0);
}

float aR(float alpha,float cosine){
float iN=clamp(sqrt(alpha)*31.0,0.0,31.0);
float br=clamp(cosine*31.0,0.0,31.0);
int r0=int(floor(iN));
int c0=int(floor(br));
int r1=min(r0+1,31);
int c1=min(c0+1,31);
return mix(
mix(F(c0, ${OPENPBR_METAL_ENERGY_LUT_ROW} +r0),F(c1, ${OPENPBR_METAL_ENERGY_LUT_ROW} +r0),fract(br)),
mix(F(c0, ${OPENPBR_METAL_ENERGY_LUT_ROW} +r1),F(c1, ${OPENPBR_METAL_ENERGY_LUT_ROW} +r1),fract(br)),
fract(iN));
}

float cn(float alpha){
float index=clamp(sqrt(alpha)*31.0,0.0,31.0);
int i0=int(floor(index));
return mix(F(i0, ${OPENPBR_METAL_ENERGY_LUT_AVERAGE_ROW}),
F(min(i0+1,31), ${OPENPBR_METAL_ENERGY_LUT_AVERAGE_ROW}),fract(index));
}

float ba(float value,float ior){
if(ior>2.5||ior<0.4){
float xo=cS(2.5);
float progress=(cS(ior)-xo)/(1.0-xo);
return(1.0-progress)*value;
}
return value;
}

float au(
float ior,
float alpha,
float cosine
){
float value=gs(
aF(ior),
sqrt(alpha)*31.0,
cosine*31.0
);
return ba(value,ior);
}

float ck(float ior,float alpha){
float value=gU(
aF(ior),
sqrt(alpha)*31.0
);
return ba(value,ior);
}

vec3 openpbr_to_world(OpenPbrBasis basis,vec3 direction){
return direction.x*basis.tangent
+direction.y*basis.bitangent
+direction.z*basis.normal;
}

vec3 openpbr_to_local(OpenPbrBasis basis,vec3 direction){
return vec3(
dot(direction,basis.tangent),
dot(direction,basis.bitangent),
dot(direction,basis.normal)
);
}

OpenPbrBasis fu(
vec3 aV,
vec3 normal,
float anisotropy
){
OpenPbrBasis basis;
basis.normal=normal;
basis.tangent=vec3(0.0);
#ifdef USE_TANGENT
basis.tangent=aV;
#endif
if(dot(basis.tangent,basis.tangent)<0.001||anisotropy<=0.0){
sampling_orthonormal_basis(normal,basis.tangent,basis.bitangent);
}
else{
basis.bitangent=normalize(cross(normal,basis.tangent));
basis.tangent=normalize(cross(basis.bitangent,normal));
}
return basis;
}

float kS(
float aw,
float aj,
float J,
float ad
){
return(aw*J-aj*ad)
/(aw*J+aj*ad);
}

float kR(
float aw,
float aj,
float J,
float ad
){
return(aj*J-aw*ad)
/(aw*ad+aj*J);
}

float hv(
float aw,
float aj,
float J,
float ad
){
return 2.0*aw*J
/(aw*J+aj*ad);
}

float hu(
float aw,
float aj,
float J,
float ad
){
return 2.0*aw*J
/(aw*ad+aj*J);
}

vec2 aW(vec2 a,vec2 b){
return vec2(a.x*b.x-a.y*b.y,a.x*b.y+a.y*b.x);
}

vec2 bh(vec2 a,vec2 b){
float ai=max(dot(b,b),1e-9);
return vec2(
(a.x*b.x+a.y*b.y)/ai,
(a.y*b.x-a.x*b.y)/ai
);
}

vec2 iI(vec2 value){
float gT=length(value);
float vL=sqrt(max(0.0,0.5*(gT+value.x)));
float fp=sqrt(max(0.0,0.5*(gT-value.x)));
return vec2(vL,value.y>=0.0?fp:-fp);
}

vec2 bS(
float J,
float aw,
vec2 aj,
bool sZ
){
float qf=sqrt(max(0.0,1.0-J*J));
vec2 vq=bh(vec2(aw,0.0),aj);
vec2 hQ=vq*qf;
vec2 ad=iI(
vec2(1.0,0.0)-aW(hQ,hQ)
);
if(aW(aj,ad).y<0.0){
ad=-ad;
}

vec2 fV=vec2(aw*J,0.0);
vec2 eC=aW(aj,ad);
if(sZ){
vec2 bY=aj*J;
vec2 bV=ad*aw;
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

float er(
float jj,
float ha,
float qw,
float oz,
vec2 kY,
float phase
){
vec2 pb=vec2(cos(phase),sin(phase));
vec2 iL=aW(kY,pb);
vec2 jh=iL*(ha*oz);
vec2 ai=vec2(1.0,0.0)-iL*qw;
vec2 hP=vec2(jj,0.0)
+bh(jh,ai);
return dot(hP,hP);
}

float aq(
float J,
float wavelength,
float thickness,
float aN,
float cc,
vec2 ew
){
J=clamp(abs(J),1e-5,1.0);
float hI=pow(aN/cc,2.0)
*(1.0-J*J);
if(hI>=1.0){
return 1.0;
}
float cR=sqrt(1.0-hI);
float mq=kS(
aN,cc,J,cR
);
float mp=kR(
aN,cc,J,cR
);
float jS=hv(
aN,cc,J,cR
);
float jR=hu(
aN,cc,J,cR
);
float gI=cc*cR
/max(aN*J,1e-9);
vec2 vY=bS(
cR,cc,ew,false
);
vec2 vX=bS(
cR,cc,ew,true
);
float phase=2.0*PI*(2.0*cc*thickness*cR)/wavelength;
float wM=er(
mq,
jS,
-mq,
jS*gI,
vY,
phase
);
float wL=er(
mp,
jR,
-mp,
jR*gI,
vX,
phase
);
return clamp(0.5*(wM+wL),0.0,1.0);
}

vec3 hZ(
float J,
float thickness,
float cc,
float ew,
float aN
){
return vec3(
aq(
J,620.0,thickness,aN,cc,vec2(ew,0.0)
),
aq(
J,540.0,thickness,aN,cc,vec2(ew,0.0)
),
aq(
J,450.0,thickness,aN,cc,vec2(ew,0.0)
)
);
}

vec3 openpbr_metal_fresnel(float cosine,vec3 f0,vec3 tint){
vec3 tK=mix(f0,vec3(1.0),aI(cosine));
if(all(equal(tint,vec3(1.0)))){return tK;}
float df=1.0/7.0;
float nO=1.0-df;
vec3 fT=mix(f0,vec3(1.0),aI(df));
float dc=1.0-cosine;
float sJ=cosine*aI(cosine)*dc
/(df*pow(nO,6.0));
return clamp(tK-sJ*(fT-tint*fT),vec3(0.0),vec3(1.0));
}

vec2 cM(float f0,float wt){
float dO=clamp(f0,0.0,0.99);
float gZ=sqrt(dO);
float sX=(1.0-dO)/(1.0+dO);
float sU=(1.0+gZ)/max(1.0-gZ,1e-9);
float ior=mix(sU,sX,clamp(wt,0.0,1.0));
float kC=(
(ior+1.0)*(ior+1.0)*dO
-(ior-1.0)*(ior-1.0)
)/max(1.0-dO,1e-9);
return vec2(ior,sqrt(max(kC,0.0)));
}

vec3 jF(
float J,
float thickness,
float cc,
vec3 tC,
vec3 kO,
float aN
){
return vec3(
aq(
J,
620.0,
thickness,
aN,
cc,
cM(tC.r,kO.r)
),
aq(
J,
540.0,
thickness,
aN,
cc,
cM(tC.g,kO.g)
),
aq(
J,
450.0,
thickness,
aN,
cc,
cM(tC.b,kO.b)
)
);
}

float bK(float thickness,float weight){
return clamp(weight,0.0,1.0)*smoothstep(1e-9,30.0,thickness);
}

vec3 bR(
vec3 ek,
float J,
float thickness,
float cc,
float ew,
float weight,
float aN
){
vec3 rn=hZ(
J,
thickness,
cc,
ew,
aN
);
return mix(
ek,
rn,
bK(thickness,weight)
);
}

vec3 mE(
vec3 ek,
float J,
float thickness,
float cc,
vec3 tC,
vec3 kO,
float weight,
float aN
){
vec3 rn=jF(
J,
thickness,
cc,
tC,
kO,
aN
);
return mix(
ek,
rn,
bK(thickness,weight)
);
}

vec3 bC(
OpenPbrResolvedMaterial material,
vec3 color,
vec3 viewLocal,
vec3 lightLocal,
float fE,
out float pdf
){
pdf=0.0;
if(lightLocal.z<=0.0){
return vec3(0.0);
}

float roughness=material.diffuseRoughness;
float hn=0.5-2.0/(3.0*PI);
float qb=2.0/3.0-28.0/(15.0*PI);
float qo=lightLocal.z;
float og=viewLocal.z;
float directional=dot(lightLocal,viewLocal)-qo*og;
float hk=directional>0.0
?directional/max(max(qo,og),1e-7)
:directional;
float iS=1.0/(1.0+hn*roughness);
vec3 pi=color*INVPI*iS
*(1.0+roughness*hk);

float cY=1.0-qo;
float outputComplement=1.0-og;
float qg=cY*(
0.0571085289+cY*(
0.491881867+cY*(
-0.332181442+cY*0.0714429953
)
)
);
float outputGOverPi=outputComplement*(
0.0571085289+outputComplement*(
0.491881867+outputComplement*(
-0.332181442+outputComplement*0.0714429953
)
)
);
float rt=(1.0+roughness*qg)
/(1.0+hn*roughness);
float outputAlbedo=(1.0+roughness*outputGOverPi)
/(1.0+hn*roughness);
float gj=iS*(1.0+qb*roughness);
vec3 hY=color*color*gj
/max(vec3(1e-7),vec3(1.0)-color*(1.0-gj));
vec3 mQ=hY*INVPI
*max(1e-7,1.0-outputAlbedo)
*max(1e-7,1.0-rt)
/max(1e-7,1.0-gj);
pdf=lightLocal.z*INVPI;
return(pi+mQ)*fE;
}

float aQ(float viewCosine,float roughness){
float x=clamp(viewCosine,0.0,1.0);
float y=clamp(roughness,0.01,1.0);
float scale=y*(0.0206607+1.58491*y)
/(0.0379424+y*(1.32227+y));
float mean=y*(-0.193854+y*(-1.14885+y*(1.7932-0.95943*y*y)))
/(0.046391+y);
float offset=y*(0.000654023+(-0.0207818+0.119681*y)*y)
/(1.26264+y*(-1.92021+y));
float gaussian=exp(-0.5*pow((x-mean)/scale,2.0))
/(scale*sqrt(2.0*PI));
return max(gaussian+offset,0.0);
}

vec3 kQ(
OpenPbrResolvedMaterial material,
vec3 viewLocal,
vec3 lightLocal,
out float pdf
){
pdf=0.0;
if(viewLocal.z<=0.0||lightLocal.z<=0.0){
return vec3(0.0);
}
float albedo=aQ(
viewLocal.z,
material.fuzzRoughness
);
pdf=lightLocal.z*INVPI;
return material.fuzzColor*albedo*INVPI;
}

vec3 ak(
OpenPbrResolvedMaterial material,
vec3 viewLocal,
vec3 lightLocal,
vec3 aa,
vec3 fresnel,
out float pdf
){
pdf=0.0;
if(lightLocal.z<=0.0){
return vec3(0.0);
}

vec2 alpha=vec2(material.alphaX,material.alphaY);
float distribution=sampling_ggx_ndf(aa,alpha);
float kN=aD(viewLocal,alpha);
float eg=kN
*aD(lightLocal,alpha);

pdf=kN*distribution/(4.0*max(viewLocal.z,1e-8));
return fresnel*distribution*eg
/(4.0*max(lightLocal.z*viewLocal.z,1e-8));
}

vec3 dg(
OpenPbrResolvedMaterial material,
float relativeIor,
vec3 tint,
vec3 viewLocal,
vec3 lightLocal,
vec3 aa,
vec3 fresnel,
out float pdf
){
pdf=0.0;
if(lightLocal.z>=0.0){
return vec3(0.0);
}

float lightHalf=dot(lightLocal,aa);
float viewHalf=dot(viewLocal,aa);

if(viewHalf<=0.0||lightHalf>=0.0){
return vec3(0.0);
}
vec2 alpha=vec2(material.alphaX,material.alphaY);
float distribution=sampling_ggx_ndf(aa,alpha);
float kN=aD(viewLocal,alpha);
float eg=kN
*aD(lightLocal,alpha);
float ai=lightHalf+viewHalf*relativeIor;
ai*=ai;
float rA=abs(lightHalf)/max(ai,1e-8);
float kf=relativeIor*relativeIor;

pdf=kN*max(0.0,viewHalf)*distribution*rA
/max(viewLocal.z,1e-8);
return tint*(vec3(1.0)-fresnel)*distribution*eg
*abs(viewHalf)*rA*kf
/max(abs(lightLocal.z*viewLocal.z),1e-8);
}

vec3 bd(OpenPbrResolvedMaterial material){
#ifdef HAS_MEDIUM
if(material.mediumType>0){
return vec3(1.0);
}
#endif
return material.transmissionColor;
}

float cO(float ag){
return 2.0*ag/(1.0+ag);
}

vec3 ar(
vec3 ag,
float transmissionWeight
){
vec3 gC=2.0*ag
/(vec3(1.0)+ag);
return mix(
ag,
gC,
clamp(transmissionWeight,0.0,1.0)
);
}

vec3 bG(
OpenPbrResolvedMaterial material,
float J,
float bs
){
vec3 tint=bd(material);
if(!material.thinWalled){
return tint;
}
float jm=max(0.0,1.0-J*J);
float dQ=jm
/max(bs*bs,1e-9);
if(dQ>=1.0){
return vec3(0.0);
}
float ad=sqrt(1.0-dQ);
return pow(max(tint,vec3(0.0)),vec3(1.0/max(ad,1e-5)));
}

vec3 dN(
OpenPbrResolvedMaterial material,
vec3 viewLocal,
vec3 lightLocal,
out float pdf
){
pdf=0.0;
if(viewLocal.z<=0.0||lightLocal.z>=0.0){
return vec3(0.0);
}
float ad=-lightLocal.z;
float pY=sampling_dielectric_fresnel(
viewLocal.z,
material.relativeIor
);
pdf=ad*INVPI;
return vec3(1.0-pY)*INVPI;
}

void dV(inout OpenPbrPreparedBsdf prepared){
float total=prepared.probabilities[OPENPBR_LOBE_FUZZ];
for(int lobe=1;lobe<OPENPBR_LOBE_COUNT;lobe++){
total+=prepared.probabilities[lobe];
}
if(total<=1e-8){
for(int lobe=0;lobe<OPENPBR_LOBE_COUNT;lobe++){
prepared.probabilities[lobe]=0.0;
}
return;
}
float qi=1.0/total;
for(int lobe=0;lobe<OPENPBR_LOBE_COUNT;lobe++){
prepared.probabilities[lobe]*=qi;
}
}

float bI(float eta){
if(abs(eta-1.0)<1e-6){return 0.0;}
if(eta>1.0){return(eta-1.0)/(4.08567+1.00071*eta);}
return 0.997118+0.1014*eta-0.965241*eta*eta-0.130607*eta*eta*eta;
}

vec3 bL(vec3 f0,vec3 tint){
float df=1.0/7.0;
vec3 fT=mix(f0,vec3(1.0),aI(df));
vec3 b=fT*(vec3(1.0)-tint)/(df*pow(1.0-df,6.0));
return clamp(f0+(vec3(1.0)-f0)/21.0-b/126.0,vec3(0.0),vec3(1.0));
}

vec3 cC(OpenPbrResolvedMaterial material,float cosine){
if(cosine<=0.0){return vec3(1.0);}
float mS=sqrt(max(0.0,1.0-(1.0-cosine*cosine)/(material.coatIor*material.coatIor)));
vec3 wE=pow(max(material.coatColor,vec3(0.0)),vec3(0.5/max(mS,1e-5)));
return mix(vec3(1.0),wE,material.coatWeight);
}

float gH(OpenPbrResolvedMaterial material,float cosine){
if(material.coatRoughness<=ROUGHNESS_MIN){
return ae(cosine,1.0/material.coatIor);
}

return clamp(1.0-au(material.coatIor,
material.coatRoughness*material.coatRoughness,cosine),0.0,1.0);
}

vec3 ht(OpenPbrPreparedBsdf prepared){
OpenPbrResolvedMaterial material=prepared.material;
float dielectric=1.0-material.baseMetalness;
float opaque=dielectric*(1.0-material.transmissionWeight)*(1.0-material.subsurfaceWeight);
float sss=dielectric*(1.0-material.transmissionWeight)*material.subsurfaceWeight;
float xJ=dielectric*material.transmissionWeight;
float fZ=bI(prepared.specularEtaTOverEtaI);
float mh=bI(1.0/prepared.transmissionReflectionIor);
float rQ=clamp(opaque*fZ+(sss+xJ)*mh+material.baseMetalness,0.0,1.0);
float jX=mix(1.0,material.specularRoughness,rQ);
float ks=bI(material.coatIor);
float kr=1.0-(1.0-ks)/(material.coatIor*material.coatIor);
float k=mix(ks,kr,jX);
vec3 eb=material.baseMetalness*material.specularWeight*bL(material.baseWeight*material.baseColor,material.specularColor)
+opaque*mix(material.baseWeight*material.baseColor,vec3(1.0),fZ)
+sss*material.subsurfaceColor+vec3(xJ);
vec3 delta=vec3(1.0-k)/max(vec3(1.0)-eb*k,vec3(1e-6));
return mix(vec3(1.0),delta,material.coatWeight*material.coatDarkening);
}

vec3 cq(OpenPbrPreparedBsdf prepared,float mC){
if(prepared.material.coatWeight<=0.0){return vec3(1.0);}
if(prepared.material.inside){

return cC(prepared.material,-mC);
}

return prepared.coatBaseScale*cC(prepared.material,mC);
}

OpenPbrBasis bJ(OpenPbrBasis fallback,vec3 tangent,vec3 bitangent,vec2 direction){
vec3 t=tangent-fallback.normal*dot(fallback.normal,tangent);
if(dot(t,t)<1e-8){t=fallback.tangent;}
t=normalize(t);
vec3 b=cross(fallback.normal,t)*(dot(cross(fallback.normal,t),bitangent)<0.0?-1.0:1.0);
t=t*direction.x+b*direction.y;
if(dot(t,t)<1e-8){return fallback;}
OpenPbrBasis basis=fallback;
basis.tangent=normalize(t);
basis.bitangent=normalize(cross(basis.normal,basis.tangent));
basis.tangent=normalize(cross(basis.bitangent,basis.normal));
return basis;
}

OpenPbrPreparedBsdf bX(
vec3 tangent,
OpenPbrResolvedMaterial material,
vec3 bF,
vec3 normal
){
OpenPbrPreparedBsdf prepared;
prepared.material=material;
prepared.basis=fu(
tangent,
normal,
max(material.specularAnisotropy,material.coatAnisotropy)
);
#ifdef USE_MATERIALX_NORMAL_MAPS
if((material.anisotropyDirectionEnabled&2)!=0&&max(material.specularAnisotropy,material.coatAnisotropy)>0.0){
prepared.basis=bJ(prepared.basis,material.geometryTangent,material.geometryBitangent,vec2(1.0,0.0));
}
#endif
prepared.coatBasis=prepared.basis;
prepared.directionFrames=false;
#ifdef USE_COAT_NORMAL_FRAMES

if(material.coatNormalEnabled){
prepared.coatBasis=fu(material.geometryTangent,material.coatNormal,material.coatAnisotropy);
prepared.directionFrames=true;
}
#endif
if(material.specularAnisotropy>0.0&&(material.anisotropyDirectionEnabled&1)!=0){
prepared.basis=bJ(prepared.basis,material.directionTangent,material.directionBitangent,material.anisotropyDirection);
prepared.directionFrames=true;
}
if(material.coatAnisotropy>0.0&&material.coatAnisotropyRotation!=0.0){
prepared.coatBasis=bJ(prepared.coatBasis,material.geometryTangent,material.geometryBitangent,vec2(cos(material.coatAnisotropyRotation),sin(material.coatAnisotropyRotation)));
prepared.directionFrames=true;
}
prepared.viewLocal=openpbr_to_local(prepared.basis,bF);
#ifdef USE_COAT_NORMAL_FRAMES
prepared.coatViewLocal=openpbr_to_local(prepared.coatBasis,bF);
#endif
prepared.diffuseColor=material.baseColor;

float cA=1.0-material.baseMetalness;
float dM=cA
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
float bZ=1.0;
if(!material.inside){bZ=mix(1.0,material.coatIor,material.coatWeight);}
float bp=bZ*bf(
material.specularIor/bZ,material.specularWeight);
float eu=bp/bZ;
if(bZ>bp&&bp>=1.0){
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
float viewCosine=abs(prepared.viewLocal.z);
float ag=ae(
viewCosine,
1.0/prepared.specularEtaTOverEtaI
);
vec3 fK=material.specularColor*(
material.thinWalled
?mix(
ag,
cO(ag),
material.transmissionWeight
)
:ag
);
vec3 iF=material.specularWeight*openpbr_metal_fresnel(
viewCosine,
material.baseWeight*material.baseColor,
material.specularColor
);
float eT=material.thinWalled
?cO(ae(viewCosine,prepared.transmissionReflectionIor))
:ae(viewCosine,prepared.transmissionReflectionIor);
vec3 hb=bG(
material,
viewCosine,
prepared.refractionEtaTOverEtaI
);
float iV=au(
prepared.specularEtaTOverEtaI,
prepared.specularAlpha,
viewCosine
);
float gJ=ck(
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
prepared.coatBaseScale=vec3(1.0);
if(material.coatWeight>0.0&&!material.inside){
#ifdef USE_COAT_NORMAL_FRAMES
float coatViewCosine=material.coatNormalEnabled?max(prepared.coatViewLocal.z,0.0):viewCosine;
float lL=gH(material,coatViewCosine);
#else
float lL=gH(material,viewCosine);
#endif
prepared.probabilities[OPENPBR_LOBE_COAT]=prepared.weights[OPENPBR_LOBE_COAT]*lL;
prepared.coatBaseScale=cC(material,
#ifdef USE_COAT_NORMAL_FRAMES
coatViewCosine
#else
viewCosine
#endif
)
*(1.0-prepared.weights[OPENPBR_LOBE_COAT]*lL)*ht(prepared);
}
prepared.probabilities[OPENPBR_LOBE_METAL]=prepared.weights[OPENPBR_LOBE_METAL]
*aB(iF);
prepared.metalMsScale=vec3(0.0);
prepared.metalMsFactor=0.0;
prepared.metalMsProbability=0.0;
if(material.specularRoughness>=0.04&&prepared.weights[OPENPBR_LOBE_METAL]>0.0){
vec3 il=bL(material.baseWeight*material.baseColor,material.specularColor);
prepared.metalMsScale=material.specularWeight*il*il;
float rV=aR(prepared.specularAlpha,viewCosine);
prepared.metalMsFactor=rV/max(cn(prepared.specularAlpha),1e-12);
float ft=prepared.weights[OPENPBR_LOBE_METAL]*aB(prepared.metalMsScale)*rV;
prepared.probabilities[OPENPBR_LOBE_METAL]+=ft;
prepared.metalMsProbability=ft/max(prepared.probabilities[OPENPBR_LOBE_METAL],1e-12);
}
prepared.probabilities[OPENPBR_LOBE_SPECULAR]=prepared.weights[OPENPBR_LOBE_SPECULAR]
*aB(fK);
prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]=prepared.weights[OPENPBR_LOBE_TRANSMISSION]
*(1.0-eT)
*aB(hb);

prepared.dielectricMsReflectionScale=vec3(0.0);
prepared.dielectricMsTransmissionScale=vec3(0.0);
prepared.dielectricMsViewLoss=0.0;
prepared.dielectricMsReflectionRatio=0.0;
prepared.dielectricMsProbability=0.0;
if(!material.thinWalled&&material.transmissionWeight>0.0&&
prepared.specularAlpha>=0.0016&&prepared.weights[OPENPBR_LOBE_TRANSMISSION]>0.0&&
abs(prepared.refractionEtaTOverEtaI-1.0)>1e-6){
float mR=prepared.weights[OPENPBR_LOBE_TRANSMISSION]+prepared.weights[OPENPBR_LOBE_SUBSURFACE];
prepared.dielectricMsReflectionScale=(material.inside?vec3(1.0):material.specularColor)*mR;
prepared.dielectricMsTransmissionScale=hb*prepared.weights[OPENPBR_LOBE_TRANSMISSION]
+vec3(prepared.weights[OPENPBR_LOBE_SUBSURFACE]);
prepared.dielectricMsReflectionRatio=bW(prepared.refractionEtaTOverEtaI,prepared.specularAlpha);
prepared.dielectricMsViewLoss=aX(prepared.refractionEtaTOverEtaI,prepared.specularAlpha,viewCosine);
vec3 pP=mix(prepared.dielectricMsTransmissionScale,prepared.dielectricMsReflectionScale,prepared.dielectricMsReflectionRatio);
float ft=aB(pP)*prepared.dielectricMsViewLoss;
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

if(material.coatWeight>0.0&&material.thinFilmWeight>0.0){
float mA=0.02*bK(material.thinFilmThickness,material.thinFilmWeight);
prepared.probabilities[OPENPBR_LOBE_SPECULAR]=max(prepared.probabilities[OPENPBR_LOBE_SPECULAR],prepared.weights[OPENPBR_LOBE_SPECULAR]*mA);
prepared.probabilities[OPENPBR_LOBE_METAL]=max(prepared.probabilities[OPENPBR_LOBE_METAL],prepared.weights[OPENPBR_LOBE_METAL]*material.specularWeight*mA);
}
if(material.coatWeight>0.0&&!material.inside){
float gK=max(max(prepared.coatBaseScale.x,prepared.coatBaseScale.y),prepared.coatBaseScale.z);
prepared.probabilities[OPENPBR_LOBE_METAL]*=gK;
prepared.probabilities[OPENPBR_LOBE_SPECULAR]*=gK;
prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]*=gK;
prepared.probabilities[OPENPBR_LOBE_DIFFUSE]*=gK;
prepared.probabilities[OPENPBR_LOBE_SUBSURFACE]*=gK;
}
dV(prepared);
return prepared;
}

float cN(OpenPbrPreparedBsdf prepared,float cosine,bool reflection){
if(prepared.material.coatWeight<=0.0){
return ae(cosine,prepared.material.relativeIor);
}
float lq=ae(cosine,prepared.transmissionReflectionIor);
if(!reflection){return lq;}
float pa=ae(cosine,1.0/prepared.specularEtaTOverEtaI);
float uh=prepared.material.transmissionWeight+(1.0-prepared.material.transmissionWeight)*prepared.material.subsurfaceWeight;
return mix(pa,lq,uh);
}

vec3 openpbr_eval_prepared(
OpenPbrPreparedBsdf prepared,
vec3 lightDirection,
out float pdf
){
OpenPbrResolvedMaterial material=prepared.material;
vec3 viewLocal=prepared.viewLocal;
vec3 lightLocal=openpbr_to_local(prepared.basis,lightDirection);
bool reflection=lightLocal.z*viewLocal.z>0.0;
#ifdef USE_COAT_NORMAL_FRAMES
bool independentCoat=material.coatNormalEnabled;
bool geometricReflection=dot(material.geometricNormal,lightDirection)>0.0;
float coatLightCosine=dot(prepared.coatBasis.normal,lightDirection);
bool coatReflection=geometricReflection&&prepared.coatViewLocal.z>0.0&&coatLightCosine>0.0;
#endif

vec3 aa;
if(reflection){
aa=normalize(lightLocal+viewLocal);
}
else{
aa=normalize(lightLocal+viewLocal*material.relativeIor);
}
if(aa.z<0.0){
aa=-aa;
}

vec3 response=vec3(0.0);
pdf=0.0;
float lobePdf=0.0;
float viewHalf=abs(dot(viewLocal,aa));
float diffuseSpecularEnergyCompensation=
prepared.diffuseSpecularEnergyCompensation
*au(
prepared.specularEtaTOverEtaI,
prepared.specularAlpha,
abs(lightLocal.z)
);

#ifdef USE_COAT_NORMAL_FRAMES
if(!independentCoat||(lightLocal.z!=0.0&&reflection==geometricReflection)){
#endif
if(reflection){
if(prepared.weights[OPENPBR_LOBE_DIFFUSE]>0.0){
response+=prepared.weights[OPENPBR_LOBE_DIFFUSE]*bC(
material,
prepared.diffuseColor,
viewLocal,
lightLocal,
diffuseSpecularEnergyCompensation,
lobePdf
);
pdf+=prepared.probabilities[OPENPBR_LOBE_DIFFUSE]*lobePdf;
}

if(prepared.weights[OPENPBR_LOBE_SUBSURFACE]>0.0&&material.thinWalled){
response+=0.5*prepared.weights[OPENPBR_LOBE_SUBSURFACE]*bC(
material,
material.subsurfaceColor,
viewLocal,
lightLocal,
diffuseSpecularEnergyCompensation,
lobePdf
);
pdf+=prepared.probabilities[OPENPBR_LOBE_SUBSURFACE]*0.5*lobePdf;
}

if(prepared.weights[OPENPBR_LOBE_SPECULAR]>0.0){
vec3 cl=vec3(cN(prepared,viewHalf,true));
if(material.thinFilmWeight>0.0){
cl=bR(
cl,
viewHalf,
material.thinFilmThickness,
material.thinFilmIor,
prepared.thinFilmBaseIor,
material.thinFilmWeight,
prepared.thinFilmExteriorIor
);
}
if(material.thinWalled){
cl=ar(
cl,
material.transmissionWeight
);
}
vec3 fresnel=material.specularColor*cl;
response+=prepared.weights[OPENPBR_LOBE_SPECULAR]*ak(
material,
viewLocal,
lightLocal,
aa,
fresnel,
lobePdf
);
pdf+=prepared.probabilities[OPENPBR_LOBE_SPECULAR]*lobePdf;
}

if(prepared.weights[OPENPBR_LOBE_METAL]>0.0){
vec3 fresnel=openpbr_metal_fresnel(
viewHalf,
material.baseWeight*material.baseColor,
material.specularColor
);
if(material.thinFilmWeight>0.0){
fresnel=mE(
fresnel,
viewHalf,
material.thinFilmThickness,
material.thinFilmIor,
material.baseWeight*material.baseColor,
material.specularColor,
material.thinFilmWeight,
prepared.thinFilmExteriorIor
);
}
fresnel*=material.specularWeight;
response+=prepared.weights[OPENPBR_LOBE_METAL]*ak(
material,
viewLocal,
lightLocal,
aa,
fresnel,
lobePdf
);
if(prepared.metalMsFactor>0.0){
float factor=min(prepared.metalMsFactor*aR(prepared.specularAlpha,lightLocal.z),1.0/max(lightLocal.z,1e-8));
response+=prepared.weights[OPENPBR_LOBE_METAL]*prepared.metalMsScale*factor*INVPI;
lobePdf=mix(lobePdf,0.5*INVPI,prepared.metalMsProbability);
}
pdf+=prepared.probabilities[OPENPBR_LOBE_METAL]*lobePdf;
}
}
else{
vec3 fresnel=vec3(cN(prepared,viewHalf,false));
if(material.thinFilmWeight>0.0){
fresnel=bR(
fresnel,
viewHalf,
material.thinFilmThickness,
material.thinFilmIor,
prepared.thinFilmBaseIor,
material.thinFilmWeight,
prepared.thinFilmExteriorIor
);
}
if(prepared.weights[OPENPBR_LOBE_TRANSMISSION]>0.0){
if(material.thinWalled){
vec3 mn=vec3(lightLocal.xy,-lightLocal.z);
vec3 thinWallHalf=normalize(mn+viewLocal);
if(thinWallHalf.z<0.0){
thinWallHalf=-thinWallHalf;
}
float thinWallViewHalf=abs(dot(viewLocal,thinWallHalf));
vec3 mW=vec3(cN(prepared,thinWallViewHalf,false));
if(material.thinFilmWeight>0.0){
mW=bR(
mW,
thinWallViewHalf,
material.thinFilmThickness,
material.thinFilmIor,
prepared.thinFilmBaseIor,
material.thinFilmWeight,
prepared.thinFilmExteriorIor
);
}
vec3 gC=ar(
mW,
1.0
);
vec3 tint=bG(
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
tint*(vec3(1.0)-gC),
lobePdf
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
lobePdf
);
}
if(prepared.dielectricMsProbability>0.0){
lobePdf*=1.0-prepared.dielectricMsProbability;
}
pdf+=prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]*lobePdf;
}
if(prepared.weights[OPENPBR_LOBE_SUBSURFACE]>0.0){
if(material.thinWalled){
vec3 qa=vec3(lightLocal.xy,-lightLocal.z);
response+=0.5*prepared.weights[OPENPBR_LOBE_SUBSURFACE]
*bC(
material,
material.subsurfaceColor,
viewLocal,
qa,
diffuseSpecularEnergyCompensation,
lobePdf
);
lobePdf*=0.5;
}
else{
response+=prepared.weights[OPENPBR_LOBE_SUBSURFACE]*dN(
material,
viewLocal,
lightLocal,
lobePdf
);
}
pdf+=prepared.probabilities[OPENPBR_LOBE_SUBSURFACE]*lobePdf;
}
}

if(prepared.dielectricMsProbability>0.0){
float cosine=abs(lightLocal.z);
if(cosine>0.0){
float ior=(reflection?prepared.refractionEtaTOverEtaI:1.0/prepared.refractionEtaTOverEtaI);
float ratio=(reflection?prepared.dielectricMsReflectionRatio:1.0-prepared.dielectricMsReflectionRatio);
float pZ=prepared.dielectricMsViewLoss*aX(ior,prepared.specularAlpha,cosine)
/max(bb(ior,prepared.specularAlpha),1e-12);
float factor=min(pZ*ratio,1.0/cosine);
vec3 scale=(reflection?prepared.dielectricMsReflectionScale:prepared.dielectricMsTransmissionScale);
response+=scale*factor*INVPI;
pdf+=prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]*prepared.dielectricMsProbability*ratio*0.5*INVPI;
}
}

#ifdef USE_COAT_NORMAL_FRAMES
} 
#endif
if(material.coatWeight>0.0){
response*=cq(prepared,
#ifdef USE_COAT_NORMAL_FRAMES
independentCoat?coatLightCosine:lightLocal.z
#else
lightLocal.z
#endif
);
}
#ifdef USE_COAT_NORMAL_FRAMES
if(independentCoat){response*=abs(lightLocal.z);}
#endif

if(
#ifdef USE_COAT_NORMAL_FRAMES
(independentCoat?coatReflection:reflection)
#else
reflection
#endif
&&prepared.weights[OPENPBR_LOBE_COAT]>0.0){
vec3 dG=viewLocal;
vec3 lN=lightLocal;
vec3 coatHalf=aa;
float coatViewHalf=viewHalf;
if(prepared.directionFrames){
dG=openpbr_to_local(prepared.coatBasis,openpbr_to_world(prepared.basis,viewLocal));
#ifdef USE_COAT_NORMAL_FRAMES
if(independentCoat){dG=prepared.coatViewLocal;}
#endif
lN=openpbr_to_local(prepared.coatBasis,lightDirection);
coatHalf=normalize(lN+dG);
if(coatHalf.z<0.0){coatHalf=-coatHalf;}
coatViewHalf=abs(dot(dG,coatHalf));
}

vec3 my=vec3(ae(
coatViewHalf,
1.0/material.coatIor
));
OpenPbrResolvedMaterial dF=material;
vec2 kj=aL(material.coatRoughness,material.coatAnisotropy);
dF.alphaX=kj.x;
dF.alphaY=kj.y;
response+=prepared.weights[OPENPBR_LOBE_COAT]
#ifdef USE_COAT_NORMAL_FRAMES
*(independentCoat?max(coatLightCosine,0.0):1.0)
#endif
*ak(
dF,
dG,
lN,
coatHalf,
my,
lobePdf
);
pdf+=prepared.probabilities[OPENPBR_LOBE_COAT]*lobePdf;
}

if(
#ifdef USE_COAT_NORMAL_FRAMES
(independentCoat?geometricReflection:reflection)
#else
reflection
#endif
&&prepared.weights[OPENPBR_LOBE_FUZZ]>0.0){
float sO=aQ(
abs(viewLocal.z),
material.fuzzRoughness
);
response*=max(
vec3(0.0),
vec3(1.0-prepared.weights[OPENPBR_LOBE_FUZZ]*sO)
);
response+=prepared.weights[OPENPBR_LOBE_FUZZ]
#ifdef USE_COAT_NORMAL_FRAMES
*(independentCoat?max(lightLocal.z,0.0):1.0)
#endif
*kQ(
material,
viewLocal,
lightLocal,
lobePdf
);
pdf+=prepared.probabilities[OPENPBR_LOBE_FUZZ]*lobePdf;
}

#ifdef USE_COAT_NORMAL_FRAMES
if(independentCoat){return response;}
#endif
return response*abs(lightLocal.z);
}

vec3 tF(
vec3 tangent,
OpenPbrResolvedMaterial material,
vec3 bF,
vec3 normal,
vec3 lightDirection,
out float pdf
){
OpenPbrPreparedBsdf prepared=bX(
tangent,
material,
bF,
normal
);
return openpbr_eval_prepared(prepared,lightDirection,pdf);
}

float openpbr_pdf(
vec3 tangent,
OpenPbrResolvedMaterial material,
vec3 bF,
vec3 normal,
vec3 lightDirection
){
float pdf;
tF(
tangent,
material,
bF,
normal,
lightDirection,
pdf
);
return pdf;
}

vec3 openpbr_sample_prepared(
OpenPbrPreparedBsdf prepared,
vec3 ce,
out vec3 lightDirection,
out float pdf,
out bool isTransmissionEvent
){
OpenPbrResolvedMaterial material=prepared.material;
vec3 viewLocal=prepared.viewLocal;
float ct=ce.x;
float fH=ce.y;
float bn=ce.z;
pdf=0.0;
isTransmissionEvent=false;
lightDirection=prepared.basis.normal;

if(!prepared.material.thinWalled&&
abs(prepared.material.relativeIor-1.0)<=1e-6&&
prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]>=1.0-1e-6){
lightDirection=openpbr_to_world(prepared.basis,-viewLocal);
pdf=1.0;
isTransmissionEvent=true;
return(bd(prepared.material)*cq(prepared,
#ifdef USE_COAT_NORMAL_FRAMES
prepared.material.coatNormalEnabled?dot(prepared.coatBasis.normal,lightDirection):-prepared.viewLocal.z
#else
-prepared.viewLocal.z
#endif
));
}

float cdf[OPENPBR_LOBE_COUNT];
cdf[OPENPBR_LOBE_FUZZ]=prepared.probabilities[OPENPBR_LOBE_FUZZ];
for(int lobe=1;lobe<OPENPBR_LOBE_COUNT;lobe++){
cdf[lobe]=cdf[lobe-1]+prepared.probabilities[lobe];
}
if(cdf[OPENPBR_LOBE_SUBSURFACE]<=0.0){
return vec3(0.0);
}

vec3 lightLocal;
if(bn<cdf[OPENPBR_LOBE_FUZZ]||(
bn>=cdf[OPENPBR_LOBE_TRANSMISSION]&&bn<cdf[OPENPBR_LOBE_DIFFUSE]
)){
lightLocal=aM(vec2(ct,fH));
}
else if(bn<cdf[OPENPBR_LOBE_COAT]){
vec3 dG=viewLocal;
if(prepared.directionFrames){dG=openpbr_to_local(prepared.coatBasis,openpbr_to_world(prepared.basis,viewLocal));}
#ifdef USE_COAT_NORMAL_FRAMES
if(material.coatNormalEnabled){dG=prepared.coatViewLocal;}
#endif
vec3 aa=aA(
dG,

aL(material.coatRoughness,material.coatAnisotropy),
vec2(ct,fH)
);
if(aa.z<0.0){
aa=-aa;
}
lightLocal=normalize(reflect(-dG,aa));
#ifdef USE_COAT_NORMAL_FRAMES
if(material.coatNormalEnabled){
lightDirection=openpbr_to_world(prepared.coatBasis,lightLocal);
if(lightLocal.z<=0.0||dot(material.geometricNormal,lightDirection)<=0.0){return vec3(0.0);}
return openpbr_eval_prepared(prepared,lightDirection,pdf);
}
#endif
if(prepared.directionFrames){lightLocal=openpbr_to_local(prepared.basis,openpbr_to_world(prepared.coatBasis,lightLocal));}
}
else if(bn<cdf[OPENPBR_LOBE_SPECULAR]){
bool wv=bn<cdf[OPENPBR_LOBE_METAL];
float uf=(bn-cdf[OPENPBR_LOBE_COAT])/max(prepared.probabilities[OPENPBR_LOBE_METAL],1e-12);
if(wv&&uf<prepared.metalMsProbability){
float z=ct;
float dr=sqrt(max(0.0,1.0-z*z));
float azimuth=TWOPI*fH;
lightLocal=vec3(dr*cos(azimuth),dr*sin(azimuth),z);
}
else{
vec3 aa=aA(
viewLocal,
vec2(material.alphaX,material.alphaY),
vec2(ct,fH)
);
if(aa.z<0.0){
aa=-aa;
}
lightLocal=normalize(reflect(-viewLocal,aa));
}
}
else if(bn<cdf[OPENPBR_LOBE_TRANSMISSION]){
isTransmissionEvent=true;

float ye=(bn-cdf[OPENPBR_LOBE_SPECULAR])/max(prepared.probabilities[OPENPBR_LOBE_TRANSMISSION],1e-12);
if(prepared.dielectricMsProbability>0.0&&ye<prepared.dielectricMsProbability){
float ratio=prepared.dielectricMsReflectionRatio;
bool nE=ct<ratio;
float z;
if(nE){z=min(ct/ratio,0.99999994);}
else{z=-min((ct-ratio)/(1.0-ratio),0.99999994);}
float dr=sqrt(max(0.0,1.0-z*z));
float azimuth=TWOPI*fH;
lightLocal=vec3(dr*cos(azimuth),dr*sin(azimuth),z);
isTransmissionEvent=!nE;
}
else{
vec3 aa=aA(
viewLocal,
vec2(material.alphaX,material.alphaY),
vec2(ct,fH)
);
if(aa.z<0.0){
aa=-aa;
}
float viewHalf=abs(dot(viewLocal,aa));
vec3 fresnel=vec3(ae(
viewHalf,
prepared.material.relativeIor
));
if(material.thinFilmWeight>0.0){
fresnel=bR(
fresnel,
viewHalf,
material.thinFilmThickness,
material.thinFilmIor,
prepared.thinFilmBaseIor,
material.thinFilmWeight,
prepared.thinFilmExteriorIor
);
}
if(material.thinWalled){
vec3 iK=normalize(reflect(-viewLocal,aa));
lightLocal=vec3(iK.xy,-iK.z);
}
else{
lightLocal=refract(
-viewLocal,
aa,
prepared.material.relativeIor
);
if(dot(lightLocal,lightLocal)<=1e-8){
isTransmissionEvent=false;
return vec3(0.0);
}
lightLocal=normalize(lightLocal);
}
}
}
else{
isTransmissionEvent=true;
if(material.thinWalled){
float lT=ct;
bool rT=lT>=0.5;
ct=rT
?(lT-0.5)*2.0
:lT*2.0;
lightLocal=aM(vec2(ct,fH));
if(rT){
lightLocal.z=-lightLocal.z;
}
else{
isTransmissionEvent=false;
}
}
else{
lightLocal=aM(vec2(ct,fH));
lightLocal.z=-lightLocal.z;
}
}

lightDirection=openpbr_to_world(prepared.basis,lightLocal);

if(lightLocal.z==0.0||(lightLocal.z<0.0)!=isTransmissionEvent){
return vec3(0.0);
}
#ifdef USE_COAT_NORMAL_FRAMES
if(material.coatNormalEnabled&&
((dot(material.geometricNormal,lightDirection)<=0.0)!=isTransmissionEvent)){return vec3(0.0);}
#endif
return openpbr_eval_prepared(prepared,lightDirection,pdf);
}

vec3 vE(
vec3 tangent,
OpenPbrResolvedMaterial material,
vec3 ce,
vec3 bF,
vec3 normal,
out vec3 lightDirection,
out float pdf,
out bool isTransmissionEvent
){
OpenPbrPreparedBsdf prepared=bX(tangent,material,bF,normal);
return openpbr_sample_prepared(prepared,ce,lightDirection,pdf,isTransmissionEvent);
}`;
