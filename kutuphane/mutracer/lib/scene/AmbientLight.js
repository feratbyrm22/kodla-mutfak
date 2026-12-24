/** Uniform environment radiance. */
export default class AmbientLight {
    /** Light discriminator. */
    type = 'AmbientLight';
    /** Linear RGB color. Default `[1, 1, 1]`. */
    color = [1, 1, 1];
    /** Uniform radiance multiplier. Default `1`. */
    intensity = 1;
    /** Creates a light; omitted options retain the field defaults. */
    constructor(params = {}) {
        this.color = params.color ?? [1, 1, 1];
        this.intensity = params.intensity ?? 1;
    }
}
