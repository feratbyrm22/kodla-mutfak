// Shared by InstancedMesh (browser API) and InstanceState (native updates). Both
// keep these fields as own properties because committed scene snapshots copy
// own keys, so they share helpers rather than a delegated state object.
/** Writes identity matrices for the first `count` column-major transforms. */
export function fillIdentityTransforms(transforms, count) {
    for (let i = 0; i < count; i++) {
        const offset = i * 16;
        transforms[offset] = transforms[offset + 5] = transforms[offset + 10] = transforms[offset + 15] = 1;
    }
}
export function validateInstances(count, transforms, colors) {
    if (!Number.isInteger(count) || count < 0 || !(transforms instanceof Float32Array) || transforms.length < count * 16) {
        throw new RangeError('InstancedMesh requires a nonnegative count and at least 16 * count Float32 transforms.');
    }
    if (colors !== undefined && (!(colors instanceof Float32Array) || colors.length < count * 3)) {
        throw new RangeError('InstancedMesh colors must contain at least 3 * count Float32 values.');
    }
}
export function checkInstanceRange(start, count, active, property) {
    if (!Number.isInteger(start) || !Number.isInteger(count) || start < 0 || count < 0 || start + count > active) {
        throw new RangeError(property === 'transform' ? 'Instance transform range must fit the active count.'
            : 'Instance color range must fit the active count.');
    }
}
