import { easuShader } from './easu.wgsl.js';
import { composeDefine } from './compose.frag.wgsl.js';
/** Scene-linear log2 range covered by the tone lookup table. */
export const TONE_LUT_LOG2 = [-24, 24];
export const TONE_LUT_SIZE = 1024;
/** Detail compensation defaults and fixed regularizers shared by the Web and native passes. */
export const EASU_DETAIL = {
    ratioRange: [0.7, 1.43], depthThreshold: 0.02, coverageThreshold: 0.95,
    // Albedo below this is treated as black; relative depth tolerance floor.
    minimumAlbedo: 1e-3, depthTolerance: 1e-4,
    // Regularizes the local albedo variance of the albedo-radiance fit, in squared albedo units.
    guidedEpsilon: 1e-4,
};
// Tone table lookups and display encoding shared by the detail passes; tone.x is the maximum display value.
const toneCodingDefine = /* wgsl */ `
@group(0)@binding(8)var toneLut:texture_2d<f32>;
@group(0)@binding(9)var<uniform>tone:vec4f;
fn vS(row:i32,u:vec3f)->vec3f{
let last=f32(textureDimensions(toneLut).x-1u);let p=clamp(u,vec3f(0),vec3f(1))*last;
let i=vec3i(floor(p));let j=min(i+1,vec3i(i32(last)));let f=p-floor(p);
var result=vec3f(0);
for(var c=0;c<3;c++){result[c]=mix(textureLoad(toneLut,vec2i(i[c],row),0)[c],textureLoad(toneLut,vec2i(j[c],row),0)[c],f[c]);}
return result;
}
fn uH(AG:vec3f)->vec3f{return vS(0,(AG-(${TONE_LUT_LOG2[0]}.0))/${TONE_LUT_LOG2[1] - TONE_LUT_LOG2[0]}.0);}
fn uI(d:vec3f)->vec3f{return vS(1,sqrt(max(d,vec3f(0))/tone.x));}

fn zh(d:vec3f,ratio:vec3f)->vec3f{
let x=uI(d);
let changed=max(d+uH(x+log2(max(ratio,vec3f(1e-6))))-uH(x),vec3f(0));
return select(changed,d,abs(ratio-vec3f(1))<vec3f(1e-4));
}
fn pU(c:vec3f)->vec3f{
let a=max(c,vec3f(0));
return select(pow((a+0.055)/1.055,vec3f(2.4)),a/12.92,a<=vec3f(0.04045));
}
fn tn(c:vec3f)->vec3f{
let a=max(c,vec3f(0));
return select(1.055*pow(a,vec3f(1.0/2.4))-0.055,a*12.92,a<=vec3f(0.0031308));
}
`;
/**
 * guided: scale only the albedo-correlated part of local scene-linear radiance (default);
 * separate: lobe-share approximation; silhouettes: depth-guided edge reconstruction.
 * The last two are retained for comparisons.
 */
