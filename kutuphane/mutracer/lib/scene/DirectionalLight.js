import SceneNode from './SceneNode.js';
/** Analytic light placed with transform; local -Z is the emission direction and local +X is the IES reference. */
export default class DirectionalLight extends SceneNode {
    /** Light discriminator. */
    type = 'DirectionalLight';
    /** Linear RGB color. Default `[1, 1, 1]`. */
    color = [1, 1, 1];
    /** Irradiance on a surface facing the light. Default `1`. */
    intensity = 1;
    /** Creates a light; omitted options retain the field defaults. */
    constructor(params = {}) {
        super();
        this.color = params.color ?? [1, 1, 1];
        this.intensity = params.intensity ?? 1;
    }
}
