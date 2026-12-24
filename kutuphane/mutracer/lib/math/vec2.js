export function copy(out, a) {
    out[0] = a[0];
    out[1] = a[1];
    return out;
}
export function create() {
    var out = new Float32Array(2);
    return out;
}
export const len = length;
export function length(a) {
    var x = a[0], y = a[1];
    return Math.sqrt(x * x + y * y);
}
export function max(out, a, b) {
    out[0] = Math.max(a[0], b[0]);
    out[1] = Math.max(a[1], b[1]);
    return out;
}
export function min(out, a, b) {
    out[0] = Math.min(a[0], b[0]);
    out[1] = Math.min(a[1], b[1]);
    return out;
}
export function normalize(out, a) {
    var x = a[0], y = a[1];
    var len = x * x + y * y;
    if (len > 0) {
        //TODO: evaluate use of glm_invsqrt here?
        len = 1 / Math.sqrt(len);
    }
    out[0] = a[0] * len;
    out[1] = a[1] * len;
    return out;
}
export function scale(out, a, b) {
    out[0] = a[0] * b;
    out[1] = a[1] * b;
    return out;
}
export function set(out, x, y) {
    out[0] = x;
    out[1] = y;
    return out;
}
export const sub = subtract;
export function subtract(out, a, b) {
    out[0] = a[0] - b[0];
    out[1] = a[1] - b[1];
    return out;
}
