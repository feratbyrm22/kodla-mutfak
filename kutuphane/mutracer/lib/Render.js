import { AOV_KINDS, DISPLAY_AOV_SAMPLE_CAP, isCenterAov } from './renderer/aov.js';
import { aovMask } from './renderer/aov.js';
import { displayAovKind } from './renderer/aovDisplay.js';
import { Events } from './util/events.js';
import { cameraSnapshot } from './renderer/cameraSnapshot.js';
import { collectTraceSettings, imageSettingsKey } from './settings/render.js';
import { DEFAULT_JNLM_OPTIONS, createJNLMDenoiser } from './renderer/jnlm.js';
import { nextPreviewScale } from './renderer/util.js';
import { scheduleFrame } from './util/frame.js';
let oidnModule;
const loadOIDN = () => oidnModule ??= import('./renderer/oidnNetwork.js');
function validateDenoiserOptions(options) {
    if (!options || typeof options !== 'object' || (options.type !== 'jnlm' && options.type !== 'oidn' && options.type !== 'custom'))
        throw new Error('Denoiser type must be jnlm, oidn or custom.');
    const allowed = options.type === 'jnlm'
        ? ['type', 'schedule', ...Object.keys(DEFAULT_JNLM_OPTIONS)]
        : options.type === 'custom' ? ['type', 'schedule', 'denoiser', 'aovs']
            : ['type', 'schedule', 'model', 'weightsBaseUrl', 'weightsUrl', 'aux', 'hdr', 'hdrTransfer', 'auxiliaryModelUrls', 'engine', 'precision', 'dynamicTile', 'maxTileSize', 'signal'];
    for (const key of Object.keys(options))
        if (!allowed.includes(key))
            throw new Error(`Denoiser field ${key} does not belong to ${options.type}.`);
    if (options.schedule !== undefined && !['converged', 'progressive', 'every-sample'].includes(options.schedule))
        throw new Error('Unknown denoise schedule.');
    if (options.type === 'jnlm')
        createJNLMDenoiser(options);
    else if (options.type === 'custom') {
        aovMask(options.aovs ?? []);
        if (!options.denoiser || typeof options.denoiser !== 'object' || typeof options.denoiser.denoise !== 'function' || (options.denoiser.prepare !== undefined && typeof options.denoiser.prepare !== 'function'))
            throw new Error('Custom denoiser must implement denoise and optional prepare.');
    }
    else {
        if (options.weightsUrl !== undefined) {
            if (options.model !== undefined || options.weightsBaseUrl !== undefined)
                throw new Error('weightsUrl is mutually exclusive with model and weightsBaseUrl.');
        }
        else if (options.aux !== undefined || options.hdr !== undefined || options.hdrTransfer !== undefined)
            throw new Error('aux, hdr and hdrTransfer require weightsUrl.');
        for (const key of ['weightsUrl', 'weightsBaseUrl'])
            if (options[key] !== undefined && !isURL(options[key]))
                throw new Error(`${key} must be a nonempty string or URL.`);
        if (options.auxiliaryModelUrls !== undefined) {
            const urls = options.auxiliaryModelUrls;
            if (!urls || !isURL(urls.albedo) || !isURL(urls.normal) || Object.keys(urls).some(key => !['albedo', 'normal'].includes(key)))
                throw new Error('auxiliaryModelUrls requires only albedo and normal URLs.');
        }
        for (const [key, values] of [['engine', ['auto', 'wgsl', 'webnn']], ['precision', ['auto', 'fp32', 'fp16']], ['hdrTransfer', ['pu', 'log']]]) {
            if (options[key] !== undefined && !values.includes(options[key]))
                throw new Error(`Unknown OIDN ${key}.`);
        }
        for (const key of ['aux', 'hdr'])
            if (options[key] !== undefined && typeof options[key] !== 'boolean')
                throw new Error(`${key} must be boolean.`);
        if (options.dynamicTile !== undefined && typeof options.dynamicTile !== 'boolean') {
            if (!options.dynamicTile || typeof options.dynamicTile !== 'object')
                throw new Error('dynamicTile must be boolean or tile settings.');
            for (const [key, value] of Object.entries(options.dynamicTile)) {
                if (!['minTileSize', 'initialTileSize', 'targetTileTimeMs', 'adjustmentStep'].includes(key) || (value !== undefined && (typeof value !== 'number' || !Number.isFinite(value) || value <= 0)))
                    throw new Error(`Invalid dynamicTile ${key}.`);
            }
        }
        if (options.model !== undefined && !['standard', 'small', 'cleanAuxLarge'].includes(options.model))
            throw new Error('Unknown OIDN model.');
        if (options.maxTileSize !== undefined && (!Number.isInteger(options.maxTileSize) || options.maxTileSize < 1))
            throw new Error('maxTileSize must be a positive integer.');
    }
}
function isURL(value) { return (typeof value === 'string' && value.length > 0) || value instanceof URL; }
// Snapshot nested values too, so application edits cannot silently change a cache key.
function snapshotDenoiserOptions(options) {
    if (options.type === 'custom')
        return Object.freeze({ ...options, aovs: Object.freeze([...(options.aovs ?? [])]) });
    if (options.type !== 'oidn')
        return Object.freeze({ ...options });
    const next = { ...options };
    if (options.weightsBaseUrl !== undefined)
        next.weightsBaseUrl = String(options.weightsBaseUrl);
    if (options.weightsUrl !== undefined)
        next.weightsUrl = String(options.weightsUrl);
    if (options.auxiliaryModelUrls !== undefined)
        next.auxiliaryModelUrls = Object.freeze({ albedo: String(options.auxiliaryModelUrls.albedo), normal: String(options.auxiliaryModelUrls.normal) });
    if (typeof options.dynamicTile === 'object')
        next.dynamicTile = Object.freeze({ ...options.dynamicTile });
    return Object.freeze(next);
}
function denoiserKey(options) {
    if (options.type === 'custom')
        return options.denoiser;
    if (options.type === 'jnlm')
        return JSON.stringify({ type: 'jnlm', ...Object.fromEntries(Object.entries(DEFAULT_JNLM_OPTIONS).map(([key, value]) => [key, options[key] ?? value])) });
    const tile = options.dynamicTile;
    return JSON.stringify({ type: 'oidn',
        ...(options.weightsUrl === undefined ? { model: options.model ?? 'standard', weightsBaseUrl: options.weightsBaseUrl?.toString() } : { weightsUrl: String(options.weightsUrl), aux: options.aux ?? true, hdr: options.hdr ?? true, hdrTransfer: options.hdrTransfer ?? 'pu' }),
        auxiliaryModelUrls: options.auxiliaryModelUrls && { albedo: String(options.auxiliaryModelUrls.albedo), normal: String(options.auxiliaryModelUrls.normal) },
        maxTileSize: options.maxTileSize, engine: options.engine ?? 'auto', precision: options.precision ?? 'auto',
        dynamicTile: tile === false ? false : { minTileSize: typeof tile === 'object' ? tile.minTileSize ?? 256 : 256,
            initialTileSize: typeof tile === 'object' ? tile.initialTileSize ?? 432 : 432,
            targetTileTimeMs: typeof tile === 'object' ? tile.targetTileTimeMs ?? 16 : 16,
            adjustmentStep: typeof tile === 'object' ? tile.adjustmentStep ?? 16 : 16 }
    });
}
/** One independently configured image and its accumulation, owned by an engine. */
export default class Render {
    /** Enabled surface outputs. Default []; readPixels rejects outputs not enabled here. */ aovs = [];
    /** AOV dimensions. Default render; display traces AOVs at the canvas size with at most 4 samples on WebGPU, falls back on WebGL, and rejects fixed-size renders. Output definitions do not depend on this setting. */ aovResolution = 'render';
    _warnedAovResolution = false;
    /** Independent accumulated AOV sample cap. Default 16; display-resolution accumulation stops at 4. Center outputs use one sample. */ aovSamples = 16;
    /** Maximum complete samples. Default 2048. */ maxSamples = 2048;
    /**
     * Maximum scattering depth, rounded and clamped to [1, 50] on WebGPU or
     * [1, 20] on WebGL (NaN becomes 1).
     * Complete caustic light-to-camera paths can be longer than this depth.
     * Total path events, including transmission and alpha skips, are capped at 50
     * on WebGPU or 20 on WebGL, and at three times this depth.
     * Intel Mac WebGL uses min(depth, 3), doubled
     * for scenes with transmission or alpha, with its existing early termination.
     * Default 3.
     */ bounces = 3;
    /** Per-sample radiance clamp; 0 disables it. Default 0. */ clamping = 0;
    /** Sampling sequence. Default sobol. */ samplingPattern = 'sobol';
    /** Caustic estimators. Default undefined (all disabled). */ caustics;
    /** WebGPU light candidates per vertex; ignored on WebGL. Default 4. */ directLightCandidates = 4;
    /** Rounded material edges. Default true. */ bevel = true;
    /** Bevel probes, clamped to 1–32. Default 8. */ bevelSamples = 8;
    /** Dispersion wavelengths per sample. Default 3. */ dispersionWavelengths = 3;
    /** WebGPU primary-ray alpha policy; ignored on WebGL. Default stochastic. */ alphaBlendStrategy = 'stochastic';
    /** Minimum transmissive path alpha. Default 1. Changing it restarts this render. */ transmissiveOutputAlphaMin = 1;
    /** Execution budget in milliseconds. Default 21. */ timeBudgetMs = 21;
    /** Maximum tile grid size per sample, rounded up to a rectangular grid. Fewer tiles make each tile larger; this does not cap work per frame or refine call. Default Infinity. */ maxTiles = Infinity;
    /** Let one refine submit several samples within an estimated timeBudgetMs; one sample or tile can exceed it. WebGPU requires GPU timestamps. Default false. */ batchSamples = false;
    /** @deprecated Use batchSamples; this alias will be removed in a later release. Default false. */
    get allowMultipleSamplesPerFrame() { return this.batchSamples; }
    set allowMultipleSamplesPerFrame(value) { this.batchSamples = value; }
    /** Adaptive resolution controller, or false. Default false. */ adaptiveResolution = false;
    _resolutionScale = 1;
    /** Canvas-relative scale. Default 1; cannot be assigned on a fixed-size render. */
    get resolutionScale() { return this._resolutionScale; }
    set resolutionScale(value) {
        if (this._fixed)
            throw new Error('Fixed-size renders cannot use resolutionScale.');
        if (!Number.isFinite(value) || value <= 0)
            throw new Error('resolutionScale must be positive.');
        if (value !== this._resolutionScale)
            this._cancelAdaptiveFrames();
        this._resolutionScale = value;
    }
    _fallback = null;
    /** Single-level fallback on this engine. Default null; chains and cycles are rejected. */
    get fallback() { return this._fallback; }
    set fallback(value) {
        if (value && (value._engine !== this._engine || value === this || value.fallback))
            throw new Error('Fallback must be a render on the same engine with no fallback.');
        if (value && this._dependents.size)
            throw new Error('Fallback renders cannot have their own fallback.');
        this._fallback?._dependents.delete(this);
        this._fallback = value;
        value?._dependents.add(this);
    }
    _dependents = new Set();
    _denoiserOptions = null;
    /** Frozen configuration snapshot. Default null. Change it with {@link Render.setDenoiser}. */
    get denoiser() { return this._denoiserOptions; }
    /**
     * Replaces the denoising configuration; null disables denoising. Invalid options throw synchronously
     * before replacing any state. Resolves when the filter is ready to use (after OIDN weights load) or this
     * configuration is replaced; rejects when loading fails. An equal configuration returns the current
     * promise without reloading.
     */
    setDenoiser(options) {
        if (options !== null)
            validateDenoiserOptions(options);
        const next = options ? snapshotDenoiserOptions(options) : null;
        const current = this._denoiserOptions;
        if (current === null && next === null)
            return this._denoiserReady;
        if (next && current && denoiserKey(next) === denoiserKey(current)
            && (next.type !== 'custom' || current.type === 'custom' && aovMask(next.aovs ?? []) === aovMask(current.aovs ?? []))
            && next.schedule === current.schedule && (next.type !== 'oidn' ||
            (current.type === 'oidn' && next.signal === current.signal)))
            return this._denoiserReady;
        this._denoiserOptions = next;
        return this._refreshDenoiser() ?? this._denoiserReady;
    }
    _denoiserReady = Promise.resolve();
    _fixed;
    _target;
    _status = 'preparing';
    _disposed = false;
    _busy = false;
    _refineOptions;
    _refillController;
    _offlineCamera = false;
    _input = { scene: -1, camera: -1, settings: '' };
    _adaptiveScale = 1;
    _lastScale = 1;
    _frameTime = 0;
    _sampleStart;
    _frameStart;
    _sampleScale = 1;
    _frameScale = 1;
    _adaptiveFrames = new Set();
    _adaptiveFastFrames = 0;
    _events = new Events();
    /** Owning engine. */ get engine() { return this._engine; }
    /** Whether inference is queued or running, including intermediate updates. Default false. */ get denoising() { return !!this._denoisePending; }
    /** Subscribes to every complete sample on this render; returns unsubscribe. */
    on(event, listener) { return this._events.on(event, listener); }
    _filter;
    _filterKey = '';
    _warnedWebGPUFilter = false;
    _denoiseController;
    _filterRevision = 0;
    _filterPending;
    _denoiseRevision = 0;
    _denoisePending;
    _denoisedSamples = 0;
    _lastDenoiseTime = 0;
    _warnedDenoisedReadback = false;
    /** @internal */ _engine;
    constructor(engine, options = {}) {
        this._engine = engine;
        if (options.denoiser != null)
            validateDenoiserOptions(options.denoiser);
        if ('width' in options || 'height' in options) {
            if ('resolutionScale' in options || !Number.isInteger(options.width) || !Number.isInteger(options.height) || options.width < 1 || options.height < 1)
                throw new Error('Provide positive integer width and height, or resolutionScale, exclusively.');
            this._fixed = { width: options.width, height: options.height };
        }
        const { width: _width, height: _height, resolutionScale, fallback, denoiser, allowMultipleSamplesPerFrame, ...settings } = options;
        Object.assign(this, settings);
        if (settings.batchSamples === undefined && allowMultipleSamplesPerFrame !== undefined)
            this.batchSamples = allowMultipleSamplesPerFrame;
        if (resolutionScale !== undefined)
            this.resolutionScale = resolutionScale;
        this._adaptiveScale = this._resolutionScale;
        this._lastScale = this._resolutionScale;
        this._validate();
        this.fallback = fallback ?? null;
        engine._register(this);
        if (denoiser)
            void this.setDenoiser(denoiser).catch(error => this._engine._notifyError(error));
    }
    /** Output width: exact for fixed renders; otherwise the target width, or the requested width before allocation. */ get width() { return this._fixed?.width ?? (this._target?.getMemory().width || this._size().width); }
    /** Output height: exact for fixed renders; otherwise the target height, or the requested height before allocation. */ get height() { return this._fixed?.height ?? (this._target?.getMemory().height || this._size().height); }
    /** Complete beauty samples since the last restart; stale engine inputs report 0. Default 0. */
    get samples() { return this._current ? this._target?.getTotalSamplesRendered() ?? 0 : 0; }
    /** Whether complete beauty samples reached maxSamples. Default false. */ get converged() { return this.samples >= this.maxSamples; }
    /** Current execution state. Default preparing. */ get status() {
        if (!this._current && this._status !== 'error')
            return this._engine._ready ? 'converging' : 'preparing';
        return this._status;
    }
    get _current() { const inputs = this._engine._inputs; return inputs.scene === this._input.scene && inputs.camera === this._input.camera && !this._disposed; }
    /** @internal */ get _complete() { return this._current && !!this._target?.presentationComplete && !this._target.isFirstFrame() && this.samples > 0; }
    /** @internal */ get _presentable() { return this._complete && (!this._denoisePending || this._denoisedSamples > 0 || (this._schedule() === 'converged' && this.maxSamples > 1)); }
    /** @internal Fixed export crop, applied before display passes. */ get _exportCrop() { return this._fixed; }
    /** @internal */ get _output() { if (this._disposed)
        throw new Error('Render is disposed.'); return this._target; }
    /** @deprecated Use refineUntil for custom frame loops; this will be removed in a later release. Latest WebGPU full beauty sample estimate in milliseconds, extrapolated from tile GPU time when tiled. Default undefined; also undefined for stale inputs, during converge or without GPU timestamps. */
    get gpuSampleTimeMs() { return this._gpuSampleTimeMs; }
    /** @internal Latest WebGPU full beauty sample estimate in milliseconds; with tiling, extrapolated from tile GPU time. Default undefined; also undefined for stale inputs, during converge or without GPU timestamps. */
    get _gpuSampleTimeMs() { return !this._busy && this._current ? this._target?.getRealtimeSampleTime?.() : undefined; }
    /** @internal Latest WebGPU beauty tile estimate in milliseconds, including amortized caustic work; equal to the sample estimate without tiling. Default undefined; also undefined for stale inputs, during converge or without GPU timestamps. */
    get gpuTileTimeMs() { return !this._busy && this._current ? this._target?.getRealtimeTileTime?.() : undefined; }
    /**
     * @deprecated Use refineUntil; this will be removed in a later release. Waits for the
     * next release of WebGPU sampling queue capacity and returns true when sampling was
     * queued. Returns false immediately with no queued sampling, on WebGL, or for only
     * denoising, display or offline convergence work. Does not submit work. Throws after
     * disposal.
     */
    whenReadyToRefine() { return this._whenReadyToRefine(); }
    /** @internal Waits for the next release of WebGPU sampling queue capacity and returns true
     * when sampling was queued. Returns false immediately with no queued sampling,
     * on WebGL, or for only denoising, display or offline convergence work.
     * Does not submit work. Throws after disposal.
     */
    _whenReadyToRefine() {
        if (this._disposed)
            throw new Error('Render is disposed.');
        return !this._busy ? this._target?.whenTraceAvailable?.() ?? Promise.resolve(false) : Promise.resolve(false);
    }
    /** Complete surface-output samples since restart; stale inputs report 0. Independent of beauty samples. Default 0. */
    get aovSamplesRendered() { return this._current ? this._target?.getAovSamples?.() ?? 0 : 0; }
    /** @internal */
    _completeFor(channel) {
        const kind = displayAovKind(channel);
        return kind && this.aovs.includes(kind) && this._target?.aovReady
            ? this._current && this._target.aovReady(kind) : this._complete;
    }
    /** @internal */
    _restartAovs() {
        this._target?.activate();
        this._target?.restartAovs?.();
        this._status = 'converging';
    }
    _refineAov(kind) {
        if (this._engine._initializationError)
            throw this._engine._initializationError;
        if (!this.aovs.includes(kind))
            throw new Error(`AOV ${kind} is not enabled`);
        if (!this._engine._ready) {
            const generation = this._engine._deviceGeneration;
            void this._engine.init().catch(error => {
                if (this._disposed || generation !== this._engine._deviceGeneration)
                    return;
                this._status = 'error';
                this._engine._notifyError(error);
            });
            return this._status = 'preparing';
        }
        const started = performance.now();
        const target = this._synchronize();
        if (!target)
            return this._status = 'preparing';
        const before = target.getAovSamples?.() ?? 0;
        const limit = isCenterAov(kind) ? 1 : Math.min(this.maxSamples, this.aovSamples, this.aovResolution === 'display' && this._engine.backend === 'webgpu' ? DISPLAY_AOV_SAMPLE_CAP : Infinity);
        if (!target.refineAovs?.(this._targetCamera(this._engine._inputs.value), Math.min(limit, (target.getAovSamples?.() ?? 0) + 1)))
            return this._status = 'compiling';
        if ((target.getAovSamples?.() ?? 0) > before) {
            this._frameTime = Math.max(.001, performance.now() - started);
            this._frameStart = started;
            this._frameScale = this._adaptiveScale;
            this._adaptResolution(true);
        }
        return this._status = (target.getAovSamples?.() ?? 0) >= limit ? 'finished' : 'converging';
    }
    _validate() {
        aovMask(this.aovs);
        if (this.aovResolution !== 'render' && this.aovResolution !== 'display')
            throw new Error('Unknown aovResolution.');
        if (this.aovResolution === 'display' && this._fixed)
            throw new Error('aovResolution display requires a scale-based render.');
        if (this.aovResolution === 'display' && this._denoiserOptions?.type === 'custom' && this._denoiserOptions.aovs?.length)
            throw new Error('Custom denoiser AOV inputs require aovResolution render.');
        if (!Number.isInteger(this.aovSamples) || this.aovSamples < 1)
            throw new Error('aovSamples must be a positive integer.');
        if (!Number.isFinite(this.maxSamples) || this.maxSamples < 1)
            throw new Error('maxSamples must be positive.');
        if (this.dispersionWavelengths !== 1 && this.dispersionWavelengths !== 3)
            throw new Error('dispersionWavelengths must be 1 or 3.');
        const adaptive = this.adaptiveResolution;
        if (adaptive && (this._fixed || !Number.isFinite(adaptive.targetFrameMs) || adaptive.targetFrameMs <= 0 || !Number.isFinite(adaptive.minScale) || adaptive.minScale <= 0 || adaptive.minScale > this._resolutionScale))
            throw new Error('adaptiveResolution requires a scale-based render with positive targetFrameMs and minScale <= resolutionScale.');
    }
    _size() {
        if (this._fixed)
            return this._fixed;
        const scale = this.adaptiveResolution ? Math.min(this._adaptiveScale, this._resolutionScale) : this._resolutionScale;
        return { width: Math.max(1, Math.round(this._engine.display.canvas.width * scale)), height: Math.max(1, Math.round(this._engine.display.canvas.height * scale)) };
    }
    /**
     * Backends may round targets up. A fixed render widens the view over the extra
     * pixels so the requested centered rectangle keeps its framing and square pixels.
     */
    _targetCamera(camera) {
        const memory = this._target?.getMemory(), fixed = this._fixed;
        if (!memory || !fixed || (memory.width === fixed.width && memory.height === fixed.height))
            return camera;
        const scaleX = memory.width / fixed.width, scaleY = memory.height / fixed.height;
        const widened = camera.clone();
        widened.transform = camera.transform;
        if (camera.projection === 'perspective') {
            widened.fov = Math.atan(Math.tan(camera.fov * Math.PI / 360) * scaleY) * 360 / Math.PI;
            widened.aspect = (camera.aspect ?? fixed.width / fixed.height) * scaleX / scaleY;
            // Keeps the lens focal length, and with it depth of field.
            widened.sensorHeight = camera.sensorHeight * scaleY;
        }
        else {
            const x = (camera.left + camera.right) / 2, y = (camera.bottom + camera.top) / 2;
            widened.left = x + (camera.left - x) * scaleX;
            widened.right = x + (camera.right - x) * scaleX;
            widened.bottom = y + (camera.bottom - y) * scaleY;
            widened.top = y + (camera.top - y) * scaleY;
        }
        return widened;
    }
    /** @internal Crops a target-sized RGBA image to a fixed render's requested rectangle. */
    _cropOutput(image) {
        const fixed = this._fixed;
        if (!fixed || !image.width || (image.width === fixed.width && image.height === fixed.height))
            return image;
        const { width, height } = fixed, data = new image.data.constructor(width * height * 4);
        const left = (image.width - width) >> 1, top = (image.height - height) >> 1;
        for (let y = 0; y < height; y++) {
            const start = ((y + top) * image.width + left) * 4;
            data.set(image.data.subarray(start, start + width * 4), y * width * 4);
        }
        return { width, height, data };
    }
    _settings(sampleCap = this.maxSamples) {
        const settings = collectTraceSettings(this, sampleCap);
        if (this.aovResolution === 'display' && this._engine.backend === 'webgl') {
            settings.aovResolution = 'render';
            if (!this._warnedAovResolution) {
                this._warnedAovResolution = true;
                console.warn('Display-resolution AOVs require WebGPU; using render resolution.');
            }
        }
        settings.batchSamples = this._refineOptions?.batchSamples ?? settings.batchSamples;
        if (this._denoiserOptions?.type === 'custom')
            settings.aovs = [...new Set([...this.aovs, ...(this._denoiserOptions.aovs ?? [])])];
        return settings;
    }
    _synchronize(sampleCap = this.maxSamples, offline = false) {
        this._validate();
        if (this._lastScale !== this._resolutionScale) {
            this._adaptiveScale = this._resolutionScale;
            this._lastScale = this._resolutionScale;
        }
        const target = this._target ??= this._engine._createTarget();
        if (!target)
            return;
        const settings = this._settings(sampleCap), size = this._size();
        const key = imageSettingsKey(settings, size);
        const inputs = this._engine._inputs;
        target.configure(settings);
        target.activate();
        target.setRealtimeBatchBudget?.(this._refineOptions?.targetBatchTimeMs ?? Infinity);
        target.setRealtimeDeferPostProcess?.(!!this._refineOptions?.deferResolve);
        if ((!offline && this._offlineCamera) || inputs.scene !== this._input.scene || inputs.camera !== this._input.camera || key !== this._input.settings) {
            if (!offline)
                this._offlineCamera = false;
            this._cancelDenoise();
            target.restartSamples();
            this._sampleStart = this._frameStart = undefined;
            this._frameTime = 0;
            target.setSize(size.width, size.height);
            this._input = { scene: inputs.scene, camera: inputs.camera, settings: key };
        }
        target.setOnSampleRendered((samples, isFirstFrame, frameTimeMs) => {
            // A preview's latency includes every tile, not just its last dispatch.
            this._frameTime = Math.max(frameTimeMs, this._sampleStart === undefined ? 0 : performance.now() - this._sampleStart);
            this._frameStart = this._sampleStart;
            this._frameScale = this._sampleScale;
            this._sampleStart = undefined;
            this._events.emit('sample', { samples, isFirstFrame, frameTimeMs });
        });
        return target;
    }
    _trace(target, limit) {
        if (this._sampleStart === undefined) {
            this._sampleStart = performance.now();
            this._sampleScale = this._adaptiveScale;
        }
        const compiling = target.trace(this._targetCamera(this._engine._inputs.value), limit);
        if (compiling)
            this._sampleStart = undefined;
        return compiling;
    }
    _adaptResolution(surfaceOnly = false) {
        if (!this._busy && this.adaptiveResolution && this._frameTime > 0 && (surfaceOnly ? this.aovSamplesRendered > 0 : this.samples > 0)) {
            const { targetFrameMs, minScale } = this.adaptiveResolution;
            const start = this._frameStart, time = this._frameTime, scale = this._frameScale, maxScale = this._resolutionScale;
            const { width, height } = this._engine.display.canvas;
            this._frameTime = 0;
            // Observe the following display frame too: GPU submissions and WebGL
            // filters can return long before their work reaches the screen.
            const cancel = scheduleFrame(() => {
                this._adaptiveFrames.delete(cancel);
                const adaptive = this.adaptiveResolution, canvas = this._engine.display.canvas;
                if (this._disposed || this._busy || !adaptive || adaptive.targetFrameMs !== targetFrameMs || adaptive.minScale !== minScale ||
                    this._resolutionScale !== maxScale || canvas.width !== width || canvas.height !== height)
                    return;
                const elapsed = Math.max(time, start === undefined ? 0 : performance.now() - start);
                const next = nextPreviewScale(scale, elapsed, targetFrameMs, maxScale, this._adaptiveScale, minScale);
                if (next > this._adaptiveScale) {
                    if (++this._adaptiveFastFrames < 4)
                        return;
                    this._adaptiveScale = Math.min(next, this._adaptiveScale * 1.25);
                }
                else
                    this._adaptiveScale = next;
                this._adaptiveFastFrames = 0;
            });
            this._adaptiveFrames.add(cancel);
        }
    }
    _cancelAdaptiveFrames() {
        for (const cancel of this._adaptiveFrames)
            cancel();
        this._adaptiveFrames.clear();
        this._adaptiveFastFrames = 0;
    }
    /** Accumulates within this frame's budget. Default undefined traces beauty and requested AOVs. Pass an enabled AOV kind to refine surface outputs only, without beauty or denoising; progress is aovSamplesRendered. Options default to this render's execution settings. Rejects calls during converge or after disposal. */
    refine(channel, options) {
        if (this._busy)
            throw new Error('Cannot refine a render while converge is running.');
        if (this._disposed)
            throw new Error('Render is disposed.');
        this._engine._setRenderError();
        const previous = this._refineOptions;
        this._refineOptions = options;
        try {
            if (options?.targetBatchTimeMs !== undefined && (!Number.isFinite(options.targetBatchTimeMs) || options.targetBatchTimeMs <= 0))
                throw new RangeError('targetBatchTimeMs must be positive and finite.');
            return channel === undefined ? this._refine() : this._refineAov(channel);
        }
        catch (error) {
            this._engine._setRenderError(this._engine._notifyError(error));
            return this._status = 'error';
        }
        finally {
            this._refineOptions = previous;
            this._engine._reportShaderProgress();
        }
    }
    /**
     * Calls refine() once synchronously, then keeps sampling on WebGPU until deadline.
     * Call present() right after it; later samples appear at the next presentation.
     * Sampling continues only with batchSamples on, the final channel displayed, a
     * visible page and tiles that fit timeBudgetMs. It stops on abort or convergence.
     * Preparing, compiling, denoising and the first incomplete sample advance only
     * through the synchronous call, which is all WebGL runs. A new call ends the
     * previous one. Asynchronous errors set status to error and resolve; synchronous
     * errors follow refine().
     * @param deadline End time in performance.now() milliseconds.
     * @param options.signal Optional application cancellation; default none. An
     * already aborted signal still permits the synchronous refine().
     */
    refineUntil(deadline, options) {
        return this._refineToDeadline(deadline, options?.signal);
    }
    _refineToDeadline(deadline, signal, options, beforeRefill) {
        this._refillController?.abort();
        const controller = this._refillController = new AbortController();
        // Keep lifecycle exceptions synchronous, just like refine(). Install the
        // controller first so a synchronous sample listener can revoke this call.
        try {
            this.refine(undefined, options);
        }
        catch (error) {
            controller.abort();
            if (this._refillController === controller)
                this._refillController = undefined;
            throw error;
        }
        const device = this._engine.device;
        const canContinue = (afterWait = false) => !controller.signal.aborted && !signal?.aborted &&
            !this._disposed && !this._busy && device !== undefined && device === this._engine.device &&
            (typeof document === 'undefined' || !document.hidden) && performance.now() < deadline &&
            this.batchSamples && this.status === 'converging' && !this.denoising && this.samples > 0 &&
            this.gpuTileTimeMs !== undefined && this.gpuTileTimeMs <= this.timeBudgetMs &&
            this._engine.display.channel === 'final' && (!afterWait || this._engine._isPresented(this._target));
        if (!canContinue()) {
            if (this._refillController === controller)
                this._refillController = undefined;
            return Promise.resolve();
        }
        return (async () => {
            let timer;
            const abort = () => controller.abort();
            const visibility = () => { if (document.hidden)
                abort(); };
            let stopped;
            const cancelled = new Promise(resolve => { stopped = () => resolve(false); });
            controller.signal.addEventListener('abort', stopped, { once: true });
            signal?.addEventListener('abort', abort, { once: true });
            if (typeof document !== 'undefined')
                document.addEventListener('visibilitychange', visibility);
            if (Number.isFinite(deadline))
                timer = setTimeout(abort, Math.min(2147483647, Math.max(0, deadline - performance.now())));
            try {
                while (canContinue()) {
                    if (!await Promise.race([this._whenReadyToRefine(), cancelled]))
                        break;
                    beforeRefill?.();
                    if (!canContinue(true))
                        break;
                    this.refine(undefined, { targetBatchTimeMs: 4, deferResolve: true });
                }
            }
            catch (error) {
                if (!controller.signal.aborted && !this._disposed) {
                    this._engine._setRenderError(this._engine._notifyError(error));
                    this._status = 'error';
                }
            }
            finally {
                if (timer !== undefined)
                    clearTimeout(timer);
                signal?.removeEventListener('abort', abort);
                controller.signal.removeEventListener('abort', stopped);
                if (typeof document !== 'undefined')
                    document.removeEventListener('visibilitychange', visibility);
                if (this._refillController === controller)
                    this._refillController = undefined;
            }
        })();
    }
    /** @internal Whether this render currently has a between-frame lease. */
    get _refilling() { return !!this._refillController && !this._refillController.signal.aborted; }
    /** @internal Preserve loop-specific synchronous overrides while using refineUntil. */
    _refineUntil(deadline, signal, options, beforeRefill) {
        return this._refineToDeadline(deadline, signal, options, beforeRefill);
    }
    _refine() {
        if (this._engine._initializationError)
            throw this._engine._initializationError;
        this._reloadDenoiser();
        if (!this._engine._ready) {
            const generation = this._engine._deviceGeneration;
            void this._engine.init().catch(error => {
                if (this._disposed || generation !== this._engine._deviceGeneration)
                    return;
                this._status = 'error';
                this._engine._notifyError(error);
            });
            return this._status = 'preparing';
        }
        const target = this._synchronize();
        if (!target)
            return this._status = 'preparing';
        if (this._fallback && this.samples === 0 && !target.canCompleteSampleWithin(this.timeBudgetMs) && !this._fallback._complete)
            this._fallback._refineOne();
        target.activate();
        if (this._denoisePending)
            return this._status = this.converged ? 'denoising' : 'converging';
        target.setPreserveDenoisedOutput?.(!!this._filter && this._schedule() !== 'converged');
        const limit = this._nextSampleTarget();
        const tracing = this.samples < limit;
        if (tracing && this._trace(target, limit))
            return this._status = 'compiling';
        // Completed targets poll deferred shader work, including the call that completes
        // one: a finished render is left idle, so a pending variant would never install.
        if ((!tracing || this.converged) && target.refineAovs && !target.refineAovs(this._targetCamera(this._engine._inputs.value))) {
            return this._status = 'compiling';
        }
        this._maybeDenoise(false, limit);
        if (this._denoisePending)
            return this._status = this.converged ? 'denoising' : 'converging';
        if (this._filterPending && this.converged)
            return this._status = 'preparing';
        this._adaptResolution();
        return this._status = this.converged ? 'finished' : 'converging';
    }
    _refineOne() {
        if (this._busy || this._disposed || !this._engine._ready)
            return;
        this._reloadDenoiser();
        const target = this._synchronize();
        if (!target)
            return;
        target.activate();
        if (this.samples < 1)
            this._status = this._trace(target, 1) ? 'compiling' : 'converging';
        this._maybeDenoise();
        if (!this._denoisePending)
            this._adaptResolution();
    }
    _schedule() { return this._denoiserOptions?.schedule ?? 'converged'; }
    _nextSampleTarget() {
        if (!this._filter)
            return this.maxSamples;
        if (this._schedule() === 'every-sample')
            return Math.min(this.maxSamples, this.samples + 1);
        if (this._schedule() === 'converged')
            return this.maxSamples;
        if (this._denoisedSamples === 0)
            return 1;
        const sinceUpdate = performance.now() - this._lastDenoiseTime;
        if (sinceUpdate >= 10000)
            return Math.min(this.maxSamples, this.samples + 1);
        // Batched sampling doubles the count within a few frames. Without a floor,
        // most filtering would go to images replaced almost at once.
        if (sinceUpdate < 500)
            return this.maxSamples;
        return Math.min(this.maxSamples, Math.max(4, this._denoisedSamples * 2));
    }
    /** Reloads a filter dropped by device recovery; failures report through engine errors. */
    _reloadDenoiser() { void this._refreshDenoiser()?.catch(error => this._engine._notifyError(error)); }
    /** Starts loading the configured filter; returns its readiness when a new configuration was applied. */
    _refreshDenoiser() {
        if (this._disposed)
            return;
        const options = this._denoiserOptions;
        const key = options ? denoiserKey(options) : '';
        if (key === this._filterKey)
            return;
        this._filterKey = key;
        const revision = ++this._filterRevision;
        this._cancelDenoise();
        if (this._filter && this._filter.kind !== 'custom')
            this._engine._releaseDenoiser(this._filter);
        this._target?.invalidateDenoisedOutput();
        this._filter = undefined;
        this._filterPending = undefined;
        if (!options)
            return this._denoiserReady = Promise.resolve();
        if (options.type === 'jnlm') {
            this._filter = this._engine._retainDenoiser(`jnlm:${key}`, () => ({ kind: 'jnlm', denoiser: createJNLMDenoiser(options) }));
            return this._denoiserReady = Promise.resolve();
        }
        const task = (async () => {
            await this._engine.init();
            if (this._engine.backend !== 'webgpu') {
                if (revision === this._filterRevision && !this._warnedWebGPUFilter) {
                    this._warnedWebGPUFilter = true;
                    console.warn('This denoiser requires WebGPU; denoising is disabled for this render.');
                }
                return;
            }
            if (revision !== this._filterRevision || this._disposed)
                return;
            if (options.type === 'custom') {
                this._filter = { kind: 'custom', denoiser: options.denoiser, aovs: options.aovs };
                return;
            }
            const { loadOIDNNetwork } = await loadOIDN();
            const filter = await this._engine._acquireDenoiser(key, async () => ({ kind: 'oidn', denoiser: await loadOIDNNetwork(this._engine, options) }));
            if (revision !== this._filterRevision || this._disposed) {
                this._engine._releaseDenoiser(filter);
                return;
            }
            this._filter = filter;
            this._warmDenoiser();
        })();
        this._filterPending = task;
        // Superseded or disposed loads resolve instead of reporting obsolete failures.
        return this._denoiserReady = task.catch(error => { if (revision === this._filterRevision && !this._disposed)
            throw error; })
            .finally(() => { if (this._filterPending === task)
            this._filterPending = undefined; });
    }
    _warmDenoiser() {
        const filter = this._filter, revision = this._filterRevision;
        if (!filter || filter.kind !== 'oidn')
            return;
        const network = filter.denoiser;
        const filters = [network, network.auxiliaryDenoisers?.albedo, network.auxiliaryDenoisers?.normal];
        const width = this.width, height = this.height;
        const task = this._engine._enqueueDenoise(async () => {
            if (revision !== this._filterRevision || filter !== this._filter || this._disposed)
                return;
            await Promise.all(filters.map(network => network?.prepareForImage?.(width, height, { tileOverlap: this._schedule() === 'converged' ? undefined : 80 })));
        });
        void task.catch(error => {
            if (revision === this._filterRevision && filter === this._filter && !this._disposed)
                this._engine._notifyError(error);
        });
    }
    _cancelDenoise() { this._denoiseController?.abort(); this._denoiseController = undefined; this._denoiseRevision++; this._target?.cancelDenoise?.(); this._denoisePending = undefined; this._denoisedSamples = 0; }
    /** @internal */ _inputsChanged(resetTiming = false) { this._refillController?.abort(); this._cancelDenoise(); if (resetTiming)
        this._target?.invalidateTiming?.(); }
    /** @internal */ _deviceLost(recovering) {
        this._refillController?.abort();
        this._cancelAdaptiveFrames();
        this._cancelDenoise();
        this._filterRevision++;
        this._filter = undefined;
        this._filterPending = undefined;
        this._filterKey = '';
        this._target = undefined;
        this._input = { scene: -1, camera: -1, settings: '' };
        this._status = recovering ? 'preparing' : 'error';
    }
    /** @internal */ _displayChanged() { this._refillController?.abort(); this._cancelDenoise(); this._target?.invalidateDenoisedOutput(); }
    _maybeDenoise(force = false, sampleTarget = this._nextSampleTarget()) {
        const target = this._target, filter = this._filter;
        if (!target || !filter || this._denoisePending || this.samples < 1 || this._denoisedSamples === this.samples)
            return;
        if (!force && this._schedule() === 'converged' && !this.converged)
            return;
        if (!force && this._schedule() === 'progressive' && this.samples < sampleTarget)
            return;
        this._engine.display._configure(this);
        target.activate();
        target.drawPostProcess();
        const revision = ++this._denoiseRevision, samples = this.samples, frameStart = this._frameStart;
        const controller = this._denoiseController = new AbortController();
        // One shared scratch lease across all renders; queued stale jobs do no GPU work.
        const task = this._engine._enqueueDenoise(async () => {
            if (revision !== this._denoiseRevision || this._disposed)
                return;
            target.activate();
            this._engine.display._configure(this);
            if (revision !== this._denoiseRevision || this._disposed)
                return;
            target.drawPostProcess();
            if (filter.kind === 'custom') {
                await this._engine._prepareCustomDenoiser(filter.denoiser, this.width, this.height);
                if (controller.signal.aborted || revision !== this._denoiseRevision || this._disposed)
                    return;
            }
            const complete = await target.performDenoise?.(filter, undefined, this._schedule(), controller.signal);
            if (revision !== this._denoiseRevision || this._disposed)
                return;
            if (complete) {
                target.activate();
                target.drawPostProcess();
                this._denoisedSamples = samples;
                this._lastDenoiseTime = performance.now();
                if (frameStart !== undefined)
                    this._frameTime = Math.max(this._frameTime, this._lastDenoiseTime - frameStart);
            }
        }, controller.signal);
        this._denoisePending = task;
        void task.catch(error => { if (revision === this._denoiseRevision && !this._disposed)
            this._engine._notifyError(error); }).finally(() => {
            if (this._denoisePending === task) {
                this._denoiseController = undefined;
                this._denoisePending = undefined;
                this._status = this.converged ? 'finished' : 'converging';
                this._adaptResolution();
            }
        });
    }
    async readPixels(kind = 'hdr') {
        if (this._disposed)
            throw new Error('Render is disposed.');
        const target = this._target;
        if (AOV_KINDS.includes(kind)) {
            const aov = kind;
            aovMask(this.aovs);
            if (!this.aovs.includes(aov))
                throw new Error(`AOV ${aov} is not enabled`);
            if (!target?.readAov)
                throw new Error('AOV output is not ready');
            target.activate();
            return this._cropOutput(await target.readAov(aov));
        }
        if (!target || this.samples === 0)
            return { width: 0, height: 0, data: new Float32Array(0) };
        if (kind === 'denoised' && this._denoisedSamples === 0) {
            if (!this._warnedDenoisedReadback) {
                this._warnedDenoisedReadback = true;
                console.warn('Denoised output is not ready; reading HDR samples instead.');
            }
            kind = 'hdr';
        }
        target.activate();
        return this._cropOutput(await target.readOutput(kind));
    }
    /** Borrows a raw linear primary-surface texture at the AOV resolution, top row first; default undefined until an enabled AOV has samples. WebGPU only. Colors use rgba8unorm-srgb (loads as linear [0,1]) with validity coverage in alpha; depth uses rg32float (depth, hit coverage). The texture is resolved from the accumulation when its samples change; the first call per kind also creates its pipeline. Borrowing follows getOutputTexture's lifetime rules; restart invalidates it. */
    getAovTexture(kind) {
        if (this._engine.backend !== 'webgpu' || !this._current || !this.aovs.includes(kind) || !this.aovSamplesRendered)
            return;
        return this._target?.getAovTexture?.(kind);
    }
    /** Borrows a read-only WebGPU texture; undefined on WebGL or before a complete sample. Kind is required. HDR is native resolved linear ray color before denoising/display composition, with DenoiseInput.color normalization and coverage. Display is the latest compose, including filters and display passes; its dimensions may differ from this render. Valid only until this render's next refine/converge, display present/setSize, restart/dispose or device loss; never retain, write or destroy it. */
    getOutputTexture(kind) {
        if (this._engine.backend !== 'webgpu' || (kind === 'hdr' ? !this._complete : !this._current || !this._target?.presentationComplete || (!this._complete && !this._target.getAovSamples?.())))
            return;
        return this._target?.getOutputTexture?.(kind);
    }
    /** Discards only this render's accumulation and pending denoising. */
    restart() { if (this._disposed)
        throw new Error('Render is disposed.'); this._refillController?.abort(); this._cancelDenoise(); this._cancelAdaptiveFrames(); this._sampleStart = this._frameStart = undefined; this._frameTime = 0; this._target?.restartSamples(); this._status = 'converging'; }
    /** Releases only this render's image resources and denoiser. */
    dispose() {
        if (this._disposed)
            return;
        this._refillController?.abort();
        this._disposed = true;
        this._events.clear();
        this._filterRevision++;
        this._cancelDenoise();
        this._cancelAdaptiveFrames();
        if (this._target)
            this._engine._releaseTarget(this._target);
        if (this._filter && this._filter.kind !== 'custom')
            this._engine._releaseDenoiser(this._filter);
        this._target = undefined;
        this._filter = undefined;
        this._engine._unregister(this);
        this._fallback?._dependents.delete(this);
        for (const dependent of this._dependents)
            dependent._fallback = null;
        this._dependents.clear();
    }
    /** Deterministically renders this image. Rejects on abort/timeout/input revision changes and blocks refine on this render. */
    async converge(options) {
        if (this._busy)
            throw new Error('Converge is already running on this render.');
        if (this._disposed)
            throw new Error('Render is disposed.');
        const inputs = this._engine._inputs;
        const deviceGeneration = this._engine._deviceGeneration;
        if (!inputs.value)
            throw new Error('Commit engine.scene and engine.camera with engine.update() before converge.');
        const camera = cameraSnapshot(options.camera ?? inputs.value);
        const samples = Math.max(1, Math.round(options.samples));
        if (!Number.isFinite(samples))
            throw new Error('samples must be finite and positive.');
        const batchLimit = Math.max(1, Math.round(options.samplesPerBatch ?? 8));
        const sequenceOffset = Math.max(0, Math.round(options.sampleSequenceOffset ?? 0));
        const timeout = Math.max(1, options.timeoutMs ?? 600000);
        const check = () => {
            if (this._disposed)
                throw new Error('Render is disposed.');
            if (this._engine._deviceGeneration !== deviceGeneration)
                throw this._engine._lostError;
            if (options.signal?.aborted)
                throw options.signal.reason ?? new DOMException('Convergence aborted', 'AbortError');
            const current = this._engine._inputs;
            if (current.scene !== inputs.scene || current.camera !== inputs.camera)
                throw new Error('Engine inputs changed during converge.');
        };
        this._refillController?.abort();
        this._busy = true;
        const abortConverge = () => this._cancelDenoise();
        options.signal?.addEventListener('abort', abortConverge, { once: true });
        let target;
        const start = performance.now();
        try {
            await this._engine._awaitDevice(this._engine.init());
            check();
            while (!this._engine._ready) {
                check();
                if (performance.now() - start > timeout)
                    throw new Error('Timed out preparing convergence.');
                await new Promise(resolve => setTimeout(resolve, 0));
            }
            target = this._synchronize(samples, true);
            this._offlineCamera = !!options.camera;
            if (!target)
                throw new Error('The render target is not ready.');
            this._cancelDenoise();
            target.restartSamples();
            this._reloadDenoiser();
            await this._engine._awaitDevice(Promise.resolve(this._filterPending));
            check();
            const stage = async (cap, name, offset) => {
                check();
                this._cancelDenoise();
                target.activate();
                target.restartSamples();
                target.configure({ ...this._settings(cap), batchSamples: true });
                let batch = options.targetBatchTimeMs && this._engine.device ? 1 : Math.min(batchLimit, cap);
                let previous = -1, lastPreview = performance.now();
                const started = performance.now();
                for (;;) {
                    check();
                    if (performance.now() - started > timeout)
                        throw new Error(`Timed out rendering the offline ${name} pass.`);
                    target.activate();
                    target.setOfflineRenderOptions({ samplesPerBatch: batch, deferPostProcess: true, sampleSequenceOffset: offset });
                    const before = target.getTotalSamplesRendered(), batchStarted = performance.now();
                    this._status = target.trace(this._targetCamera(camera), cap) ? 'compiling' : 'converging';
                    const count = target.getTotalSamplesRendered();
                    if (count !== previous) {
                        previous = count;
                        options.onProgress?.({ stage: name, samples: Math.min(count, cap), targetSamples: cap });
                        if (name === 'final' && options.previewIntervalMs !== undefined && count > 0 && count < cap && performance.now() - lastPreview >= options.previewIntervalMs) {
                            target.drawPostProcess();
                            lastPreview = performance.now();
                        }
                    }
                    if (count >= cap)
                        break;
                    if (count > before && this._engine.device)
                        await this._engine._awaitDevice(this._engine.device.queue.onSubmittedWorkDone());
                    else
                        await new Promise(resolve => setTimeout(resolve, 0));
                    if (options.targetBatchTimeMs && this._engine.device && count > before) {
                        const desired = Math.max(1, Math.min(batchLimit, Math.round(options.targetBatchTimeMs * (count - before) / Math.max(1, performance.now() - batchStarted))));
                        batch = desired > batch ? Math.min(desired, batch * 2) : desired;
                    }
                }
                await this._engine._awaitDevice(Promise.resolve(this._engine.device?.queue.onSubmittedWorkDone()));
                check();
            };
            let result = { samples, averageSamplesPerPixel: samples, pilotSamples: 0, adaptiveSampling: false };
            if (options.adaptiveSampling && this._engine.device) {
                const pilotSamples = Math.min(samples, Math.max(2, Math.round(options.adaptiveSampling.pilotSamples ?? 8)));
                target.activate();
                target.setVarianceMoments(true);
                target.setAdaptiveSamplingTargets(undefined);
                await stage(pilotSamples, 'pilot', sequenceOffset);
                target.activate();
                const plan = await this._engine._awaitDevice(target.prepareOfflineAdaptiveSampling({ ...options.adaptiveSampling, maxSamples: samples }));
                if (plan) {
                    target.activate();
                    target.setVarianceMoments(false);
                    await stage(plan.maximumTarget, 'final', sequenceOffset + pilotSamples);
                    result = { samples: plan.maximumTarget, averageSamplesPerPixel: plan.averageTarget, pilotSamples, varianceHistory: plan.history, adaptiveSampling: true };
                }
                else {
                    target.setVarianceMoments(false);
                    target.setAdaptiveSamplingTargets(undefined);
                    await stage(samples, 'final', sequenceOffset);
                }
            }
            else {
                target.activate();
                target.setVarianceMoments(false);
                target.setAdaptiveSamplingTargets(undefined);
                await stage(samples, 'final', sequenceOffset);
            }
            if (this._filter) {
                options.onProgress?.({ stage: 'denoising', samples: result.samples, targetSamples: result.samples });
                this._status = 'denoising';
                this._maybeDenoise(true);
                await this._engine._awaitDevice(Promise.resolve(this._denoisePending));
                check();
            }
            this._status = 'finished';
            return result;
        }
        catch (error) {
            if (this._engine._deviceGeneration === deviceGeneration)
                this._status = 'error';
            throw error;
        }
        finally {
            if (target && !this._disposed && this._engine._deviceGeneration === deviceGeneration) {
                target.activate();
                target.setVarianceMoments(false);
                target.setAdaptiveSamplingTargets(undefined);
                target.setOfflineRenderOptions({ samplesPerBatch: 0, deferPostProcess: false, sampleSequenceOffset: 0 });
            }
            options.signal?.removeEventListener('abort', abortConverge);
            this._busy = false;
        }
    }
}
