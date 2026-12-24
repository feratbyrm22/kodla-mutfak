import { FragmentShader, glsl, Shader } from './shader.js';
import { constants } from './webgl.js';
import { WebGLFullQuadPass } from './WebGLFullQuadPass.js';
import { JNLM_DEFAULT_COLOR_SENSITIVITY, JNLM_ALBEDO_FLOOR, JNLM_ALBEDO_REGULARIZATION, JNLM_DEFAULT_SHAPE, JNLM_COVERAGE_BANDWIDTH, JNLM_MAX_ITERATIONS, jnlmPassDilation } from './jnlm.js';
/**
 * WebGL 2 passes of the JNLM denoiser described in `jnlm.ts`, matching
 * WGPUJNLMDenoiser. Textures replace its storage buffers.
 */
/**
 * The guide mean and the variance of that mean. The main and catcher trace
 * passes each accumulate (sum, sum of squares, count) for their own samples.
 */
const guideFragment = new FragmentShader({
    name: 'jnlmGuide',
    outputs: ['guide'],
    uniforms: {
        momentsTex: Shader.uniform('sampler2D'),
        catcherMomentsTex: Shader.uniform('sampler2D')
    },
    main: glsl `
void main(){
ivec2 p=ivec2(gl_FragCoord.xy);
vec4 moments=load_momentsTex(p,0)+load_catcherMomentsTex(p,0);
float n=moments.z;
float mean=moments.x/max(n,1.0);

float variance=n>=2.0
?max(moments.y-n*mean*mean,0.0)/(n*(n-1.0))
:-1.0;
out_guide=vec4(mean,variance,0.0,1.0);
}`
});
/**
 * Smooths the noisy per-pixel variance over 3 x 3 pixels. Pixels with a
 * single sample take the spatial variance of their neighborhood instead.
 */
const varianceFragment = new FragmentShader({
    name: 'jnlmVariance',
    outputs: ['guide'],
    uniforms: {
        rawGuideTex: Shader.uniform('sampler2D')
    },
    main: glsl `
void main(){
ivec2 p=ivec2(gl_FragCoord.xy);
ivec2 size=rawGuideTexRegion();
vec2 center=load_rawGuideTex(p,0).xy;
float mJ=0.0;
float jL=0.0;
float oO=0.0;
float jD=0.0;
for(int dy=-1;dy<=1;dy++){
for(int dx=-1;dx<=1;dx++){
vec2 value=load_rawGuideTex(clamp(p+ivec2(dx,dy),ivec2(0),size-1),0).xy;
oO+=value.x;
jD+=value.x*value.x;
if(value.y>=0.0){
mJ+=value.y;
jL+=1.0;
}
}
}
float variance;
if(center.y>=0.0){
variance=mJ/jL;
}else{
float mI=oO/9.0;
variance=max(jD/9.0-mI*mI,0.0)*9.0/8.0;
}
out_guide=vec4(center.x,variance,0.0,1.0);
}`
});
/**
 * One joint NL-means pass; see createJNLMFilterWGSL. The first pass decodes
 * the display-encoded composition to linear light, the last encodes it again.
 */
