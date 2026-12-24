import { materialCall, materialQuery } from './materialShaderHooks.js';
import { spectralPrefixWgsl, prefixCheckpoint, prefixSave, prefixRestore, prefixRandomBindings } from './chunks/spectralPrefix.wgsl.js';
import { photonQuerySource } from './photonMap.compute.js';
import backgroundWgsl from './chunks/background.wgsl.js';
import { researchTransport } from '../researchTransport.js';
import { causticPartitionWGSL } from './chunks/caustics.wgsl.js';
import { MAX_PATH_EVENTS_WEBGL } from '../pathLimits.js';
import shadowCatcherAccumulationWGSL from './chunks/shadowCatcherAccumulation.wgsl.js';
import reflectanceWGSL from './aovReflectance.wgsl.js';
import { createAovTraceWgsl } from './aovTrace.wgsl.js';
import { createAovTraceDisplayWgsl } from './aovTraceDisplay.wgsl.js';
import { createDepthQueryWgsl } from './depthQuery.wgsl.js';
// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
import commonWgsl from './chunks/common.wgsl.js';
import { WGPU_SCENE_FEATURE_BITS } from '../WGPUSceneFeatures.js';
import { ALL_MATERIAL_SHADER_CAPABILITIES, MATERIAL_SHADER_CAPABILITIES } from '../shaderCapabilities.js';
import rayTraceCoreWgsl from './chunks/rayTraceCore.wgsl.js';
import { createMaterialBufferWgsl } from './chunks/materialBuffer.wgsl.js';
import createIntersectionWgsl from './chunks/intersect.wgsl.js';
import randomWgsl from './chunks/random.wgsl.js';
import randWgsl from './chunks/rand.wgsl.js';
import { createSampleMaterialWgsl } from './chunks/sampleMaterial.wgsl.js';
import { createSampleLightWgsl } from './chunks/sampleLight.wgsl.js';
import { createOpenPbrBsdfWgsl } from './chunks/openPbrBsdf.wgsl.js';
import samplingWgsl from './chunks/sampling.wgsl.js';
import { spectrumWgsl } from '../spectrum.js';
import { createQueryPointsWgsl, pendingSceneQueryRef } from './chunks/queryPoints.wgsl.js';
import { createSampleShadowCatcherWgsl, SHADOW_CATCHER_LIGHT_SAMPLES } from './chunks/sampleShadowCatcher.wgsl.js';
import envMapWgsl from './chunks/envMap.wgsl.js';
import uvProjectionWgsl from './chunks/uvProjection.wgsl.js';
export const WORKGROUP_SIZE = 8;
/** Generates the WebGPU megakernel path tracing compute shader. */
export default function rayTraceCompute(options, sceneIntersections = '', pathDiagnostic = false, inputHooks) {
    const materialHooks = options.materialHooks ?? {};
    const sharedGraph = materialHooks.graph?.precomputed !== undefined;
    const maxPathEvents = options.maxPathEvents ?? MAX_PATH_EVENTS_WEBGL;
    const research = researchTransport()?.compute(options);
    const enabled = research?.enabled ?? false;
    const partitionDepth = research?.maxDepth ?? 20;
    const debugGroup = research?.debugGroup ?? options.debugGroup ?? -1;
    let { compactVertices = false, hasDisplacement, workgroupSize = WORKGROUP_SIZE, lightTracing = false, photonMapping = false, photonMaxDepth = 20, hasAnisotropyDirections = false, hasCoatNormals = false, hasAlpha = true, hasSceneAlpha = true, blasLayoutMask = 1, spectral, sceneCapabilities, dynamicEnvironment = false, materialCapabilities = ALL_MATERIAL_SHADER_CAPABILITIES, lightCapabilities } = options;
    const queryPoints = !!options.unifiedEditingQueries && spectral === false && !hasAlpha && blasLayoutMask === 1 &&
        compactVertices && sharedGraph && !!materialHooks.graph?.opacity && !enabled && !lightTracing && !photonMapping;
    const earlyScattering = queryPoints && (options.samplingPattern === 0 || options.samplingPattern === 1);
    const pendingQuery = pendingSceneQueryRef(earlyScattering);
    // A vertex runs its camera query and then each visibility query in one of
    // eight stages (twice the runtime loop guard of four): one NEE ray, or the
    // primary catcher's light samples. A query left pending would drop shading.
    if (queryPoints && 1 + Math.max(1, SHADOW_CATCHER_LIGHT_SAMPLES) > 8) {
        throw new Error('Unified editing queries: catcher light samples exceed the query stages');
    }
    hasAnisotropyDirections ||= hasCoatNormals;
    const deterministicPrimaryAlpha = hasAlpha;
    const hasShadowCatcher = sceneCapabilities === undefined || (sceneCapabilities & WGPU_SCENE_FEATURE_BITS.HAS_SHADOW_CATCHER) !== 0;
    // MNEE can refract a wavelength-dependent connection at an ordinary receiver,
    // before the camera path reaches any Cauchy boundary. Preserve its independent
    // wavelength paths until a connection-solver checkpoint is available.
    const sharePrefix = options.shareSpectralPrefix ?? false;
    const surfacePrefix = {
        path: ['Path', 'path'], si: ['SurfaceInteraction', '*si'], ma: ['OpenPbrResolvedMaterial', '*ma'],
        aux: ['RayTraceAuxiliary', '*outAux'], depth: ['i32', 'depth'], event: ['i32', 'event'],
        ignored: ['bool', 'sampleIgnored'], opaque: ['bool', 'isNotTransparent'], ...prefixRandomBindings
    };
    const flatPrefix = {
        ...surfacePrefix, si: ['SurfaceInteraction', 'si'], ma: ['OpenPbrResolvedMaterial', 'ma'],
        aux: ['RayTraceAuxiliary', 'wavelengthAux']
    };
    // Query loops retain one live vertex in a function array. The uniform index
    // is zero for the guard value of four; its second slot keeps the value
    // addressable across traversal and shading instead of expanding every field
    // into loop-carried PHIs. Direct templates use their original locals.
    const primaryVariablesFor = (interaction = 'si', storage = 'var si: SurfaceInteraction;', materialStorage = 'var ma: OpenPbrResolvedMaterial;') => /* wgsl */ `
${storage}
${materialStorage}
${interaction}.albedoSampled=false;
${interaction}.mediumType=0;
${interaction}.mediumExtinction=vec3f(0.0);
${interaction}.mediumScattering=vec3f(0.0);
${interaction}.mediumAnisotropy=0.0;
${interaction}.barycentrics=vec2f(0.0);

`;
    const primaryVariables = primaryVariablesFor();
    const primaryInput = (interaction) => !inputHooks?.primarySurface ? '' : interaction === 'si' ? inputHooks.primarySurface : `
{var si= ${interaction};\n${inputHooks.primarySurface}
${interaction} =si;}
`;
    const primaryGuidesFor = (interaction = 'si', material = 'ma', guidePath = 'path', pathStorage = 'var path: Path;') => /* wgsl */ `${primaryInput(interaction)}  if(${hasShadowCatcher ? /* wgsl */ `${interaction}.hit&& ${material}.materialType==SHADOW_CATCHER` : /* wgsl */ `false`}){
(*outAux).isShadowCatcher=true;

(*outAux).albedo=vec3f(1.0);
(*outAux).normal=select(${interaction}.normal,-${interaction}.normal,dot(${interaction}.normal,ray.d)>0.0);
${pathStorage}
${guidePath}.ray=ray;
${guidePath}.fromEye=true;
(*outAux).shadowCounts=sampleShadowCatcher(${interaction},0,&${guidePath}${queryPoints ? ', queryStage != 0u' : ''});
${queryPoints ? `    if(${pendingQuery}.pending){continue;}
` : ''}    

return vec4f(1.0);
}
else{
if(HAS_BEVEL&&rtUniform.bevel!=0){
if(${material}.bevel>0.0){
${interaction}.normal=kE(${interaction}, ${material}.bevel);
}
}

if(${interaction}.hit&&(${material}.materialType==STANDARD|| ${material}.materialType==UNLIT)){
(*outAux).albedo=select(${material}.baseColor,vec3f(1.0), ${material}.transmissionWeight>0.5);
(*outAux).normal=select(
${interaction}.normal,
-${interaction}.normal,
dot(${interaction}.normal, ${interaction}.position-cameraUniform.viewInv[3].xyz)>0.0
);

${interaction}.albedoSampled= ${material}.transmissionWeight>0.5;
}

(*outAux).isShadowCatcher=false;

}
`;
    const primaryGuides = primaryGuidesFor();
    const mainSi = queryPoints ? 'querySurfaces[(rtUniform.loopUnrollGuard - 4u) & 1u]' : 'si';
    // Keep instrumentation's scalar local names; ordinary structured queries
    // keep their material/path addressable across traversal and shading.
    const indexedValues = earlyScattering && !inputHooks?.primarySurface;
    const mainMaterial = indexedValues ? 'queryMaterials[(rtUniform.loopUnrollGuard - 4u) & 1u]' : 'ma';
    const mainPath = indexedValues ? 'queryPaths[(rtUniform.loopUnrollGuard - 4u) & 1u]' : 'path';
    const materialDeclaration = indexedValues ? 'var queryMaterials: array<OpenPbrResolvedMaterial, 2>;' : 'var ma: OpenPbrResolvedMaterial;';
    const pathDeclaration = indexedValues ? 'var queryPaths: array<Path, 2>;' : 'var path: Path;';
    const source = /* wgsl */ `
${commonWgsl}

${rayTraceCoreWgsl({ materialHooks, independentTextures: options.independentTextures, compactVertices, runtimeVertexLayout: options.runtimeVertexLayout, cameraProjectionInverse: options.cameraProjectionInverse, analyticLightStorage: options.analyticLightStorage, hasSceneAlpha, hasAnisotropyDirections, hasCoatNormals, lightCapabilities, caustics: enabled || lightTracing || photonMapping })}

${uvProjectionWgsl}

${createMaterialBufferWgsl({ materialHooks, independentTextures: options.independentTextures, hasSceneAlpha, hasAnisotropyDirections, hasCoatNormals,
        caustics: enabled || lightTracing || photonMapping,
        hasTransmission: (materialCapabilities & MATERIAL_SHADER_CAPABILITIES.transmission) !== 0,
        hasMetalness: (materialCapabilities & MATERIAL_SHADER_CAPABILITIES.metal) !== 0 })}

${createIntersectionWgsl({ materialHooks, compactVertices, perInstanceBounds: options.perInstanceBounds, hasDisplacement, blasLayoutMask, hasAnisotropyDirections, hasCoatNormals, sceneIntersections, queryPoints })}
${randWgsl}
${randomWgsl}
${envMapWgsl}

${samplingWgsl}
${spectrumWgsl}
${createOpenPbrBsdfWgsl(hasAnisotropyDirections, hasCoatNormals, materialHooks)}
${createSampleLightWgsl(options.emissiveInstanceIndices, !!materialHooks.graph?.emission, materialHooks.graph?.precomputed !== undefined)}${inputHooks?.declarations ?? ''}

var<private>bounceIndex:u32=0u;

fn neeCandidateCount()->u32{
return u32(max(rtUniform.directLightCandidates,1));
}

fn rB(salt:u32)->f32{

if(SAMPLING_PATTERN==2){_=rand();}
let kW=aJ.x+aJ.y*u32(rtUniform.outputSize.x);
let key=am(am(kW,aC),rtUniform.sequenceSeed);
let dimension=am(samplingBounce,salt)^0xa511e9b3u;
return f32(cD(key^dimension)>>8u)*(1.0/16777216.0);
}

fn wC(lightPdf:f32,scatteringPdf:f32)->f32{
let candidateCount=neeCandidateCount();
if(candidateCount<=1u){
return aG(lightPdf,scatteringPdf);
}
let weightedLightPdf=f32(candidateCount)*lightPdf;
return weightedLightPdf/
max(weightedLightPdf+scatteringPdf,1e-20);
}

fn gk(scatteringPdf:f32,lightPdf:f32)->f32{
let candidateCount=neeCandidateCount();
if(candidateCount<=1u){
return aG(scatteringPdf,lightPdf);
}
let weightedLightPdf=f32(candidateCount)*lightPdf;
return scatteringPdf/
max(scatteringPdf+weightedLightPdf,1e-20);
}

${enabled || lightTracing || photonMapping ? causticPartitionWGSL(enabled, lightTracing, photonMapping, partitionDepth, debugGroup >= 30, photonMaxDepth) : ''}${research?.declarations ?? ''}${photonMapping ? `const CAUSTIC_LIGHT_TRACING=${lightTracing};
const CAUSTIC_MNEE=${enabled};
const CAUSTIC_MNEE_MAX_DEPTH=${partitionDepth}u;
const CAUSTIC_PHOTON_MAX_DEPTH=${photonMaxDepth}u;
` + photonQuerySource(debugGroup, !lightTracing && (options.photonDirectSubset ?? true)) : ''}${createSampleMaterialWgsl(hasAnisotropyDirections, hasCoatNormals, enabled || lightTracing || photonMapping, research?.contribution, photonMapping, options.channelIndependentRis, materialHooks.graph?.precomputed !== undefined, queryPoints, earlyScattering)}
${createSampleShadowCatcherWgsl(queryPoints, earlyScattering)}
${queryPoints ? createQueryPointsWgsl(earlyScattering) + '\n' : ''}

@group(3)@binding(0)var<storage,read_write>outColor:array<vec4f>;
@group(3)@binding(1)var<storage,read_write>outNormal:array<vec4f>;
@group(3)@binding(2)var<storage,read_write>outAlbedo:array<vec4f>;

${shadowCatcherAccumulationWGSL}
@group(3)@binding(3)var<storage,read_write>outShadowCatcher:array<ShadowCatcherAccumulation>;

fn ij(
gw:u32,
radiance:vec3f,
normal:vec3f
){
if(rtUniform.varianceMoments!=0){
let value=dot(radiance,luminance);
outNormal[gw]+=vec4f(value*value,0.0,0.0,1.0);
}
else{
outNormal[gw]+=vec4f(normal,1.0);
}
}

fn jw(gw:u32,value:f32){
outShadowCatcher[gw].moments+=vec4f(value,value*value,0.0,0.0);
}

struct RayTraceAuxiliary{

albedo:vec3f,
isShadowCatcher:bool,
normal:vec3f,
isBlank:bool,

shadowCounts:vec2f,
}

${backgroundWgsl}fn cU(ray:Ray,channel:i32)->vec4f{
let bg=fJ(ray);
if(SPECTRAL){
return vec4f(sampling_spectral_rgb_filter(bg.rgb,channel),bg.a);
}
return bg;
}

fn mH(uv:vec2f,path:ptr<function,Path>,depth:ptr<function,i32>,si:ptr<function,SurfaceInteraction>,ma:ptr<function,OpenPbrResolvedMaterial>,outAux:ptr<function,RayTraceAuxiliary>,sampleIgnoredOut:ptr<function,bool>${queryPoints ? ', resume: bool' : ''}){
${queryPoints ? `  let matType=(*ma).materialType;
var shadeMaterial=false;if(!resume){
` : ''}  *sampleIgnoredOut=false;
samplingBounce=u32(max(*depth,0));
${queryPoints ? '' : '  let matType = (*ma).materialType;'}
let isShadowCatcher= ${hasShadowCatcher ? /* wgsl */ `matType==SHADOW_CATCHER` : /* wgsl */ `false`};
if(isShadowCatcher){
if((*path).fromEye){
(*si).hit=false;
}
else{

if(USE_ENVMAP){
if((*path).isNextRefraction){

let bg=cU(
(*path).ray,
(*si).spectralChannel
);
let cQ=select(gk((*path).scatteringPdf,
envMapPdf(cV((*path).ray.d))*rtUniform.envLightPmf),
1.0,(*path).scatteringIsDelta);
(*path).li+=cQ*(*path).beta*bg.rgb*bg.a;
(*path).alpha=max((*path).alpha,bg.a);
}
else{
let xh=cV((*path).ray.d);
var emission=textureLinear(envMap,xh).rgb;
if(SPECTRAL){
emission=sampling_spectral_rgb_filter(emission,(*si).spectralChannel);
}
(*path).li+=(*path).beta*emission*
gk((*path).scatteringPdf,envMapPdf(xh));
}
}
else{
let bg=cU(
(*path).ray,
(*si).spectralChannel
);
(*path).li+=(*path).beta*bg.rgb*bg.a;
}
(*path).abort=true;
return;
}
}
if(!(*si).hit){

let bg=cU(
(*path).ray,
(*si).spectralChannel
);
if((*path).fromEye){

(*path).li=(*path).beta*bg.rgb*bg.a;
(*path).alpha=bg.a;

(*outAux).isBlank=bg.a<0.001||
(USE_BACKGROUND&&!USE_BACKGROUND_MAP);
}
else{
let cam=cW(uv);
let oy=dot(cam.d,(*path).ray.d)>0.0;
if(rtUniform.transmissiveOutputAlphaMin<1.0){
if(oy){
(*path).alpha=max((*path).alpha,bg.a);
}else{
(*path).alpha=1.0;
}
}
if(!USE_ENVMAP){

if(oy){

(*path).li+=(*path).beta*
gk((*path).scatteringPdf,1.0)*bg.rgb;
}
}
}
(*path).abort=true;
return;
}

if((matType==STANDARD||matType==UNLIT)){
let alpha=clamp((*ma).alpha,0.0,1.0);

if(alpha<1.0){

if(alpha<=0.0||cm(3u)>alpha){
(*sampleIgnoredOut)=true;
}
}
if(!(*sampleIgnoredOut)&&rtUniform.transmissiveOutputAlphaMin<1.0){

let outputAlpha=max(1.0-(*ma).transmissionWeight,1.0-pow(1.0-rtUniform.transmissiveOutputAlphaMin,f32(*depth)));
(*path).alpha=max(outputAlpha,(*path).alpha);
}
if(!(*sampleIgnoredOut)){
bounceIndex=u32(max(*depth,0));
${queryPoints ? '      shadeMaterial = true;' : '      SampleMaterial(si, ma, path);'}
}
else{

(*path).ray.o=(*si).position+(*path).ray.d*EPS;
}
}

${queryPoints ? /* wgsl */ `  }
if(resume||shadeMaterial){
SampleMaterial(si,ma,path,resume);
if(${pendingQuery}.pending){return;}
}
` : ''}  if(!(*si).albedoSampled&&!(*sampleIgnoredOut)){

if((matType==STANDARD||matType==UNLIT)){
if(!((*ma).transmissionWeight>0.5||
((*ma).specularRoughness<=0.02&&(*ma).baseMetalness>0.98))){
(*outAux).albedo=(*ma).baseColor;
(*outAux).normal=select(
(*si).normal,
-(*si).normal,
dot(
(*si).normal,
(*si).position-cameraUniform.viewInv[3].xyz
)>0.0
);
(*si).albedoSampled=true;
}

if(*depth>4){
(*si).albedoSampled=true;
}
}
}

if(USE_RR){
if(*depth>=select(2,RR_MAX,(*path).scatteringMediumEntered)&&!(*sampleIgnoredOut)){
let qx=(*path).beta;

let qm=max(max(qx.x,qx.y),qx.z);
let q:f32=max(0.0,1.0-qm);
if(sample1D(aZ(RUSSIAN_ROULETTE))<q){

(*path).alpha=1.0;
(*path).abort=true;
}
else{
(*path).beta/=1.0-q;
}
}
}
if((*path).abort){
return;
}

}

fn gN(path:ptr<function,Path>,depth:ptr<function,i32>,si:ptr<function,SurfaceInteraction>,ma:ptr<function,OpenPbrResolvedMaterial>,sampleIgnored:bool){
if(SPECTRAL){

if((*ma).transmissionWeight>0.001){
(*ma).specularIor=sampling_cauchy_ior(
(*si).wavelength,
(*ma).specularIor,
(*ma).transmissionDispersionScale,
(*ma).dispersionAbbeNumber
);
}
}

if(sampleIgnored){
return;
}

var lightSample:LightSampleRec;
let hL=cm(3u)<(*ma).alpha;
for(var i=0;i<rtUniform.lightsCount;i++){

let light:Light=analyticLights[i];
let d=iD((*path).ray,light,&lightSample);
lightSample.pdf*=light.selectionPmf;
let occluded=(*si).hit&&d>distance((*si).position,(*path).ray.o);
if(d!=INF&&!(occluded&&hL)){
let misWeight=gk((*path).scatteringPdf,lightSample.pdf);
if(SPECTRAL){
lightSample.emission=sampling_spectral_rgb_filter(lightSample.emission,(*si).spectralChannel);
}
${enabled || lightTracing || photonMapping ? 'if (!causticHitOwned(*path, true, true)) { causticHotRecord(*path,misWeight*lightSample.emission,2u); ' : ''}(*path).li+=misWeight*(*path).beta*lightSample.emission;${enabled || lightTracing || photonMapping ? ' }' : ''}
(*path).alpha=1.0;
(*path).abort=true;
}
}

if(USE_ENVMAP){
if(!((*si).hit&&hL)){${lightTracing || photonMapping ? /* wgsl */ `
if(causticHitOwned(*path,false,true)){(*path).abort=true;return;}` : ''}
if((*path).isNextRefraction){

let bg=cU(
(*path).ray,
(*si).spectralChannel
);
let cQ=select(gk((*path).scatteringPdf,
envMapPdf(cV((*path).ray.d))*rtUniform.envLightPmf),
1.0,(*path).scatteringIsDelta);
(*path).li+=cQ*(*path).beta*bg.rgb*bg.a;
(*path).alpha=max((*path).alpha,bg.a);
(*path).abort=true;
return;
}
let _uv=cV((*path).ray.d);
var emission=textureLinear(envMap,_uv).rgb;
let misWeight=gk(
(*path).scatteringPdf,
envMapPdf(_uv)*rtUniform.envLightPmf
);
if(SPECTRAL){
emission=sampling_spectral_rgb_filter(emission,(*si).spectralChannel);
}

if(!USE_BACKGROUND){
(*path).alpha=1.0;
}
(*path).li+=(*path).beta*emission*misWeight;
(*path).abort=true;
}
}

*depth=*depth+1;
}

${options.cameraProjectionInverse ? /* wgsl */ `
fn cW(coord:vec2f)->Ray{

let origin=cameraUniform.projectionInv*vec4f(coord*2.0-1.0,-1.0,1.0);
let center=cameraUniform.projectionInv*vec4f(coord*2.0-1.0,1.0,1.0);
let direction=center.xyz*origin.w-origin.xyz*center.w;
var cam:Ray;
initRay(&cam,(cameraUniform.viewInv*vec4f(origin.xyz/origin.w,1.0)).xyz,
normalize((cameraUniform.viewInv*vec4f(direction,0.0)).xyz));
return cam;
}
` : /* wgsl */ `fn cW(coord:vec2f)->Ray{
let origin=cameraUniform.viewProjectionInv*vec4f(coord*2.0-1.0,-1.0,1.0);
let center=cameraUniform.viewProjectionInv*vec4f(coord*2.0-1.0,1.0,1.0);
var cam:Ray;
initRay(&cam,origin.xyz/origin.w,normalize(center.xyz*origin.w-origin.xyz*center.w));

return cam;
}`}

fn lH(radius:f32,xi:f32)->vec2f{
var x=0.25;
for(var iteration=0;iteration<10;iteration++){
let x2=x*x;
let x3=x2*x;
let lY=1.0-x;
let value=10.0*x2-20.0*x3+15.0*x2*x2-
4.0*x2*x3-xi;
let nN=20.0*x*lY*lY*lY;
if(abs(value)<1e-6||nN==0.0){break;}
x=clamp(x-value/nN,0.0,1.0);
}
let jW=x*radius;
return vec2f(jW,sqrt(max(radius*radius-jW*jW,0.0)));
}

fn bevelCubicPdf(radius:f32,gO:f32)->f32{
if(gO>=radius){return 0.0;}
let falloff=radius-gO;
return falloff*falloff*falloff;
}

fn kE(source:SurfaceInteraction,radius:f32)->vec3f{
var geometricNormal=source.faceNormal;
if(dot(geometricNormal,source.vertexNormal)<0.0){
geometricNormal=-geometricNormal;
}
var tangent:vec3f;
var bitangent:vec3f;
sampling_orthonormal_basis(geometricNormal,&tangent,&bitangent);
var jg=vec3f(0.0);

for(var iP=0;iP<BEVEL_SAMPLES;iP++){
let rj=sample2D(CAMERA_BEVEL_BASE+u32(iP));
var cv=rj.x;
let qv=rj.y;
var dd=geometricNormal;
var fS=tangent;
var el=bitangent;
var gv=0.5;
var iJ=0.25;
var gV=0.25;
if(cv<0.5){
cv*=2.0;
}
else if(cv<0.75){
let ow=dd;
dd=fS;
fS=ow;
gv=0.25;
iJ=0.5;
cv=(cv-0.5)*4.0;
}
else{
let ow=dd;
dd=el;
el=ow;
gv=0.25;
gV=0.5;
cv=(cv-0.75)*4.0;
}

let hl=lH(radius,qv);
let phi=TWOPI*cv;
let sL=hl.x*
(cos(phi)*fS+sin(phi)*el);
var ray:Ray;
initRay(
&ray,
source.position+dd*hl.y+sL,
-dd
);
var hit:SurfaceInteraction;
intersectSceneBevel(
ray,
&hit,
source.instanceIndex,
max(2.0*hl.y,EPS)
);
if(!hit.hit){continue;}

let lZ=gv*abs(dot(dd,hit.faceNormal));
let oo=iJ*abs(dot(fS,hit.faceNormal));
let kU=gV*abs(dot(el,hit.faceNormal));
var weight=lZ/max(
lZ*lZ+oo*oo+
kU*kU,
1e-8
);
weight*=bevelCubicPdf(radius,distance(hit.position,source.position))/
max(bevelCubicPdf(radius,hl.x),1e-8);
jg+=weight*hit.vertexNormal;
}

if(dot(jg,jg)<=1e-12){return source.normal;}
let kv=normalize(jg);
let result=source.normal+kv-source.vertexNormal;
if(dot(result,result)>1e-12){return normalize(result);}
return source.normal;
}

${sharePrefix ? spectralPrefixWgsl(!enabled) + prefixCheckpoint('spSurface', surfacePrefix) + prefixCheckpoint('spFlat', flatPrefix) : ''}fn cK(uv:vec2f,si:ptr<function,SurfaceInteraction>,ray:Ray,ma:ptr<function,OpenPbrResolvedMaterial>,outAux:ptr<function,RayTraceAuxiliary>,initialQuery:bool)->vec4f{
var path:Path;
path.ray=ray;
path.li=vec3f(0.0);
path.alpha=select(1.0,0.0,rtUniform.transmissiveOutputAlphaMin<1.0);
path.beta=vec3f(1.0);
path.fromEye=true;
path.scatteringPdf=0.0;
path.scatteringIsDelta=false;
path.isNextRefraction=false;
path.abort=false;

let bounceLimit=max(rtUniform.bounces,0);
let eventLimit=min(bounceLimit*3, ${maxPathEvents});
var depth=0;
var sampleIgnored=false;
var isNotTransparent=false;
${sharePrefix ? /* wgsl */ `  let spSlot=qB;qB++;
if(spActive&&spChannel>1&&eB[spSlot].ready){return rP(spSlot,outAux);}
var spEvent=0;var spResume=false;
if(spActive&&spChannel>1&&fD==spSlot){
var event=0;
${prefixRestore('spSurface', surfacePrefix)}
spEvent=event;spResume=true;qC(&path,si);
}else if(se){(*si).spectralChannel=select(spChannel,0,spActive);(*si).wavelength=ll;}
` : ''}  

for(var event= ${sharePrefix ? 'spEvent' : '0'};event<=eventLimit;event++){
${sharedGraph ? materialQuery(sharePrefix ? '!spResume && ((event != 0) | initialQuery)' : '(event != 0) | initialQuery', 'intersectScene(path.ray, si, depth, event != 0, path.isNextRefraction);', 'ma', '(*si)', 'select(u32(depth), u32(depth + 1), (event != 0) & !sampleIgnored)', materialHooks, '(*si).hit & (event < eventLimit)') : `if(${sharePrefix ? '!spResume && ((event != 0) | initialQuery)' : '(event != 0) | initialQuery'}){
intersectScene(path.ray,si,depth,event!=0,path.isNextRefraction);
${materialCall('ma', '(*si)', materialHooks)}
}`}
if(event==0){
if(initialQuery&(*si).hit&((*ma).materialType==STANDARD)){
(*outAux).albedo=select((*ma).baseColor,vec3f(1.0),(*ma).transmissionWeight>0.5);
(*outAux).normal=select((*si).normal,-(*si).normal,
dot((*si).normal,(*si).position-cameraUniform.viewInv[3].xyz)>0.0);
(*si).albedoSampled=(*ma).transmissionWeight>0.5;
}
isNotTransparent=((*ma).transmissionWeight<0.001)&((*ma).subsurfaceWeight<0.001)&((*ma).alpha>0.99);
}else{${sharePrefix ? /* wgsl */ `
if(spActive&&(*ma).transmissionWeight>0.001&&gd(*ma)){
${prefixSave('spSurface', surfacePrefix)}
fD=spSlot;qC(&path,si);
}` : ''}
gN(&path,&depth,si,ma,sampleIgnored);
}
${sharePrefix ? '    spResume = false;\n' : ''}    if(isNotTransparent&(event>bounceLimit)){path.abort=true;}
if(path.abort|(event>=eventLimit)){break;}
mH(uv,&path,&depth,si,ma,outAux,&sampleIgnored${queryPoints ? ', false' : ''});
if(path.abort){break;}
}

return ${sharePrefix ? 'spFinish(spSlot, vec4f(path.li, path.alpha), *outAux)' : 'vec4f(path.li, path.alpha)'};
}

fn jd(uv:vec2f,si:ptr<function,SurfaceInteraction>,ray:Ray,ma:ptr<function,OpenPbrResolvedMaterial>,outAux:ptr<function,RayTraceAuxiliary>)->vec4f{
${deterministicPrimaryAlpha ? /* wgsl */ `let coverage=clamp((*ma).alpha,0.0,1.0);

let split=(*si).hit&(((*ma).materialType==STANDARD)|((*ma).materialType==UNLIT))&(coverage<1.0);
var tQ=ray;
var uS=*si;
var uR=*ma;
var iZ=*outAux;
if(split){
tQ.o=(*si).position+ray.d*(EPS*0.02);
uS.albedoSampled=false;
}
var back:vec4f;
var backAux:RayTraceAuxiliary;

let wY=select(1u,rtUniform.loopUnrollGuard>>1u,split&(coverage>0.0));
for(var wl=0u;wl<wY;wl++){
let result=cK(uv,&uS,tQ,&uR,&iZ,split&(wl==0u));
if(!split|(coverage<=0.0)){*outAux=iZ;return result;}
if(wl==0u){
back=result;backAux=iZ;
uS=*si;uR=*ma;uR.alpha=1.0;
tQ=ray;iZ=*outAux;
}else{
(*outAux).albedo=mix(backAux.albedo,iZ.albedo,coverage);
let aS=mix(backAux.normal,iZ.normal,coverage);
(*outAux).normal=select(vec3f(0.0),normalize(aS),dot(aS,aS)>1e-12);
(*outAux).isBlank=backAux.isBlank&iZ.isBlank;
(*outAux).isShadowCatcher=backAux.isShadowCatcher&iZ.isShadowCatcher;
(*outAux).shadowCounts=mix(backAux.shadowCounts,iZ.shadowCounts,coverage);
return mix(back,result,coverage);
}
}
return vec4f(0.0);` : /* wgsl */ `return cK(uv,si,ray,ma,outAux,false);`}
}

${spectral === false && deterministicPrimaryAlpha ? /* wgsl */ `fn integrator(uv:vec2f,ray:Ray,outAux:ptr<function,RayTraceAuxiliary>)->vec4f{
${primaryVariables}
var primarySi:SurfaceInteraction;
var primaryMa:OpenPbrResolvedMaterial;
var vK:RayTraceAuxiliary;
var primaryReady=false;
var query=true;
var split=false;
var coverage=1.0;
var front=false;
var back:vec4f;
var backAux:RayTraceAuxiliary;
var path:Path;path.ray=ray;
path.alpha=select(1.0,0.0,rtUniform.transmissiveOutputAlphaMin<1.0);
path.beta=vec3f(1.0);path.fromEye=true;
let bounceLimit=max(rtUniform.bounces,0);
let eventLimit=min(bounceLimit*3, ${maxPathEvents});
var event=0;var depth=0;var sampleIgnored=false;
var isNotTransparent=false;

for(var step=0;step<(${maxPathEvents} +1)*2+2;step++){
${sharedGraph ? materialQuery('query', 'intersectScene(path.ray, &si, depth, event != 0, path.isNextRefraction);', '&ma', 'si', 'select(u32(depth), u32(depth + 1), (event != 0) & !sampleIgnored)', materialHooks, 'si.hit & (event < eventLimit)') : `if(query){
intersectScene(path.ray,&si,depth,event!=0,path.isNextRefraction);
${materialCall('&ma', 'si', materialHooks)}
}`}
query=true;
if(!primaryReady){
${primaryGuides}
primarySi=si;primaryMa=ma;vK=*outAux;
primaryReady=true;
coverage=clamp(ma.alpha,0.0,1.0);
split=si.hit&((ma.materialType==STANDARD)|(ma.materialType==UNLIT))&(coverage<1.0);
if(split){
path.ray.o=si.position+ray.d*(EPS*0.02);
si.albedoSampled=false;
continue;
}
}else if((event==0)&!front&split){
if(si.hit&(ma.materialType==STANDARD)){
(*outAux).albedo=select(ma.baseColor,vec3f(1.0),ma.transmissionWeight>0.5);
(*outAux).normal=select(si.normal,-si.normal,
dot(si.normal,si.position-cameraUniform.viewInv[3].xyz)>0.0);
si.albedoSampled=ma.transmissionWeight>0.5;
}
}
if(event==0){
isNotTransparent=(ma.transmissionWeight<0.001)&(ma.subsurfaceWeight<0.001)&(ma.alpha>0.99);
}else{
gN(&path,&depth,&si,&ma,sampleIgnored);
}
if(isNotTransparent&(event>bounceLimit)){path.abort=true;}
if(!path.abort&(event<eventLimit)){
mH(uv,&path,&depth,&si,&ma,outAux,&sampleIgnored${queryPoints ? ', false' : ''});
}
if(path.abort|(event>=eventLimit)){
let result=vec4f(path.li,path.alpha);
if(!split|(coverage<=0.0)){return result;}
if(front){
(*outAux).albedo=mix(backAux.albedo,(*outAux).albedo,coverage);
let aS=mix(backAux.normal,(*outAux).normal,coverage);
(*outAux).normal=select(vec3f(0.0),normalize(aS),dot(aS,aS)>1e-12);
(*outAux).isBlank=backAux.isBlank&(*outAux).isBlank;
(*outAux).isShadowCatcher=backAux.isShadowCatcher&(*outAux).isShadowCatcher;
(*outAux).shadowCounts=mix(backAux.shadowCounts,(*outAux).shadowCounts,coverage);
return mix(back,result,coverage);
}
back=result;backAux=*outAux;
front=true;query=false;event=0;depth=0;sampleIgnored=false;
si=primarySi;ma=primaryMa;ma.alpha=1.0;*outAux=vK;
path=Path();path.ray=ray;path.beta=vec3f(1.0);path.fromEye=true;
path.alpha=select(1.0,0.0,rtUniform.transmissiveOutputAlphaMin<1.0);
}else{event++;}
}
return vec4f(0.0);
}
` : spectral === false && !deterministicPrimaryAlpha ? /* wgsl */ `fn integrator(uv:vec2f,ray:Ray,outAux:ptr<function,RayTraceAuxiliary>)->vec4f{
${queryPoints ? primaryVariablesFor(mainSi, 'var querySurfaces: array<SurfaceInteraction, 2>;', materialDeclaration) : primaryVariables}
${pathDeclaration}
${mainPath}.ray=ray;
${mainPath}.alpha=select(1.0,0.0,rtUniform.transmissiveOutputAlphaMin<1.0);
${mainPath}.beta=vec3f(1.0);
${mainPath}.fromEye=true;
let bounceLimit=max(rtUniform.bounces,0);
let eventLimit=min(bounceLimit*3, ${maxPathEvents});
var isNotTransparent=false;
var depth=0;
var sampleIgnored=false;

for(var event=0;event<=eventLimit;event++){
${queryPoints ? /* wgsl */ `
${pendingQuery}.ray= ${mainPath}.ray;
${pendingQuery}.maximum=RAY_MAX_DISTANCE;
${pendingQuery}.triangle= ${mainSi}.triangleIndex;
${pendingQuery}.instance= ${mainSi}.instanceIndex;
${pendingQuery}.kind=0;

for(var queryStage=0u;queryStage<rtUniform.loopUnrollGuard*2u;queryStage++){
let shadow=queryStage!=0u;
${pendingQuery}.occluded=sl(${pendingQuery}.ray,&${mainSi},
select(depth,1,shadow),(event!=0)||shadow,!shadow&& ${mainPath}.isNextRefraction,
select(0,1,shadow), ${pendingQuery}.maximum,
${pendingQuery}.triangle, ${pendingQuery}.instance);
if(!shadow){
mx_vertex(true,&${mainMaterial},&${mainSi},select(u32(depth),u32(depth+1),(event!=0)&!sampleIgnored), ${mainSi}.hit&(event<eventLimit));
}
${pendingQuery}.pending=false;
${materialHooks.materialXNormals ? `      if(!shadow){materialx_normal(&${mainSi});}` : ''}
if(${pendingQuery}.kind!=1){
` : /* wgsl */ `    ${sharedGraph ? materialQuery('true', `intersectScene(${mainPath}.ray,&${mainSi},depth,event!=0, ${mainPath}.isNextRefraction);`, `&${mainMaterial}`, 'si', 'select(u32(depth), u32(depth + 1), (event != 0) & !sampleIgnored)', materialHooks, `${mainSi}.hit&(event<eventLimit)`) : `intersectScene(${mainPath}.ray,&${mainSi},depth,event!=0, ${mainPath}.isNextRefraction);
${materialCall(`&${mainMaterial}`, 'si', materialHooks)}`}
`}
if(event==0){
${primaryGuidesFor(mainSi, mainMaterial, mainPath, pathDeclaration)}
isNotTransparent= ${mainMaterial}.transmissionWeight<0.001&& ${mainMaterial}.subsurfaceWeight<0.001&& ${mainMaterial}.alpha>0.99;
}else{
gN(&${mainPath},&depth,&${mainSi},&${mainMaterial},sampleIgnored);
}
if(isNotTransparent&&event>bounceLimit){ ${mainPath}.abort=true;}
if(${mainPath}.abort||event>=eventLimit){ ${queryPoints ? `return vec4f(${mainPath}.li, ${mainPath}.alpha);` : 'break;'} }
${queryPoints ? '      }' : ''}
mH(uv,&${mainPath},&depth,&${mainSi},&${mainMaterial},outAux,&sampleIgnored${queryPoints ? ', queryStage != 0u' : ''});
${queryPoints ? `      if(${pendingQuery}.pending){continue;}` : ''}
if(${mainPath}.abort){ ${queryPoints ? `return vec4f(${mainPath}.li, ${mainPath}.alpha);` : 'break;'} }
${queryPoints ? `      break;
}` : ''}
}
return vec4f(${mainPath}.li, ${mainPath}.alpha);
}
` : spectral === true && !deterministicPrimaryAlpha ? /* wgsl */ `
fn integrator(uv:vec2f,ray:Ray,outAux:ptr<function,RayTraceAuxiliary>)->vec4f{
${primaryVariables}
var primarySi:SurfaceInteraction;
var primaryMa:OpenPbrResolvedMaterial;
var primaryReady=false;
var path:Path;path.ray=ray;
let bounceLimit=max(rtUniform.bounces,0);
let eventLimit=min(bounceLimit*3, ${maxPathEvents});
var depth=0;var event=0;var sampleIgnored=false;
var isNotTransparent=false;
var jT=0;
let bl=rtUniform.dispersionWavelengths==1;
var eG=false;
var eR=0;
var aE=0.0;
var wavelengthRngState:vec4u;
var eI=0u;
var wavelengthAux:RayTraceAuxiliary;
var color=vec3f(0.0);var alpha=0.0;
var dw=vec3f(0.0);
var dz=vec3f(0.0);
var ik=true;

let ze=min((${maxPathEvents} +1)*3,i32(rtUniform.loopUnrollGuard* ${Math.ceil((maxPathEvents + 1) * 3 / 4)}u));
for(var step=0;step<ze;step++){
${sharedGraph ? materialQuery('!primaryReady | ((event != 0) & !path.abort)', 'intersectScene(path.ray, &si, depth, event != 0, path.isNextRefraction);', '&ma', 'si', 'select(0u, select(u32(depth), u32(depth + 1), !sampleIgnored), event != 0)', materialHooks, 'si.hit & (event < eventLimit)') : `if(!primaryReady|((event!=0)&!path.abort)){
intersectScene(path.ray,&si,depth,event!=0,path.isNextRefraction);
${materialCall('&ma', 'si', materialHooks)}
}`}
if(event==0){
if(!primaryReady){
${primaryGuides}
primarySi=si;primaryMa=ma;primaryReady=true;
eG=si.hit&(ma.transmissionWeight>0.001)&(ma.transmissionDispersionScale>0.001);
aE=sample1D(CAMERA_WAVELENGTH);
if(bl){
eR=min(i32(floor(aE*3.0)),2);
aE=fract(aE*3.0);
}
wavelengthRngState=s0;eI=hashedCounter;
}
si=primarySi;ma=primaryMa;wavelengthAux=*outAux;
if(!bl){
s0=wavelengthRngState;hashedCounter=eI;samplingBounce=0u;
wavelengthAux.isBlank=false;wavelengthAux.isShadowCatcher=false;
}
si.wavelength=0.0;si.spectralChannel=0;
if(!bl|eG){
let channel=select(jT,eR,bl);
si.spectralChannel=channel+1;
si.wavelength=cf(u32(channel),aE);
${sharePrefix ? /* wgsl */ `        wP(channel+1,si.wavelength,gd(ma));
if(spActive){si.spectralChannel=0;}
` : ''}        ma.specularIor=sampling_cauchy_ior(si.wavelength,ma.specularIor,
ma.transmissionDispersionScale,ma.dispersionAbbeNumber);
}
path=Path();path.ray=ray;path.beta=vec3f(1.0);path.fromEye=true;
path.alpha=select(1.0,0.0,rtUniform.transmissiveOutputAlphaMin<1.0);
depth=0;sampleIgnored=false;
isNotTransparent=(ma.transmissionWeight<0.001)&(ma.subsurfaceWeight<0.001)&(ma.alpha>0.99);
${sharePrefix ? /* wgsl */ `      if(spActive&&jT>0&&fD==0){
${prefixRestore('spFlat', flatPrefix)}
qC(&path,&si);
}
}
if(event>0&&!path.abort){
if(spActive&&ma.transmissionWeight>0.001&&gd(ma)){
${prefixSave('spFlat', flatPrefix)}
fD=0;qC(&path,&si);
}
gN(&path,&depth,&si,&ma,sampleIgnored);
}` : /* wgsl */ `    }else if(!path.abort){
gN(&path,&depth,&si,&ma,sampleIgnored);
}`}
if(isNotTransparent&(event>bounceLimit)){path.abort=true;}
if(!path.abort&(event<eventLimit)){
mH(uv,&path,&depth,&si,&ma,&wavelengthAux,&sampleIgnored${queryPoints ? ', false' : ''});
}
if(path.abort|(event>=eventLimit)){
let result=vec4f(path.li,path.alpha);
if(bl){
*outAux=wavelengthAux;
let scale=select(1.0,3.0,eG);
return vec4f(result.rgb*scale,result.a);
}
${sharePrefix ? /* wgsl */ `      if(spActive){
(*outAux).isBlank=wavelengthAux.isBlank;

(*outAux).albedo=(wavelengthAux.albedo+wavelengthAux.albedo+wavelengthAux.albedo)/3.0;
(*outAux).normal=(wavelengthAux.normal+wavelengthAux.normal+wavelengthAux.normal)/3.0;
return result;
}
` : ''}      color+=result.rgb;alpha=max(alpha,result.a);
dw+=wavelengthAux.albedo;
dz+=wavelengthAux.normal;
ik=ik&wavelengthAux.isBlank;
jT++;
if(jT>=3){
(*outAux).albedo=dw/3.0;
(*outAux).normal=dz/3.0;
(*outAux).isBlank=ik;
return vec4f(color,alpha);
}
event=0;
}else{event++;}
}
return vec4f(0.0);
}
` : /* wgsl */ `fn integrator(uv:vec2f,ray:Ray,outAux:ptr<function,RayTraceAuxiliary>)->vec4f{
${primaryVariables}
intersectScene(ray,&si,0,false,false);
${materialCall('&ma', 'si', materialHooks)}
${primaryGuides}
if(SPECTRAL){

var xd=vec3f(0.0);
var alpha=0.0;
var dw=vec3f(0.0);
var dz=vec3f(0.0);
var ik=true;
var si2=si;
var ma2=ma;
var aE=sample1D(CAMERA_WAVELENGTH);
let wavelengthRngState=s0;
let eI=hashedCounter;
let bl=rtUniform.dispersionWavelengths==1;
let eG=si.hit&&
ma.transmissionWeight>0.001&&
ma.transmissionDispersionScale>0.001;
let uM=select(3,1,bl);
var eR=0;
if(bl){

eR=min(i32(floor(aE*3.0)),2);
aE=fract(aE*3.0);
}
for(var i=0;i<uM;i++){

if(!bl){
s0=wavelengthRngState;
hashedCounter=eI;
samplingBounce=0u;
}
si.wavelength=0.0;
si.spectralChannel=0;
if(!bl||eG){
let channel=select(i,eR,bl);
si.spectralChannel=channel+1;
si.wavelength=cf(u32(channel),aE);
${sharePrefix ? /* wgsl */ `          wP(channel+1,si.wavelength,gd(ma));
if(spActive){si.spectralChannel=0;}
` : ''}          ma.specularIor=sampling_cauchy_ior(
si.wavelength,
ma.specularIor,
ma.transmissionDispersionScale,
ma.dispersionAbbeNumber
);
}
var wavelengthAux:RayTraceAuxiliary;
if(bl){
wavelengthAux=*outAux;
}else{
wavelengthAux.albedo=(*outAux).albedo;
wavelengthAux.normal=(*outAux).normal;
wavelengthAux.isBlank=false;
wavelengthAux.isShadowCatcher=false;
}
let res=jd(uv,&si,ray,&ma,&wavelengthAux);
if(bl){
*outAux=wavelengthAux;
let scale=select(1.0,3.0,eG);
return vec4f(res.rgb*scale,res.a);
}
xd+=res.rgb;
alpha=max(alpha,res.a);
dw+=wavelengthAux.albedo;
dz+=wavelengthAux.normal;
ik=ik&&wavelengthAux.isBlank;
si=si2;
ma=ma2;
}
(*outAux).albedo=dw/3.0;
(*outAux).normal=dz/3.0;
(*outAux).isBlank=ik;
return vec4f(xd,alpha);
}
else{
return jd(uv,&si,ray,&ma,outAux);
}
}
`}

fn lc(ip:vec2f)->vec2f{
let p=2.0*ip-1.0;
let greater=abs(p.x)>abs(p.y);
let r=select(p.y,p.x,greater);
let theta=select(PI*(0.5-0.25*p.x/p.y),0.25*PI*p.y/p.x,greater);
return r*vec2f(cos(theta),sin(theta));
}

@compute@workgroup_size(${workgroupSize}, ${workgroupSize},1)
fn main(@builtin(global_invocation_id)globalId:vec3u){
let outputSize=rtUniform.outputSize;
let scaleOffset=rtUniform.scaleOffset;
var jitter=rtUniform.jitter;

${pathDiagnostic ? `  if(globalId.y>=mtPathParameters.y){return;}
let pathId=vec2u(globalId.x,globalId.y+mtPathParameters.x);
` : ''}  let coord= ${pathDiagnostic ? 'pathId' : 'globalId.xy'} *vec2u(scaleOffset.xy)+vec2u(scaleOffset.zw);
if(coord.x>=u32(outputSize.x)||coord.y>=u32(outputSize.y)){
return;
}
let idx=coord.x+coord.y*u32(outputSize.x);

if(
rtUniform.adaptiveSampling!=0&&
outNormal[idx].a>=textureLoad(
adaptiveSampleTargets,
vec2i(coord),
0
).r
){
return;
}

let uv=(vec2<f32>(f32(coord.x),f32(coord.y))+vec2f(0.5))/outputSize;

aJ=coord;
aC=u32(outNormal[idx].a)+rtUniform.sampleSequenceOffset;
samplingBounce=0u;hashedCounter=0u;
if(${inputHooks?.uniformJitter ? 'false' : 'SAMPLING_PATTERN == 0 || SAMPLING_PATTERN == 1'}){
jitter=(sample2D(CAMERA_PIXEL)-0.5)/outputSize;
}
fB(coord,i32(aC^cD(rtUniform.sequenceSeed)));
var cam=cW(uv+jitter);

if(cameraUniform.apertureRadius>0.0){

let eye=cameraUniform.viewInv[3].xyz;
let forward=-normalize(cameraUniform.viewInv[2].xyz);
let jY=eye+cam.d*(cameraUniform.focusDistance/dot(cam.d,forward));
let ud=cameraUniform.apertureRadius*lc(sample2D(CAMERA_LENS));
let origin=(cameraUniform.viewInv*vec4f(ud,0.0,1.0)).xyz;
let dir=normalize(jY-origin);
initRay(&cam,origin,dir);
}

var outAux:RayTraceAuxiliary;
outAux.albedo=vec3f(0.0);
outAux.normal=vec3f(0.0);
outAux.isBlank=false;
outAux.isShadowCatcher=false;
${pathDiagnostic ? '  mtPathBegin(coord);\n' : ''}${inputHooks?.begin ?? ''}  var liAndAlpha=integrator(uv+jitter,cam,&outAux);
${inputHooks?.unclampedColor ?? ''}
${(enabled || lightTracing || photonMapping) && debugGroup >= 0 ? /* wgsl */ `  liAndAlpha=${debugGroup >= 50 ? `vec4f(photonQueryStats,1.0)` : debugGroup >= 30 ? `vec4f(causticHot[${debugGroup - 30}],1.0)` : research?.debugOutput ?? 'liAndAlpha'};
` : ''}  

if(rtUniform.clamping>0.0){
let clamping=rtUniform.clamping;
liAndAlpha=vec4(clamp(liAndAlpha.rgb,-vec3f(clamping),vec3f(clamping)),liAndAlpha.a);
}
if(!(liAndAlpha.x<INF&&liAndAlpha.x>-EPS)){
liAndAlpha=vec4f(0.0,0.0,0.0,1.0);
}

if(outAux.isShadowCatcher){

let aY=fJ(cam);
let sr=select(0.0,1.0,aY.a>=0.01);
let ki=vec4f(aY.rgb*aY.a,aY.a);

outShadowCatcher[idx].mask+=vec4f(1.0,aY.a,sr,0.0);
outShadowCatcher[idx].moments+=vec4f(0.0,0.0,outAux.shadowCounts);
outShadowCatcher[idx].background+=ki;
outColor[idx]+=ki;
outAlbedo[idx]+=vec4f(outAux.albedo,sr);
ij(idx,aY.rgb,outAux.normal);

let counts=outAux.shadowCounts;
let visibility=1.0-select(0.0,counts.x/counts.y,counts.y>0.0);
jw(idx,visibility*select(
1.0,dot(aY.rgb,luminance),aY.a>=0.01
));
}
else{
if(HAS_SHADOW_CATCHER&&outAux.isBlank&&USE_BACKGROUND&&!USE_BACKGROUND_MAP&&rtUniform.backgroundColor.a>=0.99999){

outShadowCatcher[idx].background+=liAndAlpha;
outShadowCatcher[idx].mask.g+=liAndAlpha.a;
}
outColor[idx]+=liAndAlpha;
outAlbedo[idx]+=vec4f(outAux.albedo,select(1.0,0.0,outAux.isBlank));
ij(idx,liAndAlpha.rgb,outAux.normal);
jw(idx,dot(liAndAlpha.rgb,luminance));
}
${pathDiagnostic ? '  mtPathEnd(outAux.normal, outAux.albedo);\n' : ''}${inputHooks?.end ?? ''}}
`;
    // The query entry point shares the exact BVH and material implementation.
    // It has no effect on the beauty entry point or its bindings.
    // Gate optional material layers on scene-level feature flags so drivers can
    // skip the unused BSDF lobes.
    let specializedSource = source + createDepthQueryWgsl(materialHooks) + reflectanceWGSL + (options.displayAovStorage ? createAovTraceDisplayWgsl(materialHooks) : createAovTraceWgsl(materialHooks));
    const backgroundBits = {
        USE_BACKGROUND: 1,
        USE_BACKGROUND_MAP: 2,
        USE_GROUNDED_BACKGROUND: 4
    };
    specializedSource = specializedSource.replace(/\b(?:USE_BACKGROUND|USE_BACKGROUND_MAP|USE_GROUNDED_BACKGROUND)\b/g, (name) => `((rtUniform.backgroundFlags& ${backgroundBits[name]})!=0)`);
    specializedSource = specializedSource.replace(new RegExp(`\\b(?:${Object.keys(WGPU_SCENE_FEATURE_BITS).join('|')})\\b`, 'g'), 
    // Material weights and absent texture indices already disable retained
    // material capabilities. Environment presence also changes background/MIS
    // behavior, so its active flag must remain dynamic when support is retained.
    name => sceneCapabilities === undefined || dynamicEnvironment && name === 'USE_ENVMAP' && (sceneCapabilities & WGPU_SCENE_FEATURE_BITS[name]) !== 0
        ? /* wgsl */ `((rtUniform.sceneFeatureFlags& ${WGPU_SCENE_FEATURE_BITS[name]}u)!=0u)`
        : (sceneCapabilities & WGPU_SCENE_FEATURE_BITS[name]) !== 0 ? /* wgsl */ `true` : /* wgsl */ `false`);
    return specializedSource;
}
