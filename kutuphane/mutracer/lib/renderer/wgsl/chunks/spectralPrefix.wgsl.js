// Spectral checkpoint source shared by browser and native generation.
// Structured-sample caches are pure dimension lookups; only PCG, hashed draws
// and the two current-bounce indices need restoring.
export function spectralPrefixWgsl(shareSecondary = true) {
    return /* wgsl */ `
struct eE{
ready:bool,
result:vec4f,
aux:RayTraceAuxiliary,
rng:vec4u,
counter:u32,
bounce:u32,
vertex:u32,
}
var<private>eB:array<eE,2>;
var<private>spActive:bool;
var<private>se:bool;
var<private>spChannel:i32;
var<private>ll:f32;
var<private>qB:i32;
var<private>fD:i32=-1;

fn wP(channel:i32,wavelength:f32,xv:bool){
se=SPECTRAL&&rtUniform.dispersionWavelengths!=1${shareSecondary ? '' : ' && false'};
spChannel=channel;ll=wavelength;
spActive=se&&!xv;
qB=0;
}
fn gd(ma:OpenPbrResolvedMaterial)->bool{
return ma.transmissionDispersionScale>0.0&&ma.specularIor!=1.0;
}
fn qC(path:ptr<function,Path>,si:ptr<function,SurfaceInteraction>){
spActive=false;
(*path).li=sampling_spectral_rgb_filter((*path).li,spChannel);
(*si).spectralChannel=spChannel;(*si).wavelength=ll;
}
fn rP(slot:i32,aux:ptr<function,RayTraceAuxiliary>)->vec4f{
let oP=eB[slot];
*aux=oP.aux;
s0=oP.rng;hashedCounter=oP.counter;
samplingBounce=oP.bounce;bounceIndex=oP.vertex;
return vec4f(sampling_spectral_rgb_filter(oP.result.rgb,spChannel),oP.result.a);
}
fn spFinish(slot:i32,result:vec4f,aux:RayTraceAuxiliary)->vec4f{
if(!spActive){return result;}
if(spChannel==1){
eB[slot]=eE(true,result,aux,s0,hashedCounter,samplingBounce,bounceIndex);
}
return vec4f(sampling_spectral_rgb_filter(result.rgb,spChannel),result.a);
}
`;
}
export const prefixRandomBindings = {
    rng: ['vec4u', 's0'], counter: ['u32', 'hashedCounter'],
    bounce: ['u32', 'samplingBounce'], vertex: ['u32', 'bounceIndex']
};
export function prefixCheckpoint(name, bindings) {
    return `struct ${name}State{
${Object.entries(bindings).map(([key, [type]]) => `  ${key}: ${type},`).join('\n')}\n}\nvar<private> ${name}: ${name}State;\n`;
}
export function prefixSave(name, bindings) {
    return Object.entries(bindings).map(([key, [, value]]) => `${name}.${key} = ${value};`).join('\n');
}
export function prefixRestore(name, bindings) {
    return Object.entries(bindings).map(([key, [, value]]) => `${value} = ${name}.${key};`).join('\n');
}
