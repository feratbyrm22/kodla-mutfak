/** Integration point for external scene, camera and interaction sources. */
export default class Sync {
    engine;
    _active = false;
    _activeUntil = -Infinity;
    /** Binds this sync without modifying the engine. */
    constructor(engine) {
        this.engine = engine;
    }
    /** Whether this source expects further changes. Default false. */
    get active() { return this._active || performance.now() < this._activeUntil; }
    /** Marks an ongoing interaction. Default false. */
    setActive(active) { this._active = active; }
    /** Extends activity for the given milliseconds. */
    activateFor(ms) { this._activeUntil = Math.max(this._activeUntil, performance.now() + Math.max(0, ms)); }
    /** Releases external subscriptions. Base implementation clears activity. */
    dispose() { this._active = false; this._activeUntil = -Infinity; }
}
