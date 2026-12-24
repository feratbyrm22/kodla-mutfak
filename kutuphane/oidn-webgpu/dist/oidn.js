var rn = Object.defineProperty;
var nn = (r, t, e) => t in r ? rn(r, t, { enumerable: !0, configurable: !0, writable: !0, value: e }) : r[t] = e;
var b = (r, t, e) => nn(r, typeof t != "symbol" ? t + "" : t, e);
class on {
  constructor() {
    b(this, "dims", []);
    b(this, "paddedDims", []);
    b(this, "layout", "x");
    b(this, "dataType", "Float32");
  }
  getByteSize() {
    let t = 1;
    for (const e of this.paddedDims)
      t *= e;
    return this.dataType === "Float32" ? t *= 4 : this.dataType === "Float16" && (t *= 2), t;
  }
}
class an {
  constructor(t, e) {
    this.desc = t, this.data = e;
  }
}
class un {
  constructor(t) {
    b(this, "offset", 0);
    this._view = t;
  }
  read(t) {
    const e = this._view, i = this.offset;
    switch (this.offset += t, t) {
      case 1:
        return e.getUint8(i);
      case 2:
        return e.getUint16(i, !0);
      case 4:
        return e.getUint32(i, !0);
      case 8:
        return Number(e.getBigUint64(i, !0));
      default:
        throw new Error("unsupported read size");
    }
  }
}
function sn(r) {
  const t = new Uint8Array(r), e = new un(new DataView(r));
  if (e.read(2) !== 16855)
    throw new Error("invalid or corrupted weights blob");
  const n = e.read(1);
  if (e.read(1), n !== 2)
    throw new Error("unsupported weights blob version");
  const o = e.read(8);
  e.offset = o;
  const a = e.read(4), s = /* @__PURE__ */ new Map();
  for (let u = 0; u < a; ++u) {
    const l = new on(), p = e.read(2), c = new TextDecoder().decode(
      t.subarray(e.offset, e.offset + p)
    );
    e.offset += p;
    const d = e.read(1);
    for (let m = 0; m < d; ++m)
      l.dims.push(e.read(4));
    l.paddedDims = [...l.dims], new TextDecoder().decode(
      t.subarray(e.offset, e.offset + d)
    ) === "oihw" && (l.layout = "oihw"), e.offset += d;
    const g = String.fromCharCode(e.read(1));
    if (g === "f")
      l.dataType = "Float32";
    else if (g === "h")
      l.dataType = "Float16";
    else
      throw new Error("invalid tensor data type");
    const f = e.read(8), y = t.slice(
      f,
      f + l.getByteSize()
    );
    s.set(c, new an(l, y));
  }
  return s;
}
function cn(r, t) {
  return r.channels === t.channels;
}
const St = 8;
class _e {
  constructor(t, e, i) {
    b(this, "autoUpdateOutputBuffer", !0);
    b(this, "_label");
    b(this, "_device");
    b(this, "_outputBuffers", {});
    b(this, "_pipeline");
    b(this, "_bindGroups", []);
    b(this, "_needsUpdatePipeline", !0);
    b(this, "_needsResizeBuffer", !0);
    b(this, "_inputs", []);
    b(this, "_outputs", []);
    b(this, "_uniforms", []);
    b(this, "_uniformBuffers", {});
    b(this, "_width", 10);
    b(this, "_height", 10);
    b(this, "_execWidth");
    b(this, "_execHeight");
    b(this, "_csCode", "");
    b(this, "_csMain");
    b(this, "_csDefine");
    b(this, "_groupOffsets", {
      inputs: 0,
      uniforms: 1,
      outputs: 2
    });
    this._label = t, this._device = e, this._csMain = i.csMain, this._csDefine = i.csDefine, this._inputs = i.inputs, this._outputs = i.outputs, this._uniforms = i.uniforms, this.autoUpdateOutputBuffer = i.autoUpdateOutputBuffer ?? !0, i.uniforms.forEach((n) => {
      this._uniformBuffers[n.label] = e.createBuffer({
        label: this._label,
        size: n.data.byteLength,
        usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
      }), this._device.queue.writeBuffer(
        this._uniformBuffers[n.label],
        0,
        n.data
      );
    });
  }
  setCSCode({ csDefine: t, csMain: e }) {
    this._csDefine = t, this._csMain = e, this._needsUpdatePipeline = !0;
  }
  setSize(t, e) {
    t = Math.ceil(t), e = Math.ceil(e);
    const i = t !== this._width || e !== this._height;
    this._width = t, this._height = e, i && (this._needsResizeBuffer = !0, this._needsUpdatePipeline = !0);
  }
  setExecuteSize(t, e) {
    t = Math.ceil(t), e = Math.ceil(e), this._execWidth = t, this._execHeight = e;
  }
  setOutputParams(t) {
    this.autoUpdateOutputBuffer && this._updateOutputBuffers(t), this._needsUpdatePipeline = !0;
  }
  setOutputBuffers(t) {
    this._outputBuffers = Object.keys(t).reduce((e, i) => (e[i] = {
      buffer: t[i],
      params: { channels: 4 }
    }, e), {});
  }
  setUniform(t, e) {
    const i = this._uniformBuffers[t];
    this._device.queue.writeBuffer(i, 0, e);
  }
  getOutput(t) {
    return this._needsResizeBuffer && this.autoUpdateOutputBuffer && (this._resizeOutputBuffers(), this._needsResizeBuffer = !1), this._outputBuffers[t].buffer;
  }
  dispose(t = !0) {
    Object.keys(this._uniformBuffers).forEach((e) => {
      this._uniformBuffers[e].destroy();
    }), t && Object.keys(this._outputBuffers).forEach((e) => {
      this._outputBuffers[e].buffer.destroy();
    });
  }
  _createBuffer(t) {
    const e = this._width * this._height * 4 * 4;
    return this._device.createBuffer({
      label: this._label,
      // webgpu needs buffer at least 80 bytes.
      size: Math.max(e, 80),
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC
    });
  }
  _resizeOutputBuffers() {
    const t = this._outputBuffers;
    for (const e in t) {
      const { buffer: i, params: n } = t[e];
      i.destroy(), t[e].buffer = this._createBuffer(n);
    }
  }
  _updateOutputBuffers(t) {
    var i, n;
    const e = this._outputBuffers;
    for (const o in t) {
      const a = t[o];
      if (!cn(
        a,
        ((i = e[o]) == null ? void 0 : i.params) || {}
      )) {
        (n = e[o]) == null || n.buffer.destroy();
        const s = this._createBuffer(a);
        e[o] = {
          buffer: s,
          params: a
        };
      }
    }
  }
  _updatePipeline(t, e) {
    if (!this._needsUpdatePipeline)
      return;
    this._needsUpdatePipeline = !1;
    const i = this._device, n = this._getFullCs(t, e);
    n !== this._csCode && (this._csCode = n, this._pipeline = i.createComputePipeline({
      label: this._label,
      layout: "auto",
      compute: {
        module: i.createShaderModule({
          label: this._label,
          code: n
        }),
        entryPoint: "main"
      }
    }), this._updateBindGroups());
  }
  _getFullCs(t, e) {
    const i = this._inputs, n = this._uniforms;
    let o = 0;
    const a = this._groupOffsets = {
      inputs: 0,
      uniforms: 0,
      outputs: 0
    };
    return i.length > 0 && o++, n.length > 0 && (a.uniforms = o, o++), a.outputs = o, `
${i.sort().map((u, l) => {
      const p = `@group(${a.inputs}) @binding(${l}) `, c = `in_${u}`;
      return e[u] === "texture" ? `${p} var ${c}: texture_2d<f32>;` : `${p} var<storage, read> ${c}: array<vec${t[u].channels}f>;`;
    }).join(`
`)}
${this._uniforms.map(
      (u, l) => `@group(${a.uniforms}) @binding(${l}) var<uniform> ${u.label}: ${u.type};`
    ).join(`
`)}

${this._outputs.map(
      (u, l) => `@group(${a.outputs}) @binding(${l}) var<storage, read_write> out_${u}: array<vec${this._outputBuffers[u].params.channels}f>;`
    ).join(`
`)}
${this._csDefine ?? ""}
@compute @workgroup_size(${St}, ${St}, 1)
fn main(@builtin(global_invocation_id) globalId: vec3u) {
${this._csMain}
}
`;
  }
  _updateBindGroups() {
    const t = [], e = this._device, i = this._groupOffsets;
    this._uniforms.length > 0 && (t[i.uniforms] = e.createBindGroup({
      label: this._label,
      layout: this._pipeline.getBindGroupLayout(i.uniforms),
      entries: this._uniforms.map(
        (n, o) => ({
          binding: o,
          resource: {
            buffer: this._uniformBuffers[n.label]
          }
        })
      )
    })), this._bindGroups = t;
  }
  createPass(t, e) {
    this._needsResizeBuffer && this.autoUpdateOutputBuffer && (this._resizeOutputBuffers(), this._needsResizeBuffer = !1);
    const i = this._inputs.reduce((a, s) => (a[s] = e[s].buffer ? "buffer" : "texture", a), {});
    this._updatePipeline(e, i);
    const n = this._groupOffsets;
    this._inputs.length > 0 && (this._bindGroups[n.inputs] = this._device.createBindGroup({
      label: this._label,
      layout: this._pipeline.getBindGroupLayout(n.inputs),
      entries: this._inputs.map((a, s) => ({
        binding: s,
        // TODO
        resource: e[a].buffer ? {
          buffer: e[a].buffer
        } : e[a].texture.createView()
      }))
    })), this._bindGroups[n.outputs] = this._device.createBindGroup({
      label: this._label,
      layout: this._pipeline.getBindGroupLayout(n.outputs),
      entries: this._outputs.map((a, s) => ({
        binding: s,
        resource: {
          buffer: this._outputBuffers[a].buffer
        }
      }))
    });
    const o = t.beginComputePass();
    o.setPipeline(this._pipeline), this._bindGroups.forEach((a, s) => {
      o.setBindGroup(s, a);
    }), o.dispatchWorkgroups(
      Math.ceil((this._execWidth ?? this._width) / St),
      Math.ceil((this._execHeight ?? this._height) / St),
      1
    ), o.end();
  }
}
const le = 34028234663852886e22;
function pe(r, t, e) {
  return Number.isNaN(r) ? 0 : Math.min(Math.max(r, t), e);
}
const He = (
  /* wgsl */
  `
const FLT_MAX = 3.4028234663852886e38;
fn sanitize(v: vec3f, lo: f32, hi: f32) -> vec3f {
  let bits = bitcast<vec3u>(v);
  let magnitude = bits & vec3u(0x7fffffffu);
  let negative = (bits & vec3u(0x80000000u)) != vec3u(0u);
  let infinite = select(vec3f(hi), vec3f(lo), negative);
  let clamped = select(clamp(v, vec3f(lo), vec3f(hi)), infinite, magnitude == vec3u(0x7f800000u));
  return select(clamped, vec3f(0.0), magnitude > vec3u(0x7f800000u));
}
`
), si = 1412.83765, ci = 1.64593172, li = 0.431384981, pi = -0.00294139609, di = 0.192653254, hi = 0.00626026094, fi = 0.998620152, ur = 15794576e-13, sr = 0.0322087631, cr = 0.00223151711, lr = 0.370974749, pr = 65504, dr = mr(pr), hr = 1 / dr, fr = dr, Ne = Math.log(pr + 1), gr = 1 / Ne;
function mr(r) {
  return r <= ur ? si * r : r <= sr ? ci * Math.pow(r, li) + pi : di * Math.log(r + hi) + fi;
}
function ln(r) {
  return r <= cr ? r / si : r <= lr ? Math.pow((r - pi) / ci, 1 / li) : Math.exp((r - fi) / di) - hi;
}
function pn(r, t) {
  return t === "log" ? Math.log(r + 1) * gr : mr(r) * hr;
}
function dn(r, t) {
  return t === "log" ? Math.exp(r * Ne) - 1 : ln(r * fr);
}
function hn({
  data: r,
  channels: t,
  inputScale: e,
  transfer: i = "pu"
}) {
  const n = new Float32Array(r);
  for (let o = 0; o < n.length; o += t)
    for (let a = 0; a < 3; a++)
      n[o + a] = pn(
        pe(n[o + a] * e, 0, le),
        i
      );
  return n;
}
function fn({
  data: r,
  channels: t,
  inputScale: e,
  transfer: i = "pu"
}) {
  const n = new Float32Array(r), o = 1 / e;
  for (let a = 0; a < n.length; a += t)
    for (let s = 0; s < 3; s++)
      n[a + s] = dn(pe(n[a + s], 0, le), i) * o;
  return n;
}
function gn({
  data: r,
  channels: t
}) {
  let e = 0;
  for (let a = 0; a < r.length; a += t) {
    const s = pe(r[a], 0, le), u = pe(r[a + 1], 0, le), l = pe(r[a + 2], 0, le), p = 0.212671 * s + 0.71516 * u + 0.072169 * l;
    e += Math.log2(p + 1e-4);
  }
  const i = r.length / t, n = e / i;
  return 0.18 / Math.pow(2, n);
}
const $r = `
const a = ${si};
const b = ${ci};
const c = ${li};
const d = ${pi};
const e = ${di};
const f = ${hi};
const g = ${fi};
const y0 =${ur};
const y1 =${sr};
const x0 =${cr};
const x1 =${lr};

const normScale = ${hr};
const rcpNormScale = ${fr};
`;
function Ci(r) {
  return (
    /* wgsl */
    `
${$r}
const logXMax = ${Ne};
const logNormScale = ${gr};
${r === "log" ? "fn HDRForward(y: f32) -> f32 { return log(y + 1.0) * logNormScale; }" : `fn HDRForward(y: f32) -> f32 {
  if (y <= y0) { return a * y * normScale; }
  else if (y <= y1) { return (b * pow(y, c) + d) * normScale; }
  else { return (e * log(y + f) + g) * normScale; }
}`}`
  );
}
function mn(r) {
  return (
    /* wgsl */
    `
${$r}
const logXMax = ${Ne};
${r === "log" ? "fn HDRInverse(x: f32) -> f32 { return exp(x * logXMax) - 1.0; }" : `fn HDRInverse(x: f32) -> f32 {
  let y = x * rcpNormScale;
  if (y <= x0) { return y / a; }
  else if (y <= x1) { return pow((y - d) / b, 1 / c); }
  else { return exp((y - g) / e) - f; }
}`}
`
  );
}
class Ge {
  constructor(t, e, i, n) {
    this.x = t, this.y = e, this.width = i, this.height = n;
  }
}
function Si(r, t, e) {
  return t ? "let color = sanitize(vec3f(1.0 - col.a), 0.0, 1.0);" : r ? `let scaled = sanitize(col.rgb * ${e}, 0.0, FLT_MAX);
let color = vec3f(HDRForward(scaled.r), HDRForward(scaled.g), HDRForward(scaled.b));` : "let color = sanitize(col.rgb, 0.0, 1.0);";
}
class $n {
  constructor(t, e, i = "pu") {
    b(this, "_inputPassAux");
    b(this, "_inputPassColor");
    b(this, "_outputPass");
    b(this, "_copyPass");
    b(this, "_packedInputPipelines", /* @__PURE__ */ new Map());
    b(this, "_packedInputUniform");
    b(this, "_isInputTexture");
    b(this, "_denoiseAlpha");
    this._device = t, this._isHDR = e, this._hdrTransfer = i;
    const n = [
      {
        label: "inputScale",
        type: "f32",
        data: new Float32Array([1])
      },
      {
        label: "inputSize",
        type: "vec2i",
        data: new Int32Array(2)
      },
      {
        label: "outputSize",
        type: "vec2i",
        data: new Int32Array(2)
      },
      {
        label: "inputOffset",
        type: "vec2i",
        data: new Int32Array(2)
      }
    ];
    this._inputPassAux = new _e("inputPassAux", this._device, {
      inputs: ["color", "albedo", "normal"],
      outputs: ["color", "albedo", "normal"],
      uniforms: n,
      csDefine: "",
      csMain: ""
    }), this._inputPassColor = new _e("inputPassColor", this._device, {
      inputs: ["color"],
      outputs: ["color"],
      uniforms: n,
      csDefine: "",
      csMain: ""
    }), this._outputPass = new _e("outputPass", this._device, {
      inputs: ["color", "raw"],
      outputs: ["color"],
      uniforms: [
        {
          label: "inputScale",
          type: "f32",
          data: new Float32Array([1])
        },
        {
          label: "inputSize",
          type: "vec2i",
          data: new Int32Array(2)
        },
        {
          label: "outputSize",
          type: "vec2i",
          data: new Int32Array(2)
        },
        {
          label: "imageSize",
          type: "vec2i",
          data: new Int32Array(2)
        },
        {
          label: "inputOffset",
          type: "vec2i",
          data: new Int32Array(2)
        },
        {
          label: "outputOffset",
          type: "vec2i",
          data: new Int32Array(2)
        }
      ],
      csDefine: "",
      csMain: ""
    }), this._copyPass = new _e("copyPass", this._device, {
      inputs: ["color"],
      outputs: ["color"],
      autoUpdateOutputBuffer: !1,
      uniforms: [
        {
          label: "size",
          type: "vec2i",
          data: new Int32Array(2)
        }
      ],
      csMain: (
        /*wgsl*/
        `
if (any(globalId.xy >= vec2u(size))) {
  return;
}
let outIdx = i32(globalId.x + globalId.y * u32(size.x));
out_color[outIdx] = textureLoad(in_color, globalId.xy, 0);
`
      )
    }), this._inputPassAux.setOutputParams({
      color: { channels: 3 },
      albedo: { channels: 3 },
      normal: { channels: 3 }
    }), this._inputPassColor.setOutputParams({
      color: { channels: 3 }
    }), this._outputPass.setOutputParams({
      color: { channels: 4 }
    });
  }
  _updatePasses(t, e = !1) {
    if (this._isInputTexture === t && this._denoiseAlpha === e)
      return;
    this._isInputTexture = t, this._denoiseAlpha = e;
    const i = this._isHDR, n = Ci(this._hdrTransfer) + He;
    function o(u) {
      return t ? `textureLoad(in_${u}, vec2u(inputPosition), 0)` : `in_${u}[inIdx]`;
    }
    function a(u) {
      return (
        /* wgsl */
        `
let x = i32(globalId.x);
let y = i32(globalId.y);
if (x >= outputSize.x || y >= outputSize.y) {
  return;
}
let outIdx = y * outputSize.x + x;
let inputPosition = vec2i(x, y) + inputOffset;
// Padding is zero in network space, including when denoising inverted alpha.
if (any(inputPosition < vec2i(0)) || any(inputPosition >= inputSize)) {
  ${u.map((p) => `out_${p}[outIdx] = vec3f(0.0);`).join(`
  `)}
  return;
}
`
      );
    }
    const s = (
      /* wgsl */
      `
let inIdx = inputPosition.y * inputSize.x + inputPosition.x;
let col = ${o("color")};

${Si(i, e, "inputScale")}
out_color[outIdx] = color;
`
    );
    this._inputPassAux.setCSCode({
      csDefine: n,
      csMain: (
        /* wgsl */
        `
${a(["color", "albedo", "normal"])}
${s}
let alb = ${o("albedo")};
let nor = ${o("normal")};
// Normals arrive [0, 1]-encoded, so OIDN's [-1, 1] clamp becomes [0, 1].
out_normal[outIdx] = sanitize(nor.rgb, 0.0, 1.0);
out_albedo[outIdx] = sanitize(alb.rgb, 0.0, 1.0);
  `
      )
    }), this._inputPassColor.setCSCode({
      csDefine: n,
      csMain: (
        /* wgsl */
        `
${a(["color"])}
${s}
`
      )
    }), this._outputPass.setCSCode({
      csDefine: mn(this._hdrTransfer) + He,
      csMain: (
        /* wgsl */
        `
let x = i32(globalId.x);
let y = i32(globalId.y);
if (x >= outputSize.x || y >= outputSize.y) {
  return;
}
let inIdx = (y + inputOffset.y) * inputSize.x + x + inputOffset.x;
let outIdx = (y + outputOffset.y) * imageSize.x + x + outputOffset.x;
let col = in_color[inIdx];
let raw = ${t ? "textureLoad(in_raw, globalId.xy + vec2u(outputOffset), 0)" : "in_raw[outIdx]"};

// The network output may contain negative values or NaNs.
let denoised = sanitize(col.rgb, 0.0, ${i && !e ? "FLT_MAX" : "1.0"});
if (${e}) {
  out_color[outIdx] = vec4f(raw.rgb, 1.0 - denoised.r);
}
else if (${i}) {
  out_color[outIdx] = vec4f(
    vec3f(HDRInverse(denoised.r), HDRInverse(denoised.g), HDRInverse(denoised.b)) / inputScale,
    // Pick the alpha
    raw.a
  );
}
else {
  out_color[outIdx] = vec4f(denoised, raw.a);
}
`
      )
    });
  }
  setImageSize(t, e) {
    this._outputPass.setUniform("imageSize", new Int32Array([t, e])), this._outputPass.setSize(t, e), this._copyPass.setSize(t, e), this._copyPass.setUniform("size", new Int32Array([t, e]));
  }
  setInputTile(t) {
    const e = new Int32Array([t.width, t.height]);
    this._outputPass.setUniform("inputSize", e);
  }
  setOutputTile(t, e) {
    const i = this._outputPass, n = new Int32Array([t.width, t.height]), o = t.x - e.x, a = t.y - e.y;
    i.setUniform("outputSize", n), i.setUniform("inputOffset", new Int32Array([o, a])), i.setUniform(
      "outputOffset",
      new Int32Array([t.x, t.y])
    ), i.setExecuteSize(n[0], n[1]);
  }
  forward(t, e, i, n, o, a, s, u) {
    const l = n instanceof GPUTexture;
    this._updatePasses(l, s);
    const p = o && a ? this._inputPassAux : this._inputPassColor;
    p.setUniform("inputSize", new Int32Array([t, e])), p.setUniform("inputOffset", new Int32Array([i.x, i.y])), p.setUniform("outputSize", new Int32Array([i.width, i.height])), p.setSize(i.width, i.height);
    const c = u ?? this._device.createCommandEncoder();
    function d(h) {
      return h instanceof GPUTexture ? {
        texture: h,
        channels: 4
      } : {
        buffer: h,
        channels: 4
      };
    }
    return o && a ? this._inputPassAux.createPass(c, {
      color: d(n),
      albedo: d(o),
      normal: d(a)
    }) : this._inputPassColor.createPass(c, {
      color: d(n)
    }), u || this._device.queue.submit([c.finish()]), o && a ? {
      color: this._inputPassAux.getOutput("color"),
      albedo: this._inputPassAux.getOutput("albedo"),
      normal: this._inputPassAux.getOutput("normal")
    } : {
      color: this._inputPassColor.getOutput("color")
    };
  }
  forwardPacked(t, e, i, n, o, a, s, u = !1) {
    const l = this._device;
    this._updatePasses(!1, u);
    const p = `${n}/${e.length}/${u}`;
    let c = this._packedInputPipelines.get(p);
    if (!c) {
      const f = ["color", "albedo", "normal"].slice(0, e.length), y = f.flatMap((k) => ["r", "g", "b"].map((x) => `${k}.${x}`)), m = Math.ceil(y.length / 4), v = n === "fp16" ? "vec4<f16>" : "vec4f", $ = (
        /* wgsl */
        `
${n === "fp16" ? "enable f16;" : ""}
${Ci(this._hdrTransfer)}
${He}
struct Params {
  imageSize: vec2i,
  tileSize: vec2i,
  tileOffset: vec2i,
}
${f.map(
          (k, x) => `@group(0) @binding(${x}) var<storage, read> in_${k}: array<vec4f>;`
        ).join(`
`)}
@group(0) @binding(${f.length}) var<storage, read_write> outData: array<${v}>;
@group(0) @binding(${f.length + 1}) var<uniform> params: Params;

@compute @workgroup_size(${St}, ${St})
fn main(@builtin(global_invocation_id) gid: vec3u) {
  let xy = vec2i(gid.xy);
  if (any(xy >= params.tileSize)) { return; }
  let outIdx = (xy.y * params.tileSize.x + xy.x) * ${m};
  let position = xy + params.tileOffset;
  if (any(position < vec2i(0)) || any(position >= params.imageSize)) {
    ${Array.from({ length: m }, (k, x) => `outData[outIdx + ${x}] = ${v}(0.0);`).join(`
    `)}
    return;
  }
  let inIdx = position.y * params.imageSize.x + position.x;
  let col = in_color[inIdx];
  ${Si(this._isHDR, u, "1.0")}
  ${f.slice(1).map((k) => `let ${k} = sanitize(in_${k}[inIdx].rgb, 0.0, 1.0);`).join(`
  `)}
  ${Array.from({ length: m }, (k, x) => {
          const w = [0, 1, 2, 3].map((_) => y[x * 4 + _] ?? "0.0");
          return `outData[outIdx + ${x}] = ${v}(vec4f(${w.join(", ")}));`;
        }).join(`
  `)}
}`
      );
      c = l.createComputePipeline({
        label: "oidn/forward-packed",
        layout: "auto",
        compute: { module: l.createShaderModule({ code: $ }), entryPoint: "main" }
      }), this._packedInputPipelines.set(p, c);
    }
    const d = this._packedInputUniform ?? (this._packedInputUniform = l.createBuffer({
      label: "oidn/forward-packed/params",
      size: 6 * 4,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
    }));
    l.queue.writeBuffer(d, 0, new Int32Array([
      o,
      a,
      s.width,
      s.height,
      s.x,
      s.y
    ]));
    const h = l.createBindGroup({
      layout: c.getBindGroupLayout(0),
      entries: [...e, i, d].map((f, y) => ({
        binding: y,
        resource: { buffer: f }
      }))
    }), g = t.beginComputePass({ label: "oidn/forward-packed" });
    g.setPipeline(c), g.setBindGroup(0, h), g.dispatchWorkgroups(
      Math.ceil(s.width / St),
      Math.ceil(s.height / St)
    ), g.end();
  }
  inverse(t, e, i) {
    const n = this._device, o = i ?? n.createCommandEncoder(), a = this._outputPass;
    return a.createPass(o, {
      color: { buffer: t, channels: 4 },
      raw: e instanceof GPUBuffer ? { buffer: e, channels: 4 } : { texture: e, channels: 4 }
    }), i || this._device.queue.submit([o.finish()]), a.getOutput("color");
  }
  copyInputDataToOutput(t, e) {
    const i = e ?? this._device.createCommandEncoder(), o = this._outputPass.getOutput("color"), a = this._copyPass;
    t instanceof GPUTexture ? (a.setOutputBuffers({
      color: o
    }), a.createPass(i, {
      color: { texture: t, channels: 4 }
    })) : i.copyBufferToBuffer(
      t,
      0,
      o,
      0,
      o.size
    ), e || this._device.queue.submit([i.finish()]);
  }
  dispose() {
    var t;
    (t = this._packedInputUniform) == null || t.destroy(), this._packedInputPipelines.clear(), this._outputPass.dispose(), this._inputPassAux.dispose(), this._inputPassColor.dispose(), this._copyPass.dispose(!1);
  }
}
const yn = 256, vn = 432, _n = 16, xn = 16, J = 16;
function Gt(r, t) {
  return Math.ceil(r / t) * t;
}
function yr(r, t) {
  return Math.floor(r / t) * t;
}
function Mi(r, t, e) {
  const i = Math.round(e * r / t), n = Math.round((e + 1) * r / t);
  return { start: i, end: n };
}
function xe(r, t, e, i = 0) {
  const n = t - r, o = Math.max(
    i,
    Gt(n, J)
  );
  let a = r - Math.floor((o - n) / 2);
  return a = Pe(a, 0, Math.max(0, e - o)), { start: a, end: a + o };
}
function Ei(r, t, e, i) {
  if (!Number.isInteger(r) || r <= 0 || !Number.isInteger(t) || t <= 0)
    throw new Error("Tile grid dimensions must be positive integers");
  if (!Number.isFinite(e) || e <= 0)
    throw new Error("Maximum tile size must be positive");
  if (!Number.isFinite(i) || i < 0)
    throw new Error("Tile overlap must be non-negative");
  const n = Math.max(
    J,
    yr(e, J)
  ), o = Gt(i, J), a = Math.max(1, Math.ceil(r / n)), s = Math.max(1, Math.ceil(t / n)), u = [];
  let l = 0, p = 0;
  for (let g = 0; g < s; g++) {
    const f = Mi(t, s, g);
    for (let y = 0; y < a; y++) {
      const m = Mi(r, a, y), v = {
        start: y === 0 ? m.start : Math.max(0, m.start - o),
        end: y === a - 1 ? m.end : Math.min(r, m.end + o)
      }, $ = {
        start: g === 0 ? f.start : Math.max(0, f.start - o),
        end: g === s - 1 ? f.end : Math.min(t, f.end + o)
      }, k = xe(
        v.start,
        v.end,
        r
      ), x = xe(
        $.start,
        $.end,
        t
      ), w = {
        x: m.start,
        y: f.start,
        width: m.end - m.start,
        height: f.end - f.start
      }, _ = {
        x: k.start,
        y: x.start,
        width: k.end - k.start,
        height: x.end - x.start
      };
      l = Math.max(l, w.width), p = Math.max(p, w.height), u.push({ column: y, row: g, input: _, output: w });
    }
  }
  const c = () => new Set(
    u.map(({ input: g }) => `${g.width}x${g.height}`)
  );
  if (c().size > 2) {
    const g = Math.max(
      ...u.map(({ input: v }) => v.width)
    ), f = Math.max(
      ...u.map(({ input: v }) => v.height)
    ), y = u.reduce(
      (v, { input: $ }) => v + g * $.height,
      0
    ), m = u.reduce(
      (v, { input: $ }) => v + $.width * f,
      0
    );
    if (y <= m)
      for (const v of u) {
        const $ = xe(
          v.input.x,
          v.input.x + v.input.width,
          r,
          g
        );
        v.input.x = $.start, v.input.width = $.end - $.start;
      }
    else
      for (const v of u) {
        const $ = xe(
          v.input.y,
          v.input.y + v.input.height,
          t,
          f
        );
        v.input.y = $.start, v.input.height = $.end - $.start;
      }
  }
  const d = c(), h = u.reduce(
    (g, { input: f }) => g + f.width * f.height,
    0
  );
  return {
    columns: a,
    rows: s,
    overlap: o,
    maxOutputWidth: l,
    maxOutputHeight: p,
    inputPixelCount: h,
    inputShapeCount: d.size,
    tiles: u
  };
}
function Pe(r, t, e) {
  return Math.min(Math.max(r, t), e);
}
function wn(r, t) {
  const e = [...r].sort((i, n) => i - n);
  return e[Math.ceil(e.length * t) - 1];
}
class bn {
  constructor(t, e = !0) {
    b(this, "enabled");
    b(this, "maxTileSize");
    b(this, "minTileSize");
    b(this, "targetTileTimeMs");
    b(this, "_tileSize");
    b(this, "_adjustmentStep");
    b(this, "_smoothedTileTimeMs");
    b(this, "_completeExecutionsSinceChange", 0);
    const i = typeof e == "object" ? e : {};
    this.enabled = e !== !1, this.maxTileSize = Math.max(
      J,
      yr(t, J)
    ), this.minTileSize = Pe(
      Gt(i.minTileSize ?? yn, J),
      J,
      this.maxTileSize
    ), this.targetTileTimeMs = Math.max(
      1,
      i.targetTileTimeMs ?? _n
    ), this._adjustmentStep = Math.max(
      J,
      Gt(
        i.adjustmentStep ?? xn,
        J
      )
    ), this._tileSize = this.enabled ? Pe(
      Gt(
        i.initialTileSize ?? vn,
        J
      ),
      this.minTileSize,
      this.maxTileSize
    ) : this.maxTileSize;
  }
  get tileSize() {
    return this._tileSize;
  }
  /** Returns true when the next execution should use a different tile size. */
  observe(t) {
    if (!this.enabled || t.length === 0) return !1;
    const e = t.filter(
      (a) => Number.isFinite(a) && a >= 0
    );
    if (e.length === 0) return !1;
    const i = e.length >= 3 ? e.slice(1) : e, n = wn(i, 0.75);
    if (this._smoothedTileTimeMs = this._smoothedTileTimeMs === void 0 ? n : this._smoothedTileTimeMs * 0.65 + n * 0.35, this._completeExecutionsSinceChange++, this._completeExecutionsSinceChange < 2) return !1;
    let o = this._tileSize;
    return this._smoothedTileTimeMs > this.targetTileTimeMs * 1.25 ? o -= this._adjustmentStep : this._smoothedTileTimeMs < this.targetTileTimeMs * 0.65 && (o += this._adjustmentStep), o = Pe(
      Gt(o, J),
      this.minTileSize,
      this.maxTileSize
    ), o === this._tileSize ? !1 : (this._tileSize = o, this._smoothedTileTimeMs = void 0, this._completeExecutionsSinceChange = 0, !0);
  }
}
function E(r, t) {
  return {
    op: "conv2d",
    id: r,
    input: t,
    weight: `${r}.weight`,
    bias: `${r}.bias`,
    activation: "relu",
    padding: "same"
  };
}
function Mt(r, t) {
  return {
    op: "maxPool2d",
    id: r,
    input: t,
    size: 2,
    stride: 2,
    padding: "same"
  };
}
function Et(r, t) {
  return {
    op: "upsample2d",
    id: r,
    input: t,
    scale: 2,
    mode: "nearest"
  };
}
function At(r, t, e) {
  return {
    op: "concat",
    id: r,
    inputs: [t, e],
    axis: "channels"
  };
}
const kn = {
  schemaVersion: 1,
  id: "oidn-unet-small-v1",
  family: "oidn-unet-small",
  input: "input",
  output: "dec_conv0",
  receptiveField: 174,
  nodes: [
    E("enc_conv0", "input"),
    E("enc_conv1", "enc_conv0"),
    Mt("pool1", "enc_conv1"),
    E("enc_conv2", "pool1"),
    Mt("pool2", "enc_conv2"),
    E("enc_conv3", "pool2"),
    Mt("pool3", "enc_conv3"),
    E("enc_conv4", "pool3"),
    Mt("pool4", "enc_conv4"),
    E("enc_conv5a", "pool4"),
    E("enc_conv5b", "enc_conv5a"),
    Et("up4", "enc_conv5b"),
    At("concat4", "up4", "pool3"),
    E("dec_conv4a", "concat4"),
    E("dec_conv4b", "dec_conv4a"),
    Et("up3", "dec_conv4b"),
    At("concat3", "up3", "pool2"),
    E("dec_conv3a", "concat3"),
    E("dec_conv3b", "dec_conv3a"),
    Et("up2", "dec_conv3b"),
    At("concat2", "up2", "pool1"),
    E("dec_conv2a", "concat2"),
    E("dec_conv2b", "dec_conv2a"),
    Et("up1", "dec_conv2b"),
    At("concat1", "up1", "input"),
    E("dec_conv1a", "concat1"),
    E("dec_conv1b", "dec_conv1a"),
    E("dec_conv0", "dec_conv1b")
  ]
}, In = {
  schemaVersion: 1,
  id: "oidn-unet-large-v1",
  family: "oidn-unet-large",
  input: "input",
  output: "dec_conv1c",
  receptiveField: 202,
  nodes: [
    E("enc_conv1a", "input"),
    E("enc_conv1b", "enc_conv1a"),
    Mt("pool1", "enc_conv1b"),
    E("enc_conv2a", "pool1"),
    E("enc_conv2b", "enc_conv2a"),
    Mt("pool2", "enc_conv2b"),
    E("enc_conv3a", "pool2"),
    E("enc_conv3b", "enc_conv3a"),
    Mt("pool3", "enc_conv3b"),
    E("enc_conv4a", "pool3"),
    E("enc_conv4b", "enc_conv4a"),
    Mt("pool4", "enc_conv4b"),
    E("enc_conv5a", "pool4"),
    E("enc_conv5b", "enc_conv5a"),
    Et("up4", "enc_conv5b"),
    At("concat4", "up4", "pool3"),
    E("dec_conv4a", "concat4"),
    E("dec_conv4b", "dec_conv4a"),
    Et("up3", "dec_conv4b"),
    At("concat3", "up3", "pool2"),
    E("dec_conv3a", "concat3"),
    E("dec_conv3b", "dec_conv3a"),
    Et("up2", "dec_conv3b"),
    At("concat2", "up2", "pool1"),
    E("dec_conv2a", "concat2"),
    E("dec_conv2b", "dec_conv2a"),
    Et("up1", "dec_conv2b"),
    At("concat1", "up1", "input"),
    E("dec_conv1a", "concat1"),
    E("dec_conv1b", "dec_conv1a"),
    E("dec_conv1c", "dec_conv1b")
  ]
}, Tn = [
  kn,
  In
];
function vr(r) {
  const t = /* @__PURE__ */ new Set();
  for (const e of r.nodes)
    e.op === "conv2d" && (t.add(e.weight), t.add(e.bias));
  return t;
}
function Ai(r) {
  return r.desc.getByteSize();
}
function _r(r) {
  return [...r].sort().join(", ");
}
function xr(r, t = Tn) {
  const e = t.filter((i) => {
    const n = vr(i);
    return [...n].some((o) => !r.has(o)) ? !1 : i.allowAdditionalTensors === !0 || [...r.keys()].every((o) => n.has(o));
  });
  if (e.length === 1) return e[0];
  throw e.length > 1 ? new Error(
    `Ambiguous OIDN model topology: ${e.map((i) => i.id).join(", ")}`
  ) : new Error(
    `Unsupported OIDN model topology. TZA tensors: ${_r([...r.keys()])}`
  );
}
function Oi(r, t, e) {
  const i = r.get(t);
  if (!i)
    throw new Error(`Model ${e} is missing tensor ${t}`);
  if (i.data.byteLength !== Ai(i))
    throw new Error(
      `Tensor ${t} has ${i.data.byteLength} bytes, expected ${Ai(i)}`
    );
  return i;
}
function Bn(r, t = xr(r)) {
  if (t.schemaVersion !== 1)
    throw new Error(`Unsupported model descriptor schema ${t.schemaVersion}`);
  const e = vr(t);
  if (!t.allowAdditionalTensors) {
    const c = [...r.keys()].filter((d) => !e.has(d));
    if (c.length > 0)
      throw new Error(
        `Model ${t.id} has unexpected tensors: ${_r(c)}`
      );
  }
  const i = /* @__PURE__ */ new Map(), n = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Set([t.input]);
  let s, u;
  const l = (c, d) => {
    const h = i.get(c);
    if (h === void 0)
      throw new Error(
        `Model ${t.id} node ${d} reads unknown or forward value ${c}`
      );
    return h;
  };
  for (const c of t.nodes) {
    if (a.has(c.id))
      throw new Error(`Model ${t.id} produces duplicate value ${c.id}`);
    if (c.op === "conv2d") {
      const d = Oi(r, c.weight, t.id), h = Oi(r, c.bias, t.id), g = d.desc.dims;
      if (d.desc.layout !== "oihw" || g.length !== 4)
        throw new Error(`Tensor ${c.weight} must use OIHW layout`);
      if (g[2] !== 3 || g[3] !== 3)
        throw new Error(`Tensor ${c.weight} must use a 3x3 kernel`);
      if (h.desc.layout !== "x" || h.desc.dims.length !== 1)
        throw new Error(`Tensor ${c.bias} must be a one-dimensional bias`);
      if (h.desc.dims[0] !== g[0])
        throw new Error(
          `Tensor ${c.bias} has ${h.desc.dims[0]} channels, expected ${g[0]}`
        );
      if (d.desc.dataType !== h.desc.dataType)
        throw new Error(`Weight and bias dtype differ for ${c.id}`);
      if (u && u !== d.desc.dataType)
        throw new Error(`Mixed tensor dtypes are not supported by model ${t.id}`);
      u = d.desc.dataType, c.input === t.input && s === void 0 && (s = g[1], i.set(t.input, s));
      const f = l(c.input, c.id);
      if (f !== g[1])
        throw new Error(
          `Tensor ${c.weight} expects ${g[1]} input channels, but ${c.input} provides ${f}`
        );
      i.set(c.id, g[0]), n.set(c.id, {
        weight: d,
        bias: h,
        inputChannels: g[1],
        outputChannels: g[0],
        kernelHeight: g[2],
        kernelWidth: g[3]
      }), o.set(c.id, {
        inputChannels: g[1],
        outputChannels: g[0]
      });
    } else if (c.op === "concat") {
      if (c.inputs.length < 2)
        throw new Error(`Concat ${c.id} requires at least two inputs`);
      const d = c.inputs.reduce(
        (h, g) => h + l(g, c.id),
        0
      );
      i.set(c.id, d);
    } else
      i.set(c.id, l(c.input, c.id));
    a.add(c.id);
  }
  if (s === void 0 || u === void 0)
    throw new Error(`Model ${t.id} has no convolution reading its input`);
  const p = i.get(t.output);
  if (p === void 0)
    throw new Error(`Model ${t.id} output ${t.output} is not produced`);
  if (p !== 3)
    throw new Error(`Model ${t.id} must produce 3 channels, got ${p}`);
  return {
    spec: t,
    inputChannels: s,
    outputChannels: p,
    tensorDataType: u,
    channelsByValue: i,
    convChannels: o,
    convTensors: n
  };
}
function Pn(r) {
  return r.op === "concat" ? r.inputs : [r.input];
}
function Cn(r) {
  const t = /* @__PURE__ */ new Map();
  for (const e of r.nodes)
    for (const i of Pn(e)) {
      const n = t.get(i) ?? [];
      n.push(e), t.set(i, n);
    }
  return t;
}
function je(r, t, e) {
  const i = r.get(t);
  if (!(i === void 0 || i.length !== 1 || i[0].op !== e))
    return i[0];
}
function gi(r, t = {}) {
  var p;
  const e = r.spec, i = Cn(e), n = new Map(e.nodes.map((c) => [c.id, c])), o = /* @__PURE__ */ new Set(), a = /* @__PURE__ */ new Map();
  let s = 0, u = 0;
  if (t.fuseConvPool !== !1)
    for (const c of e.nodes) {
      if (c.op !== "conv2d" || c.activation !== "relu") continue;
      const d = je(i, c.id, "maxPool2d");
      !d || d.op !== "maxPool2d" || d.size !== 2 || d.stride !== 2 || t.fuseConvPoolLayers && !t.fuseConvPoolLayers.has(c.id) || (o.add(c.id), a.set(d.id, {
        op: "fusedConvReluMaxPool2d",
        id: d.id,
        input: c.input,
        conv: c,
        pool: d
      }), s++);
    }
  if (t.fuseUpsampleConcatConv !== !1)
    for (const c of e.nodes) {
      if (c.op !== "conv2d") continue;
      const d = n.get(c.input);
      if ((d == null ? void 0 : d.op) !== "concat" || d.inputs.length !== 2 || ((p = je(i, d.id, "conv2d")) == null ? void 0 : p.id) !== c.id) continue;
      const h = r.channelsByValue.get(d.inputs[0]);
      if (h === void 0 || h % 4 !== 0)
        continue;
      const g = d.inputs.map((y) => {
        var v;
        const m = n.get(y);
        return (m == null ? void 0 : m.op) === "upsample2d" && m.scale === 2 && m.mode === "nearest" && ((v = je(i, m.id, "concat")) == null ? void 0 : v.id) === d.id ? { value: m.input, upsample: m } : { value: y };
      });
      if (g.filter((y) => y.upsample).length === 1) {
        o.add(d.id);
        for (const y of d.inputs) {
          const m = n.get(y);
          (m == null ? void 0 : m.op) === "upsample2d" && o.add(m.id);
        }
        a.set(c.id, {
          op: "fusedUpsampleConcatConv2d",
          id: c.id,
          inputs: g,
          conv: c
        }), u++;
      }
    }
  const l = [];
  for (const c of e.nodes) {
    const d = a.get(c.id);
    d ? l.push(d) : o.has(c.id) || l.push(c);
  }
  return {
    spec: e,
    nodes: l,
    fusions: { convPool: s, upsampleConcatConv: u }
  };
}
function Sn(r) {
  return r.op === "concat" ? r.inputs : r.op === "fusedUpsampleConcatConv2d" ? r.inputs.map((t) => t.value) : [r.input];
}
function zi(r, t) {
  return r.width === t.width && r.height === t.height;
}
function Mn(r, t, e, i) {
  if (!Number.isInteger(t) || t <= 0 || !Number.isInteger(e) || e <= 0)
    throw new Error(`Invalid model input size ${t}x${e}`);
  const n = gi(r, i), o = { width: t, height: e, channels: r.inputChannels }, a = /* @__PURE__ */ new Map([
    [r.spec.input, o]
  ]), s = [], u = (c, d) => {
    const h = a.get(c);
    if (!h) throw new Error(`Planned node ${d} reads missing value ${c}`);
    return h;
  };
  for (const c of n.nodes) {
    let d;
    if (c.op === "conv2d") {
      const h = u(c.input, c.id);
      d = {
        width: h.width,
        height: h.height,
        channels: r.convChannels.get(c.id).outputChannels
      };
    } else if (c.op === "maxPool2d") {
      const h = u(c.input, c.id);
      d = {
        width: Math.ceil(h.width / 2),
        height: Math.ceil(h.height / 2),
        channels: h.channels
      };
    } else if (c.op === "upsample2d") {
      const h = u(c.input, c.id);
      d = {
        width: h.width * 2,
        height: h.height * 2,
        channels: h.channels
      };
    } else if (c.op === "concat") {
      const h = c.inputs.map((g) => u(g, c.id));
      if (h.some((g) => !zi(g, h[0])))
        throw new Error(`Concat ${c.id} has mismatched spatial shapes`);
      d = {
        width: h[0].width,
        height: h[0].height,
        channels: h.reduce((g, f) => g + f.channels, 0)
      };
    } else if (c.op === "fusedConvReluMaxPool2d") {
      const h = u(c.input, c.id);
      d = {
        width: Math.ceil(h.width / 2),
        height: Math.ceil(h.height / 2),
        channels: r.convChannels.get(c.conv.id).outputChannels
      };
    } else {
      const h = c.inputs.map((g) => {
        const f = u(g.value, c.id);
        return g.upsample ? { ...f, width: f.width * 2, height: f.height * 2 } : f;
      });
      if (h.some((g) => !zi(g, h[0])))
        throw new Error(`Fused decoder ${c.id} has mismatched spatial shapes`);
      d = {
        width: h[0].width,
        height: h[0].height,
        channels: r.convChannels.get(c.conv.id).outputChannels
      };
    }
    a.set(c.id, d), s.push(d);
  }
  const l = /* @__PURE__ */ new Map();
  n.nodes.forEach((c, d) => {
    for (const h of Sn(c)) l.set(h, d);
  }), l.set(r.spec.output, n.nodes.length);
  const p = n.nodes.map((c, d) => ({
    node: c,
    outputShape: s[d],
    lastUse: l.get(c.id) ?? d
  }));
  return { ...n, inputShape: o, valueShapes: a, plannedNodes: p };
}
const ot = {
  MAP_READ: 1,
  MAP_WRITE: 2,
  COPY_SRC: 4,
  COPY_DST: 8,
  INDEX: 16,
  VERTEX: 32,
  UNIFORM: 64,
  STORAGE: 128,
  INDIRECT: 256,
  QUERY_RESOLVE: 512
}, Wi = {
  READ: 1,
  WRITE: 2
}, xt = 8, Ut = xt + 2, wr = 3 * 3;
function Ni(r, t, e = !1) {
  const i = r === "fp16" ? 2 : 4, n = Ut * Ut * t, o = e ? wr * t * 4 : 0;
  return (n + o) * 4 * i;
}
function En(r) {
  return r === "fp16" ? "vec4<f16>" : "vec4<f32>";
}
function An(r) {
  return r === "fp16" ? `enable f16;
` : "";
}
function On(r, t, e) {
  const i = (n) => `${e}[weightBase + ${n}u]`;
  return r === "fp16" ? (
    /* wgsl */
    `
        let inputValue = vec4<f16>(${t});
        var partial = vec4<f16>(0.0h);
        partial = fma(${i(0)}, vec4<f16>(inputValue.x), partial);
        partial = fma(${i(1)}, vec4<f16>(inputValue.y), partial);
        partial = fma(${i(2)}, vec4<f16>(inputValue.z), partial);
        partial = fma(${i(3)}, vec4<f16>(inputValue.w), partial);
        acc += vec4<f32>(partial);
`
  ) : (
    /* wgsl */
    `
        let inputValue = vec4<f32>(${t});
        acc = fma(vec4<f32>(${i(0)}), vec4<f32>(inputValue.x), acc);
        acc = fma(vec4<f32>(${i(1)}), vec4<f32>(inputValue.y), acc);
        acc = fma(vec4<f32>(${i(2)}), vec4<f32>(inputValue.z), acc);
        acc = fma(vec4<f32>(${i(3)}), vec4<f32>(inputValue.w), acc);
`
  );
}
function zn(r, t, e, i = !1) {
  if (!Number.isInteger(e) || e < 1)
    throw new Error(`Final RGB shader requires positive input blocks, got ${e}`);
  const n = En(r), o = "vec4<f32>", a = Ut * Ut * e, s = wr * e * 4, u = t === "relu" ? "max(acc, vec4<f32>(0.0))" : "acc", l = On(
    r,
    "inputTile[patchBase + inputBlock]",
    i ? "weightTile" : "weights"
  );
  return (
    /* wgsl */
    `${An(r)}
struct Params {
  inputWidth: u32,
  inputHeight: u32,
  outputWidth: u32,
  outputHeight: u32,
  inputBlocks: u32,
  outputBlocks: u32,
}

@group(0) @binding(0) var<storage, read> inputData: array<${n}>;
@group(0) @binding(1) var<storage, read> weights: array<${n}>;
@group(0) @binding(2) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> outputData: array<${o}>;
@group(0) @binding(4) var<uniform> params: Params;

var<workgroup> inputTile: array<${n}, ${a}>;
${i ? `var<workgroup> weightTile: array<${n}, ${s}>;` : ""}

@compute @workgroup_size(${xt}, ${xt}, 1)
fn main(
  @builtin(local_invocation_id) localId: vec3<u32>,
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(workgroup_id) workgroupId: vec3<u32>
) {
  let localLinear = localId.y * ${xt}u + localId.x;
  for (
    var loadIndex = localLinear;
    loadIndex < ${a}u;
    loadIndex += ${xt * xt}u
  ) {
    let tilePixel = loadIndex / ${e}u;
    let inputBlock = loadIndex % ${e}u;
    let tileX = tilePixel % ${Ut}u;
    let tileY = tilePixel / ${Ut}u;
    let inputX = i32(workgroupId.x * ${xt}u + tileX) - 1;
    let inputY = i32(workgroupId.y * ${xt}u + tileY) - 1;
    var value = ${n}(0.0);
    if (
      inputX >= 0 && inputX < i32(params.inputWidth) &&
      inputY >= 0 && inputY < i32(params.inputHeight)
    ) {
      let inputIndex =
        (u32(inputY) * params.inputWidth + u32(inputX)) *
        ${e}u + inputBlock;
      value = inputData[inputIndex];
    }
    inputTile[loadIndex] = value;
  }

${i ? `  for (
    var loadIndex = localLinear;
    loadIndex < ${s}u;
    loadIndex += ${xt * xt}u
  ) {
    weightTile[loadIndex] = weights[loadIndex];
  }

` : ""}  // Out-of-range invocations must reach this barrier before returning.
  workgroupBarrier();

  let outputInBounds =
    gid.x < params.outputWidth &&
    gid.y < params.outputHeight &&
    gid.z < params.outputBlocks;
  if (!outputInBounds) {
    return;
  }

  var acc = bias[gid.z];
  for (var ky = 0u; ky < 3u; ky++) {
    let inputY = i32(gid.y) + i32(ky) - 1;
    if (inputY < 0 || inputY >= i32(params.inputHeight)) {
      continue;
    }
    for (var kx = 0u; kx < 3u; kx++) {
      let inputX = i32(gid.x) + i32(kx) - 1;
      if (inputX < 0 || inputX >= i32(params.inputWidth)) {
        continue;
      }
      let patchBase =
        ((localId.y + ky) * ${Ut}u + localId.x + kx) *
        ${e}u;
      for (var inputBlock = 0u; inputBlock < ${e}u; inputBlock++) {
        let weightBase =
          ((ky * 3u + kx) * ${e}u + inputBlock) * 4u;
        ${l}
      }
    }
  }

  let outputIndex =
    (gid.y * params.outputWidth + gid.x) * 1u + gid.z;
  outputData[outputIndex] = ${u};
}
`
  );
}
class br {
  constructor() {
    b(this, "_stats", /* @__PURE__ */ new Map());
  }
  track(t, e) {
    let i = this._stats.get(t);
    return i || (i = {
      created: 0,
      destroyed: 0,
      live: 0,
      peakLive: 0,
      resources: /* @__PURE__ */ new Set()
    }, this._stats.set(t, i)), i.resources.has(e) || (i.resources.add(e), i.created++, i.live++, i.peakLive = Math.max(i.peakLive, i.live)), e;
  }
  release(t, e, i) {
    if (!e) return !1;
    const n = this._stats.get(t);
    if (!(n != null && n.resources.delete(e))) return !1;
    try {
      i();
    } finally {
      n.destroyed++, n.live--;
    }
    return !0;
  }
  snapshot(t = 0) {
    let e = 0, i = 0, n = 0, o = 0;
    const a = {};
    for (const [s, u] of this._stats) {
      const l = {
        created: u.created,
        destroyed: u.destroyed,
        live: u.live,
        peakLive: u.peakLive
      };
      a[s] = l, e += l.live, i += l.created, n += l.destroyed, o += l.peakLive;
    }
    return { live: e, created: i, destroyed: n, peakLive: o, pending: t, byKind: a };
  }
}
const Ui = /* @__PURE__ */ new WeakMap();
function Wn(r) {
  let t = Ui.get(r);
  return t || (t = /* @__PURE__ */ new Map(), Ui.set(r, t)), t;
}
const tt = 8, fe = 8, V = 8, ht = V + 2, yt = 16, dt = 8, Dt = yt + 2, se = fe, ge = 8, mi = ge / 2;
function Ve(r, t) {
  return Dt * (t + 2) * (r + 1) * 8;
}
function ft(r) {
  const [t, e] = r.workgroupSize;
  return {
    workgroupX: t,
    workgroupY: e,
    rowsPerThread: r.rowsPerThread,
    tileM: e * r.rowsPerThread,
    tileNBlocks: t,
    // Keep the half partial accumulation grouping independent of tile tuning.
    tileKBlocks: fe
  };
}
function Ct(r) {
  const t = ft(r), e = r.sharedLayout === "padded" || r.sharedLayout === "padded-input", i = r.sharedLayout === "padded" || r.sharedLayout === "padded-weights";
  return {
    input: t.tileM * t.tileKBlocks + (e ? t.workgroupY : 0),
    weights: t.tileKBlocks * t.tileNBlocks * (i ? 5 : 4)
  };
}
function ee(r, t) {
  return t.sharedLayout === "padded" || t.sharedLayout === "padded-input" ? `(${r}) + (${r}) / ${t.rowsPerThread * fe}u` : r;
}
function $i(r, t) {
  return t.sharedLayout === "padded" || t.sharedLayout === "padded-weights" ? `(${r}) + (${r}) / 4u` : r;
}
function yi(r, t) {
  return Math.ceil(r / t) * t;
}
function A(r) {
  return Math.ceil(r / 4);
}
function Nn(r, t) {
  return r.width * r.height * A(r.channels) * 4 * t;
}
let ae;
function kr(r) {
  const t = r & 32768 ? -1 : 1, e = r >>> 10 & 31, i = r & 1023;
  return e === 0 ? t * i * 2 ** -24 : e === 31 ? i === 0 ? t * (1 / 0) : NaN : t * (1 + i / 1024) * 2 ** (e - 15);
}
const Di = new DataView(new ArrayBuffer(4));
function Ir(r) {
  Di.setFloat32(0, r);
  const t = Di.getUint32(0), e = t >>> 16 & 32768, i = t >>> 23 & 255, n = t & 8388607;
  if (i === 255)
    return e | 31744 | (n ? 512 : 0);
  const o = i - 127 + 15;
  if (o >= 31) return e | 31744;
  if (o <= 0) {
    if (o < -10) return e;
    const u = n | 8388608, l = 14 - o, p = u >>> l, c = u & (1 << l) - 1, d = 1 << l - 1, h = c > d || c === d && p & 1 ? p + 1 : p;
    return e | h;
  }
  const a = o << 10 | n >>> 13, s = n & 8191;
  return e | (s > 4096 || s === 4096 && a & 1 ? a + 1 : a);
}
function Un() {
  if (!ae) {
    ae = new Float32Array(65536);
    for (let r = 0; r < ae.length; r++)
      ae[r] = kr(r);
  }
  return ae;
}
function Se(r) {
  if (r.desc.dataType === "Float32")
    return new Float32Array(
      r.data.buffer,
      r.data.byteOffset,
      r.data.byteLength / 4
    );
  const t = new Uint16Array(
    r.data.buffer,
    r.data.byteOffset,
    r.data.byteLength / 2
  ), e = new Float32Array(t.length);
  if (t.length < 4096)
    for (let i = 0; i < t.length; i++)
      e[i] = kr(t[i]);
  else {
    const i = Un();
    for (let n = 0; n < t.length; n++)
      e[n] = i[t[n]];
  }
  return e;
}
function me(r, t, e, i) {
  const n = yi(e.byteLength, 4), o = r.createBuffer({
    label: t,
    size: n,
    usage: i,
    mappedAtCreation: !0
  });
  return new Uint8Array(o.getMappedRange()).set(e), o.unmap(), o;
}
function Li(r, t, e) {
  const i = new Uint32Array(yi(e.length, 4));
  return i.set(e), me(
    r,
    t,
    new Uint8Array(i.buffer, i.byteOffset, i.byteLength),
    ot.UNIFORM
  );
}
function Dn(r, t, e, i, n) {
  const o = A(e.inputChannels), a = A(e.outputChannels), s = a * e.kernelHeight * e.kernelWidth * o * 4 * 4, u = i === "fp16" && e.weight.desc.dataType === "Float16", l = i === "fp16" ? new Uint16Array(s) : void 0, p = l ? void 0 : new Float32Array(s), c = u ? new Uint16Array(
    e.weight.data.buffer,
    e.weight.data.byteOffset,
    e.weight.data.byteLength / 2
  ) : void 0, d = c ? void 0 : Se(e.weight);
  for (let f = 0; f < a; f++)
    for (let y = 0; y < e.kernelHeight; y++)
      for (let m = 0; m < e.kernelWidth; m++)
        for (let v = 0; v < o; v++)
          for (let $ = 0; $ < 4; $++) {
            const k = f * 4 + $;
            for (let x = 0; x < 4; x++) {
              const w = v * 4 + x, T = (n === "k-major" ? (((y * e.kernelWidth + m) * o + v) * a + f) * 16 : (((f * e.kernelHeight + y) * e.kernelWidth + m) * o + v) * 16) + x * 4 + $;
              if (k < e.outputChannels && w < e.inputChannels) {
                const B = ((k * e.inputChannels + w) * e.kernelHeight + y) * e.kernelWidth + m;
                l ? l[T] = c ? c[B] : Ir(d[B]) : p[T] = d[B];
              }
            }
          }
  const h = new Float32Array(a * 4);
  h.set(Se(e.bias));
  const g = me(
    r,
    `oidn/${t}/weights/${i}/${n}`,
    l ? new Uint8Array(l.buffer) : new Uint8Array(p.buffer),
    ot.STORAGE
  );
  try {
    return {
      weights: g,
      weightLayout: n,
      bias: me(
        r,
        `oidn/${t}/bias`,
        new Uint8Array(h.buffer),
        ot.STORAGE
      )
    };
  } catch (f) {
    throw g.destroy(), f;
  }
}
function X(r) {
  return r === "fp16" ? "vec4<f16>" : "vec4<f32>";
}
function vt(r) {
  return r === "fp16" ? `enable f16;
` : "";
}
function st(r, t) {
  return t === "fp16" ? `vec4<f16>(${r})` : r;
}
function gt(r, t) {
  return t === "relu" ? `max(${r}, vec4<f32>(0.0))` : r;
}
function $e(r, t, e) {
  return e === "fp32" ? (
    /* wgsl */
    `
let inputValue = vec4<f32>(${r});
let weightBase = ${t};
acc = fma(vec4<f32>(weights[weightBase]), vec4<f32>(inputValue.x), acc);
acc = fma(vec4<f32>(weights[weightBase + 1u]), vec4<f32>(inputValue.y), acc);
acc = fma(vec4<f32>(weights[weightBase + 2u]), vec4<f32>(inputValue.z), acc);
acc = fma(vec4<f32>(weights[weightBase + 3u]), vec4<f32>(inputValue.w), acc);
`
  ) : (
    /* wgsl */
    `
let inputValue = vec4<f16>(${r});
let weightBase = ${t};
var partial = vec4<f16>(0.0h);
partial = fma(weights[weightBase], vec4<f16>(inputValue.x), partial);
partial = fma(weights[weightBase + 1u], vec4<f16>(inputValue.y), partial);
partial = fma(weights[weightBase + 2u], vec4<f16>(inputValue.z), partial);
partial = fma(weights[weightBase + 3u], vec4<f16>(inputValue.w), partial);
acc += vec4<f32>(partial);
`
  );
}
function Ln(r, t, e) {
  const i = e === "fp16" ? "vec4<f16>" : "vec4<f32>", n = e === "fp16" ? `var partial = vec4<f16>(0.0h);
partial = fma(subgroupBroadcast(weights[weightBase], 0u), ${i}(inputValue.x), partial);
partial = fma(subgroupBroadcast(weights[weightBase + 1u], 0u), ${i}(inputValue.y), partial);
partial = fma(subgroupBroadcast(weights[weightBase + 2u], 0u), ${i}(inputValue.z), partial);
partial = fma(subgroupBroadcast(weights[weightBase + 3u], 0u), ${i}(inputValue.w), partial);
acc += vec4<f32>(partial);` : `acc = fma(subgroupBroadcast(weights[weightBase], 0u), vec4<f32>(inputValue.x), acc);
acc = fma(subgroupBroadcast(weights[weightBase + 1u], 0u), vec4<f32>(inputValue.y), acc);
acc = fma(subgroupBroadcast(weights[weightBase + 2u], 0u), vec4<f32>(inputValue.z), acc);
acc = fma(subgroupBroadcast(weights[weightBase + 3u], 0u), vec4<f32>(inputValue.w), acc);`;
  return (
    /* wgsl */
    `
let inputValue = ${i}(${r});
let weightBase = ${t};
${n}
`
  );
}
function Kt(r, t, e) {
  return r === "fp16" && (t.loadMode === "packed-all" || e && t.loadMode === "packed-weights");
}
function Lt(r, t) {
  return t ? `bitcast<vec4<f16>>(${r})` : r;
}
function vi(r, t) {
  const { rowsPerThread: e, tileNBlocks: i, tileKBlocks: n } = ft(t);
  if (!t.unrollRows || t.accumulationOrder === "row-major")
    return Rn(r, t);
  const o = `(tileK * ${i}u + localId.x) * ${t.sharedLayout === "padded" || t.sharedLayout === "padded-weights" ? 5 : 4}u`, a = Array.from({ length: e }, (u, l) => l), s = X(r);
  return (
    /* wgsl */
    `
    ${r === "fp16" ? a.map((u) => `var partial${u} = vec4<f16>(0.0h);`).join(`
    `) : ""}
    for (var tileK = 0u; tileK < ${n}u; tileK++) {
      let weightBase = ${o};
      let w0 = weightTile[weightBase];
      let w1 = weightTile[weightBase + 1u];
      let w2 = weightTile[weightBase + 2u];
      let w3 = weightTile[weightBase + 3u];
      ${a.map((u) => {
      const l = ee(`(localId.y * ${e}u + ${u}u) * ${n}u + tileK`, t), p = r === "fp16" ? `partial${u}` : `acc[${u}]`;
      return `let v${u} = inputTile[${l}];
      ` + ["x", "y", "z", "w"].map((c, d) => `${p} = fma(w${d}, ${s}(v${u}.${c}), ${p});`).join(`
      `);
    }).join(`
      `)}
    }
    ${r === "fp16" ? a.map((u) => `acc[${u}] += vec4<f32>(partial${u});`).join(`
    `) : ""}
`
  );
}
function Rn(r, t) {
  const { rowsPerThread: e, tileNBlocks: i, tileKBlocks: n } = ft(t), o = ee(`tileSpatial * ${n}u + tileK`, t), a = `(tileK * ${i}u + localId.x) * ${t.sharedLayout === "padded" || t.sharedLayout === "padded-weights" ? 5 : 4}u`;
  if (t.accumulationOrder === "row-major") {
    const s = X(r), u = r === "fp16" ? "partial" : "acc[row]";
    return (
      /* wgsl */
      `
    for (var row = 0u; row < ${e}u; row++) {
      ${r === "fp16" ? "var partial = vec4<f16>(0.0h);" : ""}
      let tileSpatial = localId.y * ${e}u + row;
      for (var tileK = 0u; tileK < ${n}u; tileK++) {
        let weightBase = ${a};
        let inputValue = inputTile[${o}];
        ${u} = fma(weightTile[weightBase], ${s}(inputValue.x), ${u});
        ${u} = fma(weightTile[weightBase + 1u], ${s}(inputValue.y), ${u});
        ${u} = fma(weightTile[weightBase + 2u], ${s}(inputValue.z), ${u});
        ${u} = fma(weightTile[weightBase + 3u], ${s}(inputValue.w), ${u});
      }
      ${r === "fp16" ? "acc[row] += vec4<f32>(partial);" : ""}
    }
`
    );
  }
  return r === "fp16" ? (
    /* wgsl */
    `
    var partial: array<vec4<f16>, ${e}>;
    for (var row = 0u; row < ${e}u; row++) {
      partial[row] = vec4<f16>(0.0h);
    }
    for (var tileK = 0u; tileK < ${n}u; tileK++) {
      let weightBase =
        ${a};
      for (var row = 0u; row < ${e}u; row++) {
        let tileSpatial =
          localId.y * ${e}u + row;
        let inputValue =
          inputTile[${o}];
        partial[row] = fma(
          weightTile[weightBase],
          vec4<f16>(inputValue.x),
          partial[row]
        );
        partial[row] = fma(
          weightTile[weightBase + 1u],
          vec4<f16>(inputValue.y),
          partial[row]
        );
        partial[row] = fma(
          weightTile[weightBase + 2u],
          vec4<f16>(inputValue.z),
          partial[row]
        );
        partial[row] = fma(
          weightTile[weightBase + 3u],
          vec4<f16>(inputValue.w),
          partial[row]
        );
      }
    }
    for (var row = 0u; row < ${e}u; row++) {
      acc[row] += vec4<f32>(partial[row]);
    }
`
  ) : (
    /* wgsl */
    `
    for (var tileK = 0u; tileK < ${n}u; tileK++) {
      let weightBase =
        ${a};
      for (var row = 0u; row < ${e}u; row++) {
        let tileSpatial =
          localId.y * ${e}u + row;
        let inputValue =
          inputTile[${o}];
        acc[row] = fma(
          weightTile[weightBase],
          vec4<f32>(inputValue.x),
          acc[row]
        );
        acc[row] = fma(
          weightTile[weightBase + 1u],
          vec4<f32>(inputValue.y),
          acc[row]
        );
        acc[row] = fma(
          weightTile[weightBase + 2u],
          vec4<f32>(inputValue.z),
          acc[row]
        );
        acc[row] = fma(
          weightTile[weightBase + 3u],
          vec4<f32>(inputValue.w),
          acc[row]
        );
      }
    }
`
  );
}
function Xn(r, t, e, i, n) {
  const o = X(r), a = X(r), s = X(t), u = st(
    gt("acc", e),
    t
  );
  return (
    /* wgsl */
    `${vt(r)}
struct Params {
  inputWidth: u32,
  inputHeight: u32,
  outputWidth: u32,
  outputHeight: u32,
  inputBlocks: u32,
  outputBlocks: u32,
}

@group(0) @binding(0) var<storage, read> inputData: array<${o}>;
@group(0) @binding(1) var<storage, read> weights: array<${a}>;
@group(0) @binding(2) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> outputData: array<${s}>;
@group(0) @binding(4) var<uniform> params: Params;

@compute @workgroup_size(${tt}, ${tt}, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= params.outputWidth || gid.y >= params.outputHeight || gid.z >= ${n}u) {
    return;
  }
  var acc = bias[gid.z];
  for (var ky = 0u; ky < 3u; ky++) {
    let inputY = i32(gid.y) + i32(ky) - 1;
    if (inputY < 0 || inputY >= i32(params.inputHeight)) { continue; }
    for (var kx = 0u; kx < 3u; kx++) {
      let inputX = i32(gid.x) + i32(kx) - 1;
      if (inputX < 0 || inputX >= i32(params.inputWidth)) { continue; }
      let pixelBase = (u32(inputY) * params.inputWidth + u32(inputX)) * ${i}u;
      for (var inputBlock = 0u; inputBlock < ${i}u; inputBlock++) {
        ${$e(
      "inputData[pixelBase + inputBlock]",
      `((((gid.z * 3u + ky) * 3u + kx) * ${i}u + inputBlock) * 4u)`,
      r
    )}
      }
    }
  }
  let outputIndex = (gid.y * params.outputWidth + gid.x) * ${n}u + gid.z;
  outputData[outputIndex] = ${u};
}
`
  );
}
function Yn(r, t, e, i, n) {
  const o = X(r), a = X(r), s = X(t), u = st(
    gt("acc", e),
    t
  );
  return (
    /* wgsl */
    `${vt(r)}
enable subgroups;
struct Params {
  inputWidth: u32,
  inputHeight: u32,
  outputWidth: u32,
  outputHeight: u32,
  inputBlocks: u32,
  outputBlocks: u32,
}
@group(0) @binding(0) var<storage, read> inputData: array<${o}>;
@group(0) @binding(1) var<storage, read> weights: array<${a}>;
@group(0) @binding(2) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> outputData: array<${s}>;
@group(0) @binding(4) var<uniform> params: Params;

@compute @workgroup_size(${tt}, ${tt}, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let outputInBounds =
    gid.x < params.outputWidth && gid.y < params.outputHeight;
  var acc = bias[gid.z];
  for (var ky = 0u; ky < 3u; ky++) {
    let inputY = i32(gid.y) + i32(ky) - 1;
    let clampedY = u32(clamp(inputY, 0, i32(params.inputHeight) - 1));
    for (var kx = 0u; kx < 3u; kx++) {
      let inputX = i32(gid.x) + i32(kx) - 1;
      let clampedX = u32(clamp(inputX, 0, i32(params.inputWidth) - 1));
      let inputInBounds =
        outputInBounds && inputX >= 0 && inputY >= 0 &&
        inputX < i32(params.inputWidth) && inputY < i32(params.inputHeight);
      let pixelBase =
        (clampedY * params.inputWidth + clampedX) * ${i}u;
      for (var inputBlock = 0u; inputBlock < ${i}u; inputBlock++) {
        ${Ln(
      `select(${o}(0.0), inputData[pixelBase + inputBlock], inputInBounds)`,
      `((((gid.z * 3u + ky) * 3u + kx) * ${i}u + inputBlock) * 4u)`,
      r
    )}
      }
    }
  }
  if (outputInBounds) {
    let outputIndex =
      (gid.y * params.outputWidth + gid.x) * ${n}u + gid.z;
    outputData[outputIndex] = ${u};
  }
}
`
  );
}
function Fn(r, t, e, i, n) {
  const o = X(r), a = X(t), s = st(
    gt("acc", e),
    t
  ), u = ht * ht * i, l = V * V;
  return (
    /* wgsl */
    `${vt(r)}
struct Params {
  inputWidth: u32,
  inputHeight: u32,
  outputWidth: u32,
  outputHeight: u32,
  inputBlocks: u32,
  outputBlocks: u32,
}
@group(0) @binding(0) var<storage, read> inputData: array<${o}>;
@group(0) @binding(1) var<storage, read> weights: array<${o}>;
@group(0) @binding(2) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> outputData: array<${a}>;
@group(0) @binding(4) var<uniform> params: Params;

var<workgroup> inputPatch: array<${o}, ${u}>;

@compute @workgroup_size(${V}, ${V}, 1)
fn main(
  @builtin(local_invocation_id) localId: vec3<u32>,
  @builtin(workgroup_id) workgroupId: vec3<u32>
) {
  let localLinear =
    localId.y * ${V}u + localId.x;
  for (
    var loadIndex = localLinear;
    loadIndex < ${u}u;
    loadIndex += ${l}u
  ) {
    let patchPixel = loadIndex / ${i}u;
    let inputBlock = loadIndex % ${i}u;
    let patchX = patchPixel % ${ht}u;
    let patchY = patchPixel / ${ht}u;
    let inputX =
      i32(workgroupId.x * ${V}u + patchX) - 1;
    let inputY =
      i32(workgroupId.y * ${V}u + patchY) - 1;
    var value = ${o}(0.0);
    if (
      inputX >= 0 && inputX < i32(params.inputWidth) &&
      inputY >= 0 && inputY < i32(params.inputHeight)
    ) {
      let inputIndex =
        (u32(inputY) * params.inputWidth + u32(inputX)) *
        ${i}u + inputBlock;
      value = inputData[inputIndex];
    }
    inputPatch[loadIndex] = value;
  }
  workgroupBarrier();

  let outputX =
    workgroupId.x * ${V}u + localId.x;
  let outputY =
    workgroupId.y * ${V}u + localId.y;
  let outputBlock = workgroupId.z;
  if (
    outputX >= params.outputWidth || outputY >= params.outputHeight ||
    outputBlock >= ${n}u
  ) {
    return;
  }

  var acc = bias[outputBlock];
  for (var ky = 0u; ky < 3u; ky++) {
    for (var kx = 0u; kx < 3u; kx++) {
      let patchBase =
        ((localId.y + ky) * ${ht}u + localId.x + kx) *
        ${i}u;
      for (var inputBlock = 0u; inputBlock < ${i}u; inputBlock++) {
        ${$e(
      "inputPatch[patchBase + inputBlock]",
      `((((outputBlock * 3u + ky) * 3u + kx) * ${i}u + inputBlock) * 4u)`,
      r
    )}
      }
    }
  }
  let outputIndex =
    (outputY * params.outputWidth + outputX) * ${n}u + outputBlock;
  outputData[outputIndex] = ${s};
}
`
  );
}
function Hn(r, t, e) {
  const i = ge, n = mi, o = yt * e / 4 * n, a = Dt * (e + 2), s = r + 1, u = r / se, l = [0, 1, 2, 3], p = [0, 1], c = ["x", "y", "z", "w"], d = p.flatMap((v) => l.map(
    ($) => `var acc${v}${$} = bias[outputBlock + ${v}u];`
  )).join(`
  `), h = p.flatMap((v) => l.map(
    ($) => `var partial${v}${$} = vec4<f16>(0.0h);`
  )).join(`
      `), g = l.map(
    (v) => `let v${v} = halo[patchBase + ${(v % 2 + Math.floor(v / 2) * Dt) * s}u];`
  ).join(`
        `), f = p.map(
    (v) => `let weightBase${v} = ((outputBlock + ${v}u) * ${9 * r}u + tap * ${r}u + chunk * ${se}u + b) * 4u;
        ` + c.map(
      ($, k) => `let w${v}${k} = weights[weightBase${v} + ${k}u];
        ` + l.map(
        (x) => `partial${v}${x} = fma(w${v}${k}, vec4<f16>(v${x}.${$}), partial${v}${x});`
      ).join(`
        `)
    ).join(`
        `)
  ).join(`
        `), y = p.flatMap((v) => l.map(
    ($) => `acc${v}${$} += vec4f(partial${v}${$});`
  )).join(`
      `), m = t ? (
    /* wgsl */
    `
  let position = origin / 2u;
  if (position.x < params.outputWidth && position.y < params.outputHeight) {
    let index = (position.y * params.outputWidth + position.x) * ${i}u + outputBlock;
    let right = origin.x + 1u < params.inputWidth;
    let bottom = origin.y + 1u < params.inputHeight;
    ${p.map((v) => `outputData[index + ${v}u] = vec4<f16>(max(max(max(acc${v}0, vec4f(0.0)),
      select(vec4f(0.0), acc${v}1, right)), max(select(vec4f(0.0), acc${v}2, bottom),
      select(vec4f(0.0), acc${v}3, right && bottom))));`).join(`
    `)}
  }`
  ) : l.map((v) => (
    /* wgsl */
    `
  let position${v} = origin + vec2u(${v % 2}u, ${Math.floor(v / 2)}u);
  if (position${v}.x < params.outputWidth && position${v}.y < params.outputHeight) {
    let index = (position${v}.y * params.outputWidth + position${v}.x) * ${i}u + outputBlock;
    ${p.map(($) => `outputData[index + ${$}u] = vec4<f16>(max(acc${$}${v}, vec4f(0.0)));`).join(`
    `)}
  }`
  )).join("");
  return (
    /* wgsl */
    `enable f16;
struct Params {
  inputWidth: u32,
  inputHeight: u32,
  outputWidth: u32,
  outputHeight: u32,
}
@group(0) @binding(0) var<storage, read> inputData: array<vec4<f16>>;
@group(0) @binding(1) var<storage, read> weights: array<vec4<f16>>;
@group(0) @binding(2) var<storage, read> bias: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> outputData: array<vec4<f16>>;
@group(0) @binding(4) var<uniform> params: Params;

var<workgroup> halo: array<vec4<f16>, ${a * s}>;

@compute @workgroup_size(${yt / 2}, ${e / 2}, ${n})
fn main(
  @builtin(local_invocation_id) localId: vec3u,
  @builtin(local_invocation_index) localIndex: u32,
  @builtin(workgroup_id) groupId: vec3u,
) {
  let tile = groupId.xy * vec2u(${yt}u, ${e}u);
  let localOrigin = localId.xy * 2u;
  let origin = tile + localOrigin;
  let outputBlock = localId.z * 2u;
  ${d}
  for (var i = localIndex; i < ${a * r}u; i += ${o}u) {
    let pixel = i / ${r}u;
    let channel = i % ${r}u;
    let xy = vec2i(tile + vec2u(pixel % ${Dt}u, pixel / ${Dt}u)) - vec2i(1);
    var value = vec4<f16>(0.0h);
    if (all(xy >= vec2i(0)) && xy.x < i32(params.inputWidth) && xy.y < i32(params.inputHeight)) {
      let offset = (u32(xy.y) * params.inputWidth + u32(xy.x)) * ${r}u;
      value = inputData[offset + channel];
    }
    halo[pixel * ${s}u + channel] = value;
  }
  workgroupBarrier();
  for (var tap = 0u; tap < 9u; tap++) {
    let tapPosition = localOrigin + vec2u(tap % 3u, tap / 3u);
    let patchStart = (tapPosition.y * ${Dt}u + tapPosition.x) * ${s}u;
    for (var chunk = 0u; chunk < ${u}u; chunk++) {
      ${h}
      for (var b = 0u; b < ${se}u; b++) {
        let patchBase = patchStart + chunk * ${se}u + b;
        ${g}
        ${f}
      }
      ${y}
    }
  }
  ${m}
}
`
  );
}
function Gn(r, t) {
  const e = ge, i = yt / 2 + 2, n = dt / 2 + 2, o = Dt, a = dt + 2, s = yt * dt / 4 * mi, u = [0, 1, 2, 3], l = [0, 1], p = ["x", "y", "z", "w"], c = r + 1, d = t + 1, h = (y) => {
    const m = y ? i : o, v = y ? n : a, $ = y ? t : r, k = y ? d : c, x = y ? "up" : "skip", w = y ? "upHalo" : "skipHalo";
    return `
      for (var i = localIndex; i < ${m * v * $}u; i += ${s}u) {
        let pixel = i / ${$}u;
        let block = i % ${$}u;
        let xy = vec2i(tile${y ? " / 2u" : ""} + vec2u(pixel % ${m}u, pixel / ${m}u)) - vec2i(1);
        var v = vec4<f16>(0.0h);
        if (all(xy >= vec2i(0)) && xy.x < i32(params.${x}Width) && xy.y < i32(params.${x}Height)) {
          v = ${x}Input[(u32(xy.y) * params.${x}Width + u32(xy.x)) * ${$}u + block];
        }
        ${w}[pixel * ${k}u + block] = v;
      }`;
  }, g = (y) => {
    const m = y ? t : r, v = (y ? 4 : 9) * m, $ = 4 * t * e * 4, k = y ? 0 : Vt * t * e * 4, x = u.map((_) => {
      const T = _ % 2, B = Math.floor(_ / 2);
      return y ? `let v${_} = upHalo[((localId.y + tap / 2u + ${B}u) * ${i}u + localId.x + tap % 2u + ${T}u) * ${d}u + channel];` : `let v${_} = skipHalo[((localId.y * 2u + tap / 3u + ${B}u) * ${o}u + localId.x * 2u + tap % 3u + ${T}u) * ${c}u + channel];`;
    }).join(`
        `), w = l.map((_) => p.map((T, B) => {
      const C = `weightBase${_}`, P = u.map((I) => {
        const S = y ? `weights[${C} + ${B + I * $}u]` : `w${_}${B}`;
        return `partial${_}${I} = fma(${S}, vec4<f16>(v${I}.${T}), partial${_}${I});`;
      }).join(`
        `);
      return y ? P : `let w${_}${B} = weights[${C} + ${B}u];
        ${P}`;
    }).join(`
        `)).join(`
        `);
    return `
      for (var kBase = 0u; kBase < ${v}u; kBase += ${fe}u) {
        ${l.flatMap((_) => u.map((T) => `var partial${_}${T} = vec4<f16>(0.0h);`)).join(`
        `)}
        for (var k = kBase; k < min(kBase + ${fe}u, ${v}u); k++) {
          let tap = k / ${m}u;
          let channel = k % ${m}u;
          ${x}
          let weightBase0 = (k * ${e}u + outputBlock) * 4u + ${k}u;
          let weightBase1 = weightBase0 + 4u;
          ${w}
        }
        ${l.flatMap((_) => u.map((T) => `acc${_}${T} += vec4f(partial${_}${T});`)).join(`
        `)}
      }`;
  }, f = u.map((y) => `
    let p${y} = xy + vec2u(${y % 2}u, ${Math.floor(y / 2)}u);
    if (p${y}.x < params.outputWidth && p${y}.y < params.outputHeight) {
      let dst = (p${y}.y * params.outputWidth + p${y}.x) * ${e}u + outputBlock;
      ${l.map((m) => `outData[dst + ${m}u] = vec4<f16>(max(acc${m}${y}, vec4f(0.0)));`).join(`
      `)}
    }`).join("");
  return (
    /* wgsl */
    `enable f16;
struct Params {
  outputWidth: u32, outputHeight: u32, outputBlocks: u32, inputBlocks: u32,
  upWidth: u32, upHeight: u32, skipWidth: u32, skipHeight: u32,
}
@group(0) @binding(0) var<storage, read> upInput: array<vec4<f16>>;
@group(0) @binding(1) var<storage, read> skipInput: array<vec4<f16>>;
@group(0) @binding(2) var<storage, read> weights: array<vec4<f16>>;
@group(0) @binding(3) var<storage, read> bias: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> outData: array<vec4<f16>>;
@group(0) @binding(5) var<uniform> params: Params;
var<workgroup> upHalo: array<vec4<f16>, ${i * n * d}>;
var<workgroup> skipHalo: array<vec4<f16>, ${o * a * c}>;
@compute @workgroup_size(${yt / 2}, ${dt / 2}, ${e / 2})
fn main(@builtin(local_invocation_id) localId: vec3u, @builtin(local_invocation_index) localIndex: u32,
        @builtin(workgroup_id) groupId: vec3u) {
  let tile = groupId.xy * vec2u(${yt}u, ${dt}u);
  let xy = tile + localId.xy * 2u;
  let outputBlock = 2u * localId.z;
  ${h(!0)}
  ${h(!1)}
  workgroupBarrier();
  ${l.flatMap((y) => u.map((m) => `var acc${y}${m} = bias[outputBlock + ${y}u];`)).join(`
  `)}
  ${g(!0)}
  ${g(!1)}
  ${f}
}`
  );
}
function Tr(r, t, e, i) {
  const { workgroupX: n, workgroupY: o, tileM: a, tileKBlocks: s } = ft(e), u = t ? "params.outputWidth" : "params.inputWidth", l = t ? "params.outputHeight" : "params.inputHeight", p = e.addressMode === "base-offset", c = i ? i.blocks.map(
    (h, g) => `cachedBase${g}[load] = (${g === i.upsampled ? "y / 2u" : "y"} * params.source${g}Width + ${g === i.upsampled ? "x / 2u" : "x"}) * ${h}u;`
  ).join(`
    `) : `cachedBase0[load] = (y * params.inputWidth + x) * ${r}u;`, d = a * s / (n * o);
  return (
    /* wgsl */
    `
  ${p ? `var cachedBase0: array<u32, ${d}>;
  ${i ? `var cachedBase1: array<u32, ${d}>;` : ""}` : `var cachedX: array<u32, ${d}>;
  var cachedY: array<u32, ${d}>;`}
  var cachedMask: array<u32, ${d}>;
  for (var load = 0u; load < ${d}u; load++) {
    let loadIndex = localLinear + load * ${n * o}u;
    let spatial = workgroupId.x * ${a}u + loadIndex / ${s}u;
    let x = spatial % params.outputWidth;
    let y = spatial / params.outputWidth;
    ${p ? c : `cachedX[load] = x;
    cachedY[load] = y;`}
    let columns =
      select(0u, 0x049u, x > 0u && x - 1u < ${u}) |
      select(0u, 0x092u, x < ${u}) |
      select(0u, 0x124u, x + 1u < ${u});
    let rows =
      select(0u, 0x007u, y > 0u && y - 1u < ${l}) |
      select(0u, 0x038u, y < ${l}) |
      select(0u, 0x1c0u, y + 1u < ${l});
    cachedMask[load] = select(0u, columns & rows, spatial < spatialCount)${p && i ? " | ((x & 1u) << 9u) | ((y & 1u) << 10u)" : ""};
  }
  var channelBlock = (localLinear % ${s}u) % ${r}u;
  var filterPosition = (localLinear % ${s}u) / ${r}u;
`
  );
}
function Br(r, t) {
  const { tileKBlocks: e } = ft(t);
  return (
    /* wgsl */
    `
    channelBlock += ${e % r}u;
    let carry = channelBlock >= ${r}u;
    channelBlock -= select(0u, ${r}u, carry);
    filterPosition += ${Math.floor(e / r)}u + select(0u, 1u, carry);
`
  );
}
function Ce(r, t, e) {
  const { workgroupX: i, workgroupY: n, tileM: o, tileKBlocks: a } = ft(e);
  return (
    /* wgsl */
    `
    let inputBlock = channelBlock;
    let kernelY = filterPosition / 3u;
    let kernelX = filterPosition % 3u;
    for (var load = 0u; load < ${o * a / (i * n)}u; load++) {
      let loadIndex = localLinear + load * ${i * n}u;
      var value = ${r}(0.0);
      if (filterPosition < 9u && (cachedMask[load] & (1u << filterPosition)) != 0u) {
        ${e.addressMode === "base-offset" ? "" : `let inputX = i32(cachedX[load]) + i32(kernelX) - 1;
        let inputY = i32(cachedY[load]) + i32(kernelY) - 1;`}
        ${t}
      }
      inputTile[${ee("loadIndex", e)}] = value;
    }
`
  );
}
function jn(r, t, e, i, n, o) {
  const { workgroupX: a, workgroupY: s, rowsPerThread: u, tileM: l, tileNBlocks: p, tileKBlocks: c } = ft(o), { addressMode: d, weightLayout: h } = o, g = X(r), f = X(t), y = Kt(r, o, !1), m = Kt(r, o, !0), v = y ? "vec2<u32>" : g, $ = m ? "vec2<u32>" : g, k = st(
    gt("acc", e),
    t
  ), x = a * s, w = l * c, _ = c * p * 4;
  return (
    /* wgsl */
    `${vt(r)}
struct Params {
  inputWidth: u32,
  inputHeight: u32,
  outputWidth: u32,
  outputHeight: u32,
  inputBlocks: u32,
  outputBlocks: u32,
}
@group(0) @binding(0) var<storage, read> inputData: array<${v}>;
@group(0) @binding(1) var<storage, read> weights: array<${$}>;
@group(0) @binding(2) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> outputData: array<${f}>;
@group(0) @binding(4) var<uniform> params: Params;

var<workgroup> inputTile: array<${g}, ${Ct(o).input}>;
var<workgroup> weightTile: array<${g}, ${Ct(o).weights}>;

@compute @workgroup_size(${a}, ${s}, 1)
fn main(
  @builtin(local_invocation_id) localId: vec3<u32>,
  @builtin(workgroup_id) workgroupId: vec3<u32>
) {
  let spatialBase =
    workgroupId.x * ${l}u +
    localId.y * ${u}u;
  let outputBlock =
    workgroupId.y * ${p}u + localId.x;
  let spatialCount = params.outputWidth * params.outputHeight;
  var acc: array<vec4<f32>, ${u}>;
  if (outputBlock < ${n}u) {
    for (var row = 0u; row < ${u}u; row++) {
      acc[row] = bias[outputBlock];
    }
  }

  let localLinear =
    localId.y * ${a}u + localId.x;
  ${d !== "analytic" ? Tr(i, !1, o) : ""}
  let totalK = ${i * 9}u;
  for (var kBase = 0u; kBase < totalK; kBase += ${c}u) {
    ${d !== "analytic" ? Ce(g, `
        ${d === "base-offset" ? `let offset = (i32(kernelY) - 1) * i32(params.inputWidth) + i32(kernelX) - 1;
        let inputIndex = cachedBase0[load] + u32(offset * ${i}) + inputBlock;` : `let inputIndex = (u32(inputY) * params.inputWidth + u32(inputX)) *
          ${i}u + inputBlock;`}
        value = ${Lt("inputData[inputIndex]", y)};
    `, o) : (
      /* wgsl */
      `
    for (
      var loadIndex = localLinear;
      loadIndex < ${w}u;
      loadIndex += ${x}u
    ) {
      let tileSpatial = loadIndex / ${c}u;
      let tileK = loadIndex % ${c}u;
      let inputSpatialIndex =
        workgroupId.x * ${l}u + tileSpatial;
      let kIndex = kBase + tileK;
      var value = ${g}(0.0);
      if (inputSpatialIndex < spatialCount && kIndex < totalK) {
        let outputY = inputSpatialIndex / params.outputWidth;
        let outputX = inputSpatialIndex % params.outputWidth;
        let inputBlock = kIndex % ${i}u;
        let kernelIndex = kIndex / ${i}u;
        let kernelY = kernelIndex / 3u;
        let kernelX = kernelIndex % 3u;
        let inputY = i32(outputY) + i32(kernelY) - 1;
        let inputX = i32(outputX) + i32(kernelX) - 1;
        if (
          inputY >= 0 && inputY < i32(params.inputHeight) &&
          inputX >= 0 && inputX < i32(params.inputWidth)
        ) {
          let inputIndex =
            (u32(inputY) * params.inputWidth + u32(inputX)) *
            ${i}u + inputBlock;
          value = ${Lt("inputData[inputIndex]", y)};
        }
      }
      inputTile[${ee("loadIndex", o)}] = value;
    }
    `
    )}

    for (
      var loadIndex = localLinear;
      loadIndex < ${_}u;
      loadIndex += ${x}u
    ) {
      let tileK = loadIndex / ${p * 4}u;
      let outputRemainder = loadIndex % ${p * 4}u;
      let tileOutputBlock = outputRemainder / 4u;
      let outputLane = outputRemainder % 4u;
      let loadedOutputBlock =
        workgroupId.y * ${p}u + tileOutputBlock;
      let kIndex = kBase + tileK;
      var value = ${g}(0.0);
      if (loadedOutputBlock < ${n}u && kIndex < totalK) {
        ${h === "k-major" ? (
      /* wgsl */
      `
        let weightIndex = (kIndex * ${n}u + loadedOutputBlock) * 4u + outputLane;
        `
    ) : d !== "analytic" ? (
      /* wgsl */
      `
        let weightIndex = (loadedOutputBlock * ${i * 9}u + kIndex) * 4u + outputLane;
        `
    ) : (
      /* wgsl */
      `
        let inputBlock = kIndex % ${i}u;
        let kernelIndex = kIndex / ${i}u;
        let kernelY = kernelIndex / 3u;
        let kernelX = kernelIndex % 3u;
        let weightIndex =
          ((((loadedOutputBlock * 3u + kernelY) * 3u + kernelX) *
            ${i}u + inputBlock) * 4u + outputLane);
        `
    )}
        value = ${Lt("weights[weightIndex]", m)};
      }
      weightTile[${$i("loadIndex", o)}] = value;
    }

    workgroupBarrier();
    ${vi(r, o)}
    workgroupBarrier();
    ${d !== "analytic" ? Br(i, o) : ""}
  }

  if (outputBlock < ${n}u) {
    for (var row = 0u; row < ${u}u; row++) {
      let spatialIndex = spatialBase + row;
      if (spatialIndex < spatialCount) {
        let outputIndex = spatialIndex * ${n}u + outputBlock;
        outputData[outputIndex] = ${k.replaceAll("acc", "acc[row]")};
      }
    }
  }
}
`
  );
}
function Vn(r, t, e, i) {
  const n = X(r), o = gt("acc", t);
  return (
    /* wgsl */
    `${vt(r)}
struct Params {
  inputWidth: u32,
  inputHeight: u32,
  outputWidth: u32,
  outputHeight: u32,
  inputBlocks: u32,
  outputBlocks: u32,
}
@group(0) @binding(0) var<storage, read> inputData: array<${n}>;
@group(0) @binding(1) var<storage, read> weights: array<${n}>;
@group(0) @binding(2) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> outputData: array<${n}>;
@group(0) @binding(4) var<uniform> params: Params;

@compute @workgroup_size(${tt}, ${tt}, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= params.outputWidth || gid.y >= params.outputHeight || gid.z >= ${i}u) {
    return;
  }
  var pooled = vec4<f32>(-3.402823466e+38);
  for (var py = 0u; py < 2u; py++) {
    let centerY = gid.y * 2u + py;
    if (centerY >= params.inputHeight) { continue; }
    for (var px = 0u; px < 2u; px++) {
      let centerX = gid.x * 2u + px;
      if (centerX >= params.inputWidth) { continue; }
      var acc = bias[gid.z];
      for (var ky = 0u; ky < 3u; ky++) {
        let inputY = i32(centerY) + i32(ky) - 1;
        if (inputY < 0 || inputY >= i32(params.inputHeight)) { continue; }
        for (var kx = 0u; kx < 3u; kx++) {
          let inputX = i32(centerX) + i32(kx) - 1;
          if (inputX < 0 || inputX >= i32(params.inputWidth)) { continue; }
          let pixelBase = (u32(inputY) * params.inputWidth + u32(inputX)) * ${e}u;
          for (var inputBlock = 0u; inputBlock < ${e}u; inputBlock++) {
            ${$e(
      "inputData[pixelBase + inputBlock]",
      `((((gid.z * 3u + ky) * 3u + kx) * ${e}u + inputBlock) * 4u)`,
      r
    )}
          }
        }
      }
      pooled = max(pooled, ${o});
    }
  }
  let outputIndex = (gid.y * params.outputWidth + gid.x) * ${i}u + gid.z;
  outputData[outputIndex] = ${st("pooled", r)};
}
`
  );
}
function Kn(r, t, e) {
  const i = X(r);
  return (
    /* wgsl */
    `${vt(r)}
struct Params {
  inputWidth: u32,
  inputHeight: u32,
  outputWidth: u32,
  outputHeight: u32,
  outputBlocks: u32,
}
@group(0) @binding(0) var<storage, read> inputData: array<${i}>;
@group(0) @binding(1) var<storage, read_write> outputData: array<${i}>;
@group(0) @binding(2) var<uniform> params: Params;

@compute @workgroup_size(${tt}, ${tt}, 1)
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>${e ? `,
  @builtin(num_workgroups) groupCount: vec3<u32>` : ""}
) {
  ${e ? `let linearX = gid.x + gid.z * groupCount.x * ${tt}u;
  let outputBlock = linearX % ${t}u;
  let outputX = linearX / ${t}u;` : `let outputBlock = gid.z;
  let outputX = gid.x;`}
  if (
    outputX >= params.outputWidth ||
    gid.y >= params.outputHeight ||
    outputBlock >= ${t}u
  ) {
    return;
  }
  var pooled = vec4<f32>(-3.402823466e+38);
  for (var py = 0u; py < 2u; py++) {
    let inputY = gid.y * 2u + py;
    if (inputY >= params.inputHeight) { continue; }
    for (var px = 0u; px < 2u; px++) {
      let inputX = outputX * 2u + px;
      if (inputX >= params.inputWidth) { continue; }
      let inputIndex =
        (inputY * params.inputWidth + inputX) * ${t}u + outputBlock;
      pooled = max(pooled, vec4<f32>(inputData[inputIndex]));
    }
  }
  let outputIndex =
    (gid.y * params.outputWidth + outputX) * ${t}u + outputBlock;
  outputData[outputIndex] = ${st("pooled", r)};
}
`
  );
}
function qn(r, t, e, i, n, o, a) {
  const { workgroupX: s, workgroupY: u, rowsPerThread: l, tileM: p, tileNBlocks: c, tileKBlocks: d } = ft(a), { addressMode: h, weightLayout: g } = a, f = X(r), y = X(t), m = Kt(r, a, !1), v = Kt(r, a, !0), $ = m ? "vec2<u32>" : f, k = v ? "vec2<u32>" : f, x = i[0] + i[1], w = st(
    gt("acc[row]", e),
    t
  ), _ = s * u, T = p * d, B = d * c * 4, C = (P, I) => (
    /* wgsl */
    `
          {
            let sourceBlock = ${I};
            ${h === "base-offset" ? `let dx = ${P === n ? "(i32((cachedMask[load] >> 9u) & 1u) + i32(kernelX) - 1) >> 1u" : "i32(kernelX) - 1"};
            let dy = ${P === n ? "(i32((cachedMask[load] >> 10u) & 1u) + i32(kernelY) - 1) >> 1u" : "i32(kernelY) - 1"};
            let offset = (dy * i32(params.source${P}Width) + dx) * ${i[P]};
            let sourceIndex = cachedBase${P}[load] + u32(offset) + sourceBlock;` : `let sourceX = ${P === n ? "u32(inputX) / 2u" : "u32(inputX)"};
            let sourceY = ${P === n ? "u32(inputY) / 2u" : "u32(inputY)"};
            let sourceIndex =
              (sourceY * params.source${P}Width + sourceX) *
              ${i[P]}u + sourceBlock;`}
            value = ${Lt(`input${P}[sourceIndex]`, m)};
          }`
  );
  return (
    /* wgsl */
    `${vt(r)}
struct Params {
  outputWidth: u32,
  outputHeight: u32,
  outputBlocks: u32,
  inputBlocks: u32,
  source0Width: u32,
  source0Height: u32,
  source1Width: u32,
  source1Height: u32,
}
@group(0) @binding(0) var<storage, read> input0: array<${$}>;
@group(0) @binding(1) var<storage, read> input1: array<${$}>;
@group(0) @binding(2) var<storage, read> weights: array<${k}>;
@group(0) @binding(3) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> outputData: array<${y}>;
@group(0) @binding(5) var<uniform> params: Params;

var<workgroup> inputTile: array<${f}, ${Ct(a).input}>;
var<workgroup> weightTile: array<${f}, ${Ct(a).weights}>;

@compute @workgroup_size(${s}, ${u}, 1)
fn main(
  @builtin(local_invocation_id) localId: vec3<u32>,
  @builtin(workgroup_id) workgroupId: vec3<u32>
) {
  let spatialBase =
    workgroupId.x * ${p}u +
    localId.y * ${l}u;
  let outputBlock =
    workgroupId.y * ${c}u + localId.x;
  let spatialCount = params.outputWidth * params.outputHeight;
  var acc: array<vec4<f32>, ${l}>;
  if (outputBlock < ${o}u) {
    for (var row = 0u; row < ${l}u; row++) {
      acc[row] = bias[outputBlock];
    }
  }

  let localLinear =
    localId.y * ${s}u + localId.x;
  ${h !== "analytic" ? Tr(x, !0, a, { blocks: i, upsampled: n }) : ""}
  let totalK = ${x * 9}u;
  for (var kBase = 0u; kBase < totalK; kBase += ${d}u) {
    ${h !== "analytic" ? a.decoderLoad === "source-first" ? `
    if (channelBlock < ${i[0]}u) {
      ${Ce(f, C(0, "inputBlock"), a)}
    } else {
      ${Ce(f, C(1, `inputBlock - ${i[0]}u`), a)}
    }
    ` : Ce(f, `
        if (inputBlock < ${i[0]}u) {
          ${C(0, "inputBlock")}
        } else {
          ${C(1, `inputBlock - ${i[0]}u`)}
        }
    `, a) : (
      /* wgsl */
      `
    for (
      var loadIndex = localLinear;
      loadIndex < ${T}u;
      loadIndex += ${_}u
    ) {
      let tileSpatial = loadIndex / ${d}u;
      let tileK = loadIndex % ${d}u;
      let outputSpatialIndex =
        workgroupId.x * ${p}u + tileSpatial;
      let kIndex = kBase + tileK;
      var value = ${f}(0.0);
      if (outputSpatialIndex < spatialCount && kIndex < totalK) {
        let outputY = outputSpatialIndex / params.outputWidth;
        let outputX = outputSpatialIndex % params.outputWidth;
        let inputBlock = kIndex % ${x}u;
        let kernelIndex = kIndex / ${x}u;
        let kernelY = kernelIndex / 3u;
        let kernelX = kernelIndex % 3u;
        let inputY = i32(outputY) + i32(kernelY) - 1;
        let inputX = i32(outputX) + i32(kernelX) - 1;
        if (
          inputY >= 0 && inputY < i32(params.outputHeight) &&
          inputX >= 0 && inputX < i32(params.outputWidth)
        ) {
          if (inputBlock < ${i[0]}u) {
            ${C(0, "inputBlock")}
          } else {
            ${C(1, `inputBlock - ${i[0]}u`)}
          }
        }
      }
      inputTile[${ee("loadIndex", a)}] = value;
    }
    `
    )}

    for (
      var loadIndex = localLinear;
      loadIndex < ${B}u;
      loadIndex += ${_}u
    ) {
      let tileK = loadIndex / ${c * 4}u;
      let outputRemainder = loadIndex % ${c * 4}u;
      let tileOutputBlock = outputRemainder / 4u;
      let outputLane = outputRemainder % 4u;
      let loadedOutputBlock =
        workgroupId.y * ${c}u + tileOutputBlock;
      let kIndex = kBase + tileK;
      var value = ${f}(0.0);
      if (loadedOutputBlock < ${o}u && kIndex < totalK) {
        ${g === "k-major" ? (
      /* wgsl */
      `
        let weightIndex = (kIndex * ${o}u + loadedOutputBlock) * 4u + outputLane;
        `
    ) : h !== "analytic" ? (
      /* wgsl */
      `
        let weightIndex = (loadedOutputBlock * ${x * 9}u + kIndex) * 4u + outputLane;
        `
    ) : (
      /* wgsl */
      `
        let inputBlock = kIndex % ${x}u;
        let kernelIndex = kIndex / ${x}u;
        let kernelY = kernelIndex / 3u;
        let kernelX = kernelIndex % 3u;
        let weightIndex =
          ((((loadedOutputBlock * 3u + kernelY) * 3u + kernelX) *
            ${x}u + inputBlock) * 4u + outputLane);
        `
    )}
        value = ${Lt("weights[weightIndex]", v)};
      }
      weightTile[${$i("loadIndex", a)}] = value;
    }

    workgroupBarrier();
    ${vi(r, a)}
    workgroupBarrier();
    ${h !== "analytic" ? Br(x, a) : ""}
  }

  if (outputBlock < ${o}u) {
    for (var row = 0u; row < ${l}u; row++) {
      let spatialIndex = spatialBase + row;
      if (spatialIndex < spatialCount) {
        let outputIndex = spatialIndex * ${o}u + outputBlock;
        outputData[outputIndex] = ${w};
      }
    }
  }
}
`
  );
}
function Qn(r, t, e, i, n, o, a) {
  const s = ft(a), { workgroupX: u, workgroupY: l, rowsPerThread: p, tileM: c, tileNBlocks: d, tileKBlocks: h } = s, g = u * l, f = c * h / g, y = X(r), m = Kt(r, a, !1), v = Kt(r, a, !0), $ = i[n], k = 1 - n;
  i[k];
  const x = (_, T) => {
    const B = i[_], C = T ? 4 : 9, P = T ? `phase * ${4 * $ * o * 4}u` : `${Vt * $ * o * 4}u`, I = T ? `(i32(tap / 2u) + i32(phaseY) - 1) * i32(params.source${_}Width) + i32(tap % 2u) + i32(phaseX) - 1` : `(i32(tap / 3u) - 1) * i32(params.source${_}Width) + i32(tap % 3u) - 1`;
    return (
      /* wgsl */
      `
  for (var kBase = 0u; kBase < ${C * B}u; kBase += ${h}u) {
    let inputK = kBase + localLinear % ${h}u;
    let tap = inputK / ${B}u;
    let channel = inputK % ${B}u;
    for (var load = 0u; load < ${f}u; load++) {
      let i = localLinear + load * ${g}u;
      var value = ${y}(0.0);
      if (tap < ${C}u && (mask${_}[load] & (1u << tap)) != 0u) {
        let offset = ${I};
        let index = u32(base${_}[load] + offset) * ${B}u + channel;
        value = ${Lt(`input${_}[index]`, m)};
      }
      inputTile[${ee("i", a)}] = value;
    }
    for (var i = localLinear; i < ${h * d * 4}u; i += ${g}u) {
      let k = kBase + i / ${d * 4}u;
      let outputBlock = workgroupId.y * ${d}u + (i % ${d * 4}u) / 4u;
      var value = ${y}(0.0);
      if (k < ${C * B}u && outputBlock < ${o}u) {
        let index = ${P} + (k * ${o}u + outputBlock) * 4u + i % 4u;
        value = ${Lt("weights[index]", v)};
      }
      weightTile[${$i("i", a)}] = value;
    }
    workgroupBarrier();
    ${vi(r, a)}
    workgroupBarrier();
  }`
    );
  }, w = (_, T) => {
    const B = T ? 4 : 9, C = T ? 2 : 3;
    return (
      /* wgsl */
      `
    let x${_} = i32(${T ? "x" : "x * 2u + phaseX"});
    let y${_} = i32(${T ? "y" : "y * 2u + phaseY"});
    base${_}[load] = y${_} * i32(params.source${_}Width) + x${_};
    var bits${_} = 0u;
    for (var tap = 0u; tap < ${B}u; tap++) {
      let sx = x${_} + i32(tap % ${C}u) ${T ? "+ i32(phaseX)" : ""} - 1;
      let sy = y${_} + i32(tap / ${C}u) ${T ? "+ i32(phaseY)" : ""} - 1;
      if (valid && sx >= 0 && sy >= 0 && sx < i32(params.source${_}Width) && sy < i32(params.source${_}Height)) {
        bits${_} |= 1u << tap;
      }
    }
    mask${_}[load] = bits${_};`
    );
  };
  return (
    /* wgsl */
    `${vt(r)}
struct Params {
  outputWidth: u32, outputHeight: u32, outputBlocks: u32, inputBlocks: u32,
  source0Width: u32, source0Height: u32, source1Width: u32, source1Height: u32,
}
@group(0) @binding(0) var<storage, read> input0: array<${m ? "vec2<u32>" : y}>;
@group(0) @binding(1) var<storage, read> input1: array<${m ? "vec2<u32>" : y}>;
@group(0) @binding(2) var<storage, read> weights: array<${v ? "vec2<u32>" : y}>;
@group(0) @binding(3) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> outputData: array<${X(t)}>;
@group(0) @binding(5) var<uniform> params: Params;
var<workgroup> inputTile: array<${y}, ${Ct(a).input}>;
var<workgroup> weightTile: array<${y}, ${Ct(a).weights}>;

@compute @workgroup_size(${u}, ${l}, 1)
fn main(@builtin(local_invocation_id) localId: vec3<u32>, @builtin(workgroup_id) workgroupId: vec3<u32>) {
  let phase = workgroupId.z;
  let phaseX = phase & 1u;
  let phaseY = phase >> 1u;
  let phaseWidth = (params.outputWidth + 1u) / 2u;
  let localLinear = localId.y * ${u}u + localId.x;
  let outputBlock = workgroupId.y * ${d}u + localId.x;
  var acc: array<vec4<f32>, ${p}>;
  if (outputBlock < ${o}u) {
    for (var row = 0u; row < ${p}u; row++) { acc[row] = bias[outputBlock]; }
  }
  var base0: array<i32, ${f}>;
  var base1: array<i32, ${f}>;
  var mask0: array<u32, ${f}>;
  var mask1: array<u32, ${f}>;
  for (var load = 0u; load < ${f}u; load++) {
    let spatial = workgroupId.x * ${c}u + (localLinear + load * ${g}u) / ${h}u;
    let x = spatial % phaseWidth;
    let y = spatial / phaseWidth;
    let valid = x * 2u + phaseX < params.outputWidth && y * 2u + phaseY < params.outputHeight;
    ${w(n, !0)}
    ${w(k, !1)}
  }
  ${x(n, !0)}
  ${x(k, !1)}
  if (outputBlock < ${o}u) {
    for (var row = 0u; row < ${p}u; row++) {
      let spatial = workgroupId.x * ${c}u + localId.y * ${p}u + row;
      let x = (spatial % phaseWidth) * 2u + phaseX;
      let y = (spatial / phaseWidth) * 2u + phaseY;
      if (x < params.outputWidth && y < params.outputHeight) {
        outputData[(y * params.outputWidth + x) * ${o}u + outputBlock] = ${st(gt("acc[row]", e), t)};
      }
    }
  }
}
`
  );
}
function Zn(r, t, e, i, n, o) {
  const a = X(r), s = X(t), u = i[0] + i[1], l = (c, d) => {
    const h = c === n;
    return (
      /* wgsl */
      `
      {
        let sourceX = ${h ? "u32(inputX) / 2u" : "u32(inputX)"};
        let sourceY = ${h ? "u32(inputY) / 2u" : "u32(inputY)"};
        let sourcePixelBase = (sourceY * params.source${c}Width + sourceX) * ${i[c]}u;
        for (var sourceBlock = 0u; sourceBlock < ${i[c]}u; sourceBlock++) {
          let inputBlock = ${d}u + sourceBlock;
          ${$e(
        `input${c}[sourcePixelBase + sourceBlock]`,
        `((((gid.z * 3u + ky) * 3u + kx) * ${u}u + inputBlock) * 4u)`,
        r
      )}
        }
      }
`
    );
  }, p = st(
    gt("acc", e),
    t
  );
  return (
    /* wgsl */
    `${vt(r)}
struct Params {
  outputWidth: u32,
  outputHeight: u32,
  outputBlocks: u32,
  inputBlocks: u32,
  source0Width: u32,
  source0Height: u32,
  source1Width: u32,
  source1Height: u32,
}
@group(0) @binding(0) var<storage, read> input0: array<${a}>;
@group(0) @binding(1) var<storage, read> input1: array<${a}>;
@group(0) @binding(2) var<storage, read> weights: array<${a}>;
@group(0) @binding(3) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> outputData: array<${s}>;
@group(0) @binding(5) var<uniform> params: Params;

@compute @workgroup_size(${tt}, ${tt}, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= params.outputWidth || gid.y >= params.outputHeight || gid.z >= ${o}u) {
    return;
  }
  var acc = bias[gid.z];
  for (var ky = 0u; ky < 3u; ky++) {
    let inputY = i32(gid.y) + i32(ky) - 1;
    if (inputY < 0 || inputY >= i32(params.outputHeight)) { continue; }
    for (var kx = 0u; kx < 3u; kx++) {
      let inputX = i32(gid.x) + i32(kx) - 1;
      if (inputX < 0 || inputX >= i32(params.outputWidth)) { continue; }
      ${l(0, 0)}
      ${l(1, i[0])}
    }
  }
  let outputIndex = (gid.y * params.outputWidth + gid.x) * ${o}u + gid.z;
  outputData[outputIndex] = ${p};
}
`
  );
}
function Jn(r, t, e, i, n, o) {
  const a = X(r), s = X(t), u = i[0] + i[1], l = ht * ht * u, p = V * V, c = st(
    gt("acc", e),
    t
  ), d = (h, g) => (
    /* wgsl */
    `
      let sourceBlock = ${g};
      let sourceIndex =
        (${h === n ? "u32(inputY) / 2u" : "u32(inputY)"} * params.source${h}Width + ${h === n ? "u32(inputX) / 2u" : "u32(inputX)"}) *
        ${i[h]}u + sourceBlock;
      value = input${h}[sourceIndex];`
  );
  return (
    /* wgsl */
    `${vt(r)}
struct Params {
  outputWidth: u32,
  outputHeight: u32,
  outputBlocks: u32,
  inputBlocks: u32,
  source0Width: u32,
  source0Height: u32,
  source1Width: u32,
  source1Height: u32,
}
@group(0) @binding(0) var<storage, read> input0: array<${a}>;
@group(0) @binding(1) var<storage, read> input1: array<${a}>;
@group(0) @binding(2) var<storage, read> weights: array<${a}>;
@group(0) @binding(3) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> outputData: array<${s}>;
@group(0) @binding(5) var<uniform> params: Params;

var<workgroup> inputPatch: array<${a}, ${l}>;

@compute @workgroup_size(${V}, ${V}, 1)
fn main(
  @builtin(local_invocation_id) localId: vec3<u32>,
  @builtin(workgroup_id) workgroupId: vec3<u32>
) {
  let localLinear =
    localId.y * ${V}u + localId.x;
  for (
    var loadIndex = localLinear;
    loadIndex < ${l}u;
    loadIndex += ${p}u
  ) {
    let patchPixel = loadIndex / ${u}u;
    let inputBlock = loadIndex % ${u}u;
    let patchX = patchPixel % ${ht}u;
    let patchY = patchPixel / ${ht}u;
    let inputX =
      i32(workgroupId.x * ${V}u + patchX) - 1;
    let inputY =
      i32(workgroupId.y * ${V}u + patchY) - 1;
    var value = ${a}(0.0);
    if (
      inputX >= 0 && inputX < i32(params.outputWidth) &&
      inputY >= 0 && inputY < i32(params.outputHeight)
    ) {
      if (inputBlock < ${i[0]}u) {
        ${d(0, "inputBlock")}
      } else {
        ${d(1, `inputBlock - ${i[0]}u`)}
      }
    }
    inputPatch[loadIndex] = value;
  }
  workgroupBarrier();

  let outputX =
    workgroupId.x * ${V}u + localId.x;
  let outputY =
    workgroupId.y * ${V}u + localId.y;
  let outputBlock = workgroupId.z;
  if (
    outputX >= params.outputWidth || outputY >= params.outputHeight ||
    outputBlock >= ${o}u
  ) {
    return;
  }

  var acc = bias[outputBlock];
  for (var ky = 0u; ky < 3u; ky++) {
    for (var kx = 0u; kx < 3u; kx++) {
      let patchBase =
        ((localId.y + ky) * ${ht}u + localId.x + kx) *
        ${u}u;
      for (var inputBlock = 0u; inputBlock < ${u}u; inputBlock++) {
        ${$e(
      "inputPatch[patchBase + inputBlock]",
      `((((outputBlock * 3u + ky) * 3u + kx) * ${u}u + inputBlock) * 4u)`,
      r
    )}
      }
    }
  }
  let outputIndex =
    (outputY * params.outputWidth + outputX) * ${o}u + outputBlock;
  outputData[outputIndex] = ${c};
}
`
  );
}
function Pr(r, t) {
  const e = X(r), i = Array.from(
    { length: t },
    (s, u) => `@group(0) @binding(${u}) var<storage, read> input${u}: array<vec4<f32>>;`
  ).join(`
`), n = Array.from({ length: t }, (s, u) => {
    const l = u * 3;
    return `if (channel < ${l + 3}u) { return input${u}[pixel][channel - ${l}u]; }`;
  }).join(`
  `), o = t, a = t + 1;
  return (
    /* wgsl */
    `${vt(r)}
struct Params {
  width: u32,
  height: u32,
  outputBlocks: u32,
  inputChannels: u32,
}
${i}
@group(0) @binding(${o}) var<storage, read_write> outputData: array<${e}>;
@group(0) @binding(${a}) var<uniform> params: Params;

fn readChannel(pixel: u32, channel: u32) -> f32 {
  ${n}
  return 0.0;
}

@compute @workgroup_size(${tt}, ${tt}, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= params.width || gid.y >= params.height || gid.z >= params.outputBlocks) {
    return;
  }
  let pixel = gid.y * params.width + gid.x;
  let firstChannel = gid.z * 4u;
  let value = vec4<f32>(
    readChannel(pixel, firstChannel),
    readChannel(pixel, firstChannel + 1u),
    readChannel(pixel, firstChannel + 2u),
    readChannel(pixel, firstChannel + 3u)
  );
  outputData[pixel * params.outputBlocks + gid.z] = ${st("value", r)};
}
`
  );
}
const to = "chromium-experimental-subgroup-matrix", eo = "wgpu-cooperative-matrix", qt = 32, Qt = 8, Rt = 4, io = 1024;
function Cr(r, t = "f32") {
  var s;
  const e = r.features.has(to) ? "tint" : r.features.has(eo) ? "naga" : void 0;
  if (!e || !r.features.has("subgroups")) return;
  const i = r.adapterInfo, n = (i == null ? void 0 : i.subgroupMaxSize) ?? 0;
  if (!i || !n || i.subgroupMinSize !== n) return;
  const o = t === "f16" ? [["f16", "f16"], ["f16", "f32"], ["f32", "f32"]] : [["f16", "f32"], ["f32", "f32"], ["f16", "f16"]], a = r.features.has("shader-f16");
  for (const [u, l] of o)
    if (!(!a && (u === "f16" || l === "f16"))) {
      for (const p of [8, 16])
        if ((s = i.subgroupMatrixConfigs) == null ? void 0 : s.find((d) => d.componentType === u && d.resultComponentType === l && d.M === p && d.N === p && d.K === p))
          return {
            componentType: u,
            resultType: l,
            size: p,
            subgroupSize: n,
            dialect: e
          };
    }
}
function ro(r, t) {
  return t.outputFragments ?? 2;
}
function no(r, t, e, i) {
  const n = r.componentType === "f16" ? 2 : 4, o = r.resultType === "f16" ? 2 : 4, a = r.size, s = (Qt + 2) * (qt + 2) * a, u = e ? 16 : 9;
  return n * (i ? 2 : 1) * (s + u * a * a * t) + o * Rt * qt * a;
}
function Sr(r) {
  const t = r.size, e = r.dialect === "naga", i = (o, a, s) => e ? `coop_mat${t}x${t}<${o}, ${s}>` : `subgroup_matrix_${a}<${o}, ${t}, ${t}>`, n = i(r.resultType, "result", "C");
  return {
    left: i(r.componentType, "left", "A"),
    right: i(r.componentType, "right", "B"),
    result: n,
    load: (o, a, s, u) => e ? `coopLoadT<${o}>(&${a}[${s}], ${u})` : `subgroupMatrixLoad<${o}, row_major>(&${a}, ${s}, ${u})`,
    store: (o, a, s, u) => e ? `coopStoreT(${s}, &${o}[${a}], ${u});` : `subgroupMatrixStore<row_major>(&${o}, ${a}, ${s}, ${u});`,
    multiplyAdd: e ? "coopMultiplyAdd" : "subgroupMatrixMultiplyAccumulate",
    declare: (o) => e ? `var ${o}: ${n};` : `var ${o} = ${n}();`,
    // Naga provides subgroups without (and rejects) `enable subgroups`.
    extensions: e ? "enable wgpu_cooperative_matrix;" : `enable subgroups;
enable chromium_experimental_subgroup_matrix;
diagnostic(off, chromium_experimental.subgroup_matrix_uniformity);`
  };
}
function ti(r, t, e, i, n, o, a) {
  const s = (g, f, y) => `{
        let staged = vec4<${o}>(${f});
        let base = ${y} + i * 4u;
        ${g.array}[base] = staged.x;
        ${g.array}[base + 1u] = staged.y;
        ${g.array}[base + 2u] = staged.z;
        ${g.array}[base + 3u] = staged.w;
      }`, u = (g) => t.map((f) => `
    for (var batch = 0u; batch < ${Math.ceil(f.vectors / i)}u; batch++) {
      let i = localIndex + batch * ${i}u;
      if (i < ${f.vectors}u) {
        var value = ${n}(0.0);
        ${f.read}
        ${s(f, "value", g(f))}
      }
    }`).join(""), l = (g) => t.map((f) => `let ${f.array}Base = ${g} * ${(f.stride ?? f.vectors) * 4}u;`).join(`
    `);
  if (!a || r < 2)
    return (
      /* wgsl */
      `
  for (var chunk = 0u; chunk < ${r}u; chunk++) {
    let stageChunk = chunk;
    ${l("0u")}
    ${u((g) => `${g.array}Base`)}
    workgroupBarrier();
    ${e}
    workgroupBarrier();
  }`
    );
  const p = t.map((g) => Math.ceil(g.vectors / i)), c = t.map((g, f) => Array.from({ length: p[f] }, (y, m) => `
      {
        let i = localIndex + ${m * i}u;
        var value = ${n}(0.0);
        if (i < ${g.vectors}u) {
          ${g.read}
        }
        prefetch${f}_${m} = value;
      }`).join("")).join(""), d = t.map((g, f) => Array.from({ length: p[f] }, (y, m) => `var prefetch${f}_${m} = ${n}(0.0);`).join(`
    `)).join(`
    `), h = t.map((g, f) => Array.from({ length: p[f] }, (y, m) => `
      {
        let i = localIndex + ${m * i}u;
        if (i < ${g.vectors}u) ${s(g, `prefetch${f}_${m}`, `next * ${(g.stride ?? g.vectors) * 4}u`)}
      }`).join("")).join("");
  return (
    /* wgsl */
    `
  {
    let stageChunk = 0u;
    ${u(() => "0u")}
  }
  workgroupBarrier();
  for (var chunk = 0u; chunk < ${r}u; chunk++) {
    let buffer = chunk & 1u;
    let next = 1u - buffer;
    ${l("buffer")}
    ${d}
    if (chunk + 1u < ${r}u) {
      let stageChunk = chunk + 1u;
      ${c}
    }
    ${e}
    if (chunk + 1u < ${r}u) {
      ${h}
    }
    workgroupBarrier();
  }`
  );
}
function Mr(r, t) {
  return r.dialect === "naga" ? Array.from({ length: 9 }, (e, i) => `{ let tap = ${i}u; ${t} }`).join(`
`) : `for (var tap = 0u; tap < 9u; tap++) { ${t} }`;
}
function oo(r, t, e, i, n, o, a, s, u, l = !1) {
  const p = o.size, c = o.componentType, d = o.resultType, h = qt, g = h + 2, f = Qt + 2, y = s ? 2 : 1, m = p / 4, v = Math.ceil(i / m), $ = a * p, k = h / p, x = Rt * o.subgroupSize, w = X(r), _ = X(t), { left: T, right: B, load: C, store: P, multiplyAdd: I, declare: S, extensions: F } = Sr(o), rt = [];
  for (let O = 0; O < 2; O++)
    for (let H = 0; H < k; H++)
      for (let nt = 0; nt < a; nt++)
        rt.push(`acc${O}_${H}_${nt}`);
  const Q = rt.map(S).join(`
  `), ct = Array.from(
    { length: a },
    (O, H) => `let b${H} = ${C(B, "weightTile", `weightTileBase + tap * ${p * $}u + ${H * p}u`, `${$}u`)};`
  ).join(`
      `), K = [];
  for (let O = 0; O < 2; O++)
    for (let H = 0; H < k; H++)
      K.push(
        `{
        let a = ${C(T, "inputTile", `inputTileBase + ((rowBase + ${O}u + ky) * ${g}u + ${H * p}u + kx) * ${p}u`, `${p}u`)};
        ${Array.from(
          { length: a },
          (nt, z) => `acc${O}_${H}_${z} = ${I}(a, b${z}, acc${O}_${H}_${z});`
        ).join(`
        `)}
      }`
      );
  const at = `let ky = tap / 3u;
      let kx = tap % 3u;
      ${ct}
      ${K.join(`
      `)}`, kt = Mr(o, at), Y = [];
  if (l)
    for (let O = 0; O < a; O++)
      Y.push(`{
    var pooled = vec4<f32>(-3.402823e38);
    let pixel = lane / ${m}u;
    let outputBlock = blockBase + ${O * m}u + lane % ${m}u;
    ${Array.from({ length: 2 }, (H, nt) => `
    ${Array.from(
        { length: k },
        (z, lt) => P("resultTile", `resultBase + ${lt * p * p}u`, `acc${nt}_${lt}_${O}`, `${p}u`)
      ).join(`
    `)}
    workgroupBarrier();
    {
      let base = resultBase + pixel * ${p * 2}u + (lane % ${m}u) * 4u;
      let first = vec4<f32>(resultTile[base], resultTile[base + 1u], resultTile[base + 2u], resultTile[base + 3u]);
      let second = vec4<f32>(resultTile[base + ${p}u], resultTile[base + ${p + 1}u], resultTile[base + ${p + 2}u], resultTile[base + ${p + 3}u]);
      if (tileY + rowBase + ${nt}u < params.inputHeight) {
        pooled = max(pooled, first);
        if (tileX + pixel * 2u + 1u < params.inputWidth) { pooled = max(pooled, second); }
      }
    }
    workgroupBarrier();`).join(`
    `)}
    let outputX = tileX / 2u + pixel;
    let outputY = (tileY + rowBase) / 2u;
    if (outputX < params.outputWidth && outputY < params.outputHeight && outputBlock < ${n}u) {
      let acc = pooled + bias[outputBlock];
      outputData[(outputY * params.outputWidth + outputX) * ${n}u + outputBlock] = ${st(gt("acc", e), t)};
    }
  }`);
  else
    for (let O = 0; O < 2; O++)
      for (let H = 0; H < a; H++)
        Y.push(`{
    ${Array.from(
          { length: k },
          (nt, z) => P("resultTile", `resultBase + ${z * p * p}u`, `acc${O}_${z}_${H}`, `${p}u`)
        ).join(`
    `)}
    workgroupBarrier();
    let outputY = tileY + rowBase + ${O}u;
    for (var e = lane; e < ${h * m}u; e += ${o.subgroupSize}u) {
      let pixel = e / ${m}u;
      let outputX = tileX + pixel;
      let outputBlock = blockBase + ${H * m}u + e % ${m}u;
      if (outputX < params.outputWidth && outputY < params.outputHeight && outputBlock < ${n}u) {
        let base = resultBase + pixel * ${p}u + (e % ${m}u) * 4u;
        let acc = vec4<f32>(f32(resultTile[base]), f32(resultTile[base + 1u]),
          f32(resultTile[base + 2u]), f32(resultTile[base + 3u])) + bias[outputBlock];
        outputData[(outputY * params.outputWidth + outputX) * ${n}u + outputBlock] = ${st(gt("acc", e), t)};
      }
    }
    workgroupBarrier();
  }`);
  const q = u ? (() => {
    const [O, H] = u.sourceBlocks, nt = (z) => z === u.upsampledSource ? `min(u32(inputY) / 2u, params.source${z}Height - 1u) * params.source${z}Width + min(u32(inputX) / 2u, params.source${z}Width - 1u)` : `u32(inputY) * params.source${z}Width + u32(inputX)`;
    return (
      /* wgsl */
      `if (block < ${O}u) {
          value = input0[(${nt(0)}) * ${O}u + block];
        } else {
          value = input1[(${nt(1)}) * ${H}u + block - ${O}u];
        }`
    );
  })() : `value = inputData[(u32(inputY) * params.inputWidth + u32(inputX)) * ${i}u + block];`, zt = u ? `struct Params {
  outputWidth: u32,
  outputHeight: u32,
  outputBlocks: u32,
  inputBlocks: u32,
  source0Width: u32,
  source0Height: u32,
  source1Width: u32,
  source1Height: u32,
}
@group(0) @binding(0) var<storage, read> input0: array<${w}>;
@group(0) @binding(1) var<storage, read> input1: array<${w}>;
@group(0) @binding(2) var<storage, read> weights: array<${w}>;
@group(0) @binding(3) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> outputData: array<${_}>;
@group(0) @binding(5) var<uniform> params: Params;` : `struct Params {
  inputWidth: u32,
  inputHeight: u32,
  outputWidth: u32,
  outputHeight: u32,
  inputBlocks: u32,
  outputBlocks: u32,
}
@group(0) @binding(0) var<storage, read> inputData: array<${w}>;
@group(0) @binding(1) var<storage, read> weights: array<${w}>;
@group(0) @binding(2) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> outputData: array<${_}>;
@group(0) @binding(4) var<uniform> params: Params;`, Yt = u ? "params.outputWidth" : "params.inputWidth", Ft = u ? "params.outputHeight" : "params.inputHeight";
  return (
    /* wgsl */
    `${r === "fp16" || t === "fp16" || c === "f16" || d === "f16" ? `enable f16;
` : ""}${F}
${zt}

var<workgroup> inputTile: array<${c}, ${y * f * g * p}>;
var<workgroup> weightTile: array<${c}, ${y * 9 * p * $}>;
var<workgroup> resultTile: array<${d}, ${Rt * h * p}>;

@compute @workgroup_size(${x})
fn main(
  @builtin(local_invocation_index) localIndex: u32,
  @builtin(workgroup_id) workgroupId: vec3<u32>,
  @builtin(subgroup_id) subgroup: u32,
  @builtin(subgroup_invocation_id) lane: u32
) {
  let tileX = workgroupId.x * ${h}u;
  let tileY = workgroupId.y * ${Qt}u;
  let blockBase = workgroupId.z * ${$ / 4}u;
  let rowBase = subgroup * 2u;
  let resultBase = subgroup * ${h * p}u;
  ${Q}

  ${ti(v, [
      {
        array: "inputTile",
        vectors: f * g * m,
        read: (
          /* wgsl */
          `let pixel = i / ${m}u;
      let block = stageChunk * ${m}u + i % ${m}u;
      let inputX = i32(tileX + pixel % ${g}u) - 1;
      let inputY = i32(tileY + pixel / ${g}u) - 1;
      if (block < ${i}u && inputX >= 0 && inputY >= 0 &&
          inputX < i32(${Yt}) && inputY < i32(${Ft})) {
        ${q}
      }`
        )
      },
      {
        array: "weightTile",
        vectors: 9 * p * $ / 4,
        read: (
          /* wgsl */
          `let quad = i % ${$ / 4}u;
      let row = i / ${$ / 4}u;
      let tap = row / ${p}u;
      let inputChannel = stageChunk * ${p}u + row % ${p}u;
      let outputBlock = blockBase + quad;
      if (inputChannel < ${i * 4}u && outputBlock < ${n}u) {
        value = weights[((tap * ${i}u + inputChannel / 4u) * ${n}u + outputBlock) * 4u + inputChannel % 4u];
      }`
        )
      }
    ], kt, x, w, c, s)}

  ${Y.join(`
  `)}
}
`
  );
}
const we = [[-1, 0], [0, 1]], Ri = [[[0], [1, 2]], [[0, 1], [2]]], Vt = 16;
function ao(r, t, e, i, n, o) {
  const a = A(e.outputChannels), s = n[o], u = n[1 - o], l = o === 0 ? 0 : n[0] * 4, p = o === 0 ? n[0] * 4 : 0, c = Vt * s * a * 16, d = new Float32Array(c + 9 * u * a * 16), h = Se(e.weight), g = (v, $, k, x) => v < e.outputChannels && $ < e.inputChannels ? h[((v * e.inputChannels + $) * 3 + k) * 3 + x] : 0;
  for (let v = 0; v < a * 4; v++) {
    const $ = v >> 2, k = v & 3;
    for (let x = 0; x < s * 4; x++)
      for (let w = 0; w < 4; w++)
        for (let _ = 0; _ < 4; _++) {
          let T = 0;
          for (const C of Ri[w >> 1][_ >> 1])
            for (const P of Ri[w & 1][_ & 1])
              T += g(v, l + x, C, P);
          const B = ((w * 4 + _) * s + (x >> 2)) * a + $;
          d[B * 16 + (x & 3) * 4 + k] = T;
        }
    for (let x = 0; x < u * 4; x++)
      for (let w = 0; w < 9; w++) {
        const _ = (w * u + (x >> 2)) * a + $;
        d[c + _ * 16 + (x & 3) * 4 + k] = g(v, p + x, w / 3 | 0, w % 3);
      }
  }
  let f;
  if (i === "fp16") {
    const v = new Uint16Array(d.length);
    for (let $ = 0; $ < d.length; $++) v[$] = Ir(d[$]);
    f = new Uint8Array(v.buffer);
  } else
    f = new Uint8Array(d.buffer);
  const y = new Float32Array(a * 4);
  y.set(Se(e.bias));
  const m = me(r, `oidn/${t}/weights/${i}/subpixel`, f, ot.STORAGE);
  try {
    return {
      weights: m,
      weightLayout: "k-major",
      bias: me(r, `oidn/${t}/bias`, new Uint8Array(y.buffer), ot.STORAGE)
    };
  } catch (v) {
    throw m.destroy(), v;
  }
}
function uo(r, t, e, i, n, o, a, s, u) {
  const l = n.size, p = u ? 2 : 1, c = n.componentType, d = n.resultType, h = qt, g = Qt, f = h + 2, y = g + 2, m = h / 2 + 2, v = g / 2 + 2, $ = l / 4, k = a[s], x = a[1 - s], w = Math.ceil(k / $), _ = Math.ceil(x / $), T = o * l, B = g / 2, C = h / 2 / l, P = Rt * n.subgroupSize, I = X(r), S = X(t), { left: F, right: rt, load: Q, store: ct, multiplyAdd: K, declare: at, extensions: kt } = Sr(n), Y = (U, D, Z) => `acc${U}_${D}_${Z}`, q = [];
  for (let U = 0; U < B; U++)
    for (let D = 0; D < C; D++)
      for (let Z = 0; Z < o; Z++)
        q.push(at(Y(U, D, Z)));
  const zt = (U, D) => {
    const Z = [];
    for (let _t = 0; _t < B; _t++)
      for (let oe = 0; oe < C; oe++)
        Z.push(`{
        let a = ${Q(F, "inputTile", `inputTileBase + ${U(_t, oe)}`, D)};
        ${Array.from(
          { length: o },
          ($a, Fe) => `${Y(_t, oe, Fe)} = ${K}(a, b${Fe}, ${Y(_t, oe, Fe)});`
        ).join(`
        `)}
      }`);
    return Z.join(`
      `);
  }, Yt = (U) => Array.from(
    { length: o },
    (D, Z) => `let b${Z} = ${Q(rt, "weightTile", `weightTileBase + ${U} * ${l * T}u + ${Z * l}u`, `${T}u`)};`
  ).join(`
      `), Ft = (U, D, Z) => `(${Z} * params.source${U}Width + ${D}) * ${a[U]}u`, Ht = Math.max(y * f, v * m) * $, O = Vt * l * T / 4, H = (U, D, Z) => ({
    array: "weightTile",
    vectors: U * l * T / 4,
    stride: O,
    read: (
      /* wgsl */
      `let quad = i % ${T / 4}u;
      let row = i / ${T / 4}u;
      let matrix = row / ${l}u;
      let inputChannel = stageChunk * ${l}u + row % ${l}u;
      let outputBlock = blockBase + quad;
      if (inputChannel < ${D * 4}u && outputBlock < ${i}u) {
        value = weights[${Z}u + ((matrix * ${D}u + inputChannel / 4u) * ${i}u + outputBlock) * 4u + inputChannel % 4u];
      }`
    )
  }), nt = (U, D, Z) => ({
    array: "inputTile",
    vectors: U * D * $,
    stride: Ht,
    read: (
      /* wgsl */
      `let pixel = i / ${$}u;
      let block = stageChunk * ${$}u + i % ${$}u;
      ${Z}`
    )
  }), z = (
    /* wgsl */
    `let inputX = i32(tileX / 2u + pixel % ${m}u) - 1;
      let inputY = i32(tileY / 2u + pixel / ${m}u) - 1;
      if (block < ${k}u && inputX >= 0 && inputY >= 0 &&
          inputX < i32(params.source${s}Width) && inputY < i32(params.source${s}Height)) {
        value = input${s}[${Ft(s, "u32(inputX)", "u32(inputY)")} + block];
      }`
  ), lt = 1 - s, Ye = (
    /* wgsl */
    `let inputX = i32(tileX + pixel % ${f}u) - 1;
      let inputY = i32(tileY + pixel / ${f}u) - 1;
      if (block < ${x}u && inputX >= 0 && inputY >= 0 &&
          inputX < i32(params.outputWidth) && inputY < i32(params.outputHeight)) {
        value = input${lt}[${Ft(lt, "u32(inputX)", "u32(inputY)")} + block];
      }`
  ), It = [];
  for (let U = 0; U < 2; U++)
    for (let D = 0; D < 2; D++)
      It.push(`{
      let matrix = phase * 4u + ${U * 2 + D}u;
      let offsetY = select(${we[0][U] + 1}u, ${we[1][U] + 1}u, phaseY == 1u);
      let offsetX = select(${we[0][D] + 1}u, ${we[1][D] + 1}u, phaseX == 1u);
      ${Yt("matrix")}
      ${zt((Z, _t) => `((${Z}u + offsetY) * ${m}u + ${_t * l}u + offsetX) * ${l}u`, `${l}u`)}
    }`);
  const Tt = `let ky = tap / 3u;
      let kx = tap % 3u;
      ${Yt("tap")}
      ${zt((U, D) => `((phaseY + ${U * 2}u + ky) * ${f}u + phaseX + kx + ${D * l * 2}u) * ${l}u`, `${l * 2}u`)}`, ne = Mr(n, Tt), Pi = [];
  for (let U = 0; U < B; U++)
    for (let D = 0; D < o; D++)
      Pi.push(`{
    ${Array.from(
        { length: C },
        (Z, _t) => ct("resultTile", `resultBase + ${_t * l * l}u`, Y(U, _t, D), `${l}u`)
      ).join(`
    `)}
    workgroupBarrier();
    let outputY = tileY + phaseY + ${U * 2}u;
    for (var e = lane; e < ${h / 2 * $}u; e += ${n.subgroupSize}u) {
      let pixel = e / ${$}u;
      let outputX = tileX + phaseX + pixel * 2u;
      let outputBlock = blockBase + ${D * $}u + e % ${$}u;
      if (outputX < params.outputWidth && outputY < params.outputHeight && outputBlock < ${i}u) {
        let base = resultBase + pixel * ${l}u + (e % ${$}u) * 4u;
        let acc = vec4<f32>(f32(resultTile[base]), f32(resultTile[base + 1u]),
          f32(resultTile[base + 2u]), f32(resultTile[base + 3u])) + bias[outputBlock];
        outputData[(outputY * params.outputWidth + outputX) * ${i}u + outputBlock] = ${st(gt("acc", e), t)};
      }
    }
    workgroupBarrier();
  }`);
  return (
    /* wgsl */
    `${r === "fp16" || t === "fp16" || c === "f16" || d === "f16" ? `enable f16;
` : ""}${kt}
struct Params {
  outputWidth: u32,
  outputHeight: u32,
  outputBlocks: u32,
  inputBlocks: u32,
  source0Width: u32,
  source0Height: u32,
  source1Width: u32,
  source1Height: u32,
}
@group(0) @binding(0) var<storage, read> input0: array<${I}>;
@group(0) @binding(1) var<storage, read> input1: array<${I}>;
@group(0) @binding(2) var<storage, read> weights: array<${I}>;
@group(0) @binding(3) var<storage, read> bias: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> outputData: array<${S}>;
@group(0) @binding(5) var<uniform> params: Params;

var<workgroup> inputTile: array<${c}, ${p * Ht * 4}>;
var<workgroup> weightTile: array<${c}, ${p * O * 4}>;
var<workgroup> resultTile: array<${d}, ${Rt * (h / 2) * l}>;

@compute @workgroup_size(${P})
fn main(
  @builtin(local_invocation_index) localIndex: u32,
  @builtin(workgroup_id) workgroupId: vec3<u32>,
  @builtin(subgroup_id) subgroup: u32,
  @builtin(subgroup_invocation_id) lane: u32
) {
  let tileX = workgroupId.x * ${h}u;
  let tileY = workgroupId.y * ${g}u;
  let blockBase = workgroupId.z * ${T / 4}u;
  let phase = subgroup;
  let phaseY = subgroup >> 1u;
  let phaseX = subgroup & 1u;
  let resultBase = subgroup * ${h / 2 * l}u;
  ${q.join(`
  `)}

  ${ti(
      w,
      [nt(v, m, z), H(Vt, k, 0)],
      It.join(`
    `),
      P,
      I,
      c,
      u
    )}

  ${ti(_, [
      nt(y, f, Ye),
      H(9, x, Vt * k * i * 4)
    ], ne, P, I, c, u)}

  ${Pi.join(`
  `)}
}
`
  );
}
function so(r) {
  return r.op === "concat" ? r.inputs : r.op === "fusedUpsampleConcatConv2d" ? r.inputs.map((t) => t.value) : [r.input];
}
function Er(r, t = "auto") {
  const e = r.features.has("shader-f16");
  if (t === "fp16" && !e)
    throw new Error(
      "OIDN FP16 was requested but the OIDNGPUDevice does not have shader-f16 enabled"
    );
  return t === "auto" ? e ? "fp16" : "fp32" : t;
}
class co {
  constructor(t, e, i = {}, n = !1) {
    b(this, "usedKernels", /* @__PURE__ */ new Set());
    b(this, "precision");
    b(this, "kernelSetting");
    b(this, "gemm");
    b(this, "maxSpatialInputBlocks");
    b(this, "subgroupsAvailable");
    /** Selected configuration when the `subgroup-matrix` kernel can run. */
    b(this, "subgroupMatrix");
    b(this, "subgroupMatrixOutputFragments");
    b(this, "subgroupMatrixSubPixel");
    b(this, "subgroupMatrixDoubleBuffer");
    b(this, "_subgroupMatrixFixedFragments");
    b(this, "_quadConvEnabled");
    b(this, "_quadConvLayers", /* @__PURE__ */ new Set());
    b(this, "_model");
    b(this, "_gemmByOutputBlocks", /* @__PURE__ */ new Map());
    b(this, "_packedConvs", /* @__PURE__ */ new Map());
    b(this, "_pipelineCache");
    b(this, "_executionCache", /* @__PURE__ */ new Map());
    b(this, "_retiredExecutions", /* @__PURE__ */ new Set());
    b(this, "_clock", 0);
    b(this, "_shapeCacheSize");
    b(this, "_profileNextExecution", !1);
    b(this, "_profileOperations", 0);
    b(this, "_resources", new br());
    b(this, "_disposed", !1);
    var g, f, y, m, v, $, k, x, w, _, T, B, C, P;
    this._device = t, this._pipelineCache = Wn(t), this.precision = Er(
      t,
      i.precision ?? "auto"
    ), this.kernelSetting = i.kernel ?? "auto";
    const o = ((g = i.gemm) == null ? void 0 : g.workgroupSize) ?? [8, 8];
    if (this.gemm = Object.freeze({
      tilePolicy: ((f = i.gemm) == null ? void 0 : f.tilePolicy) ?? ((y = i.gemm) != null && y.workgroupSize ? "fixed" : "output-aligned"),
      decoderLoad: ((m = i.gemm) == null ? void 0 : m.decoderLoad) ?? "per-load",
      decoderSubPixel: ((v = i.gemm) == null ? void 0 : v.decoderSubPixel) ?? this.precision === "fp16",
      unrollRows: (($ = i.gemm) == null ? void 0 : $.unrollRows) ?? !1,
      poolLayout: ((k = i.gemm) == null ? void 0 : k.poolLayout) ?? "channels",
      sharedLayout: ((x = i.gemm) == null ? void 0 : x.sharedLayout) ?? (this.precision === "fp16" ? "padded-input" : "padded"),
      accumulationOrder: ((w = i.gemm) == null ? void 0 : w.accumulationOrder) ?? "k-major",
      finalLayer: ((_ = i.gemm) == null ? void 0 : _.finalLayer) ?? "shared-auto",
      loadMode: ((T = i.gemm) == null ? void 0 : T.loadMode) ?? "native",
      addressMode: ((B = i.gemm) == null ? void 0 : B.addressMode) ?? "incremental",
      weightLayout: ((C = i.gemm) == null ? void 0 : C.weightLayout) ?? "k-major",
      rowsPerThread: ((P = i.gemm) == null ? void 0 : P.rowsPerThread) ?? 8,
      workgroupSize: Object.freeze([o[0], o[1]])
    }), !["fixed", "output-aligned"].includes(this.gemm.tilePolicy))
      throw new Error(`Unsupported GEMM tile policy: ${this.gemm.tilePolicy}`);
    if (!["per-load", "source-first"].includes(this.gemm.decoderLoad))
      throw new Error(`Unsupported GEMM decoder load: ${this.gemm.decoderLoad}`);
    if (!["spatial", "channels"].includes(this.gemm.poolLayout))
      throw new Error(`Unsupported GEMM pool layout: ${this.gemm.poolLayout}`);
    if (!["linear", "padded", "padded-input", "padded-weights"].includes(this.gemm.sharedLayout))
      throw new Error(`Unsupported GEMM shared layout: ${this.gemm.sharedLayout}`);
    if (!["k-major", "row-major"].includes(this.gemm.accumulationOrder))
      throw new Error(`Unsupported GEMM accumulation order: ${this.gemm.accumulationOrder}`);
    if (!["direct", "shared-input", "shared-input-weights", "shared-auto"].includes(this.gemm.finalLayer))
      throw new Error(`Unsupported GEMM final layer: ${this.gemm.finalLayer}`);
    if (!["native", "packed-weights", "packed-all"].includes(this.gemm.loadMode))
      throw new Error(`Unsupported GEMM load mode: ${this.gemm.loadMode}`);
    if (!["analytic", "incremental", "base-offset"].includes(this.gemm.addressMode))
      throw new Error(`Unsupported GEMM address mode: ${this.gemm.addressMode}`);
    if (!["output-major", "k-major"].includes(this.gemm.weightLayout))
      throw new Error(`Unsupported GEMM weight layout: ${this.gemm.weightLayout}`);
    const a = ft(this.gemm), s = (Ct(this.gemm).input + Ct(this.gemm).weights) * 4 * (this.precision === "fp16" ? 2 : 4);
    if (![2, 4, 8].includes(a.rowsPerThread) || ![4, 8, 16].includes(a.workgroupX) || ![4, 8].includes(a.workgroupY) || o.length !== 2 || a.workgroupX > t.limits.maxComputeWorkgroupSizeX || a.workgroupY > t.limits.maxComputeWorkgroupSizeY || a.workgroupX * a.workgroupY > t.limits.maxComputeInvocationsPerWorkgroup || s > t.limits.maxComputeWorkgroupStorageSize)
      throw new Error("Unsupported GEMM tile configuration for this OIDNGPUDevice");
    this.subgroupsAvailable = t.features.has(
      "subgroups"
    );
    const u = t.limits;
    this._quadConvEnabled = n && this.kernelSetting === "auto" && !i.gemm && this.precision === "fp16" && this.subgroupsAvailable && e.spec.family === "oidn-unet-small" && u.maxComputeWorkgroupSizeX >= yt / 2 && u.maxComputeWorkgroupSizeY >= dt / 2 && u.maxComputeInvocationsPerWorkgroup >= yt * dt / 4 * mi && u.maxComputeWorkgroupStorageSize >= Ve(se, dt);
    const l = i.subgroupMatrix ?? {}, p = this.kernelSetting === "subgroup-matrix" ? Cr(t, l.accumulation) : void 0;
    this.subgroupMatrixOutputFragments = p ? ro(p, l) : 0, this.subgroupMatrixSubPixel = l.subPixel ?? !0, this._subgroupMatrixFixedFragments = l.outputFragments !== void 0;
    const c = (I) => p !== void 0 && no(
      p,
      this.subgroupMatrixOutputFragments,
      this.subgroupMatrixSubPixel,
      I
    ) <= t.limits.maxComputeWorkgroupStorageSize;
    if (p && l.outputFragments === void 0 && !c(!1) && (this.subgroupMatrixOutputFragments = 1), this.subgroupMatrixDoubleBuffer = (l.doubleBuffer ?? !1) && c(!0), p && Rt * p.subgroupSize <= t.limits.maxComputeInvocationsPerWorkgroup && Rt * p.subgroupSize <= t.limits.maxComputeWorkgroupSizeX && c(this.subgroupMatrixDoubleBuffer) && (this.subgroupMatrix = p), this.maxSpatialInputBlocks = this.precision === "fp16" && t.limits.maxComputeInvocationsPerWorkgroup >= V * V && t.limits.maxComputeWorkgroupSizeX >= V && t.limits.maxComputeWorkgroupSizeY >= V ? Math.floor(
      t.limits.maxComputeWorkgroupStorageSize / (ht * ht * 4 * 2)
    ) : 0, this._shapeCacheSize = Math.max(1, i.shapeCacheSize ?? 2), e.inputChannels % 3 !== 0 || e.inputChannels < 3 || e.inputChannels > 9)
      throw new Error(
        `Native OIDN expects 3, 6, or 9 input channels, got ${e.inputChannels}`
      );
    this._model = {
      spec: e.spec,
      inputChannels: e.inputChannels,
      outputChannels: e.outputChannels,
      channelsByValue: new Map(e.channelsByValue),
      convChannels: new Map(e.convChannels)
    };
    const d = gi(this._model, { fuseConvPool: !1 });
    if (this._quadConvEnabled)
      for (const I of d.nodes) {
        if (I.op !== "conv2d" || I.activation !== "relu" || I.id === this._model.spec.output) continue;
        const { inputChannels: S, outputChannels: F } = this._model.convChannels.get(I.id);
        if (F !== ge * 4 || u.maxComputeWorkgroupStorageSize < Ve(A(S), dt / 2)) continue;
        ((I.id === "enc_conv1" || I.id === "enc_conv2" || I.id === "enc_conv3" || I.id === "enc_conv4") && S === 32 || I.id === "dec_conv1b" && (S === 32 || S === 64) || I.id === "dec_conv2b" && S === 64) && this._quadConvLayers.add(I.id);
      }
    const h = /* @__PURE__ */ new Map();
    for (const I of d.nodes) {
      if (I.op === "fusedUpsampleConcatConv2d") {
        const S = this._subPixelDecoder(I);
        S && h.set(I.conv.id, S);
      }
      if (I.op !== "conv2d" && I.op !== "maxPool2d" && I.op !== "fusedUpsampleConcatConv2d")
        throw new Error(
          `Native OIDN descriptor ${e.spec.id} leaves unsupported ${I.op} node ${I.id} after graph optimization`
        );
    }
    try {
      for (const [I, S] of e.convTensors) {
        const F = this._selectConvKernel(
          A(S.inputChannels),
          I === e.spec.output,
          I
        ), rt = F === "implicit-gemm" ? this.gemm.weightLayout : F === "subgroup-matrix" ? "k-major" : "output-major", Q = h.get(I), ct = Q ? ao(
          t,
          I,
          S,
          this.precision,
          Q.sourceBlocks,
          Q.upsampledSource
        ) : Dn(
          t,
          I,
          S,
          this.precision,
          rt
        );
        this._resources.track("gpu-buffer", ct.weights), this._resources.track("gpu-buffer", ct.bias), this._packedConvs.set(I, ct);
      }
    } catch (I) {
      for (const S of this._packedConvs.values())
        this._releaseBuffer(S.weights), this._releaseBuffer(S.bias);
      throw this._packedConvs.clear(), I;
    }
  }
  /** Immutable packed weights and biases, for native resource sharing. */
  get weightBuffers() {
    return [...this._packedConvs.values()].flatMap((t) => [t.weights, t.bias]);
  }
  _pipeline(t, e) {
    let i = this._pipelineCache.get(t);
    return i || (i = this._device.createComputePipeline({
      label: `oidn/${t}`,
      layout: "auto",
      compute: {
        module: this._device.createShaderModule({
          label: `oidn/${t}`,
          code: e
        }),
        entryPoint: "main"
      }
    }), this._pipelineCache.set(t, i)), i;
  }
  _nodePipelineSpec(t, e, i = this.subgroupMatrixOutputFragments) {
    if (t.op === "conv2d") {
      const n = e ? "fp32" : this.precision, o = A(
        this._model.convChannels.get(t.id).inputChannels
      ), a = A(
        this._model.convChannels.get(t.id).outputChannels
      ), s = this._gemmForOutput(a), u = this._selectConvKernel(o, e, t.id), l = s.finalLayer === "shared-input-weights" || s.finalLayer === "shared-auto" && Ni(this.precision, o, !0) <= this._device.limits.maxComputeWorkgroupStorageSize;
      return u !== "subgroup-matrix" && e && this._model.convChannels.get(t.id).outputChannels === 3 && (this.kernelSetting === "auto" || this.kernelSetting === "implicit-gemm" || this.kernelSetting === "subgroup-matrix") && s.finalLayer !== "direct" && this._device.limits.maxComputeWorkgroupSizeX >= 8 && this._device.limits.maxComputeWorkgroupSizeY >= 8 && this._device.limits.maxComputeInvocationsPerWorkgroup >= 64 && Ni(this.precision, o, l) <= this._device.limits.maxComputeWorkgroupStorageSize ? {
        key: `conv-final-rgb/${this.precision}/${t.activation}/in${o}/weights-${l ? "shared" : "storage"}`,
        kernel: "direct",
        code: zn(this.precision, t.activation, o, l)
      } : this._quadConvLayers.has(t.id) ? this._quadPipelineSpec(o, !1) : u === "subgroup-matrix" ? this._subgroupMatrixSpec(
        `conv/${t.activation}/in${o}/out${a}`,
        n,
        t.activation,
        o,
        a,
        i
      ) : {
        key: `conv-${u}/${this.precision}/${n}/${t.activation}/in${o}/out${a}` + (u === "implicit-gemm" ? `/address-${s.addressMode}/weights-${s.weightLayout}-v1/tile-${s.workgroupSize.join("x")}-r${s.rowsPerThread}/loads-${s.loadMode}/shared-${s.sharedLayout}/acc-${s.accumulationOrder}/unroll-${Number(s.unrollRows)}` : ""),
        kernel: u,
        code: u === "implicit-gemm" ? jn(
          this.precision,
          n,
          t.activation,
          o,
          a,
          s
        ) : u === "spatial" ? Fn(
          this.precision,
          n,
          t.activation,
          o,
          a
        ) : u === "subgroup" ? Yn(
          this.precision,
          n,
          t.activation,
          o,
          a
        ) : Xn(
          this.precision,
          n,
          t.activation,
          o,
          a
        )
      };
    }
    if (t.op === "maxPool2d") {
      const n = A(
        this._model.channelsByValue.get(t.id)
      ), o = this._coalescedPool();
      return {
        key: `max-pool/${this.precision}/out${n}/${o ? "channels" : "spatial"}`,
        kernel: "direct",
        code: Kn(this.precision, n, o)
      };
    }
    if (t.op === "fusedConvReluMaxPool2d") {
      const n = A(
        this._model.convChannels.get(t.conv.id).inputChannels
      ), o = A(
        this._model.convChannels.get(t.conv.id).outputChannels
      );
      return this._quadConvLayers.has(t.conv.id) ? this._quadPipelineSpec(n, !0) : this._matrixPool() ? this._subgroupMatrixSpec(
        `conv-pool/${t.conv.activation}/in${n}/out${o}`,
        this.precision,
        t.conv.activation,
        n,
        o,
        i,
        void 0,
        !0
      ) : {
        key: `conv-pool/${this.precision}/${t.conv.activation}/in${n}/out${o}`,
        kernel: "direct",
        code: Vn(
          this.precision,
          t.conv.activation,
          n,
          o
        )
      };
    }
    if (t.op === "fusedUpsampleConcatConv2d") {
      if (t.inputs.length !== 2)
        throw new Error(`Native fused decoder ${t.id} requires two inputs`);
      const n = t.inputs.map(
        (h) => A(this._model.channelsByValue.get(h.value))
      ), o = t.inputs.findIndex((h) => h.upsample);
      if (o !== 0 && o !== 1)
        throw new Error(`Native fused decoder ${t.id} has no upsample input`);
      const a = n[0] + n[1], s = e ? "fp32" : this.precision, u = this._selectConvKernel(a, e), l = u === "subgroup" ? "direct" : u, p = A(
        this._model.convChannels.get(t.conv.id).outputChannels
      );
      if (this._quadConvEnabled && t.id === "dec_conv1a" && t.conv.activation === "relu" && o === 0 && n[0] === 8 && n[1] <= 3 && p === ge && this._subPixelDecoder(t))
        return {
          key: `decoder-spatial-quad/in${n.join("+")}`,
          kernel: "spatial",
          quad: !0,
          code: Gn(n[1], n[0])
        };
      if (l === "subgroup-matrix" && this._subPixelDecoder(t)) {
        const h = this.subgroupMatrix;
        return {
          key: `subgroup-matrix-subpixel/${this.precision}/${s}/${h.dialect}/${h.componentType}-${h.resultType}-${h.size}-sg${h.subgroupSize}/n${i}${this.subgroupMatrixDoubleBuffer ? "-db" : ""}/${t.conv.activation}/${n.join("+")}/out${p}/up${o}`,
          kernel: "subgroup-matrix",
          code: uo(
            this.precision,
            s,
            t.conv.activation,
            p,
            h,
            i,
            n,
            o,
            this.subgroupMatrixDoubleBuffer
          )
        };
      }
      if (l === "subgroup-matrix")
        return this._subgroupMatrixSpec(
          `decoder/${t.conv.activation}/${n.join("+")}/out${p}/up${o}`,
          s,
          t.conv.activation,
          a,
          p,
          i,
          { sourceBlocks: n, upsampledSource: o }
        );
      const c = this._gemmForOutput(p);
      return {
        key: `decoder-${l}${l === "implicit-gemm" && this._subPixelDecoder(t) ? "-subpixel" : ""}/${this.precision}/${s}/${t.conv.activation}/${n.join("+")}/out${p}/up${o}` + (l === "implicit-gemm" ? `/address-${c.addressMode}/weights-${c.weightLayout}-v1/tile-${c.workgroupSize.join("x")}-r${c.rowsPerThread}/loads-${c.loadMode}/shared-${c.sharedLayout}/acc-${c.accumulationOrder}/unroll-${Number(c.unrollRows)}/decoder-${c.decoderLoad}` : ""),
        kernel: l,
        code: l === "implicit-gemm" ? (this._subPixelDecoder(t) ? Qn : qn)(
          this.precision,
          s,
          t.conv.activation,
          n,
          o,
          p,
          c
        ) : l === "spatial" ? Jn(
          this.precision,
          s,
          t.conv.activation,
          n,
          o,
          p
        ) : Zn(
          this.precision,
          s,
          t.conv.activation,
          n,
          o,
          p
        )
      };
    }
    throw new Error(
      `Native OIDN does not implement unfused ${t.op} node ${t.id}`
    );
  }
  /** The decoder's sources when it runs with the sub-pixel decomposition. */
  _subPixelDecoder(t) {
    if (t.id === this._model.spec.output || t.inputs.length !== 2)
      return;
    const e = this._selectConvKernel(
      A(this._model.convChannels.get(t.conv.id).inputChannels),
      !1
    );
    if (!(e === "subgroup-matrix" && this.subgroupMatrixSubPixel) && !(e === "implicit-gemm" && this.gemm.decoderSubPixel && this.gemm.weightLayout === "k-major"))
      return;
    const i = t.inputs[0].upsample ? 0 : t.inputs[1].upsample ? 1 : -1;
    if (i !== -1)
      return {
        sourceBlocks: t.inputs.map(
          (n) => A(this._model.channelsByValue.get(n.value))
        ),
        upsampledSource: i
      };
  }
  _subgroupMatrixSpec(t, e, i, n, o, a, s, u = !1) {
    const l = this.subgroupMatrix;
    return {
      key: `subgroup-matrix/${this.precision}/${e}/${l.dialect}/${l.componentType}-${l.resultType}-${l.size}-sg${l.subgroupSize}/n${a}${this.subgroupMatrixDoubleBuffer ? "-db" : ""}/${t}`,
      kernel: "subgroup-matrix",
      code: oo(
        this.precision,
        e,
        i,
        n,
        o,
        l,
        a,
        this.subgroupMatrixDoubleBuffer,
        s,
        u
      )
    };
  }
  /**
   * Output fragments per workgroup for a subgroup-matrix layer: the default
   * unless that leaves fewer than SUBGROUP_MATRIX_MIN_WORKGROUPS workgroups,
   * where one fragment keeps more of the GPU busy (low-resolution layers).
   * Never more fragments than the output channels fill (the final RGB layer).
   */
  _subgroupMatrixFragmentsFor(t) {
    const e = Math.min(
      this.subgroupMatrixOutputFragments,
      Math.ceil(A(t.channels) * 4 / this.subgroupMatrix.size)
    );
    return this._subgroupMatrixFixedFragments || e === 1 ? e : Math.ceil(t.width / qt) * Math.ceil(t.height / Qt) * Math.ceil(A(t.channels) * 4 / (e * this.subgroupMatrix.size)) < io ? 1 : e;
  }
  // Wider output tiles reuse each input load across twice as many channels.
  // Require full output blocks and keep the validated base tile as fallback.
  _gemmForOutput(t) {
    if (this.gemm.tilePolicy !== "output-aligned" || this.gemm.workgroupSize[0] !== 8 || t <= 0 || t % 16 !== 0)
      return this.gemm;
    const e = this._gemmByOutputBlocks.get(t);
    if (e) return e;
    const i = Object.freeze({
      ...this.gemm,
      workgroupSize: Object.freeze([16, this.gemm.workgroupSize[1]])
    }), n = ft(i), o = Ct(i), a = this._device.limits, u = n.workgroupX <= a.maxComputeWorkgroupSizeX && n.workgroupY <= a.maxComputeWorkgroupSizeY && n.workgroupX * n.workgroupY <= a.maxComputeInvocationsPerWorkgroup && (o.input + o.weights) * 4 * (this.precision === "fp16" ? 2 : 4) <= a.maxComputeWorkgroupStorageSize ? i : this.gemm;
    return this._gemmByOutputBlocks.set(t, u), u;
  }
  // Keep fusion on the Large native 8x8 mixed-precision configuration measured
  // on Metal. Other matrix shapes retain separate pooling.
  _matrixPool() {
    const t = this.subgroupMatrix;
    return this._model.spec.family === "oidn-unet-large" && this.precision === "fp16" && (t == null ? void 0 : t.dialect) === "naga" && t.size === 8 && t.subgroupSize === 32 && t.componentType === "f16" && t.resultType === "f32";
  }
  _convPoolOptions() {
    return this._matrixPool() ? { fuseConvPool: !0 } : { fuseConvPool: this._quadConvLayers.size > 0, fuseConvPoolLayers: this._quadConvLayers };
  }
  _quadTileHeight(t) {
    return this._device.limits.maxComputeWorkgroupStorageSize >= Ve(t, dt) ? dt : dt / 2;
  }
  _quadPipelineSpec(t, e) {
    const i = this._quadTileHeight(t);
    return {
      key: `conv-spatial-quad/in${t}/${e ? "pool" : "relu"}/h${i}`,
      kernel: "spatial",
      quad: !0,
      code: Hn(t, e, i)
    };
  }
  _coalescedPool() {
    return this.gemm.poolLayout === "channels" && (this.kernelSetting === "auto" || this.kernelSetting === "implicit-gemm" || this.kernelSetting === "subgroup-matrix");
  }
  _selectConvKernel(t, e, i) {
    var o;
    const n = this.precision === "fp16" && t <= this.maxSpatialInputBlocks;
    return this.kernelSetting === "direct" ? "direct" : this.kernelSetting === "spatial" ? n ? "spatial" : "direct" : this.kernelSetting === "implicit-gemm" ? e ? "direct" : "implicit-gemm" : this.kernelSetting === "subgroup" ? this.subgroupsAvailable ? "subgroup" : "direct" : this.kernelSetting === "subgroup-matrix" ? e ? ((o = this.subgroupMatrix) == null ? void 0 : o.dialect) === "naga" ? "subgroup-matrix" : "direct" : this.subgroupMatrix ? "subgroup-matrix" : "implicit-gemm" : e ? "direct" : i && this._quadConvLayers.has(i) ? "spatial" : "implicit-gemm";
  }
  _nodePipeline(t, e) {
    const { key: i, code: n } = this._nodePipelineSpec(t, e);
    return this._pipeline(i, n);
  }
  _createExecution(t, e) {
    const i = Mn(this._model, t, e, this._convPoolOptions()), n = i.nodes.some((c) => c.op === "fusedConvReluMaxPool2d"), o = /* @__PURE__ */ new Map(), a = [], s = [], u = /* @__PURE__ */ new Map();
    i.nodes.forEach((c, d) => {
      for (const h of so(c)) u.set(h, d);
    }), u.set(i.spec.output, i.nodes.length);
    const l = [], p = (c) => (l.push(c), this._resources.track("gpu-buffer", c));
    try {
      const c = (w, _, T, B) => {
        const C = Nn(_, T), P = s.filter((S) => S.lastUse < B);
        let I = P.filter((S) => S.capacity >= C).sort((S, F) => S.capacity - F.capacity)[0];
        !I && n && (I = P.sort((S, F) => F.capacity - S.capacity)[0]), I || (I = { capacity: 0, lastUse: -2, values: [] }, s.push(I)), I.capacity = Math.max(I.capacity, C), I.lastUse = u.get(w) ?? -1, I.values.push(w);
      };
      c(
        i.spec.input,
        i.inputShape,
        this.precision === "fp16" ? 2 : 4,
        -1
      ), i.plannedNodes.forEach(({ node: w, outputShape: _ }, T) => {
        const B = w.id === i.spec.output;
        c(
          w.id,
          _,
          B || this.precision === "fp32" ? 4 : 2,
          T
        );
      }), s.forEach((w, _) => {
        const T = p(this._device.createBuffer({
          label: `oidn/activation/${t}x${e}/${_}`,
          size: yi(w.capacity, 4),
          usage: ot.STORAGE | ot.COPY_SRC | ot.COPY_DST
        }));
        a.push({ buffer: T, capacity: w.capacity });
        for (const B of w.values) o.set(B, T);
      });
      const d = this._model.inputChannels / 3, h = `pack/${this.precision}/${d}`, g = this._pipeline(
        h,
        Pr(this.precision, d)
      ), f = [], y = [], m = [], v = [], $ = [], k = [];
      i.plannedNodes.forEach(({ node: w, outputShape: _ }, T) => {
        const B = w.id === i.spec.output, C = this.subgroupMatrix ? this._subgroupMatrixFragmentsFor(_) : 0, P = this._nodePipelineSpec(w, B, C);
        P.kernel && this.usedKernels.add(P.kernel);
        const I = this._pipeline(P.key, P.code);
        f.push(I), y.push(P.kernel ?? "direct"), m.push(P.quad ?? !1), v.push(P.kernel === "subgroup-matrix" ? C : 0);
        const S = o.get(w.id);
        let F, rt, Q;
        if (w.op === "conv2d") {
          const K = i.valueShapes.get(w.input);
          Q = w.id, rt = [
            K.width,
            K.height,
            _.width,
            _.height,
            A(K.channels),
            A(_.channels)
          ];
          const at = this._packedConvs.get(Q);
          F = [
            { binding: 0, resource: { buffer: o.get(w.input) } },
            { binding: 1, resource: { buffer: at.weights } },
            { binding: 2, resource: { buffer: at.bias } },
            { binding: 3, resource: { buffer: S } }
          ];
        } else if (w.op === "maxPool2d") {
          const K = i.valueShapes.get(w.input);
          rt = [
            K.width,
            K.height,
            _.width,
            _.height,
            A(_.channels)
          ], F = [
            { binding: 0, resource: { buffer: o.get(w.input) } },
            { binding: 1, resource: { buffer: S } }
          ];
        } else if (w.op === "fusedConvReluMaxPool2d") {
          const K = i.valueShapes.get(w.input);
          Q = w.conv.id, rt = [
            K.width,
            K.height,
            _.width,
            _.height,
            A(K.channels),
            A(_.channels)
          ];
          const at = this._packedConvs.get(Q);
          F = [
            { binding: 0, resource: { buffer: o.get(w.input) } },
            { binding: 1, resource: { buffer: at.weights } },
            { binding: 2, resource: { buffer: at.bias } },
            { binding: 3, resource: { buffer: S } }
          ];
        } else if (w.op === "fusedUpsampleConcatConv2d") {
          Q = w.conv.id;
          const K = i.valueShapes.get(w.inputs[0].value), at = i.valueShapes.get(w.inputs[1].value);
          rt = [
            _.width,
            _.height,
            A(_.channels),
            A(this._model.convChannels.get(Q).inputChannels),
            K.width,
            K.height,
            at.width,
            at.height
          ];
          const kt = this._packedConvs.get(Q);
          F = [
            {
              binding: 0,
              resource: { buffer: o.get(w.inputs[0].value) }
            },
            {
              binding: 1,
              resource: { buffer: o.get(w.inputs[1].value) }
            },
            { binding: 2, resource: { buffer: kt.weights } },
            { binding: 3, resource: { buffer: kt.bias } },
            { binding: 4, resource: { buffer: S } }
          ];
        } else
          throw new Error(`Unexpected native node ${w.op}`);
        const ct = p(
          Li(
            this._device,
            `oidn/${w.id}/params/${t}x${e}`,
            rt
          )
        );
        k.push(ct), F.push({ binding: F.length, resource: { buffer: ct } }), $.push(
          this._device.createBindGroup({
            label: `oidn/${w.id}/bindings`,
            layout: I.getBindGroupLayout(0),
            entries: F
          })
        );
      });
      const x = p(
        Li(
          this._device,
          `oidn/input/params/${t}x${e}`,
          [
            t,
            e,
            A(this._model.inputChannels),
            this._model.inputChannels
          ]
        )
      );
      return k.push(x), {
        plan: i,
        valueBuffers: o,
        slots: a,
        nodeBindings: $,
        nodePipelines: f,
        nodeKernels: y,
        nodeQuads: m,
        nodeFragments: v,
        inputPipeline: g,
        inputUniform: x,
        ownedBuffers: k,
        lastUsed: ++this._clock
      };
    } catch (c) {
      for (const d of l) this._releaseBuffer(d);
      throw c;
    }
  }
  _execution(t, e) {
    if (this._disposed) throw new Error("Native OIDN executor is disposed");
    const i = `${t}x${e}`;
    let n = this._executionCache.get(i);
    if (!n && (n = this._createExecution(t, e), this._executionCache.set(i, n), this._executionCache.size > this._shapeCacheSize)) {
      const o = [...this._executionCache.entries()].filter(([a]) => a !== i).sort((a, s) => a[1].lastUsed - s[1].lastUsed)[0];
      o && (this._executionCache.delete(o[0]), this._retireExecution(o[1]));
    }
    return n.lastUsed = ++this._clock, n;
  }
  /**
   * Releases an evicted plan. The synchronous core destroys it at once; the
   * browser executor waits for the queue first.
   */
  _retireExecution(t) {
    this._destroyExecution(t);
  }
  /** Allocates shape-dependent execution resources before interactive use. */
  prewarm(t) {
    for (const e of t)
      this._execution(e.width, e.height);
  }
  /** Captures per-pass GPU timestamps for the next execute call when supported. */
  profileNextExecution() {
    return this._device.features.has("timestamp-query") ? (this._profileNextExecution = !0, !0) : !1;
  }
  /** Shape-owned packed input; external preprocessing must write all lanes. */
  packedInputBuffer(t, e) {
    const i = this._execution(t, e);
    return i.valueBuffers.get(i.plan.spec.input);
  }
  /** Executes after a preprocessing pass has filled packedInputBuffer. */
  executePacked(t, e) {
    return this._execute([], t, e, !0);
  }
  execute(t, e, i) {
    return this._execute(t, e, i, !1);
  }
  _execute(t, e, i, n, o, a) {
    const s = this._model.inputChannels / 3;
    if (!n && t.length !== s)
      throw new Error(
        `Native OIDN expected ${s} input buffers, got ${t.length}`
      );
    const u = this._execution(e, i), l = u.valueBuffers.get(u.plan.spec.output), p = [
      ...n ? [] : ["input-pack"],
      ...u.plan.nodes.map(
        ($) => $.op === "fusedConvReluMaxPool2d" && this._quadConvLayers.has($.conv.id) ? `${$.conv.id}+${$.id}` : $.id
      )
    ], c = this._profileNextExecution && this._device.features.has("timestamp-query");
    this._profileNextExecution = !1;
    const d = p.length * 2, h = c ? this._resources.track(
      "gpu-query-set",
      this._device.createQuerySet({ type: "timestamp", count: d })
    ) : void 0, g = d * 8;
    let f, y;
    try {
      f = c ? this._resources.track(
        "gpu-buffer",
        this._device.createBuffer({
          label: `oidn/profile/resolve/${e}x${i}`,
          size: g,
          usage: ot.QUERY_RESOLVE | ot.COPY_SRC
        })
      ) : void 0, y = c ? this._resources.track(
        "gpu-buffer",
        this._device.createBuffer({
          label: `oidn/profile/readback/${e}x${i}`,
          size: g,
          usage: ot.COPY_DST | ot.MAP_READ
        })
      ) : void 0;
    } catch ($) {
      throw this._releaseBuffer(y), this._releaseBuffer(f), this._releaseQuerySet(h), $;
    }
    const m = ($, k) => ({
      label: $,
      ...h ? {
        timestampWrites: {
          querySet: h,
          beginningOfPassWriteIndex: k * 2,
          endOfPassWriteIndex: k * 2 + 1
        }
      } : {}
    });
    let v = l;
    try {
      const $ = o ?? this._device.createCommandEncoder({
        label: `oidn/native/${e}x${i}`
      });
      if (!n) {
        const k = t.map(
          (_, T) => ({ binding: T, resource: { buffer: _ } })
        );
        k.push({
          binding: s,
          resource: { buffer: u.valueBuffers.get(u.plan.spec.input) }
        }), k.push({
          binding: s + 1,
          resource: { buffer: u.inputUniform }
        });
        const x = this._device.createBindGroup({
          label: "oidn/input/bindings",
          layout: u.inputPipeline.getBindGroupLayout(0),
          entries: k
        }), w = $.beginComputePass(
          m("oidn/input-pack", 0)
        );
        w.setPipeline(u.inputPipeline), w.setBindGroup(0, x), w.dispatchWorkgroups(
          Math.ceil(e / tt),
          Math.ceil(i / tt),
          A(this._model.inputChannels)
        ), w.end();
      }
      u.plan.plannedNodes.forEach(({ node: k, outputShape: x }, w) => {
        var T;
        const _ = $.beginComputePass(
          m(`oidn/${u.plan.nodes[w].id}`, w + (n ? 0 : 1))
        );
        if (_.setPipeline(u.nodePipelines[w]), _.setBindGroup(0, u.nodeBindings[w]), k.op === "maxPool2d" && this._coalescedPool()) {
          const B = Math.ceil(
            x.width * A(x.channels) / tt
          ), C = this._device.limits.maxComputeWorkgroupsPerDimension;
          _.dispatchWorkgroups(
            Math.min(B, C),
            Math.ceil(x.height / tt),
            Math.ceil(B / C)
          );
        } else if (u.nodeKernels[w] === "subgroup-matrix")
          _.dispatchWorkgroups(
            Math.ceil(x.width * (k.op === "fusedConvReluMaxPool2d" ? 2 : 1) / qt),
            Math.ceil(x.height * (k.op === "fusedConvReluMaxPool2d" ? 2 : 1) / Qt),
            Math.ceil(
              A(x.channels) / (u.nodeFragments[w] * this.subgroupMatrix.size / 4)
            )
          );
        else if ((T = u.nodeQuads) != null && T[w]) {
          const B = k.op === "fusedConvReluMaxPool2d", C = B ? k.conv.id : k.id, P = A(this._model.convChannels.get(C).inputChannels), I = B ? 2 : 1, S = k.op === "fusedUpsampleConcatConv2d" ? dt : this._quadTileHeight(P);
          _.dispatchWorkgroups(
            Math.ceil(x.width * I / yt),
            Math.ceil(x.height * I / S)
          );
        } else if (u.nodeKernels[w] === "implicit-gemm") {
          const B = ft(this._gemmForOutput(A(x.channels))), C = k.op === "fusedUpsampleConcatConv2d" && this._subPixelDecoder(k) !== void 0;
          _.dispatchWorkgroups(
            Math.ceil(
              (C ? Math.ceil(x.width / 2) * Math.ceil(x.height / 2) : x.width * x.height) / B.tileM
            ),
            Math.ceil(
              A(x.channels) / B.tileNBlocks
            ),
            C ? 4 : 1
          );
        } else
          _.dispatchWorkgroups(
            Math.ceil(x.width / tt),
            Math.ceil(x.height / tt),
            A(x.channels)
          );
        _.end();
      }), h && ($.resolveQuerySet(
        h,
        0,
        d,
        f,
        0
      ), $.copyBufferToBuffer(
        f,
        0,
        y,
        0,
        g
      )), a && (v = a(l)), this._device.queue.submit([$.finish()]);
    } catch ($) {
      throw this._releaseBuffer(y), this._releaseBuffer(f), this._releaseQuerySet(h), $;
    }
    return h && (this._profileOperations++, this._readProfile(h, f, y, p)), v;
  }
  /**
   * Receives the timestamp queries of a profiled execution. The synchronous
   * core cannot read them back, so it releases them.
   */
  _readProfile(t, e, i, n) {
    this._releaseQuerySet(t), this._releaseBuffer(e), this._releaseBuffer(i), this._profileOperations--;
  }
  _releaseBuffer(t) {
    this._resources.release("gpu-buffer", t, () => t.destroy());
  }
  _releaseQuerySet(t) {
    this._resources.release(
      "gpu-query-set",
      t,
      () => t.destroy()
    );
  }
  _destroyExecution(t) {
    t.slots.forEach((e) => this._releaseBuffer(e.buffer)), t.ownedBuffers.forEach((e) => this._releaseBuffer(e));
  }
  getResourceInfo() {
    return this._resources.snapshot(
      this._retiredExecutions.size + this._profileOperations
    );
  }
  dispose() {
    if (!this._disposed) {
      this._disposed = !0;
      for (const t of this._packedConvs.values())
        this._releaseBuffer(t.weights), this._releaseBuffer(t.bias);
      this._packedConvs.clear();
      for (const t of this._executionCache.values())
        this._destroyExecution(t);
      this._executionCache.clear();
      for (const t of this._retiredExecutions)
        this._destroyExecution(t);
      this._retiredExecutions.clear();
    }
  }
}
function va(r, t) {
  return Er(r, t);
}
function _a(r, t) {
  return Cr(r, t);
}
const Xi = /* @__PURE__ */ new WeakMap();
class lo extends co {
  constructor(e, i, n) {
    super(e, i, n, !0);
    b(this, "_lastExecutionProfile");
  }
  // Inputs and outputs are buffers of the browser device, so they are GPUBuffers.
  execute(e, i, n) {
    return super.execute(e, i, n);
  }
  /** Appends the network and output conversion, then submits the whole tile. */
  executeTile(e, i, n, o, a) {
    return this._execute(
      i ?? [],
      n,
      o,
      i === void 0,
      e,
      (s) => a(s)
    );
  }
  get _asyncDevice() {
    return this._device;
  }
  get _pipelinePromises() {
    let e = Xi.get(this._device);
    return e || (e = /* @__PURE__ */ new Map(), Xi.set(this._device, e)), e;
  }
  getLastExecutionProfile() {
    return this._lastExecutionProfile;
  }
  _pipelineAsync(e, i) {
    const n = this._pipelineCache.get(e);
    if (n) return Promise.resolve(n);
    const o = this._pipelinePromises.get(e);
    if (o) return o;
    const a = this._asyncDevice.createComputePipelineAsync({
      label: `oidn/${e}`,
      layout: "auto",
      compute: {
        module: this._device.createShaderModule({
          label: `oidn/${e}`,
          code: i
        }),
        entryPoint: "main"
      }
    }).then((s) => (this._pipelineCache.set(e, s), this._pipelinePromises.delete(e), s), (s) => {
      throw this._pipelinePromises.delete(e), s;
    });
    return this._pipelinePromises.set(e, a), a;
  }
  _retireExecution(e) {
    this._retiredExecutions.add(e), this._asyncDevice.queue.onSubmittedWorkDone().catch(() => {
    }).then(() => {
      this._retiredExecutions.delete(e), this._destroyExecution(e);
    });
  }
  /** Compiles all shape-independent kernels before the model reports ready. */
  async prepare() {
    if (this._disposed) throw new Error("Native OIDN executor is disposed");
    const e = gi(this._model, this.subgroupMatrix ? { fuseConvPool: !1 } : this._convPoolOptions()), i = this._model.inputChannels / 3, n = [
      {
        key: `pack/${this.precision}/${i}`,
        code: Pr(this.precision, i)
      },
      ...e.nodes.map(
        (o) => this._nodePipelineSpec(o, o.id === e.spec.output)
      )
    ];
    await Promise.all(
      n.map(({ key: o, code: a }) => this._pipelineAsync(o, a))
    );
  }
  _readProfile(e, i, n, o) {
    this._lastExecutionProfile = (async () => {
      try {
        await n.mapAsync(Wi.READ);
        const a = new Uint32Array(n.getMappedRange()), s = (l) => a[l * 2 + 1] * 4294967296 + a[l * 2], u = o.map((l, p) => ({
          id: l,
          durationMs: (s(p * 2 + 1) - s(p * 2)) / 1e6
        }));
        return {
          totalMs: u.reduce(
            (l, p) => l + p.durationMs,
            0
          ),
          layers: u
        };
      } finally {
        n.mapState === "mapped" && n.unmap(), this._releaseQuerySet(e), this._releaseBuffer(i), this._releaseBuffer(n), this._profileOperations--;
      }
    })();
  }
  /** Executes interleaved CPU image data through the native GPU runtime. */
  async executeCPU(e, i, n) {
    const o = i * n * this._model.inputChannels;
    if (e.length !== o)
      throw new Error(
        `Native OIDN CPU input has ${e.length} values, expected ${o}`
      );
    const a = this._execution(i, n), s = this._model.inputChannels / 3, u = i * n;
    a.cpuInputBuffers || (a.cpuInputBuffers = Array.from({ length: s }, (h, g) => {
      const f = this._device.createBuffer({
        label: `oidn/cpu-input/${i}x${n}/${g}`,
        size: u * 16,
        usage: ot.STORAGE | ot.COPY_DST
      });
      return this._resources.track("gpu-buffer", f), a.ownedBuffers.push(f), f;
    }), a.cpuReadbackBuffer = this._device.createBuffer({
      label: `oidn/cpu-readback/${i}x${n}`,
      size: u * 16,
      usage: ot.COPY_DST | ot.MAP_READ
    }), this._resources.track("gpu-buffer", a.cpuReadbackBuffer), a.ownedBuffers.push(a.cpuReadbackBuffer));
    for (let h = 0; h < s; h++) {
      const g = new Float32Array(u * 4);
      for (let f = 0; f < u; f++) {
        const y = f * this._model.inputChannels + h * 3, m = f * 4;
        g[m] = e[y], g[m + 1] = e[y + 1], g[m + 2] = e[y + 2];
      }
      this._device.queue.writeBuffer(
        a.cpuInputBuffers[h],
        0,
        new Uint8Array(g.buffer, g.byteOffset, g.byteLength)
      );
    }
    const l = super.execute(a.cpuInputBuffers, i, n), p = this._device.createCommandEncoder({
      label: `oidn/cpu-readback/${i}x${n}`
    });
    p.copyBufferToBuffer(
      l,
      0,
      a.cpuReadbackBuffer,
      0,
      u * 16
    ), this._device.queue.submit([p.finish()]), await a.cpuReadbackBuffer.mapAsync(Wi.READ);
    const c = new Float32Array(
      a.cpuReadbackBuffer.getMappedRange()
    ), d = new Float32Array(u * 3);
    for (let h = 0; h < u; h++)
      d[h * 3] = c[h * 4], d[h * 3 + 1] = c[h * 4 + 1], d[h * 3 + 2] = c[h * 4 + 2];
    return a.cpuReadbackBuffer.unmap(), d;
  }
}
const po = "This is not an object", ho = "This is not a Float16Array object", Yi = "This constructor is not a subclass of Float16Array", Ar = "The constructor property value is not an object", fo = "Species constructor didn't return TypedArray object", go = "Derived constructor created TypedArray object which was too small length", de = "Attempting to access detached ArrayBuffer", ei = "Cannot convert undefined or null to object", ii = "Cannot mix BigInt and other types, use explicit conversions", Fi = "@@iterator property is not callable", Hi = "Reduce of empty array with no initial value", mo = "The comparison function must be either a function or undefined", Ke = "Offset is out of bounds";
function G(r) {
  return (t, ...e) => ut(r, t, e);
}
function ie(r, t) {
  return G(
    Zt(
      r,
      t
    ).get
  );
}
const {
  apply: ut,
  construct: ce,
  defineProperty: Gi,
  get: qe,
  getOwnPropertyDescriptor: Zt,
  getPrototypeOf: ye,
  has: ri,
  ownKeys: Or,
  set: ji,
  setPrototypeOf: zr
} = Reflect, $o = Proxy, {
  EPSILON: yo,
  MAX_SAFE_INTEGER: Vi,
  isFinite: Wr,
  isNaN: Jt
} = Number, {
  iterator: bt,
  species: vo,
  toStringTag: _i,
  for: _o
} = Symbol, te = Object, {
  create: Ue,
  defineProperty: ve,
  freeze: xo,
  is: Ki
} = te, ni = te.prototype, wo = (
  /** @type {any} */
  ni.__lookupGetter__ ? G(
    /** @type {any} */
    ni.__lookupGetter__
  ) : (r, t) => {
    if (r == null)
      throw j(
        ei
      );
    let e = te(r);
    do {
      const i = Zt(e, t);
      if (i !== void 0)
        return Pt(i, "get") ? i.get : void 0;
    } while ((e = ye(e)) !== null);
  }
), Pt = (
  /** @type {any} */
  te.hasOwn || G(ni.hasOwnProperty)
), Nr = Array, Ur = Nr.isArray, De = Nr.prototype, bo = G(De.join), ko = G(De.push), Io = G(
  De.toLocaleString
), xi = De[bt], To = G(xi), {
  abs: Bo,
  trunc: Dr
} = Math, Le = ArrayBuffer, Po = Le.isView, Lr = Le.prototype, Co = G(Lr.slice), So = ie(Lr, "byteLength"), oi = typeof SharedArrayBuffer < "u" ? SharedArrayBuffer : null, Mo = oi && ie(oi.prototype, "byteLength"), wi = ye(Uint8Array), Eo = wi.from, it = wi.prototype, Ao = it[bt], Oo = G(it.keys), zo = G(
  it.values
), Wo = G(
  it.entries
), No = G(it.set), qi = G(
  it.reverse
), Uo = G(it.fill), Do = G(
  it.copyWithin
), Qi = G(it.sort), ue = G(it.slice), Lo = G(
  it.subarray
), et = ie(
  it,
  "buffer"
), Wt = ie(
  it,
  "byteOffset"
), N = ie(
  it,
  "length"
), Rr = ie(
  it,
  _i
), Ro = Uint8Array, pt = Uint16Array, Zi = (...r) => ut(Eo, pt, r), bi = Uint32Array, Xo = Float32Array, Xt = ye([][bt]()), Re = G(Xt.next), Yo = G(function* () {
}().next), Fo = ye(Xt), j = TypeError, Qe = RangeError, Xr = WeakSet, Yr = Xr.prototype, Ho = G(Yr.add), Go = G(Yr.has), Xe = WeakMap, ki = Xe.prototype, Me = G(ki.get), jo = G(ki.has), Ii = G(ki.set), Fr = new Xe(), Vo = Ue(null, {
  next: {
    value: function() {
      const t = Me(Fr, this);
      return Re(t);
    }
  },
  [bt]: {
    value: function() {
      return this;
    }
  }
});
function be(r) {
  if (r[bt] === xi && Xt.next === Re)
    return r;
  const t = Ue(Vo);
  return Ii(Fr, t, To(r)), t;
}
const Hr = new Xe(), Gr = Ue(Fo, {
  next: {
    value: function() {
      const t = Me(Hr, this);
      return Yo(t);
    },
    writable: !0,
    configurable: !0
  }
});
for (const r of Or(Xt))
  r !== "next" && ve(Gr, r, Zt(Xt, r));
