function normalizedInteger(value, fallback) {
    return Number.isFinite(value)
        ? Math.max(1, Math.round(value))
        : fallback;
}
function compatibleHistory(history, width, height, tileSize, columns, rows) {
    return !!history &&
        history.width === width &&
        history.height === height &&
        history.tileSize === tileSize &&
        history.columns === columns &&
        history.rows === rows &&
        history.variance.length === columns * rows;
}
/** Shared normalization keeps CPU fallback and GPU planning bit-for-bit aligned. */
export function normalizeOfflineAdaptiveSamplingOptions(options, width, height) {
    const maxSamples = normalizedInteger(options.maxSamples, 1);
    const minSamples = Math.min(maxSamples, normalizedInteger(options.minSamples, Math.min(maxSamples, 16)));
    const tileSize = normalizedInteger(options.tileSize, 16);
    const columns = Math.ceil(width / tileSize);
    const rows = Math.ceil(height / tileSize);
    return {
        maxSamples,
        minSamples,
        tileSize,
        columns,
        rows,
        absoluteError: Math.max(options.absoluteError ?? 0.002, 1e-8),
        relativeError: Math.max(options.relativeError ?? 0.03, 0),
        confidence: Math.max(options.confidence ?? 1.96, 0.01),
        previous: compatibleHistory(options.previous, width, height, tileSize, columns, rows)
            ? options.previous
            : undefined
    };
}
