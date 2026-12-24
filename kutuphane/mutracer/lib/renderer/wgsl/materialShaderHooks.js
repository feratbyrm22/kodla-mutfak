/** Explicit call site, including post-transform normal sampling. */
export function materialCall(ma, si, hooks = {}, compact = false, precomputed = false) {
    const separator = compact ? ',' : ', ';
    const args = [ma, `${si}.materialIndex`, `${si}.uv`, `${si}.uv1`, `${si}.instanceIndex`, `${si}.vertexColor`];
    let source = hooks.graph ? `${si}.normal= ` : '';
    if (hooks.graph)
        args.push(si);
    source += `${precomputed && hooks.graph?.precomputed !== undefined ? 'getMaterialPrecomputed' : 'getMaterial'}(${args.join(separator)});`;
    if (hooks.materialXNormals)
        source += `\n${materialXNormalCall(si)}`;
    return source;
}
/** Integrator vertex query: the ray query, the shared graph site and the material
 * load. `query` is a WGSL condition; `bounce` is the sampling bounce the vertex's
 * NEE will use, so the site can evaluate the candidates' graph emission; `nee` must
 * hold wherever this vertex reaches NEE (it may also hold elsewhere). Without
 * shared evaluation this is the plain query and material call. */
export function materialQuery(query, intersect, ma, si, bounce, hooks = {}, nee = 'true') {
    if (hooks.graph?.precomputed === undefined)
        return `if(${query}){
${intersect}
${materialCall(ma, si, hooks)}
}`;
    return `let qp= ${query};
if(qp){ ${intersect} }
mx_vertex(qp, ${ma}, ${siPointer(si)}, ${bounce}, ${nee});${hooks.materialXNormals ? `
if(qp){ ${materialXNormalCall(si)} }` : ''}`;
}
const siPointer = (si) => si === '(*si)' ? 'si' : `&${si}`;
const materialXNormalCall = (si) => `materialx_normal(${siPointer(si)});`;
