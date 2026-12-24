import { simpleTextureSample, thinFilmTextureSample } from '../../materialTextureSlots.js';
import { materialRowsGlsl } from '../../materialLayoutSchema.js';
import { materialAlphaModeConstants } from '../../materialConstants.js';
import { INSTANCE_VEC4_STRIDE } from '../../bvhAccel.js';
import { mapAlphaUsageConstants } from '../../materialConstants.js';
// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
import { createShaderMixin, glsl, Shader } from '../../shader.js';
export function createMaterialBufferGlsl(fragments = {}) {
    return createShaderMixin({
        uniforms: {
            materialBuffer: Shader.uniform('sampler2D'),
            materialBufferColumns: Shader.uniform('int', 1),
            mapInfo: Shader.arrayUniform('vec4', 'NUM_MAPS'),
            mapTransform: Shader.arrayUniform('vec4', 'NUM_MAPS'),
            mapUvChannel: Shader.arrayUniform('float', 'NUM_MAPS'),
            mapColorLinear: Shader.arrayUniform('float', 'NUM_MAPS'),
            mapWrap: Shader.arrayUniform('vec2', 'NUM_MAPS'),
            map: Shader.uniform('sampler2DArray')
        },
        defines: {
            NUM_MATERIALS: 1
        },
        main: glsl `
${materialRowsGlsl()}
#ifdef HAS_GLTF_ANISOTROPY
vec2 dJ(float roughness,float strength){
if(strength==0.0){return vec2(roughness,0.0);}
float u=roughness*roughness;
float a=u+(1.0-u)*strength*strength;
if(a==0.0){return vec2(0.0);}
return vec2(pow((a*a+u*u)*0.5,0.25),clamp(1.0-u/a,0.0,1.0));
}

#endif

vec3 nA(vec3 c){
return mix(pow(c*0.9478672986+0.0521327014,vec3(2.4)),c*0.0773993808,vec3(lessThan(c,vec3(0.04045))));
}
vec4 fetchMatData(int i){
return fetchData(materialBuffer,i,materialBufferColumns);
}

float mF(float alpha,int alphaMode,float alphaCutoff){
if(alphaMode== ${materialAlphaModeConstants.opaque}){
return 1.0;
}
if(alphaMode== ${materialAlphaModeConstants.mask}){
return alpha>=alphaCutoff?1.0:0.0;
}
return alpha;
}

float Ao(int idx){
return fetchMatData(idx*MAT_DATA_SIZE+MAT_ROW_COLOR).w;
}

vec2 af(int val){
return vec2(float(val>>8),float(val&0xff)/255.0);
}

#ifdef NUM_MAPS
vec3 decodeMapColor(int index,vec3 c){
if(int(round(mapColorLinear[index]))%2==1){return c;}
return nA(c);
}
bool hU(int index){
#ifdef NUM_UDIM_MAPS
return mapColorLinear[index]>1.5;
#else
return false;
#endif
}

vec2 getMapSize(int index){
return mapInfo[index].xy;
}

float getMapLayer(int index){
return floor(mapInfo[index].z);
}

vec2 getMapOffset(int index){
return vec2(fract(mapInfo[index].z),mapInfo[index].w);
}

float gg(float value,float mode){
if(mode<0.5)return fract(value);
if(mode<1.5)return clamp(value,0.0,1.0);
return 1.0-abs(1.0-(value-2.0*floor(value*0.5)));
}

vec2 wrappedMapUv(int index,vec2 uv){
vec4 transform=mapTransform[index];
vec2 value=uv*transform.xy+transform.zw;
if(hU(index))return value/10.0;
return vec2(gg(value.x,mapWrap[index].x),gg(value.y,mapWrap[index].y));
}

vec2 getMapUV(int index,vec2 uv){
vec2 hx=wrappedMapUv(index,uv);
vec2 hh=1.0/vec2(textureSize(map,0).xy);
vec2 ef=getMapOffset(index);
vec2 hz=getMapSize(index)+hh;
if(hU(index)){
vec2 fh=0.5*hh/hz;
vec2 cell=floor(hx*10.0);
hx=(cell+clamp(fract(hx*10.0),fh*10.0,1.0-fh*10.0))/10.0;
}
vec2 qA=ef-0.5*hh;
vec2 mP=ef+hz-hh;
return clamp(
qA+hx*hz,
ef,
mP
);
}

vec2 getMapUvSet(int index,vec2 uv,vec2 uv1){
return mapUvChannel[index]>0.5?uv1:uv;
}

vec4 eY(int index,ivec2 coordinate,ivec2 size,ivec2 origin,vec2 modes){
ivec2 p=clamp(coordinate,ivec2(0),size-1);
if(modes.x<0.5)p.x=((coordinate.x%size.x)+size.x)%size.x;
if(modes.y<0.5)p.y=((coordinate.y%size.y)+size.y)%size.y;
return texelFetch(map,ivec3(origin+p,int(getMapLayer(index))),0);
}

vec4 sampleMap(int index,vec2 uv){
vec2 transformed=uv*mapTransform[index].xy+mapTransform[index].zw;
if(hU(index)&&(transformed.x<0.0||transformed.y<0.0||transformed.x>=10.0||transformed.y>=10.0))return vec4(0.0);
ivec2 size=ivec2(round(getMapSize(index)*vec2(textureSize(map,0).xy)+1.0));
vec2 texel=wrappedMapUv(index,uv)*vec2(size)-0.5;
vec2 modes=mapWrap[index];
if(!hU(index)&&((size.x>1&&modes.x<0.5&&(texel.x<0.0||texel.x>float(size.x-1)))||
(size.y>1&&modes.y<0.5&&(texel.y<0.0||texel.y>float(size.y-1))))){
ivec2 base=ivec2(floor(texel));
vec2 weight=fract(texel);
ivec2 origin=ivec2(round(getMapOffset(index)*vec2(textureSize(map,0).xy)-0.5));
return mix(
mix(eY(index,base,size,origin,modes),eY(index,base+ivec2(1,0),size,origin,modes),weight.x),
mix(eY(index,base+ivec2(0,1),size,origin,modes),eY(index,base+ivec2(1,1),size,origin,modes),weight.x),weight.y);
}
return texture(map,vec3(getMapUV(index,uv),getMapLayer(index)));
}
#endif

vec2 aL(float roughness,float anisotropy){
float alpha=roughness*roughness;
float rh=ROUGHNESS_MIN*ROUGHNESS_MIN;
if(anisotropy==0.0){return vec2(max(rh,alpha));}
float dc=1.0-anisotropy;
float uQ=alpha*sqrt(2.0/(1.0+dc*dc));
return max(vec2(rh),vec2(uQ,dc*uQ));
}

vec4 fetchIns(int i);
vec3 lS(int instanceIndex){
if(instanceIndex<0)return vec3(1.0);
return fetchIns(instanceIndex* ${INSTANCE_VEC4_STRIDE + ''} +9).rgb;
}

void getMaterial(
inout OpenPbrResolvedMaterial mat,
int materialIndex,
vec2 uv,
vec2 uv1,
int instanceIndex,
vec3 vertexColor
){
int i=materialIndex*MAT_DATA_SIZE;
vec4 qP=fetchMatData(i+MAT_ROW_COLOR);
vec4 roughnessAndNormal=fetchMatData(i+MAT_ROW_ROUGHNESS_NORMAL);
vec4 gG=fetchMatData(i+MAT_ROW_METALLIC_MAPS);
vec4 ig=fetchMatData(i+MAT_ROW_EMISSION);
vec4 hp=fetchMatData(i+MAT_ROW_IOR_TRANSMISSION);
vec4 misc=fetchMatData(i+MAT_ROW_MISC);
vec4 pk=fetchMatData(i+MAT_ROW_ALPHA_FILM);
vec4 ni=fetchMatData(i+MAT_ROW_BASE_CONTROLS);
vec4 qW=fetchMatData(i+MAT_ROW_SPECULAR_FUZZ);
vec4 subsurface=fetchMatData(i+MAT_ROW_SUBSURFACE);
vec4 AD=fetchMatData(i+MAT_ROW_FUZZ);
vec4 coat=fetchMatData(i+MAT_ROW_COAT);
vec4 nl=fetchMatData(i+MAT_ROW_COAT_CONTROLS);
vec4 oL=fetchMatData(i+MAT_ROW_FILM_DISPERSION);
vec4 pj=fetchMatData(i+MAT_ROW_STANDALONE_MAPS);
int mapAlphaUsage=int(misc.a);

mat.baseColor=qP.rgb;
mat.materialType=int(qP.w);
mat.specularRoughness=roughnessAndNormal.x;
mat.baseMetalness=gG.x;
mat.specularAnisotropy=clamp(gG.y,0.0,1.0);
mat.emission=ig.rgb;
mat.inside=false;
mat.specularIor=hp.x;
mat.transmissionWeight=hp.y;
#ifdef HAS_MEDIUM
mat.mediumType=int(hp.z);
#else
mat.mediumType=0;
#endif
mat.thinWalled=hp.w>0.5;
mat.bevel=misc.r;
mat.transmissionDispersionScale=misc.g;
mat.dispersionAbbeNumber=max(oL.y,1e-6);
mat.thinFilmThickness=misc.b;
mat.thinFilmIor=pk.b;
mat.thinFilmWeight=clamp(oL.x,0.0,1.0);

mat.thinFilmThickness*=1000.0;
mat.baseWeight=clamp(ni.x,0.0,1.0);
mat.diffuseRoughness=clamp(ni.y,0.0,1.0);
mat.specularWeight=max(0.0,ni.z);
mat.subsurfaceWeight=clamp(ni.w,0.0,1.0);
mat.specularColor=max(qW.rgb,vec3(0.0));
mat.fuzzWeight=clamp(qW.w,0.0,1.0);
mat.subsurfaceColor=max(subsurface.rgb,vec3(0.0));
mat.transmissionColor=max(fetchMatData(i+MAT_ROW_TRANSMISSION_COLOR).rgb,vec3(0.0));
mat.fuzzColor=max(AD.rgb,vec3(0.0));
mat.fuzzRoughness=clamp(AD.w,0.0,1.0);
mat.coatColor=max(coat.rgb,vec3(0.0));
mat.coatWeight=clamp(coat.w,0.0,1.0);
mat.coatRoughness=clamp(nl.x,ROUGHNESS_MIN,1.0);
mat.coatAnisotropy=clamp(nl.y,0.0,1.0);
mat.coatIor=max(nl.z,1.0);
mat.coatDarkening=clamp(nl.w,0.0,1.0);

#ifdef HAS_MEDIUM
mat.mediumExtinction=max(fetchMatData(i+MAT_ROW_MEDIUM_EXTINCTION).rgb,vec3(0.0));
mat.mediumAnisotropy=clamp(fetchMatData(i+MAT_ROW_MEDIUM_EXTINCTION).a,-1.0,1.0);
mat.mediumScattering=max(fetchMatData(i+MAT_ROW_MEDIUM_SCATTERING).rgb,vec3(0.0));
mat.mediumType=max(max(mat.mediumExtinction.x,mat.mediumExtinction.y),mat.mediumExtinction.z)>0.0?1:0;
#endif

#ifdef HAS_ALPHA
mat.alpha=pk.r;
#else
mat.alpha=1.0;
#endif

#ifdef NUM_DIFFUSE_MAPS
int diffuseMapIndex=int(gG.z);
if(diffuseMapIndex>=0){
vec4 diffuse=sampleMap(
diffuseMapIndex,getMapUvSet(diffuseMapIndex,uv,uv1)
);

mat.baseColor*=decodeMapColor(diffuseMapIndex,diffuse.rgb);

if(mapAlphaUsage== ${mapAlphaUsageConstants.transmission + ''}){
mat.transmissionWeight=1.0-diffuse.a;
}
else if(mapAlphaUsage== ${mapAlphaUsageConstants.alpha + ''}){
mat.alpha*=diffuse.a;
}
}
#endif

${simpleTextureSample('alphaMap', 'glsl')}

mat.alpha=mF(
mat.alpha,int(fetchMatData(i+MAT_ROW_ALPHA).w),pj.w
);

${simpleTextureSample('transmissionMap', 'glsl')}

#ifdef NUM_METALLIC_ROUGHNESS_MAPS
int metallicRoughnessMapIndex=int(gG.w);
if(metallicRoughnessMapIndex>=0){
vec4 fY=sampleMap(
metallicRoughnessMapIndex,
getMapUvSet(metallicRoughnessMapIndex,uv,uv1)
);
mat.baseMetalness*=fY.b;
mat.specularRoughness*=fY.g;
}
#endif

${simpleTextureSample('roughnessMap', 'glsl')}

${simpleTextureSample('metalnessMap', 'glsl')}

#ifdef NUM_EMISSIVE_MAPS
int emissiveMapIndex=int(ig.w);
if(emissiveMapIndex>=0){
vec3 emissive=sampleMap(
emissiveMapIndex,getMapUvSet(emissiveMapIndex,uv,uv1)
).rgb;
mat.emission*=decodeMapColor(emissiveMapIndex,emissive);
}
#endif

#ifdef NUM_COAT_WEIGHT_MAPS
int iw=int(fetchMatData(i+MAT_ROW_LAYER_MAPS).x);
if(iw>=0&&mat.materialType==0){
float sN=clamp(coat.w,0.0,1.0)*sampleMap(
iw,getMapUvSet(iw,uv,uv1)
).r;
mat.emission*=mix(vec3(1.0),sqrt(max(coat.rgb,vec3(0.0))),sN);
}
#endif

${thinFilmTextureSample('glsl')}

${simpleTextureSample('coatWeightMap', 'glsl')}
#ifdef USE_COAT_NORMAL_FRAMES

mat.coatNormalEnabled=mat.coatWeight>0.0&&(roughnessAndNormal.y>=0.0||fetchMatData(i+MAT_ROW_LAYER_MAPS).z>=0.0);
#endif

${simpleTextureSample('coatRoughnessMap', 'glsl')}

${simpleTextureSample('fuzzColorMap', 'glsl')}

${simpleTextureSample('fuzzRoughnessMap', 'glsl')}

${simpleTextureSample('specularWeightMap', 'glsl')}

${simpleTextureSample('specularColorMap', 'glsl')}

vec4 mk=fetchMatData(i+MAT_ROW_DIRECTION_NORMAL);
mat.anisotropyDirection=vec2(1.0,0.0);
mat.anisotropyDirectionEnabled=mk.y!=0.0?1:0;
#ifdef USE_MATERIALX_NORMAL_MAPS
if(fract(roughnessAndNormal.y)>0.25)mat.anisotropyDirectionEnabled|=2;
#endif
mat.coatAnisotropyRotation=fetchMatData(i+MAT_ROW_FILM_TEXTURE).x;
#ifdef NUM_ANISOTROPY_MAPS
if(mk.x>=0.0){
int index=int(mk.x);
vec4 texel=sampleMap(index,getMapUvSet(index,uv,uv1));
mat.specularAnisotropy*=texel.b;
vec2 direction=texel.rg*2.0-1.0;
if(dot(direction,direction)>1e-4)mat.anisotropyDirection=normalize(direction);
mat.anisotropyDirectionEnabled|=1;
}
#endif
#ifdef HAS_GLTF_ANISOTROPY
if(fetchMatData(i+MAT_ROW_FILM_TEXTURE).y>0.5&&mat.specularAnisotropy>0.0){
vec2 rF=dJ(clamp(mat.specularRoughness,0.0,1.0),mat.specularAnisotropy);
mat.specularRoughness=rF.x;
mat.specularAnisotropy=rF.y;
}
#endif
if((mat.anisotropyDirectionEnabled&1)!=0){
float theta=mk.y;
vec2 d=mat.anisotropyDirection;
mat.anisotropyDirection=vec2(cos(theta)*d.x-sin(theta)*d.y,sin(theta)*d.x+cos(theta)*d.y);
}

if(mat.coatWeight>0.0&&mat.coatRoughness>0.0){
float im=mat.specularRoughness*mat.specularRoughness;
float iq=mat.coatRoughness*mat.coatRoughness;
mat.specularRoughness=mix(mat.specularRoughness,
pow(min(1.0,im*im+2.0*iq*iq),0.25),mat.coatWeight);
}
vec3 color=lS(instanceIndex)*vertexColor;
mat.baseColor*=color;
if(mat.materialType==UNLIT)mat.emission*=color;

${fragments['material0'] ?? ''}  mat.specularRoughness=clamp(mat.specularRoughness,ROUGHNESS_MIN,1.0);
mat.baseMetalness=clamp(mat.baseMetalness,0.0,1.0);
vec2 specularAlpha=aL(mat.specularRoughness,mat.specularAnisotropy);
mat.alphaX=specularAlpha.x;
mat.alphaY=specularAlpha.y;
}

#if defined(NUM_NORMAL_MAPS)
vec3 qc(int materialIndex,vec2 uv,vec3 normal,vec3 dp1,vec3 dp2,vec2 pW,vec2 pX){
int i=materialIndex*MAT_DATA_SIZE;
vec4 roughnessAndNormal=fetchMatData(i+MAT_ROW_ROUGHNESS_NORMAL);
int normalMapIndex=int(roughnessAndNormal.y);
if(normalMapIndex>=0
#ifdef USE_MATERIALX_NORMAL_MAPS
&&fract(roughnessAndNormal.y)<0.25
#endif
){

vec3 tq=cross(dp2,normal);
vec3 tp=cross(normal,dp1);
vec3 dpdu=tq*pW.x+tp*pX.x;
vec3 ve=tq*pW.y+tp*pX.y;
float dY=max(dot(dpdu,dpdu),dot(ve,ve));
if(dY>1e-12){
float vp=inversesqrt(dY);
dpdu*=vp;
ve*=vp;
}
else{

vec3 pe=abs(normal.z)<0.999
?vec3(0.0,0.0,1.0)
:vec3(0.0,1.0,0.0);
dpdu=normalize(cross(pe,normal));
ve=cross(normal,dpdu);
}

vec3 n=2.0*sampleMap(normalMapIndex,uv).rgb-1.0;
n.xy*=roughnessAndNormal.zw;
n=normalize(n);

mat3 tbn=mat3(dpdu,ve,normal);

return normalize(tbn*n);
}else{
return normal;
}
}
#endif

#ifdef USE_MATERIALX_NORMAL_MAPS
void materialx_normal(inout SurfaceInteraction si){
vec4 m=fetchMatData(si.materialIndex*MAT_DATA_SIZE+MAT_ROW_ROUGHNESS_NORMAL);
if(fract(m.y)<0.25)return;
int index=int(m.y);
vec3 value=sampleMap(index,getMapUvSet(index,si.uv,si.uv1)).rgb;
vec3 d=value*2.0-1.0;
if(dot(value,value)==0.0)d=vec3(0.0,0.0,1.0);
si.normal=normalize(normalize(si.geometryTangent)*d.x*m.z+normalize(si.geometryBitangent)*d.y*m.w+si.vertexNormal*d.z);
}
#endif

`
    });
}
export default createMaterialBufferGlsl();
