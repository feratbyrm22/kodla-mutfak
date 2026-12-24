import { packLightsData } from './lightsData.js';
export * from './lightsData.js';
export function packLightsToBuffer(lights, texturesIndices, selectionPmfs = [], selectionCdfs = [], iesProfileTexelOffsets = []) {
    return packLightsData(lights, texturesIndices, i => selectionPmfs[i], i => selectionCdfs[i], i => iesProfileTexelOffsets[i]);
}
