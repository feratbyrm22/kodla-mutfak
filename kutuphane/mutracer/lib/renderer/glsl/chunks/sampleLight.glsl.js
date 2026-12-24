import emissive from './emissiveLight.glsl.js';
import { glsl } from '../../shader.js';
export default glsl `
#ifdef NUM_LIGHTS
void eS(
in Light light,
in vec3 shadingPoint,
in vec2 samplePoint,
inout LightSampleRec result
){
vec3 pK=light.position-shadingPoint;
float ao=length(pK);
if(light.radius<=0.0){
if(ao<=1e-6){
result.direction=vec3(0.0,0.0,1.0);
result.normal=vec3(0.0,0.0,-1.0);
result.dist=0.0;
result.pdf=1.0;
result.emission=vec3(0.0);
result.isDelta=true;
return;
}
result.direction=pK/ao;
result.normal=-result.direction;
result.dist=ao;
result.pdf=1.0;
result.emission=light.emission/max(ao*ao,1e-8);
result.isDelta=true;
return;
}
float radius=max(light.radius,1e-6);
result.isDelta=false;
vec3 direction;

if(ao<=radius){
float z=1.0-2.0*samplePoint.x;
float dr=sqrt(max(0.0,1.0-z*z));
float azimuth=TWOPI*samplePoint.y;
direction=vec3(dr*cos(azimuth),dr*sin(azimuth),z);
result.pdf=INV4PI;
}
else{
vec3 axis=pK/ao;
float pH=min(
1.0,
radius*radius/(ao*ao)
);
float xf=sqrt(max(0.0,1.0-pH));

float ne=pH/(1.0+xf);
float oj=samplePoint.x*ne;
float cosine=1.0-oj;
float wa=sqrt(max(0.0,oj*(2.0-oj)));
float azimuth=TWOPI*samplePoint.y;
vec3 tangent;
vec3 bitangent;
sampling_orthonormal_basis(axis,tangent,bitangent);
direction=axis*cosine
+tangent*(wa*cos(azimuth))
+bitangent*(wa*sin(azimuth));
result.pdf=1.0/max(TWOPI*ne,1e-8);
}

float jO=dot(direction,pK);
float aT=jO*jO
-dot(pK,pK)+radius*radius;
float root=sqrt(max(0.0,aT));
float cL=jO-root;
float cB=jO+root;
result.dist=cL>1e-6?cL:cB;
result.direction=direction;
vec3 surfacePoint=shadingPoint+direction*result.dist;
result.normal=normalize(surfacePoint-light.position);
result.emission=light.emission;
}

void bE(
in Light light,
in vec3 surfacePoint,
in vec3 lowerLeft,
inout LightSampleRec result
){
#ifdef NUM_MAPS
if(light.textureIndex>=0){
float width=length(light.u);
float height=length(light.v);
vec3 dZ=surfacePoint-lowerLeft;
vec2 uv=vec2(
dot(dZ,light.u/width)/width,
dot(dZ,light.v/height)/height
);
result.emission*=sampleMap(light.textureIndex,uv).rgb;
}
#endif
}

void kJ(
in Light light,
in vec3 shadingPoint,
in vec2 samplePoint,
inout LightSampleRec result
){
vec3 normal=normalize(cross(light.u,light.v));
vec3 lowerLeft=light.position-0.5*(light.u+light.v);
float spread=clamp(light.spread,0.0,1.0);

if(spread<=0.001){
float gx=dot(normal,shadingPoint-light.position);
vec3 surfacePoint=shadingPoint-normal*gx;
vec3 dZ=surfacePoint-lowerLeft;
float width=length(light.u);
float height=length(light.v);
vec2 uv=vec2(
dot(dZ,light.u/width)/width,
dot(dZ,light.v/height)/height
);
if(gx<=0.0||any(lessThan(uv,vec2(0.0)))
||any(greaterThan(uv,vec2(1.0)))){
result.emission=vec3(0.0);
result.pdf=0.0;
return;
}
result.direction=-normal;
result.dist=gx;
result.normal=normal;
result.emission=light.emission;
result.pdf=1.0;
result.isDelta=true;
bE(light,surfacePoint,lowerLeft,result);
return;
}

vec3 surfacePoint=lowerLeft
+light.u*samplePoint.x
+light.v*samplePoint.y;
vec3 offset=surfacePoint-shadingPoint;
float ap=dot(offset,offset);
result.dist=sqrt(ap);
result.direction=offset/result.dist;
result.normal=normal;
float aU=dot(-result.direction,normal);
float qD=cos(0.5*PI*spread);
if(aU<=0.0||aU<qD){
result.emission=vec3(0.0);
result.pdf=0.0;
return;
}
result.emission=light.emission;
result.pdf=ap/max(light.area*aU,1e-8);
bE(light,surfacePoint,lowerLeft,result);
}

void gq(
in Light light,
in vec3 shadingPoint,
inout LightSampleRec result
){
result.direction=normalize(-light.u);
result.normal=-result.direction;
result.emission=light.emission;
result.dist=INF;
result.pdf=1.0;
result.isDelta=true;
}

void kI(in Light light,in vec3 shadingPoint,in vec2 samplePoint,inout LightSampleRec result){
float r=sqrt(samplePoint.x),phi=TWOPI*samplePoint.y;
vec3 surfacePoint=light.position+light.u*(r*cos(phi))+light.v*(r*sin(phi));
vec3 normal=normalize(cross(light.u,light.v));
vec3 offset=surfacePoint-shadingPoint;
float ap=dot(offset,offset);
result.dist=sqrt(ap);result.direction=offset/max(result.dist,1e-8);result.normal=normal;
float aU=dot(-result.direction,normal);
if(aU<=0.0){result.emission=vec3(0.0);result.pdf=0.0;return;}
result.emission=light.emission;result.pdf=ap/max(light.area*aU,1e-8);
}

void hX(in Light light,in vec3 shadingPoint,in vec2 samplePoint,inout LightSampleRec result){
vec3 axis=normalize(light.u),tI=normalize(light.v),wK=normalize(cross(axis,tI));
float phi=TWOPI*samplePoint.y;vec3 normal=tI*cos(phi)+wK*sin(phi);
vec3 surfacePoint=light.position+light.u*(samplePoint.x-.5)+normal*light.radius;
vec3 offset=surfacePoint-shadingPoint;float ap=dot(offset,offset);
result.dist=sqrt(ap);result.direction=offset/max(result.dist,1e-8);result.normal=normal;
float aU=dot(-result.direction,normal);
if(aU<=0.0){result.emission=vec3(0.0);result.pdf=0.0;return;}
result.emission=light.emission;result.pdf=ap/max(light.area*aU,1e-8);
}

void kK(
in Light light,
in vec3 shadingPoint,
in vec2 samplePoint,
inout LightSampleRec result
){
eS(light,shadingPoint,samplePoint,result);
vec3 surfacePoint=shadingPoint+result.direction*result.dist;
result.emission*=evaluateSpotEmissionMultiplier(
light,
normalize(shadingPoint-surfacePoint)
);
}

void sampleAnalyticLight(
in Light light,
in vec3 shadingPoint,
in vec2 samplePoint,
inout LightSampleRec result
){
int bM=int(light.type);
#ifdef HAS_RECT_LIGHTS
if(bM==RECT_LIGHT){
kJ(light,shadingPoint,samplePoint,result);
return;
}
#endif
#ifdef HAS_SPHERE_LIGHTS
if(bM==SPHERE_LIGHT){
eS(light,shadingPoint,samplePoint,result);
return;
}
#endif
#ifdef HAS_SPOT_LIGHTS
if(bM==SPOT_LIGHT){
kK(light,shadingPoint,samplePoint,result);
return;
}
#endif
#ifdef HAS_DIRECTIONAL_LIGHTS
if(bM==DIRECTIONAL_LIGHT){
gq(light,shadingPoint,result);
}
#endif
#ifdef HAS_DISK_LIGHTS
if(bM==5){kI(light,shadingPoint,samplePoint,result);return;}
#endif
#ifdef HAS_CYLINDER_LIGHTS
if(bM==6){hX(light,shadingPoint,samplePoint,result);return;}
#endif
}
#endif

void iO(in vec2 samplePoint,inout LightSampleRec result){
vec2 uv;
result.direction=qz(samplePoint,uv,result.pdf);
result.emission=textureLinear(envMap,uv).rgb;
result.dist=INF;
}

#ifdef HAS_EMISSIVE_LIGHTS
${emissive}
#endif

void sampleLight(
in vec3 shadingPoint,
in vec3 randomSampleValue,
inout LightSampleRec result,
bool uK
){
#ifdef HAS_EMISSIVE_LIGHTS
pg(shadingPoint,randomSampleValue,result);return;
#endif
result.sourceType=0;result.sourceIndex=-1;
result.isDelta=false;
float selector=randomSampleValue.z;
bool lK=false;
#ifdef USE_ENVMAP
lK=selector<envLightSelectionPmf;
if(lK){
iO(randomSampleValue.xy,result);
result.pdf*=envLightSelectionPmf;
}
#endif

#ifdef NUM_LIGHTS
if(!lK){
int jI=NUM_LIGHTS-1;
for(int index=0;index<NUM_LIGHTS;index++){
if(selector<fetchLight(index).selectionCdf){
jI=index;
break;
}
}
result.sourceType=2;result.sourceIndex=jI;
Light sE=fetchLight(jI);
sampleAnalyticLight(
sE,
shadingPoint,
randomSampleValue.xy,
result
);
result.pdf*=sE.selectionPmf;
}
#endif
}
`;
