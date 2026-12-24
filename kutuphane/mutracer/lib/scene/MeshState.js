import { allocateAovId, validateAovId } from './aovId.js';
import SceneNode from './SceneNode.js';
/**
 * A geometry rendered with one or more materials. With several materials,
 * `geometry.materialIndex` selects the material of each triangle.
 */
const aovIds = new WeakMap();
export default class MeshState extends SceneNode {
    /** Stable unsigned object ID, excluding 0xFFFFFFFF. Default process-unique monotonic ID; assign before committing the scene. */
    get aovId() { return aovIds.get(this); }
    set aovId(value) { aovIds.set(this, validateAovId(value)); }
    /** Materials supplied to the constructor, indexed by per-vertex materialIndex. */
    materials;
    /** Indexed triangle geometry supplied to the constructor; no default. */
    geometry;
    /**
     * Whether the mesh takes part in rendering. Default `true`. A hidden mesh
     * renders exactly as if it were removed from `scene.meshes` (no camera,
     * shadow, indirect, emission, picking or AOV contribution), while its
     * geometry, BLAS and materials stay resident, so toggling it only rebuilds
     * instance data.
     */
    visible = true;
    /** @internal */
    _instances;
    /** @internal */
    get instanceData() {
        const state = this._instances;
        return state ? { count: state.count, transforms: state.transforms, colors: state.colors,
            transformsVersion: state.transformsVersion, colorsVersion: state.colorsVersion } : undefined;
    }
    /** @internal Mutable instance state for in-place native updates. */
    get instanceState() { return this._instances; }
    /** @internal */
    setInstanceState(state) { this._instances = state; }
    constructor(geometry, material) {
        super();
        aovIds.set(this, allocateAovId());
        this.geometry = geometry;
        this.materials = Array.isArray(material) ? material : [material];
    }
}
