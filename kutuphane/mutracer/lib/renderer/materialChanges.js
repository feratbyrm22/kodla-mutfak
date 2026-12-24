import { materialGeometryKeys, materialParamKeys, materialTextureKeys } from '../scene/OpenPBRMaterial.js';
import { materialSlotPlan } from './materialGraph/lazy.js';
import Texture from '../scene/Texture.js';
import { colorLuminance } from './lightSampling.js';
import { materialEmission } from './materialEmission.js';
const textureIds = new WeakMap();
let nextTextureId = 1;
function textureKey(texture) {
    if (!texture)
        return '-';
    if (!textureIds.has(texture))
        textureIds.set(texture, nextTextureId++);
    if (!textureIds.has(texture.image))
        textureIds.set(texture.image, nextTextureId++);
    return [textureIds.get(texture), textureIds.get(texture.image), texture.version, texture.uvScale.join(','),
        texture.uvOffset.join(','), texture.uvChannel, texture.flipY, texture.wrapS, texture.wrapT, texture.colorSpace, texture.normalMapFrame].join(':');
}
function key(material, keys) {
    return JSON.stringify(keys.map(k => material[k]));
}
function snapshot(material) {
    const graph = material.graph && Object.keys(material.graph.terminal).some(p => p === 'emissionColor' || p === 'emissionLuminance' || material.emissionLuminance > 0 && (p === 'coatWeight' || p === 'coatColor')) ? material.graph : undefined;
    return {
        graph, graphRevision: graph?.revision,
        slots: material.graph ? JSON.stringify(materialSlotPlan(material)?.plan.maps) : undefined,
        paramKey: key(material, materialParamKeys),
        textureKey: (material.graph?.nodes.flatMap(node => Object.values(node.inputs ?? {}).map(input => input.value instanceof Texture ? textureKey(input.value) : '')).join('|') ?? '') + '|' + materialTextureKeys.map(k => { const value = material[k]; return typeof value === 'number' ? String(value) : textureKey(value); }).join('|'),
        // Height maps affect projective BLAS bounds.
        geometryKey: key(material, materialGeometryKeys) + '|' + textureKey(material.displacementMap),
        emissive: key(material, ['emissionColor', 'emissionLuminance', 'coatWeight', 'coatColor', 'unlit', 'shadowCatcher']) + '|' + textureKey(material.coatWeightMap),
        emissiveMap: textureKey(material.emissiveMap)
    };
}
export function materialIsEmissive(material) {
    return !material.unlit && !material.shadowCatcher &&
        colorLuminance(materialEmission(material)) > 1e-8;
}
/** Expensive field keys are computed only when receiving changed materials. */
export class MaterialChangeTracker {
    _snapshots = new WeakMap();
    capture(materials) {
        for (const material of materials)
            this._snapshots.set(material, snapshot(material));
    }
    classify(materials) {
        let level = 'params';
        let emission = false;
        let emissiveMap = false;
        const ranks = { params: 0, emission: 1, textures: 2, geometry: 3 };
        for (const material of materials) {
            const previous = this._snapshots.get(material);
            const next = snapshot(material);
            const emissionChanged = !previous || previous.emissive !== next.emissive || previous.graph !== next.graph || previous.graphRevision !== next.graphRevision;
            emission ||= emissionChanged;
            emissiveMap ||= !previous || previous.emissiveMap !== next.emissiveMap;
            const candidate = !previous || next.geometryKey !== previous.geometryKey
                ? 'geometry' : next.textureKey !== previous.textureKey || next.slots !== previous.slots ? 'textures' : emissionChanged ? 'emission' : 'params';
            if (ranks[candidate] > ranks[level])
                level = candidate;
        }
        return { level, emission, emissiveMap };
    }
}
