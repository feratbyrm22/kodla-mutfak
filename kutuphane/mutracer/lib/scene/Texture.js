import TextureState from './TextureState.js';
export { textureWrapIndex } from './TextureState.js';
/**
 * Image used by materials, lights and backgrounds. Material color slots default
 * to sRGB for images/bytes and linear for float data; colorSpace overrides this.
 */
export default class Texture extends TextureState {
    /** Optional stable identity of the texture in an adapter such as Three.js. */
    source;
    constructor(image) {
        super(image);
    }
}
export function isTextureDataSource(image) {
    return !!(image && image.data);
}
