// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
// Sample the environment map using a cumulative distribution function as described in
// http://www.pbr-book.org/3ed-2018/Light_Transport_I_Surface_Reflection/Sampling_Light_Sources.html#InfiniteAreaLights
export default /* wgsl */ `
fn textureLinear(tex:texture_2d<f32>,_uv:vec2f)->vec4f{

let size=vec2f(textureDimensions(tex,0));

let uv2f=_uv*size-vec2f(0.5);
let Ac=floor(uv2f);
let f=fract(uv2f);
let Ab=vec2i(Ac);
let maximum=vec2i(size)-vec2i(1);

let s1=textureLoad(tex,clamp(Ab+vec2i(0,0),vec2i(0),maximum),0);
let s2=textureLoad(tex,clamp(Ab+vec2i(1,0),vec2i(0),maximum),0);
let s3=textureLoad(tex,clamp(Ab+vec2i(0,1),vec2i(0),maximum),0);
let s4=textureLoad(tex,clamp(Ab+vec2i(1,1),vec2i(0),maximum),0);

return mix(mix(s1,s2,f.x),mix(s3,s4,f.x),f.y);

}

fn eQ(gy:vec3f)->vec2f{
var phi=atan2(-gy.z,-gy.x);
if(phi<0.0){
phi+=TWOPI;
}
let theta=acos(clamp(gy.y,-1.0,1.0));
return vec2f(phi*0.5*INVPI,theta*INVPI);
}

fn kB()->mat3x3f{
return mat3x3f(rtUniform.environmentRotation[0].xyz,rtUniform.environmentRotation[1].xyz,rtUniform.environmentRotation[2].xyz);
}

fn cV(oD:vec3f)->vec2f{
return eQ(transpose(kB())*oD);
}

fn sQ(u:f32,vOffset:ptr<function,i32>,pdf:ptr<function,vec2f>)->f32{
let size=vec2i(textureDimensions(envMap,0));

var left=0;
var right=size.y+1; 
while(left<right){
let mid=(left+right)>>1;
let s=textureLoad(envMapDistribution,vec2i(0,mid),0).x;
if(s<=u){
left=mid+1;
}else{
right=mid;
}
}
*vOffset=left-1;

let s0=textureLoad(envMapDistribution,vec2i(0,*vOffset),0).xy;
let s1=textureLoad(envMapDistribution,vec2i(0,*vOffset+1),0).xy;

(*pdf).y=s0.y;

return(f32(*vOffset)+(u-s0.x)/(s1.x-s0.x))/f32(size.y);
}

fn sP(u:f32,vOffset:i32,pdf:ptr<function,vec2f>)->f32{
let size=vec2i(textureDimensions(envMap,0));

var left=0;
var right=size.x+1; 
while(left<right){
let mid=(left+right)>>1;
let s=textureLoad(envMapDistribution,vec2i(1+mid,vOffset),0).x;
if(s<=u){
left=mid+1;
}else{
right=mid;
}
}
let qI=left-1;

let s0=textureLoad(envMapDistribution,vec2i(1+qI,vOffset),0).xy;
let s1=textureLoad(envMapDistribution,vec2i(1+qI+1,vOffset),0).xy;

(*pdf).x=s0.y;

return(f32(qI)+(u-s0.x)/(s1.x-s0.x))/f32(size.x);
}

fn envMapSolidAnglePdf(partialPdf:vec2f,v:f32)->f32{
if(!(v>0.0&&v<1.0)){return 0.0;}
let sinTheta=sin(min(v,1.0-v)*PI);
return partialPdf.x*partialPdf.y*INVPI2/(2.0*sinTheta);
}

fn qz(random:vec2f,uv:ptr<function,vec2f>,pdf:ptr<function,f32>)->vec3f{
var partialPdf:vec2f;
var vOffset:i32;

(*uv).y=sQ(random.x,&vOffset,&partialPdf);
(*uv).x=sP(random.y,vOffset,&partialPdf);

let phi=(*uv).x*TWOPI;
let theta=(*uv).y*PI;
let cw=cos(theta);
let sinTheta=sin(theta);
let xP=cos(phi);
let yl=sin(phi);

let dir=vec3f(-sinTheta*xP,cw,-sinTheta*yl);

*pdf=envMapSolidAnglePdf(partialPdf,(*uv).y);

return kB()*dir;
}

fn envMapPdf(_uv:vec2f)->f32{
let size=vec2f(textureDimensions(envMap,0));

let Ah=clamp(vec2i(_uv*size),vec2i(0),vec2i(size)-vec2i(1));

let vH=textureLoad(envMapDistribution,vec2i(1+Ah.x,Ah.y),0).y;
let vI=textureLoad(envMapDistribution,vec2i(0,Ah.y),0).y;

return envMapSolidAnglePdf(vec2f(vH,vI),_uv.y);
}

`;
