/** Internal shader instrumentation. A nonnegative group replaces beauty RGB with three transport counters. */
const diagnosticsKey = Symbol.for('mutracer.internal.causticDiagnostics');
const diagnosticsScope = globalThis;
export const causticDiagnostics = diagnosticsScope[diagnosticsKey] ??= ({ debugGroup: -1 });
