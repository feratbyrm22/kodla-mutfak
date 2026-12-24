import { scratchWGSLFunctions } from './scratchSampling.js';
import { setTextureRegion, textureRegion } from './textureRegion.js';
import { getTargetShaderCache } from './WGPUShaderCache.js';
import { textureBytes } from './gpuMemory.js';
export const fullScreenQuadVertexShaderWGSL = /*wgsl */ `
@vertex
fn main(
@builtin(vertex_index)vertexIndex:u32
)->@builtin(position)vec4f{
const pos=array(
vec2(-1.0,-1.0),vec2(1.0,-1.0),vec2(-1.0,1.0),
vec2(-1.0,1.0),vec2(1.0,-1.0),vec2(1.0,1.0),
);

return vec4<f32>(pos[vertexIndex],0.0,1.0);
}
`;
function isTextureParamsEqual(params, other) {
    return params.format === other.format;
}
export function getUniformBuffer(value, type) {
    if (value instanceof Float32Array ||
        value instanceof Int32Array ||
        value instanceof Uint32Array) {
        return value;
    }
    if (typeof value === 'number') {
        value = [value];
    }
    if (type === 'i32' || type.endsWith('i')) {
        return new Int32Array(value);
    }
    else if (type === 'u32' || type.endsWith('u')) {
        return new Uint32Array(value);
    }
    else {
        return new Float32Array(value);
    }
}
export class WGPUFullQuadPass {
    _label;
    _device;
    _outputTextures = {};
    _outputParams = {};
    _pipeline;
    _bindGroups = [];
    _needsUpdatePipeline = true;
    _needsUpdateOutputTextures = true;
    /**
     * When render to canvas
     */
    _renderToScreen;
    _inputs = [];
    _inputViewDimensions = {};
    _outputs = [];
    _uniforms = [];
    _uniformsMap = {};
    _uniformBuffers = {};
    _samplers = {};
    _capacityWidth = 0;
    _capacityHeight = 0;
    _reserveCapacity = false;
    _regionNames = [];
    _width = 10;
    _height = 10;
    _fsCode = '';
    _fsMain;
    _fsDefine;
    _textureWillBeRead;
    constructor(label, device, opts) {
        this._label = label;
        this._device = device;
        this._fsMain = opts.fsMain;
        this._fsDefine = opts.fsDefine;
        this._inputs = opts.inputs;
        this._inputViewDimensions = opts.inputViewDimensions || {};
        this._outputs = opts.outputs;
        this._uniforms = (opts.uniforms || []).concat({
            label: 'viewportSize',
            type: 'vec2f',
            data: [0, 0]
        });
        this._samplers = opts.samplers || {};
        this._uniformsMap = this._uniforms.reduce((map, uniform) => {
            map[uniform.label] = uniform;
            return map;
        }, {});
        this._textureWillBeRead = opts.textureWillBeRead || false;
        this._uniforms.forEach((uniform) => {
            const data = getUniformBuffer(uniform.data, uniform.type);
            this._uniformBuffers[uniform.label] = device.createBuffer({
                label: this._label,
                size: data.byteLength,
                usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
            });
            this._device.queue.writeBuffer(this._uniformBuffers[uniform.label], 0, data);
        });
    }
    /** Keep physical outputs large enough for every render while varying the logical viewport. */
    reserveCapacity() {
        if (this._reserveCapacity)
            return;
        this._reserveCapacity = true;
        this._capacityWidth = this._width;
        this._capacityHeight = this._height;
        const textures = this._inputs.filter(name => !this._inputViewDimensions[name] || this._inputViewDimensions[name] === '2d');
        this._regionNames = textures;
        if (textures.length) {
            const uniform = { label: 'imageRegions', type: `array<vec4u, ${textures.length}>`, data: new Uint32Array(textures.length * 4) };
            this._uniforms.push(uniform);
            this._uniformsMap[uniform.label] = uniform;
            this._uniformBuffers[uniform.label] = this._device.createBuffer({ label: `${this._label}.${uniform.label}`, size: textures.length * 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        }
        this._needsUpdatePipeline = true;
        this._fsCode = '';
    }
    setSize(width, height) {
        width = Math.max(1, Math.ceil(width));
        height = Math.max(1, Math.ceil(height));
        const sizeChanged = width !== this._width || height !== this._height;
        this._width = width;
        this._height = height;
        if (sizeChanged) {
            const nextWidth = Math.max(this._capacityWidth, width);
            const nextHeight = Math.max(this._capacityHeight, height);
            this._needsUpdateOutputTextures ||= !this._reserveCapacity || nextWidth !== this._capacityWidth || nextHeight !== this._capacityHeight;
            this._capacityWidth = nextWidth;
            this._capacityHeight = nextHeight;
            this._needsUpdatePipeline = true;
            this.setUniform('viewportSize', [width, height]);
        }
    }
    setOutputParams(outputParams) {
        const wasScreen = !!this._renderToScreen;
        this._renderToScreen = undefined;
        const outputsChanged = Object.keys(outputParams).some((key) => !isTextureParamsEqual(outputParams[key], this._outputParams[key] || {}));
        this._needsUpdateOutputTextures ||= outputsChanged;
        this._needsUpdatePipeline ||= outputsChanged || wasScreen;
        if (outputsChanged || wasScreen)
            this._fsCode = '';
        this._outputParams = outputParams;
    }
    setRenderToScreen(screenTexture, presentationFormat) {
        if (!this._renderToScreen ||
            this._renderToScreen.presentationFormat !== presentationFormat) {
            this._needsUpdatePipeline = true;
            this._fsCode = '';
        }
        this._renderToScreen = {
            screenTexture,
            presentationFormat
        };
    }
    setUniform(label, data) {
        const buffer = this._uniformBuffers[label];
        this._device.queue.writeBuffer(buffer, 0, getUniformBuffer(data, this._uniformsMap[label].type));
    }
    _retainedOutputs = new Set();
    retainOutput(texture) { if (Object.values(this._outputTextures).includes(texture))
        this._retainedOutputs.add(texture); }
    releaseOutput(texture) {
        if (!this._retainedOutputs.delete(texture))
            return;
        if (!Object.values(this._outputTextures).includes(texture)) {
            void this._device.queue.onSubmittedWorkDone().catch(() => undefined).then(() => texture.destroy());
        }
    }
    getOutput(name) {
        return this._outputTextures[name];
    }
    getMemoryBytes() {
        return Object.values(this._uniformBuffers).reduce((sum, buffer) => sum + buffer.size, 0)
            + Array.from(new Set([...Object.values(this._outputTextures), ...this._retainedOutputs]))
                .reduce((sum, texture) => sum + textureBytes(texture), 0);
    }
    dispose() {
        Object.keys(this._uniformBuffers).forEach((key) => {
            this._uniformBuffers[key].destroy();
        });
        new Set([...Object.values(this._outputTextures), ...this._retainedOutputs]).forEach(texture => texture.destroy());
        this._retainedOutputs.clear();
    }
    _createTexture(params) {
        return this._device.createTexture({
            label: this._label,
            size: {
                width: this._reserveCapacity ? this._capacityWidth : this._width,
                height: this._reserveCapacity ? this._capacityHeight : this._height,
                depthOrArrayLayers: 1
            },
            format: params.format,
            usage: GPUTextureUsage.RENDER_ATTACHMENT |
                GPUTextureUsage.TEXTURE_BINDING |
                (this._textureWillBeRead ? GPUTextureUsage.COPY_SRC : 0)
        });
    }
    _updateOutputTextures(excludes) {
        const outputParams = this._outputParams;
        for (const key in outputParams) {
            if (excludes?.includes(key)) {
                continue;
            }
            const params = outputParams[key];
            if (!this._retainedOutputs.has(this._outputTextures[key]))
                this._outputTextures[key]?.destroy();
            this._outputTextures[key] = this._createTexture(params);
        }
    }
    _updatePipeline() {
        if (!this._needsUpdatePipeline) {
            return;
        }
        this._needsUpdatePipeline = false;
        const outputParams = this._outputParams;
        const device = this._device;
        const fsCode = this._getFullFs();
        if (fsCode === this._fsCode) {
            return;
        }
        const { screenTexture, presentationFormat } = this._renderToScreen || {};
        this._fsCode = fsCode;
        this._pipeline = getTargetShaderCache(device).createRenderPipeline({
            label: this._label,
            layout: 'auto',
            vertex: {
                module: getTargetShaderCache(device).createShaderModule({
                    label: this._label,
                    code: fullScreenQuadVertexShaderWGSL
                }),
                entryPoint: 'main'
            },
            fragment: {
                module: getTargetShaderCache(device).createShaderModule({
                    label: this._label,
                    code: fsCode
                }),
                entryPoint: 'main',
                targets: screenTexture
                    ? [
                        {
                            format: presentationFormat
                        }
                    ]
                    : this._outputs.map((key) => ({
                        format: outputParams[key].format
                    }))
            },
            primitive: {
                topology: 'triangle-list'
            }
        });
        this._updateBindGroups();
    }
    _getFullFs() {
        const inputs = this._inputs;
        const inputsLen = inputs.length;
        const hasInputs = inputsLen > 0;
        const fs = /* wgsl */ `
${inputs
            .sort()
            .map((textureName, idx) => {
            const viewDimension = this._inputViewDimensions[textureName];
            const textureType = viewDimension === '3d' ? 'texture_3d' : 'texture_2d';
            return `@group(0)@binding(${idx})var ${textureName}: ${textureType}<f32>;`;
        })
            .join('\n')}

${hasInputs
            ? Object.keys(this._samplers)
                .sort()
                .map((samplerName, idx) => `@group(0)@binding(${idx + inputsLen})var ${samplerName}:sampler;`)
                .join('\n')
            : ''}
${this._uniforms
            .map((uniform, idx) => `@group(${hasInputs ? 1 : 0})@binding(${idx})var<uniform> ${uniform.label}: ${uniform.type};`)
            .join('\n')}
struct rc{
${this._outputs
            .map((name, idx) => `@location(${idx}) ${name}:vec4f,`)
            .join('\n')}
}
${scratchWGSLFunctions(this._reserveCapacity ? this._regionNames : inputs.filter(name => !this._inputViewDimensions[name] || this._inputViewDimensions[name] === '2d'), Object.keys(this._samplers), this._reserveCapacity)}
${this._fsDefine ?? ''}
@fragment
fn main(
@builtin(position)coord:vec4f
)->rc{
let uv=vec2i(floor(coord.xy));
let uv2=coord.xy/viewportSize;
var output:rc;
${this._fsMain}
return output;
}
`;
        return fs;
    }
    _updateBindGroups() {
        const bindGroups = [];
        const device = this._device;
        const uniformBindGroupIndex = this._inputs.length > 0 ? 1 : 0;
        if (this._uniforms.length > 0) {
            bindGroups[uniformBindGroupIndex] = device.createBindGroup({
                label: this._label,
                layout: this._pipeline.getBindGroupLayout(uniformBindGroupIndex),
                entries: this._uniforms.map((uniform, idx) => ({
                    binding: idx,
                    resource: {
                        buffer: this._uniformBuffers[uniform.label]
                    }
                }))
            });
        }
        this._bindGroups = bindGroups;
    }
    createPass(commandEncoder, inputs, 
    /**
     * Explict outputs. Used for buffers reuse.
     */
    outputs) {
        if (this._needsUpdateOutputTextures && !this._renderToScreen) {
            this._updateOutputTextures(Object.keys(outputs || {}));
            this._needsUpdateOutputTextures = false;
        }
        if (this._regionNames.length) {
            const values = new Uint32Array(this._regionNames.length * 4);
            for (const [index, name] of this._regionNames.entries()) {
                const region = textureRegion(inputs[name]);
                values.set([region.width, region.height], index * 4);
            }
            this.setUniform('imageRegions', values);
        }
        for (const texture of Object.values(this._outputTextures))
            setTextureRegion(texture, this._width, this._height);
        this._updatePipeline();
        const inputsLen = this._inputs.length;
        if (inputsLen > 0) {
            this._bindGroups[0] = this._device.createBindGroup({
                label: this._label,
                layout: this._pipeline.getBindGroupLayout(0),
                entries: [
                    ...this._inputs.map((textureName, idx) => ({
                        binding: idx,
                        resource: inputs[textureName].createView(this._inputViewDimensions[textureName]
                            ? { dimension: this._inputViewDimensions[textureName] }
                            : undefined)
                    })),
                    ...Object.keys(this._samplers).map((samplerName, idx) => ({
                        binding: idx + inputsLen,
                        resource: this._samplers[samplerName]
                    }))
                ]
            });
        }
        const outputTextures = {
            // Pick the texture from outputTextures first.
            ...this._outputTextures,
            ...outputs
        };
        // Begin the render pass
        const renderPass = commandEncoder.beginRenderPass({
            colorAttachments: this._renderToScreen
                ? [
                    {
                        view: this._renderToScreen.screenTexture.createView(),
                        clearValue: { r: 0, g: 0, b: 0, a: 0 },
                        storeOp: 'store',
                        loadOp: 'clear'
                    }
                ]
                : this._outputs.map((textureName) => ({
                    view: outputTextures[textureName].createView(),
                    clearValue: { r: 0, g: 0, b: 0, a: 0 },
                    loadOp: 'clear',
                    storeOp: 'store'
                }))
        });
        // Draw a full quad
        renderPass.setViewport(0, 0, this._width, this._height, 0, 1);
        renderPass.setScissorRect(0, 0, this._width, this._height);
        renderPass.setPipeline(this._pipeline);
        // Bind groups
        this._bindGroups.forEach((bindGroup, idx) => {
            renderPass.setBindGroup(idx, bindGroup);
        });
        renderPass.draw(6, 1, 0, 0);
        // End the render pass
        renderPass.end();
    }
}
