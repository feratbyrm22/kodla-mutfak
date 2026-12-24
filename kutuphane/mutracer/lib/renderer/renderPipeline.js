/** Shared scene ownership; every image operation explicitly selects its target. */
export function makeRenderPipeline(scene, create, webgl = false, scratch) {
    const targets = new Set();
    const settings = new Map();
    let latest;
    let background;
    return {
        getSharedMemoryBytes: () => scratch?.getMemoryBytes() ?? 0,
        createTarget(label) {
            const backend = create();
            const target = {
                ...backend,
                get presentationComplete() { return backend.presentationComplete; },
                get presentationDenoised() { return backend.presentationDenoised; },
                label,
                configure(options) { settings.set(target, { ...options }); backend.configure(options); },
                activate() {
                    latest = target;
                    if (webgl)
                        scene.setBounce(Math.max(1, ...Array.from(settings.values(), s => s.bounces)));
                    backend.activate();
                }
            };
            target.synchronizeBackground(background);
            targets.add(target);
            return target;
        },
        releaseTarget(target) { if (targets.delete(target)) {
            settings.delete(target);
            target.dispose();
        } },
        setMeshes: (meshes, update) => scene.setMeshes(meshes, update),
        setLights: lights => scene.setLights(lights),
        setBackground(value) {
            background = value;
            scene.setBackground(value);
            for (const target of targets)
                target.synchronizeBackground(value);
        },
        setTextureAtlasBudget: bytes => scene.setTextureAtlasBudget(bytes),
        async readDepthSamples(camera, area) { scene.setCamera(camera); return scene.readDepthSamples(area, camera.aspect); },
        async pickSurface(camera, x, y) { scene.setCamera(camera); return scene.pickSurface?.(x, y, camera.aspect); },
        getDiagnostics() {
            return { ...scene.getDiagnostics(), ...latest?.getDiagnostics(), targets: Array.from(targets, t => ({ label: t.label, ...t.getMemory() })) };
        },
        dispose() { for (const target of targets)
            target.dispose(); targets.clear(); settings.clear(); scene.dispose(); scratch?.dispose(); }
    };
}
