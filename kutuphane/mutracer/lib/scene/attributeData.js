export function indexStorage(array) {
    return array instanceof Uint32Array ? array : new Uint32Array(array);
}
export function attributeValue(array, index) {
    return array[index];
}
export function attributeLength(array) {
    return array.length;
}
