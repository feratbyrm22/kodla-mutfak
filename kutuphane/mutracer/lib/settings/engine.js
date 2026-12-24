import { DEFAULT_MAX_TEXTURE_ARRAY_BYTES } from '../renderer/MaterialTable.js';
import { resolveBvhWorkerCount } from '../renderer/bvhWorkerClient.js';
const both = ['webgpu', 'webgl'];
export const engineSchema = [
    { key: 'bvhBuilder', default: 'builtin', kind: 'bvh', backends: both, parameter: 'builder' },
    { key: 'bvhLayout', default: 'bvh2', kind: 'bvh', backends: both, parameter: 'layout' },
    { key: 'bvhSpatialSplits', default: false, kind: 'bvh', backends: both, parameter: 'spatialSplits' },
    // Worker count changes execution only, without invalidating existing BLASes.
    { key: 'bvhWorkerCount', default: 'auto', kind: 'bvh', backends: both, normalize: resolveBvhWorkerCount },
    { key: 'textureAtlasBudgetBytes', default: DEFAULT_MAX_TEXTURE_ARRAY_BYTES, kind: 'resources', backends: both },
];
export function bvhConfig(engine) {
    return Object.fromEntries(engineSchema.flatMap(field => 'parameter' in field ? [[field.parameter, engine[field.key]]] : []));
}
export function engineSettingsKey(engine, kind) {
    return JSON.stringify(engineSchema.filter(field => field.kind === kind && !('normalize' in field)).map(field => engine[field.key]));
}
export function workerCount(engine) {
    const field = engineSchema.find(field => 'normalize' in field);
    return 'normalize' in field ? field.normalize(engine.bvhWorkerCount) : 1;
}
export function textureBudget(engine) {
    const field = engineSchema.find(field => field.kind === 'resources');
    return engine[field.key];
}
