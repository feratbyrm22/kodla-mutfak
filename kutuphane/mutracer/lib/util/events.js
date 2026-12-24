/** Internal typed event subscriptions. A failing listener does not block others. */
export class Events {
    listeners = new Map();
    on(name, listener) {
        let listeners = this.listeners.get(name);
        if (!listeners)
            this.listeners.set(name, listeners = new Set());
        listeners.add(listener);
        return () => { listeners.delete(listener); };
    }
    emit(name, event) {
        for (const listener of [...this.listeners.get(name) ?? []]) {
            try {
                listener(event);
            }
            catch (error) {
                console.error('Event listener failed.', error);
            }
        }
    }
    clear() { this.listeners.clear(); }
}
