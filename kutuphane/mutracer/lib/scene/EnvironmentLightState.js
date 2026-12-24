import SceneNode from './SceneNode.js';
/**
 * Image-based lighting from an equirectangular (latitude-longitude) HDR map,
 * for example one loaded with `loadRGBE()`. Importance sampled.
 */
export default class EnvironmentLightState extends SceneNode {
    /** Light discriminator; always `EnvironmentLight`. */
    type = 'EnvironmentLight';
    /** Equirectangular radiance map in linear color. */
    map;
    /** Nonnegative radiance multiplier; zero disables this light. Default `1`. */
    intensity = 1;
    constructor(params) {
        super();
        this.map = params.map;
        this.intensity = params.intensity ?? 1;
    }
}
