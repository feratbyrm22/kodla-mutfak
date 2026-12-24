/**
 * Joint non-local means (JNLM) denoiser, after Rousselle, Manzi and Zwicker,
 * "Robust Denoising using Feature and Color Information" (Pacific Graphics
 * 2013). Each pixel starts with a weighted mean of its neighborhood. The
 * weight of a neighbor is the minimum of
 *
 * - a color weight: the NL-means distance between the two pixels' patches,
 *   normalized by their estimated variance, so differences explained by
 *   noise are ignored and real structure is kept;
 * - a feature weight: the albedo, coverage and normal differences, which keep
 *   texture and geometric edges that the noisy color cannot resolve.
 *
 * A bounded, regularized local albedo regression corrects that mean to retain
 * low-contrast texture while averaging lighting noise. Each RGB channel is
 * fitted independently using the same JNLM weights.
 *
 * Weights are computed on a per-sample luminance guide whose moments are
 * accumulated by the ray tracer, and applied to the complete composed image.
 * The WebGPU (WGPUJNLMDenoiser) and WebGL 2 (WebGLJNLMDenoiser) passes
 * implement the same filter with these parameters.
 */
/** Neighborhood radius in pixels; the search window is 11 x 11. */
export const JNLM_SEARCH_RADIUS = 5;
/** Patch radius in pixels; patches are 3 x 3 to retain small color details. */
export const JNLM_PATCH_RADIUS = 1;
/** Filter passes; the second samples every other pixel. */
export const JNLM_ITERATIONS = 2;
/** Color sensitivity k_c of the paper. Larger values filter more. */
export const JNLM_DEFAULT_COLOR_SENSITIVITY = 0.6;
/** Relative RGB albedo bandwidth. */
export const JNLM_ALBEDO_BANDWIDTH = 0.4;
/** Absolute coverage bandwidth, independent of albedo brightness. */
export const JNLM_COVERAGE_BANDWIDTH = 0.1;
/** Minimum linear albedo used to normalize contrast near black. */
export const JNLM_ALBEDO_FLOOR = 0.02;
/** Squared relative contrast ridge for the local albedo regression (1%). */
export const JNLM_ALBEDO_REGULARIZATION = 0.0001;
/** Normal bandwidth, with normals encoded as n * 0.5 + 0.5. */
export const JNLM_NORMAL_BANDWIDTH = 0.05;
/** Maximum number of filter passes supported by both backends. */
export const JNLM_MAX_ITERATIONS = 4;
/** Default JNLM settings used when options are omitted. */
export const DEFAULT_JNLM_OPTIONS = Object.freeze({
    strength: 1,
    searchRadius: JNLM_SEARCH_RADIUS,
    patchRadius: JNLM_PATCH_RADIUS,
    albedoBandwidth: JNLM_ALBEDO_BANDWIDTH,
    normalBandwidth: JNLM_NORMAL_BANDWIDTH,
    iterations: JNLM_ITERATIONS
});
export const JNLM_DEFAULT_SHAPE = {
    searchRadius: JNLM_SEARCH_RADIUS,
    patchRadius: JNLM_PATCH_RADIUS,
    albedoBandwidth: JNLM_ALBEDO_BANDWIDTH,
    normalBandwidth: JNLM_NORMAL_BANDWIDTH,
    iterations: JNLM_ITERATIONS
};
export function createJNLMDenoiser(options = {}) {
    const values = { ...DEFAULT_JNLM_OPTIONS };
    for (const key of Object.keys(values)) {
        const value = options[key];
        if (value !== undefined)
            values[key] = value;
    }
    if (!Number.isFinite(values.strength) || values.strength <= 0) {
        throw new Error('strength must be finite and positive');
    }
    for (const [key, min, max] of [
        ['searchRadius', 1, 16], ['patchRadius', 0, 3], ['iterations', 1, JNLM_MAX_ITERATIONS]
    ]) {
        if (!Number.isInteger(values[key]) || values[key] < min || values[key] > max) {
            throw new Error(`${key} must be an integer from ${min} to ${max}`);
        }
    }
    for (const key of ['albedoBandwidth', 'normalBandwidth']) {
        if (!Number.isFinite(values[key]) || values[key] < 0.0001 || values[key] > 10) {
            throw new Error(`${key} must be finite and from 0.0001 to 10`);
        }
    }
    const { strength, ...shape } = values;
    return { type: 'jnlm', strength, shape, dispose() { } };
}
/** Pixel spacing of filter pass `index` (from 0): 1, 2, 4, ... */
export function jnlmPassDilation(index) {
    return 2 ** index;
}
