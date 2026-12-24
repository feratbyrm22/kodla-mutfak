// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
import { uvProjectionConstants } from '../../materialConstants.js';
import { INSTANCE_VEC4_STRIDE } from '../../bvhAccel.js';
import pdm_displacementWgsl from './pdm_displacement.wgsl.js';
import { createIntersectionAlphaWgsl } from './intersectionAlpha.wgsl.js';
const displacementWgsl = pdm_displacementWgsl;
const flatIntersectCode = function () {
    return /* wgsl */ `
let hit=fW(o,d,tri,dU,gF,tMax);
if(hit.t>0.0){
let e1=tri.p1-tri.p0;
let e2=tri.p2-tri.p0;

let qM=normalize(cross(e1,e2));
let lh=i32(af(bitcast<i32>(oN.z)).x);
let jp=materialsBuffer[lh].doubleSided>0.5;
if(!doubleSided&&!jp&&dot(qM,d)>0.0){
continue;
}

hitNormal=qM;
tMax=hit.t;
sz=true;
qj=true;
hitPosition=o+tMax*d;
hitBarycentric=hit.barycentric;
}
`;
};
function getPDMDisplacmentCode(anyHit) {
    return /*wgsl */ `
let ml=qZ(
o,d,tMax,
tri.p0,tri.p1,tri.p2,
n0,n1,n2,
uv0,uv1,uv2,
displacementMapIndex,
getMapSize(displacementMapIndex),
minH,maxH,
hScale,
matData.displacementBias,
matData.displacementStepSize,
i32(matData.displacementUvProjection),
displacementUvProjectionScale,
${typeof anyHit === 'string' ? anyHit : anyHit ? 'true' : 'false'},
hM
);
`;
}
const displacementIntersectCode = function (anyHit, hasAnisotropyDirections) {
    return /* wgsl */ `
let hScale=oN.w;
let wx=bitcast<i32>(r3.w);

let materialIndex=i32(af(bitcast<i32>(oN.z)).x);
let matData=materialsBuffer[materialIndex];
let n0=normalize(vertexNormal(index.x));
let n1=normalize(vertexNormal(index.y));
let n2=normalize(vertexNormal(index.z));
if(matData.displacementMapIndex>=0.0&&matData.displacementBias!=0.0){
tri.p0+=n0*matData.displacementBias;
tri.p1+=n1*matData.displacementBias;
tri.p2+=n2*matData.displacementBias;
}
if(abs(hScale)>0.0&&wx>0){
let minH=f32(wx>>8)/255.0;
let maxH=f32(wx&0xff)/255.0;
let displacementUvProjectionScale=vec2f(matData.displacementUvProjectionScale);
let displacementMapIndex=i32(matData.displacementMapIndex);

var uv0=vertexUv(index.x);
var uv1=vertexUv(index.y);
var uv2=vertexUv(index.z);

${getPDMDisplacmentCode(anyHit)}

if(ml.t<tMax){
hitNormal=ml.normal;

tMax=ml.t;

hitBarycentric=ml.barycentric;
hitPosition=o+tMax*d;

bD=true;
sz=true;
qj=true;
}
}
else{
${flatIntersectCode()}
}
`;
};
const cwbvhTraversalWgsl = /* wgsl */ `
fn bo(value:u32)->vec4f{
return vec4f(
f32(value&0xffu),
f32((value>>8u)&0xffu),
f32((value>>16u)&0xffu),
f32(value>>24u)
);
}

fn lD(value:u32)->u32{
return(bitcast<u32>(f32(value))>>23u)-127u;
}

fn pT(value:u32)->u32{
return(bitcast<u32>(f32(value))>>23u)-127u;
}

fn qh(
node:i32,
wm:i32,
n0:vec4f,
o:vec3f,
invD:vec3f,
tMax:f32
)->u32{
let i=node+wm;
let n2=bvhBuffer[i+2];
let n3=bvhBuffer[i+3];
let n4=bvhBuffer[i+4];
let header=bitcast<u32>(n0.w);
let tY=bitcast<i32>((header&0xffu)<<24u)>>24;
let tZ=bitcast<i32>(((header>>8u)&0xffu)<<24u)>>24;
let ua=bitcast<i32>(((header>>16u)&0xffu)<<24u)>>24;
let ih=vec3f(
bitcast<f32>(u32(tY+127)<<23u),
bitcast<f32>(u32(tZ+127)<<23u),
bitcast<f32>(u32(ua+127)<<23u)
);
let padding=ff(invD,o);
let eN=(n0.xyz-o)*invD;
let cX=ih*invD;

let wS=bitcast<vec4u>(n2);
let wU=bitcast<vec4u>(n3);
let wV=bitcast<vec4u>(n4);
let negative=invD<vec3f(0.0);
let yI=select(wS.xy,wU.zw,negative.x);
let zS=select(wU.zw,wS.xy,negative.x);
let yJ=select(wS.zw,wV.xy,negative.y);
let zT=select(wV.xy,wS.zw,negative.y);
let yK=select(wU.xy,wV.zw,negative.z);
let zU=select(wV.zw,wU.xy,negative.z);

let AH=max(
max(
bo(yI.x)*cX.x+eN.x-vec4f(padding.x),
bo(yJ.x)*cX.y+eN.y-vec4f(padding.y)
),
bo(yK.x)*cX.z+eN.z-vec4f(padding.z)
);
let AB=min(
min(
bo(zS.x)*cX.x+eN.x+vec4f(padding.x),
bo(zT.x)*cX.y+eN.y+vec4f(padding.y)
),
bo(zU.x)*cX.z+eN.z+vec4f(padding.z)
);
let AI=max(
max(
bo(yI.y)*cX.x+eN.x-vec4f(padding.x),
bo(yJ.y)*cX.y+eN.y-vec4f(padding.y)
),
bo(yK.y)*cX.z+eN.z-vec4f(padding.z)
);
let AC=min(
min(
bo(zS.y)*cX.x+eN.x+vec4f(padding.x),
bo(zT.y)*cX.y+eN.y+vec4f(padding.y)
),
bo(zU.y)*cX.z+eN.z+vec4f(padding.z)
);

let yE=(AH<=min(AB,vec4f(tMax)))&(AB>vec4f(0.0));
let yF=(AI<=min(AC,vec4f(tMax)))&(AC>vec4f(0.0));
return select(0u,1u,yE.x)
|select(0u,2u,yE.y)
|select(0u,4u,yE.z)
|select(0u,8u,yE.w)
|select(0u,16u,yF.x)
|select(0u,32u,yF.y)
|select(0u,64u,yF.z)
|select(0u,128u,yF.w);
}

`;
function getBVHTraverseCode(handleHitCode, hasDisplacement, anyHit, blasLayoutMask, hasAnisotropyDirections, skipTriangleCode = '', perInstanceBounds = false) {
    const intersectTriangles = /* wgsl */ `
let oN=instancesBuffer[insIdx* ${INSTANCE_VEC4_STRIDE}];
let vertexOffset=vec3i(bitcast<i32>(oN.y));
for(var k=0;k<primitiveCount;k++){
let triangleIndex=primitiveOffset+k;
${skipTriangleCode}
if(bounces>0&&triangleIndex==ez&&insIdx==ey){
continue;
}

let r3=bvhBuffer[triangleIndex];
let index=bitcast<vec3i>(r3.xyz)+vertexOffset;
var tri=fj(
vertexPosition(index.x),
vertexPosition(index.y),
vertexPosition(index.z)
);
var qj=false;

${hasDisplacement
        ? displacementIntersectCode(anyHit, hasAnisotropyDirections)
        : flatIntersectCode()}
if(qj){
${handleHitCode}
}
}
`;
    return /* wgsl */ `
var d=ray.d;
var o=ray.o;
var jQ=-1;
${perInstanceBounds ? 'let worldInvD = traversalInverse(ray.d);\nvar invD = worldInvD;' : 'var invD = traversalInverse(d);'}
var bD=false;
var sz=false;
var hitPosition:vec3f;
var hitNormal:vec3f;
var hitBarycentric:vec3f;

if(bQ(o,bvhBuffer[0].xyz,bvhBuffer[1].xyz,invD,tMax)>0.0){
jQ=0;
nF[0]=0;
}
while(jQ>=0){
let vR=nF[jQ];
jQ--;
o=ray.o;
d=ray.d;
invD=traversalInverse(d);

let As=bvhBuffer[vR];
let fa=bitcast<i32>(As.w);
if(fa>=0){
let left=vR+2;
let right=fa;
let d0=bQ(
o,
bvhBuffer[left].xyz,
bvhBuffer[left+1].xyz,
invD,
tMax
);
let d1=bQ(
o,
bvhBuffer[right].xyz,
bvhBuffer[right+1].xyz,
invD,
tMax
);

if(d0>d1){
if(d0>0.0){jQ++;nF[jQ]=left;}
if(d1>0.0){jQ++;nF[jQ]=right;}
}
else{
if(d1>0.0){jQ++;nF[jQ]=right;}
if(d0>0.0){jQ++;nF[jQ]=left;}
}
}
else{
let te=-fa;

for(
var nZ=te-1;
nZ>=0;
nZ--
){
let oa=bvhBuffer[vR+2+nZ];
let insIdx=bitcast<i32>(oa.x);
${perInstanceBounds ? /* wgsl */ `      
let box=bitcast<i32>(oa.w);
if(bQ(ray.o,bvhBuffer[box].xyz,bvhBuffer[box+1].xyz,worldInvD,tMax)<=0.0){
continue;
}
` : ''}      let zk=bitcast<i32>(oa.y);
let oN=instancesBuffer[insIdx* ${INSTANCE_VEC4_STRIDE}];
let w2l=mat4x4<f32>(
instancesBuffer[insIdx* ${INSTANCE_VEC4_STRIDE} +1],
instancesBuffer[insIdx* ${INSTANCE_VEC4_STRIDE} +2],
instancesBuffer[insIdx* ${INSTANCE_VEC4_STRIDE} +3],
instancesBuffer[insIdx* ${INSTANCE_VEC4_STRIDE} +4]
);
o=(w2l*vec4f(ray.o,1.0)).xyz;
d=(w2l*vec4f(ray.d,0.0)).xyz;
invD=traversalInverse(d);
dU=maxDimension(abs(d));
gF=nX(d,dU);

let fU=bitcast<u32>(oN.x);
let hj=fU>>30u;
let blasOffset=i32(fU&0x3fffffffu);
let bufferOff=rtUniform.blasOffset;

${(blasLayoutMask & 8) !== 0 ? /* wgsl */ `
if(hj==3u){

var rl=-1;
var ut=0u;
var mo=0u;

var eq=0x80000000u;
let yi=select(0u,4u,d.x<0.0)
|select(0u,2u,d.y<0.0)
|select(0u,1u,d.z<0.0);
let sB=7u-yi;

while(ut<4096u){
ut++;

let internalMask=eq&0xffu;
let st=
lD(eq>>24u)+24u;
eq&=~(1u<<st);
if((eq&0xff000000u)!=0u){
rl++;

va[rl]=vec2u(mo,eq);
}

let slot=(st-24u)^sB;
let pd=(1u<<slot)-1u;
let relativeIndex=countOneBits(internalMask&pd);
let uW=mo+relativeIndex;
let node=blasOffset+i32(uW*5u);
let kl=bvhBuffer[node+bufferOff];
let xE=qh(
node,bufferOff,kl,o,invD,tMax
);

eq=0u;
if(xE!=0u){
let fR=bvhBuffer[node+bufferOff+1];
let ug=bitcast<u32>(kl.w)>>24u;
var wu=0u;
var kZ=xE;
while(kZ!=0u){
let tT=lD(kZ);
kZ&=~(1u<<tT);
let vw=select(
bitcast<u32>(fR.z),
bitcast<u32>(fR.w),
tT>=4u
);
let wd=
(vw>>((tT&3u)*8u))&0xffu;
let ko=wd&0x1fu;
let zj=select(
ko,
ko^sB,
ko>=24u
);
let yO=(wd>>5u)&0x7u;
wu|=yO<<zj;
}

mo=bitcast<u32>(fR.x);
eq=(wu&0xff000000u)|ug;
let qG=bitcast<u32>(fR.y);
var qH=wu&0x00ffffffu;
while(qH!=0u){
let pL=pT(qH);
qH&=~(1u<<pL);
let primitiveCount=1;
let primitiveOffset=bufferOff+blasOffset
+i32(qG+pL);
${intersectTriangles}
}
}

if((eq&0xff000000u)!=0u){continue;}
if(rl>=0){
let sD=va[rl];
mo=sD.x;
eq=sD.y;
rl--;
}
else{break;}
}
}
` : ''}

var dW=-1;
if(hj!=3u){
dW=0;

gL[0]=zk;
}

while(dW>=0){

let node=gL[dW];
dW--;
var primitiveCount=0;
var primitiveOffset=0;

${(blasLayoutMask & 4) !== 0 ? /* wgsl */ `
if(hj==2u){
let i=node+bufferOff;
let zo=bvhBuffer[i];
let zp=bvhBuffer[i+1];
let zq=bvhBuffer[i+2];
let zr=bvhBuffer[i+3];
primitiveCount=i32(bitcast<u32>(zq.w));
if(primitiveCount>0){
primitiveOffset=bufferOff+blasOffset
+i32(bitcast<u32>(zr.w));
}
else{
let left=blasOffset+i32(bitcast<u32>(zo.w)*4u);
let right=blasOffset+i32(bitcast<u32>(zp.w)*4u);
let qk=bQ(
o,zo.xyz,zp.xyz,invD,tMax
);
let pf=bQ(
o,zq.xyz,zr.xyz,invD,tMax
);
if(qk>pf){
if(qk>0.0){
dW++;gL[dW]=left;
}
if(pf>0.0){
dW++;gL[dW]=right;
}
}
else{
if(pf>0.0){
dW++;gL[dW]=right;
}
if(qk>0.0){
dW++;gL[dW]=left;
}
}
}
}
` : ''}
${(blasLayoutMask & 2) !== 0 ? /* wgsl */ `
if(hj==1u){
let iG=bitcast<u32>(node);
if((iG&0x80000000u)!=0u){
primitiveCount=i32((iG>>23u)&0xffu);
primitiveOffset=bufferOff+blasOffset
+i32(iG&0x007fffffu);
}
else{
let i=node+bufferOff;
let xM=bvhBuffer[i];
let tO=bvhBuffer[i+1];
let rY=bvhBuffer[i+2];
let pO=bvhBuffer[i+3];
let nodeMin=xM.xyz;
let eh=vec3f(xM.w,tO.x,tO.y);
let nK=array<u32,4>(
bitcast<u32>(tO.z),bitcast<u32>(tO.w),
bitcast<u32>(rY.x),bitcast<u32>(rY.y)
);

let negative=invD<vec3f(0.0);
let yI=unpack4x8unorm(bitcast<u32>(select(rY.z,pO.y,negative.x)));
let zS=unpack4x8unorm(bitcast<u32>(select(pO.y,rY.z,negative.x)));
let yJ=unpack4x8unorm(bitcast<u32>(select(rY.w,pO.z,negative.y)));
let zT=unpack4x8unorm(bitcast<u32>(select(pO.z,rY.w,negative.y)));
let yK=unpack4x8unorm(bitcast<u32>(select(pO.x,pO.w,negative.z)));
let zU=unpack4x8unorm(bitcast<u32>(select(pO.w,pO.x,negative.z)));
let padding=ff(invD,o);
let ox=max(
max(
(nodeMin.x+yI*eh.x-o.x)*invD.x-vec4f(padding.x),
(nodeMin.y+yJ*eh.y-o.y)*invD.y-vec4f(padding.y)
),
(nodeMin.z+yK*eh.z-o.z)*invD.z-vec4f(padding.z)
);
let uq=min(
min(
(nodeMin.x+zS*eh.x-o.x)*invD.x+vec4f(padding.x),
(nodeMin.y+zT*eh.y-o.y)*invD.y+vec4f(padding.y)
),
(nodeMin.z+zU*eh.z-o.z)*invD.z+vec4f(padding.z)
);
var distance=select(uq,ox,ox>vec4f(0.0));
distance=select(
distance,
vec4f(-1.0),
ox>min(uq,vec4f(tMax))
);
var fk=array<f32,4>(
distance.x,
distance.y,
distance.z,
distance.w
);

for(var order=0;order<4;order++){
var ec=-1.0;
var eo=-1;
for(var child=0;child<4;child++){
if(
nK[child]!=0u&&
fk[child]>ec
){
ec=fk[child];
eo=child;
}
}
if(eo>=0&&ec>0.0){
let pl=nK[eo];
var kx=bitcast<i32>(pl);
if((pl&0x80000000u)==0u){
kx+=blasOffset;
}
dW++;
gL[dW]=kx;
fk[eo]=-1.0;
}
}
}
}
` : ''}
${(blasLayoutMask & 1) !== 0 ? /* wgsl */ `
if(hj==0u){
let i=node+bufferOff;
let r1=bvhBuffer[i];
let bj=bitcast<i32>(r1.w);

if(bj>=0){
let left=node+2;
let right=bj+blasOffset;
let d0=bQ(
o,
bvhBuffer[left+bufferOff].xyz,
bvhBuffer[left+1+bufferOff].xyz,
invD,
tMax
);
let d1=bQ(
o,
bvhBuffer[right+bufferOff].xyz,
bvhBuffer[right+1+bufferOff].xyz,
invD,
tMax
);

if(d0>d1){
if(d0>0.0){
dW++;gL[dW]=left;

}
if(d1>0.0){
dW++;gL[dW]=right;

}
}
else{
if(d1>0.0){
dW++;gL[dW]=right;

}
if(d0>0.0){
dW++;gL[dW]=left;

}
}
}
else{
primitiveCount=-bj;
primitiveOffset=i+2;
}
}
` : ''}
if(primitiveCount>0){
${intersectTriangles}
}
}
}
}
}

`;
}
/** One traversal body for camera/continuation and NEE/catcher rays. Opacity
 * stays inside the query: no BVH cursor or hit record crosses a shading yield. */
