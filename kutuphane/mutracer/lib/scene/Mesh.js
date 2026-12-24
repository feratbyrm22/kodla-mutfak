import MeshState from './MeshState.js';
/**
 * A geometry rendered with one or more materials. With several materials,
 * `geometry.materialIndex` selects the material of each triangle.
 */
export default class Mesh extends MeshState {
    constructor(geometry, material) { super(geometry, material); }
}
