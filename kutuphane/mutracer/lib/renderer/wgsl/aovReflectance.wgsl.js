import proposals from './aovReflectanceSamples.wgsl.js';
// Directional-hemispherical quadrature of the supported unlayered OpenPBR
// reflection lobes. Keep the original 256 cosine/VNDF proposals and weights;
// evaluate diffuse and reflection together without traversing the full layered
// BSDF twice. Callers reject coat, fuzz, anisotropy, SSS and thin film first.
export default proposals + /* wgsl */ `
struct oS{
diffuse:vec3f,
specular:vec3f,
}
fn hN(prepared:OpenPbrPreparedBsdf,rX:bool,lA:bool)->oS{
var result=oS();
let view=prepared.viewLocal;
if(view.z<=1e-6){return result;}
let material=prepared.material;
let alpha=vec2f(material.alphaX,material.alphaY);
let mK=aD(view,alpha);
let jz=prepared.weights[OPENPBR_LOBE_DIFFUSE];
let fX=prepared.weights[OPENPBR_LOBE_METAL];
let specularWeight=prepared.weights[OPENPBR_LOBE_SPECULAR];
var dX=1.0;
if(lA&&prepared.dielectricMsProbability>0.0){
dX=max(bb(prepared.refractionEtaTOverEtaI,prepared.specularAlpha),1e-12);
}
let ch=normalize(vec3f(alpha,1.0)*view);
let rW=min(ch.z,1.0);
let kw=1.0+rW;
let count=256u*min(rtUniform.loopUnrollGuard,4u)/4u;
for(var i=0u;i<count;i++){
let pair=i/2u;
let u=vec2f((f32(pair)+0.5)/f32(count/2u),
fract(f32(reverseBits(pair))*2.3283064365386963e-10+0.37));
let proposal=hr[pair];

let hO=prepared.specularAlpha<0.001||count!=256u;
var light=vec3f(proposal.xy,sqrt(max(0.0,1.0-dot(proposal.xy,proposal.xy))));
if(hO){light=aM(u);}
if((i&1u)!=0u){
let kP=(1.0-u.y)*kw;
let dr=sqrt(max(0.0,(kP+(1.0-rW))*(u.y*kw)));
var half=normalize(vec3f(alpha,1.0)*vec3f(ch.xy+dr*proposal.zw,kP));
if(hO){half=aA(view,alpha,u);}
light=reflect(-view,half);
}

if(light.z<=0.0){continue;}
let half=normalize(view+light);
let specularPdf=mK*sampling_ggx_ndf(half,alpha)/(4.0*view.z);
let pdf=0.5*(light.z*INVPI+specularPdf);

let av=openpbr_to_local(prepared.basis,openpbr_to_world(prepared.basis,light));
if(av.z<=0.0){continue;}
let scale=abs(av.z)/(pdf*f32(count));
if(rX&&jz>0.0){
let compensation=prepared.diffuseSpecularEnergyCompensation*au(
prepared.specularEtaTOverEtaI,prepared.specularAlpha,abs(av.z));
var unusedPdf=0.0;
result.diffuse+=jz*bC(material,prepared.diffuseColor,
view,av,compensation,&unusedPdf)*scale;
}
if(lA){
let evaluatedHalf=normalize(view+av);
let viewHalf=abs(dot(view,evaluatedHalf));
var fresnel=vec3f(0.0);
if(specularWeight>0.0){
var dielectric=vec3f(ae(viewHalf,material.relativeIor));
if(material.thinWalled){dielectric=ar(dielectric,material.transmissionWeight);}
fresnel+=specularWeight*material.specularColor*dielectric;
}
if(fX>0.0){
fresnel+=fX*material.specularWeight*openpbr_metal_fresnel(viewHalf,
material.baseWeight*material.baseColor,material.specularColor);
}
let sW=sampling_ggx_ndf(evaluatedHalf,alpha)*mK
*aD(av,alpha)/(4.0*max(av.z*view.z,1e-8));
var reflection=fresnel*sW;
if(fX>0.0&&prepared.metalMsFactor>0.0){
let factor=min(prepared.metalMsFactor*aR(prepared.specularAlpha,av.z),1.0/max(av.z,1e-8));
reflection+=fX*prepared.metalMsScale*factor*INVPI;
}
if(prepared.dielectricMsProbability>0.0){
let pZ=prepared.dielectricMsViewLoss*aX(
prepared.refractionEtaTOverEtaI,prepared.specularAlpha,abs(av.z))/dX;
let factor=min(pZ*prepared.dielectricMsReflectionRatio,1.0/abs(av.z));
reflection+=prepared.dielectricMsReflectionScale*factor*INVPI;
}
result.specular+=reflection*scale;
}
}
return result;
}
fn yf(prepared:OpenPbrPreparedBsdf)->oS{
return hN(prepared,true,true);
}
`;
