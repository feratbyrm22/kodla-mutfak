// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
import cameraProjection from './cameraProjection.glsl.js';
// Shared primary-ray construction keeps beauty and catcher coverage aligned.
export default /* glsl */ `
${cameraProjection}
vec2 lc(vec2 p){
p=2.0*p-1.0;
bool greater=abs(p.x)>abs(p.y);
float r=greater?p.x:p.y;
float theta=greater?0.25*PI*p.y/p.x:PI*(0.5-0.25*p.x/p.y);
return r*vec2(cos(theta),sin(theta));
}

Ray pw(){
Ray cam=cW(v_Texcoord+uC());
if(cameraApertureRadius>0.0){

vec3 eye=viewInv[3].xyz;
vec3 forward=-normalize(viewInv[2].xyz);
vec3 jY=eye+cam.d*(cameraFocusDistance/dot(cam.d,forward));
vec2 ud=cameraApertureRadius*lc(sample2D(CAMERA_LENS));
vec3 origin=vec3(viewInv*vec4(ud,0.0,1.0));
initRay(cam,origin,normalize(jY-origin));
}
return cam;
}
`;