function Ji(r) {
  const t = Ue(Gr);
  return Ii(Hr, t, r), t;
}
function Ee(r) {
  return r !== null && typeof r == "object" || typeof r == "function";
}
function tr(r) {
  return r !== null && typeof r == "object";
}
function Ae(r) {
  return Rr(r) !== void 0;
}
function ai(r) {
  const t = Rr(r);
  return t === "BigInt64Array" || t === "BigUint64Array";
}
function Ko(r) {
  try {
    return Ur(r) ? !1 : (So(
      /** @type {any} */
      r
    ), !0);
  } catch {
    return !1;
  }
}
function jr(r) {
  if (oi === null)
    return !1;
  try {
    return Mo(
      /** @type {any} */
      r
    ), !0;
  } catch {
    return !1;
  }
}
function qo(r) {
  return Ko(r) || jr(r);
}
function er(r) {
  return Ur(r) ? r[bt] === xi && Xt.next === Re : !1;
}
function Qo(r) {
  return Ae(r) ? r[bt] === Ao && Xt.next === Re : !1;
}
function ke(r) {
  if (typeof r != "string")
    return !1;
  const t = +r;
  return r !== t + "" || !Wr(t) ? !1 : t === Dr(t);
}
const Oe = _o("__Float16Array__");
function Zo(r) {
  if (!tr(r))
    return !1;
  const t = ye(r);
  if (!tr(t))
    return !1;
  const e = t.constructor;
  if (e === void 0)
    return !1;
  if (!Ee(e))
    throw j(Ar);
  return ri(e, Oe);
}
const ui = 1 / yo;
function Jo(r) {
  return r + ui - ui;
}
const Vr = 6103515625e-14, ta = 65504, Kr = 9765625e-10, ir = Kr * Vr, ea = Kr * ui;
function ia(r) {
  const t = +r;
  if (!Wr(t) || t === 0)
    return t;
  const e = t > 0 ? 1 : -1, i = Bo(t);
  if (i < Vr)
    return e * Jo(i / ir) * ir;
  const n = (1 + ea) * i, o = n - (n - i);
  return o > ta || Jt(o) ? e * (1 / 0) : e * o;
}
const qr = new Le(4), Qr = new Xo(qr), Zr = new bi(qr), mt = new pt(512), $t = new Ro(512);
for (let r = 0; r < 256; ++r) {
  const t = r - 127;
  t < -24 ? (mt[r] = 0, mt[r | 256] = 32768, $t[r] = 24, $t[r | 256] = 24) : t < -14 ? (mt[r] = 1024 >> -t - 14, mt[r | 256] = 1024 >> -t - 14 | 32768, $t[r] = -t - 1, $t[r | 256] = -t - 1) : t <= 15 ? (mt[r] = t + 15 << 10, mt[r | 256] = t + 15 << 10 | 32768, $t[r] = 13, $t[r | 256] = 13) : t < 128 ? (mt[r] = 31744, mt[r | 256] = 64512, $t[r] = 24, $t[r | 256] = 24) : (mt[r] = 31744, mt[r | 256] = 64512, $t[r] = 13, $t[r | 256] = 13);
}
function wt(r) {
  Qr[0] = ia(r);
  const t = Zr[0], e = t >> 23 & 511;
  return mt[e] + ((t & 8388607) >> $t[e]);
}
const Ti = new bi(2048);
for (let r = 1; r < 1024; ++r) {
  let t = r << 13, e = 0;
  for (; !(t & 8388608); )
    t <<= 1, e -= 8388608;
  t &= -8388609, e += 947912704, Ti[r] = t | e;
}
for (let r = 1024; r < 2048; ++r)
  Ti[r] = 939524096 + (r - 1024 << 13);
