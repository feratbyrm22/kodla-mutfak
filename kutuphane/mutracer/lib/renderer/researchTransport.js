let extension;
/** @internal Registers an explicitly imported experiment; call before allocating renders. */
export function registerResearchTransport(value) { extension = value; }
export function researchTransport() { return extension; }
