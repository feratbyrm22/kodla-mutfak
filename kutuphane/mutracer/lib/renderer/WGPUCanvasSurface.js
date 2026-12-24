import { createCanvas } from '../util/canvas.js';
// A canvas returns the same context to every engine, and engine disposal defers
// releasing its surface until submitted GPU work finishes. Only the surface that
// configured the context last may unconfigure it, so a later engine on the same
// canvas keeps presenting.
const owners = new WeakMap();
/** One canvas surface; composing or exporting an image never reconfigures it. */
export class WGPUCanvasSurface {
    device;
    standardFormat;
    context;
    hdr = false;
    compatibleHDR;
    constructor(canvas, device, standardFormat) {
        this.device = device;
        this.standardFormat = standardFormat;
        this.context = canvas.getContext('webgpu');
        this.context.configure({ device, format: standardFormat, alphaMode: 'premultiplied' });
        owners.set(this.context, this);
    }
    get format() { return this.hdr ? 'rgba16float' : this.standardFormat; }
    get supportsHDR() {
        if (this.compatibleHDR !== undefined)
            return this.compatibleHDR;
        this.compatibleHDR = false;
        let probe = null;
        try {
            probe = createCanvas().getContext('webgpu');
            if (!probe)
                return false;
            probe.configure({ device: this.device, format: 'rgba16float', alphaMode: 'premultiplied', colorSpace: 'srgb', toneMapping: { mode: 'extended' } });
            const applied = probe.getConfiguration?.();
            this.compatibleHDR = applied?.format === 'rgba16float' && applied.toneMapping?.mode === 'extended';
        }
        catch {
            this.compatibleHDR = false;
        }
        finally {
            probe?.unconfigure?.();
        }
        return this.compatibleHDR;
    }
    configure(enabled) {
        const active = enabled && this.supportsHDR;
        if (active === this.hdr)
            return;
        this.hdr = active;
        this.context.configure(active
            ? { device: this.device, format: 'rgba16float', alphaMode: 'premultiplied', colorSpace: 'srgb', toneMapping: { mode: 'extended' } }
            : { device: this.device, format: this.standardFormat, alphaMode: 'premultiplied' });
    }
    dispose() {
        if (owners.get(this.context) !== this)
            return;
        owners.delete(this.context);
        this.context.unconfigure?.();
    }
}
