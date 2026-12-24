// A deformation evaluator knows precisely which attributes it has written.
// Ordinary public notifications still cover every vertex attribute.
const deformationVersions = new WeakMap();
export function markDeformedGeometry(geometry) {
    geometry.markVerticesUpdated();
    deformationVersions.set(geometry, geometry.version);
}
export function isDeformationUpdate(geometry) {
    return deformationVersions.get(geometry) === geometry.version;
}
/** Copies internal update provenance to an engine-owned geometry snapshot. */
export function copyGeometryChangeState(source, target) {
    if (isDeformationUpdate(source))
        deformationVersions.set(target, target.version);
    else
        deformationVersions.delete(target);
}
