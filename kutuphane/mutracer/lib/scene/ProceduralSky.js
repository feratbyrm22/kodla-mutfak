import Texture from './Texture.js';
import { DEFAULT_SKY_TIME } from './skyParameters.js';
/**
 * Clear-sky HDR environment for EnvironmentLight.map and scene backgrounds.
 * Change time or resolution, then call engine.update(). Supports environments
 * and backgrounds only; cannot be used in material texture slots. WebGPU loads
 * the sky renderer on first use and waits for preparation before sampling.
 */
export default class ProceduralSky extends Texture {
    constructor(options = {}) {
        const [width, height] = validResolution(options.resolution ?? [2048, 1024]);
        super({ type: 'ProceduralSky', width, height, time: validTime(options.time ?? DEFAULT_SKY_TIME) });
        this.colorSpace = 'linear';
    }
    /** Local solar time in hours, `0`–`24`. Default `15`; edits take effect on engine.update(). */
    get time() { return this.image.time; }
    set time(value) {
        const time = validTime(value);
        if (time !== this.time)
            this.image = { ...this.image, time };
    }
    /** Equirectangular pixel dimensions. Default `[2048, 1024]`; resizing discards accumulated samples. */
    get resolution() { return [this.image.width, this.image.height]; }
    set resolution(value) {
        const [width, height] = validResolution(value);
        if (width !== this.image.width || height !== this.image.height)
            this.image = { ...this.image, width, height };
    }
}
function validTime(time) {
    if (!Number.isFinite(time) || time < 0 || time > 24)
        throw new RangeError('ProceduralSky time must be between 0 and 24 hours.');
    return time;
}
function validResolution(value) {
    if (value.length !== 2 || !value.every(size => Number.isSafeInteger(size) && size > 0)) {
        throw new RangeError('ProceduralSky resolution must contain two positive integers.');
    }
    return value;
}
