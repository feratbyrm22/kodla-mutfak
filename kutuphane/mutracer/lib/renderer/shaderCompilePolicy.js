/** Device compile speed `s` before this device's first cold kernel compile. `s` scales
 * the graph-free kernel, which compiles at the same per-KB cost on every backend in
 * reference units: Metal 1 (Apple M4 Max), D3D12 1.5 (RTX 4060 Laptop, windows-1),
 * unmeasured backends 2. Eager editing prefetch uses this prior before the first
 * graph-free kernel supplies a device measurement. */
export const GRAPH_COMPILE_SPEED_PRIORS = { metal: 1, d3d12: 1.5, vulkan: 2, unknown: 2 };
export function graphCompilerBackend(userAgent = typeof navigator === 'undefined' ? '' : navigator.userAgent) {
    if (/Windows/.test(userAgent))
        return 'd3d12';
    if (/Macintosh|Mac OS X|iPhone|iPad/.test(userAgent))
        return 'metal';
    if (/Linux|Android|CrOS/.test(userAgent))
        return 'vulkan';
    return 'unknown';
}
/** The graph-free kernel compiles at ≈3.8 ms per KB on the reference platform
 * (248 KB in ≈0.95 s cold, P0). */
export const GRAPH_FREE_MS_PER_KB = 3.83;
const D3D12 = { graphFreeMsPerKB: GRAPH_FREE_MS_PER_KB, msPerKB: 450, interpreterMsPerKB: 300, interpreterFreeKB: 3.3 };
/**
 * Compile-cost shape per backend. Metal: P0–P2 (specialized 21 ms/KB, interpreter
 * 48 ms/KB beyond 3.6 KB). D3D12: windows-1 relative to each run's own graph-free
 * compile (s ≈ 1.5): specialized code costs ≈450 ms/KB (≈1.7 s per grid structure,
 * linear up to 173 KB), interpreter source ≈300 ms/KB beyond 3.3 KB (6.6 KB → +1.0,
 * 10.8 KB → +2.2 reference s). Unmeasured backends assume D3D12's costs: a wrong
 * pessimistic guess only keeps the interpreter, a wrong optimistic one starts
 * minute-long compiles.
 */
export const GRAPH_COMPILE_COEFFICIENTS = {
    metal: { graphFreeMsPerKB: GRAPH_FREE_MS_PER_KB, msPerKB: 21, interpreterMsPerKB: 48, interpreterFreeKB: 3.6 },
    d3d12: D3D12, vulkan: D3D12, unknown: D3D12
};
/** Graph-free megakernel size used before the first kernel of this device compiles. */
export const GRAPH_FREE_DEFAULT_BYTES = 248_000;
/** Compile time of `source` in reference ms (device ms at `s` = 1). */
export function graphCompileReferenceMs(c, source) {
    const graphBytes = source.specializedBytes + source.interpreterBytes;
    return Math.max(source.totalBytes - graphBytes, 0) / 1024 * c.graphFreeMsPerKB + source.specializedBytes / 1024 * c.msPerKB +
        (source.interpreterBytes ? c.interpreterMsPerKB * Math.max(0, source.interpreterBytes / 1024 - c.interpreterFreeKB) : 0);
}
/** A compile far below the prediction came from a driver or browser cache. */
const CACHE_HIT_RATIO = 0.25;
/** Overlapped time counted as queueing: on Metal two compiles run in parallel
 * and slow each other by ≈15 % (P2), a serializing driver would charge all of it. */
const QUEUE_SHARE = 0.5;
/** A sample mostly spent next to another compile says little about this one. */
const MAX_OVERLAP = 0.6;
/** A specialized compile this far above its prediction raises the device's specialized cost. */
const SPECIALIZED_SURPRISE = 1.5;
const SPEED_RANGE = [0.2, 20];
const SPECIALIZED_FACTOR_MAX = 100;
/**
 * Per-device compile model: compile ms ≈ s × (graph-free + specialized + interpreter
 * terms of the backend's coefficients), with the specialized term multiplied by a
 * device factor (initially 1). `s` starts at the backend prior and follows cold
 * compiles without specialized code (graph-free kernels and interpreter variants,
 * which compile anyway) in log space, so it scales machine speed without changing the
 * shape. A specialized compile far above its prediction raises the specialized
 * factor to match it; nothing is compiled to measure. Cache hits and mostly
 * overlapped compiles are ignored, partly overlapped ones corrected. Memory only.
 */
