/** Logical image region of a reusable, larger physical scratch texture. */
const regions = new WeakMap();
export function setTextureRegion(texture, width, height) {
    regions.set(texture, { width, height });
}
export function textureRegion(texture) {
    return regions.get(texture) ?? { width: texture.width, height: texture.height };
}
