const configurations = new WeakMap();
export function geometryBvhConfigMatches(geometry, config) {
    const bvh = getGeometryBvh(geometry);
    const previous = configurations.get(geometry) ?? (bvh ? { builder: bvh.builder ?? 'builtin', layout: bvh.layout ?? 'bvh2', spatialSplits: false } : undefined);
    return !!previous && previous.builder === config.builder && previous.layout === config.layout && previous.spatialSplits === config.spatialSplits;
}
const geometryBvhs = new WeakMap();
export function getGeometryBvh(geometry) {
    return geometryBvhs.get(geometry);
}
export function setGeometryBvh(geometry, bvh, config) {
    if (bvh) {
        geometryBvhs.set(geometry, bvh);
        if (config)
            configurations.set(geometry, { ...config });
        else
            configurations.delete(geometry);
    }
    else {
        geometryBvhs.delete(geometry);
        configurations.delete(geometry);
    }
}
