// The three wavelength continuations run inside one fragment invocation.
export const spectralPrefixGlsl = /* glsl */ `
struct eE{
bool ready;vec4 result;RayTraceAuxiliary aux;
uvec4 rng;uint counter;uint bounce;
};
eE eB[2];
bool spActive=true;
int spChannel;
int qB=0;
int fD=-1;
struct qK{
SurfaceInteraction si;OpenPbrResolvedMaterial mat;RayTraceAuxiliary aux;
uvec4 rng;uint counter;uint bounce;
};
qK me;
bool gd(OpenPbrResolvedMaterial mat){
return mat.transmissionDispersionScale>0.0&&mat.specularIor!=1.0;
}
void qC(inout Path path){
spActive=false;pathChannel=spChannel;
path.li=sampling_spectral_rgb_filter(path.li,spChannel);
}
vec4 rP(int slot,inout RayTraceAuxiliary aux){
eE oP=eB[slot];
aux=oP.aux;s0=oP.rng;hashedCounter=oP.counter;samplingBounce=oP.bounce;
return vec4(sampling_spectral_rgb_filter(oP.result.rgb,spChannel),oP.result.a);
}
vec4 spFinish(int slot,vec4 result,RayTraceAuxiliary aux){
if(!spActive)return result;
if(spChannel==1)eB[slot]=eE(true,result,aux,s0,hashedCounter,samplingBounce);
return vec4(sampling_spectral_rgb_filter(result.rgb,spChannel),result.a);
}
`;
export const prefixRandomBindings = {
    rng: ['uvec4', 's0'], counter: ['uint', 'hashedCounter'], bounce: ['uint', 'samplingBounce']
};
export function prefixCheckpoint(name, bindings) {
    return `struct ${name}State{
${Object.entries(bindings).map(([key, [type]]) => `  ${type} ${key};`).join('\n')}\n};\n${name}State ${name};\n`;
}
export function prefixSave(name, bindings) {
    return Object.entries(bindings).map(([key, [, value]]) => `${name}.${key} = ${value};`).join('\n');
}
export function prefixRestore(name, bindings) {
    return Object.entries(bindings).map(([key, [, value]]) => `${value} = ${name}.${key};`).join('\n');
}