function createUnifiedSceneQuery(hasDisplacement, hasAnisotropyDirections, perInstanceBounds) {
    return /* wgsl */ `
fn sl(ray:Ray,si:ptr<function,SurfaceInteraction>,bounces:i32,doubleSided:bool,hM:bool,mode:i32,maximum:f32,ez:i32,ey:i32)->bool{
if(mode==0){(*si).hit=false;}
if(rtUniform.isEmpty>0){return false;}
let jK=min(max(maximum,0.0),RAY_MAX_DISTANCE);
var tMax=select(RAY_MAX_DISTANCE,jK,mode==1);
var dU:i32;var gF:vec3f;
var fo:vec3i;var kb:fj;var ah:i32;
${getBVHTraverseCode(/* wgsl */ `
if(mode==1){
if(!HAS_ALPHA||kn(i32(af(bitcast<i32>(oN.z)).x),index,hitBarycentric,hitPosition,hitNormal,triangleIndex,insIdx)){return true;}
tMax=jK;
}else{
(*si).triangleIndex=triangleIndex;kb=tri;fo=index;ah=insIdx;
}
`, hasDisplacement, 'mode == 1', 1, hasAnisotropyDirections, '', perInstanceBounds)}
if(sz&&mode==0){
iu(si,kb,hitBarycentric,fo,bD,ah,hitNormal,hitPosition,-1);
}
return false;
}
`;
}
// Raw first-hit contract for native diagnostics. Reuse the same traversal and
// triangle tests without surface completion or any integrator/alpha sampling.
export function createSceneHitQueryWgsl(hasAnisotropyDirections = false) {
    return /* wgsl */ `
struct sp{
hit:bool,instance:i32,record:i32,t:f32,barycentric:vec3f,
}
fn yk(ray:Ray)->sp{
var result:sp;
result.instance=-1;result.record=-1;result.t=RAY_MAX_DISTANCE;
if(rtUniform.isEmpty>0){return result;}
let bounces=0;
let doubleSided=false;
let hM=false;
let ez=-1;
let ey=-1;
var tMax=RAY_MAX_DISTANCE;
var dU:i32;
var gF:vec3f;
${getBVHTraverseCode(`
result.hit=true;result.instance=insIdx;result.record=triangleIndex;
result.t=tMax;result.barycentric=hitBarycentric;
`, false, false, 1, hasAnisotropyDirections)}
return result;
}
`;
}
export function createSceneIntersectionsWgsl({ perInstanceBounds = false, compactVertices = false, hasDisplacement, hasAnisotropyDirections = true, hasCoatNormals = false, blasLayoutMask = 1, materialHooks = {}, closestName = 'intersectScene', shadowName = 'intersectSceneShadow', bevelName = 'intersectSceneBevel', closestHitHook = '' }) {
    return /* wgsl */ `
fn ${closestName}(ray:Ray,si:ptr<function,SurfaceInteraction>,bounces:i32,doubleSided:bool,hM:bool){

(*si).hit=false;

if(rtUniform.isEmpty>0){
return;
}

var tMax=RAY_MAX_DISTANCE;
var dU:i32;
var gF:vec3f;

var fo:vec3i;
var kb:fj;
var ah:i32;
var ez:i32=(*si).triangleIndex;
let ey=(*si).instanceIndex;

${getBVHTraverseCode(`
(*si).triangleIndex=triangleIndex;
kb=tri;
fo=index;
ah=insIdx;
`, hasDisplacement, false, blasLayoutMask, hasAnisotropyDirections, '', perInstanceBounds)}

${closestHitHook}  if(sz){
iu(
si,
kb,
hitBarycentric,
fo,
bD,
ah,
hitNormal,
hitPosition,
-1
);
}
}

fn ${bevelName}(ray:Ray,si:ptr<function,SurfaceInteraction>,instanceIndex:i32,maxDistance:f32){
(*si).hit=false;

if(rtUniform.isEmpty>0){
return;
}

let bounces=0;
let doubleSided=true;
let hM=false;
var tMax=maxDistance;
var dU:i32;
var gF:vec3f;
var fo:vec3i;
var kb:fj;
var ah:i32;
var ez:i32=-1;
let ey=instanceIndex;

${getBVHTraverseCode(`
(*si).triangleIndex=triangleIndex;
kb=tri;
fo=index;
ah=insIdx;
`, hasDisplacement, false, blasLayoutMask, hasAnisotropyDirections, `
if(insIdx!=instanceIndex){
continue;
}
`, perInstanceBounds)}

if(sz){
(*si).instanceIndex=ah;
(*si).normal=hitNormal;
(*si).position=hitPosition;
(*si).materialIndex=i32(af(bitcast<i32>(instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE}].z)).x);
hH(
si,
kb,
hitBarycentric,
fo,
bD,
-1
);

let l2w=mat4x4<f32>(
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +5],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +6],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +7],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +8]
);
let w2l=mat4x4<f32>(
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +1],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +2],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +3],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +4]
);
let aH=transpose(mat3x3<f32>(
w2l[0].xyz,
w2l[1].xyz,
w2l[2].xyz
));
(*si).faceNormal=normalize(aH*hitNormal);
(*si).vertexNormal=normalize(aH*(*si).vertexNormal);
(*si).normal=normalize(aH*(*si).normal);
${hasCoatNormals ? /* wgsl */ `  (*si).coatNormal=normalize(aH*(*si).coatNormal);` : ''}
if(USE_TANGENT&&dot((*si).tangent,(*si).tangent)>0.0){
(*si).tangent=normalize((l2w*vec4f((*si).tangent,0.0)).xyz);
}
${hasAnisotropyDirections ? /* wgsl */ `
(*si).directionTangent=(l2w*vec4f((*si).directionTangent,0.0)).xyz;
(*si).directionBitangent=(l2w*vec4f((*si).directionBitangent,0.0)).xyz;
(*si).geometryTangent=(l2w*vec4f((*si).geometryTangent,0.0)).xyz;
(*si).geometryBitangent=(l2w*vec4f((*si).geometryBitangent,0.0)).xyz;
` : /* wgsl */ ``}
(*si).shadowOffset=(l2w*vec4f((*si).shadowOffset,0.0)).xyz;
(*si).position=(l2w*vec4((*si).position,1.0)).xyz;
}
}

fn ${shadowName}(ray:Ray,lightDistance:f32,kA:i32,tm:i32)->bool{
if(rtUniform.isEmpty>0){
return false;
}

let doubleSided=true;
let jK=min(max(lightDistance,0.0),RAY_MAX_DISTANCE);
var tMax=jK;
var dU:i32;
var gF:vec3f;

let bounces=1;
var hM=false;
var ez:i32=kA;
let ey=tm;

${getBVHTraverseCode(
    /*wgsl */ `
var kd=true;

if(kd){
if(HAS_ALPHA){
let materialIndex=i32(af(bitcast<i32>(oN.z)).x);
if(!kn(
materialIndex,
index,
hitBarycentric,
hitPosition,
hitNormal${compactVertices ? ', triangleIndex' : ''}${materialHooks.graph?.opacity ? ', insIdx' : ''}
)){

tMax=jK;
kd=false;
}
}
}
if(kd){
return true;
}
`, hasDisplacement, true, blasLayoutMask, hasAnisotropyDirections, '', perInstanceBounds)}

return false;
}

`;
}
export default function getIntersectCode({ perInstanceBounds = false, compactVertices = false, hasDisplacement, hasAnisotropyDirections = true, hasCoatNormals = false, blasLayoutMask = 1, sceneIntersections = '', materialHooks = {}, queryPoints = false }) {
    return /*wgsl*/ `
var<private>nF:array<i32,TLAS_STACK_SIZE>;
var<private>gL:array<i32,BLAS_STACK_SIZE>;
${(blasLayoutMask & 8) !== 0 ? /* wgsl */ `var<private>va:array<vec2u,BLAS_STACK_SIZE>;` : ''}

${hasDisplacement ? displacementWgsl : ''}
${(blasLayoutMask & 8) !== 0 ? cwbvhTraversalWgsl : ''}

struct fj{
p0:vec3f,
p1:vec3f,
p2:vec3f,
};

fn hK(rad:f32,pos:vec3f,r:Ray)->f32{
let op:vec3f=pos-r.o;
let eps:f32=0.001;
let b:f32=dot(op,r.d);
var det:f32=b*b-dot(op,op)+rad*rad;
if(det<0.0){
return INF;
}

det=sqrt(det);
let t1:f32=b-det;
if(t1>eps){
return t1;
}

let t2:f32=b+det;
if(t2>eps){
return t2;
}

return INF;
}

fn oX(pos:vec3f,u:vec3f,v:vec3f,n:vec3f,r:Ray)->f32{
let dt:f32=dot(r.d,n);
let t:f32=(dot(n,pos)-dot(n,r.o))/dt;

if(t>EPS){
let p:vec3f=r.o+r.d*t;
let vi:vec3f=p-pos;
let a1:f32=dot(u/dot(u,u),vi);
if(a1>=0.0&&a1<=1.0){
let a2:f32=dot(v/dot(v,v),vi);
if(a2>=0.0&&a2<=1.0){
return t;
}
}
}

return INF;
}

fn sphereSolidAnglePdf(origin:vec3f,center:vec3f,radius:f32)->f32{
let ao=distance(origin,center);
if(ao<=radius){return INV4PI;}
let sinThetaMaxSquared=min(1.0,radius*radius/(ao*ao));
let cosThetaMax=sqrt(max(0.0,1.0-sinThetaMaxSquared));

let oneMinusCosThetaMax=sinThetaMaxSquared/(1.0+cosThetaMax);
return 1.0/max(TWOPI*oneMinusCosThetaMax,1e-8);
}

fn iD(r:Ray,light:Light,lightSample:ptr<function,LightSampleRec>)->f32{

var d:f32=INF;
(*lightSample).direction=r.d;
(*lightSample).normal=-r.d;
(*lightSample).dist=INF;
(*lightSample).pdf=0.0;
(*lightSample).emission=vec3f(0.0);
(*lightSample).isDelta=false;
var u=light.u;
var v=light.v;
var bM=i32(light.litType);

if(HAS_SCENE_RECT_LIGHT&&bM==RECT_LIGHT){

var pos=light.position-u*0.5-v*0.5;
var normal=normalize(cross(u,v));
if(dot(normal,r.d)>0.0){ 
return INF;
}

d=oX(pos,u,v,normal,r);
if(d<0.0){
d=INF;
}
else{
var cw:f32=dot(-r.d,normal);
let spread=light.radiusOrSpread;
if(cw>=cos(spread*PI/2.0)){
(*lightSample).direction=r.d;
(*lightSample).normal=normal;
(*lightSample).dist=d;
(*lightSample).pdf=(d*d)/(light.area*cw);
(*lightSample).emission=light.emission;
(*lightSample).isDelta=false;
}
else{
d=INF;
}
}
}

else if(HAS_SCENE_DISK_LIGHT&&bM==DISK_LIGHT){
let normal=normalize(cross(u,v));
if(dot(normal,r.d)>=0.0){return INF;}
d=dot(light.position-r.o,normal)/dot(normal,r.d);
let hit=r.o+r.d*d-light.position;let radius=max(length(u),1e-8);
if(d<=EPS||dot(hit,hit)>radius*radius){return INF;}
let cosine=dot(-r.d,normal);(*lightSample).direction=r.d;(*lightSample).normal=normal;(*lightSample).dist=d;
(*lightSample).pdf=d*d/max(light.area*cosine,1e-8);(*lightSample).emission=light.emission;
}

else if(HAS_SCENE_CYLINDER_LIGHT&&bM==CYLINDER_LIGHT){
let axis=normalize(u);let xX=.5*length(u);let oc=r.o-light.position;
let rd=r.d-axis*dot(r.d,axis);let od=oc-axis*dot(oc,axis);
let a=dot(rd,rd);let b=dot(od,rd);let c=dot(od,od)-light.radiusOrSpread*light.radiusOrSpread;
let aT=b*b-a*c;if(a<=1e-12||aT<0.0){return INF;}
let root=sqrt(aT);let near=(-b-root)/a;let far=(-b+root)/a;d=select(far,near,near>EPS);
let wX=dot(oc+r.d*d,axis);if(d<=EPS||abs(wX)>xX){return INF;}
let hit=r.o+r.d*d;let normal=normalize(hit-light.position-axis*wX);let cosine=dot(-r.d,normal);
if(cosine<=0.0){return INF;}(*lightSample).direction=r.d;(*lightSample).normal=normal;(*lightSample).dist=d;
(*lightSample).pdf=d*d/max(light.area*cosine,1e-8);(*lightSample).emission=light.emission;
}

else if(HAS_SCENE_SPHERE_LIGHT&&bM==SPHERE_LIGHT){
if(light.radiusOrSpread<=0.0){
let lp=light.position-r.o;
let projection=dot(lp,r.d);
let bi=lp-projection*r.d;
if(projection<=EPS||dot(bi,bi)>1e-8){
return INF;
}
d=projection;
(*lightSample).direction=r.d;
(*lightSample).normal=-r.d;
(*lightSample).dist=d;
(*lightSample).pdf=1.0;
(*lightSample).isDelta=true;
}
else{
d=hK(light.radiusOrSpread,light.position,r);
(*lightSample).isDelta=false;
if(d>0.0&&d!=INF){
(*lightSample).direction=r.d;
(*lightSample).dist=d;
(*lightSample).normal=normalize(
r.o+r.d*d-light.position
);
(*lightSample).pdf=sphereSolidAnglePdf(
r.o,
light.position,
light.radiusOrSpread
);
}
}
if(d<0.0){
d=INF;
}
else{
(*lightSample).direction=r.d;
(*lightSample).dist=d;
(*lightSample).emission=select(
light.emission,
light.emission/max(d*d,1e-8),
light.radiusOrSpread<=0.0
);
}
}

else if(HAS_SCENE_SPOT_LIGHT&&bM==SPOT_LIGHT){
if(light.radiusOrSpread<=0.0){
let lp=light.position-r.o;
let projection=dot(lp,r.d);
let bi=lp-projection*r.d;
if(projection<=EPS||dot(bi,bi)>1e-8){
return INF;
}
d=projection;
(*lightSample).direction=r.d;
(*lightSample).normal=-r.d;
(*lightSample).dist=d;
(*lightSample).pdf=1.0;
(*lightSample).isDelta=true;
}
else{
d=hK(light.radiusOrSpread,light.position,r);
(*lightSample).isDelta=false;
}
if(d!=INF){
let zt=r.o+d*r.d;
let oh=evaluateSpotEmissionMultiplier(light,normalize(r.o-zt));
if(oh<=0.0){return INF;}
if(light.radiusOrSpread>0.0){
(*lightSample).direction=r.d;
(*lightSample).dist=d;
(*lightSample).normal=normalize(
r.o+r.d*d-light.position
);
(*lightSample).pdf=sphereSolidAnglePdf(r.o,light.position,light.radiusOrSpread);
}
(*lightSample).emission=light.emission*oh*select(
1.0,
1.0/max(d*d,1e-8),
light.radiusOrSpread<=0.0
);
}
}

else if(bM!=RECT_LIGHT&&bM!=SPHERE_LIGHT&&bM!=SPOT_LIGHT){

d=INF;
}

return d;
}

fn fA(m0:vec3i,m1:vec3i,m2:vec3i,bary:vec3f)->i32{
let m00=af(m0.x);
let m01=af(m0.y);
let m02=af(m0.z);
let m10=af(m1.x);
let m11=af(m1.y);
let m12=af(m1.z);
let m20=af(m2.x);
let m21=af(m2.y);
let m22=af(m2.z);
var w00=m00.y*bary.x;
var w01=m01.y*bary.x;
var w02=m02.y*bary.x;
var w10=m10.y*bary.y;
var w11=m11.y*bary.y;
var w12=m12.y*bary.y;
var w20=m20.y*bary.z;
var w21=m21.y*bary.z;
var w22=m22.y*bary.z;

var hB=w00+w01+w02+w10+w11+w12+w20+w21+w22;

w00=w00/hB;
w01=w01/hB+w00;
w02=w02/hB+w01;
w10=w10/hB+w02;
w11=w11/hB+w10;
w12=w12/hB+w11;
w20=w20/hB+w12;
w21=w21/hB+w20;
w22=w22/hB+w21;

let rand=cm(0u);
var oY:f32;
if(rand<w00){
oY=m00.x;
}else if(rand<w01){
oY=m01.x;
}else if(rand<w02){
oY=m02.x;
}else if(rand<w10){
oY=m10.x;
}else if(rand<w11){
oY=m11.x;
}else if(rand<w12){
oY=m12.x;
}else if(rand<w20){
oY=m20.x;
}else if(rand<w21){
oY=m21.x;
}else{
oY=m22.x;
}
return i32(oY);
}

fn nt(
lE:i32,
index:vec3i,
bary:vec3f${compactVertices ? ', record: i32' : ''}
)->i32{
${compactVertices ? /* wgsl */ `return pM(lE,record);` : /* wgsl */ `
let m0=vec3i(attrBuffers[index.x*ATTR_STRIDE+MATERIALINDEX_OFF]${hasAnisotropyDirections ? '.xyz' : ''});
let m1=vec3i(attrBuffers[index.y*ATTR_STRIDE+MATERIALINDEX_OFF]${hasAnisotropyDirections ? '.xyz' : ''});
let m2=vec3i(attrBuffers[index.z*ATTR_STRIDE+MATERIALINDEX_OFF]${hasAnisotropyDirections ? '.xyz' : ''});
if(m0.x>0||m1.x>0||m2.x>0){
return fA(m0,m1,m2,bary);
}
return lE;
`}
}

${hasAnisotropyDirections ? /* wgsl */ `
fn eJ(normal:vec3f,dp1:vec3f,dp2:vec3f,pW:vec2f,pX:vec2f,input:vec4f)->mat2x3f{
let determinant=pW.x*pX.y-pW.y*pX.x;
var t=input.xyz;
var b=vec3f(0.0);

var sign=select(input.w,0.0,abs(input.w)>1.5);
if(abs(determinant)>1e-12){
let dt=(dp1*pX.y-dp2*pW.y)/determinant;
let db=(dp2*pW.x-dp1*pX.x)/determinant;
if(dot(t,t)<1e-8){t=dt;}
if(sign==0.0){sign=select(1.0,-1.0,dot(cross(normal,dt),db)<0.0);}
}
t-=normal*dot(normal,t);
if(dot(t,t)<1e-8){
let iR=select(-1.0,1.0,normal.z>=0.0);
let factor=-1.0/(iR+normal.z);
let xy=normal.x*normal.y*factor;
t=vec3f(1.0+iR*normal.x*normal.x*factor,iR*xy,-iR*normal.x);
b=vec3f(xy,iR+normal.y*normal.y*factor,-normal.y);
}
else{t=normalize(t);b=normalize(cross(normal,t));}
return mat2x3f(t,b*select(1.0,-1.0,sign<0.0));
}

` : /* wgsl */ ``}
fn hH(
si:ptr<function,SurfaceInteraction>,
tri:fj,
bary:vec3f,
index:vec3i,
bD:bool,
fI:i32
){
(*si).hit=true;

let material=materialsBuffer[(*si).materialIndex];
let uvProjection=i32(material.uvProjection);

let i0=index.x;
let i1=index.y;
let i2=index.z;
(*si).vertexColor=vec3f(1.0);
if(USE_VERTEX_COLOR){
(*si).vertexColor=bary.x*vertexColor(i0)
+bary.y*vertexColor(i1)
+bary.z*vertexColor(i2);
}
let qS=uvProjection== ${uvProjectionConstants.spherical};

var normal:vec3f=(*si).normal;
var hs:vec3f;
var n0=vec3f(0.0);
var n1=vec3f(0.0);
var n2=vec3f(0.0);

if(!bD||qS){
n0=vertexNormal(i0);
n1=vertexNormal(i1);
n2=vertexNormal(i2);
hs=normalize(bary.x*n0+bary.y*n1+bary.z*n2);
if(!bD){
normal=hs;
}
}

var uv:vec2f;
var uv0:vec2f;
var uv1:vec2f;
var uv2:vec2f;
var cF=vec2f(0.0);
if(USE_UV){
uv0=vertexUv(i0);
uv1=vertexUv(i1);
uv2=vertexUv(i2);
uv=bary.x*uv0+bary.y*uv1+bary.z*uv2;
if(USE_UV1){
let secondaryUv0=vertexUv1(i0);
let secondaryUv1=vertexUv1(i1);
let secondaryUv2=vertexUv1(i2);
cF=bary.x*secondaryUv0
+bary.y*secondaryUv1
+bary.z*secondaryUv2;
}
}

if(USE_TANGENT){
let t0=gA(i0).xyz;
let t1=gA(i1).xyz;
let t2=gA(i2).xyz;
(*si).tangent=normalize(bary.x*t0+bary.y*t1+bary.z*t2);
}

if(fI>=0){
(*si).materialIndex=fI;
}
else{
(*si).materialIndex=nt(
(*si).materialIndex,
index,
bary${compactVertices ? ', (*si).triangleIndex' : ''}
);
}

if(uvProjection>0){

uv=gW(uvProjection,(*si).position,select(normal,hs,qS));
cF=uv;
}

uv=uv*material.uvScale;
cF=cF*material.uvScale;

if(uvProjection== ${uvProjectionConstants.triplanar}){
uv=fract(uv);
}

${hasAnisotropyDirections ? /* wgsl */ `
${hasCoatNormals ? /* wgsl */ `  (*si).coatNormal=normal;` : ''}
let directionMaterial=materialsBuffer[(*si).materialIndex];
if(${materialHooks.graph ? `directionMaterial._padding1 ${materialHooks.graph.interpreter ? "!=" : ">"} 0.0|| ` : ""}directionMaterial.anisotropyMapIndex>=0.0${materialHooks.materialXNormals ? " || fract(directionMaterial.normalMapIndex) > 0.25" : ""} ||directionMaterial.specularAnisotropyRotation!=0.0||directionMaterial.coatAnisotropyRotation!=0.0${hasCoatNormals ? " || directionMaterial.coatWeight > 0.0" : ""}){
let dp1=tri.p0-tri.p2;
let dp2=tri.p1-tri.p2;
var aV=vec4f(0.0);
if(USE_TANGENT){
aV=bary.x*gA(i0)
+bary.y*gA(i1)
+bary.z*gA(i2);
}
let eW=eJ(normal,dp1,dp2,uv0-uv2,uv1-uv2,aV);
(*si).geometryTangent=eW[0];
(*si).geometryBitangent=eW[1];
var gn=eW;
if(USE_UV1&&directionMaterial.anisotropyMapIndex>=0.0&&mapInfo[i32(directionMaterial.anisotropyMapIndex)+NUM_MAPS*2].x>0.5){
let a=vertexUv1(i0);
let b=vertexUv1(i1);
let c=vertexUv1(i2);
gn=eJ(normal,dp1,dp2,a-c,b-c,select(aV,vec4f(0.0),aV.w==0.0));
}
(*si).directionTangent=gn[0];
(*si).directionBitangent=gn[1];
${hasCoatNormals ? /* wgsl */ `
if(USE_COAT_NORMAL_MAPS&&directionMaterial.coatNormalMapIndex>=0.0){
let lM=i32(directionMaterial.coatNormalMapIndex);
var nL=eW;
if(USE_UV1&&mapInfo[lM+NUM_MAPS*2].x>0.5){
let a=vertexUv1(i0);
let b=vertexUv1(i1);
let c=vertexUv1(i2);
nL=eJ(normal,dp1,dp2,a-c,b-c,
select(aV,vec4f(0.0),aV.w==0.0));
}

let decoded=sampleMap(lM,getMapUvSet(lM,uv,
select(cF,uv,uvProjection>0))).rgb*2.0-1.0;
let mapped=nL[0]*decoded.x*directionMaterial.coatNormalScale.x
+nL[1]*decoded.y*directionMaterial.coatNormalScale.y+normal*decoded.z;
if(dot(mapped,mapped)>1e-12){(*si).coatNormal=normalize(mapped);}
}
` : ''}
}

` : /* wgsl */ ``}
(*si).normal=normal;
(*si).vertexNormal=normal;
(*si).shadowOffset=vec3f(0.0);
if(!bD){

let geometricNormal=normalize(cross(tri.p1-tri.p0,tri.p2-tri.p0));
let lk=bary.x*n0+bary.y*n1+bary.z*n2;
let a=dot(n2-n0,tri.p0-tri.p2);
let b=dot(n2-n1,tri.p1-tri.p2);
let c=dot(n1-n0,tri.p1-tri.p0);
var h=a*bary.x*(bary.x-1.0)
+(a+b+c)*bary.x*bary.y
+b*bary.y*(bary.y-1.0);
if(dot(lk,geometricNormal)>0.0){
var h0=max(max(dot(tri.p1-tri.p0,n0),dot(tri.p2-tri.p0,n0)),0.0);
var h1=max(max(dot(tri.p0-tri.p1,n1),dot(tri.p2-tri.p1,n1)),0.0);
var h2=max(max(dot(tri.p0-tri.p2,n2),dot(tri.p1-tri.p2,n2)),0.0);
h0=max(dot(tri.p0-(*si).position,n0)+h0,0.0);
h1=max(dot(tri.p1-(*si).position,n1)+h1,0.0);
h2=max(dot(tri.p2-(*si).position,n2)+h2,0.0);
h=max(min(min(h0,h1),h2),h*0.5);
}
else{
var h0=max(max(dot(tri.p0-tri.p1,n0),dot(tri.p0-tri.p2,n0)),0.0);
var h1=max(max(dot(tri.p1-tri.p0,n1),dot(tri.p1-tri.p2,n1)),0.0);
var h2=max(max(dot(tri.p2-tri.p0,n2),dot(tri.p2-tri.p1,n2)),0.0);
h0=max(dot((*si).position-tri.p0,n0)+h0,0.0);
h1=max(dot((*si).position-tri.p1,n1)+h1,0.0);
h2=max(dot((*si).position-tri.p2,n2)+h2,0.0);
h=min(-min(min(h0,h1),h2),h*0.5);
}
(*si).shadowOffset=lk*h;
}
(*si).uv=uv;
(*si).uv1=cF;
if(USE_NORMAL_MAPS){
let dp1=tri.p0-tri.p2;
let dp2=tri.p1-tri.p2;
let pW=uv0-uv2;
let pX=uv1-uv2;
(*si).normal=qc(
(*si).materialIndex,uv,normal,dp1,dp2,pW,pX
);
}
}

struct eF{
t:f32,
barycentric:vec3f,
};

fn fW(o:vec3f,d:vec3f,tri:fj,dU:i32,gF:vec3f,tMax:f32)->eF{
var ti:eF;

var p0t=tri.p0-o;
var p1t=tri.p1-o;
var p2t=tri.p2-o;

if(dU==0){
p0t=p0t.yzx;
p1t=p1t.yzx;
p2t=p2t.yzx;
}else if(dU==1){
p0t=p0t.zxy;
p1t=p1t.zxy;
p2t=p2t.zxy;
}

p0t=vec3f(p0t.xy+gF.xy*p0t.z,p0t.z);
p1t=vec3f(p1t.xy+gF.xy*p1t.z,p1t.z);
p2t=vec3f(p2t.xy+gF.xy*p2t.z,p2t.z);

var e=vec3f(
p1t.x*p2t.y-p1t.y*p2t.x,
p2t.x*p0t.y-p2t.y*p0t.x,
p0t.x*p1t.y-p0t.y*p1t.x
);

if(DEPTH_QUERY_MODE){

let tW=abs(vec3f(p1t.x*p2t.y,p2t.x*p0t.y,p0t.x*p1t.y))
+abs(vec3f(p1t.y*p2t.x,p2t.y*p0t.x,p0t.y*p1t.x));
e=select(e,vec3f(0.0),abs(e)<=tW*1e-6);
}

if(any(e<vec3f(0))&&any(e>vec3f(0))){
return ti;
}

let det=e.x+e.y+e.z;
if(DEPTH_QUERY_MODE&&det==0.0){return ti;}

p0t.z*=gF.z;
p1t.z*=gF.z;
p2t.z*=gF.z;
let tN=(e.x*p0t.z+e.y*p1t.z+e.z*p2t.z);

if(abs(tN)>abs(tMax*det)){
return ti;
}

let vo=1./det;
ti.t=tN*vo;
ti.barycentric=e*vo;

return ti;
}

override DEPTH_QUERY_MODE:bool=false;

fn traversalInverse(d:vec3f)->vec3f{
if(!DEPTH_QUERY_MODE){return 1.0/d;}
return 1.0/select(d,select(vec3f(1e-20),vec3f(-1e-20),d<vec3f(0.0)),abs(d)<vec3f(1e-20));
}

fn ff(invD:vec3f,o:vec3f)->vec3f{
if(!DEPTH_QUERY_MODE){return vec3f(0.0);}
return abs(invD)*max(vec3f(1.0),abs(o))*1e-6;
}

fn bQ(o:vec3f,zQ:vec3f,zP:vec3f,invD:vec3f,tMax:f32)->f32{
let zf=(zQ-o)*invD;
let zg=(zP-o)*invD;
let padding=ff(invD,o);
let ox=min(zf,zg)-padding;
let uq=max(zf,zg)+padding;
let t0=max(ox.x,max(ox.y,ox.z));
let t1=min(uq.x,min(uq.y,uq.z));
return select(select(t1,t0,t0>0.0),-1.0,(t0>t1||t0>tMax));
}

fn maxDimension(v:vec3f)->i32{
return select(select(2,1,v.y>v.z),select(2,0,v.x>v.z),v.x>v.y);
}

fn nX(d:vec3f,dU:i32)->vec3f{

if(dU==0){
return vec3f(-d.y,-d.z,1.0)/d.x;
}else if(dU==1){
return vec3f(-d.z,-d.x,1.0)/d.y;
}else{
return vec3f(-d.x,-d.y,1.0)/d.z;
}
}

fn iu(
si:ptr<function,SurfaceInteraction>,
kb:fj,
hitBarycentric:vec3f,
fo:vec3i,
bD:bool,
ah:i32,
hitNormal:vec3f,
hitPosition:vec3f,
fI:i32
){
(*si).instanceIndex=ah;
(*si).barycentrics=hitBarycentric.xy;
(*si).normal=hitNormal;
(*si).position=hitPosition;
(*si).materialIndex=i32(af(
bitcast<i32>(instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE}].z)
).x);

hH(
si,
kb,
hitBarycentric,
fo,
bD,
fI
);

let l2w=mat4x4<f32>(
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +5],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +6],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +7],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +8]
);
let w2l=mat4x4<f32>(
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +1],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +2],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +3],
instancesBuffer[ah* ${INSTANCE_VEC4_STRIDE} +4]
);
let aH=transpose(mat3x3<f32>(
w2l[0].xyz,
w2l[1].xyz,
w2l[2].xyz
));

(*si).faceNormal=normalize(aH*hitNormal);
(*si).vertexNormal=normalize(aH*(*si).vertexNormal);
(*si).normal=normalize(aH*(*si).normal);
${hasCoatNormals ? /* wgsl */ `  (*si).coatNormal=normalize(aH*(*si).coatNormal);` : ''}
if(USE_TANGENT&&dot((*si).tangent,(*si).tangent)>0.0){
(*si).tangent=normalize((l2w*vec4f((*si).tangent,0.0)).xyz);
}
${hasAnisotropyDirections ? /* wgsl */ `
(*si).directionTangent=(l2w*vec4f((*si).directionTangent,0.0)).xyz;
(*si).directionBitangent=(l2w*vec4f((*si).directionBitangent,0.0)).xyz;
(*si).geometryTangent=(l2w*vec4f((*si).geometryTangent,0.0)).xyz;
(*si).geometryBitangent=(l2w*vec4f((*si).geometryBitangent,0.0)).xyz;
` : /* wgsl */ ``}
(*si).shadowOffset=(l2w*vec4f((*si).shadowOffset,0.0)).xyz;
(*si).position=(l2w*vec4((*si).position,1.0)).xyz;
}

${createIntersectionAlphaWgsl(hasAnisotropyDirections, compactVertices, materialHooks)}

${queryPoints ? createUnifiedSceneQuery(hasDisplacement, hasAnisotropyDirections, perInstanceBounds) + '\n' : ''}${sceneIntersections || createSceneIntersectionsWgsl({ materialHooks, perInstanceBounds, compactVertices, hasDisplacement, hasAnisotropyDirections, hasCoatNormals, blasLayoutMask })}`;
}
