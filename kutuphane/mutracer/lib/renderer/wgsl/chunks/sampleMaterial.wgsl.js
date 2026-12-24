import { queryState, pendingSceneQueryRef } from './queryPoints.wgsl.js';
// Next-event estimation with resampled importance sampling over the light
// candidates, followed by BSDF (or phase function) sampling, as described in
// http://www.pbr-book.org/3ed-2018/Light_Transport_I_Surface_Reflection/Direct_Lighting.html#EstimatingtheDirectLightingIntegral
export function createSampleMaterialWgsl(hasAnisotropyDirections = true, hasCoatNormals = false, caustics = false, researchContribution = '', photonMapping = false, channelIndependentRis = false, sharedGraphEmission = false, queryPoints = false, earlyScattering = false) {
    earlyScattering &&= queryPoints;
    const pendingQuery = pendingSceneQueryRef(earlyScattering);
    const continuation = { originalFace: 'vec3f', ndv1: 'f32', ffnormal: 'vec3f', mediumSampled: 'bool' };
    if (earlyScattering) {
        continuation.scattering = 'ScatteringWork';
        continuation.discrete = 'bool';
    }
    else {
        continuation.prepared = 'OpenPbrPreparedBsdf';
    }
    const state = queryState(queryPoints, 'MaterialQueryState', 'materialQueryState', continuation, queryPoints);
    const { originalFace, ndv1, ffnormal, mediumSampled } = state.refs;
    const prepared = earlyScattering ? 'prepared' : state.refs.prepared;
    const discrete = `!${prepared}.material.thinWalled&
(abs(${prepared}.material.relativeIor-1.0)<=1e-6)&
(${prepared}.probabilities[OPENPBR_LOBE_TRANSMISSION]>=1.0-1e-6)`;
    const scatter = `pG(si,*ma, ${prepared},path, ${ffnormal},!${mediumSampled}${queryPoints ? earlyScattering ? ', false' : ', resume' : ''})`;
    return state.declarations + /* wgsl */ `
struct oT{
ray:Ray,
maxDistance:f32,
triangleIndex:i32,
contribution:vec3f,

risTarget:f32,
lightSelectionPmf:f32,
valid:bool,
}

fn tv(
si:ptr<function,SurfaceInteraction>,
ma:OpenPbrResolvedMaterial,
path:ptr<function,Path>,
ffnormal:vec3f,
isSurface:bool,
lightSample:LightSampleRec,
f:vec3f,
scatteringPdf:f32,
eP:ptr<function,oT>
)->bool{
(*eP).valid=false;
(*eP).lightSelectionPmf=0.0;
(*eP).risTarget=0.0;
var Li=lightSample.emission;

let lightDir=lightSample.direction;${caustics ? /* wgsl */ `
if(isSurface&&isCausticSpecular(ma)){
var connection=*path;
causticAdvance(&connection,ma,dot(ffnormal,lightDir)<0.0,true);
if(causticHitOwned(connection,lightSample.sourceType!=0u,true)){return false;}
}` : ''}
let sh=-(*path).ray.d;
let lightPdf=lightSample.pdf;
let lightSelectionPmf=lightSample.selectionPmf;

${hasCoatNormals ? /* wgsl */ `var cosThetaL=dot(ffnormal,lightDir);
if(isSurface&&ma.coatNormalEnabled){cosThetaL=dot(ma.geometricNormal,lightDir);}` : 'let cosThetaL = dot(ffnormal, lightDir);'}

if((lightPdf<=0.0)|(lightSelectionPmf<=0.0)|
(max(max(Li.x,Li.y),Li.z)<=0.0)){
return false;
}

if((scatteringPdf<=0.0)|(max(max(f.x,f.y),f.z)<=0.0)){
return false;
}

var ob:Ray;
var eZ=(*si).position+EPS*lightDir;
if(isSurface){
eZ=ui((*si).position,(*si).faceNormal,lightDir);
let shadowTerminatorCutoff=0.1;
var dl=dot((*si).normal,lightDir);
${hasCoatNormals ? /* wgsl */ `    if(ma.coatNormalEnabled){dl=dot((*si).faceNormal,lightDir);}` : ''}
let geometricNormal=select(
(*si).faceNormal,
-(*si).faceNormal,
dl<0.0
);
dl=abs(dl);
let iA=dot(geometricNormal,lightDir);
let qq=select(
clamp(1.0-iA/shadowTerminatorCutoff,0.0,1.0),
clamp(
2.0-(iA+dl)/shadowTerminatorCutoff,
0.0,
1.0
),
dl<shadowTerminatorCutoff
);
eZ+=(*si).shadowOffset*qq;
}

var nh=lightDir;
var oB=lightSample.dist-EPS;
if(lightSample.sourceType==1u){
let vV=
(*si).position+lightSample.direction*lightSample.dist;
let sm=vV+EPS*lightSample.normal;
let sF=sm-eZ;
oB=length(sF);
nh=normalize(sF);
}
initRay(&ob,eZ,nh);

if(isSurface&(cosThetaL<0.0)&(lightSample.sourceType==0u)){
let background=fJ(ob);
Li=background.rgb*background.a;
}
if(SPECTRAL${channelIndependentRis ? ' && rtUniform.dispersionWavelengths == 1' : ''}){
Li=sampling_spectral_rgb_filter(Li,(*si).spectralChannel);
}

let misWeight=select(
wC(lightPdf,scatteringPdf),
1.0,
lightSample.isDelta
);
if(misWeight>0.0){
let lu=Li*f/lightPdf*(*path).beta;
(*eP).risTarget=max(
dot(max(lu*lightSelectionPmf,vec3f(0.0)), ${channelIndependentRis ? 'select(luminance, vec3f(1.0 / 3.0), SPECTRAL && rtUniform.dispersionWavelengths != 1)' : 'luminance'}),
0.0
);
(*eP).ray=ob;
(*eP).maxDistance=oB;
(*eP).triangleIndex=(*si).triangleIndex;
(*eP).contribution=misWeight*lu;${channelIndependentRis ? /* wgsl */ `
if(SPECTRAL&&rtUniform.dispersionWavelengths!=1){
(*eP).contribution=sampling_spectral_rgb_filter((*eP).contribution,(*si).spectralChannel);
}` : ''}
(*eP).lightSelectionPmf=lightSelectionPmf;
(*eP).valid=true;
return true;
}
return false;
}

struct ScatteringWork{
direction:vec3f,
response:vec3f,
pdf:f32,
transmission:bool,
}

fn pG(
si:ptr<function,SurfaceInteraction>,
ma:OpenPbrResolvedMaterial,
prepared:OpenPbrPreparedBsdf,
path:ptr<function,Path>,
ffnormal:vec3f,
isSurface:bool${queryPoints ? ', resume: bool' : ''}
)->ScatteringWork{
let candidateCount=neeCandidateCount();
var selected:oT;
selected.valid=false;
var ou=0.0;
var mT=0.0;
var result:ScatteringWork;
// The final iteration samples the continuation after NEE${earlyScattering ? '' : ' and its shadow ray'}.

// optical graph.${earlyScattering ? ` Structured BSDF/phase dimensions are independent of

` : ` Keep all random draws and visibility queries in their
`}
for(var event= ${queryPoints && !earlyScattering ? 'select(0u, candidateCount, resume)' : '0u'};event<=candidateCount;event++){
let continuation=event==candidateCount;
var lightSample:LightSampleRec;
var lightDir:vec3f;
var scatteringPdf=0.0;
var response=vec3f(0.0);
var discrete=false;
if(continuation){
var nk=1.0;
var valid=selected.valid;
if(candidateCount>1u){
valid=valid&(ou>0.0);
if(valid){
nk=selected.lightSelectionPmf*mT/
(f32(candidateCount)*ou);
}
}
${queryPoints ? /* wgsl */ `      if(valid&&!resume){
${pendingQuery}.contribution=selected.contribution;
${pendingQuery}.weight=nk;
la(selected.ray,selected.maxDistance,selected.triangleIndex,(*si).instanceIndex,1);
${earlyScattering ? '' : '        return result;'}
}
${earlyScattering ? '' : `      if(resume&&!${pendingQuery}.occluded){(*path).li+= ${pendingQuery}.contribution* ${pendingQuery}.weight;}`}
` : /* wgsl */ `      if(valid&&!intersectSceneShadow(selected.ray,selected.maxDistance,selected.triangleIndex,(*si).instanceIndex)){
${caustics ? `        var connection=*path;
if(isSurface&&isCausticSpecular(ma)){causticAdvance(&connection,ma,dot(ffnormal,selected.ray.d)<0.0,true);}
connection.beta=vec3f(1.0);causticHotRecord(connection,selected.contribution*nk,0u);
` : ''}        (*path).li+=selected.contribution*nk;
}
`}      if(!isSurface){
result.direction=dP(-(*path).ray.d,
(*si).mediumAnisotropy,sample2D(aZ(PHASE_DIRECTION)));
result.pdf=bc(
dot(result.direction,-(*path).ray.d),(*si).mediumAnisotropy);
return result;
}
let yc=vec3f(sample2D(aZ(BSDF_DIRECTION)),sample1D(aZ(BSDF_LOBE)));
discrete=!prepared.material.thinWalled&
(abs(prepared.material.relativeIor-1.0)<=1e-6)&
(prepared.probabilities[OPENPBR_LOBE_TRANSMISSION]>=1.0-1e-6);
if(discrete){
lightDir=openpbr_to_world(prepared.basis,-prepared.viewLocal);
response=bd(prepared.material)*cq(prepared,
${hasCoatNormals ? 'select(-prepared.viewLocal.z, dot(prepared.coatBasis.normal, lightDir), prepared.material.coatNormalEnabled)' : '-prepared.viewLocal.z'});
scatteringPdf=1.0;
result.transmission=true;
}else{
var roughness=1.0;var specular=false;var diffuse=true;
var lobe=u32(OPENPBR_LOBE_DIFFUSE);

var transmission=false;
if(!jE(prepared,yc,&lightDir,&transmission,
&roughness,&specular,&diffuse,&lobe)){return result;}
result.transmission=transmission;
}
}else{
let oe= ${sharedGraphEmission ? 'mx_nee_random(event)' : 'vec3f(sample2D(lightDim(event, 1u)), sample1D(lightDim(event, 0u)))'};
oq((*si).position,oe,event,candidateCount,&lightSample);
lightDir=lightSample.direction;
if((lightSample.pdf<=0.0)|(lightSample.selectionPmf<=0.0)|
(max(max(lightSample.emission.x,lightSample.emission.y),lightSample.emission.z)<=0.0)){continue;}
${hasCoatNormals ? /* wgsl */ `var cosThetaL=dot(ffnormal,lightDir);
if(isSurface&ma.coatNormalEnabled){cosThetaL=dot(ma.geometricNormal,lightDir);}` : /* wgsl */ `let cosThetaL=dot(ffnormal,lightDir);`}
if(isSurface&(cosThetaL<=0.0)&(ma.transmissionWeight<=0.0)&(ma.subsurfaceWeight<=0.0)){continue;}
}
if(!discrete){
if(isSurface){
response=openpbr_eval_prepared(prepared,lightDir,&scatteringPdf);
}else{
scatteringPdf=bc(
dot(-(*path).ray.d,lightDir),(*si).mediumAnisotropy);
response=vec3f(scatteringPdf);
}
}
if(continuation){
result.direction=lightDir;result.response=response;result.pdf=scatteringPdf;
return result;
}
var candidate:oT;
let uU=tv(si,ma,path,ffnormal,isSurface,
lightSample,response,scatteringPdf,&candidate);
if(!uU){continue;}
if(candidateCount==1u){
selected=candidate;
continue;
}
let le=candidate.risTarget/max(candidate.lightSelectionPmf,1e-20);
if(!(le>0.0)|(le!=le)){continue;}
mT+=le;
if(!selected.valid||
rB(event)*mT<=le){
selected=candidate;
ou=candidate.risTarget;
}
}
return result;
}

fn emissiveHitMisWeight(
si:ptr<function,SurfaceInteraction>,
path:ptr<function,Path>
)->f32{${caustics ? /* wgsl */ `
if(causticHitOwned(*path,true,true)){return 0.0;}` : ''}

let pm=dot((*si).faceNormal,-(*path).ray.d);
if(pm<=0.0&&materialsBuffer[(*si).materialIndex].doubleSided<0.5){return 0.0;}
if((*path).fromEye|(rtUniform.lightWeightTotal<=0.0)|
(i32(materialsBuffer[(*si).materialIndex].matType)==UNLIT)){
return 1.0;
}
let samplingLuminance=dot(
materialsBuffer[(*si).materialIndex].emission,
luminance
);
if((samplingLuminance<=0.0)|(pm<=0.0)){
return 1.0;
}
let uA=distance((*si).position,(*path).ray.o);
let lightPdf=samplingLuminance/rtUniform.lightWeightTotal*
uA*uA/max(pm,1e-8);
return gk((*path).scatteringPdf,lightPdf);
}

${hasCoatNormals ? /* wgsl */ `
fn fQ(input:vec3f,face:vec3f,view:vec3f)->vec3f{
let front=dot(face,view)>=0.0;
let xU=select(-face,face,front);
let tu=select(-input,input,front);
if((dot(input,face)<=0.0)|(dot(tu,view)<=1e-6)){return xU;}
return tu;
}
` : ''}
fn SampleMaterial(
si:ptr<function,SurfaceInteraction>,
ma:ptr<function,OpenPbrResolvedMaterial>,
path:ptr<function,Path>${queryPoints ? ', resume: bool' : ''}
){
${queryPoints ? `  var crossedBoundary=false;
if(!resume){
` : ''}${hasCoatNormals ? /* wgsl */ `
${state.init('originalFace', '(*si).faceNormal', true)}
let om=(*si).normal;
` : ''}
${state.init('ndv1', '-dot((*si).faceNormal, (*path).ray.d)', false, true)}
var vA:f32=-dot((*si).normal,(*path).ray.d);
if((((*ma).transmissionWeight>0.0)|((*ma).subsurfaceWeight>0.0))&(*ma).thinWalled){

if(${ndv1} <0.0){
(*si).faceNormal=-(*si).faceNormal;
${ndv1} =-${ndv1};
}
if(vA<0.0){
(*si).normal=-(*si).normal;
vA=-vA;
}
}

var rU:bool=(${ndv1} >=0.0)&(vA<0.0);
var ndv:f32=select(vA, ${ndv1},rU);
var N:vec3f=select((*si).normal,(*si).faceNormal,rU);

(*ma).inside=(ndv<=0.0)&!(*ma).thinWalled;

(*ma).relativeIor=select((*ma).specularIor,(1.0/(*ma).specularIor),ndv>0.0);
${state.init('ffnormal', 'select(-N, N, ndv >= 0.0)')}
${hasCoatNormals ? /* wgsl */ `
if((*ma).coatNormalEnabled){
let view=-(*path).ray.d;
let gp=dot(${originalFace},view);
(*ma).geometricNormal=select(-${originalFace}, ${originalFace},gp>=0.0);
${ffnormal} =fQ(om, ${originalFace},view);
(*ma).coatNormal=fQ((*si).coatNormal, ${originalFace},view);
(*ma).inside=(gp<=0.0)&!(*ma).thinWalled;
(*ma).relativeIor=select((*ma).specularIor,1.0/(*ma).specularIor,(gp>0.0)|(*ma).thinWalled);
}
` : ''}

(*path).scatteringIsDelta=false;
${state.init('mediumSampled', 'false')}
${queryPoints ? '' : '  var crossedBoundary = false;'}
let mediumType=(*si).mediumType;
${queryPoints ? '' : `
var scatteringPdf:f32;
var cT:vec3f;`}

if(HAS_MEDIUM){
let d=distance((*si).position,(*path).ray.o);
let ph=(*path).ray.o;
let extinction=(*si).mediumExtinction;
let scattering=min((*si).mediumScattering,extinction);
let vu=max(max(extinction.x,extinction.y),extinction.z);
if((mediumType>0)&(vu>0.0)){

let oZ=min(i32(sample1D(aZ(MEDIUM_CHANNEL))*3.0),2);
let fP=extinction[oZ];
let iQ=select(
d,
min(-log(max(sample1D(aZ(MEDIUM_DISTANCE)),1e-7))/fP,d),
fP>0.0
);
${mediumSampled} =iQ<d;
let transmittance=exp(-extinction*iQ);
let density=select(
transmittance,
extinction*transmittance,
${mediumSampled}
);
let mediumPdf=max((density.x+density.y+density.z)/3.0,1e-8);
if(${mediumSampled}){
(*path).beta*=transmittance*scattering/mediumPdf;

if(all((*path).beta==vec3f(0.0))){(*path).abort=true;return;}

(*path).ray.o=ph+iQ*(*path).ray.d;
(*si).position=(*path).ray.o;

(*si).triangleIndex=-1;
(*si).instanceIndex=-1;
}
else{
(*path).beta*=transmittance/mediumPdf;

if(all((*path).beta==vec3f(0.0))){(*path).abort=true;return;}
}
}
}

if(!${mediumSampled}){

var surfaceEmission=(*ma).emission;
if(SPECTRAL){
surfaceEmission=sampling_spectral_rgb_filter(surfaceEmission,(*si).spectralChannel);
}
${caustics ? `    let nQ=emissiveHitMisWeight(si,path);
causticHotRecord(*path,nQ*surfaceEmission,1u);causticEmitterRecord(*si,*path,nQ,surfaceEmission);
(*path).li+=nQ*surfaceEmission*(*path).beta;` : '    (*path).li += emissiveHitMisWeight(si, path) * surfaceEmission * (*path).beta;'}
}
if((*ma).materialType==UNLIT){
(*path).abort=true;
return;
}

${queryPoints && !earlyScattering ? state.init('prepared', 'OpenPbrPreparedBsdf()') : 'var prepared: OpenPbrPreparedBsdf;'}
if(!${mediumSampled}){
${hasAnisotropyDirections ? /* wgsl */ `
(*ma).directionTangent=(*si).directionTangent;
(*ma).directionBitangent=(*si).directionBitangent;
(*ma).geometryTangent=(*si).geometryTangent;
(*ma).geometryBitangent=(*si).geometryBitangent;
` : /* wgsl */ ``}
${prepared} =bX((*si).tangent,*ma,-(*path).ray.d, ${ffnormal});
}
${earlyScattering ? `  ${state.refs.scattering} = ${scatter};
${state.refs.discrete} = ${discrete};
` : ''}${queryPoints ? `  }${earlyScattering ? ` else{
if(!${pendingQuery}.occluded){(*path).li+= ${pendingQuery}.contribution* ${pendingQuery}.weight;}
}` : ''}
var scatteringPdf:f32;
var cT:vec3f;
` : ''}${researchContribution}${photonMapping ? /* wgsl */ `  if(!${mediumSampled}){let value=(*path).beta*ta(*si,${prepared},(*path).fromEye,!(*path).causticHasReceiver);causticEstimateRecord(value,1u);(*path).li+=value;}
` : ''}  let mc= ${earlyScattering ? state.refs.scattering : scatter};
${queryPoints ? `  if(${pendingQuery}.pending){return;}
` : ''}  cT=mc.direction;
scatteringPdf=mc.pdf;
if(!${mediumSampled}){
let f=mc.response;
let isNextRefraction=mc.transmission;

if(!(scatteringPdf>0.0)|
!all(f==f)|!all(abs(f)<vec3f(3.402823e38))|
(dot(cT,cT)<0.5)){
(*path).scatteringPdf=0.0;
(*path).abort=true;
return;
}

(*path).scatteringIsDelta= ${earlyScattering ? state.refs.discrete : discrete};
${caustics ? /* wgsl */ `    causticAdvance(path,*ma,isNextRefraction,true);
` : ''}    (*path).beta*=f/scatteringPdf;

if(all((*path).beta==vec3f(0.0))){(*path).abort=true;return;}

crossedBoundary=isNextRefraction&!(*ma).thinWalled;
(*path).isNextRefraction=isNextRefraction;

(*path).ray.o=(*si).position+EPS*cT;
${hasCoatNormals ? /* wgsl */ `
if((*ma).coatNormalEnabled){(*path).ray.o=(*si).position+EPS*select(-${originalFace}, ${originalFace},dot(${originalFace},cT)>=0.0);}
` : ''}
}
(*path).scatteringPdf=scatteringPdf;
(*path).ray.d=cT;
if(${mediumSampled}){${caustics ? /* wgsl */ `
causticAdvance(path,*ma,false,false);` : ''}
(*path).isNextRefraction=false;
}

(*path).fromEye=false;

if(HAS_MEDIUM){

if(!${mediumSampled} &crossedBoundary&((*ma).mediumType>0)){
if(${ndv1} >=0.0){
(*si).mediumType=(*ma).mediumType;
(*si).mediumExtinction=(*ma).mediumExtinction;
(*si).mediumScattering=(*ma).mediumScattering;
(*path).scatteringMediumEntered=(*path).scatteringMediumEntered||any((*ma).mediumScattering>vec3f(0.0));
(*si).mediumAnisotropy=(*ma).mediumAnisotropy;
}
else{
(*si).mediumType=0;
(*si).mediumExtinction=vec3f(0.0);
(*si).mediumScattering=vec3f(0.0);
(*si).mediumAnisotropy=0.0;
}
}
}
}
`;
}
export default createSampleMaterialWgsl();
