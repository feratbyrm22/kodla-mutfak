// Estimate the direct lighting integral using multiple importance sampling
// http://www.pbr-book.org/3ed-2018/Light_Transport_I_Surface_Reflection/Direct_Lighting.html#EstimatingtheDirectLightingIntegral
import { glsl } from '../../shader.js';
export function createSampleMaterialGlsl(fragments = {}, channelIndependentLight = false) {
    return glsl `
float emissiveHitMisWeight(SurfaceInteraction si,Path path){

float Am=dot(si.faceNormal,-path.ray.d);
if(Am<=0.0&&fetchMatData(si.materialIndex*MAT_DATA_SIZE+MAT_ROW_ALPHA).z<0.5)return 0.0;
#ifdef HAS_EMISSIVE_LIGHTS
if(!path.fromEye&&emissiveWeightTotal>0.0){
vec3 emission=fetchMatData(si.materialIndex*MAT_DATA_SIZE+MAT_ROW_EMISSION).rgb;
float value=dot(emission,vec3(.2126,.7152,.0722)),cosine=dot(si.faceNormal,-path.ray.d);
if(value>0.0&&cosine>0.0){float d=distance(si.position,path.ray.o);return aG(path.scatteringPdf,value/emissiveWeightTotal*d*d/cosine);}
}
#endif
return 1.0;
}

vec3 rb(SurfaceInteraction si,OpenPbrResolvedMaterial mat,OpenPbrPreparedBsdf prepared,inout Path path,vec3 ffnormal,bool isSurface){
float occluded=1.0;
vec3 oe=vec3(sample2D(aZ(LIGHT_POSITION)),sample1D(aZ(LIGHT_SELECT)));

LightSampleRec lightSample;
sampleLight(si.position,oe,lightSample,false);${fragments['sample0'] ?? ''}
${channelIndependentLight ? /* glsl */ `  if(dispersionWavelengths==1){
lightSample.emission=sampling_spectral_rgb_filter(lightSample.emission,pathChannel);
}` : /* glsl */ `  lightSample.emission=sampling_spectral_rgb_filter(lightSample.emission,pathChannel);`}

vec3 lightDir=lightSample.direction;
vec3 sh=-path.ray.d;
float lightPdf=lightSample.pdf;

float cosThetaL=dot(ffnormal,lightDir);
#ifdef USE_COAT_NORMAL_FRAMES
if(isSurface&&mat.coatNormalEnabled){cosThetaL=dot(mat.geometricNormal,lightDir);}
#endif

if(lightPdf<=0.0||max(max(lightSample.emission.x,lightSample.emission.y),lightSample.emission.z)<=0.0){
return vec3(0.0);
}

${channelIndependentLight ? /* glsl */ `  
if(dispersionWavelengths!=1){
lightSample.emission=sampling_spectral_rgb_filter(lightSample.emission,pathChannel);
}
` : ''}  float scatteringPdf=0.0;
vec3 f=vec3(0.0);
if(isSurface){
if(cosThetaL<=0.0&&mat.transmissionWeight<=0.0&&mat.subsurfaceWeight<=0.0){
return vec3(0.0);
}
f=openpbr_eval_prepared(prepared,lightDir,scatteringPdf);
}
else{
scatteringPdf=bc(
dot(sh,lightDir),
si.mediumAnisotropy
);
f=vec3(scatteringPdf);
}

if(scatteringPdf<=0.0||max(max(f.x,f.y),f.z)<=0.0){
return vec3(0.0);
}

Ray ob;
vec3 eZ=si.position+EPS*lightDir;
if(isSurface){
const float shadowTerminatorCutoff=0.1;
float dl=dot(si.normal,lightDir);
#ifdef USE_COAT_NORMAL_FRAMES
if(mat.coatNormalEnabled){dl=dot(si.faceNormal,lightDir);}
#endif
vec3 geometricNormal=dl<0.0?-si.faceNormal:si.faceNormal;
dl=abs(dl);
float iA=dot(geometricNormal,lightDir);
float qq=dl<shadowTerminatorCutoff
?clamp(
2.0-(iA+dl)/shadowTerminatorCutoff,
0.0,
1.0
)
:clamp(1.0-iA/shadowTerminatorCutoff,0.0,1.0);
eZ+=si.shadowOffset*qq;
}
float rO=lightSample.dist-EPS;
vec3 qV=lightDir;
if(lightSample.sourceType==1){
vec3 endpoint=si.position+lightDir*lightSample.dist+EPS*lightSample.normal;
qV=normalize(endpoint-eZ);rO=distance(endpoint,eZ);
}
initRay(ob,eZ,qV);
if(intersectSceneShadow(ob,rO,si.triangleIndex)){
return vec3(0.0);
}

#ifdef USE_ENVMAP

if(isSurface&&cosThetaL<0.0&&lightSample.sourceType==0){
vec4 background=cr(ob.o,lightDir);
lightSample.emission=sampling_spectral_rgb_filter(background.rgb*background.a,pathChannel);
}
#endif

float misWeight=lightSample.isDelta
?1.0
:aG(lightPdf,scatteringPdf);
${fragments['sample1'] ?? ''}  return misWeight>0.0
?misWeight*lightSample.emission*f/lightPdf
:vec3(0.0);
}

#ifdef USE_COAT_NORMAL_FRAMES
vec3 fQ(vec3 rv,vec3 face,vec3 view){
bool front=dot(face,view)>=0.0;
vec3 xU=front?face:-face;
vec3 tu=front?rv:-rv;
if(dot(rv,face)<=0.0||dot(tu,view)<=1e-6){return xU;}
return tu;
}
#endif
void SampleMaterial(inout SurfaceInteraction si,OpenPbrResolvedMaterial mat,inout Path path){
vec3 yc=vec3(sample2D(aZ(BSDF_DIRECTION)),sample1D(aZ(BSDF_LOBE)));
#ifdef USE_COAT_NORMAL_FRAMES
vec3 originalFace=si.faceNormal;
vec3 om=si.normal;
#endif
float ndv1=-dot(si.faceNormal,path.ray.d);
float vA=-dot(si.normal,path.ray.d);
if((mat.transmissionWeight>0.0||mat.subsurfaceWeight>0.0)&&mat.thinWalled){

if(ndv1<0.0){
si.faceNormal=-si.faceNormal;
ndv1=-ndv1;
}
if(vA<0.0){
si.normal=-si.normal;
vA=-vA;
}
}

bool rU=ndv1>=0.0&&vA<0.0;
float ndv=rU?ndv1:vA;
vec3 normal=rU?si.faceNormal:si.normal;

mat.inside=ndv<=0.0&&!mat.thinWalled;

mat.relativeIor=ndv>0.0?(1.0/mat.specularIor):mat.specularIor;
vec3 ffnormal=ndv>=0.0?normal:-normal;
#ifdef USE_COAT_NORMAL_FRAMES
if(mat.coatNormalEnabled){
vec3 view=-path.ray.d;
float gp=dot(originalFace,view);
mat.geometricNormal=gp>=0.0?originalFace:-originalFace;
ffnormal=fQ(om,originalFace,view);
mat.coatNormal=fQ(si.coatNormal,originalFace,view);
mat.inside=gp<=0.0&&!mat.thinWalled;
mat.relativeIor=(gp>0.0||mat.thinWalled)?1.0/mat.specularIor:mat.specularIor;
}
#endif

float scatteringPdf;
vec3 cT;
path.scatteringIsDelta=false;
bool mediumSampled=false;
bool crossedBoundary=false;
OpenPbrPreparedBsdf prepared;

#ifdef HAS_MEDIUM
int mediumType=si.mediumType;
float d=distance(si.position,path.ray.o);
vec3 ph=path.ray.o;
vec3 extinction=si.mediumExtinction;
vec3 scattering=min(si.mediumScattering,extinction);
float vu=max(max(extinction.x,extinction.y),extinction.z);
if(mediumType>0&&vu>0.0){

int oZ=min(int(sample1D(aZ(MEDIUM_CHANNEL))*3.0),2);
float fP=extinction[oZ];
float iQ=fP>0.0
?min(-log(max(sample1D(aZ(MEDIUM_DISTANCE)),1e-7))/fP,d)
:d;
mediumSampled=iQ<d;
vec3 transmittance=exp(-extinction*iQ);
vec3 density=mediumSampled
?extinction*transmittance
:transmittance;
float mediumPdf=max(
(density.x+density.y+density.z)/3.0,
1e-8
);
if(mediumSampled){
path.beta*=transmittance*scattering/mediumPdf;

if(all(equal(path.beta,vec3(0.0)))){path.abort=true;return;}

path.ray.o=ph+iQ*path.ray.d;
si.position=path.ray.o;

si.triangleIndex=-1;
si.instanceIndex=-1;
path.li+=rb(si,mat,prepared,path,ffnormal,false)*path.beta;

cT=dP(
-path.ray.d,
si.mediumAnisotropy,
sample2D(aZ(PHASE_DIRECTION))
);
scatteringPdf=bc(
dot(cT,-path.ray.d),
si.mediumAnisotropy
);
}
else{
path.beta*=transmittance/mediumPdf;

if(all(equal(path.beta,vec3(0.0)))){path.abort=true;return;}
}
}
#endif

if(!mediumSampled){

vec3 surfaceEmission=sampling_spectral_rgb_filter(mat.emission,pathChannel);
${fragments['sample2'] ?? ''}path.li+=emissiveHitMisWeight(si,path)*surfaceEmission*path.beta;${fragments['sample3'] ?? ''}
if(mat.materialType==UNLIT){
path.abort=true;
return;
}
vec3 rR=vec3(0.0);
#ifdef USE_TANGENT
rR=si.tangent;
#endif
mat.directionTangent=si.directionTangent;
mat.directionBitangent=si.directionBitangent;
mat.geometryTangent=si.geometryTangent;
mat.geometryBitangent=si.geometryBitangent;
prepared=bX(rR,mat,-path.ray.d,ffnormal);
path.li+=rb(si,mat,prepared,path,ffnormal,true)*path.beta;
${fragments['sample4'] ?? ''}    
bool isNextRefraction;
vec3 f=openpbr_sample_prepared(
prepared,
yc,
cT,
scatteringPdf,
isNextRefraction
);

path.scatteringIsDelta=!prepared.material.thinWalled&&
abs(prepared.material.relativeIor-1.0)<=1e-6&&
prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]>=1.0-1e-6;

if(!(scatteringPdf>0.0)||any(isnan(f))||any(isinf(f))||
dot(cT,cT)<0.5){
path.scatteringPdf=0.0;
path.abort=true;
return;
}
${fragments['sample5'] ?? ''}    path.beta*=f/scatteringPdf;

if(all(equal(path.beta,vec3(0.0)))){path.abort=true;return;}
crossedBoundary=!mat.thinWalled&&
isNextRefraction;
path.isNextRefraction=isNextRefraction;

path.ray.o=si.position+EPS*cT;
#ifdef USE_COAT_NORMAL_FRAMES
if(mat.coatNormalEnabled){path.ray.o=si.position+EPS*(dot(originalFace,cT)>=0.0?originalFace:-originalFace);}
#endif
}

path.scatteringPdf=scatteringPdf;
initRay(path.ray,path.ray.o,cT);
if(mediumSampled){${fragments['sample6'] ?? ''}
path.isNextRefraction=false;
}
path.fromEye=false;

#ifdef HAS_MEDIUM

if(!mediumSampled&&crossedBoundary&&mat.mediumType>0){
if(ndv1>=0.0){
si.mediumType=mat.mediumType;
si.mediumExtinction=mat.mediumExtinction;
si.mediumScattering=mat.mediumScattering;
path.scatteringMediumEntered=path.scatteringMediumEntered||any(greaterThan(mat.mediumScattering,vec3(0.0)));
si.mediumAnisotropy=mat.mediumAnisotropy;
}
else{
si.mediumType=0;
si.mediumExtinction=vec3(0.0);
si.mediumScattering=vec3(0.0);
si.mediumAnisotropy=0.0;
}
}
#endif
}
`;
}
export default createSampleMaterialGlsl();
