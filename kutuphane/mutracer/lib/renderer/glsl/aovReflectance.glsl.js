import proposals from './aovReflectanceSamples.glsl.js';
// GLSL mirror of the shared 256-proposal, fused OpenPBR reflection quadrature.
export default proposals + /* glsl */ `
void aovReflectance(OpenPbrPreparedBsdf prepared,bool rX,bool lA,out vec3 diffuse,out vec3 specular){
diffuse=vec3(0.0);specular=vec3(0.0);
vec3 view=prepared.viewLocal;
if(view.z<=1e-6){return;}
OpenPbrResolvedMaterial material=prepared.material;
vec2 alpha=vec2(material.alphaX,material.alphaY);
float mK=aD(view,alpha);
float jz=prepared.weights[OPENPBR_LOBE_DIFFUSE];
float fX=prepared.weights[OPENPBR_LOBE_METAL];
float specularWeight=prepared.weights[OPENPBR_LOBE_SPECULAR];
float dX=1.0;
if(lA&&prepared.dielectricMsProbability>0.0){
dX=max(bb(prepared.refractionEtaTOverEtaI,prepared.specularAlpha),1e-12);
}
vec3 ch=normalize(vec3(alpha,1.0)*view);
float rW=min(ch.z,1.0);
float kw=1.0+rW;
uint count=256u;
for(uint i=0u;i<uint(NO_UNROLL(256));i++){
uint pair=i/2u;
vec2 u=vec2((float(pair)+0.5)/float(count/2u),
fract(float(reverseBits(pair))*2.3283064365386963e-10+0.37));
vec4 proposal=hr[pair];

bool hO=prepared.specularAlpha<0.001;
vec3 light=vec3(proposal.xy,sqrt(max(0.0,1.0-dot(proposal.xy,proposal.xy))));
if(hO){light=aM(u);}
if((i&1u)!=0u){
float kP=(1.0-u.y)*kw;
float dr=sqrt(max(0.0,(kP+(1.0-rW))*(u.y*kw)));
vec3 aa=normalize(vec3(alpha,1.0)*vec3(ch.xy+dr*proposal.zw,kP));
if(hO){aa=aA(view,alpha,u);}
light=reflect(-view,aa);
}

if(light.z<=0.0){continue;}
vec3 aa=normalize(view+light);
float specularPdf=mK*sampling_ggx_ndf(aa,alpha)/(4.0*view.z);
float pdf=0.5*(light.z*INVPI+specularPdf);

vec3 av=openpbr_to_local(prepared.basis,openpbr_to_world(prepared.basis,light));
if(av.z<=0.0){continue;}
float scale=abs(av.z)/(pdf*float(count));
if(rX&&jz>0.0){
float compensation=prepared.diffuseSpecularEnergyCompensation*au(
prepared.specularEtaTOverEtaI,prepared.specularAlpha,abs(av.z));
float unusedPdf=0.0;
diffuse+=jz*bC(material,prepared.diffuseColor,
view,av,compensation,unusedPdf)*scale;
}
if(lA){
vec3 evaluatedHalf=normalize(view+av);
float viewHalf=abs(dot(view,evaluatedHalf));
vec3 fresnel=vec3(0.0);
if(specularWeight>0.0){
vec3 dielectric=vec3(ae(viewHalf,material.relativeIor));
if(material.thinWalled){dielectric=ar(dielectric,material.transmissionWeight);}
fresnel+=specularWeight*material.specularColor*dielectric;
}
if(fX>0.0){
fresnel+=fX*material.specularWeight*openpbr_metal_fresnel(viewHalf,
material.baseWeight*material.baseColor,material.specularColor);
}
float sW=sampling_ggx_ndf(evaluatedHalf,alpha)*mK
*aD(av,alpha)/(4.0*max(av.z*view.z,1e-8));
vec3 reflection=fresnel*sW;
if(fX>0.0&&prepared.metalMsFactor>0.0){
float factor=min(prepared.metalMsFactor*aR(prepared.specularAlpha,av.z),1.0/max(av.z,1e-8));
reflection+=fX*prepared.metalMsScale*factor*INVPI;
}
if(prepared.dielectricMsProbability>0.0){
float pZ=prepared.dielectricMsViewLoss*aX(
prepared.refractionEtaTOverEtaI,prepared.specularAlpha,abs(av.z))/dX;
float factor=min(pZ*prepared.dielectricMsReflectionRatio,1.0/abs(av.z));
reflection+=prepared.dielectricMsReflectionScale*factor*INVPI;
}
specular+=reflection*scale;
}
}
return;
}
`;