const filterFragment = new FragmentShader({
    name: 'jnlmFilter',
    outputs: ['color', 'guide'],
    defines: {
        SEARCH_RADIUS: JNLM_DEFAULT_SHAPE.searchRadius,
        PATCH_RADIUS: JNLM_DEFAULT_SHAPE.patchRadius,
        INV_ALBEDO_BANDWIDTH2: (1 / JNLM_DEFAULT_SHAPE.albedoBandwidth ** 2).toFixed(6),
        INV_NORMAL_BANDWIDTH2: (1 / JNLM_DEFAULT_SHAPE.normalBandwidth ** 2).toFixed(6)
    },
    uniforms: {
        guideTex: Shader.uniform('sampler2D'),
        colorTex: Shader.uniform('sampler2D'),
        albedoTex: Shader.uniform('sampler2D'),
        normalTex: Shader.uniform('sampler2D'),
        shadowCatcherTex: Shader.uniform('sampler2D'),
        colorSensitivity: Shader.uniform('float', JNLM_DEFAULT_COLOR_SENSITIVITY),
        dilation: Shader.uniform('int', 1),
        decodeInput: Shader.uniform('bool', 0),
        encodeOutput: Shader.uniform('bool', 0)
    },
    main: glsl `
#define PATCH_SIZE ((2 * PATCH_RADIUS + 1) * (2 * PATCH_RADIUS + 1))

#define VARIANCE_CANCELLATION 1.0

#define CENTER_WEIGHT_MIN 0.01
#define INV_COVERAGE_BANDWIDTH2 ${(1 / JNLM_COVERAGE_BANDWIDTH ** 2).toFixed(6)}

ivec2 imageSize;

vec2 loadGuide(ivec2 p){
return load_guideTex(clamp(p,ivec2(0),imageSize-1),0).xy;
}

vec4 nD(ivec2 p){
vec4 c=load_colorTex(p,0);
if(decodeInput)c.rgb=mix(pow((max(c.rgb,0.0)+0.055)/1.055,vec3(2.4)),
c.rgb/12.92,lessThanEqual(c.rgb,vec3(0.04045)));
return vec4(c.rgb*c.a,c.a);
}

float mN(ivec2 q,vec4 bq,vec3 centerNormal){
vec4 albedo=load_albedoTex(q,0);

vec3 rf=max((albedo.rgb+bq.rgb)*0.5,vec3(${JNLM_ALBEDO_FLOOR}));
vec3 mr=(albedo.rgb-bq.rgb)/rf;
float jx=albedo.a-bq.a;
vec3 mD=load_normalTex(q,0).rgb-centerNormal;
return max(
dot(mr,mr)*INV_ALBEDO_BANDWIDTH2
+jx*jx*INV_COVERAGE_BANDWIDTH2,
dot(mD,mD)*INV_NORMAL_BANDWIDTH2
);
}

void main(){
imageSize=guideTexRegion();
ivec2 p=ivec2(gl_FragCoord.xy);
vec4 bq=load_albedoTex(p,0);
vec4 fO=load_normalTex(p,0);
vec3 centerNormal=fO.rgb;

if(fO.a<=0.0&&load_shadowCatcherTex(p,0).r<=0.0){
vec4 c=nD(p);
vec3 rgb=c.rgb/max(c.a,1e-6);
if(encodeOutput)rgb=mix(1.055*pow(max(rgb,0.0),vec3(1.0/2.4))-0.055,
rgb*12.92,lessThanEqual(rgb,vec3(0.0031308)));
out_color=vec4(rgb,c.a);
out_guide=vec4(loadGuide(p),0.0,1.0);
return;
}

vec2 mw[PATCH_SIZE];
int k=0;
for(int dy=-PATCH_RADIUS;dy<=PATCH_RADIUS;dy++){
for(int dx=-PATCH_RADIUS;dx<=PATCH_RADIUS;dx++){
mw[k]=loadGuide(p+ivec2(dx,dy)*dilation);
k++;
}
}
float k2=colorSensitivity*colorSensitivity;

vec4 sum=vec4(0.0);
vec3 hm=max(bq.rgb,vec3(${JNLM_ALBEDO_FLOOR}));
vec3 nU=vec3(0.0);
vec3 gP=vec3(0.0);
vec3 hG=vec3(0.0);
float rp=0.0;
float gR=0.0;
float pN=0.0;
float lV=0.0;
for(int sy=-SEARCH_RADIUS;sy<=SEARCH_RADIUS;sy++){
for(int sx=-SEARCH_RADIUS;sx<=SEARCH_RADIUS;sx++){
ivec2 q=p+ivec2(sx,sy)*dilation;
if(
(sx==0&&sy==0)||
q.x<0||q.y<0||q.x>=imageSize.x||q.y>=imageSize.y
)continue;
float features=mN(q,bq,centerNormal);
if(features>16.0)continue;

float gm=0.0;
k=0;
for(int dy=-PATCH_RADIUS;dy<=PATCH_RADIUS;dy++){
for(int dx=-PATCH_RADIUS;dx<=PATCH_RADIUS;dx++){
vec2 a=mw[k];
vec2 b=loadGuide(q+ivec2(dx,dy)*dilation);
float delta=a.x-b.x;
gm+=(delta*delta
-VARIANCE_CANCELLATION*(a.y+min(a.y,b.y)))
/(1e-10+k2*(a.y+b.y));
k++;
}
}
gm/=float(PATCH_SIZE);

float weight=exp(-max(max(gm,0.0),features));
vec2 g=loadGuide(q);

vec3 a=(load_albedoTex(q,0).rgb-bq.rgb)/hm;
vec4 value=nD(q);
sum+=value*weight;
nU+=a*weight;
gP+=a*a*weight;
hG+=a*value.rgb*weight;
rp+=g.x*weight;
gR+=g.y*weight*weight;
pN+=weight;
lV=max(lV,weight);
}
}

vec4 center=nD(p);
vec2 mv=loadGuide(p);
float dE=max(lV,CENTER_WEIGHT_MIN);
float totalWeight=pN+dE;
vec4 mean=(sum+center*dE)/totalWeight;

vec3 eA=nU/totalWeight;
vec3 mO=max(gP/totalWeight-eA*eA,vec3(0.0));
vec3 sK=hG/totalWeight-eA*mean.rgb;

vec3 gr=bq.rgb+eA*hm;
vec3 qn=mean.rgb*hm/max(gr,vec3(${JNLM_ALBEDO_FLOOR}));
vec3 slope=clamp(sK/(mO+vec3(${JNLM_ALBEDO_REGULARIZATION})),vec3(0.0),qn);
vec3 corrected=mean.rgb-slope*eA;
vec4 filtered=vec4(max(corrected,vec3(0.0)),max(mean.a,0.0));
vec3 rgb=filtered.a>1e-6
?filtered.rgb/max(filtered.a,1e-6)
:center.rgb/max(center.a,1e-6);
if(encodeOutput)rgb=mix(1.055*pow(max(rgb,0.0),vec3(1.0/2.4))-0.055,
rgb*12.92,lessThanEqual(rgb,vec3(0.0031308)));
out_color=vec4(rgb,filtered.a);
out_guide=vec4(
(rp+mv.x*dE)/totalWeight,
(gR+mv.y*dE*dE)
/(totalWeight*totalWeight),
0.0,
1.0
);
}`
});
const floatOutput = {
    type: constants.FLOAT,
    minFilter: constants.NEAREST,
    magFilter: constants.NEAREST
};
export class WebGLJNLMDenoisePass {
    _renderer;
    _guidePass;
    _variancePass;
    // Two instances so consecutive passes ping-pong between their outputs.
    _filterPasses;
    constructor(renderer) {
        this._renderer = renderer;
        this._guidePass = new WebGLFullQuadPass('jnlmGuide', renderer, {
            shader: guideFragment,
            outputParams: { guide: floatOutput }
        });
        this._variancePass = new WebGLFullQuadPass('jnlmVariance', renderer, {
            shader: varianceFragment,
            outputParams: { guide: floatOutput }
        });
        this._filterPasses = [0, 1].map(() => new WebGLFullQuadPass('jnlmFilter', renderer, {
            shader: filterFragment,
            outputParams: {
                color: { type: constants.HALF_FLOAT },
                guide: floatOutput
            }
        }));
    }
    /** Runs the denoiser and returns the display-encoded result. */
    render(inputs, trace) {
        const { width, height, shape } = inputs;
        const passes = [this._guidePass, this._variancePass, ...this._filterPasses];
        passes.forEach((pass) => pass.setSize(width, height));
        this._guidePass.createPass({
            momentsTex: inputs.moments,
            catcherMomentsTex: inputs.catcherMoments ?? this._renderer.emptyTexture
        });
        this._variancePass.createPass({ rawGuideTex: this._guidePass.getOutput('guide') });
        const sensitivity = JNLM_DEFAULT_COLOR_SENSITIVITY * Math.max(inputs.strength, 1e-3);
        const iterations = Math.min(JNLM_MAX_ITERATIONS, Math.max(1, Math.round(shape.iterations)));
        let guide = this._variancePass.getOutput('guide');
        let color = inputs.color;
        for (let i = 0; i < iterations; i++) {
            const pass = this._filterPasses[i % 2];
            pass.setDefines({
                SEARCH_RADIUS: shape.searchRadius,
                // Numeric zero removes a define in the WebGL shader builder.
                PATCH_RADIUS: String(shape.patchRadius),
                INV_ALBEDO_BANDWIDTH2: (1 / shape.albedoBandwidth ** 2).toFixed(6),
                INV_NORMAL_BANDWIDTH2: (1 / shape.normalBandwidth ** 2).toFixed(6)
            });
            pass.setUniforms({
                colorSensitivity: sensitivity,
                dilation: jnlmPassDilation(i),
                decodeInput: i === 0,
                encodeOutput: i === iterations - 1
            });
            if (trace) {
                if (i === 0)
                    trace.push('Decode:DisplayLinear', 'Denoise:DisplayLinear');
                if (i === iterations - 1)
                    trace.push('Encode:DisplayEncoded');
            }
            pass.createPass({
                guideTex: guide,
                colorTex: color,
                albedoTex: inputs.albedo,
                normalTex: inputs.normal,
                shadowCatcherTex: inputs.shadowCatcher
            });
            guide = pass.getOutput('guide');
            color = pass.getOutput('color');
        }
        return color;
    }
    reserveCapacity() {
        [this._guidePass, this._variancePass, ...this._filterPasses].forEach(pass => pass.reserveCapacity());
    }
    retainOutput(texture) { this._filterPasses.forEach(pass => pass.retainOutput(texture)); }
    releaseOutput(texture) { this._filterPasses.forEach(pass => pass.releaseOutput(texture)); }
    getMemoryBytes() {
        return [this._guidePass, this._variancePass, ...this._filterPasses]
            .reduce((sum, pass) => sum + pass.getMemoryBytes(), 0);
    }
    dispose() {
        [this._guidePass, this._variancePass, ...this._filterPasses].forEach((pass) => pass.dispose());
    }
}
