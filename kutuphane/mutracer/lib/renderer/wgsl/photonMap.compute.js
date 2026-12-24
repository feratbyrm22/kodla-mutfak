export const PHOTON_BYTES = 20;
export const PHOTON_GRID_SIZE = 262144;
export const PHOTON_REFERENCE_COUNT = 2 ** 18;
/** Internal density A/B, with the same progressive schedule in all modes. */
export function photonRadius(initial, batch, alpha = 2 / 3, photons = PHOTON_REFERENCE_COUNT, scaling = 'none') {
    const radius = initial * Math.pow(Math.max(1, batch), (alpha - 1) / 2);
    if (scaling === 'none' || photons === PHOTON_REFERENCE_COUNT)
        return radius;
    const exponent = scaling === 'ppm' ? (alpha - 1) / 2 : -1 / 2;
    return radius * Math.pow(Math.max(1, photons) / PHOTON_REFERENCE_COUNT, exponent);
}
/** Default photon-map batch: pixel count / 4, capped at 2^18. */
export function defaultPhotonMapPhotons(width, height, divisor = 4) {
    return Math.min(2 ** 18, Math.max(1, Math.round((width * height) / divisor)));
}
/** Power-of-two hash capacity, bounded independently of large photon batches. */
export function photonBucketCount(photons) {
    return Math.min(PHOTON_GRID_SIZE, 2 ** Math.ceil(Math.log2(Math.max(256, photons * 2))));
}
/** Shared texture address contract; payload is stored once, indices twice. */
export function photonLayout(count, perCasterRadius = false) {
    const buckets = photonBucketCount(count);
    const coarseHeaders = 8;
    const fineHeaders = coarseHeaders + buckets * 2;
    const coarseIndices = fineHeaders + buckets * 2;
    const fineIndices = coarseIndices + count;
    const directions = fineIndices + count;
    return { buckets, coarseHeaders, fineHeaders, coarseIndices, fineIndices, directions, texels: directions + count * (perCasterRadius ? 2 : 1) };
}
/** Batch-local hash buckets: count, two-level parallel prefix sum, then parallel scatter. */
export const photonGridCompute = /* wgsl */ `
struct Bucket{
count:atomic<u32>,
offset:u32,
cursor:atomic<u32>,
padding:u32,
}
struct Parameters{
radius:f32,
count:u32,
screenPixels:f32,
skipQuery:f32,
buckets:u32,
fineRadius:f32,
experiments:u32,
padding2:u32,
}
@group(0)@binding(0)var photons:texture_2d<u32>;
@group(0)@binding(1)var<storage,read_write>grid:array<Bucket>;
@group(0)@binding(2)var<uniform>parameters:Parameters;
@group(0)@binding(4)var headers:texture_storage_2d<r32uint,write>;
fn zs(cell:vec3i)->u32{
let p=bitcast<vec3u>(cell);
return((p.x*73856093u)^(p.y*19349663u)^(p.z*83492791u))&(parameters.buckets-1u);
}
fn vl(p:vec3f,layer:u32)->u32{
let radius=select(parameters.radius,parameters.fineRadius,layer==1u);
let mt=select(radius,2.0*radius,layer==1u);
return zs(vec3i(floor(p/mt)));
}
fn pp(layer:u32)->u32{
return layer*(parameters.buckets+parameters.buckets/256u);
}
fn fF(i:u32,value:u32){
let width=textureDimensions(headers).x;
textureStore(headers,vec2i(vec2u(i%width,i/width)),vec4u(value));
}
fn qu(i:u32)->vec4u{
let width=textureDimensions(photons).x;
return textureLoad(photons,vec2i(vec2u(i%width,i/width)),0);
}
fn rK(i:u32)->vec3f{
return bitcast<vec3f>(qu(i).xyz);
}
@compute@workgroup_size(64)
fn count(@builtin(global_invocation_id)id:vec3u){
if(id.x+id.y*4194240u>=parameters.count){
return;
}
let index=id.x+id.y*4194240u;
if(qu(index).w==0u){
return;
}
for(var layer=0u;layer<2u;layer++){
atomicAdd(&grid[pp(layer)+vl(rK(index),layer)].count,1u);
}
}

var<workgroup>scan:array<u32,256>;
fn jC(local:u32,value:u32)->u32{
scan[local]=value;
workgroupBarrier();
for(var stride=1u;stride<256u;stride*=2u){
var previous=0u;
if(local>=stride){
previous=scan[local-stride];
}
workgroupBarrier();
scan[local]+=previous;
workgroupBarrier();
}
return scan[local];
}
@compute@workgroup_size(256)
fn scanBlocks(@builtin(local_invocation_index)local:u32,@builtin(workgroup_id)group:vec3u){
let index=pp(group.y)+group.x*256u+local;
let count=atomicLoad(&grid[index].count);
let prefix=jC(local,count);
grid[index].offset=prefix-count;
if(local==255u){
atomicStore(&grid[pp(group.y)+parameters.buckets+group.x].count,prefix);
}
}
@compute@workgroup_size(256)
fn scanSums(@builtin(local_invocation_index)local:u32,@builtin(workgroup_id)group:vec3u){
let blocks=parameters.buckets/256u;
let chunk=(blocks+255u)/256u;
let first=local*chunk;
let start=pp(group.y)+parameters.buckets;
var count=0u;
for(var i=first;i<min(first+chunk,blocks);i++){
count+=atomicLoad(&grid[start+i].count);
}
let prefix=jC(local,count);
var offset=prefix-count;
for(var i=first;i<min(first+chunk,blocks);i++){
grid[start+i].offset=offset;
offset+=atomicLoad(&grid[start+i].count);
}
if(local==255u&&group.y==0u){
fF(0u,bitcast<u32>(parameters.radius));
fF(1u,prefix);
fF(2u,bitcast<u32>(parameters.screenPixels));
fF(3u,bitcast<u32>(parameters.skipQuery));
fF(4u,parameters.count);
fF(5u,parameters.buckets);
fF(6u,bitcast<u32>(parameters.fineRadius));
fF(7u,parameters.experiments);
}
}
@compute@workgroup_size(64)
fn scatter(@builtin(global_invocation_id)id:vec3u){
let eK=id.x+id.y*4194240u;
for(var layer=0u;layer<2u;layer++){
let start=pp(layer);
if(eK<parameters.buckets){
let offset=grid[start+eK].offset+grid[start+parameters.buckets+eK/256u].offset;
fF(8u+layer*parameters.buckets*2u+eK*2u,offset);
fF(9u+layer*parameters.buckets*2u+eK*2u,atomicLoad(&grid[start+eK].count));
}
if(eK<parameters.count&&qu(eK).w!=0u){
let tR=vl(rK(eK),layer);
let index=grid[start+tR].offset+grid[start+parameters.buckets+tR/256u].offset+atomicAdd(&grid[start+tR].cursor,1u);
fF(8u+parameters.buckets*4u+layer*parameters.count+index,eK);
}
}
}
`;
/** Packed photon payload: position f32 x3, RGBE8 flux, two octahedral directions. */
export const photonPackingWgsl = /* wgsl */ `
fn sC(v:vec2f)->vec2f{
return select(vec2f(-1.0),vec2f(1.0),v>=vec2f(0.0));
}
fn qU(n:vec3f)->vec2f{
let p=n/(abs(n.x)+abs(n.y)+abs(n.z));
let uv=select(p.xy,(vec2f(1.0)-abs(p.yx))*sC(p.xy),p.z<0.0);
return uv*.5+.5;
}
fn qT(uv:vec2f)->vec3f{
let p=uv*2.0-1.0;
var n=vec3f(p,1.0-abs(p.x)-abs(p.y));
if(n.z<0.0){
n=vec3f((vec2f(1.0)-abs(n.yx))*sC(n.xy),n.z);
}
return normalize(n);
}

fn um(value:vec3f)->u32{
let peak=max(max(value.x,value.y),value.z);
if(!(peak>0.0)){
return 0u;
}
let exponent=clamp(i32(floor(log2(peak)))+1,-126,127);
let rgb=vec3u(clamp(round(value*exp2(-f32(exponent))*255.0),vec3f(0.0),vec3f(255.0)));
return rgb.x|(rgb.y<<8u)|(rgb.z<<16u)|(u32(exponent+127)<<24u);
}
fn photonDecodeFlux(value:u32)->vec3f{
if(value==0u){
return vec3f(0.0);
}
return vec3f(f32(value&255u),f32((value>>8u)&255u),f32((value>>16u)&255u))*exp2(f32(i32(value>>24u)-127))/255.0;
}
`;
export const photonQueryWgsl = /* wgsl */ `${photonPackingWgsl}
@group(1)@binding(11)var photonMapData:texture_2d<u32>;
@group(1)@binding(12)var photonMapGrid:texture_2d<u32>;
fn photonLoad(i:u32)->vec4u{
let width=textureDimensions(photonMapData).x;
return textureLoad(photonMapData,vec2i(vec2u(i%width,i/width)),0);
}
fn photonIndexWord(i:u32)->u32{
let width=textureDimensions(photonMapGrid).x;
return textureLoad(photonMapGrid,vec2i(vec2u(i%width,i/width)),0).x;
}
fn yj(cell:vec3i)->u32{
let p=bitcast<vec3u>(cell);
return((p.x*73856093u)^(p.y*19349663u)^(p.z*83492791u))&(photonIndexWord(5u)-1u);
}

fn photonPixelFootprint(si:SurfaceInteraction)->f32{
let inverse=cameraUniform.viewProjectionInv;
let a=inverse*vec4f(0.0,0.0,-1.0,1.0);
let b=inverse*vec4f(2.0/rtUniform.outputSize.x,0.0,-1.0,1.0);
let origin=a.xyz/a.w;
let offset=b.xyz/b.w;
let eye=cameraUniform.viewInv[3].xyz;
let forward=normalize(cameraUniform.viewInv[2].xyz);
let depth=abs(dot(si.position-eye,forward));
let zd=max(abs(dot(origin-eye,forward)),1e-8);
let perspective=abs(inverse[2].w)>1e-8;
let footprint=length(offset-origin)*select(1.0,depth/zd,perspective);
let cosine=abs(dot(si.faceNormal,normalize(si.position-eye)));
return max(1e-8,footprint/sqrt(max(.0625,cosine)));
}
fn ta(si:SurfaceInteraction,prepared:OpenPbrPreparedBsdf,primary:bool,visible:bool)->vec3f{
if(samplingBounce>CAUSTIC_PHOTON_MAX_DEPTH||isCausticSpecular(prepared.material)||prepared.material.materialType==SHADOW_CATCHER){
return vec3f(0.0);
}
if(CAUSTIC_LIGHT_TRACING&&primary){
return vec3f(0.0);
}
let nq=bitcast<f32>(photonIndexWord(0u));
let screenPixels=bitcast<f32>(photonIndexWord(2u));
if(!(nq>0.0)||bitcast<f32>(photonIndexWord(3u))==1.0||(bitcast<f32>(photonIndexWord(3u))==2.0&&visible)){
return vec3f(0.0);
}
var radius=nq;
let experiments=photonIndexWord(7u);
let xQ=f32(experiments>>8u);
let uD=select(xQ,screenPixels,visible);
if(uD>0.0){
radius=min(radius,photonPixelFootprint(si)*uD);
}
let layer=select(0u,1u,visible&&screenPixels>0.0);
let mt=select(nq,2.0*bitcast<f32>(photonIndexWord(6u)),layer==1u);
let ub=vec3i(floor((si.position-vec3f(radius))/mt));
let vs=vec3i(floor((si.position+vec3f(radius))/mt));
let buckets=photonIndexWord(5u);
let uw=8u+layer*buckets*2u;
let indexStart=8u+buckets*4u+layer*photonIndexWord(4u);
let emitted=f32(photonIndexWord(4u));
var sum=vec3f(0.0);
for(var z=ub.z;z<=vs.z;z++){
for(var y=ub.y;y<=vs.y;y++){
for(var x=ub.x;x<=vs.x;x++){
let uo=vec3i(x,y,z);

let wp=vec3f(uo)*mt;
let padding=max(vec3f(mt*1e-5),abs(wp)*1e-6);
let pS=clamp(si.position,wp-padding,wp+vec3f(mt)+padding);
if(distance(pS,si.position)>=radius){continue;}
let tR=yj(uo);
let offset=photonIndexWord(uw+tR*2u);
let count=photonIndexWord(uw+1u+tR*2u);
for(var i=offset;i<offset+count;i++){
let index=photonIndexWord(indexStart+i);
let record=photonLoad(index);
let position=bitcast<vec3f>(record.xyz);

if(any(vec3i(floor(position/mt))!=uo)||distance(position,si.position)>=radius){
continue;
}
var kH=radius;
if((experiments&1u)!=0u){
let scale=bitcast<f32>(photonIndexWord(8u+buckets*4u+u32(emitted)*3u+index));
kH=min(radius,nq*scale);
if(!(kH>0.0)||distance(position,si.position)>=kH){continue;}
}
let directions=photonIndexWord(8u+buckets*4u+u32(emitted)*2u+index);
let normal=qT(vec2f(f32(directions&255u)/255.0,f32((directions>>8u)&127u)/127.0));
if(dot(normal,si.faceNormal)<0.9){
continue;
}
if(CAUSTIC_MNEE&&samplingBounce<=CAUSTIC_MNEE_MAX_DEPTH&&(directions&32768u)!=0u&&prepared.material.baseWeight*(1.0-prepared.material.baseMetalness)*(1.0-prepared.material.transmissionWeight)>0.0&&prepared.material.subsurfaceWeight==0.0){
continue;
}
let iC=qT(vec2f(f32((directions>>16u)&255u),f32(directions>>24u))/255.0);
let cosine=abs(dot(si.faceNormal,iC));
if(cosine<=0.0){
continue;
}
var flux=photonDecodeFlux(record.w)/emitted;
if(SPECTRAL){
flux=sampling_spectral_rgb_filter(flux,si.spectralChannel);
}
var pdf:f32;
let response=openpbr_eval_prepared(prepared,iC,&pdf);
sum+=response*flux/cosine*(radius*radius)/(kH*kH);
}
}
}
}
return sum/(PI*radius*radius);
}
`;
// Each translated 2x2 tile assigns all four labels once. Conditional on any
// stored photon, a uniform pixel label accepts it with probability 1/4; scaling
// accepted flux by four preserves the original expected density estimate.
// Only the first camera hit participates; specular prefixes and deeper queries
// keep the original estimator. Disjoint salts consume no sampling dimensions.
export function photonDirectQuerySource(enabled = false) {
    if (!enabled)
        return photonQueryWgsl;
    return photonQueryWgsl
        .replace('var sum=vec3f(0.0);', `let tc=am(aC,rtUniform.sequenceSeed^0x91e10da5u);
let xH=vec2u(cD(tc^0x68bc21ebu),cD(tc^0x967a889bu));
let uG=aJ+xH;
let xG=(uG.x&1u)|((uG.y&1u)<<1u);
var sum=vec3f(0.0);`)
        .replace('let record=photonLoad(index);', `if(primary&&(am(index,tc^0x02e5be93u)&3u)!=xG){continue;}
let record=photonLoad(index);`)
        .replace('var flux=photonDecodeFlux(record.w)/emitted;', `var flux=photonDecodeFlux(record.w)/emitted;
if(primary){flux*=4.0;}`);
}
/** Evidence-only per-query counters; no extra bindings or public render options. */
export function photonQuerySource(debugGroup = -1, directSubset = false) {
    const source = photonDirectQuerySource(directSubset);
    if (debugGroup < 50)
        return source;
    // Offline union-of-photons audit. Each depth is replayed with the same seed;
    // payloads are positions/normals rather than radiance, before path throughput.
    if (debugGroup >= 80) {
        const normal = debugGroup >= 130 || debugGroup === 81;
        const visible = debugGroup < 100;
        const depth = debugGroup - (normal ? 130 : 100);
        const selected = visible ? 'visible' : `!visible&&samplingBounce==${depth}u`;
        const payload = debugGroup === 82 ? 'vec3f(photonPixelFootprint(si),radius,1.0)' : normal ? 'si.faceNormal' : 'si.position';
        return 'var<private> photonQueryStats:vec3f;\n' + source.replace('return sum/(PI*radius*radius);', `if(${selected}){photonQueryStats=${payload};}return sum/(PI*radius*radius);`);
    }
    const selected = debugGroup === 50 || debugGroup === 73 ? 'visible' : debugGroup === 72 ? '!visible' : `!visible&&samplingBounce==${debugGroup - 51}u`;
    return 'var<private> photonQueryStats:vec3f;\n' + source
        .replace('var sum=vec3f(0.0);', 'var sum=vec3f(0.0);var reads=0u;var passed=0u;')
        .replace('let index=photonIndexWord(indexStart+i);', 'reads++;let index=photonIndexWord(indexStart+i);')
        .replace(debugGroup === 73 ? 'var flux=photonDecodeFlux' : 'let directions=photonIndexWord', debugGroup === 73 ? 'passed++;var flux=photonDecodeFlux' : 'passed++;let directions=photonIndexWord')
        .replace('return sum/(PI*radius*radius);', `if(${selected}){photonQueryStats${debugGroup === 72 ? '+' : ''}=vec3f(f32(reads),f32(passed),1.0);}return sum/(PI*radius*radius);`);
}
