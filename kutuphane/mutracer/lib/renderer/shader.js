export function glsl(strings, ...values) {
    return strings.reduce((result, part, index) => result + (index ? String(values[index - 1] ?? '') : '') + part, '');
}
export function createShaderMixin(options) {
    if (typeof options === 'string') {
        options = { main: options };
    }
    return {
        defines: options.defines || {},
        uniforms: options.uniforms || {},
        main: options.main || '',
        functions: options.functions || []
    };
}
export class Shader {
    static uniform(type, value) {
        return { type, value };
    }
    static arrayUniform(type, len, value) {
        return { type, len, value, array: true };
    }
}
export class FragmentShader {
    name;
    outputs;
    outputTypes;
    defines;
    uniforms;
    functions;
    main;
    parallelCompile = false;
    constructor(options) {
        const includes = options.includes || [];
        this.name = options.name || '';
        this.outputs = options.outputs || ['color'];
        this.outputTypes = options.outputTypes ?? {};
        this.defines = Object.assign({}, ...includes.map((item) => item.defines), options.defines || {});
        this.uniforms = Object.assign({}, ...includes.map((item) => item.uniforms), options.uniforms || {});
        this.functions = includes.flatMap((item) => item.functions || []);
        this.main = options.main;
    }
}
