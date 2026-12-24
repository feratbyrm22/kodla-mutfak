import { noiseShader } from './noiseShader.js';
/** Calibrated on the reference platform: specialized code adds 19–21 ms per KB
 * both alone and next to the interpreter; the interpreter-only variant adds
 * ≈0.57 s with every opcode family, ≈48 ms per KB of interpreter source beyond
 * 3.6 KB (0.14 s for the 9 families of the simple harness class). A mixed variant specializing 35 % of the interpreter work on a
 * uniform sphere grid was only ≈4 % faster than the interpreter alone, so a
 * mixed variant needs at least 20 % coverage. */
export const DEFAULT_GRAPH_COMPILE_MODEL = { msPerKB: 21, interpreterMs: 600, interpreterMsPerKB: 48, interpreterFreeKB: 3.6, helperBytes: { noise: noiseShader().length, hsv: 900, rotate3d: 250 }, noiseNodeBytes: 1000 };
export const DEFAULT_GRAPH_TIER_BUDGET = { budgetMs: 1000, correctMs: 1000, minBenefitShare: 0.2 };
export function specializedBytes(candidates, model, interpreter) {
    let bytes = 0;
    const helpers = new Set();
    for (const c of candidates) {
        bytes += c.sourceBytes;
        if (!interpreter)
            for (const h of c.helpers ?? [])
                helpers.add(h);
    }
    for (const h of helpers)
        bytes += model.helperBytes[h] ?? 0;
    return bytes;
}
export function specializedCompileMs(candidates, model, interpreter) {
    return specializedBytes(candidates, model, interpreter) / 1024 * model.msPerKB;
}
/**
 * Chooses the tier of each structure for one megakernel variant.
 *
 * Benefit of specializing a structure = interpreter instructions per hit × usage:
 * the interpreter's extra cost is linear in executed instructions, while the
 * frame's traversal cost (which sets the interpreter/baked ratio of a scene) is
 * the same for both tiers, so no fixed interpreter ratio enters the decision.
 * Cost = estimated compile time of its specialized source. If every structure
 * fits the budget without an interpreter, the interpreter is omitted entirely
 * (its presence slows every hit). Otherwise the interpreter's fixed cost is
 * charged and the remaining budget is filled greedily by benefit per ms.
 * Structures the interpreter cannot run are always specialized. `budget.capKB`
 * limits the total specialized source on top of the compile budget.
 */
export function interpreterCompileMs(sourceBytes, model) {
    return model.interpreterMsPerKB * Math.max(0, sourceBytes / 1024 - model.interpreterFreeKB);
}
/** `interpreterMs` overrides the model's fixed interpreter cost, e.g. with the
 * cost of only the opcode families the candidates need. */
export function planGraphTiers(candidates, model = DEFAULT_GRAPH_COMPILE_MODEL, budget = DEFAULT_GRAPH_TIER_BUDGET, interpreterMs = model.interpreterMs) {
    const forced = candidates.filter(c => c.instructions === undefined);
    const allMs = specializedCompileMs(candidates, model, false), capBytes = (budget.capKB ?? Infinity) * 1024;
    if ((allMs <= budget.budgetMs && specializedBytes(candidates, model, false) <= capBytes) || forced.length === candidates.length)
        return { specialized: new Set(candidates.map(c => c.key)), interpreter: false, estimatedMs: allMs, coverage: 1, specializedBytes: specializedBytes(candidates, model, false) };
    const specialized = new Set(forced.map(c => c.key));
    let usedMs = interpreterMs + specializedCompileMs(forced, model, true), usedBytes = specializedBytes(forced, model, true);
    const benefit = (c) => (c.instructions ?? 0) * Math.max(c.usage, 0);
    const optional = candidates.filter(c => c.instructions !== undefined);
    const total = optional.reduce((sum, c) => sum + benefit(c), 0);
    const cost = (c) => Math.max(specializedCompileMs([c], model, true), 1e-3);
    const ranked = optional.filter(c => benefit(c) > 0).sort((a, b) => benefit(b) / cost(b) - benefit(a) / cost(a) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    let gained = 0;
    const chosen = [];
    for (const c of ranked) {
        const ms = cost(c);
        if (usedMs + ms > budget.budgetMs || usedBytes + c.sourceBytes > capBytes)
            continue;
        usedMs += ms;
        usedBytes += c.sourceBytes;
        gained += benefit(c);
        chosen.push(c.key);
    }
    // Specializing every interpretable structure would drop the interpreter, but
    // then the full set is over budget (allMs above); keep the last pick interpreted.
    if (chosen.length && chosen.length === optional.length) {
        const last = optional.find(c => c.key === chosen.pop());
        usedMs -= cost(last);
        usedBytes -= last.sourceBytes;
        gained -= benefit(last);
    }
    const coverage = total > 0 ? gained / total : 0;
    if (coverage >= budget.minBenefitShare)
        for (const key of chosen)
            specialized.add(key);
    else {
        usedMs = interpreterMs + specializedCompileMs(forced, model, true);
        usedBytes = specializedBytes(forced, model, true);
    }
    return { specialized, interpreter: true, estimatedMs: usedMs, coverage: coverage >= budget.minBenefitShare ? coverage : 0, specializedBytes: usedBytes };
}