export class GraphCompileCalibration {
    backend;
    speed;
    prior;
    /** Debug override: a fixed factor that observations do not change (simulate slow devices). */
    override;
    coefficients;
    /** Multiplies the backend's specialized cost on this device; raised by surprising specialized compiles. */
    specializedFactor = 1;
    observations = [];
    /** Specialized-source cap of this device in KB, lowered when a verified upgrade is
     * not faster; undefined until the first rollback (policy default). */
    capKB;
    /** Source size of the last graph-free kernel, for the cold base estimate. */
    graphFreeBytes = GRAPH_FREE_DEFAULT_BYTES;
    cold = 0;
    constructor(backend) {
        this.backend = backend;
        this.speed = this.prior = GRAPH_COMPILE_SPEED_PRIORS[backend];
        this.coefficients = GRAPH_COMPILE_COEFFICIENTS[backend];
    }
    /** Debug: plan with another backend's shape (and its prior until a cold compile is seen). */
    useBackend(backend) {
        if (backend === this.backend)
            return;
        this.backend = backend;
        this.coefficients = GRAPH_COMPILE_COEFFICIENTS[backend];
        this.prior = GRAPH_COMPILE_SPEED_PRIORS[backend];
        if (!this.cold)
            this.speed = this.prior;
        this.specializedFactor = 1;
    }
    get factor() { return this.override ?? this.speed; }
    /** Backend coefficients with this device's specialized factor, in reference ms. */
    get shape() { return { ...this.coefficients, msPerKB: this.coefficients.msPerKB * this.specializedFactor }; }
    referenceMs(source) { return graphCompileReferenceMs(this.shape, source); }
    predictMs(source) { return this.factor * this.referenceMs(source); }
    /** Cold graph-free kernel compile on this device. */
    get graphFreeMs() { return this.factor * this.graphFreeBytes / 1024 * this.coefficients.graphFreeMsPerKB; }
    observe(sample) {
        if (!sample.specializedBytes && !sample.interpreterBytes)
            this.graphFreeBytes = sample.totalBytes;
        const referenceMs = Math.max(this.referenceMs(sample), 1);
        const corrected = sample.ms - QUEUE_SHARE * sample.overlapMs, ratio = corrected / (this.speed * referenceMs);
        let kind = sample.overlapMs > 0 ? 'queued' : 'cold';
        if (sample.overlapMs > MAX_OVERLAP * sample.ms)
            kind = 'overlapped';
        else if (ratio < CACHE_HIT_RATIO)
            kind = 'cache-hit';
        else if (!sample.specializedBytes) {
            // The first cold sample mostly replaces the prior; later ones average.
            const weight = Math.max(1 / (++this.cold), 0.3) * (kind === 'queued' ? 0.5 : 1);
            const log = Math.log(this.speed) + weight * Math.log(Math.max(ratio, 1e-3));
            this.speed = Math.min(Math.max(Math.exp(log), SPEED_RANGE[0]), SPEED_RANGE[1]);
        }
        else if (ratio > SPECIALIZED_SURPRISE) {
            // Attribute the excess to the specialized code: solve for its factor.
            const other = graphCompileReferenceMs({ ...this.coefficients, msPerKB: 0 }, sample);
            const specialized = graphCompileReferenceMs({ graphFreeMsPerKB: 0, msPerKB: this.coefficients.msPerKB, interpreterMsPerKB: 0, interpreterFreeKB: 0 }, sample);
            const implied = (corrected / this.speed - other) / Math.max(specialized, 1e-3);
            this.specializedFactor = Math.min(Math.max(this.specializedFactor, implied), SPECIALIZED_FACTOR_MAX);
        }
        const observation = { ...sample, kind, referenceMs, ratio, speed: this.speed, specializedFactor: this.specializedFactor };
        this.observations.push(observation);
        if (this.observations.length > 64)
            this.observations.shift();
        return observation;
    }
}
/**
 * Index of the queued compile to start, or -1. The most recently queued edit first (a
 * dragged slider's last value is the one in use); background compiles only while
 * `reserved` slots stay free, so an edit never waits behind one in this queue (a
 * running WebGPU compile cannot be cancelled).
 */
export function nextGraphCompile(queue, active, maxActive, reserved) {
    if (active >= maxActive)
        return -1;
    const edit = queue.findLastIndex(job => job.role === 'edit');
    if (edit >= 0)
        return edit;
    return active < maxActive - reserved ? queue.length - 1 : -1;
}
/** Compile intervals of one device: the overlap of a finished compile with others. */
export class GraphCompileClock {
    running = new Map();
    finished = [];
    next = 0;
    start(now) { const id = this.next++; this.running.set(id, now); return id; }
    get inFlight() { return this.running.size; }
    /** Ends a compile; returns its duration and the time another compile was in flight. */
    end(id, now) {
        const start = this.running.get(id);
        if (start === undefined)
            return { ms: 0, overlapMs: 0 };
        this.running.delete(id);
        const intervals = [...this.finished.filter(([, e]) => e > start), ...[...this.running.values()].map(s => [s, now])];
        // Union of the other intervals clipped to this one.
        const clipped = intervals.map(([s, e]) => [Math.max(s, start), Math.min(e, now)]).filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
        let overlapMs = 0, until = start;
        for (const [s, e] of clipped) {
            if (e > until) {
                overlapMs += e - Math.max(s, until);
                until = e;
            }
        }
        this.finished.push([start, now]);
        if (this.finished.length > 16)
            this.finished.shift();
        return { ms: now - start, overlapMs };
    }
}
/** Inputs of the upgrade decision for one structure set. */
