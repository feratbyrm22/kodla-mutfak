/** Worker transport or startup failure; retry the builder on the calling thread. */
export class BvhWorkerUnavailableError extends Error {
    constructor(message) {
        super(message);
        this.name = 'BvhWorkerUnavailableError';
    }
}
/** Explicit pool shutdown; callers must not retry cancelled builds. */
export class BvhWorkerDisposedError extends Error {
    constructor() {
        super('BVH worker pool was disposed.');
        this.name = 'BvhWorkerDisposedError';
    }
}
/** Conservative automatic limit; explicit counts are not capped by CPU count. */
export function resolveBvhWorkerCount(count) {
    if (count !== 'auto') {
        if (!Number.isSafeInteger(count) || count < 1) {
            throw new RangeError('bvhWorkerCount must be "auto" or a positive safe integer.');
        }
        return count;
    }
    const cores = typeof navigator === 'undefined' ? 2 : navigator.hardwareConcurrency;
    return Number.isFinite(cores) ? Math.max(1, Math.min(4, Math.floor(cores) - 1)) : 1;
}
/** Internal reusable client; transfer owned copies, keeping source arrays attached. */
export class BvhWorkerClient {
    worker;
    nextId = 0;
    pending = new Map();
    failed = false;
    constructor(worker) {
        this.worker = worker;
        worker.onmessage = ({ data }) => {
            const task = this.pending.get(data.id);
            if (!task)
                return;
            this.pending.delete(data.id);
            if ('error' in data)
                task.reject(new Error(data.error));
            else
                task.resolve(data.bvh);
        };
        worker.onerror = (event) => {
            event.preventDefault();
            this.fail(new BvhWorkerUnavailableError(event.message || 'BVH worker failed.'));
        };
        worker.onmessageerror = () => this.fail(new BvhWorkerUnavailableError('Unable to receive BVH worker result.'));
    }
    fail(error) {
        if (this.failed)
            return;
        this.failed = true;
        this.worker.onmessage = this.worker.onerror = this.worker.onmessageerror = null;
        this.worker.terminate();
        this.pending.forEach(task => task.reject(error));
        this.pending.clear();
    }
    dispose() {
        this.fail(new BvhWorkerDisposedError());
    }
    build(request) {
        if (this.failed)
            return Promise.reject(new BvhWorkerUnavailableError('BVH worker is unavailable.'));
        const id = this.nextId++;
        return new Promise((resolve, reject) => {
            this.pending.set(id, { resolve, reject });
            try {
                // Copy only each view's range: a GLTF accessor may reference a much
                // larger backing buffer. Transfer these owned copies, never the source.
                const position = { ...request.position, array: request.position.array.slice() };
                const indices = { ...request.indices, array: request.indices.array.slice() };
                const normal = request.normal && { ...request.normal, array: request.normal.array.slice() };
                const trianglesDisplacement = request.trianglesDisplacement?.slice();
                const transfers = [position.array.buffer, indices.array.buffer];
                if (normal)
                    transfers.push(normal.array.buffer);
                if (trianglesDisplacement)
                    transfers.push(trianglesDisplacement.buffer);
                this.worker.postMessage({ ...request, id, position, indices, normal, trianglesDisplacement }, transfers);
            }
            catch (error) {
                this.fail(new BvhWorkerUnavailableError(error instanceof Error ? error.message : String(error)));
            }
        });
    }
}
/** Lazy reusable pool: at most one cloned input is in flight per Worker. */
export class BvhWorkerPool {
    size;
    slots = [];
    queue = [];
    stopped;
    constructor(size) {
        this.size = size;
        resolveBvhWorkerCount(size);
    }
    build(request) {
        if (this.stopped)
            return Promise.reject(this.stopped);
        return new Promise((resolve, reject) => {
            this.queue.push({ request, resolve, reject });
            this.dispatch();
        });
    }
    stop(error) {
        this.stopped ??= error;
        for (const job of this.queue.splice(0))
            job.reject(this.stopped);
    }
    dispatch() {
        while (this.queue.length && !this.stopped) {
            let slot = this.slots.find(slot => !slot.busy);
            if (!slot) {
                if (this.slots.length >= this.size)
                    return;
                try {
                    slot = { client: new BvhWorkerClient(new Worker(new URL('./bvh.worker.js', import.meta.url), { type: 'module' })), busy: false };
                    this.slots.push(slot);
                }
                catch (error) {
                    this.stop(new BvhWorkerUnavailableError(error instanceof Error ? error.message : String(error)));
                    return;
                }
            }
            const job = this.queue.shift();
            const active = slot;
            active.busy = true;
            void active.client.build(job.request).then(job.resolve, error => {
                if (error instanceof BvhWorkerUnavailableError)
                    this.stop(error);
                job.reject(error);
            }).finally(() => {
                active.busy = false;
                this.dispatch();
            });
        }
    }
    dispose() {
        this.stop(new BvhWorkerDisposedError());
        for (const slot of this.slots)
            slot.client.dispose();
        this.slots = [];
    }
}
/** Supports nested workers too; startup/transport failures use the existing calling-thread fallback. */
export function canUseBvhWorker() {
    return typeof Worker !== 'undefined';
}
export async function buildBvhInWorker(geometry, displacementScale = 0, trianglesDisplacement, builder = 'builtin', layout = 'bvh2', spatialSplits = false, pool) {
    const activePool = pool ?? new BvhWorkerPool(1);
    try {
        return await activePool.build({
            position: geometry.position,
            normal: trianglesDisplacement ? geometry.normal : undefined,
            indices: geometry.indices,
            dynamic: geometry.dynamic,
            builder, layout, displacementScale, trianglesDisplacement, spatialSplits
        });
    }
    finally {
        if (!pool)
            activePool.dispose();
    }
}
