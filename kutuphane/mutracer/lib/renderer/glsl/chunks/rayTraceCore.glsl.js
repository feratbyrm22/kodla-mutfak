// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
import { createShaderMixin, glsl, Shader } from '../../shader.js';
import { ShadowCatcherMaterial, UnlitMaterial } from '../../../constants.js';
import { CONSTANT_SPOT_LIGHT } from '../../lightConstants.js';
export function createRayTraceCoreGlsl(fragments = {}) {
    return createShaderMixin({
        uniforms: {
            lightsTex: Shader.uniform('sampler2D'),
            iesProfileData: Shader.uniform('sampler2D'),
            iesProfileColumns: Shader.uniform('int', 1),
            pixelSize: Shader.uniform('vec2'),
            jitter: Shader.uniform('vec2'),
            sampleCount: Shader.uniform('int'),
            envLightSelectionPmf: Shader.uniform('float', 0)
        },
        defines: {
            STANDARD: 0,
            UNLIT: UnlitMaterial,
            SHADOW_CATCHER: ShadowCatcherMaterial,
            SPOT_LIGHT: CONSTANT_SPOT_LIGHT
        },
        main: glsl `
const vec3 luminance=vec3(0.2126,0.7152,0.0722);
const int zI=8;

#define RAY_MAX_DISTANCE 9999.0

#define NO_UNROLL(X) (X + min(0, sampleCount))
#define NO_UNROLLU(X) (X + uint(min(0, sampleCount)))

struct Ray{
vec3 o;
vec3 d;
float tMax;
};

struct SurfaceInteraction{
bool hit;
vec3 position;
vec3 normal; 
#ifdef USE_COAT_NORMAL_FRAMES
vec3 coatNormal;
#endif
vec3 vertexNormal; 
vec3 shadowOffset; 

vec2 uv;
vec2 uv1;
vec3 vertexColor;

#ifdef USE_TANGENT
vec3 tangent;
#endif
vec3 directionTangent;
vec3 directionBitangent;
vec3 geometryTangent;
vec3 geometryBitangent;
vec3 faceNormal; 

bool isTransparency;

bool albedoSampled;

int triangleIndex;
int instanceIndex;
int materialIndex;

int mediumType;
vec3 mediumExtinction;
vec3 mediumScattering;
float mediumAnisotropy;
};

struct OpenPbrResolvedMaterial{
int materialType;

float specularRoughness;${fragments['core0'] ?? ''}
float baseMetalness;
vec3 baseColor;
float specularIor;
vec3 emission;
float transmissionWeight;
bool thinWalled;
float specularAnisotropy;
float alpha;

float transmissionDispersionScale;
float dispersionAbbeNumber;
float thinFilmThickness;
float thinFilmIor;
float thinFilmWeight;

int mediumType;
vec3 mediumExtinction;
vec3 mediumScattering;
float mediumAnisotropy;

float baseWeight;
float diffuseRoughness;
float specularWeight;
vec3 specularColor;
float subsurfaceWeight;
vec3 subsurfaceColor;
vec3 transmissionColor;
float fuzzWeight;
vec3 fuzzColor;
float fuzzRoughness;
float coatWeight;
vec3 coatColor;
float coatRoughness;
float coatAnisotropy;
vec2 anisotropyDirection;
int anisotropyDirectionEnabled;
float coatAnisotropyRotation;
vec3 directionTangent;
vec3 directionBitangent;
vec3 geometryTangent;
vec3 geometryBitangent;
#ifdef USE_COAT_NORMAL_FRAMES
vec3 coatNormal;
bool coatNormalEnabled;
vec3 geometricNormal;
#endif
float coatIor;
float coatDarkening;

float bevel;

float relativeIor;
bool inside;
float alphaX;
float alphaY;
};

struct Light{
vec3 position;
vec3 emission;
vec3 u;
vec3 v;
float radius;
float area;
float type;
int textureIndex;
float spread;
float selectionPmf;
float selectionCdf;
vec3 iesReference;
};

void initRay(inout Ray ray,vec3 origin,vec3 direction){
ray.o=origin;
ray.d=direction;
ray.tMax=RAY_MAX_DISTANCE;
}

ivec2 uJ(int i,int kk){
ivec2 u;
u.y=i>>kk; 
u.x=i-(u.y<<kk); 
return u;
}

vec4 fetchData(sampler2D s,int i,int kk){
return texelFetch(s,uJ(i,kk),0);
}

ivec4 fetchData(highp isampler2D s,int i,int kk){
return texelFetch(s,uJ(i,kk),0);
}

struct Path{

bool scatteringMediumEntered;
Ray ray;
vec3 li;
float alpha;
vec3 beta;
bool fromEye;
bool abort;
float scatteringPdf;
bool scatteringIsDelta;
bool isNextRefraction;${fragments['core1'] ?? ''}
};

struct LightSampleRec{
vec3 normal;
vec3 emission;
vec3 direction;
float dist;
float pdf;
bool isDelta;
int sourceType;
int sourceIndex;
};

Light fetchLight(int i){
int firstTexel=i*6;
vec4 positionAndPmf=texelFetch(
lightsTex,
ivec2(firstTexel,0),
0
);
vec4 emissionAndCdf=texelFetch(
lightsTex,
ivec2(firstTexel+1,0),
0
);
vec4 pJ=texelFetch(
lightsTex,
ivec2(firstTexel+2,0),
0
);
vec4 mZ=texelFetch(
lightsTex,
ivec2(firstTexel+3,0),
0
);
vec4 shape=texelFetch(
lightsTex,
ivec2(firstTexel+4,0),
0
);
return Light(
positionAndPmf.xyz,
emissionAndCdf.xyz,
pJ.xyz,
mZ.xyz,
shape.x,
shape.y,
shape.z,
int(mZ.w),
pJ.w,
positionAndPmf.w,
emissionAndCdf.w,
texelFetch(lightsTex,ivec2(firstTexel+5,0),0).xyz
);
}

float cJ(int ea,int mG){
int iT=ea+mG/4;
vec4 packed=texelFetch(
iesProfileData,
ivec2(iT%iesProfileColumns,iT/iesProfileColumns),
0
);
return packed[mG%4];
}

float mb(int ea,vec2 uv){
if(ea<0)return 1.0;
vec2 pixel=fract(uv)*128.0-0.5;
ivec2 p0=ivec2(floor(pixel));
vec2 f=fract(pixel);
int xa=p0.x<0?127:p0.x;
int xb=p0.x>=127?0:p0.x+1;
int ya=p0.y<0?127:p0.y;
int yb=p0.y>=127?0:p0.y+1;
float a=cJ(ea,ya*128+xa);
float b=cJ(ea,ya*128+xb);
float c=cJ(ea,yb*128+xa);
float d=cJ(ea,yb*128+xb);
return mix(mix(a,b,f.x),mix(c,d,f.x),f.y);
}

float evaluateSpotEmissionMultiplier(Light light,vec3 dK){
vec3 axis=normalize(light.u);
float cw=dot(axis,dK);
float xe=light.v.y>light.v.x+1e-6
?smoothstep(light.v.x,light.v.y,cw)
:step(light.v.x,cw);
if(xe<=0.0||light.textureIndex<0)return xe;
vec3 xN=light.iesReference;
vec3 zH=cross(axis,xN);
float vertical=acos(clamp(cw,-1.0,1.0));
float horizontal=atan(dot(dK,zH),dot(dK,xN));
return xe*mb(light.textureIndex,vec2(vertical/PI,horizontal/TWOPI+0.5));
}
`
    });
}
export default createRayTraceCoreGlsl();
