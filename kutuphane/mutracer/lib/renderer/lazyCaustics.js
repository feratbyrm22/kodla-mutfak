let runtime;
let pending;
export const getCausticsRuntime = () => runtime;
export function loadCausticsRuntime() {
    return pending ??= import('./WGPUCaustics.js').then(module => runtime = module).catch(cause => {
        pending = undefined;
        throw new Error('Failed to load the WebGPU caustics renderer.', { cause });
    });
}
