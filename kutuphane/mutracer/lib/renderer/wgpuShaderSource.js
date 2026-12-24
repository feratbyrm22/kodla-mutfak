import { researchTransport } from './researchTransport.js';
import rayTraceCompute from './wgsl/rayTrace.compute.js';
import { WGPU_SCENE_FEATURE_BITS } from './WGPUSceneFeatures.js';
import { MATERIAL_TEXTURE_DEFINES } from './materialTextureSlots.js';
import { WGPU_RUNTIME_VERTEX_CONSTANTS, runtimeVertexLayoutSource } from './wgpuVertexLayout.js';
export const WGPU_SHADER_DEFINE_KEYS = ['NUM_MAPS', 'TLAS_STACK_SIZE', 'BLAS_STACK_SIZE', 'NUM_UNIFORM_LIGHTS'];
const constantsNotUsed = [
    ...Object.keys(WGPU_SCENE_FEATURE_BITS), 'USE_BACKGROUND', 'USE_BACKGROUND_MAP',
    'USE_GROUNDED_BACKGROUND', ...MATERIAL_TEXTURE_DEFINES, 'USE_ANISOTROPY_DIRECTIONS',
    'USE_COAT_NORMAL_FRAMES', 'HAS_ALPHA_BLEND', 'HAS_ALPHA_MASK'
];
export function wgpuPipelineConstantKeys(constants, runtimeVertexLayout = false) {
    return Object.keys(constants).sort().filter(key => !WGPU_SHADER_DEFINE_KEYS.includes(key) && !constantsNotUsed.includes(key) &&
        !(runtimeVertexLayout && WGPU_RUNTIME_VERTEX_CONSTANTS.includes(key)));
}
export function wgpuShaderPreamble(constants, bake = false, runtimeVertexLayout = false) {
    const defineCode = WGPU_SHADER_DEFINE_KEYS.map(key => `const ${key} = ${constants[key]};`).join('\n');
    const keys = wgpuPipelineConstantKeys(constants, runtimeVertexLayout);
    const constantsCode = keys.map(key => {
        const value = constants[key];
        return `${bake ? 'const' : 'override'} ${key} = ${typeof value === 'boolean' ? (value ? 'true' : 'false') : value.toString()};`;
    }).join('\n');
    return `\n${defineCode}\n${constantsCode}\n`;
}
export function wgpuShaderSource(constants, features, bake = false, sceneIntersections = '', pathDiagnostic = false, inputHooks) {
    constants = researchTransport()?.constants(constants, features) ?? constants;
    const source = rayTraceCompute({
        ...features,
        spectral: bake ? Boolean(constants.SPECTRAL) : undefined,
        samplingPattern: bake ? Number(constants.SAMPLING_PATTERN) : undefined,
        sceneCapabilities: bake && constants.SCENE_CAPABILITIES !== undefined ? Number(constants.SCENE_CAPABILITIES) : undefined,
        materialCapabilities: bake && constants.MATERIAL_CAPABILITIES !== undefined ? Number(constants.MATERIAL_CAPABILITIES) : undefined,
        lightCapabilities: bake && constants.LIGHT_CAPABILITIES !== undefined ? Number(constants.LIGHT_CAPABILITIES) : undefined
    }, sceneIntersections, pathDiagnostic, inputHooks);
    return (features.independentTextures ? 'enable wgpu_binding_array;\n' : '') + wgpuShaderPreamble(constants, bake, features.runtimeVertexLayout) +
        (features.runtimeVertexLayout ? runtimeVertexLayoutSource(source) : source);
}
