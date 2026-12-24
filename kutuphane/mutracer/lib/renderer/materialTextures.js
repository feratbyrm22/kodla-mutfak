// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
export function mergeTexturesFromMaterials(materials, textureNames) {
    const textureMap = {
        textures: [],
        indices: {}
    };
    for (const name of textureNames) {
        textureMap.indices[name] = texturesFromMaterials(materials, name, textureMap.textures);
    }
    return textureMap;
}
function texturesFromMaterials(materials, textureName, textures) {
    const indices = [];
    for (const material of materials) {
        const isTextureLoaded = material[textureName] &&
            material[textureName].image;
        if (!isTextureLoaded) {
            indices.push(-1);
        }
        else {
            let existsIndex = textures.indexOf(material[textureName]);
            if (existsIndex >= 0) {
                // Reuse existing duplicate texture.
                indices.push(existsIndex);
            }
            else {
                indices.push(textures.length);
                textures.push(material[textureName]);
            }
        }
    }
    return indices;
}