export function easuDetailShader(separate = false, silhouettes = false, guided = true) {
    return easuShader.replace(`@vertex fn vertex`, /* wgsl */ `
@group(0)@binding(2)var diffuseHi:texture_2d<f32>;
@group(0)@binding(3)var specularHi:texture_2d<f32>;
@group(0)@binding(4)var depthHi:texture_2d<f32>;
@group(0)@binding(5)var diffuseLo:texture_2d<f32>;
@group(0)@binding(6)var specularLo:texture_2d<f32>;
@group(0)@binding(7)var<uniform>detail:vec4f;
${silhouettes ? '@group(0) @binding(10) var depthLo: texture_2d<f32>;' : ''}
${guided ? '@group(0) @binding(11) var slopeLo: texture_2d<f32>;\n@group(0) @binding(12) var offsetLo: texture_2d<f32>;' : ''}
fn cZ(image:texture_2d<f32>,p:vec2i)->vec4f{
return textureLoad(image,clamp(p,vec2i(0),vec2i(textureDimensions(image))-1),0);
}
${toneCodingDefine}
@vertex fn vertex`).replace(`return clamp(result/total,lower,upper);`, /* wgsl */ `
let color=clamp(result/total,lower,upper);
var diffuse=vec4f(0);var specular=vec4f(0);
for(var i=0u;i<12u;i++){

let weight=sM(vec2f(offsets[i])-phase,direction,length,lobe);
diffuse+=cZ(diffuseLo,base+offsets[i])*weight;
specular+=cZ(specularLo,base+offsets[i])*weight;
}
let dlo=min(min(cZ(diffuseLo,base),cZ(diffuseLo,base+vec2i(1,0))),min(cZ(diffuseLo,base+vec2i(0,1)),cZ(diffuseLo,base+vec2i(1,1))));
let dhi=max(max(cZ(diffuseLo,base),cZ(diffuseLo,base+vec2i(1,0))),max(cZ(diffuseLo,base+vec2i(0,1)),cZ(diffuseLo,base+vec2i(1,1))));
let slo=min(min(cZ(specularLo,base),cZ(specularLo,base+vec2i(1,0))),min(cZ(specularLo,base+vec2i(0,1)),cZ(specularLo,base+vec2i(1,1))));
let shi=max(max(cZ(specularLo,base),cZ(specularLo,base+vec2i(1,0))),max(cZ(specularLo,base+vec2i(0,1)),cZ(specularLo,base+vec2i(1,1))));
diffuse=clamp(diffuse/total,dlo,dhi);specular=clamp(specular/total,slo,shi);
${guided ? `var slope=vec4f(0);var ps=vec4f(0);
for(var i=0u;i<12u;i++){
let weight=sM(vec2f(offsets[i])-phase,direction,length,lobe);
slope+=cZ(slopeLo,base+offsets[i])*weight;ps+=cZ(offsetLo,base+offsets[i])*weight;
}
var ql=cZ(slopeLo,base);var tf=ql;var kM=cZ(offsetLo,base);var oA=kM;
for(var k=1;k<4;k++){
let q=base+vec2i(k&1,k>>1u);let a=cZ(slopeLo,q);let b=cZ(offsetLo,q);
ql=min(ql,a);tf=max(tf,a);kM=min(kM,b);oA=max(oA,b);
}
slope=clamp(slope/total,ql,tf);ps=clamp(ps/total,kM,oA);` : ''}
let p=vec2i(position.xy);let size=vec2i(textureDimensions(depthHi));
let d=textureLoad(diffuseHi,p,0);let s=textureLoad(specularHi,p,0);let z=textureLoad(depthHi,p,0).xy;
let sg=max(detail.w,detail.z*abs(z.x));
let radius=max(vec2i(1),vec2i(ceil(outputSize.xy/vec2f(textureDimensions(colorImage)))));

var silhouette=false;let inverse=1.0/max(z.x,1e-6);
let directions=array<vec2i,4>(vec2i(1,0),vec2i(0,1),vec2i(1,1),vec2i(1,-1));
for(var k=0;k<4;k++){
let a=textureLoad(depthHi,clamp(p+directions[k]*radius,vec2i(0),size-1),0).xy;
let b=textureLoad(depthHi,clamp(p-directions[k]*radius,vec2i(0),size-1),0).xy;
silhouette=silhouette||abs(a.y-z.y)>0.5||abs(b.y-z.y)>0.5||
(min(min(a.y,b.y),z.y)>0.0&&abs(1.0/max(a.x,1e-6)+1.0/max(b.x,1e-6)-2.0*inverse)>detail.z*inverse);
}
${silhouettes ? `  
let guided=min(d.a,s.a)>=detail.y;
if(silhouette&&z.y>=0.5&&!guided){return color;}
if(silhouette){

let center=vec2i(round(point));var front=vec4f(0);var back=vec4f(0);var oM=0.0;var pR=0.0;
for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
let q=center+vec2i(x,y);let offset=vec2f(q)-point;
let rC=cZ(depthLo,q).xy;let yM=exp(-dot(offset,offset));
let zX=exp(-pow(abs(rC.x-z.x)/sg,2.0));
let sample=nD(q);let value=vec4f(pU(sample.rgb),sample.a);
let f=yM*rC.y*rC.y*select(1.0,zX,z.y>0.0);let b=yM*(1.0-rC.y)*(1.0-rC.y);
front+=value*f;oM+=f;back+=value*b;pR+=b;
}}
let uc=oM>1e-3;let xl=pR>1e-3;
if(!uc&&!xl){return color;}
var zB=select(back/max(pR,1e-8),front/max(oM,1e-8),uc);
if(uc&&xl){zB=mix(back/pR,front/oM,z.y);}
return vec4f(tn(zB.rgb),zB.a);
}
` : '  if(silhouette){return color;}\n'}  let valid=min(min(d.a,s.a),min(diffuse.a,specular.a))>=detail.y&&z.y>=detail.y;
if(!valid){return color;}
let low=diffuse.rgb+specular.rgb;
var ratio=clamp((d.rgb+s.rgb)/max(low,vec3f(detail.x)),vec3f(outputSize.z),vec3f(outputSize.w));
${separate ? `
let share=diffuse.rgb/max(low,vec3f(detail.x));
let rd=clamp(d.rgb/max(diffuse.rgb,vec3f(detail.x)),vec3f(outputSize.z),vec3f(outputSize.w));
let rs=clamp(s.rgb/max(specular.rgb,vec3f(detail.x)),vec3f(outputSize.z),vec3f(outputSize.w));
ratio=share*rd+(vec3f(1)-share)*rs;` : ''}
${guided ? `
let yH=slope.rgb*low+ps.rgb;
ratio=select(ratio,clamp((slope.rgb*(d.rgb+s.rgb)+ps.rgb)/max(yH,vec3f(1e-8)),vec3f(outputSize.z),vec3f(outputSize.w)),yH>vec3f(1e-8));` : ''}
ratio=select(vec3f(1),ratio,low>vec3f(detail.x));

return vec4f(tn(zh(pU(color.rgb),ratio)),color.a);`);
}
// Exact box overlap integrates noninteger footprints instead of point sampling.
export const albedoDownsampleShader = (depthOutput = false) => /* wgsl */ `
@group(0)@binding(0)var diffuse:texture_2d<f32>;
@group(0)@binding(1)var specular:texture_2d<f32>;
@group(0)@binding(2)var<uniform>outputSize:vec4f;
@group(0)@binding(3)var depth:texture_2d<f32>;
@vertex fn vertex(@builtin(vertex_index)index:u32)->@builtin(position)vec4f{
let p=vec2f(f32((index<<1u)&2u),f32(index&2u));return vec4f(p*2.0-1.0,0,1);
}
struct uO{@location(0)diffuse:vec4f,@location(1)specular:vec4f, ${depthOutput ? '@location(2) depth: vec4f,' : ''}}
@fragment fn fragment(@builtin(position)p:vec4f)->uO{
let scale=vec2f(textureDimensions(diffuse))/outputSize.xy;
let start=floor(p.xy)*scale;let end=start+scale;
var d=vec4f(0);var s=vec4f(0);var nearest=3.4e38;var hits=0.0;
for(var y=i32(floor(start.y));y<i32(ceil(end.y));y++){
for(var x=i32(floor(start.x));x<i32(ceil(end.x));x++){
let tG=max(vec2f(0),min(vec2f(vec2i(x+1,y+1)),end)-max(vec2f(vec2i(x,y)),start));let weight=tG.x*tG.y;
let a=textureLoad(diffuse,vec2i(x,y),0);let b=textureLoad(specular,vec2i(x,y),0);let z=textureLoad(depth,vec2i(x,y),0).xy;
d+=vec4f(a.rgb*a.a,a.a)*weight;s+=vec4f(b.rgb*b.a,b.a)*weight;
hits+=z.y*weight;if(z.y>0.0){nearest=min(nearest,z.x);}
}
}
var result:uO;
${depthOutput ? 'result.depth=vec4f(select(0.0,nearest,hits>0.0),hits/(scale.x*scale.y),0,0);' : ''}
result.diffuse=vec4f(d.rgb/max(d.a,1e-8),d.a/(scale.x*scale.y));
result.specular=vec4f(s.rgb/max(s.a,1e-8),s.a/(scale.x*scale.y));return result;
}
`;
// Builds the tone lookup rows for the current grading and tone mapping.
// toneMappingParams: x mode, y maximum display value, z exposure, w 1 for extended output.
export const toneLutShader = /* wgsl */ `
@group(0)@binding(0)var<uniform>toneMappingParams:vec4f;
@group(0)@binding(1)var<uniform>colorGradingParams:vec4f;
${composeDefine}
fn xI(x:f32)->vec3f{
var v=fm(vec3f(x)*toneMappingParams.z);
if(toneMappingParams.w<0.5){v=bH(v);}
return v;
}
@vertex fn vertex(@builtin(vertex_index)index:u32)->@builtin(position)vec4f{
let p=vec2f(f32((index<<1u)&2u),f32(index&2u));return vec4f(p*2.0-1.0,0,1);
}
@fragment fn fragment(@builtin(position)p:vec4f)->@location(0)vec4f{
let u=floor(p.x)/${TONE_LUT_SIZE - 1}.0;
if(p.y<1.0){return vec4f(xI(exp2(mix(${TONE_LUT_LOG2[0]}.0,${TONE_LUT_LOG2[1]}.0,u))),1);}
let d=u*u*toneMappingParams.y;var result=vec3f(0);
for(var c=0;c<3;c++){
var lo=${TONE_LUT_LOG2[0]}.0;var hi=${TONE_LUT_LOG2[1]}.0;
for(var i=0;i<28;i++){let mid=0.5*(lo+hi);if(xI(exp2(mid))[c]<d){lo=mid;}else{hi=mid;}}
result[c]=0.5*(lo+hi);
}
return vec4f(result,1);
}
`;
// Per low-resolution pixel, fits scene-linear radiance x ~ slope * albedo + offset over a
// 3x3 window of guided samples, per channel (a guided-filter regression). Flat albedo
// gives slope ~0, so its radiance is not modulated; tone.y regularizes the variance.
export const guidedCoefficientShader = /* wgsl */ `
@group(0)@binding(0)var colorImage:texture_2d<f32>;
@group(0)@binding(1)var diffuseLo:texture_2d<f32>;
@group(0)@binding(2)var specularLo:texture_2d<f32>;
${toneCodingDefine}
fn xZ(image:texture_2d<f32>,p:vec2i)->vec4f{return textureLoad(image,clamp(p,vec2i(0),vec2i(textureDimensions(image))-1),0);}
@vertex fn vertex(@builtin(vertex_index)index:u32)->@builtin(position)vec4f{
let p=vec2f(f32((index<<1u)&2u),f32(index&2u));return vec4f(p*2.0-1.0,0,1);
}
struct uO{@location(0)slope:vec4f,@location(1)offset:vec4f,}
@fragment fn fragment(@builtin(position)position:vec4f)->uO{
let center=vec2i(position.xy);
var weight=0.0;var gr=vec3f(0);var nr=vec3f(0);var rD=vec3f(0);var sV=vec3f(0);
for(var y=-1;y<=1;y++){for(var x=-1;x<=1;x++){
let q=center+vec2i(x,y);let d=xZ(diffuseLo,q);let s=xZ(specularLo,q);
let w=step(0.5,min(d.a,s.a));let albedo=d.rgb+s.rgb;
let radiance=exp2(uI(pU(xZ(colorImage,q).rgb)));
weight+=w;gr+=albedo*w;nr+=radiance*w;rD+=albedo*radiance*w;sV+=albedo*albedo*w;
}}
var result:uO;
if(weight<1.0){return result;}
gr/=weight;nr/=weight;rD/=weight;sV/=weight;
let slope=max((rD-gr*nr)/(sV-gr*gr+vec3f(tone.y)),vec3f(0));
result.slope=vec4f(slope,1);result.offset=vec4f(nr-slope*gr,1);
return result;
}
`;
