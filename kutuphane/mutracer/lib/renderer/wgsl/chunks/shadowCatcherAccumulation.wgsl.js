/**
 * Per-pixel auxiliary accumulation: the shadow-catcher mask, its premultiplied
 * primary background contribution (including opaque flat primary misses), and
 * luminance moments for the built-in denoiser's variance estimate.
 */
export const SHADOW_CATCHER_ACCUMULATION_BYTES = 48;
export default /* wgsl */ `
struct ShadowCatcherAccumulation{

mask:vec4f,
background:vec4f,

moments:vec4f,
}
`;
