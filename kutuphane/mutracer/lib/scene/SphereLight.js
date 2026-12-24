import SceneNode from './SceneNode.js';
/** Analytic light placed with transform; local -Z is the emission direction and local +X is the IES reference. */
export default class SphereLight extends SceneNode {
    /** Light discriminator. */
    type = 'SphereLight';
    /** Linear RGB color. Default `[1, 1, 1]`. */
    color = [1, 1, 1];
    /** Emitted radiance multiplier. Default `1`. */
    intensity = 1;
    /** Emitter radius in scene units; 0 is a point light. Default `1`. */
    radius = 1;
    /** Creates a light; omitted options retain the field defaults. */
    constructor(params = {}) {
        super();
        this.color = params.color ?? [1, 1, 1];
        this.intensity = params.intensity ?? 1;
        this.radius = params.radius ?? 1;
    }
}
