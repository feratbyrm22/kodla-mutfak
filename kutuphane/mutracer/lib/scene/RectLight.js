import RectLightState from './RectLightState.js';
/** Analytic light placed with transform; local -Z is the emission direction and local +X is the IES reference. */
export default class RectLight extends RectLightState {
    constructor(params = {}) {
        super(params);
    }
}
