// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
// Sample the environment map using a cumulative distribution function as described in
// http://www.pbr-book.org/3ed-2018/Light_Transport_I_Surface_Reflection/Sampling_Light_Sources.html#InfiniteAreaLights
import { createShaderMixin, glsl, Shader } from '../../shader.js';
export default createShaderMixin({
    uniforms: {
        environmentRotation: Shader.uniform('mat3', [1, 0, 0, 0, 1, 0, 0, 0, 1]),
        envMap: Shader.uniform('sampler2D'),
        envMapDistribution: Shader.uniform('sampler2D'),
        backgroundMap: Shader.uniform('sampler2D'),
        backgroundMapTransform: Shader.uniform('vec4', [1, 0, 1, 0]),
        backgroundMapRotation: Shader.uniform('mat3', [1, 0, 0, 0, 1, 0, 0, 0, 1]),
        groundedBackgroundParams: Shader.uniform('vec4'),
        groundedBackgroundCenter: Shader.uniform('vec2')
    },
    main: glsl `
vec2 eQ(vec3 gy){
float phi=mod(atan(-gy.z,-gy.x),TWOPI);
float theta=acos(clamp(gy.y,-1.0,1.0));
return vec2(phi*0.5*INVPI,theta*INVPI);
}

vec2 cV(vec3 oD){
return eQ(transpose(environmentRotation)*oD);
}

float sQ(float u,out int vOffset,out float pdf){
ivec2 size=textureSize(envMap,0);

int left=0;
int right=size.y+1; 
while(left<right){
int mid=(left+right)>>1;
float s=texelFetch(envMapDistribution,ivec2(0,mid),0).x;
if(s<=u){
left=mid+1;
}else{
right=mid;
}
}
vOffset=left-1;

vec2 s0=texelFetch(envMapDistribution,ivec2(0,vOffset),0).xy;
vec2 s1=texelFetch(envMapDistribution,ivec2(0,vOffset+1),0).xy;

pdf=s0.y;

return(float(vOffset)+(u-s0.x)/(s1.x-s0.x))/float(size.y);
}

float sP(float u,int vOffset,out float pdf){
ivec2 size=textureSize(envMap,0);

int left=0;
int right=size.x+1; 
while(left<right){
int mid=(left+right)>>1;
float s=texelFetch(envMapDistribution,ivec2(1+mid,vOffset),0).x;
if(s<=u){
left=mid+1;
}else{
right=mid;
}
}
int qI=left-1;

vec2 s0=texelFetch(envMapDistribution,ivec2(1+qI,vOffset),0).xy;
vec2 s1=texelFetch(envMapDistribution,ivec2(1+qI+1,vOffset),0).xy;

pdf=s0.y;

return(float(qI)+(u-s0.x)/(s1.x-s0.x))/float(size.x);
}

float envMapSolidAnglePdf(vec2 partialPdf,float v){
if(!(v>0.0&&v<1.0)){return 0.0;}
float sinTheta=sin(min(v,1.0-v)*PI);
return partialPdf.x*partialPdf.y*INVPI2/(2.0*sinTheta);
}

vec3 qz(vec2 random,out vec2 uv,out float pdf){
vec2 partialPdf;
int vOffset;

uv.y=sQ(random.x,vOffset,partialPdf.y);
uv.x=sP(random.y,vOffset,partialPdf.x);

float phi=uv.x*TWOPI;
float theta=uv.y*PI;
float cw=cos(theta);
float sinTheta=sin(theta);
float xP=cos(phi);
float yl=sin(phi);

vec3 dir=vec3(-sinTheta*xP,cw,-sinTheta*yl);

pdf=envMapSolidAnglePdf(partialPdf,uv.y);

return environmentRotation*dir;
}

float envMapPdf(vec2 uv){
vec2 size=vec2(textureSize(envMap,0));

ivec2 pixel=clamp(ivec2(uv*size),ivec2(0),ivec2(size)-ivec2(1));

float vH=texelFetch(envMapDistribution,ivec2(1+pixel.x,pixel.y),0).y;
float vI=texelFetch(envMapDistribution,ivec2(0,pixel.y),0).y;

return envMapSolidAnglePdf(vec2(vH,vI),uv.y);
}

float dk(vec3 point,float height,float radius){
float ga=length(point);
if(ga<0.00001){
return-radius;
}

float ji=radius*point.y/ga;
float iU=-1.5*height;
float ex;
if(ji>=0.0){
ex=radius;
}else if(ji<iU){
ex=-height*ga/point.y;
}else{
float factor=1.0
-ji*ji/(3.0*iU*iU);
ex=radius*factor;
}
return ga-ex;
}

vec3 eX(vec3 origin,vec3 d){
#ifdef USE_GROUNDED_BACKGROUND
float height=groundedBackgroundParams.x;
float radius=groundedBackgroundParams.y;
float zW=groundedBackgroundParams.z;
vec3 bT=normalize(d);
vec3 bB=origin-vec3(
groundedBackgroundCenter.x,
zW+height,
groundedBackgroundCenter.y
);

float eO=dot(bB,bT);
float aT=eO*eO
-dot(bB,bB)+radius*radius;
if(aT>0.0){
float cB=-eO+sqrt(aT);
if(
cB>0.0
&&dk(bB,height,radius)<=0.0
){
vec3 pI=bB+bT*cB;
if(pI.y>=0.0){
return normalize(pI);
}

if(bT.y<-0.00001&&radius>1.5*height){
float iB=(-height-bB.y)/bT.y;
vec3 pq=bB+bT*iB;
float qd=(2.0/3.0)
*sqrt(radius*radius-2.25*height*height);
if(iB>0.0&&length(pq.xz)<=qd){
return normalize(pq);
}
}

float cL=0.0;
for(int i=0;i<14;i++){
float fq=(cL+cB)*0.5;
vec3 rE=bB+bT*fq;
if(dk(rE,height,radius)>0.0){
cB=fq;
}else{
cL=fq;
}
}
vec3 hit=bB+bT*((cL+cB)*0.5);
return normalize(hit);
}
}
#endif
return d;
}

vec4 cr(vec3 origin,vec3 d){
d=eX(origin,d);
#ifdef USE_BACKGROUND
vec4 t=backgroundMapTransform;
d=vec3(t.x*d.x-t.y*d.z,d.y,t.y*d.x+t.x*d.z);
vec4 aY=textureLinear(backgroundMap,eQ(transpose(backgroundMapRotation)*d));
return vec4(aY.rgb*t.z,aY.a);
#else
return textureLinear(backgroundMap,cV(d));
#endif
}`
});
