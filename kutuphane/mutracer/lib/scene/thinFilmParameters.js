// Per-material encoding; no additional scene feature bits.
export const thinFilmMapChannels = ['r', 'g', 'b', 'a'];
export function thinFilmMapChannelIndex(channel) {
    const index = thinFilmMapChannels.indexOf(channel);
    if (index < 0)
        throw new Error(`Invalid thinFilmMapChannel: ${String(channel)}; expected r, g, b or a`);
    return index;
}
export function finiteFilmThickness(value, fallback) {
    return Number.isFinite(value) ? Math.max(0, value) : fallback;
}
