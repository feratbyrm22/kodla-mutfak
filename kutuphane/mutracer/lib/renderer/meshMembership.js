import { getGeometryBvh } from './geometryBvh.js';
import InstancedMesh from '../scene/InstancedMesh.js';
import { getMaterialHashKey } from '../scene/openPbrSchema.js';
import { getBvhBounds } from './prepareMeshBVH.js';
import { selectVisibleInstances } from './scenePreparation.js';
const attributes = ['position', 'normal', 'tangent', 'color', 'uv', 'uv1', 'indices', 'materialIndex'];
function geometryState(geometry) {
    return [geometry.version, geometry.dynamic, getGeometryBvh(geometry), ...attributes.flatMap(key => {
            const attribute = geometry[key];
            return [attribute?.array, attribute?.array.length, attribute?.itemSize];
        })];
}
/** Reuses resident vertex/BLAS data when only single-material instances change. */
export class MeshMembershipCache {
    _states = new Map();
    capture(res) {
        this._states.clear();
        for (const binding of res.residentBindings)
            if (binding.mesh.geometry === binding.geometry) {
                this._states.set(binding.geometry, geometryState(binding.geometry));
            }
    }
    update(res, meshes) {
        const geometries = new Map(res.geometries.map((geometry, i) => [geometry, i]));
        // Multiple-material vertex indices, displacement have
        // geometry-dependent packing; their structural edits require preparation.
        const checked = new Set();
        for (const mesh of meshes) {
            const previous = this._states.get(mesh.geometry);
            if (!previous || mesh.materials.length !== 1 || mesh.geometry.materialIndex ||
                mesh.materials[0].displacementMap)
                return;
            if (!checked.has(mesh.geometry)) {
                const next = geometryState(mesh.geometry);
                if (next.some((value, i) => value !== previous[i]))
                    return;
                checked.add(mesh.geometry);
            }
        }
        // Rebuild active material slots when batches are added, removed or reassigned.
        // Retired material identities must not remain in the active table.
        const materials = [];
        const materialIndices = new Map();
        const templates = new Map(res.residentBindings.map(binding => [binding.geometry, binding]));
        const instanceBindings = meshes.filter(mesh => mesh.geometry.position.array.length > 0).map(mesh => {
            const material = mesh.materials[0];
            let index = materialIndices.get(material);
            if (index == null) {
                index = materials.length;
                materials.push(material);
                materialIndices.set(material, index);
            }
            const template = templates.get(mesh.geometry);
            // Bounds remain valid even after every instance of a geometry was removed.
            // Use the resident geometry bounds for all supported BVH layouts.
            return { mesh, geometry: mesh.geometry, blasIndex: geometries.get(mesh.geometry),
                materialIndices: [index], displacementScale: 0,
                bvhBounds: template?.bvhBounds ?? getBvhBounds(mesh.geometry) };
        });
        return selectVisibleInstances({ ...res, materials, residentBindings: instanceBindings }, meshes);
    }
}
/**
 * Refreshes cached material hash keys of the snapshots that use `changed`,
 * hashing each changed material once.
 */
export function refreshMaterialKeys(snapshots, changed) {
    const keys = new Map(changed.map(material => [material, getMaterialHashKey(material)]));
    for (const item of snapshots) {
        for (let k = 0; k < item.materials.length; k++) {
            const key = keys.get(item.materials[k]);
            if (key !== undefined)
                item.materialKeys[k] = key;
        }
    }
}
export function snapshotMeshes(meshes) {
    // Materials are shared by many meshes; hash each once per call.
    const materialKeys = new Map();
    const materialKey = (material) => {
        let key = materialKeys.get(material);
        if (key === undefined) {
            key = getMaterialHashKey(material);
            materialKeys.set(material, key);
        }
        return key;
    };
    return meshes.map(mesh => ({
        mesh,
        instanceCount: mesh instanceof InstancedMesh ? mesh.count : 1,
        instanceVersion: mesh instanceof InstancedMesh ? mesh.transformsVersion : 0,
        instanceTransforms: mesh instanceof InstancedMesh ? mesh.transforms : undefined,
        instanceColors: mesh instanceof InstancedMesh ? mesh.colors : undefined,
        colorVersion: mesh instanceof InstancedMesh ? mesh.colorsVersion : 0,
        geometry: mesh.geometry,
        bvh: getGeometryBvh(mesh.geometry),
        materials: mesh.materials.slice(),
        materialKeys: mesh.materials.map(materialKey),
        visible: mesh.visible,
        geometryVersion: mesh.geometry.version,
        positionArray: mesh.geometry.position.array,
        positionItemSize: mesh.geometry.position.itemSize,
        indexArray: mesh.geometry.indices.array,
        indexItemSize: mesh.geometry.indices.itemSize,
        materialIndexArray: mesh.geometry.materialIndex?.array,
        materialIndexItemSize: mesh.geometry.materialIndex?.itemSize,
        matrix: Array.from(mesh.transform)
    }));
}
export function snapshotsByMesh(snapshots) {
    const byMesh = new WeakMap();
    snapshots.forEach(item => byMesh.set(item.mesh, item));
    return byMesh;
}
/** Mesh order, instance counts, visibility or material identities changed. */
export function meshMembershipChanged(next, previous) {
    return next.length !== previous.length ||
        next.some((item, i) => item.mesh !== previous[i]?.mesh || item.instanceCount !== previous[i]?.instanceCount ||
            item.visible !== previous[i]?.visible || item.materials.some((material, k) => material !== previous[i]?.materials[k]));
}
/** Whether a membership update's material table differs from the prepared one. */
export function membershipMaterialsChanged(previous, materials, prepared) {
    const versions = new Map(previous.flatMap(item => item.materials.map((m, i) => [m, item.materialKeys[i]])));
    return materials.length !== prepared.length ||
        materials.some((m, i) => m !== prepared[i] || versions.has(m) && getMaterialHashKey(m) !== versions.get(m));
}
/** Accumulates material edits until the next frame; textures dominate other levels. */
export function mergeMaterialUpdate(pending, change, materials) {
    return {
        level: pending?.level === 'textures' ? 'textures' : change.level,
        emission: !!pending?.emission || change.emission,
        emissiveMap: !!pending?.emissiveMap || change.emissiveMap,
        materials: new Set([...(pending?.materials ?? []), ...materials])
    };
}
