import { FragmentShader, glsl, Shader } from '../shader.js';
/**
 * Normalize
 */
const normalizeRayTraceOutput = new FragmentShader({
    name: 'normalizeRayTraceOutput',
    outputs: ['color', 'albedo', 'normal', 'shadowCatcher'],
    uniforms: {
        colorTex: Shader.uniform('sampler2D'),
        albedoTex: Shader.uniform('sampler2D'),
        normalTex: Shader.uniform('sampler2D'),
        shadowCatcherTex: Shader.uniform('sampler2D'),
        catcherMomentsTex: Shader.uniform('sampler2D'),
        sampleCount: Shader.uniform('float', 1),
        lightScale: Shader.uniform('vec2', [1, 1])
    },
    main: glsl `
void main(){
vec2 uv=lightScale*v_Texcoord;
vec4 ur=sample_albedoTex(uv);
float hit=ur.a;
vec4 uB=sample_normalTex(uv);

float vk=max(uB.a,1.0);
vec3 albedo=ur.rgb/vk;
vec3 normal=uB.rgb/vk;
vec4 shadowCatcher=sample_shadowCatcherTex(uv);

float uF=sample_catcherMomentsTex(uv).w;
float opacity=uF>0.0?shadowCatcher.a/uF:0.0;
shadowCatcher/=sampleCount;
shadowCatcher.a=1.0-shadowCatcher.r*opacity;
vec4 vt=sample_colorTex(uv);

vec4 light=vec4(vt.rgb/(hit>0.0?hit:sampleCount),vt.a/sampleCount);

out_normal=dot(normal,normal)>0.1?vec4(normal*0.5+0.5,1.0):vec4(0.0);
out_albedo=vec4(albedo,1.0);
out_shadowCatcher=shadowCatcher;
out_color=light;
}
`
});
export default normalizeRayTraceOutput;
