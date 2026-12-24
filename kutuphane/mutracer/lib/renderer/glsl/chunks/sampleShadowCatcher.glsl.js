// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
// Estimate the direct lighting integral using multiple importance sampling
// http://www.pbr-book.org/3ed-2018/Light_Transport_I_Surface_Reflection/Direct_Lighting.html#EstimatingtheDirectLightingIntegral
import { glsl } from '../../shader.js';
export default glsl `
const uint SHADOW_CATCHER_LIGHT_SAMPLES=4u;

uint lF(uint candidate,uint slot){
return candidate==0u?aZ(slot):aZ(9u+(candidate-1u)*3u+slot);
}

vec2 sampleShadowCatcher(SurfaceInteraction si,int bounce,inout Path path){
vec3 sh=-path.ray.d;
vec2 counts=vec2(0.0);

#if defined(NUM_LIGHTS) || defined(USE_ENVMAP)
for(uint candidate=0u;candidate<SHADOW_CATCHER_LIGHT_SAMPLES;candidate++){
LightSampleRec lightSample;
vec3 oe=vec3(
sample2D(lF(candidate,LIGHT_POSITION)),
sample1D(lF(candidate,LIGHT_SELECT))
);
sampleLight(si.position,oe,lightSample,false);

vec3 lightDir=lightSample.direction;
float cosThetaL=dot(si.normal,lightDir);
float rI=dot(si.normal,sh)*cosThetaL;
if(lightSample.pdf>0.0&&rI>=0.0){
if(dot(lightSample.emission,luminance)*abs(cosThetaL)>0.0){
Ray ray;
initRay(ray,si.position+EPS*lightDir,lightDir);
bool occluded=intersectSceneShadow(ray,lightSample.dist-EPS,si.triangleIndex);
counts+=vec2(occluded?1.0:0.0,1.0);
}
}
}
#endif
path.fromEye=false;
return counts;
}
`;
