/** Freeze camera values without rounding Three.js's double-precision matrices. */
export function cameraSnapshot(source) {
    const copy = source.clone();
    const transform = source.transform;
    copy.transform = transform instanceof Float32Array ? transform.slice() : transform.slice();
    return copy;
}
