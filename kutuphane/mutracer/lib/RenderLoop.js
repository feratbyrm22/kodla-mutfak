import { scheduleFrame } from './util/frame.js';
import Render from './Render.js';
import { Events } from './util/events.js';
import { aovChannel, updateProgressiveState, loopImageState } from './renderer/progressiveScheduler.js';
const MAX_INFERENCE_HOLD_MS = 5000;
/** Built-in interactive policy implemented entirely through the first-layer API. */
export default class RenderLoop {
    engine;
    preview;
    final;
    display;
    /** Selection policy. Default changing ? preview : final; absent previews select final. */
    select = ({ changing }) => changing ? 'preview' : 'final';
    /** Heuristic idle delay. Default 150 ms. */ idleMs;
    /** Defer engine commits while preview inference is pending. Default false. */ coalesceSceneUpdates;
    _changing = false;
    _status = 'preparing';
    _events = new Events();
    _syncs = new Set();
    _owned = new Set();
    _policy = { previousChanged: false, lastContinuousChange: -Infinity, changing: false };
    _running = false;
    _busy = false;
    _disposed = false;
    _cancelScheduled;
    _refillController;
    _cancelRefillFrame;
    _warnedTick = false;
    /** Render whose next presentation is waiting for a complete preview frame. */
    _previewFrameOwner;
    _presented;
    _inferenceHoldStart;
    _lastError;
    _finishedImage;
    _motion;
    _unsubscribe;
    constructor(engine, options = {}) {
        this.engine = engine;
        // Validate foreign objects before allocating owned resources.
        const syncs = options.sync ? (Array.isArray(options.sync) ? options.sync : [options.sync]) : [];
        for (const sync of syncs)
            this._checkEngine(sync.engine);
        for (const render of [options.preview, options.final])
            if (render instanceof Render)
                this._checkEngine(render.engine);
        this.display = options.display ?? engine.display;
        this.idleMs = options.idleMs ?? 150;
        this.coalesceSceneUpdates = options.coalesceSceneUpdates ?? false;
        try {
            if (options.preview !== false)
                this.preview = this._render(options.preview, {
                    resolutionScale: .5, timeBudgetMs: 80, adaptiveResolution: { targetFrameMs: 80, minScale: .125 },
                    bounces: 2, bevel: false, dispersionWavelengths: 1, directLightCandidates: 2,
                });
            this.final = this._render(options.final, { fallback: this.preview ?? null });
        }
        catch (error) {
            for (const render of this._owned)
                render.dispose();
            throw error;
        }
        for (const sync of syncs)
            this.addSync(sync);
        this._unsubscribe = this.final.on('sample', event => this._events.emit('sample', { ...event, preview: false }));
        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', this._visibility);
            for (const event of this._inputEvents)
                document.addEventListener(event, this._input, { capture: true, passive: true });
        }
    }
    _render(value, defaults) {
        if (value instanceof Render)
            return value;
        const settings = { ...defaults, ...value };
        if (value && 'width' in value) {
            if (!('resolutionScale' in value))
                delete settings.resolutionScale;
            if (!('adaptiveResolution' in value))
                delete settings.adaptiveResolution;
        }
        const render = new Render(this.engine, settings);
        this._owned.add(render);
        return render;
    }
    _checkEngine(engine) { if (engine !== this.engine)
        throw new Error('RenderLoop renders and syncs must belong to the same engine.'); }
    _assertAlive() { if (this._disposed)
        throw new Error('RenderLoop is disposed.'); }
    /** Whether an explicit integration or consecutive edits indicate motion. Default false. */ get changing() { return this._changing; }
    /** Complete final beauty samples; preview and AOV-only sampling are excluded. Default 0. */ get samples() { return this.status === 'previewing' ? 0 : this.final.samples; }
    /** Current presented/execution state. Default preparing. */ get status() { return this._status; }
    /** Exception thrown by the latest tick, such as from a sync or scene update; status is error while set. Default undefined. */ get lastError() { return this._lastError; }
    /** Subscribes to status transitions or complete final samples; returns unsubscribe. */
    on(event, listener) { return this._events.on(event, listener); }
    /** Adds an integration on this engine. Duplicate registrations are ignored. */
    addSync(sync) { this._assertAlive(); this._checkEngine(sync.engine); this._syncs.add(sync); }
    /** Removes an integration without disposing it. */ removeSync(sync) { this._syncs.delete(sync); }
    _setStatus(status) {
        if (status !== this._status) {
            const previous = this._status;
            this._status = status;
            this._events.emit('status', { status, previous });
        }
        return status;
    }
    _present(render) {
        const shown = this.display.present(render);
        if (shown)
            this._presented = shown;
        return shown;
    }
    /** Executes one manual tick. Calls during start are ignored with one warning. */
    tick() {
        this._assertAlive();
        if (this._running) {
            if (!this._warnedTick) {
                this._warnedTick = true;
                console.warn('RenderLoop.tick() is ignored while start() is active.');
            }
            return this.status;
        }
        return this._tick();
    }
    // Anything thrown here would otherwise repeat every frame while status keeps
    // reporting the last healthy state.
    _tick() {
        try {
            const status = this._runTick();
            this._lastError = undefined;
            return status;
        }
        catch (value) {
            const error = value instanceof Error ? value : new Error(String(value));
            if (error.message !== this._lastError?.message)
                console.error(`RenderLoop tick failed: ${error.message}`, error);
            this._lastError = error;
            this._cancelRefill();
            this._previewFrameOwner = undefined;
            return this._setStatus('error');
        }
    }
    _runTick() {
        this._cancelRefill();
        const controller = this._refillController = new AbortController();
        if (this._busy || (typeof document !== 'undefined' && document.hidden))
            return this.status;
        for (const sync of this._syncs)
            sync.update();
        const aov = aovChannel(this.display.channel);
        const refine = (render) => render.refine(aov, {
            batchSamples: render.batchSamples && !this.changing && render !== this.preview,
            targetBatchTimeMs: 4,
        });
        const samples = (render) => aov ? render.aovSamplesRendered : render.samples;
        const owner = this._previewFrameOwner;
        const pendingPreview = !!owner && (owner === this.preview || !owner._completeFor(this.display.channel));
        const tracingPreview = pendingPreview && this.preview?.status === 'converging' && samples(this.preview) === 0;
        const holdingInference = !aov && this.coalesceSceneUpdates && pendingPreview && !!this.preview?.denoising;
        if (!holdingInference)
            this._inferenceHoldStart = undefined;
        else
            this._inferenceHoldStart ??= performance.now();
        // Only a commit can cancel inference, so a stalled filter must not hold it forever.
        const holding = tracingPreview || (holdingInference && performance.now() - this._inferenceHoldStart < MAX_INFERENCE_HOLD_MS);
        // Inference belongs to a presentation, not merely to a background render.
        // A fallback result must never replace an already available final image.
        if (pendingPreview && !holding && this.preview)
            this._present(this.preview);
        if (!holding)
            this._previewFrameOwner = undefined;
        const changed = holding ? false : this.engine.update();
        const active = [...this._syncs].some(sync => sync.active);
        this._policy = updateProgressiveState(this._policy, changed, active, performance.now(), this.idleMs);
        this._changing = this._policy.changing;
        const selected = this.select({ changing: this.changing });
        if (holding && this.preview) {
            // Finish this image against its committed camera while syncs collect the
            // latest input. Restarting its first tile on every edit starves presentation.
            if (tracingPreview) {
                const status = refine(this.preview);
                if (status === 'error') {
                    this._previewFrameOwner = undefined;
                    return this._setStatus('error');
                }
                if ((!this.coalesceSceneUpdates || !this.preview.denoising) && this._present(this.preview))
                    this._previewFrameOwner = undefined;
            }
            return this._setStatus('previewing');
        }
        const current = selected === 'preview' && this.preview ? this.preview : this.final;
        const idle = !changed && !this.changing;
        if (aov !== 'motion')
            this._motion = undefined;
        else if (this._motion?.render !== current) {
            // Targets have independent histories. Prime every target switch, even
            // when a final small camera edit coincides with leaving preview.
            this._motion = { render: current, phase: this._motion ? 'priming' : 'moving' };
        }
        else if ((!idle && this._motion.phase !== 'priming') || (!current._completeFor('motion') && this._motion.phase === 'settled')) {
            this._motion.phase = 'moving';
        }
        const motion = this._motion;
        const imageState = loopImageState(this.final, this.display);
        if (idle && current === this.final && this.status === 'finished' && this.final.status === 'finished' && imageState === this._finishedImage && (!motion || motion.phase === 'settled'))
            return this.status;
        // Invalidate a completed filter before refinement when display settings changed.
        if (this.status === 'finished' && imageState !== this._finishedImage && this.final.samples > 0)
            this._present(this.final);
        // Motion describes successive images. One unchanged image retires the last
        // displacement; afterwards leave the finished target idle as usual.
        if (motion?.phase === 'moving' && idle && current._completeFor('motion')) {
            current._restartAovs();
            motion.phase = 'settling';
        }
        const refill = !aov && idle && current === this.final;
        let status;
        if (refill) {
            // Keep the loop's short synchronous budget; the public helper uses an
            // ordinary refine(). Selection/activity are application policy, revoked
            // through the same signal as input, stop and the next display frame.
            void current._refineUntil(performance.now() + 1000 / 60, controller.signal, { batchSamples: current.batchSamples, targetBatchTimeMs: 4 }, () => {
                if ([...this._syncs].some(sync => sync.active) || this.select({ changing: false }) !== 'final')
                    controller.abort();
            }).then(() => {
                if (!controller.signal.aborted && current.status === 'error')
                    this._setStatus('error');
            });
            status = current.status;
        }
        else
            status = refine(current);
        if (motion?.phase === 'priming' && status === 'finished') {
            current._restartAovs();
            motion.phase = 'settling';
            status = refine(current);
        }
        if (motion?.phase === 'settling' && status === 'finished')
            motion.phase = 'settled';
        // Keep the canvas on the last completed image while filtering the next
        // preview; presenting its raw sample here would overwrite the denoise above.
        const waitingForPreview = !!this.preview && ((current === this.preview && status === 'converging' && samples(current) === 0) || (!aov && this.coalesceSceneUpdates && this.preview.denoising)) &&
            (current === this.preview || (!current._completeFor(this.display.channel) && current.fallback === this.preview));
        if (waitingForPreview)
            this._previewFrameOwner = current;
        else
            this._present(current);
        // Execution may already be tracing final tiles while the canvas still shows
        // preview. Only a successful presentation transfers ownership of the image.
        const previewing = waitingForPreview || (!aov && current === this.preview && current.denoising) || (!!this.preview && this._presented === this.preview);
        const next = status === 'error' ? 'error' : previewing ? 'previewing' : status;
        this._finishedImage = next === 'finished' ? loopImageState(this.final, this.display) : undefined;
        if (refill && !previewing && !controller.signal.aborted && current._refilling) {
            // Manual tick grants work only until the next display frame.
            this._cancelRefillFrame = scheduleFrame(() => this._cancelRefill());
        }
        else
            controller.abort();
        return this._setStatus(next);
    }
    _cancelRefill() {
        this._refillController?.abort();
        this._refillController = undefined;
        this._cancelRefillFrame?.();
        this._cancelRefillFrame = undefined;
    }
    _schedule() {
        if (!this._running || this._busy || this._cancelScheduled !== undefined || (typeof document !== 'undefined' && document.hidden))
            return;
        this._cancelScheduled = scheduleFrame(() => { this._cancelScheduled = undefined; try {
            this._tick();
        }
        finally {
            this._schedule();
        } });
    }
    // Input may finish before the next sync update (for example a quick drag).
    // Revoke the old frame's lease at dispatch, before a GPU fence can refill it.
    _inputEvents = ['pointerdown', 'pointermove', 'pointerup', 'wheel', 'keydown', 'input', 'change'];
    _input = () => { this._cancelRefill(); };
    _visibility = () => {
        if (document.hidden) {
            this._cancelFrame();
            this._cancelRefill();
        }
        else
            this._schedule();
    };
    _cancelFrame() { this._cancelScheduled?.(); this._cancelScheduled = undefined; }
    /** Starts an idempotent loop; uses a 16 ms timer without rAF. Hidden pages pause automatically. */ start() { this._assertAlive(); this._running = true; this._schedule(); }
    /** Stops scheduling without discarding accumulated images. */ stop() { this._running = false; this._cancelFrame(); this._cancelRefill(); }
    /** Pauses ticks, converges final, presents it, and resumes a previously running loop. */
    async converge(options) {
        this._assertAlive();
        if (this._busy)
            throw new Error('RenderLoop convergence is already running.');
        this._busy = true;
        this._previewFrameOwner = undefined;
        this._cancelFrame();
        this._cancelRefill();
        try {
            for (const sync of this._syncs)
                sync.update();
            this.engine.update();
            this._setStatus('preparing');
            const result = await this.final.converge({ ...options, onProgress: progress => {
                    this._setStatus(progress.stage === 'denoising' ? 'denoising' : this.final.status);
                    options.onProgress?.(progress);
                } });
            this._present(this.final);
            this._setStatus('finished');
            return result;
        }
        catch (error) {
            this._setStatus('error');
            throw error;
        }
        finally {
            this._busy = false;
            this._schedule();
        }
    }
    /** Stops the loop and releases renders it created. Supplied renders/syncs remain owned by the caller. */
    dispose() {
        if (this._disposed)
            return;
        this.stop();
        this._disposed = true;
        this._unsubscribe();
        this._events.clear();
        this._syncs.clear();
        if (typeof document !== 'undefined') {
            document.removeEventListener('visibilitychange', this._visibility);
            for (const event of this._inputEvents)
                document.removeEventListener(event, this._input, true);
        }
        for (const render of this._owned)
            render.dispose();
        this._owned.clear();
    }
}
