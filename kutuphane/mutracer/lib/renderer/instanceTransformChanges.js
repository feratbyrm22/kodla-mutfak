import { matrixStorage } from '../math/storage.js';
const changes = new WeakMap();
/** Diff the notified snapshot, preserving the existing whole-array commit contract. */
export function recordInstanceTransformChanges(mesh, before, after, from, to) {
    if (!before || before.length !== after.length || from === undefined) {
        changes.delete(mesh);
        return;
    }
    const ranges = [];
    for (let i = 0; i < after.length; i += 16) {
        let different = false;
        for (let j = i; j < Math.min(i + 16, after.length); j++) {
            if (!Object.is(before[j], after[j])) {
                different = true;
                break;
            }
        }
        if (!different)
            continue;
        const start = i / 16, last = ranges[ranges.length - 1];
        if (last?.end === start)
            last.end++;
        else
            ranges.push({ start, end: start + 1 });
    }
    const history = changes.get(mesh) ?? [];
    // Version can reset on replacement; incomplete history falls back to all slots.
    if (history.length && history[history.length - 1].to !== from)
        history.length = 0;
    history.push({ from, to, ranges });
    if (history.length > 16)
        history.shift();
    changes.set(mesh, history);
}
const snapshots = new WeakMap();
export function rememberInstanceTransforms(instances, bindings) {
    const state = new Map();
    for (const { mesh } of bindings) {
        const batch = mesh.instanceData;
        if (batch)
            state.set(mesh, { version: batch.transformsVersion, storage: batch.transforms, parent: matrixStorage(mesh.transform).slice() });
    }
    snapshots.set(instances, state);
}
/** Geometry edits affect bounds of every shared instance, including unmoved ones. */
export function invalidateInstanceTransformRanges(instances) { snapshots.delete(instances); }
/** An empty dirty set cannot skip reselecting previously excluded instances. */
export function canSkipInstanceRefit(instances, bindings) {
    return !Array.isArray(instances) && instances.bindingSlots.length === bindings.length &&
        instances.bindingSlots.every((slots, i) => slots.length === (bindings[i].mesh.instanceData?.count ?? 1));
}
/** Undefined requests the conservative whole-batch path. */
export function changedInstanceTransformRanges(instances, mesh) {
    const batch = mesh.instanceData, previous = snapshots.get(instances)?.get(mesh);
    if (!batch || !previous || previous.storage !== batch.transforms || previous.version === batch.transformsVersion)
        return;
    const parent = matrixStorage(mesh.transform);
    for (let i = 0; i < 16; i++)
        if (!Object.is(previous.parent[i], parent[i]))
            return;
    const history = changes.get(mesh);
    let version = previous.version;
    const ranges = [];
    for (const entry of history ?? []) {
        if (entry.from !== version)
            continue;
        for (const range of entry.ranges)
            ranges.push(range);
        version = entry.to;
    }
    return version === batch.transformsVersion ? ranges : undefined;
}
