/** Shared by resident targets so switching images cannot reset queued work. */
export class GPUTraceQueue {
    queue;
    pendingMs = 0;
    pending = new Set();
    constructor(queue) {
        this.queue = queue;
    }
    get hasPending() { return this.pending.size > 0; }
    available(budgetMs) {
        return Math.max(0, budgetMs - this.pendingMs);
    }
    whenAvailable() {
        const pending = this.pending.values().next().value;
        return pending ? pending.then(() => true) : Promise.resolve(false);
    }
    track(estimatedMs) {
        this.pendingMs += estimatedMs;
        // Fence each sample, rather than the entire batch: a later display tick can
        // replace completed samples while the tail of the previous batch still runs.
        const retire = () => {
            this.pendingMs = Math.max(0, this.pendingMs - estimatedMs);
            this.pending.delete(completion);
            // Subtracting estimates leaves rounding residue. An empty queue must
            // admit a sample as long as the budget, or nothing would wake it again.
            if (!this.pending.size)
                this.pendingMs = 0;
        };
        const completion = this.queue.onSubmittedWorkDone().then(retire, retire);
        this.pending.add(completion);
    }
}
