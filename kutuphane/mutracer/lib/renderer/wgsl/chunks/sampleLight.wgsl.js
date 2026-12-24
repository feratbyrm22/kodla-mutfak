import { LIGHT_CHOICE_ANALYTIC, LIGHT_CHOICE_EMISSIVE_TRIANGLE, LIGHT_CHOICE_ENVIRONMENT } from '../../lightConstants.js';
/** `sharedGraphEmission`: graph emission comes from the integrator's shared graph site
 * (`mx_vertex`), which evaluates each NEE candidate's light point in advance. */
export function createSampleLightWgsl(instanceIndices = false, graphEmission = false, sharedGraphEmission = false) {
    return /*wgsl */ `
fn eS(light:Light,fC:vec3f,jG:vec2f,lightSample:ptr<function,LightSampleRec>){
let ja=light.position-fC;
let ao=length(ja);
if(light.radiusOrSpread<=0.0){

if(ao<=1e-6){
(*lightSample).direction=vec3f(0.0,0.0,1.0);
(*lightSample).normal=vec3f(0.0,0.0,-1.0);
(*lightSample).dist=0.0;
(*lightSample).pdf=1.0;
(*lightSample).emission=vec3f(0.0);
(*lightSample).isDelta=true;
return;
}
(*lightSample).direction=ja/ao;
(*lightSample).normal=-(*lightSample).direction;
(*lightSample).dist=ao;
(*lightSample).pdf=1.0;
(*lightSample).emission=light.emission/
max(ao*ao,1e-8);
(*lightSample).isDelta=true;
return;
}
let radius=max(light.radiusOrSpread,1e-6);
(*lightSample).isDelta=false;
var gY:vec3f;

if(ao<=radius){
let z=1.0-2.0*jG.x;
let dr=sqrt(max(0.0,1.0-z*z));
let azimuth=TWOPI*jG.y;
gY=vec3f(
dr*cos(azimuth),
dr*sin(azimuth),
z
);
(*lightSample).pdf=INV4PI;
}
else{
let vN=ja/ao;
let sinThetaMaxSquared=min(
1.0,
radius*radius/(ao*ao)
);
let cosThetaMax=sqrt(max(0.0,1.0-sinThetaMaxSquared));

let oneMinusCosThetaMax=sinThetaMaxSquared/(1.0+cosThetaMax);
let lX=jG.x*oneMinusCosThetaMax;
let cw=1.0-lX;
let sinTheta=sqrt(max(0.0,lX*(2.0-lX)));
let azimuth=TWOPI*jG.y;
var tangent:vec3f;
var bitangent:vec3f;
sampling_orthonormal_basis(vN,&tangent,&bitangent);
gY=vN*cw
+tangent*(sinTheta*cos(azimuth))
+bitangent*(sinTheta*sin(azimuth));
(*lightSample).pdf=1.0/max(
TWOPI*oneMinusCosThetaMax,
1e-8
);
}

let jb=dot(gY,ja);
let sk=dot(ja,ja);
let aT=jb*jb
-sk+radius*radius;
let cL=jb-sqrt(max(0.0,aT));
let cB=jb+sqrt(max(0.0,aT));
(*lightSample).dist=select(cB,cL,cL>1e-6);
(*lightSample).direction=gY;
let uL=fC+gY*(*lightSample).dist;
(*lightSample).normal=normalize(uL-light.position);
(*lightSample).emission=light.emission;
}

fn bE(
light:Light,
surfacePoint:vec3f,
lowerLeft:vec3f,
result:ptr<function,LightSampleRec>
){
if(light.textureIndex<0.0){
return;
}
let width=length(light.u);
let height=length(light.v);
let dZ=surfacePoint-lowerLeft;
let uv=vec2f(
dot(dZ,light.u/width)/width,
dot(dZ,light.v/height)/height
);
(*result).emission*=sampleMap(i32(light.textureIndex),uv).rgb;
}

fn kJ(
light:Light,
shadingPoint:vec3f,
samplePoint:vec2f,
result:ptr<function,LightSampleRec>
){
let normal=normalize(cross(light.u,light.v));
let lowerLeft=light.position-0.5*(light.u+light.v);
let spread=clamp(light.radiusOrSpread,0.0,1.0);

if(spread<=0.001){
let gx=dot(normal,shadingPoint-light.position);
let surfacePoint=shadingPoint-normal*gx;
let dZ=surfacePoint-lowerLeft;
let width=length(light.u);
let height=length(light.v);
let uv=vec2f(
dot(dZ,light.u/width)/width,
dot(dZ,light.v/height)/height
);
if(gx<=0.0||any(uv<vec2f(0.0))||any(uv>vec2f(1.0))){
(*result).emission=vec3f(0.0);
(*result).pdf=0.0;
return;
}
(*result).direction=-normal;
(*result).dist=gx;
(*result).normal=normal;
(*result).emission=light.emission;
(*result).pdf=1.0;
(*result).isDelta=true;
bE(light,surfacePoint,lowerLeft,result);
return;
}

let surfacePoint=lowerLeft
+light.u*samplePoint.x
+light.v*samplePoint.y;
let offset=surfacePoint-shadingPoint;
let ap=dot(offset,offset);
(*result).dist=sqrt(ap);
(*result).direction=offset/(*result).dist;
(*result).normal=normal;
let aU=dot(-(*result).direction,normal);
let qD=cos(0.5*PI*spread);
if(aU<=0.0||aU<qD){
(*result).emission=vec3f(0.0);
(*result).pdf=0.0;
return;
}
(*result).emission=light.emission;
(*result).pdf=ap/max(light.area*aU,1e-8);
bE(light,surfacePoint,lowerLeft,result);
}

fn kI(light:Light,shadingPoint:vec3f,samplePoint:vec2f,result:ptr<function,LightSampleRec>){
let r=sqrt(samplePoint.x);
let phi=TWOPI*samplePoint.y;
let surfacePoint=light.position+light.u*(r*cos(phi))+light.v*(r*sin(phi));
let normal=normalize(cross(light.u,light.v));
let offset=surfacePoint-shadingPoint;
let ap=dot(offset,offset);
(*result).dist=sqrt(ap);
(*result).direction=offset/max((*result).dist,1e-8);
(*result).normal=normal;
let aU=dot(-(*result).direction,normal);
if(aU<=0.0){(*result).emission=vec3f(0.0);(*result).pdf=0.0;return;}
(*result).emission=light.emission;
(*result).pdf=ap/max(light.area*aU,1e-8);
}

fn hX(light:Light,shadingPoint:vec3f,samplePoint:vec2f,result:ptr<function,LightSampleRec>){
let axis=normalize(light.u);
let tI=normalize(light.v);
let wK=normalize(cross(axis,tI));
let phi=TWOPI*samplePoint.y;
let normal=tI*cos(phi)+wK*sin(phi);
let surfacePoint=light.position+light.u*(samplePoint.x-0.5)+normal*light.radiusOrSpread;
let offset=surfacePoint-shadingPoint;
let ap=dot(offset,offset);
(*result).dist=sqrt(ap);
(*result).direction=offset/max((*result).dist,1e-8);
(*result).normal=normal;
let aU=dot(-(*result).direction,normal);
if(aU<=0.0){(*result).emission=vec3f(0.0);(*result).pdf=0.0;return;}
(*result).emission=light.emission;
(*result).pdf=ap/max(light.area*aU,1e-8);
}

fn gq(
light:Light,
result:ptr<function,LightSampleRec>
){
(*result).direction=normalize(-light.u);
(*result).normal=-(*result).direction;
(*result).emission=light.emission;
(*result).dist=INF;
(*result).pdf=1.0;
(*result).isDelta=true;
}

fn kK(
light:Light,
shadingPoint:vec3f,
samplePoint:vec2f,
result:ptr<function,LightSampleRec>
){
eS(light,shadingPoint,samplePoint,result);
let surfacePoint=shadingPoint+(*result).direction*(*result).dist;
let dK=normalize(shadingPoint-surfacePoint);
(*result).emission*=evaluateSpotEmissionMultiplier(light,dK);
}

fn sampleAnalyticLight(
light:Light,
shadingPoint:vec3f,
samplePoint:vec2f,
result:ptr<function,LightSampleRec>
){
let bM=i32(light.litType);
if(HAS_SCENE_RECT_LIGHT&&bM==RECT_LIGHT){
kJ(light,shadingPoint,samplePoint,result);
return;
}
if(HAS_SCENE_SPHERE_LIGHT&&bM==SPHERE_LIGHT){
eS(light,shadingPoint,samplePoint,result);
return;
}
if(HAS_SCENE_SPOT_LIGHT&&bM==SPOT_LIGHT){
kK(light,shadingPoint,samplePoint,result);
return;
}
if(HAS_SCENE_DIRECTIONAL_LIGHT&&bM==DIRECTIONAL_LIGHT){
gq(light,result);
return;
}
if(HAS_SCENE_DISK_LIGHT&&bM==DISK_LIGHT){
kI(light,shadingPoint,samplePoint,result);
return;
}
if(HAS_SCENE_CYLINDER_LIGHT&&bM==CYLINDER_LIGHT){
hX(light,shadingPoint,samplePoint,result);
}
}

fn iO(jG:vec2f,lightSample:ptr<function,LightSampleRec>){
var uv:vec2f;

var pdf:f32;
let direction=qz(jG,&uv,&pdf);
(*lightSample).pdf=pdf;
(*lightSample).direction=direction;
(*lightSample).emission=textureLinear(envMap,uv).rgb;
(*lightSample).dist=INF;
}

fn loadLightSamplingTexel(iT:i32)->vec4f{
let width=rtUniform.lightSamplingTextureWidth;
return textureLoad(
lightSamplingData,
vec2i(iT%width,iT/width),
0
);
}

fn getEmissiveTriangle(index:i32)->EmissiveTriangle{
let offset=index* ${instanceIndices ? 7 : 6};
let a=loadLightSamplingTexel(offset);
let b=loadLightSamplingTexel(offset+1);
let c=loadLightSamplingTexel(offset+2);
let d=loadLightSamplingTexel(offset+3);
let e=loadLightSamplingTexel(offset+4);
let f=loadLightSamplingTexel(offset+5);
return EmissiveTriangle(
a.xyz,a.w,
b.xyz,b.w,
c.xyz,c.w,
d.xy,d.zw,e.xy,
e.zw,f.xy,f.zw
);
}

fn vh(index:i32)->LightChoice{
let data=loadLightSamplingTexel(rtUniform.lightChoiceTexelOffset+index);
return LightChoice(
data.x,
bitcast<i32>(data.y),
bitcast<i32>(data.z),
bitcast<i32>(data.w)
);
}

fn eH(oR:i32,index:i32)->LightChoice{
return vh(oR+index);
}

fn jl(
rnd:vec3f,
candidateIndex:u32,
candidateCount:u32
)->vec3f{
var kg=rnd;
let count=max(candidateCount,1u);
kg.z=(rnd.z+f32(min(candidateIndex,count-1u)))/
f32(count);
return kg;
}

fn nB(
triangle:EmissiveTriangle,${instanceIndices ? '\n  instanceIndex: i32,' : ''}
fC:vec3f,
jG:vec2f,
lightSample:ptr<function,LightSampleRec>
){
let vP=sqrt(jG.x);
let barycentric=vec3f(
1.0-vP,
vP*(1.0-jG.y),
vP*jG.y
);
let sA=
barycentric.x*triangle.p0+
barycentric.y*triangle.p1+
barycentric.z*triangle.p2;
let uv=
barycentric.x*triangle.uv0+
barycentric.y*triangle.uv1+
barycentric.z*triangle.uv2;
let cF=
barycentric.x*triangle.secondaryUv0+
barycentric.y*triangle.secondaryUv1+
barycentric.z*triangle.secondaryUv2;
let normal=normalize(cross(triangle.p1-triangle.p0,triangle.p2-triangle.p0));
(*lightSample).direction=sA-fC;
(*lightSample).dist=length((*lightSample).direction);
if((*lightSample).dist<=EPS){
(*lightSample).emission=vec3f(0.0);
(*lightSample).pdf=0.0;
return;
}
(*lightSample).direction/=(*lightSample).dist;
(*lightSample).normal=normal;
let pm=dot(normal,-(*lightSample).direction);
if(pm<=0.0){
(*lightSample).emission=vec3f(0.0);
(*lightSample).pdf=0.0;
return;
}
(*lightSample).emission=getMaterialEmission(
i32(triangle.materialIndex),uv,cF
);
${sharedGraphEmission ? `  (*lightSample).emission=mx_nee_lookup(i32(triangle.materialIndex),(*lightSample).emission);
` : graphEmission ? `  (*lightSample).emission=mx_emission(i32(triangle.materialIndex),uv*materialsBuffer[i32(triangle.materialIndex)].uvScale,cF*materialsBuffer[i32(triangle.materialIndex)].uvScale,sA,${instanceIndices ? 'instanceIndex' : '-1'},(*lightSample).emission);\n` : ''}  (*lightSample).selectionPmf=triangle.selectionPmf;
(*lightSample).pdf=triangle.selectionPmf*
((*lightSample).dist*(*lightSample).dist)/
max(triangle.area*pm,1e-8);
}

fn hy(
fC:vec3f,
rnd:vec3f,
oR:i32,
choiceCount:i32,
oQ:f32,
lightSample:ptr<function,LightSampleRec>
){
(*lightSample).emission=vec3f(0.0);
(*lightSample).pdf=0.0;
(*lightSample).selectionPmf=0.0;
(*lightSample).dist=INF;
(*lightSample).isDelta=false;
(*lightSample).sourceType=0u;
(*lightSample).sourceIndex=0xffffffffu;
if(choiceCount<=0){
return;
}

let lf=rnd.z*f32(choiceCount);
let column=min(i32(lf),choiceCount-1);
let kz=eH(oR,column);
let jI=select(
kz.aliasIndex,
column,
fract(lf)<kz.probability
);
let choice=eH(oR,jI);
if(USE_ENVMAP&&choice.sourceType== ${LIGHT_CHOICE_ENVIRONMENT}){
(*lightSample).sourceType=0u;
(*lightSample).sourceIndex=u32(choice.sourceIndex);
iO(rnd.xy,lightSample);
(*lightSample).selectionPmf=rtUniform.envLightPmf;
(*lightSample).pdf*=rtUniform.envLightPmf;
}
else if(choice.sourceType== ${LIGHT_CHOICE_ANALYTIC}){
(*lightSample).sourceType=2u;
(*lightSample).sourceIndex=u32(choice.sourceIndex);
let light=analyticLights[choice.sourceIndex];
sampleAnalyticLight(light,fC,rnd.xy,lightSample);
(*lightSample).selectionPmf=light.selectionPmf;
(*lightSample).pdf*=light.selectionPmf;
}
else if(HAS_SCENE_EMISSIVE_LIGHT&&choice.sourceType== ${LIGHT_CHOICE_EMISSIVE_TRIANGLE}){
(*lightSample).sourceType=1u;
(*lightSample).sourceIndex=u32(choice.sourceIndex);
nB(
getEmissiveTriangle(choice.sourceIndex),${instanceIndices ? "\n      i32(loadLightSamplingTexel(choice.sourceIndex*7+6).x)," : ""}
fC,
rnd.xy,
lightSample
);
}
(*lightSample).selectionPmf*=oQ;
(*lightSample).pdf*=oQ;
}

fn sampleLight(
fC:vec3f,
rnd:vec3f,
lightSample:ptr<function,LightSampleRec>,
uK:bool
){
hy(
fC,
rnd,
0,
rtUniform.lightChoiceCount,
1.0,
lightSample
);
}

fn oq(
fC:vec3f,
rnd:vec3f,
candidateIndex:u32,
candidateCount:u32,
lightSample:ptr<function,LightSampleRec>
){
${sharedGraphEmission ? '  mx_nee_candidate = candidateIndex;\n' : ''}  hy(
fC,
jl(rnd,candidateIndex,candidateCount),
0,
rtUniform.lightChoiceCount,
1.0,
lightSample
);
${sharedGraphEmission ? '  mx_nee_candidate = 0xffffffffu;\n' : ''}}
${sharedGraphEmission ? /* wgsl */ `
struct NeeGraphPoint{materialIndex:i32,instanceIndex:i32,uv:vec2f,uv1:vec2f,position:vec3f}

fn neeGraphPoint(rnd:vec3f,candidateIndex:u32,candidateCount:u32,point:ptr<function,NeeGraphPoint>)->bool{
let choiceCount=rtUniform.lightChoiceCount;
if(choiceCount<=0){return false;}
let kg=jl(rnd,candidateIndex,candidateCount);
let lf=kg.z*f32(choiceCount);
let column=min(i32(lf),choiceCount-1);
let kz=eH(0,column);
let choice=eH(0,select(kz.aliasIndex,column,fract(lf)<kz.probability));
if(!HAS_SCENE_EMISSIVE_LIGHT||choice.sourceType!= ${LIGHT_CHOICE_EMISSIVE_TRIANGLE}){return false;}
let triangle=getEmissiveTriangle(choice.sourceIndex);
let vP=sqrt(kg.x);
let b=vec3f(1.0-vP,vP*(1.0-kg.y),vP*kg.y);
let materialIndex=i32(triangle.materialIndex);
let scale=materialsBuffer[materialIndex].uvScale;
(*point).materialIndex=materialIndex;
(*point).instanceIndex= ${instanceIndices ? 'i32(loadLightSamplingTexel(choice.sourceIndex*7+6).x)' : '-1'};
(*point).uv=(b.x*triangle.uv0+b.y*triangle.uv1+b.z*triangle.uv2)*scale;
(*point).uv1=(b.x*triangle.secondaryUv0+b.y*triangle.secondaryUv1+b.z*triangle.secondaryUv2)*scale;
(*point).position=b.x*triangle.p0+b.y*triangle.p1+b.z*triangle.p2;
return true;
}
` : ''}`;
}
export default createSampleLightWgsl();
