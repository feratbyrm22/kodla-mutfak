import sobol from './sobol.glsl.js';
import { createShaderMixin, glsl, Shader } from '../../shader.js';
export default createShaderMixin({
    uniforms: {
        samplingPattern: Shader.uniform('int', 0),
        sequenceSeed: Shader.uniform('int', 0),
        zSobolLogSPP: Shader.uniform('int', 0)
    },
    main: glsl `
${sobol}

void sS(){
aJ=uvec2(v_Texcoord/pixelSize);
aC=uint(sampleCount);
samplingBounce=0u;hashedCounter=0u;
}

vec2 uC(){
if(samplingPattern==0||samplingPattern==1){
return(sample2D(CAMERA_PIXEL)-0.5)*pixelSize;
}
return jitter;
}
`
});
