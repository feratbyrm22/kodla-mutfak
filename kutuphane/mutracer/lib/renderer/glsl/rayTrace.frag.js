import { spectralPrefixGlsl, prefixCheckpoint, prefixSave, prefixRestore, prefixRandomBindings } from './chunks/spectralPrefix.glsl.js';
import { researchTransport } from '../researchTransport.js';
import { MAX_PATH_EVENTS_WEBGL } from '../pathLimits.js';
import cameraRayGlsl from './chunks/cameraRay.glsl.js';
// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
import commonGlsl from './chunks/common.glsl.js';
import { createRayTraceCoreGlsl } from './chunks/rayTraceCore.glsl.js';
import textureLinear from './chunks/textureLinear.glsl.js';
import { createMaterialBufferGlsl } from './chunks/materialBuffer.glsl.js';
import intersect from './chunks/intersect.glsl.js';
import randGlsl from './chunks/rand.glsl.js';
import random from './chunks/random.glsl.js';
import envMap from './chunks/envMap.glsl.js';
import { createSampleMaterialGlsl } from './chunks/sampleMaterial.glsl.js';
import sampleLightGlsl from './chunks/sampleLight.glsl.js';
import { FragmentShader, glsl, Shader } from '../shader.js';
import openPbrBsdfGlsl from './chunks/openPbrBsdf.glsl.js';
import samplingGlsl from './chunks/sampling.glsl.js';
import { spectrumGlsl } from '../spectrum.js';
import { isIntelMac } from '../util.js';
import uvProjectionGlsl from './chunks/uvProjection.glsl.js';
const doubleTransmissionCheckCode = glsl `
#if defined(HAS_TRANSMISSION) || defined(HAS_ALPHA)
if(!si.isTransparency&&BOUNCES<16&&depth*2>BOUNCES){
path.abort=true;
return;
}
#endif
`;
// bounce fix on intel mac
// The intel mac only have one bounce if the loop is not unrolled
// But windows will have extremely slow shader compilation if the loop is unrolled
// So here the code are injected separately.
const bounceCodeOnIntelMac = glsl `
for(int Ae=0;Ae<BOUNCES;Ae++){{
if(path.abort){
return vec4(path.li,path.alpha);
}
bounce(path,depth,si,mat,outAux);
}}
`;
const bounceCodeOnOther = glsl `
bool isOpaque=!si.isTransparency;
int activeBounceLimit=min(BOUNCES,bounceLimit);
for(int idx=0;idx<min(BOUNCES*3, ${MAX_PATH_EVENTS_WEBGL});idx++){
if(isOpaque&&idx>activeBounceLimit){
path.abort=true;
}
if(path.abort){
return vec4(path.li,path.alpha);
}
bounce(path,depth,si,mat,outAux);
}
`;
export default function createRayTraceFragmentShader(...options) {
    const channelIndependentLight = options[0]?.channelIndependentLight ?? false;
    const sharePrefix = options[0]?.shareSpectralPrefix ?? false;
    const surfacePrefix = {
        path: ['Path', 'path'], si: ['SurfaceInteraction', 'si'], mat: ['OpenPbrResolvedMaterial', 'mat'],
        aux: ['RayTraceAuxiliary', 'outAux'], depth: ['int', 'depth'], event: ['int', 'idx'],
        ignored: ['bool', 'sampleIgnored'], opaque: ['bool', 'isOpaque'], ...prefixRandomBindings
    };
    const research = researchTransport()?.fragment(typeof options[0] === 'object' ? [] : options);
    const enabled = research?.enabled ?? false;
    const fragments = research?.fragments;
    const materialBufferGlsl = createMaterialBufferGlsl(fragments);
    const rayTraceCore = createRayTraceCoreGlsl(fragments);
    const sampleMaterialGlsl = createSampleMaterialGlsl(fragments, channelIndependentLight);
    const intelMac = isIntelMac();
    return new FragmentShader({
        name: 'rayTraceFrag',
        outputs: ['color', 'albedo', 'normal', 'moments'],
        defines: {
            BOUNCES: 2
        },
        uniforms: {
            emissiveLightData: Shader.uniform('sampler2D'), emissiveLightColumns: Shader.uniform('int'),
            emissiveChoiceOffset: Shader.uniform('int'), emissiveChoiceCount: Shader.uniform('int'), emissivePmfOffset: Shader.uniform('int'),
            emissiveWeightTotal: Shader.uniform('float', 0),
            cameraApertureRadius: Shader.uniform('float', 0),
            cameraFocusDistance: Shader.uniform('float', 10),
            viewProjectionInv: Shader.uniform('mat4'),
            projectionInv: Shader.uniform('mat4'),
            viewInv: Shader.uniform('mat4'),
            transmissiveOutputAlphaMin: Shader.uniform('float'),
            openPbrEnergyLut: Shader.uniform('sampler2D'),
            viewportSize: Shader.uniform('vec2'),
            spectralChannel: Shader.uniform('int', 0),
            bevelEnabled: Shader.uniform('bool', true),
            dispersionWavelengths: Shader.uniform('int', 3),
            bounceLimit: Shader.uniform('int', 8)
        },
        includes: [rayTraceCore, materialBufferGlsl, intersect, random, envMap, ...(research?.mixin ? [research.mixin] : [])],
        main: glsl `
${commonGlsl}

${randGlsl}
${random.main}

${textureLinear}

${rayTraceCore.main}

${uvProjectionGlsl}

${materialBufferGlsl.main}
${intersect.main}
${envMap.main}

${samplingGlsl}
${spectrumGlsl}
${openPbrBsdfGlsl}

float rr;
float pathWavelength;
int rq;
int pathChannel;

${sampleLightGlsl}
${research?.declarations ?? ''}${sampleMaterialGlsl}

${cameraRayGlsl}
struct RayTraceAuxiliary{

vec3 albedo;
vec3 normal;
bool isBlank;

bool isShadowCatcher;
};

${sharePrefix ? spectralPrefixGlsl + prefixCheckpoint('spSurface', surfacePrefix) : ''}void ${sharePrefix ? 'shadeSurfaceVertex' : 'bounce'}(inout Path path,inout int depth,inout SurfaceInteraction si,inout OpenPbrResolvedMaterial mat,inout RayTraceAuxiliary outAux${sharePrefix ? ', out bool sampleIgnored' : ''}){${sharePrefix ? '\n  sampleIgnored = false;' : ''}
samplingBounce=uint(max(depth,0));

${intelMac ? doubleTransmissionCheckCode : ''}

bool isShadowCatcher=mat.materialType==SHADOW_CATCHER;
if(isShadowCatcher){
if(path.fromEye){

outAux.albedo=vec3(1.0);
outAux.normal=dot(si.normal,path.ray.d)>0.0?-si.normal:si.normal;
si.hit=false;
outAux.isShadowCatcher=true;
}
else{

#ifdef USE_ENVMAP
if(path.isNextRefraction){

vec4 bg=cr(path.ray.o,path.ray.d);
bg.rgb=sampling_spectral_rgb_filter(bg.rgb,pathChannel);
float cQ=path.scatteringIsDelta?1.0
:aG(path.scatteringPdf,
envMapPdf(cV(path.ray.d))*envLightSelectionPmf);
path.li+=cQ*path.beta*bg.rgb*bg.a;
path.alpha=max(path.alpha,bg.a);
}
else{
vec2 xh=cV(path.ray.d);
vec3 emission=textureLinear(envMap,xh).rgb;
emission=sampling_spectral_rgb_filter(emission,pathChannel);
path.li+=path.beta*emission*
aG(
path.scatteringPdf,
envMapPdf(xh)*envLightSelectionPmf
);
}
#else
vec4 bg=cr(path.ray.o,path.ray.d);
bg.rgb=sampling_spectral_rgb_filter(bg.rgb,pathChannel);
path.li+=path.beta*bg.rgb*bg.a;
#endif
path.abort=true;
return;
}
}

if(!si.hit){

vec4 bg=cr(path.ray.o,path.ray.d);

bg.rgb=sampling_spectral_rgb_filter(bg.rgb,pathChannel);
if(path.fromEye){
path.li=bg.rgb*bg.a;
path.alpha=bg.a;

outAux.isBlank=bg.a<0.01;
}
else{
Ray cam=cW(v_Texcoord+uC());
bool oy=dot(cam.d,path.ray.d)>0.0;
if(transmissiveOutputAlphaMin<1.0){
if(oy){
path.alpha=max(path.alpha,bg.a);
}else{
path.alpha=1.0;
}
}
#if !defined(USE_ENVMAP)

if(oy){
path.li+=path.beta*aG(path.scatteringPdf,1.0)*bg.rgb;
}
#endif
}
path.abort=true;
return;
}

${sharePrefix ? '  sampleIgnored = false;' : '  bool sampleIgnored = false;'}
if((mat.materialType==STANDARD||mat.materialType==UNLIT)){
if(transmissiveOutputAlphaMin<1.0){

float alpha=max(1.0-mat.transmissionWeight,1.0-pow(1.0-transmissiveOutputAlphaMin,float(depth)));
path.alpha=max(alpha,path.alpha);
}
float alpha=mat.alpha;
if(alpha<1.0){

path.alpha=max(path.alpha,alpha);
if(cm(3u)>alpha){
sampleIgnored=true;
}
}
if(!sampleIgnored){
SampleMaterial(si,mat,path);
}
else{
path.ray.o=si.position+path.ray.d*EPS;
}
}

if(!si.albedoSampled&&!sampleIgnored){

if((mat.materialType==STANDARD||mat.materialType==UNLIT)&&
!(mat.transmissionWeight>0.5||
(mat.specularRoughness<=0.02&&mat.baseMetalness>0.98))){

outAux.albedo=mat.baseColor;
outAux.normal=dot(si.normal,si.position-vec3(viewInv[3]))>0.0
?-si.normal
:si.normal;
si.albedoSampled=true;
}
if(depth>4){
si.albedoSampled=true;
}
}

#ifdef USE_RR
int vZ=path.scatteringMediumEntered?RR_MAX:2;
if(depth>=vZ&&!sampleIgnored){

float qm=max(max(path.beta.x,path.beta.y),path.beta.z);
float q=max(0.0,1.0-qm);
if(sample1D(aZ(RUSSIAN_ROULETTE))<q){

path.alpha=1.0;
path.abort=true;
}
else{
path.beta/=1.0-q;
}
}
#endif

if(path.abort){
return;
}

${sharePrefix ? /* glsl */ `  return;
}
void qX(inout Path path,inout int depth,inout SurfaceInteraction si,inout OpenPbrResolvedMaterial mat,bool sampleIgnored){
` : ''}  
${sharePrefix ? '' : /* glsl */ `  intersectScene(path.ray,si,true);
getMaterial(mat,si.materialIndex,si.uv,si.uv1,si.instanceIndex,si.vertexColor);
si.isTransparency=mat.transmissionWeight>0.001||mat.subsurfaceWeight>0.001||mat.alpha<0.999;
`}

if(dispersionWavelengths==1&&si.hit&&mat.transmissionWeight>0.001&&mat.transmissionDispersionScale>0.001){
pathWavelength=rr;
pathChannel=rq;
}
if(mat.transmissionWeight>0.001&&pathWavelength>0.0){
mat.specularIor=sampling_cauchy_ior(
pathWavelength,
mat.specularIor,
mat.transmissionDispersionScale,
mat.dispersionAbbeNumber
);
}

if(sampleIgnored){
return;
}

bool hL=cm(3u)<mat.alpha;
#ifdef NUM_LIGHTS

LightSampleRec lightSample;
for(int i=0;i<NUM_LIGHTS;i++){

Light light=fetchLight(i);
float d=iD(path.ray,light,lightSample);
bool occluded=si.hit&&d>distance(si.position,path.ray.o);
if(d!=INF&&!(occluded&&hL)){
lightSample.pdf*=light.selectionPmf;
float misWeight=aG(path.scatteringPdf,lightSample.pdf);
lightSample.emission=sampling_spectral_rgb_filter(lightSample.emission,pathChannel);
${enabled ? 'if (!causticHitOwned(path)) { ' : ''}path.li+=misWeight*path.beta*lightSample.emission;${enabled ? ' }' : ''}

path.alpha=1.0;
path.abort=true;
}
}
#endif

#ifdef USE_ENVMAP
if(!(si.hit&&hL)){
if(path.isNextRefraction){

vec4 bg=cr(path.ray.o,path.ray.d);
bg.rgb=sampling_spectral_rgb_filter(bg.rgb,pathChannel);
float cQ=path.scatteringIsDelta?1.0
:aG(path.scatteringPdf,
envMapPdf(cV(path.ray.d))*envLightSelectionPmf);
path.li+=cQ*path.beta*bg.rgb*bg.a;
path.alpha=max(path.alpha,bg.a);
path.abort=true;
return;
}
vec2 uv=cV(path.ray.d);
vec3 emission=textureLinear(envMap,uv).rgb;
float misWeight=aG(
path.scatteringPdf,
envMapPdf(uv)*envLightSelectionPmf
);
emission=sampling_spectral_rgb_filter(emission,pathChannel);
path.li+=path.beta*emission*misWeight;

#if !defined(USE_BACKGROUND)
path.alpha=1.0;
#endif
path.abort=true;
return;
}
#endif

depth++;
}

vec2 lH(float radius,float xi){
float x=0.25;
for(int iteration=0;iteration<10;iteration++){
float x2=x*x;
float x3=x2*x;
float lY=1.0-x;
float value=10.0*x2-20.0*x3+15.0*x2*x2-
4.0*x2*x3-xi;
float nN=20.0*x*lY*lY*lY;
if(abs(value)<1e-6||nN==0.0)break;
x=clamp(x-value/nN,0.0,1.0);
}
float jW=x*radius;
return vec2(
jW,
sqrt(max(radius*radius-jW*jW,0.0))
);
}

float bevelCubicPdf(float radius,float gO){
if(gO>=radius)return 0.0;
float falloff=radius-gO;
return falloff*falloff*falloff;
}

vec3 kE(SurfaceInteraction source,float radius){
vec3 geometricNormal=source.faceNormal;
if(dot(geometricNormal,source.vertexNormal)<0.0)geometricNormal=-geometricNormal;
vec3 tangent;
vec3 bitangent;
sampling_orthonormal_basis(geometricNormal,tangent,bitangent);
vec3 jg=vec3(0.0);

for(int iP=0;iP<BEVEL_SAMPLES;iP++){
vec2 rj=sample2D(CAMERA_BEVEL_BASE+uint(iP));
float cv=rj.x;
float qv=rj.y;
vec3 dd=geometricNormal;
vec3 fS=tangent;
vec3 el=bitangent;
float gv=0.5;
float iJ=0.25;
float gV=0.25;
if(cv<0.5){
cv*=2.0;
}
else if(cv<0.75){
vec3 ow=dd;
dd=fS;
fS=ow;
gv=0.25;
iJ=0.5;
cv=(cv-0.5)*4.0;
}
else{
vec3 ow=dd;
dd=el;
el=ow;
gv=0.25;
gV=0.5;
cv=(cv-0.75)*4.0;
}

vec2 hl=lH(radius,qv);
float phi=TWOPI*cv;
vec3 sL=hl.x*
(cos(phi)*fS+sin(phi)*el);
Ray ray;
initRay(
ray,
source.position+dd*hl.y+sL,
-dd
);
SurfaceInteraction hit;
intersectSceneBevel(
ray,
hit,
source.instanceIndex,
max(2.0*hl.y,EPS)
);
if(!hit.hit)continue;

float lZ=gv*abs(dot(dd,hit.faceNormal));
float oo=iJ*abs(dot(fS,hit.faceNormal));
float kU=gV*abs(dot(el,hit.faceNormal));
float weight=lZ/max(
lZ*lZ+oo*oo+
kU*kU,
1e-8
);
weight*=bevelCubicPdf(radius,distance(hit.position,source.position))/
max(bevelCubicPdf(radius,hl.x),1e-8);
jg+=weight*hit.vertexNormal;
}

if(dot(jg,jg)<=1e-12)return source.normal;
vec3 kv=normalize(jg);
vec3 result=source.normal+kv-source.vertexNormal;
return dot(result,result)>1e-12?normalize(result):source.normal;
}

vec4 cK(SurfaceInteraction si,Ray ray,OpenPbrResolvedMaterial mat,inout RayTraceAuxiliary outAux){
Path path;path.scatteringMediumEntered=false;
path.ray=ray;
path.li=vec3(0);
path.alpha=transmissiveOutputAlphaMin<1.0?0.0:1.0;
path.beta=vec3(1.0);
path.fromEye=true;${enabled ? /* glsl */ `
path.causticK=0;path.causticSingleT=false;
path.causticReceiverPrimary=false;path.causticHasReceiver=false;path.causticMneeReceiver=false;` : ''}
path.scatteringPdf=0.0;
path.scatteringIsDelta=false;
path.isNextRefraction=false;
path.abort=false;
int depth=0;
${sharePrefix ? /* glsl */ `  int spSlot=qB++;
if(spActive&&spChannel>1&&eB[spSlot].ready)return rP(spSlot,outAux);
bool isOpaque=!si.isTransparency;
bool sampleIgnored=false,spResume=false;
int spEvent=0;
if(spActive&&spChannel>1&&fD==spSlot){
int idx=0;
${prefixRestore('spSurface', surfacePrefix)}
spEvent=idx;spResume=true;qC(path);
}
int activeBounceLimit=min(BOUNCES,bounceLimit);
for(int idx= ${intelMac ? '0' : 'spEvent'};idx< ${intelMac ? 'BOUNCES' : `min(BOUNCES*3, ${MAX_PATH_EVENTS_WEBGL})`};idx++){
${intelMac ? '    if (idx < spEvent) continue;' : '    if (isOpaque && idx > activeBounceLimit) path.abort = true;'}
if(path.abort)break;
if(!spResume){
shadeSurfaceVertex(path,depth,si,mat,outAux,sampleIgnored);
if(!path.abort){
intersectScene(path.ray,si,true);
getMaterial(mat,si.materialIndex,si.uv,si.uv1,si.instanceIndex,si.vertexColor);
si.isTransparency=mat.transmissionWeight>0.001||mat.subsurfaceWeight>0.001||mat.alpha<0.999;
}
}
spResume=false;
if(!path.abort){
if(spActive&&mat.transmissionWeight>0.001&&gd(mat)){
${prefixSave('spSurface', surfacePrefix)}
fD=spSlot;qC(path);
}
qX(path,depth,si,mat,sampleIgnored);
}
}
return spFinish(spSlot,vec4(path.li,path.alpha),outAux);` : /* glsl */ `${intelMac ? bounceCodeOnIntelMac : bounceCodeOnOther}
return vec4(path.li,path.alpha);`}
}

vec4 jd(SurfaceInteraction si,Ray ray,OpenPbrResolvedMaterial mat,inout RayTraceAuxiliary outAux){
float coverage=clamp(mat.alpha,0.0,1.0);
if(!si.hit||(mat.materialType!=STANDARD&&mat.materialType!=UNLIT)||coverage>=1.0){
return cK(si,ray,mat,outAux);
}

Ray wj=ray;
wj.o=si.position+ray.d*(EPS*0.02);
SurfaceInteraction ku=si;
ku.albedoSampled=false;
intersectScene(wj,ku,false);
OpenPbrResolvedMaterial pQ;
getMaterial(pQ,ku.materialIndex,ku.uv,ku.uv1,ku.instanceIndex,ku.vertexColor);
RayTraceAuxiliary backAux=outAux;
if(ku.hit&&(pQ.materialType==STANDARD||pQ.materialType==UNLIT)){
backAux.albedo=pQ.transmissionWeight>0.5
?vec3(1.0)
:pQ.baseColor;
backAux.normal=dot(
ku.normal,
ku.position-vec3(viewInv[3])
)>0.0
?-ku.normal
:ku.normal;
ku.albedoSampled=pQ.transmissionWeight>0.5;
}
vec4 back=cK(ku,wj,pQ,backAux);
if(coverage<=0.0){
outAux=backAux;
return back;
}

SurfaceInteraction zV=si;
OpenPbrResolvedMaterial xj=mat;
xj.alpha=1.0;
RayTraceAuxiliary tw=outAux;
vec4 front=cK(zV,ray,xj,tw);
outAux.albedo=mix(backAux.albedo,tw.albedo,coverage);
vec3 aS=mix(backAux.normal,tw.normal,coverage);
outAux.normal=dot(aS,aS)>1e-12
?normalize(aS)
:vec3(0.0);
outAux.isBlank=backAux.isBlank&&tw.isBlank;
return mix(back,front,coverage);
}

vec4 integrator(Ray ray,out RayTraceAuxiliary outAux){

SurfaceInteraction si;
OpenPbrResolvedMaterial mat;

si.albedoSampled=false;
#ifdef HAS_MEDIUM
si.mediumType=0;
si.mediumExtinction=vec3(0.0);
si.mediumScattering=vec3(0.0);
si.mediumAnisotropy=0.0;
#endif

${sharePrefix ? '  if (spChannel == 1) {\n' : ''}  intersectScene(ray,si,false);
getMaterial(mat,si.materialIndex,si.uv,si.uv1,si.instanceIndex,si.vertexColor);
si.isTransparency=mat.transmissionWeight>0.001||mat.subsurfaceWeight>0.001||mat.alpha<0.999;

#ifdef HAS_BEVEL
if(bevelEnabled&&mat.bevel>0.0){
si.normal=kE(si,mat.bevel);
}
#endif

if(si.hit&&(mat.materialType==STANDARD||mat.materialType==UNLIT)){
outAux.albedo=mat.transmissionWeight>0.5?vec3(1.0):mat.baseColor;
outAux.normal=dot(si.normal,si.position-vec3(viewInv[3]))>0.0
?-si.normal
:si.normal;

si.albedoSampled=mat.transmissionWeight>0.5;
}

${sharePrefix ? /* glsl */ `    me=qK(si,mat,outAux,s0,hashedCounter,samplingBounce);
}else{
si=me.si;mat=me.mat;outAux=me.aux;
s0=me.rng;hashedCounter=me.counter;samplingBounce=me.bounce;
}
spActive= ${enabled ? 'false' : '!(mat.transmissionDispersionScale > 0.001 && mat.specularIor != 1.0)'};
pathChannel=spActive?0:spChannel;
qB=0;
` : ''}  if(mat.transmissionDispersionScale>0.001){
mat.specularIor=sampling_cauchy_ior(
pathWavelength,
mat.specularIor,
mat.transmissionDispersionScale,
mat.dispersionAbbeNumber
);
}
return jd(si,ray,mat,outAux);
}

void ${sharePrefix ? 'traceSpectralWavelength' : 'main'}(${sharePrefix ? 'int channel' : ''}){

${fragments?.debugInit ?? ''}  sS();
fB(v_Texcoord*viewportSize,int(uint(sampleCount)^cD(uint(sequenceSeed))));

${sharePrefix ? '  spChannel = channel;\n' : ''}  pathWavelength=0.0;
pathChannel=0;
if(spectralChannel>0){
float aE=sample1D(CAMERA_WAVELENGTH);
if(dispersionWavelengths==1){
rq=min(int(aE*3.0),2)+1;
rr=cf(rq-1,fract(aE*3.0));
}else{
pathChannel= ${sharePrefix ? 'spChannel' : 'spectralChannel'};
pathWavelength=cf(${sharePrefix ? 'spChannel' : 'spectralChannel'} -1,aE);
}
}

Ray cam=pw();

RayTraceAuxiliary outAux;
outAux.albedo=vec3(0.0);
outAux.normal=vec3(0.0);
outAux.isBlank=false;
outAux.isShadowCatcher=false;

vec4 liAndAlpha=integrator(cam,outAux);

#ifdef CLAMPING
float clamping=float(CLAMPING);
liAndAlpha.rgb=clamp(liAndAlpha.rgb,-clamping,clamping);
#endif

if(pathWavelength>0.0){

liAndAlpha.rgb*=3.0;
if(dispersionWavelengths!=1){

liAndAlpha.a/=3.0;
}
}
if(!(liAndAlpha.x<INF&&liAndAlpha.x>-EPS)){
liAndAlpha=vec4(0,0,0,1);
}

out_color= ${research?.debugOutput || 'liAndAlpha'};
out_albedo=vec4(outAux.albedo,outAux.isBlank?0.0:1.0);
out_normal=vec4(outAux.normal,1.0);

float jZ=dot(liAndAlpha.rgb,vec3(0.2126,0.7152,0.0722));
out_moments=outAux.isShadowCatcher
?vec4(0.0)
:vec4(jZ,jZ*jZ,1.0,0.0);

}${sharePrefix ? /* glsl */ `
void main(){
eB[0].ready=false;eB[1].ready=false;
vec4 color=vec4(0.0),albedo=vec4(0.0),normal=vec4(0.0),moments=vec4(0.0);

for(int channel=1;channel<=dispersionWavelengths;channel++){
traceSpectralWavelength(channel);
color+=out_color;albedo+=out_albedo;normal+=out_normal;moments+=out_moments;
}
out_color=color;out_albedo=albedo;out_normal=normal;out_moments=moments;
}
` : ''}`
    });
}
