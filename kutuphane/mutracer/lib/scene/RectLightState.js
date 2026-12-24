import SceneNode from './SceneNode.js';
/** Analytic light placed with transform; local -Z is the emission direction and local +X is the IES reference. */
export default class RectLightState extends SceneNode {
    /** Light discriminator. */
    type = 'RectLight';
    /** Width and height; transform scale is ignored. Default `[1, 1]`. */
    size = [1, 1];
    /** Linear RGB color. Default `[1, 1, 1]`. */
    color = [1, 1, 1];
    /** Emitted radiance multiplier. Default `1`. */
    intensity = 1;
    /** Emission texture. Default `undefined`. */
    texture = undefined;
    /** Angular spread from 0 (collimated) to 1 (hemisphere). Default `1`. */
    spread = 1;
    /** Creates a light; omitted options retain the field defaults. */
    constructor(params = {}) {
        super();
        this.size = params.size ?? [1, 1];
        this.color = params.color ?? [1, 1, 1];
        this.intensity = params.intensity ?? 1;
        this.texture = params.texture ?? undefined;
        this.spread = params.spread ?? 1;
    }
}
