import { openPbrSchema } from '../scene/openPbrSchema.js';
import { materialParametersEqual, materialTexturesChanged } from './materialComparison.generated.js';
export { materialParametersEqual } from './materialComparison.generated.js';
import InstancedMesh from '../scene/InstancedMesh.js';
import { materialTextureKeys } from '../scene/OpenPBRMaterial.js';
import Texture from '../scene/Texture.js';
import { SceneChangeTracker } from './sceneChangeCore.js';
/** Small scalar/identity snapshots for lights, backgrounds and texture metadata. */
export function snapshotFields(object) {
    const values = [object];
    for (const key of Object.keys(object)) {
        const value = object[key];
        values.push(key);
        if (value instanceof Texture)
            values.push(...snapshotTexture(value));
        else if (Array.isArray(value) || ArrayBuffer.isView(value)) {
            values.push(...Array.from(value));
        }
        else
            values.push(value);
    }
    return values;
}
function snapshotTexture(texture) {
    return texture ? [texture, texture.version, texture.image, texture.flipY,
        texture.uvScale, texture.uvOffset, texture.uvChannel, texture.wrapS, texture.wrapT, texture.colorSpace, texture.normalMapFrame] : [undefined];
}
export function snapshotsEqual(a, b) {
    return a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
}
function backgroundSnapshot(background) {
    if (background instanceof Texture)
        return snapshotTexture(background);
    if (Array.isArray(background))
        return [background, ...background];
    return background ? snapshotFields(background) : [undefined];
}
function captureMaterialTextures(material, out) {
    let i = 0;
    for (const key of materialTextureKeys) {
        const texture = material[key];
        if (typeof texture === 'number')
            continue;
        if (!texture) {
            out[i++] = undefined;
            continue;
        }
        out[i++] = texture;
        out[i++] = texture.version;
        out[i++] = texture.image;
        out[i++] = texture.flipY;
        out[i++] = texture.uvScale;
        out[i++] = texture.uvOffset;
        out[i++] = texture.uvChannel;
        out[i++] = texture.wrapS;
        out[i++] = texture.wrapT;
        out[i++] = texture.colorSpace;
        out[i++] = texture.normalMapFrame;
    }
    out.length = i;
}
// Texture references and metadata have their own snapshot.
const parameterKeys = openPbrSchema.filter(field => field.type !== 'texture').map(field => field.key);
export function snapshotMaterialParameters(material, previous) {
    return parameterKeys.map((key, index) => {
        const value = material[key];
        if (Array.isArray(value) || ArrayBuffer.isView(value)) {
            const array = value, prior = previous?.[index];
            if (Array.isArray(prior) && prior.length === array.length) {
                let equal = true;
                for (let i = 0; i < array.length; i++)
                    if (!Object.is(array[i], prior[i])) {
                        equal = false;
                        break;
                    }
                if (equal)
                    return prior;
            }
            return Array.from(array);
        }
        return value;
    });
}
// Web values may be loosely typed JS; the generated comparisons keep their
// Object.is and array semantics. Detection rules live in sceneChangeCore.
const webAdapter = {
    validateMesh: mesh => { if (mesh instanceof InstancedMesh)
        mesh.validate(); },
    captureMaterial: (material, previous, retired) => {
        const item = retired ?? { aovId: material.aovId, values: [], textures: [] };
        item.aovId = material.aovId;
        item.graph = material.graph;
        item.graphRevision = item.graph?.revision;
        item.values = snapshotMaterialParameters(material, previous?.values);
        item.graphTextures = item.graph?.nodes.flatMap(node => Object.values(node.inputs ?? {}).flatMap(input => input.value instanceof Texture ? snapshotTexture(input.value) : []));
        captureMaterialTextures(material, item.textures);
        return item;
    },
    materialMatches: (material, snapshot) => material.graph === snapshot.graph && material.graph?.revision === snapshot.graphRevision && snapshotsEqual(material.graph?.nodes.flatMap(node => Object.values(node.inputs ?? {}).flatMap(input => input.value instanceof Texture ? snapshotTexture(input.value) : [])) ?? [], snapshot.graphTextures ?? []) && material.aovId === snapshot.aovId && materialParametersEqual(material, snapshot.values) &&
        !materialTexturesChanged(material, snapshot.textures),
    captureLight: light => snapshotFields(light),
    lightsEqual: snapshotsEqual,
    captureBackground: backgroundSnapshot,
    backgroundsEqual: snapshotsEqual
};
/** Detects edits without accepting them until the pipeline has received the scene. */
export class SceneChangeDetector {
    _tracker = new SceneChangeTracker(webAdapter);
    detect(scene) {
        return this._tracker.detect(scene);
    }
    commit() { this._tracker.commit(); }
    reset() { this._tracker.reset(); }
}
