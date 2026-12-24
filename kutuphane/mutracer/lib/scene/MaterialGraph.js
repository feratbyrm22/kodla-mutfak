import { normalizeGraph } from '../renderer/materialGraph/normalize.js';
import { terminalAliases } from '../renderer/materialGraph/nodes.js';
import { serializeMaterialGraph, deserializeMaterialGraph } from './materialGraphJSON.js';
function copyNode(node) {
    const inputs = Object.fromEntries(Object.entries(node.inputs ?? {}).map(([key, input]) => [key, Object.freeze({
            ...input, value: Array.isArray(input.value) ? Object.freeze([...input.value]) : input.value,
            connection: input.connection && Object.freeze({ ...input.connection })
        })]));
    return Object.freeze({ ...node, inputs: Object.freeze(inputs) });
}
/**
 * Editable MaterialX 1.39 surface graph. Attach to OpenPBRMaterial.graph and call
 * engine.update() after edits. Parameter edits reuse a compatible installed graph
 * or texture-slot plan. While new structures compile, the last successful result
 * remains visible (initially material constants/maps).
 */
export default class MaterialGraph {
    _nodes;
    _terminal;
    _revision = 0;
    /** Creates an empty graph by default. */
    constructor(options = {}) {
        this._nodes = Object.freeze((options.nodes ?? []).map(copyNode));
        this._terminal = Object.freeze(Object.fromEntries(Object.entries(options.terminal ?? {}).map(([key, value]) => [key, Object.freeze({ ...value })])));
    }
    /** Immutable authored nodes. Default empty. Use setNode/setInput to edit. */
    get nodes() { return this._nodes; }
    /** Immutable OpenPBR terminal connections. Default empty. */
    get terminal() { return this._terminal; }
    /** Monotonic authored edit counter, initially zero; independent of engine compilation revisions. Every successful edit call advances it once, including no-ops. */
    get revision() { return this._revision; }
    /** Adds a new node at the end or replaces an existing ID in place; advances revision. */
    setNode(node) {
        const nodes = [...this._nodes], index = nodes.findIndex(item => item.id === node.id);
        if (index < 0)
            nodes.push(copyNode(node));
        else
            nodes[index] = copyNode(node);
        this._nodes = Object.freeze(nodes);
        this._revision++;
        return this;
    }
    /** Removes a node. Dangling connections produce diagnostics on the next update. */
    removeNode(id) { this._nodes = Object.freeze(this._nodes.filter(node => node.id !== id)); this._revision++; return this; }
    /** Replaces one input. An omitted/undefined input removes the authored value or connection and restores the node default. Throws for an unknown node ID. */
    setInput(id, port, input) {
        const node = this._nodes.find(item => item.id === id);
        if (!node)
            throw new Error(`MaterialGraph: unknown node ${id}`);
        const inputs = { ...node.inputs };
        if (input)
            inputs[port] = input;
        else
            delete inputs[port];
        return this.setNode({ ...node, inputs });
    }
    /** Replaces the OpenPBR terminal connections and advances revision. */
    setTerminal(terminal) {
        this._terminal = Object.freeze(Object.fromEntries(Object.entries(terminal).map(([key, value]) => [key, Object.freeze({ ...value })])));
        this._revision++;
        return this;
    }
    /** Sets or removes one OpenPBR terminal and advances revision. Aliases replace the same canonical input. Default undefined removes the connection. */
    setTerminalInput(name, connection) {
        const canonical = terminalAliases[name] ?? name;
        const terminal = Object.fromEntries(Object.entries(this._terminal).filter(([key]) => (terminalAliases[key] ?? key) !== canonical));
        if (connection)
            terminal[canonical] = connection;
        return this.setTerminal(terminal);
    }
    /** Checks structure, types and terminals of every node synchronously, without changing revision.
     * The engine ignores nodes not reachable from the terminal, so it may accept a graph this
     * reports. An empty result does not guarantee engine acceptance: material context, backend,
     * capabilities and shader compilation are checked by engine.update(). */
    validate() { return normalizeGraph(this, undefined, { unused: true }).diagnostics; }
    toJSON(options = {}) {
        return serializeMaterialGraph(this, typeof options === 'string' ? {} : options);
    }
    /** Loads version 1 authored JSON with revision zero. Default no texture resolver.
     * Throws for malformed data, unknown versions or unresolved textures. Semantic errors
     * remain available through validate(); no network or texture loading is performed. */
    static fromJSON(json, options = {}) {
        return new MaterialGraph(deserializeMaterialGraph(json, options));
    }
}
