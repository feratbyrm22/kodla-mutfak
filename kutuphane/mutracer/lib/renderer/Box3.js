export class Box3 {
    min;
    max;
    constructor() {
        this.min = new Float64Array([Infinity, Infinity, Infinity]);
        this.max = new Float64Array([-Infinity, -Infinity, -Infinity]);
    }
}
