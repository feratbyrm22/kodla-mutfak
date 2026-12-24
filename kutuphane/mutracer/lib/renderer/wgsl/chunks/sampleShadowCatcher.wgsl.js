import { queryState, pendingSceneQueryRef } from './queryPoints.wgsl.js';
// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
// Estimate the direct lighting integral using multiple importance sampling
// http://www.pbr-book.org/3ed-2018/Light_Transport_I_Surface_Reflection/Direct_Lighting.html#EstimatingtheDirectLightingIntegral
/** Light samples per catcher receiver; each issues one visibility query. */
export const SHADOW_CATCHER_LIGHT_SAMPLES = 4;
export function createSampleShadowCatcherWgsl(queryPoints = false, addressableQueries = false) {
    const pendingQuery = pendingSceneQueryRef(addressableQueries);
    const state = queryState(queryPoints, 'CatcherQueryState', 'catcherQueryState', { counts: 'vec2f', candidate: 'u32' }, addressableQueries);
    const { counts, candidate } = state.refs;
    return state.declarations + /*wgsl*/ `
const SHADOW_CATCHER_LIGHT_SAMPLES= ${SHADOW_CATCHER_LIGHT_SAMPLES}u;

fn sampleShadowCatcher(si:SurfaceInteraction,bounce:i32,path:ptr<function,Path>${queryPoints ? ', resume: bool' : ''})->vec2f{
let sh=-(*path).ray.d;
${queryPoints ? '  if (!resume) {\n' : ''}  ${state.init('counts', 'vec2f(0.0)')}
${queryPoints ? `${state.init('candidate', '0u')} }var resumed=resume;
` : ''}

if(rtUniform.shadowCatcherChoiceCount>0){
for(${queryPoints ? '' : 'var candidate = 0u'}; ${candidate} <SHADOW_CATCHER_LIGHT_SAMPLES; ${candidate}++){
${queryPoints ? '      if (!resumed) {\n' : ''}      var lightSample:LightSampleRec;
let oe=vec3f(sample2D(lightDim(${candidate},1u)),sample1D(lightDim(${candidate},0u)));
hy(
si.position,
oe,
rtUniform.shadowCatcherChoiceOffset,
rtUniform.shadowCatcherChoiceCount,
1.0,
&lightSample
);
let lightDir=lightSample.direction;
let cosThetaL=dot(si.normal,lightDir);
let rI=dot(si.normal,sh)*cosThetaL;
if(lightSample.pdf>0.0&&rI>=0.0){
if(dot(lightSample.emission,luminance)*abs(cosThetaL)>0.0){
var ray:Ray;
initRay(&ray,si.position+EPS*lightDir,lightDir);
${queryPoints ? /* wgsl */ `          la(ray,lightSample.dist-EPS,si.triangleIndex,si.instanceIndex,2);
return ${counts};
}
}
continue;
}
resumed=false;
let occluded= ${pendingQuery}.occluded;
` : /* wgsl */ `          let occluded=intersectSceneShadow(ray,lightSample.dist-EPS,si.triangleIndex,si.instanceIndex);
`}          ${counts} +=vec2f(select(0.0,1.0,occluded),1.0);
${queryPoints ? '' : '        }\n      }'}
}
}
(*path).fromEye=false;
return ${counts};
}
`;
}
export default createSampleShadowCatcherWgsl();
