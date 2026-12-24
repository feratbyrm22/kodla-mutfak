import { createMaterialBufferData } from '../materialParams.js';
import { packMaterialBuffer } from '../materialLayout.js';
import { MATERIAL_TEXTURE_SLOTS } from '../materialTextureSlots.js';
import { SlotTextures } from './slotTextures.js';
import { flattenGraphUnchecked } from './flatten.js';
import { graphContextDiagnostics } from './context.js';
import { graphTerminals } from './ir.js';
import { terminalTypes } from './nodes.js';
import { DEFAULT_GRAPH_COMPILE_MODEL, DEFAULT_GRAPH_TIER_BUDGET, interpreterCompileMs, planGraphTiers } from './planner.js';
import { GRAPH_COMPILE_COEFFICIENTS, GRAPH_FREE_MS_PER_KB, GraphCompileCalibration, GraphUpgradeVerifier, graphCompileReferenceMs, graphCompilerBackend, graphUpgradeGain, graphUpgradeGate } from './tierPolicy.js';
import { materialGraphConstants } from './features.js';
import { generateGraphIR } from './generate.js';
import { graphMathShaderIR } from './specialize.js';
import { graphInterpreterHelpers, graphInterpreterShader, graphProgramFamilies, GraphOp, buildGraphProgram, lowerBrowserGeometryOperands, graphTerminalMask, GRAPH_INSTRUCTION_FLOATS } from './interpreter.js';
import Texture from '../../scene/Texture.js';
import { normalizeGraph } from './normalize.js';
import { generateGraph } from './codegen.js';
import { MATERIAL_FLOAT_COUNT, materialLayoutFields } from '../materialLayoutSchema.js';
const alphaModeOffset = materialLayoutFields().find(field => field.name === 'alphaMode').offset / 4;
const emissionOffset = materialLayoutFields().find(field => field.name === 'emission').offset / 4;
const padding = materialLayoutFields().find(field => field.name === '_padding1').offset / 4;
// Interpreter records: a header vec4 and three operand vec4 rows (the first four rows of a material record).
const programRows = ['color', 'roughness', 'metallic', 'emission'].map(name => materialLayoutFields().find(field => field.name === name).offset / 4);
export const DEFAULT_GRAPH_TIER_POLICY = { debounceMs: 2000, margin: 1.5, maxHorizonMs: 60000, finalBudgetFactor: 3, finalBudgetRangeMs: [1000, 10000],
    correctMs: 1000, capKB: 120, capBackoff: 0.7, minCapKB: 16, interpreterGain: 0.2, minVerifiedGain: 0.03, verifySamples: 8, maxUpgradeCompileMs: 10000, prefetch: true };
let planner = { tier: 'auto', salt: 0, model: DEFAULT_GRAPH_COMPILE_MODEL, modelOverride: false, interim: true, policy: DEFAULT_GRAPH_TIER_POLICY };
/** Internal planner overrides for measurement; omitted fields reset to their defaults. */
export function setMaterialGraphPlanner(options = {}) {
    planner = { tier: options.tier ?? 'auto', salt: options.salt ?? 0, model: options.model ?? DEFAULT_GRAPH_COMPILE_MODEL, modelOverride: !!options.model,
        budget: options.budget, interim: options.interim ?? true, policy: { ...DEFAULT_GRAPH_TIER_POLICY, ...options.policy }, compileSpeed: options.compileSpeed, compileBackend: options.compileBackend,
        onInstall: options.onInstall, onUpgrade: options.onUpgrade, onCompile: options.onCompile };
}
let policyFrozen = false;
/** Measurement only: stops upgrade decisions (and verification switches) without replanning. */
export function freezeMaterialGraphPolicy(frozen) { policyFrozen = frozen; }
/** Categories that pull shared helper libraries into specialized code. */
const graphHelperCategories = {
    noise: ['noise2d', 'noise3d', 'fractal3d', 'cellnoise2d', 'cellnoise3d', 'worleynoise2d', 'worleynoise3d'],
    hsv: ['rgbtohsv', 'hsvtorgb', 'hsvadjust'], rotate3d: ['rotate3d']
};
/** Terminals that change neither pipeline constants nor shared hooks: an editing
 * interpreter carries all of them, so a graph connecting another one needs no compile. */
const PLAIN_TERMINALS = ['baseWeight', 'baseColor', 'baseDiffuseRoughness', 'specularWeight', 'specularColor', 'specularRoughness', 'specularIor',
    'transmissionColor', 'fuzzColor', 'fuzzRoughness', 'coatRoughness', 'coatIor', 'coatDarkening', 'thinFilmThickness', 'thinFilmIor'];
const ALL_FAMILIES = new Set(Object.values(GraphOp).filter((v) => typeof v === 'number' && v !== GraphOp.Store));
export const GRAPH_INTERPRETER_KEY = 'mx-interpreter-1';
/** Plans without a tier split (older snapshots, tests) are fully specialized. */
export const graphShaderKey = (plan) => plan.shaderKey ?? plan.key;
const empty = () => ({ key: '', shaderKey: '', graphs: [], structures: [], specialized: [], programs: new Map(), interpreterTerminals: [] });
/** Graph data is staged independently of uniforms used by the installed pipeline.
 * The existing backend pipeline caches own compilation/scheduling; this class only
 * snapshots graph parameters and guards installation by revision. */
