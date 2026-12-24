export const slotSources = new WeakSet();
export function slotTextureSource(texture) { return slotSources.has(texture) ? texture.image : texture; }
export function slotTextureSources(textures) {
    const images = new Set(textures.filter(texture => slotSources.has(texture)).map(texture => texture.image));
    return (texture) => images.has(texture.image) ? texture.image : texture;
}
