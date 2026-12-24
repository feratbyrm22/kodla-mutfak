const both = ['webgpu', 'webgl'];
export const displaySchema = {
    toneMapping: { key: 'toneMapping', default: 'agx', kind: 'display', backends: both, group: 'toneMapping', parameter: 'toneMapping' },
    toneMappingExposure: { key: 'toneMappingExposure', default: 1, kind: 'display', backends: both, group: 'toneMapping', parameter: 'exposure' },
    contrast: { key: 'contrast', default: 1, kind: 'display', backends: both, group: 'toneMapping', parameter: 'contrast' },
    saturation: { key: 'saturation', default: 1, kind: 'display', backends: both, group: 'toneMapping', parameter: 'saturation' },
    temperature: { key: 'temperature', default: 0, kind: 'display', backends: both, group: 'toneMapping', parameter: 'temperature' },
    tint: { key: 'tint', default: 0, kind: 'display', backends: both, group: 'toneMapping', parameter: 'tint' },
    vignette: { key: 'vignette', default: 0, kind: 'display', backends: both, group: 'toneMapping', parameter: 'vignette' },
    bloomIntensity: { key: 'bloomIntensity', default: 0, kind: 'display', backends: both, group: 'bloom', parameter: 'intensity' },
    bloomThreshold: { key: 'bloomThreshold', default: 1, kind: 'display', backends: both, group: 'bloom', parameter: 'threshold' },
    bloomRadius: { key: 'bloomRadius', default: .6, kind: 'display', backends: both, group: 'bloom', parameter: 'radius' },
    hdrOutputEnabled: { key: 'hdrOutputEnabled', default: false, kind: 'display', backends: ['webgpu'], group: 'hdr', parameter: 'enabled' },
    aovDepthRange: { key: 'aovDepthRange', default: [0, 10], kind: 'display', backends: both, group: 'aov', parameter: 'depthRange' },
    aovPositionScale: { key: 'aovPositionScale', default: 1, kind: 'display', backends: both, group: 'aov', parameter: 'positionScale' },
    aovMotionScale: { key: 'aovMotionScale', default: 16, kind: 'display', backends: both, group: 'aov', parameter: 'motionScale' },
    aovIdComponent: { key: 'aovIdComponent', default: 'object', kind: 'display', backends: both, group: 'aov', parameter: 'idComponent' },
    channel: { key: 'channel', default: 'final', kind: 'display', backends: both, group: 'channel', parameter: 'channel' },
    shadowCatcherColor: { key: 'shadowCatcherColor', default: [0, 0, 0], kind: 'display', backends: both, group: 'catcher', parameter: 'color' },
    shadowCatcherAlpha: { key: 'shadowCatcherAlpha', default: 1, kind: 'display', backends: both, group: 'catcher', parameter: 'alpha' },
};
const fields = Object.values(displaySchema);
export function displaySettingsKey(display) { return JSON.stringify(fields.map(field => display[field.key])); }
const filterFields = fields.filter(field => field.group !== 'channel' && field.group !== 'aov');
export function displayFilterSettingsKey(display) { return JSON.stringify(filterFields.map(field => display[field.key])); }
export function applyDisplaySettings(display, target) {
    const groups = new Map();
    for (const field of fields) {
        let values = groups.get(field.group);
        if (!values)
            groups.set(field.group, values = {});
        values[field.parameter] = display[field.key];
    }
    target.setToneMappingParams(groups.get('toneMapping'));
    target.setBloomParams(groups.get('bloom'));
    target.setHDROutputEnabled?.(groups.get('hdr').enabled);
    target.setOutput(groups.get('channel').channel);
    target.setAovDisplayOptions?.(groups.get('aov'));
    target.setShadowCatcherParams(groups.get('catcher').color, groups.get('catcher').alpha);
}
