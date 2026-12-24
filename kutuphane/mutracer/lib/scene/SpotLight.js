import SceneNode from './SceneNode.js';
/** Analytic light placed with transform; local -Z is the emission direction and local +X is the IES reference. */
export default class SpotLight extends SceneNode {
    /** Light discriminator. */
    type = 'SpotLight';
    /** Linear RGB color. Default `[1, 1, 1]`. */
    color = [1, 1, 1];
    /** Axial intensity in candela. Default `1`. */
    intensity = 1;
    /** Emitter radius in scene units; 0 is a point emitter. Default `0.01`. */
    radius = 0.01;
    /** Full-intensity cone half-angle in degrees. Default `30`. */
    innerAngle = 30;
    /** Cutoff cone half-angle in degrees, at most 180. Intensity falls off smoothly in cosine from the inner angle. Default `45`. */
    outerAngle = 45;
    /** Optional photometric emission profile. Default `undefined`. */
    iesProfile = undefined;
    /** Creates a light; omitted options retain the field defaults. */
    constructor(params = {}) {
        super();
        this.color = params.color ?? [1, 1, 1];
        this.intensity = params.intensity ?? 1;
        this.radius = params.radius ?? 0.01;
        this.innerAngle = params.innerAngle ?? 30;
        this.outerAngle = params.outerAngle ?? 45;
        this.iesProfile = params.iesProfile ?? undefined;
    }
}