const re = new bi(64);
for (let r = 1; r < 31; ++r)
  re[r] = r << 23;
re[31] = 1199570944;
re[32] = 2147483648;
for (let r = 33; r < 63; ++r)
  re[r] = 2147483648 + (r - 32 << 23);
re[63] = 3347054592;
const Jr = new pt(64);
for (let r = 1; r < 64; ++r)
  r !== 32 && (Jr[r] = 1024);
function L(r) {
  const t = r >> 10;
  return Zr[0] = Ti[Jr[t] + (r & 1023)] + re[t], Qr[0];
}
function Bt(r) {
  const t = +r;
  return Jt(t) || t === 0 ? 0 : Dr(t);
}
function Ze(r) {
  const t = Bt(r);
  return t < 0 ? 0 : t < Vi ? t : Vi;
}
function Ie(r, t) {
  if (!Ee(r))
    throw j(po);
  const e = r.constructor;
  if (e === void 0)
    return t;
  if (!Ee(e))
    throw j(Ar);
  const i = e[vo];
  return i ?? t;
}
function he(r) {
  if (jr(r))
    return !1;
  try {
    return Co(r, 0, 0), !1;
  } catch {
  }
  return !0;
}
function rr(r, t) {
  const e = Jt(r), i = Jt(t);
  if (e && i)
    return 0;
  if (e)
    return 1;
  if (i || r < t)
    return -1;
  if (r > t)
    return 1;
  if (r === 0 && t === 0) {
    const n = Ki(r, 0), o = Ki(t, 0);
    if (!n && o)
      return -1;
    if (n && !o)
      return 1;
  }
  return 0;
}
const Bi = 2, ze = new Xe();
function jt(r) {
  return jo(ze, r) || !Po(r) && Zo(r);
}
function W(r) {
  if (!jt(r))
    throw j(ho);
}
function Te(r, t) {
  const e = jt(r), i = Ae(r);
  if (!e && !i)
    throw j(fo);
  if (typeof t == "number") {
    let n;
    if (e) {
      const o = M(r);
      n = N(o);
    } else
      n = N(r);
    if (n < t)
      throw j(
        go
      );
  }
  if (ai(r))
    throw j(ii);
}
function M(r) {
  const t = Me(ze, r);
  if (t !== void 0) {
    const n = et(t);
    if (he(n))
      throw j(de);
    return t;
  }
  const e = (
    /** @type {any} */
    r.buffer
  );
  if (he(e))
    throw j(de);
  const i = ce(R, [
    e,
    /** @type {any} */
    r.byteOffset,
    /** @type {any} */
    r.length
  ], r.constructor);
  return Me(ze, i);
}
function nr(r) {
  const t = N(r), e = [];
  for (let i = 0; i < t; ++i)
    e[i] = L(r[i]);
  return e;
}
const tn = new Xr();
for (const r of Or(it)) {
  if (r === _i)
    continue;
  const t = Zt(it, r);
  Pt(t, "get") && typeof t.get == "function" && Ho(tn, t.get);
}
const ra = xo(
  /** @type {ProxyHandler<Float16BitsArray>} */
  {
    get(r, t, e) {
      return ke(t) && Pt(r, t) ? L(qe(r, t)) : Go(tn, wo(r, t)) ? qe(r, t) : qe(r, t, e);
    },
    set(r, t, e, i) {
      return ke(t) && Pt(r, t) ? ji(r, t, wt(e)) : ji(r, t, e, i);
    },
    getOwnPropertyDescriptor(r, t) {
      if (ke(t) && Pt(r, t)) {
        const e = Zt(r, t);
        return e.value = L(e.value), e;
      }
      return Zt(r, t);
    },
    defineProperty(r, t, e) {
      return ke(t) && Pt(r, t) && Pt(e, "value") && (e.value = wt(e.value)), Gi(r, t, e);
    }
  }
);
class R {
  /** @see https://tc39.es/ecma262/#sec-typedarray */
  constructor(t, e, i) {
    let n;
    if (jt(t))
      n = ce(pt, [M(t)], new.target);
    else if (Ee(t) && !qo(t)) {
      let a, s;
      if (Ae(t)) {
        a = t, s = N(t);
        const u = et(t);
        if (he(u))
          throw j(de);
        if (ai(t))
          throw j(ii);
        const l = new Le(
          s * Bi
        );
        n = ce(pt, [l], new.target);
      } else {
        const u = t[bt];
        if (u != null && typeof u != "function")
          throw j(Fi);
        u != null ? er(t) ? (a = t, s = t.length) : (a = [.../** @type {Iterable<unknown>} */
        t], s = a.length) : (a = /** @type {ArrayLike<unknown>} */
        t, s = Ze(a.length)), n = ce(pt, [s], new.target);
      }
      for (let u = 0; u < s; ++u)
        n[u] = wt(a[u]);
    } else
      n = ce(pt, arguments, new.target);
    const o = (
      /** @type {any} */
      new $o(n, ra)
    );
    return Ii(ze, o, n), o;
  }
  /**
   * limitation: `Object.getOwnPropertyNames(Float16Array)` or `Reflect.ownKeys(Float16Array)` include this key
   * @see https://tc39.es/ecma262/#sec-%typedarray%.from
   */
  static from(t, ...e) {
    const i = this;
    if (!ri(i, Oe))
      throw j(
        Yi
      );
    if (i === R) {
      if (jt(t) && e.length === 0) {
        const p = M(t), c = new pt(
          et(p),
          Wt(p),
          N(p)
        );
        return new R(
          et(ue(c))
        );
      }
      if (e.length === 0)
        return new R(
          et(
            Zi(t, wt)
          )
        );
      const u = e[0], l = e[1];
      return new R(
        et(
          Zi(t, function(p, ...c) {
            return wt(
              ut(u, this, [p, ...be(c)])
            );
          }, l)
        )
      );
    }
    let n, o;
    const a = t[bt];
    if (a != null && typeof a != "function")
      throw j(Fi);
    if (a != null)
      er(t) ? (n = t, o = t.length) : Qo(t) ? (n = t, o = N(t)) : (n = [...t], o = n.length);
    else {
      if (t == null)
        throw j(
          ei
        );
      n = te(t), o = Ze(n.length);
    }
    const s = new i(o);
    if (e.length === 0)
      for (let u = 0; u < o; ++u)
        s[u] = /** @type {number} */
        n[u];
    else {
      const u = e[0], l = e[1];
      for (let p = 0; p < o; ++p)
        s[p] = ut(u, l, [n[p], p]);
    }
    return s;
  }
  /**
   * limitation: `Object.getOwnPropertyNames(Float16Array)` or `Reflect.ownKeys(Float16Array)` include this key
   * @see https://tc39.es/ecma262/#sec-%typedarray%.of
   */
  static of(...t) {
    const e = this;
    if (!ri(e, Oe))
      throw j(
        Yi
      );
    const i = t.length;
    if (e === R) {
      const o = new R(i), a = M(o);
      for (let s = 0; s < i; ++s)
        a[s] = wt(t[s]);
      return o;
    }
    const n = new e(i);
    for (let o = 0; o < i; ++o)
      n[o] = t[o];
    return n;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.keys */
  keys() {
    W(this);
    const t = M(this);
    return Oo(t);
  }
  /**
   * limitation: returns a object whose prototype is not `%ArrayIteratorPrototype%`
   * @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.values
   */
  values() {
    W(this);
    const t = M(this);
    return Ji(function* () {
      for (const e of zo(t))
        yield L(e);
    }());
  }
  /**
   * limitation: returns a object whose prototype is not `%ArrayIteratorPrototype%`
   * @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.entries
   */
  entries() {
    W(this);
    const t = M(this);
    return Ji(function* () {
      for (const [e, i] of Wo(t))
        yield (
          /** @type {[number, number]} */
          [e, L(i)]
        );
    }());
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.at */
  at(t) {
    W(this);
    const e = M(this), i = N(e), n = Bt(t), o = n >= 0 ? n : i + n;
    if (!(o < 0 || o >= i))
      return L(e[o]);
  }
  /** @see https://tc39.es/proposal-change-array-by-copy/#sec-%typedarray%.prototype.with */
  with(t, e) {
    W(this);
    const i = M(this), n = N(i), o = Bt(t), a = o >= 0 ? o : n + o, s = +e;
    if (a < 0 || a >= n)
      throw Qe(Ke);
    const u = new pt(
      et(i),
      Wt(i),
      N(i)
    ), l = new R(
      et(
        ue(u)
      )
    ), p = M(l);
    return p[a] = wt(s), l;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.map */
  map(t, ...e) {
    W(this);
    const i = M(this), n = N(i), o = e[0], a = Ie(i, R);
    if (a === R) {
      const u = new R(n), l = M(u);
      for (let p = 0; p < n; ++p) {
        const c = L(i[p]);
        l[p] = wt(
          ut(t, o, [c, p, this])
        );
      }
      return u;
    }
    const s = new a(n);
    Te(s, n);
    for (let u = 0; u < n; ++u) {
      const l = L(i[u]);
      s[u] = ut(t, o, [l, u, this]);
    }
    return (
      /** @type {any} */
      s
    );
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.filter */
  filter(t, ...e) {
    W(this);
    const i = M(this), n = N(i), o = e[0], a = [];
    for (let l = 0; l < n; ++l) {
      const p = L(i[l]);
      ut(t, o, [p, l, this]) && ko(a, p);
    }
    const s = Ie(i, R), u = new s(a);
    return Te(u), /** @type {any} */
    u;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.reduce */
  reduce(t, ...e) {
    W(this);
    const i = M(this), n = N(i);
    if (n === 0 && e.length === 0)
      throw j(Hi);
    let o, a;
    e.length === 0 ? (o = L(i[0]), a = 1) : (o = e[0], a = 0);
    for (let s = a; s < n; ++s)
      o = t(
        o,
        L(i[s]),
        s,
        this
      );
    return o;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.reduceright */
  reduceRight(t, ...e) {
    W(this);
    const i = M(this), n = N(i);
    if (n === 0 && e.length === 0)
      throw j(Hi);
    let o, a;
    e.length === 0 ? (o = L(i[n - 1]), a = n - 2) : (o = e[0], a = n - 1);
    for (let s = a; s >= 0; --s)
      o = t(
        o,
        L(i[s]),
        s,
        this
      );
    return o;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.foreach */
  forEach(t, ...e) {
    W(this);
    const i = M(this), n = N(i), o = e[0];
    for (let a = 0; a < n; ++a)
      ut(t, o, [
        L(i[a]),
        a,
        this
      ]);
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.find */
  find(t, ...e) {
    W(this);
    const i = M(this), n = N(i), o = e[0];
    for (let a = 0; a < n; ++a) {
      const s = L(i[a]);
      if (ut(t, o, [s, a, this]))
        return s;
    }
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.findindex */
  findIndex(t, ...e) {
    W(this);
    const i = M(this), n = N(i), o = e[0];
    for (let a = 0; a < n; ++a) {
      const s = L(i[a]);
      if (ut(t, o, [s, a, this]))
        return a;
    }
    return -1;
  }
  /** @see https://tc39.es/proposal-array-find-from-last/index.html#sec-%typedarray%.prototype.findlast */
  findLast(t, ...e) {
    W(this);
    const i = M(this), n = N(i), o = e[0];
    for (let a = n - 1; a >= 0; --a) {
      const s = L(i[a]);
      if (ut(t, o, [s, a, this]))
        return s;
    }
  }
  /** @see https://tc39.es/proposal-array-find-from-last/index.html#sec-%typedarray%.prototype.findlastindex */
  findLastIndex(t, ...e) {
    W(this);
    const i = M(this), n = N(i), o = e[0];
    for (let a = n - 1; a >= 0; --a) {
      const s = L(i[a]);
      if (ut(t, o, [s, a, this]))
        return a;
    }
    return -1;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.every */
  every(t, ...e) {
    W(this);
    const i = M(this), n = N(i), o = e[0];
    for (let a = 0; a < n; ++a)
      if (!ut(t, o, [
        L(i[a]),
        a,
        this
      ]))
        return !1;
    return !0;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.some */
  some(t, ...e) {
    W(this);
    const i = M(this), n = N(i), o = e[0];
    for (let a = 0; a < n; ++a)
      if (ut(t, o, [
        L(i[a]),
        a,
        this
      ]))
        return !0;
    return !1;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.set */
  set(t, ...e) {
    W(this);
    const i = M(this), n = Bt(e[0]);
    if (n < 0)
      throw Qe(Ke);
    if (t == null)
      throw j(
        ei
      );
    if (ai(t))
      throw j(
        ii
      );
    if (jt(t))
      return No(
        M(this),
        M(t),
        n
      );
    if (Ae(t)) {
      const u = et(t);
      if (he(u))
        throw j(de);
    }
    const o = N(i), a = te(t), s = Ze(a.length);
    if (n === 1 / 0 || s + n > o)
      throw Qe(Ke);
    for (let u = 0; u < s; ++u)
      i[u + n] = wt(a[u]);
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.reverse */
  reverse() {
    W(this);
    const t = M(this);
    return qi(t), this;
  }
  /** @see https://tc39.es/proposal-change-array-by-copy/#sec-%typedarray%.prototype.toReversed */
  toReversed() {
    W(this);
    const t = M(this), e = new pt(
      et(t),
      Wt(t),
      N(t)
    ), i = new R(
      et(
        ue(e)
      )
    ), n = M(i);
    return qi(n), i;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.fill */
  fill(t, ...e) {
    W(this);
    const i = M(this);
    return Uo(
      i,
      wt(t),
      ...be(e)
    ), this;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.copywithin */
  copyWithin(t, e, ...i) {
    W(this);
    const n = M(this);
    return Do(n, t, e, ...be(i)), this;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.sort */
  sort(t) {
    W(this);
    const e = M(this), i = t !== void 0 ? t : rr;
    return Qi(e, (n, o) => i(L(n), L(o))), this;
  }
  /** @see https://tc39.es/proposal-change-array-by-copy/#sec-%typedarray%.prototype.toSorted */
  toSorted(t) {
    W(this);
    const e = M(this);
    if (t !== void 0 && typeof t != "function")
      throw new j(mo);
    const i = t !== void 0 ? t : rr, n = new pt(
      et(e),
      Wt(e),
      N(e)
    ), o = new R(
      et(
        ue(n)
      )
    ), a = M(o);
    return Qi(a, (s, u) => i(L(s), L(u))), o;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.slice */
  slice(t, e) {
    W(this);
    const i = M(this), n = Ie(i, R);
    if (n === R) {
      const g = new pt(
        et(i),
        Wt(i),
        N(i)
      );
      return new R(
        et(
          ue(g, t, e)
        )
      );
    }
    const o = N(i), a = Bt(t), s = e === void 0 ? o : Bt(e);
    let u;
    a === -1 / 0 ? u = 0 : a < 0 ? u = o + a > 0 ? o + a : 0 : u = o < a ? o : a;
    let l;
    s === -1 / 0 ? l = 0 : s < 0 ? l = o + s > 0 ? o + s : 0 : l = o < s ? o : s;
    const p = l - u > 0 ? l - u : 0, c = new n(p);
    if (Te(c, p), p === 0)
      return c;
    const d = et(i);
    if (he(d))
      throw j(de);
    let h = 0;
    for (; u < l; )
      c[h] = L(i[u]), ++u, ++h;
    return (
      /** @type {any} */
      c
    );
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.subarray */
  subarray(t, e) {
    W(this);
    const i = M(this), n = Ie(i, R), o = new pt(
      et(i),
      Wt(i),
      N(i)
    ), a = Lo(o, t, e), s = new n(
      et(a),
      Wt(a),
      N(a)
    );
    return Te(s), /** @type {any} */
    s;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.indexof */
  indexOf(t, ...e) {
    W(this);
    const i = M(this), n = N(i);
    let o = Bt(e[0]);
    if (o === 1 / 0)
      return -1;
    o < 0 && (o += n, o < 0 && (o = 0));
    for (let a = o; a < n; ++a)
      if (Pt(i, a) && L(i[a]) === t)
        return a;
    return -1;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.lastindexof */
  lastIndexOf(t, ...e) {
    W(this);
    const i = M(this), n = N(i);
    let o = e.length >= 1 ? Bt(e[0]) : n - 1;
    if (o === -1 / 0)
      return -1;
    o >= 0 ? o = o < n - 1 ? o : n - 1 : o += n;
    for (let a = o; a >= 0; --a)
      if (Pt(i, a) && L(i[a]) === t)
        return a;
    return -1;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.includes */
  includes(t, ...e) {
    W(this);
    const i = M(this), n = N(i);
    let o = Bt(e[0]);
    if (o === 1 / 0)
      return !1;
    o < 0 && (o += n, o < 0 && (o = 0));
    const a = Jt(t);
    for (let s = o; s < n; ++s) {
      const u = L(i[s]);
      if (a && Jt(u) || u === t)
        return !0;
    }
    return !1;
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.join */
  join(t) {
    W(this);
    const e = M(this), i = nr(e);
    return bo(i, t);
  }
  /** @see https://tc39.es/ecma262/#sec-%typedarray%.prototype.tolocalestring */
  toLocaleString(...t) {
    W(this);
    const e = M(this), i = nr(e);
    return Io(i, ...be(t));
  }
  /** @see https://tc39.es/ecma262/#sec-get-%typedarray%.prototype-@@tostringtag */
  get [_i]() {
    if (jt(this))
      return (
        /** @type {any} */
        "Float16Array"
      );
  }
}
ve(R, "BYTES_PER_ELEMENT", {
  value: Bi
});
ve(R, Oe, {});
zr(R, wi);
const We = R.prototype;
ve(We, "BYTES_PER_ELEMENT", {
  value: Bi
});
ve(We, bt, {
  value: We.values,
  writable: !0,
  configurable: !0
});
zr(We, it);
const or = /* @__PURE__ */ new WeakMap();
function na(r, t) {
  let e = or.get(r);
  e || (e = /* @__PURE__ */ new Map(), or.set(r, e));
  let i = e.get(t);
  if (!i) {
    const n = r.createShaderModule({
      label: `oidn/webnn/input-pack/${t}`,
      code: ua(t)
    }), o = r.createShaderModule({
      label: "oidn/webnn/output-unpack",
      code: sa()
    });
    i = {
      input: r.createComputePipeline({
        label: `oidn/webnn/input-pack/${t}`,
        layout: "auto",
        compute: { module: n, entryPoint: "main" }
      }),
      output: r.createComputePipeline({
        label: "oidn/webnn/output-unpack",
        layout: "auto",
        compute: { module: o, entryPoint: "main" }
      })
    }, e.set(t, i);
  }
  return i;
}
const Ot = 8;
function en(r, t) {
  return Math.ceil(r / t) * t;
}
function oa(r, t, e, i) {
  const n = r.createBuffer({
    label: t,
    size: en(e.byteLength, 4),
    usage: i,
    mappedAtCreation: !0
  });
  return new Uint8Array(n.getMappedRange()).set(
    new Uint8Array(e.buffer, e.byteOffset, e.byteLength)
  ), n.unmap(), n;
}
function ar(r, t, e) {
  const i = new Uint32Array(en(e.length, 4));
  return i.set(e), oa(r, t, i, GPUBufferUsage.UNIFORM);
}
function Je(r, t, e, i) {
  var n, o, a, s;
  return !!((s = (a = (o = (n = r == null ? void 0 : r[t]) == null ? void 0 : n[e]) == null ? void 0 : o.dataTypes) == null ? void 0 : a.includes) != null && s.call(a, i));
}
function aa(r, t) {
  if (t === "fp16" && r.desc.dataType === "Float16")
    return new Uint8Array(
      r.data.buffer,
      r.data.byteOffset,
      r.data.byteLength
    );
  if (t === "fp32" && r.desc.dataType === "Float32")
    return new Uint8Array(
      r.data.buffer,
      r.data.byteOffset,
      r.data.byteLength
    );
  const e = r.desc.dataType === "Float32" ? new Float32Array(
    r.data.buffer,
    r.data.byteOffset,
    r.data.byteLength / 4
  ) : new R(
    r.data.buffer,
    r.data.byteOffset,
    r.data.byteLength / 2
  ), i = t === "fp16" ? new R(e) : new Float32Array(e);
  return new Uint8Array(
    i.buffer,
    i.byteOffset,
    i.byteLength
  );
}
function ua(r) {
  const t = Array.from(
    { length: r },
    (i, n) => `@group(0) @binding(${n}) var<storage, read> input${n}: array<vec4<f32>>;`
  ).join(`
`), e = Array.from({ length: r }, (i, n) => {
    const o = n * 3;
    return `if (channel < ${o + 3}u) {
      return input${n}[pixel][channel - ${o}u];
    }`;
  }).join(`
  `);
  return (
    /* wgsl */
    `enable f16;
struct Params { width: u32, height: u32, channels: u32, padding: u32 }
${t}
@group(0) @binding(${r}) var<storage, read_write> outputData: array<f16>;
@group(0) @binding(${r + 1}) var<uniform> params: Params;

fn readChannel(pixel: u32, channel: u32) -> f32 {
  ${e}
  return 0.0;
}

@compute @workgroup_size(${Ot}, ${Ot}, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= params.width || gid.y >= params.height || gid.z >= params.channels) {
    return;
  }
  let pixel = gid.y * params.width + gid.x;
  let outputIndex = (gid.z * params.height + gid.y) * params.width + gid.x;
  outputData[outputIndex] = f16(readChannel(pixel, gid.z));
}
`
  );
}
function sa() {
  return (
    /* wgsl */
    `enable f16;
struct Params { width: u32, height: u32, padding0: u32, padding1: u32 }
@group(0) @binding(0) var<storage, read> inputData: array<f16>;
@group(0) @binding(1) var<storage, read_write> outputData: array<vec4<f32>>;
@group(0) @binding(2) var<uniform> params: Params;

@compute @workgroup_size(${Ot}, ${Ot}, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= params.width || gid.y >= params.height) { return; }
  let pixel = gid.y * params.width + gid.x;
  let plane = params.width * params.height;
  outputData[pixel] = vec4<f32>(
    f32(inputData[pixel]),
    f32(inputData[plane + pixel]),
    f32(inputData[plane * 2u + pixel]),
    0.0
  );
}
`
  );
}
function ca(r, t) {
  if (t === "fp32")
    throw new Error(
      "OIDN WebNN GPU interop currently requires FP16 exportable tensors"
    );
  if (!r.features.has("shader-f16"))
    throw new Error("OIDN WebNN requires shader-f16 on the shared GPUDevice");
  return "fp16";
}
function la(r, t, e) {
  return e === "relu" ? r.relu(t) : t;
}
class pa {
  constructor(t, e, i = {}) {
    b(this, "precision");
    b(this, "support");
    b(this, "_context");
    b(this, "_builderConstructor");
    b(this, "_shapeCache", /* @__PURE__ */ new Map());
    b(this, "_shapePromises", /* @__PURE__ */ new Map());
    b(this, "_retiredExecutions", /* @__PURE__ */ new Set());
    b(this, "_pendingCreationCount", 0);
    b(this, "_shapeCacheSize");
    b(this, "_clock", 0);
    b(this, "_inputPipeline");
    b(this, "_outputPipeline");
    b(this, "_resources", new br());
    b(this, "_disposed", !1);
    this._device = t, this._model = e, this.precision = ca(
      t,
      i.precision ?? "auto"
    ), this._shapeCacheSize = Math.max(1, i.shapeCacheSize ?? 2), this.support = {
      available: !1,
      fp16Conv: !1,
      gpuInterop: !1
    };
    const n = na(
      t,
      e.inputChannels / 3
    );
    this._inputPipeline = n.input, this._outputPipeline = n.output;
  }
  async prepare() {
    var i, n, o;
    if (this._disposed) throw new Error("OIDN WebNN executor is disposed");
    const t = (i = globalThis.navigator) == null ? void 0 : i.ml, e = globalThis.MLGraphBuilder;
    if (!(t != null && t.createContext) || typeof e != "function")
      throw this.support.reason = "WebNN is not exposed by this browser", new Error(this.support.reason);
    this._builderConstructor = e;
    try {
      try {
        this._context = await t.createContext({
          deviceType: "gpu",
          powerPreference: "high-performance"
        });
      } catch {
        this._context = await t.createContext({ deviceType: "gpu" });
      }
      if (this._resources.track("ml-context", this._context), this._disposed) throw new Error("OIDN WebNN executor is disposed");
      if (typeof this._context.createExportableTensor != "function" || typeof this._context.exportToGPU != "function")
        throw this.support.reason = "WebNN WebGPU tensor interop is unavailable", new Error(this.support.reason);
      const a = ((o = (n = this._context).opSupportLimits) == null ? void 0 : o.call(n)) ?? {};
      if (this.support.fp16Conv = Je(a, "conv2d", "input", "float16") && Je(a, "conv2d", "filter", "float16") && Je(a, "conv2d", "output", "float16"), !this.support.fp16Conv)
        throw this.support.reason = "WebNN does not support FP16 conv2d", new Error(this.support.reason);
      let s, u;
      try {
        s = this._resources.track(
          "ml-tensor",
          await this._context.createExportableTensor(
            { dataType: "float16", shape: [4] },
            this._device
          )
        ), u = this._resources.track(
          "gpu-buffer",
          await this._context.exportToGPU(s)
        ), this.support.gpuInterop = !0;
      } catch (l) {
        throw this.support.reason = `WebNN FP16 WebGPU interop failed: ${String(l)}`, new Error(this.support.reason);
      } finally {
        this._releaseBuffer(u), this._releaseTensor(s);
      }
      this.support.available = !0;
    } catch (a) {
      throw this._releaseContext(), a;
    }
  }
  _constant(t, e) {
    return t.constant(
      {
        dataType: "float16",
        shape: [...e.desc.dims]
      },
      aa(e, this.precision)
    );
  }
  async _createExecution(t, e) {
    if (this._disposed) throw new Error("OIDN WebNN executor is disposed");
    const i = new this._builderConstructor(this._context), n = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map();
    n.set(
      this._model.spec.input,
      i.input("input", {
        dataType: "float16",
        shape: [1, this._model.inputChannels, e, t]
      })
    ), o.set(this._model.spec.input, [this._model.inputChannels, e, t]);
    for (const d of this._model.spec.nodes) {
      let h, g;
      if (d.op === "conv2d") {
        const f = o.get(d.input), y = this._model.convTensors.get(d.id), m = i.conv2d(
          n.get(d.input),
          this._constant(i, y.weight),
          {
            bias: this._constant(i, y.bias),
            padding: [1, 1, 1, 1],
            inputLayout: "nchw",
            filterLayout: "oihw"
          }
        );
        h = la(i, m, d.activation), g = [y.outputChannels, f[1], f[2]];
      } else if (d.op === "maxPool2d") {
        const f = o.get(d.input);
        h = i.maxPool2d(n.get(d.input), {
          windowDimensions: [2, 2],
          strides: [2, 2],
          padding: [0, f[1] % 2, 0, f[2] % 2],
          layout: "nchw"
        }), g = [
          f[0],
          Math.ceil(f[1] / 2),
          Math.ceil(f[2] / 2)
        ];
      } else if (d.op === "upsample2d") {
        const f = o.get(d.input);
        h = i.resample2d(n.get(d.input), {
          mode: "nearest-neighbor",
          axes: [2, 3],
          scales: [2, 2]
        }), g = [f[0], f[1] * 2, f[2] * 2];
      } else {
        const f = d.inputs.map((y) => o.get(y));
        if (f.some(
          (y) => y[1] !== f[0][1] || y[2] !== f[0][2]
        ))
          throw new Error(
            `WebNN concat ${d.id} has mismatched spatial shapes`
          );
        h = i.concat(
          d.inputs.map((y) => n.get(y)),
          1
        ), g = [
          f.reduce((y, m) => y + m[0], 0),
          f[0][1],
          f[0][2]
        ];
      }
      n.set(d.id, h), o.set(d.id, g);
    }
    let a, s, u, l, p, c;
    try {
      return a = this._resources.track(
        "ml-graph",
        await i.build({
          output: n.get(this._model.spec.output)
        })
      ), s = this._resources.track(
        "ml-tensor",
        await this._context.createExportableTensor(
          {
            dataType: "float16",
            shape: [1, this._model.inputChannels, e, t],
            writable: !0
          },
          this._device
        )
      ), u = this._resources.track(
        "ml-tensor",
        await this._context.createExportableTensor(
          {
            dataType: "float16",
            shape: [1, this._model.outputChannels, e, t],
            readable: !0
          },
          this._device
        )
      ), l = this._resources.track(
        "gpu-buffer",
        this._device.createBuffer({
          label: `oidn/webnn/output/${t}x${e}`,
          size: t * e * 4 * 4,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST
        })
      ), p = this._resources.track(
        "gpu-buffer",
        ar(
          this._device,
          `oidn/webnn/input/${t}x${e}`,
          [t, e, this._model.inputChannels]
        )
      ), c = this._resources.track(
        "gpu-buffer",
        ar(
          this._device,
          `oidn/webnn/output/${t}x${e}`,
          [t, e]
        )
      ), {
        graph: a,
        inputTensor: s,
        outputTensor: u,
        outputBuffer: l,
        inputUniform: p,
        outputUniform: c,
        width: t,
        height: e,
        lastUsed: ++this._clock
      };
    } catch (d) {
      throw this._releaseBuffer(c), this._releaseBuffer(p), this._releaseBuffer(l), this._releaseTensor(u), this._releaseTensor(s), this._releaseGraph(a), d;
    }
  }
  async _execution(t, e) {
    const i = `${t}x${e}`;
    let n = this._shapeCache.get(i);
    if (!n) {
      let o = this._shapePromises.get(i);
      o || (o = (async () => {
        this._pendingCreationCount++;
        try {
          return await this._createExecution(t, e);
        } finally {
          this._pendingCreationCount--;
        }
      })(), this._shapePromises.set(i, o));
      try {
        if (n = await o, this._disposed)
          throw this._destroyExecution(n), new Error("OIDN WebNN executor is disposed");
        this._shapeCache.set(i, n);
      } finally {
        this._shapePromises.get(i) === o && this._shapePromises.delete(i);
      }
      if (this._shapeCache.size > this._shapeCacheSize) {
        const a = [...this._shapeCache.entries()].filter(([s]) => s !== i).sort((s, u) => s[1].lastUsed - u[1].lastUsed)[0];
        a && (this._shapeCache.delete(a[0]), this._retireExecution(a[1]));
      }
    }
    return n.lastUsed = ++this._clock, n;
  }
  /** Compiles common tile shapes while the host still reports model loading. */
  async prewarm(t) {
    for (const e of t)
      await this._execution(e.width, e.height);
  }
  async execute(t, e, i) {
    const n = this._model.inputChannels / 3;
    if (t.length !== n)
      throw new Error(
        `OIDN WebNN expected ${n} input buffers, got ${t.length}`
      );
    const o = await this._execution(e, i), a = this._resources.track(
      "gpu-buffer",
      await this._context.exportToGPU(o.inputTensor)
    );
    try {
      const u = t.map(
        (d, h) => ({ binding: h, resource: { buffer: d } })
      );
      u.push({
        binding: n,
        resource: { buffer: a }
      }), u.push({
        binding: n + 1,
        resource: { buffer: o.inputUniform }
      });
      const l = this._device.createBindGroup({
        label: "oidn/webnn/input-bindings",
        layout: this._inputPipeline.getBindGroupLayout(0),
        entries: u
      }), p = this._device.createCommandEncoder({
        label: "oidn/webnn/input-pack"
      }), c = p.beginComputePass();
      c.setPipeline(this._inputPipeline), c.setBindGroup(0, l), c.dispatchWorkgroups(
        Math.ceil(e / Ot),
        Math.ceil(i / Ot),
        this._model.inputChannels
      ), c.end(), this._device.queue.submit([p.finish()]);
    } finally {
      this._releaseBuffer(a);
    }
    this._context.dispatch(
      o.graph,
      { input: o.inputTensor },
      { output: o.outputTensor }
    );
    const s = this._resources.track(
      "gpu-buffer",
      await this._context.exportToGPU(o.outputTensor)
    );
    try {
      const u = this._device.createBindGroup({
        label: "oidn/webnn/output-bindings",
        layout: this._outputPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: s } },
          { binding: 1, resource: { buffer: o.outputBuffer } },
          { binding: 2, resource: { buffer: o.outputUniform } }
        ]
      }), l = this._device.createCommandEncoder({
        label: "oidn/webnn/output-unpack"
      }), p = l.beginComputePass();
      p.setPipeline(this._outputPipeline), p.setBindGroup(0, u), p.dispatchWorkgroups(
        Math.ceil(e / Ot),
        Math.ceil(i / Ot)
      ), p.end(), this._device.queue.submit([l.finish()]);
    } finally {
      this._releaseBuffer(s);
    }
    return o.outputBuffer;
  }
  async executeCPU(t, e, i) {
    const n = await this._execution(e, i), o = e * i, a = new R(o * this._model.inputChannels);
    for (let l = 0; l < o; l++)
      for (let p = 0; p < this._model.inputChannels; p++)
        a[p * o + l] = t[l * this._model.inputChannels + p];
    this._context.writeTensor(n.inputTensor, a), this._context.dispatch(
      n.graph,
      { input: n.inputTensor },
      { output: n.outputTensor }
    );
    const s = new R(
      await this._context.readTensor(n.outputTensor)
    ), u = new Float32Array(o * this._model.outputChannels);
    for (let l = 0; l < o; l++)
      for (let p = 0; p < this._model.outputChannels; p++)
        u[l * this._model.outputChannels + p] = s[p * o + l];
    return u;
  }
  _destroyExecution(t) {
    this._releaseGraph(t.graph), this._releaseTensor(t.inputTensor), this._releaseTensor(t.outputTensor), this._releaseBuffer(t.outputBuffer), this._releaseBuffer(t.inputUniform), this._releaseBuffer(t.outputUniform);
  }
  _retireExecution(t) {
    this._retiredExecutions.add(t), this._device.queue.onSubmittedWorkDone().catch(() => {
    }).then(() => {
      this._retiredExecutions.delete(t), this._destroyExecution(t);
    });
  }
  _releaseBuffer(t) {
    this._resources.release("gpu-buffer", t, () => t.destroy());
  }
  _releaseTensor(t) {
    this._resources.release("ml-tensor", t, () => t.destroy());
  }
  _releaseGraph(t) {
    this._resources.release("ml-graph", t, () => {
      var e;
      return (e = t.destroy) == null ? void 0 : e.call(t);
    });
  }
  _releaseContext() {
    this._resources.release(
      "ml-context",
      this._context,
      () => {
        var t, e;
        return (e = (t = this._context).destroy) == null ? void 0 : e.call(t);
      }
    );
  }
  getResourceInfo() {
    return this._resources.snapshot(
      this._pendingCreationCount + this._retiredExecutions.size
    );
  }
  dispose() {
    if (!this._disposed) {
      this._disposed = !0;
      for (const t of this._shapeCache.values())
        this._destroyExecution(t);
      this._shapeCache.clear();
      for (const t of this._retiredExecutions)
        this._destroyExecution(t);
      this._retiredExecutions.clear(), this._shapePromises.clear(), this._releaseContext();
    }
  }
}
const da = 100;
function Nt(r, t) {
  return Math.ceil(r / t) * t;
}
function Be(r) {
  return r.data instanceof GPUBuffer || r.data instanceof GPUTexture;
}
class ha {
  constructor(t, e, i = {}) {
    b(this, "_device");
    b(this, "_aux");
    b(this, "_hdr");
    b(this, "_hdrTransfer");
    b(this, "_dataProcessGPU");
    b(this, "_nativeExecutor");
    b(this, "_webNNExecutor");
    b(this, "_modelSpec");
    b(this, "_inputChannels");
    b(this, "_engine");
    b(this, "_dynamicTileController");
    b(this, "_lastExecution");
    b(this, "_profileNextImage", !1);
    b(this, "_lastImageProfile");
    b(this, "_activeExecutionFailures", /* @__PURE__ */ new Set());
    b(this, "_deviceLostObserved", !1);
    b(this, "_deviceLostSettled", !1);
    b(this, "_deviceLostReason");
    this._aux = i.aux || !1, this._hdr = i.hdr || !1, this._hdrTransfer = i.hdrTransfer ?? "pu", this._engine = i.engine ?? "auto";
    const n = i.modelSpec ?? xr(t), o = Bn(t, n);
    this._modelSpec = o.spec, this._inputChannels = o.inputChannels;
    const a = this._aux ? 9 : 3;
    if (o.inputChannels !== a)
      throw new Error(
        `OIDN model expects ${o.inputChannels} input channels, but aux=${this._aux} provides ${a}`
      );
    this._dynamicTileController = new bn(
      i.maxTileSize ?? 512,
      i.dynamicTile
    ), this._device = e, this._observeDeviceLoss(), this._engine === "webnn" ? this._webNNExecutor = new pa(
      this._device,
      o,
      { precision: i.precision }
    ) : this._nativeExecutor = new lo(
      this._device,
      o,
      {
        precision: i.precision,
        kernel: i.kernel,
        gemm: i.gemm,
        subgroupMatrix: i.subgroupMatrix
      }
    );
  }
  getDevice() {
    return this._device;
  }
  /** Completes backend compilation before first interactive use. */
  async prepare() {
    if (this._webNNExecutor) {
      await this._webNNExecutor.prepare();
      const t = Nt(
        this._modelSpec.receptiveField / 2,
        J
      ), e = [
        this._dynamicTileController.tileSize,
        this._dynamicTileController.minTileSize
      ];
      await this._webNNExecutor.prewarm(
        [...new Set(e)].map((i) => ({
          width: i + 2 * t,
          height: i + 2 * t
        }))
      );
      return;
    }
    await this._nativeExecutor.prepare();
  }
  /**
   * Prepares the input shapes selected for an image before its first denoise.
   * Hosts can call this while they still display their model-loading state.
   */
  async prepareForImage(t, e, i = {}) {
    var u, l;
    const n = Nt(
      this._modelSpec.receptiveField / 2,
      J
    ), o = i.tileOverlap === void 0 ? n : Nt(Math.max(0, i.tileOverlap), J), a = Ei(
      t,
      e,
      i.wholeImage ? Nt(Math.max(t, e), J) : this._dynamicTileController.tileSize,
      o
    ), s = [...new Map(
      a.tiles.map(({ input: p }) => [
        `${p.width}x${p.height}`,
        { width: p.width, height: p.height }
      ])
    ).values()];
    await ((u = this._webNNExecutor) == null ? void 0 : u.prewarm(s)), (l = this._nativeExecutor) == null || l.prewarm(s);
  }
  getRuntimeInfo() {
    var t;
    return {
      configuredEngine: this._engine,
      gpuEngine: this._webNNExecutor ? "webnn" : "wgsl",
      precision: (this._webNNExecutor ?? this._nativeExecutor).precision,
      kernel: this._nativeExecutor ? {
        configured: this._nativeExecutor.kernelSetting,
        gemm: this._nativeExecutor.gemm,
        maxSpatialInputBlocks: this._nativeExecutor.maxSpatialInputBlocks,
        subgroupsAvailable: this._nativeExecutor.subgroupsAvailable,
        subgroupMatrix: this._nativeExecutor.subgroupMatrix
      } : void 0,
      webnn: (t = this._webNNExecutor) == null ? void 0 : t.support,
      resources: (this._webNNExecutor ?? this._nativeExecutor).getResourceInfo(),
      model: this._modelSpec.id,
      modelFamily: this._modelSpec.family,
      inputChannels: this._inputChannels,
      hdrTransfer: this._hdrTransfer,
      dynamicTile: {
        enabled: this._dynamicTileController.enabled,
        currentTileSize: this._dynamicTileController.tileSize,
        minTileSize: this._dynamicTileController.minTileSize,
        maxTileSize: this._dynamicTileController.maxTileSize,
        targetTileTimeMs: this._dynamicTileController.targetTileTimeMs
      },
      lastExecution: this._lastExecution,
      activeExecutionCount: this._activeExecutionFailures.size
    };
  }
  _observeDeviceLoss() {
    if (this._activeExecutionFailures ?? (this._activeExecutionFailures = /* @__PURE__ */ new Set()), this._deviceLostObserved) return;
    this._deviceLostObserved = !0;
    const t = this._device.lost;
    if (!t) return;
    const e = (i) => {
      if (this._deviceLostSettled) return;
      this._deviceLostSettled = !0, this._deviceLostReason = i;
      const n = [...this._activeExecutionFailures];
      this._activeExecutionFailures.clear();
      for (const o of n) o(i);
    };
    t.then(
      (i) => e(new Error(`WebGPU device lost: ${i.message}`)),
      e
    );
  }
  _registerExecutionFailure(t) {
    return this._observeDeviceLoss(), this._activeExecutionFailures.add(t), this._deviceLostSettled && (this._activeExecutionFailures.delete(t), queueMicrotask(() => t(this._deviceLostReason))), () => this._activeExecutionFailures.delete(t);
  }
  /** Captures network GPU timestamps across every tile of the next image. */
  profileNextExecution() {
    return !this._nativeExecutor || !this._device.features.has("timestamp-query") ? !1 : (this._profileNextImage = !0, !0);
  }
  getLastExecutionProfile() {
    return this._lastImageProfile ? Promise.resolve(this._lastImageProfile) : void 0;
  }
  _processImageData(t, e, i, n) {
    const o = t.data, a = o.length / 4, s = this._aux ? 9 : 3, u = new Float32Array(a * s);
    if (e && !i || i && !e)
      throw new Error("Normal map and albedo map are both required");
    if (e && i && (e.width !== i.width || e.height !== i.height || t.width !== e.width || t.height !== e.height))
      throw new Error("Image size mismatch");
    const l = e == null ? void 0 : e.data, p = i == null ? void 0 : i.data, c = l instanceof Float32Array ? 1 : 255, d = p instanceof Float32Array ? 1 : 255;
    for (let h = 0; h < o.length; h += 4) {
      const g = h / 4 * s;
      for (let f = 0; f < 3; f++)
        n ? u[g + f] = o[h + f] : u[g + f] = o[h + f] / 255, l && (u[g + f + 3] = l[h + f] / c), p && (u[g + f + 6] = p[h + f] / d);
    }
    return u;
  }
  _processCPUTile(t, e, i, n, o, a) {
    const s = Math.min(i.width, n - i.x), u = Math.min(i.height, o - i.y), l = s * e;
    let p = new Float32Array(l * u);
    for (let d = 0; d < u; d++) {
      const h = ((d + i.y) * n + i.x) * e;
      p.set(t.subarray(h, h + l), d * l);
    }
    let c = 1;
    if (a && (c = gn({ data: p, channels: e }), p = hn({
      data: p,
      channels: e,
      inputScale: c,
      transfer: this._hdrTransfer
    })), s !== i.width || u !== i.height) {
      const d = i.width * e, h = new Float32Array(d * i.height);
      for (let g = 0; g < u; g++) {
        const f = g * l;
        h.set(p.subarray(f, f + l), g * d);
      }
      p = h;
    }
    return { tileData: p, inputScale: c };
  }
  _writeTile(t, e, i, n, o, a) {
    const { data: s, width: u } = t, l = i.x - e.x, p = i.y - e.y;
    for (let c = 0; c < i.height; c++)
      for (let d = 0; d < i.width; d++) {
        const h = ((c + p) * o + d + l) * 3, g = ((c + i.y) * u + (d + i.x)) * 4;
        for (let f = 0; f < 3; f++)
          a ? s[g + f] = n[h + f] : s[g + f] = Math.min(
            Math.max(n[h + f] * 255, 0),
            255
          );
        t.data[g + 3] = a ? 1 : 255;
      }
  }
  async _executeTile(t, e, i, n, o, a, s, u, l) {
    const p = this._aux ? 9 : 3, c = new Ge(
      n.input.x,
      n.input.y,
      n.input.width,
      n.input.height
    ), d = new Ge(
      n.output.x,
      n.output.y,
      n.output.width,
      n.output.height
    ), h = c.width, g = c.height, f = this._device;
    if (!(t instanceof Float32Array)) {
      const $ = this._dataProcessGPU ?? (this._dataProcessGPU = new $n(
        f,
        u,
        this._hdrTransfer
      )), k = this._nativeExecutor, x = k ? f.createCommandEncoder({ label: "oidn/tile" }) : void 0, { color: w, albedo: _, normal: T } = t;
      $.setImageSize(a, s), $.setInputTile(c), o && $.copyInputDataToOutput(w, x);
      let B;
      if (k && x && w instanceof GPUBuffer && (!this._aux || _ instanceof GPUBuffer && T instanceof GPUBuffer))
        $.forwardPacked(
          x,
          this._aux ? [w, _, T] : [w],
          k.packedInputBuffer(h, g),
          k.precision,
          a,
          s,
          c,
          l
        );
      else {
        const P = $.forward(
          a,
          s,
          c,
          w,
          this._aux ? _ : void 0,
          this._aux ? T : void 0,
          l,
          x
        );
        B = this._aux ? [P.color, P.albedo, P.normal] : [P.color];
      }
      if (k && x)
        return $.setOutputTile(d, c), k.executeTile(
          x,
          B,
          h,
          g,
          (P) => $.inverse(P, w, x)
        );
      const C = await this._webNNExecutor.execute(B, h, g);
      return $.setOutputTile(d, c), $.inverse(C, w);
    }
    const { tileData: y, inputScale: m } = this._processCPUTile(t, p, c, a, s, u);
    let v = await (this._webNNExecutor ?? this._nativeExecutor).executeCPU(
      y,
      h,
      g
    );
    u && (v = fn({
      data: v,
      channels: 3,
      inputScale: m,
      transfer: this._hdrTransfer
    })), this._writeTile(
      i,
      c,
      d,
      v,
      c.width,
      u
    );
    for (let $ = 0; $ < d.height; $++)
      for (let k = 0; k < d.width; k++) {
        const x = ($ * d.width + k) * 4, w = (($ + d.y) * a + (k + d.x)) * 4;
        for (let _ = 0; _ < 4; _++)
          e.data[x + _] = i.data[w + _];
      }
  }
  tileExecute({
    color: t,
    albedo: e,
    normal: i,
    done: n,
    progress: o,
    denoiseAlpha: a,
    tileOverlap: s,
    wholeImage: u,
    scheduling: l = "event-loop",
    error: p
  }) {
    if (this._aux && (!e || !i))
      throw new Error("Normal map and albedo map are both required");
    if (!this._aux && (e || i))
      throw new Error("Normal map and albedo map are not required");
    const c = t.width, d = t.height, h = this._dynamicTileController.tileSize, g = u ? Nt(Math.max(c, d), J) : h, f = Nt(
      this._modelSpec.receptiveField / 2,
      J
    ), y = s === void 0 ? f : Nt(Math.max(0, s), J), m = Ei(
      c,
      d,
      g,
      y
    ), v = m.tiles.length > 1 && this._dynamicTileController.enabled, $ = this._hdr || !1;
    let k;
    Be(t) || (k = this._processImageData(
      t,
      e,
      i,
      $
    ));
    function x(Y, q) {
      return $ ? {
        data: new Float32Array(Y * q * 4),
        width: Y,
        height: q
      } : new ImageData(Y, q);
    }
    const w = Be(t) ? void 0 : x(c, d);
    let _ = "active", T, B, C = () => !1;
    const P = () => typeof performance > "u" ? Date.now() : performance.now(), I = P(), S = [], F = this._profileNextImage === !0;
    this._profileNextImage = !1;
    const rt = /* @__PURE__ */ new Map(), Q = () => {
      T !== void 0 && (clearTimeout(T), T = void 0), B !== void 0 && typeof cancelAnimationFrame < "u" && (cancelAnimationFrame(B), B = void 0);
    }, ct = (Y) => {
      console.error("OIDN error callback failed", Y);
    }, K = (Y) => {
      if (_ === "active")
        if (_ = "settled", Q(), C(), p)
          try {
            Promise.resolve(p(Y)).catch(ct);
          } catch (q) {
            ct(q);
          }
        else
          console.error("OIDN execution failed", Y);
    }, at = (Y) => {
      if (l === "event-loop" || typeof requestAnimationFrame > "u")
        T = setTimeout(() => {
          T = void 0, Y();
        }, 0);
      else {
        const q = () => {
          Q(), Y();
        };
        B = requestAnimationFrame(q), T = setTimeout(q, da);
      }
    }, kt = async (Y) => {
      if (_ !== "active")
        return;
      const q = m.tiles[Y], zt = Be(t) ? void 0 : x(q.output.width, q.output.height), Yt = P();
      F && this._nativeExecutor.profileNextExecution();
      const Ft = await this._executeTile(
        Be(t) ? {
          color: t.data,
          albedo: e == null ? void 0 : e.data,
          normal: i == null ? void 0 : i.data
        } : k,
        zt,
        w,
        q,
        Y === 0 && m.tiles.length > 1,
        c,
        d,
        $,
        a
      );
      if (_ !== "active") return;
      const Ht = this._device.queue.onSubmittedWorkDone().then(P);
      if (Ht.catch(() => {
      }), F) {
        const z = await this._nativeExecutor.getLastExecutionProfile();
        for (const lt of (z == null ? void 0 : z.layers) ?? [])
          rt.set(lt.id, (rt.get(lt.id) ?? 0) + lt.durationMs);
      }
      if (_ !== "active") return;
      const O = w || {
        data: Ft,
        width: c,
        height: d
      };
      if (o && await o(
        O,
        // Is undefined if using webgpu buffer
        zt,
        new Ge(
          q.output.x,
          q.output.y,
          q.output.width,
          q.output.height
        ),
        Y,
        m.tiles.length
      ), _ !== "active") return;
      const H = Y + 1 < m.tiles.length, nt = await Ht;
      if (S.push(nt - Yt), _ === "active")
        if (H)
          at(() => {
            _ === "active" && kt(Y + 1).catch(K);
          });
        else {
          const z = [...S].sort((It, Tt) => It - Tt), lt = Math.floor(z.length / 2), Ye = z.length % 2 ? z[lt] : (z[lt - 1] + z[lt]) / 2;
          if (this._lastExecution = {
            width: c,
            height: d,
            tileCount: m.tiles.length,
            tileColumns: m.columns,
            tileRows: m.rows,
            tileOverlap: m.overlap,
            inputPixelCount: m.inputPixelCount,
            inputShapeCount: m.inputShapeCount,
            durationMs: P() - I,
            tileTimeMs: {
              min: z[0],
              median: Ye,
              mean: z.reduce((It, Tt) => It + Tt, 0) / z.length,
              max: z[z.length - 1]
            }
          }, v && this._dynamicTileController.observe(S), C(), F) {
            const It = [...rt].map(([Tt, ne]) => ({ id: Tt, durationMs: ne }));
            this._lastImageProfile = { totalMs: It.reduce((Tt, ne) => Tt + ne.durationMs, 0), layers: It };
          }
          await n(O), _ === "active" && (_ = "settled");
        }
    };
    return C = this._registerExecutionFailure(K), kt(0).catch(K), () => {
      _ === "active" && (_ = "aborted", Q(), C());
    };
  }
  dispose() {
    var t, e, i;
    (t = this._dataProcessGPU) == null || t.dispose(), (e = this._nativeExecutor) == null || e.dispose(), (i = this._webNNExecutor) == null || i.dispose();
  }
}
async function fa() {
  if (!navigator.gpu) throw new Error("WebGPU is not available");
  const r = {
    powerPreference: "high-performance"
  }, t = await navigator.gpu.requestAdapter(r);
  if (!t) throw new Error("No WebGPU adapter is available");
  const e = {}, i = [];
  t.features.has("timestamp-query") && i.push("timestamp-query"), t.features.has("bgra8unorm-storage") && i.push("bgra8unorm-storage"), t.features.has("shader-f16") && i.push("shader-f16");
  for (const o of ["subgroups", "chromium-experimental-subgroup-matrix"])
    t.features.has(o) && i.push(o);
  e.requiredFeatures = i;
  const n = t.limits;
  return e.requiredLimits = {
    maxComputeWorkgroupStorageSize: n.maxComputeWorkgroupStorageSize,
    maxComputeWorkgroupsPerDimension: n.maxComputeWorkgroupsPerDimension,
    maxStorageBufferBindingSize: n.maxStorageBufferBindingSize,
    maxBufferSize: n.maxBufferSize,
    maxComputeWorkgroupSizeX: n.maxComputeWorkgroupSizeX,
    maxComputeInvocationsPerWorkgroup: n.maxComputeInvocationsPerWorkgroup
  }, t.requestDevice(e);
}
async function ga(r, t, e) {
  const i = (t == null ? void 0 : t.device) ?? await fa(), n = sn(r), o = new ha(n, i, e);
  return await o.prepare(), o;
}
async function xa(r, t, e) {
  return fetch(r).then((i) => i.arrayBuffer()).then((i) => ga(i, t, e));
}
export {
  lo as NativeUNetExecutor,
  In as OIDN_UNET_LARGE_SPEC,
  kn as OIDN_UNET_SMALL_SPEC,
  ha as UNet,
  pa as WebNNUNetExecutor,
  xr as detectUNetModelSpec,
  ga as initUNetFromBuffer,
  xa as initUNetFromURL,
  gi as optimizeModelGraph,
  sn as parseTZA,
  Mn as planModelExecution,
  Ei as planTileGrid,
  va as resolveNativeUNetPrecision,
  _a as selectSubgroupMatrixConfig,
  Bn as validateUNetModel
};
