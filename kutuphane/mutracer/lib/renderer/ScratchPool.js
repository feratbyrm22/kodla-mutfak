/** Engine-owned temporary passes. Logical sizes vary; allocated capacity only grows. */
export class ScratchPool {
    release;
    constructor(release = work => work()) {
        this.release = release;
    }
    resources = new Map();
    get(key, create) {
        let value = this.resources.get(key);
        if (!value) {
            value = create();
            value.reserveCapacity?.();
            this.resources.set(key, value);
        }
        return value;
    }
    getMemoryBytes() { return Array.from(this.resources.values()).reduce((sum, item) => sum + (item.getMemoryBytes?.() ?? 0), 0); }
    dispose() { const items = Array.from(this.resources.values()); this.resources.clear(); this.release(() => { for (const item of items)
        item.dispose(); }); }
}
