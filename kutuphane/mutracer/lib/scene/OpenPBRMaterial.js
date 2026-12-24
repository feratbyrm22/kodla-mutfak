import MaterialState from './MaterialState.js';
import { getMaterialHashKey as baseMaterialHashKey } from './openPbrSchema.js';
export { materialAlphaModeConstants, resolveMaterialAlphaMode } from './MaterialState.js';
export { materialKeys, materialTextureKeys, materialGeometryKeys, materialParamKeys, resetMaterialTextureId } from './openPbrSchema.js';
const graphMaterialIds = new WeakMap();
let nextGraphMaterialId = 0;
/** @internal Browser graph materials must not deduplicate their independent parameter slots. */
export function getMaterialHashKey(material) {
    const graph = material.graph;
    const key = baseMaterialHashKey(material);
    if (!graph)
        return key;
    let id = graphMaterialIds.get(material);
    if (id === undefined) {
        id = ++nextGraphMaterialId;
        graphMaterialIds.set(material, id);
    }
    return `${key}_graph${id}@${graph.revision}`;
}
const graphs = new WeakMap();
/**
 * OpenPBR 1.1 surface material.
 *
 * Property names are camelCase OpenPBR inputs plus documented compatibility names
 * (https://academysoftwarefoundation.github.io/OpenPBR/). Colors are linear
 * RGB. Length-valued inputs (`transmissionDepth`, `subsurfaceRadius`) use
 * scene units; `thinFilmThickness` is in micrometres as in OpenPBR.
 *
 * ```ts
 * const gold = new OpenPBRMaterial({
 *   baseColor: [1.0, 0.78, 0.34], baseMetalness: 1, specularRoughness: 0.2
 * });
 * ```
 *
 * Edit parameters in place; the next `engine.update()` detects the changes.
 */
export default class OpenPBRMaterial extends MaterialState {
    /** Creates a material. Omitted properties use their documented defaults. */
    constructor(params = {}) { super(params); this.graph = params.graph; }
    /** Optional MaterialX surface graph. Default undefined retains the constant material path. */
    get graph() { return graphs.get(this); }
    set graph(value) { if (value)
        graphs.set(this, value);
    else
        graphs.delete(this); }
}
