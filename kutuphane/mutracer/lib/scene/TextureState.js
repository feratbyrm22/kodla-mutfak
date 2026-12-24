export function textureWrapIndex(mode) {
    return mode === 'clamp-to-edge' ? 1 : mode === 'mirrored-repeat' ? 2 : 0;
}
// Pixel/image storage belongs to the platform adapter. Shared code only needs
// dimensions, identity and sampling metadata; it never owns a browser image.
export default class TextureState {
    image;
    /** True only for a UDIM logical image. Internal portable sampling marker. */
    udim;
    /** @internal Slot lowering selects the MaterialX world tangent frame. */
    normalMapFrame = 'cotangent';
    version = 0;
    /** Flip the image vertically when uploading. Default `false`. */
    flipY = false;
    /** UV repeat applied before sampling this texture. Default `[1, 1]`. */
    uvScale = [1, 1];
    /** UV translation applied after repeat and before wrapping. Default `[0, 0]`. */
    uvOffset = [0, 0];
    /** Horizontal material-texture addressing after UV scale/offset. Default `'repeat'`. */
    wrapS = 'repeat';
    /** Vertical material-texture addressing after UV scale/offset. Default `'repeat'`. */
    wrapT = 'repeat';
    /** Material color encoding. Default undefined: sRGB for images/bytes, linear for float/integer HDR data. Data-map channels ignore this option. */
    colorSpace;
    /** Geometry UV set used by this texture (Three.js Texture.channel). Default `0`. */
    uvChannel = 0;
    constructor(image, udim = false) { this.image = image; if (udim)
        this.udim = true; }
    /**
     * Call after editing image pixels or UV array elements in place. Increments
     * version so the next render refreshes all materials, lights and backgrounds
     * using this texture. Assigning a new image, UV array, flipY, wrapS, wrapT, colorSpace or
     * uvChannel is detected automatically.
     */
    markUpdated() {
        this.version++;
        return this;
    }
}
