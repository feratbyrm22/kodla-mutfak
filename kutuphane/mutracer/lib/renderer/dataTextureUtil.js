import { constants } from './textureData.js';
export function padArray(typedArray, length) {
    const newArray = new typedArray.constructor(length);
    newArray.set(typedArray);
    return newArray;
}
export function textureDimensionsFromArray(count) {
    const columnsLog = Math.round(Math.log2(Math.sqrt(count)));
    const columns = 2 ** columnsLog;
    const rows = Math.ceil(count / columns);
    return {
        columnsLog,
        columns,
        rows,
        size: rows * columns
    };
}
export function setDataTexture(texture, dataArray, channels) {
    const textureDim = textureDimensionsFromArray(dataArray.length / channels);
    texture.source = {
        data: padArray(dataArray, textureDim.size * channels),
        width: textureDim.columns,
        height: textureDim.rows
    };
    return textureDim;
}
export const commonLinearFloatProps = {
    wrapS: constants.CLAMP_TO_EDGE,
    wrapT: constants.CLAMP_TO_EDGE,
    // TODO HALF_FLOAT needs Uint16Array. Float32Array not work
    type: constants.FLOAT,
    minFilter: constants.LINEAR,
    magFilter: constants.LINEAR,
    flipY: false,
    useMipmap: false
};
export const commonNearestFloatProps = {
    wrapS: constants.CLAMP_TO_EDGE,
    wrapT: constants.CLAMP_TO_EDGE,
    minFilter: constants.NEAREST,
    magFilter: constants.NEAREST,
    type: constants.FLOAT,
    flipY: false,
    useMipmap: false
};