export class MaterialGraphState {
    capabilities = 'atlas';
    /** Browser transport opts out until graph emission is available at emission points. */
    emissionSampling = true;
    slotTextures = new SlotTextures();
    hasSlotHistory = false;
    active = empty();
    requested = empty();
    revision = 0;
    installedRevision = 0;
    generation = 0;
    compilation;
    status = 'idle';
    diagnostics = [];
    readyAt = 0;
    compileFailed = false;
    constantFallback = new Set();
    sourceRevisions = [];
    materials = [];
    programCache = new Map();
    /** Relative hit weight per material (world-space surface area), read when a new
     * structure set is planned. Default (or an all-zero result) weighs materials equally. */
    usage;
    /** Backends with the WGSL interpreter (WebGPU) enable tier planning; otherwise
     * every structure is specialized. Default false. */
    interpreterAvailable = false;
    /** Compile speed of this device; shared by the passes of one device. Default: a
     * calibration with this platform's prior. */
    calibration = new GraphCompileCalibration(graphCompilerBackend());
    /** Tier decisions stay fixed for a structure set, so usage changes (transforms,
     * visibility) never recompile; a new set is planned again. */
    tiers;
    sourceCache = new Map();
    // Policy state of the current structure set (`planKey`).
    planKey = '';
    base = { key: '', graphs: [], structures: [] };
    serving;
    upgrade;
    phase = 'none';
    stableSince = 0;
    held = false;
    verifier;
    /** Last gate evaluation, for diagnostics. */
    lastGate;
    /** Measured per-sample saving of removing interpreter work in this scene, once verified. */
    learnedGain;
    rejected = new Set();
    /** Editing interpreters compiled in the background, by shader key. */
    prefetched = new Map();
    /** Shader keys of prefetched variants whose compile finished. */
    prefetchedReady = new Set();
    seenTerminals = new Set(PLAIN_TERMINALS);
    // Render progress reported by the backend.
    view = -1;
    viewStart = 0;
    samples = 0;
    maxSamples = Infinity;
    wall = [];
    get policy() { return planner.policy; }
    get speed() { if (planner.compileBackend)
        this.calibration.useBackend(planner.compileBackend); return planner.compileSpeed ?? this.calibration.factor; }
    get capKB() { return this.calibration.capKB ?? this.policy.capKB; }
    /** Compile-cost shape in reference ms: the backend's coefficients with this device's
     * specialized factor, or the planner model's costs when one is given. */
    get coefficients() {
        if (planner.compileBackend)
            this.calibration.useBackend(planner.compileBackend);
        const m = planner.model;
        return planner.modelOverride ? { graphFreeMsPerKB: GRAPH_FREE_MS_PER_KB, msPerKB: m.msPerKB, interpreterMsPerKB: m.interpreterMsPerKB, interpreterFreeKB: m.interpreterFreeKB } : this.calibration.shape;
    }
    /** Device-scaled compile model and budgets. */
    deviceBudget() {
        const s = this.speed, c = this.coefficients, m = planner.model;
        const interpreterScale = c.interpreterMsPerKB / (m.interpreterMsPerKB || GRAPH_COMPILE_COEFFICIENTS.metal.interpreterMsPerKB);
        const model = { ...m, msPerKB: c.msPerKB * s, interpreterMs: m.interpreterMs * s * (planner.modelOverride ? 1 : interpreterScale), interpreterMsPerKB: c.interpreterMsPerKB * s, interpreterFreeKB: c.interpreterFreeKB };
        if (planner.budget)
            return { model, budget: { capKB: this.capKB, ...planner.budget } };
        const [low, high] = this.policy.finalBudgetRangeMs;
        const graphFreeMs = s * this.calibration.graphFreeBytes / 1024 * c.graphFreeMsPerKB;
        return { model, budget: { ...DEFAULT_GRAPH_TIER_BUDGET, budgetMs: Math.min(Math.max(this.policy.finalBudgetFactor * graphFreeMs, low), high),
                correctMs: this.policy.correctMs, capKB: this.capKB } };
    }
    /** Predicted device ms of a whole-kernel compile of `shape`. */
    compileMs(shape) {
        return this.speed * graphCompileReferenceMs(this.coefficients, { totalBytes: this.calibration.graphFreeBytes + shape.specializedBytes + shape.interpreterBytes,
            specializedBytes: shape.specializedBytes, interpreterBytes: shape.interpreterBytes });
    }
    interpreterBytes(config) {
        const runners = { ...(config.emission ? { emission: { fields: config.terminals, families: config.emission } } : {}), ...(config.opacity ? { opacity: { fields: ['opacity'], families: config.opacity } } : {}) };
        return graphInterpreterShader(config.terminals, 0, config.families, runners, graphCompilerBackend() === 'd3d12').length + graphMathShaderIR([], false, graphInterpreterHelpers(config.families)).length;
    }
    shape(specialized, interpreter, features, coverage) {
        const list = (families) => families ? [...families].sort((a, b) => a - b).join('.') : '-';
        const familyKey = interpreter ? `${list(interpreter.families)}:${list(interpreter.emission)}:${list(interpreter.opacity)}` : '';
        const shaderKey = [...specialized.map(g => g.key), ...(interpreter ? [`${GRAPH_INTERPRETER_KEY}:${interpreter.terminals.join(',')}:${familyKey}:${planner.salt}`] : [])].join('\n');
        const helpers = new Set();
        let specializedBytes = 0;
        for (const g of specialized) {
            const source = this.source(g);
            specializedBytes += source.sourceBytes;
            if (!interpreter)
                for (const h of source.helpers ?? [])
                    helpers.add(h);
        }
        for (const h of helpers)
            specializedBytes += planner.model.helperBytes[h] ?? 0;
        return { shaderKey, specialized, interpreter, features, specializedBytes, interpreterBytes: interpreter ? this.interpreterBytes(interpreter) : 0, coverage };
    }
    interpreterConfig(structures, full = false) {
        const families = new Set(full ? ALL_FAMILIES : []), terminals = new Set(full ? this.seenTerminals : []);
        // Emission and opacity loops cover only the current structures: they are inlined
        // at several call sites, so even the editing interpreter keeps them small.
        let emission, opacity;
        for (const g of structures) {
            const program = this.program(g);
            if (!program)
                continue;
            graphProgramFamilies(program, families);
            for (const t in g.terminal)
                terminals.add(t);
            if (program.emission.instructions.length)
                graphProgramFamilies(program, emission ??= new Set(), ['emission']);
            if (program.opacity.instructions.length)
                graphProgramFamilies(program, opacity ??= new Set(), ['opacity']);
        }
        return { terminals: Object.keys(terminalTypes).filter(t => terminals.has(t)), families, emission, opacity };
    }
    /** Plans the final tiers of a structure set within the device's budgets. */
    decideTiers(key, structures, materials, graphs) {
        const { model, budget } = this.deviceBudget();
        if (this.tiers?.key === key && this.tiers.planner === planner && this.tiers.model.msPerKB === model.msPerKB && this.tiers.model.interpreterMsPerKB === model.interpreterMsPerKB &&
            this.tiers.capKB === this.capKB)
            return this.tiers;
        let specialized, coverage, estimatedMs = 0, interpreter = false;
        if (planner.tier === 'specialized' || !this.interpreterAvailable || !structures.length)
            specialized = new Set(structures.map(g => g.key));
        else if (planner.tier === 'interpreter') {
            specialized = new Set(structures.filter(g => !this.program(g)).map(g => g.key));
            interpreter = specialized.size < structures.length;
        }
        else {
            const weights = this.usage?.(), usage = new Map();
            const equal = !weights || !materials.some((m, i) => graphs[i] && (weights.get(m) ?? 0) > 0);
            graphs.forEach((g, i) => { if (g)
                usage.set(g.key, (usage.get(g.key) ?? 0) + (equal ? 1 : weights.get(materials[i]) ?? 0)); });
            const candidates = structures.map(g => {
                const program = this.program(g);
                return { key: g.key, usage: usage.get(g.key) ?? 0, ...this.source(g),
                    instructions: program ? [program.surface, program.opacity, program.emission].reduce((n, e) => n + e.instructions.length / GRAPH_INSTRUCTION_FLOATS, 0) : undefined };
            });
            // Charge the interpreter for the opcode families of every interpretable
            // structure (an upper bound for the ones left on it).
            const config = this.interpreterConfig(structures);
            const decision = planGraphTiers(candidates, model, budget, interpreterCompileMs(this.interpreterBytes(config), model));
            ({ specialized, coverage, estimatedMs, interpreter } = decision);
        }
        const chosen = structures.filter(g => specialized.has(g.key) || !this.program(g));
        const shape = this.shape(chosen, interpreter || chosen.length < structures.length ? this.interpreterConfig(structures.filter(g => !chosen.includes(g))) : undefined, structures, coverage);
        this.tiers = { key, planner, model, capKB: this.capKB, shape, interpreter: !!shape.interpreter, estimatedMs };
        return this.tiers;
    }
    /** Specialized source estimate: the generated function plus its dispatch branches. */
    source(graph) {
        let result = this.sourceCache.get(graph.key);
        if (!result) {
            const ir = flattenGraphUnchecked(graph), categories = new Set(graph.nodes.map(n => n.category)), terminals = Object.keys(graph.terminal);
            const helpers = Object.entries(graphHelperCategories).filter(([, names]) => names.some(n => categories.has(n))).map(([name]) => name);
            const dispatch = 320 + 60 * terminals.length + ('opacity' in graph.terminal ? 260 : 0) + (terminals.some(t => ['emissionColor', 'emissionLuminance', 'coatWeight', 'coatColor'].includes(t)) ? 360 : 0);
            // Calibrated on viewer MaterialX samples: specialized code inlines the noise lattice at every noise node.
            const noiseNodes = graph.nodes.filter(n => graphHelperCategories.noise.includes(n.category)).length;
            this.sourceCache.set(graph.key, result = { sourceBytes: generateGraphIR(ir, 'mx_eval_1').source.length + dispatch + noiseNodes * (planner.model.noiseNodeBytes ?? 0), helpers });
        }
        return result;
    }
    plan(base, shape) {
        const specializedKeys = new Set(shape.specialized.map(g => g.key)), programs = new Map();
        for (const g of base.structures) {
            const program = specializedKeys.has(g.key) ? undefined : this.program(g);
            if (program)
                programs.set(g.key, program);
        }
        return { ...base, shaderKey: shape.shaderKey, specialized: shape.specialized, programs, interpreter: !!shape.interpreter,
            interpreterTerminals: shape.interpreter?.terminals ?? [], interpreterFamilies: shape.interpreter?.families, interpreterSalt: planner.salt,
            interpreterEmission: shape.interpreter?.emission, interpreterOpacity: shape.interpreter?.opacity,
            featureStructures: shape.features === base.structures ? undefined : shape.features, shape };
    }
    program(graph) {
        let result = this.programCache.get(graph.key);
        if (!result)
            this.programCache.set(graph.key, result = buildGraphProgram(flattenGraphUnchecked(graph)));
        return result.program;
    }
    /** Whether `structures` render on the variant of `shape` without a compile. */
    fits(shape, base) {
        const specialized = new Set(shape.specialized.map(g => g.key)), families = new Set();
        for (const g of base.structures) {
            if (specialized.has(g.key))
                continue;
            const program = shape.interpreter && this.program(g);
            if (!program || Object.keys(g.terminal).some(t => !shape.interpreter.terminals.includes(t)))
                return false;
            graphProgramFamilies(program, families);
            const covers = (entry, supported) => !program[entry].instructions.length || !!supported && [...graphProgramFamilies(program, new Set(), [entry])].every(f => supported.has(f));
            if (!covers('emission', shape.interpreter.emission) || !covers('opacity', shape.interpreter.opacity))
                return false;
        }
        if ([...families].some(f => !shape.interpreter.families.has(f)))
            return false;
        if (shape.universal)
            return true;
        const features = (structures) => JSON.stringify(materialGraphConstants({}, { ...base, key: 'x', structures, featureStructures: undefined }));
        return features([...shape.features, ...base.structures]) === features(shape.features);
    }
    /** Chooses the variant that renders a new structure set correctly first. */
    chooseServing(base, materials) {
        const { key, structures, graphs } = base;
        for (const g of structures)
            if (this.program(g))
                for (const t in g.terminal)
                    this.seenTerminals.add(t);
        if (planner.tier !== 'auto' || !this.interpreterAvailable)
            return this.decideTiers(key, structures, materials, graphs).shape;
        const installed = this.active.key ? this.naturalShape() : undefined;
        // Incremental edit: the installed variant keeps its specialized code and runs
        // new or changed structures as interpreter programs.
        if (installed && this.fits(installed, base))
            return installed;
        // A ready background-compiled editing interpreter that covers the edit. One still
        // compiling is not waited for: on a slow compiler the set's own families finish sooner.
        for (const shape of this.prefetched.values())
            if (this.prefetchedReady.has(shape.shaderKey) && this.fits(shape, base))
                return shape;
        const correctMs = planner.budget?.correctMs ?? this.policy.correctMs, { model } = this.deviceBudget();
        if (installed || this.generation > 0) {
            // A structural edit: every opcode family, the plain terminals and every
            // terminal seen this session, so later edits fit without a compile, unless
            // that is predicted over the correct-frame budget (then only this set's families).
            const forced = structures.filter(g => !this.program(g)), features = [...(installed?.features ?? []), ...structures.filter(g => !installed?.features.includes(g))];
            const full = this.interpreterConfig(structures, true);
            const config = interpreterCompileMs(this.interpreterBytes(full), model) <= correctMs ? full : this.interpreterConfig(structures);
            return this.shape(forced, config, Array.from(new Map(features.map(g => [g.key, g])).values()));
        }
        // Initial load: a small fully specialized set compiles directly; otherwise the
        // interpreter (only the families this set needs) renders it correctly first.
        const tiers = this.decideTiers(key, structures, materials, graphs);
        if (!tiers.interpreter && tiers.estimatedMs <= correctMs || !planner.interim)
            return tiers.shape;
        return this.shape(structures.filter(g => !this.program(g)), this.interpreterConfig(structures), structures);
    }
    request(materials) {
        this.materials = materials;
        this.compileFailed = false;
        this.constantFallback.clear();
        const diagnostics = [];
        const slots = new Map();
        const previousGraphs = new Map((this.active.materials ?? []).map((m, i) => [m, this.active.graphs[i]]));
        const graphs = materials.map((material, index) => {
            if (!material.graph)
                return undefined;
            const graph = normalizeGraph(material.graph, this.capabilities);
            const validateContext = (graph, retained = false) => {
                const before = graph.diagnostics.length;
                const context = graphContextDiagnostics(flattenGraphUnchecked(graph), material.unlit, material.emissionLuminance > 0, material.alphaMode === 'opaque', material.uvProjection !== 'none', true);
                for (const d of context) {
                    const port = graphTerminals[d.port];
                    graph.diagnostics.push({ code: d.code, message: d.message, node: graph.nodes[d.node]?.id, port });
                    if (d.code === 'unsupported-emission-graph' || d.code === 'unsupported-opacity-projection')
                        this.constantFallback.add(material);
                }
                if (retained && graph.diagnostics.length > before)
                    this.constantFallback.add(material);
            };
            validateContext(graph);
            const lowered = graph.diagnostics.length ? undefined : this.slotTextures.lower(material);
            if (lowered) {
                this.hasSlotHistory = true;
                slots.set(material, lowered);
                return undefined;
            }
            if (graph.diagnostics.length && !this.constantFallback.has(material)) {
                const retainedSlots = this.active.slots?.get(material);
                if (retainedSlots)
                    slots.set(material, retainedSlots);
            }
            const previous = this.active.materials ? previousGraphs.get(material) : this.active.graphs[index];
            if (graph.diagnostics.length && previous && !this.constantFallback.has(material)) {
                // A failed replacement may retain a graph authored for an older
                // material context. Validate it without mutating the installed snapshot.
                const retained = { ...previous, diagnostics: [] };
                validateContext(retained, true);
                diagnostics.push(...retained.diagnostics.filter(d => !graph.diagnostics.some(current => current.code === d.code && current.node === d.node && current.port === d.port)).map(d => ({ ...d, materialId: material.aovId })));
            }
            diagnostics.push(...graph.diagnostics.map(d => ({ ...d, materialId: material.aovId })));
            // Preserve the successful graph for this slot after validation failure.
            return this.constantFallback.has(material) ? undefined : graph.diagnostics.length ? previous : graph;
        });
        this.slotTextures.finish();
        const structures = Array.from(new Map(graphs.filter((g) => !!g && !!Object.keys(g.terminal).length).map(g => [g.key, g])).values()).sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
        const key = structures.map(g => g.key).join('\n');
        const base = { key, materials: materials.slice(), graphs, structures, slots };
        this.base = base;
        if (key !== this.planKey || !this.serving || this.tiers?.planner !== planner) {
            // A new structure set: serve it on a variant that renders it correctly now and
            // decide about a specialized upgrade only once the set has been stable.
            const now = performance.now();
            if (this.phase === 'compiling' && key !== this.planKey)
                this.emit('stale', {});
            this.planKey = key;
            this.stableSince = now;
            this.held = false;
            this.verifier = undefined;
            this.serving = this.chooseServing(base, materials);
            this.upgrade = undefined;
            this.phase = planner.tier === 'auto' && this.interpreterAvailable && structures.length && !this.rejected.has(key) ? 'waiting' : 'none';
        }
        const assignmentKey = (plan) => plan.graphs.map(g => g?.key ?? '').join('\n');
        const authoredChanged = (materials.some(m => !!m.graph) || this.sourceRevisions.some(item => !!item.graph)) && (materials.length !== this.sourceRevisions.length || materials.some((m, i) => m.graph !== this.sourceRevisions[i]?.graph || m.graph?.revision !== this.sourceRevisions[i]?.revision));
        this.sourceRevisions = materials.map(m => ({ graph: m.graph, revision: m.graph?.revision }));
        if (authoredChanged || key !== this.requested.key || assignmentKey({ ...empty(), key, graphs, structures }) !== assignmentKey(this.requested)) {
            this.revision++;
            this.readyAt = performance.now() + 32;
        }
        this.requested = this.plan(base, this.target());
        this.diagnostics = diagnostics;
        if (key === this.active.key) {
            // Same structures: keep the installed tiers (and its variant) for these parameters.
            const installed = this.active.shape?.shaderKey === this.requested.shaderKey ? this.requested : this.active.shape ? this.plan(base, this.active.shape) : this.requested;
            if (installed.shape?.universal)
                this.activeNatural = this.requested;
            this.install(installed, this.revision);
            this.status = diagnostics.length ? 'failed' : key ? 'ready' : 'idle';
        }
        else
            this.status = 'compiling';
    }
    /** Shape the backend should install now. */
    target() {
        const upgrade = this.upgrade && (this.phase === 'compiling' || this.phase === 'done' || this.phase === 'verifying' && this.verifier.tier === 'final');
        return upgrade ? this.upgrade : this.serving;
    }
    emit(type, details) {
        planner.onUpgrade?.({ type, key: this.planKey, at: performance.now(), capKB: this.capKB, speed: this.speed, maxSamples: this.maxSamples, ...details });
    }
    /** Shader key of the installed graph variant; empty without graphs. */
    get activeShaderKey() { return this.active.key ? graphShaderKey(this.active) : ''; }
    /** Render progress: `rendered` new samples, `samples` of `maxSamples` in total, on accumulation `view`. */
    recordFrame(rendered, samples, maxSamples, view, now = performance.now()) {
        if (!this.active.key)
            return;
        if (view !== this.view) {
            this.view = view;
            this.viewStart = now;
            this.wall = [];
        }
        // A new render target can change the upgrade decision; report a refusal again.
        if (maxSamples !== this.maxSamples)
            this.held = false;
        this.samples = samples;
        this.maxSamples = maxSamples;
        const key = graphShaderKey(this.active);
        if (rendered > 0) {
            if (this.wall.length && this.wall[this.wall.length - 1].key !== key)
                this.wall = [];
            this.wall.push({ at: now, samples, key });
            while (this.wall.length > 2 && now - this.wall[1].at > 1000)
                this.wall.shift();
        }
        const tier = this.verifyTier(key);
        if (tier)
            this.verifier?.frame(tier, view, rendered, now);
    }
    /** GPU time of one full sample traced with the variant `shaderKey`. */
    recordGpuSample(shaderKey, view, ms) {
        const tier = this.verifyTier(shaderKey);
        if (tier)
            this.verifier?.gpu(tier, view, ms);
    }
    verifyTier(shaderKey) {
        return shaderKey === this.upgrade?.shaderKey ? 'final' : shaderKey === this.serving?.shaderKey ? 'interim' : undefined;
    }
    get msPerSample() {
        const first = this.wall[0], last = this.wall[this.wall.length - 1];
        return first && last.samples - first.samples >= 2 ? (last.at - first.at) / (last.samples - first.samples) : undefined;
    }
    /**
     * Advances the upgrade policy; called by the backend before it selects a variant.
     * Starts the specialized upgrade when the gate allows it and alternates the
     * installed tier while an installed upgrade is verified.
     */
    tick(compilesInFlight, now = performance.now()) {
        // The universal editing interpreter serves until the backend installs the set's own
        // variant; upgrades are decided from there.
        if (!this.serving || this.active.key !== this.planKey || !this.planKey || policyFrozen || this.editingInstalled)
            return;
        if (this.phase === 'waiting') {
            if (now - this.stableSince < this.policy.debounceMs)
                return;
            this.upgrade ??= this.decideTiers(this.planKey, this.base.structures, this.materials, this.base.graphs).shape;
            if (this.upgrade.shaderKey === this.serving.shaderKey) {
                this.phase = 'none';
                this.upgrade = undefined;
                this.emit('skip', {});
                return;
            }
            const compileMs = this.compileMs(this.upgrade);
            const gain = graphUpgradeGain(this.learnedGain ?? this.policy.interpreterGain, !!this.upgrade.interpreter, this.upgrade.coverage ?? 1);
            this.lastGate = graphUpgradeGate({ now, stableSince: this.stableSince, debounceMs: this.policy.debounceMs, compilesInFlight, compileMs, maxCompileMs: this.policy.maxUpgradeCompileMs, gain,
                msPerSample: this.msPerSample, remainingSamples: Number.isFinite(this.maxSamples) ? this.maxSamples - this.samples : undefined,
                renderedMs: now - Math.max(this.stableSince, this.viewStart), margin: this.policy.margin, maxHorizonMs: this.policy.maxHorizonMs });
            if (!this.lastGate.start) {
                if ((this.lastGate.reason === 'benefit' || this.lastGate.reason === 'ceiling') && !this.held) {
                    this.held = true;
                    this.emit('hold', { gate: this.lastGate, compileMs, gain, specializedKB: this.upgrade.specializedBytes / 1024 });
                }
                return;
            }
            this.phase = 'compiling';
            this.emit('start', { gate: this.lastGate, compileMs, gain, specializedKB: this.upgrade.specializedBytes / 1024 });
            this.requested = this.plan(this.base, this.upgrade);
        }
        else if (this.phase === 'verifying') {
            const decision = this.verifier.decision;
            if (decision) {
                const upgrade = this.upgrade;
                // Learn this scene's interpreter cost from the measured gain.
                const share = upgrade.interpreter ? 0.5 * (upgrade.coverage ?? 1) : 1;
                if (share > 0 && Number.isFinite(decision.gain))
                    this.learnedGain = Math.min(Math.max(decision.gain / share, 0), 0.6);
                if (decision.keep) {
                    this.phase = 'done';
                    this.serving = upgrade;
                }
                else {
                    this.phase = 'rejected';
                    this.rejected.add(this.planKey);
                    if (upgrade.specializedBytes > 0)
                        this.calibration.capKB = Math.max(this.policy.minCapKB, Math.min(this.capKB, this.policy.capBackoff * upgrade.specializedBytes / 1024));
                }
                this.emit(decision.keep ? 'keep' : 'rollback', { verification: decision, specializedKB: upgrade.specializedBytes / 1024 });
            }
            const target = this.target();
            if (target.shaderKey !== this.requested.shaderKey)
                this.requested = this.plan(this.base, target);
        }
    }
    /**
     * After the first graph installation, the editing interpreter (every opcode family) is
     * compiled once in the background while the installed variant serves, so later
     * structural edits find it ready. Returns that plan once, when nothing else compiles;
     * it has the installed variant's pipeline features. Skipped when its whole-kernel
     * compile is predicted over the upgrade ceiling (the longest uncancellable background
     * compile the policy starts): an edit then compiles only its own families.
     */
    prefetch(compilesInFlight) {
        const installed = this.naturalShape();
        if (compilesInFlight > 0 || !this.policy.prefetch || planner.tier !== 'auto' || !this.interpreterAvailable ||
            !this.base.structures.length || !installed || this.active.key !== this.planKey || this.phase === 'compiling')
            return;
        const full = this.interpreterConfig(this.base.structures, true);
        if (installed.interpreter && installed.interpreter.families.size >= ALL_FAMILIES.size && full.terminals.every(t => installed.interpreter.terminals.includes(t)))
            return;
        const shape = this.shape(this.base.structures.filter(g => !this.program(g)), full, installed.features);
        if (this.compileMs(shape) > this.policy.maxUpgradeCompileMs)
            return;
        if (this.prefetched.has(shape.shaderKey))
            return;
        this.prefetched.set(shape.shaderKey, shape);
        return this.plan(this.base, shape);
    }
    universal;
    /** Every opcode family in all three entries and every terminal: one variant that runs any
     * interpretable structure set. Only the engine-level editing variant carries it, with every
     * graph pipeline feature enabled. */
    universalShape() {
        if (this.universal?.planner !== planner) {
            const shape = this.shape([], { terminals: Object.keys(terminalTypes), families: ALL_FAMILIES, emission: ALL_FAMILIES, opacity: ALL_FAMILIES }, []);
            // The same terminal/family union can occur in a natural shape, whose
            // instructions retain geometry operands and whose result has fields.
            const shaderKey = graphCompilerBackend() === 'd3d12' ? `${shape.shaderKey}:indexed-values-1` : shape.shaderKey;
            this.universal = { planner, shape: { ...shape, shaderKey, universal: true } };
        }
        return this.universal.shape;
    }
    /** The current structures on the universal editing interpreter, for the engine-level editing
     * variant; also without graphs, so a first graph renders at once. Undefined when tiers are
     * forced, without the interpreter, when a structure cannot be interpreted, or when its
     * compile exceeds its background budget. D3D12 allows three upgrade budgets here:
     * the backend prepares the lobe fallback first, then the reusable editing kernel.
     * Other background compiles retain the upgrade ceiling. A ready pipeline costs
     * nothing more to compile, even if later calibration raises the prediction. */
    editingPlan(ready) {
        if (planner.tier !== 'auto' || !this.interpreterAvailable || this.base.structures.some(g => !this.program(g)))
            return undefined;
        const shape = this.universalShape();
        const ms = this.compileMs(shape);
        const ceiling = this.policy.maxUpgradeCompileMs * (this.calibration.backend === 'd3d12' ? 3 : 1);
        // Over-budget devices without a cached variant need no program-map or
        // pipeline-signature construction on each steady rendering tick.
        if (ms > ceiling && !ready)
            return undefined;
        const plan = this.plan(this.base, shape);
        return ms > ceiling && !ready(plan) ? undefined : plan;
    }
    /** The plan of a registered editing interpreter (see `prefetch`) that covers the current
     * structures, for an editing variant without the universal interpreter. */
    prefetchedEditingPlan() {
        for (const shape of this.prefetched.values())
            if (this.fits(shape, this.base))
                return this.plan(this.base, shape);
        return undefined;
    }
    /** The backend finished compiling the variant `shaderKey`. */
    compiled(shaderKey) { if (this.prefetched.has(shaderKey))
        this.prefetchedReady.add(shaderKey); }
    /** Scheduling class of a compile for `plan`: `edit` renders the requested structures
     * correctly (never waits behind background work), `upgrade` is the gated specialized
     * variant, `prefetch` the background editing interpreter. */
    compileRole(plan) {
        const key = graphShaderKey(plan);
        if (this.upgrade && key === this.upgrade.shaderKey && key !== this.serving?.shaderKey)
            return 'upgrade';
        return this.prefetched.has(key) && key !== this.serving?.shaderKey ? 'prefetch' : 'edit';
    }
    /** Compile sample of the ray-tracing kernel for `plan` (calibration input). */
    observeCompile(plan, totalBytes, ms, overlapMs) {
        // An editing interpreter is also prefetched before the scene has any graphs.
        // Its empty structure-set key does not make that compile graph-free.
        const shape = plan.key || plan.shape?.universal ? plan.shape : undefined;
        const observation = this.calibration.observe({ totalBytes, specializedBytes: shape ? shape.specializedBytes : 0, interpreterBytes: shape ? shape.interpreterBytes : 0, ms, overlapMs });
        planner.onCompile?.(observation);
        return observation;
    }
    /** Candidate installation; returning active during debounce keeps the existing backend fast path.
     * `immediate` skips the debounce, for a backend whose ready editing variant renders any
     * structure set without compiling. */
    candidate(hasPipeline, immediate = () => false) {
        if (hasPipeline && !this.compileFailed && (performance.now() >= this.readyAt || immediate()))
            return this.requested;
        // Variants other than the editing variant compile the installed structures' own plan.
        return this.active.shape?.universal && this.activeNatural ? this.activeNatural : this.active;
    }
    /** The plan the installed structures would have without the universal interpreter, while it serves them. */
    activeNatural;
    /** Installed shape; the installed structures' own shape while the universal interpreter serves them. */
    naturalShape() { return this.active.shape?.universal ? this.activeNatural?.shape : this.active.shape; }
    /** Installs the requested plan, or the current structures on the universal editing
     * interpreter, whose shader key matches a ready variant. False when nothing changes. */
    installShader(shaderKey) {
        let plan = this.requested;
        if (graphShaderKey(plan) !== shaderKey) {
            const universal = this.universal?.shape;
            if (universal?.shaderKey !== shaderKey || !this.fits(universal, this.base))
                return false;
            plan = this.plan(this.base, universal);
            this.activeNatural = this.requested;
        }
        if (plan.key === this.active.key && graphShaderKey(this.active) === shaderKey)
            return false;
        // Without graphs only the installed shape changes; there is no graph data to stage.
        if (!plan.key && !this.active.key) {
            this.active = plan;
            return false;
        }
        return this.install(plan, this.revision);
    }
    /** The universal editing interpreter serves the installed structures. */
    get editingInstalled() { return !!this.active.shape?.universal; }
    /** An installed upgrade is being compared with the serving variant. */
    get verifying() { return this.phase === 'verifying'; }
    /** An upgrade is compiling or being verified: keep polling converged targets. */
    get upgrading() { return this.active.key === this.planKey && (this.phase === 'compiling' || this.phase === 'verifying'); }
    /** A failed upgrade keeps the serving variant instead of failing the graphs. */
    abandonUpgrade(shaderKey) {
        if (this.phase !== 'compiling' || this.upgrade?.shaderKey !== shaderKey)
            return false;
        this.phase = 'failed';
        this.emit('failed', {});
        this.requested = this.plan(this.base, this.serving);
        return true;
    }
    install(plan, revision) {
        if (revision !== this.revision || plan.key !== this.requested.key)
            return false;
        // A tier switch of unchanged structures keeps accumulation: both tiers evaluate
        // the same graph (block-level MAD 0), so only structure/assignment changes count.
        const changed = plan.key !== this.active.key || plan.graphs.some((g, i) => g?.key !== this.active.graphs[i]?.key);
        this.active = plan;
        const role = plan.shape && plan.shape === this.upgrade && this.phase !== 'done' ? 'upgrade' : 'serving';
        if (role === 'upgrade' && this.phase === 'compiling') {
            this.phase = 'verifying';
            this.verifier = new GraphUpgradeVerifier({ minGain: this.policy.minVerifiedGain, phaseSamples: this.policy.verifySamples, minTimestamps: 6, minPhaseMs: 250, maxPhaseMs: 4000 });
            this.emit('installed', {});
        }
        const interim = role === 'serving' && plan.key === this.planKey && (this.phase === 'waiting' || this.phase === 'compiling' || this.phase === 'verifying');
        planner.onInstall?.({ key: plan.key, shaderKey: graphShaderKey(plan), interim, role, specialized: plan.structures.length - (plan.programs?.size ?? 0), interpreted: plan.programs?.size ?? 0, coverage: plan.shape?.coverage, at: performance.now() });
        if (!this.diagnostics.length)
            this.installedRevision = revision;
        if (changed)
            this.generation++;
        this.status = this.diagnostics.length ? 'failed' : plan.key ? 'ready' : 'idle';
        return true;
    }
    fail(revision, error) {
        if (revision !== this.revision)
            return;
        this.status = 'failed';
        this.compileFailed = true;
        this.diagnostics = [{ code: 'shader-compilation', message: error instanceof Error ? error.message : String(error) }];
    }
    get diagnosticsState() { return { revision: this.revision, installedRevision: this.installedRevision, status: this.status, compilation: this.compilation && { ...this.compilation }, diagnostics: this.diagnostics.map(d => ({ ...d })), topologyCount: this.requested.structures.length }; }
    renderMaterials(materials) {
        return materials.map(material => {
            const snapshot = this.requested.slots?.get(material) ?? (material.graph ? this.active.slots?.get(material) : undefined);
            return this.constantFallback.has(material) || !snapshot ? material : this.slotTextures.apply(material, snapshot);
        });
    }
    slotCapabilities() {
        return [...new Set([...(this.active.slots?.values() ?? []), ...(this.requested.slots?.values() ?? [])])].map(material => this.slotTextures.getCapabilities(material));
    }
    capabilityMaterials(retained = []) {
        return [...this.materials, ...retained, ...this.slotCapabilities()];
    }
    textures() {
        const textures = new Set();
        for (const plan of [this.active, this.requested])
            for (const graph of plan.graphs)
                for (const value of graph?.parameters ?? [])
                    if (value instanceof Texture)
                        textures.add(value);
        if (this.hasSlotHistory) {
            for (const material of [...this.materials, ...(this.active.slots?.values() ?? []), ...(this.requested.slots?.values() ?? [])])
                for (const slot of MATERIAL_TEXTURE_SLOTS) {
                    const texture = material[slot.property];
                    if (texture)
                        textures.add(texture);
                }
        }
        return [...textures];
    }
    /** Terminals of the graph code this material runs in the requested or still
     * installed plan, matching what `pack` writes. Texture-slot plans and constant
     * fallbacks run none. */
    evaluatedTerminals(material) {
        if (this.constantFallback.has(material))
            return;
        let ports;
        for (const plan of [this.requested, this.active]) {
            if (!plan.key)
                continue;
            const graph = this.planGraph(plan, material);
            if (graph)
                for (const port of Object.keys(graph.terminal))
                    (ports ??= new Set()).add(port);
        }
        return ports && [...ports];
    }
    planGraphs = new WeakMap();
    planGraph(plan, material) {
        if (!plan.materials)
            return plan.graphs[this.materials.indexOf(material)];
        let graphs = this.planGraphs.get(plan);
        if (!graphs) {
            graphs = new Map();
            plan.graphs.forEach((graph, i) => { if (graph)
                graphs.set(plan.materials[i], graph); });
            this.planGraphs.set(plan, graphs);
        }
        return graphs.get(material);
    }
    emissionProposal(material) {
        if (!this.emissionSampling || material.unlit || material.shadowCatcher || this.constantFallback.has(material))
            return;
        const i = this.active.materials?.indexOf(material) ?? this.materials.indexOf(material);
        const graph = this.active.graphs[i];
        if (!graph || !['emissionColor', 'emissionLuminance', 'coatColor', 'coatWeight'].some(p => p in graph.terminal))
            return;
        if (!('emissionColor' in graph.terminal || 'emissionLuminance' in graph.terminal) && material.emissionLuminance <= 0)
            return;
        const rgb = material.emissionColor.map(c => Math.max(c * material.emissionLuminance, 0));
        return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722 > 1e-8 ? rgb : [1, 1, 1];
    }
    pack(buffer, textures) {
        if (this.hasSlotHistory) {
            // Pipeline installation can remove a terminal that the previous slot
            // plan overrode. Restore authored rows before applying graph outputs;
            // the resource table stages both authored and retained slot images.
            const materials = this.materials.map(material => {
                const snapshot = this.active.slots?.get(material);
                return this.constantFallback.has(material) || !snapshot ? material : this.slotTextures.apply(material, snapshot);
            });
            const data = createMaterialBufferData(materials);
            for (const slot of MATERIAL_TEXTURE_SLOTS)
                data[slot.index] = materials.map(material => {
                    const texture = material[slot.property];
                    const index = texture ? textures.indexOf(texture) : -1;
                    return slot.property === 'normalMap' && index >= 0 && texture?.normalMapFrame === 'materialx' ? index + .5 : index;
                });
            buffer = packMaterialBuffer(data);
        }
        if (!this.active.key)
            return buffer;
        const chunks = [];
        const interpreted = [];
        const activeGraphs = new Map((this.active.materials ?? []).map((m, i) => [m, this.active.graphs[i]]));
        for (let i = 0; i < this.materials.length; i++) {
            if (this.constantFallback.has(this.materials[i]))
                continue;
            const graph = this.active.materials ? activeGraphs.get(this.materials[i]) : this.active.graphs[i];
            if (!graph)
                continue;
            const proposal = this.emissionProposal(this.materials[i]);
            if (proposal)
                buffer.set(proposal, i * MATERIAL_FLOAT_COUNT + emissionOffset);
            if ('opacity' in graph.terminal && this.materials[i].alphaMode === 'auto' && this.materials[i].alphaCutoff <= 0)
                buffer[i * MATERIAL_FLOAT_COUNT + alphaModeOffset] = 2;
            const generated = generateGraph(graph);
            const params = [this.materials[i].emissionColor, this.materials[i].emissionLuminance, ...generated.parameters];
            if (this.active.programs?.has(graph.key))
                interpreted.push([i, graph.key]);
            else
                buffer[i * MATERIAL_FLOAT_COUNT + padding] = (this.active.specialized ?? this.active.structures).findIndex(g => g.key === graph.key) + 1;
            buffer[i * MATERIAL_FLOAT_COUNT + padding + 1] = buffer.length / MATERIAL_FLOAT_COUNT + chunks.length;
            for (const param of params) {
                const values = param instanceof Texture ? [textures.indexOf(param)] : Array.isArray(param) ? param : [param === undefined ? -1 : param === 'world' ? 1 : param === '' ? -1 : typeof param === 'string' ? 0 : Number(param)];
                chunks.push(values);
            }
        }
        // Programs follow the parameter records; materials address their structure's
        // header record with a negative topology ID.
        const headers = new Map();
        const geometryRegisters = !!this.active.shape?.universal && graphCompilerBackend() === 'd3d12';
        for (const [key, program] of this.active.programs ?? []) {
            headers.set(key, buffer.length / MATERIAL_FLOAT_COUNT + chunks.length);
            const entries = [program.surface, program.opacity, program.emission];
            const header = new Float32Array(MATERIAL_FLOAT_COUNT), [low, high] = graphTerminalMask(program.surface.terminals);
            header.set([...entries.map(e => e.instructions.length / GRAPH_INSTRUCTION_FLOATS), low], programRows[0]);
            header[programRows[1]] = high;
            chunks.push(header);
            for (const entry of entries)
                for (let at = 0; at < entry.instructions.length; at += GRAPH_INSTRUCTION_FLOATS) {
                    const record = new Float32Array(MATERIAL_FLOAT_COUNT);
                    const instruction = geometryRegisters ? entry.instructions.slice(at, at + GRAPH_INSTRUCTION_FLOATS) : entry.instructions;
                    const offset = geometryRegisters ? 0 : at;
                    // installShader stages this buffer with the installed shape. Keep
                    // cached logical programs portable when switching back to lean.
                    if (geometryRegisters)
                        lowerBrowserGeometryOperands(instruction);
                    programRows.forEach((row, r) => record.set(instruction.slice(offset + r * 4, offset + r * 4 + 4), row));
                    chunks.push(record);
                }
        }
        for (const [i, key] of interpreted)
            buffer[i * MATERIAL_FLOAT_COUNT + padding] = -headers.get(key);
        const packed = new Float32Array(buffer.length + chunks.length * MATERIAL_FLOAT_COUNT);
        packed.set(buffer);
        chunks.forEach((chunk, i) => packed.set(chunk, buffer.length + i * MATERIAL_FLOAT_COUNT));
        return packed;
    }
}
