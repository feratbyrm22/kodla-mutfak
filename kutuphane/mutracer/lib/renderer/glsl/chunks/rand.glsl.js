// RNG adapted from GLSL-PathTracer (https://github.com/knightcrawler25/GLSL-PathTracer),
// Copyright (c) 2019 Asif Ali, MIT license, which credits Moroz Mykhailo
// (https://www.shadertoy.com/view/wltcRS).
import { glsl } from '../../shader.js';
export default glsl `
uvec4 s0;

void fB(vec2 p,int frame){

s0=uvec4(p,uint(frame),uint(p.x)+uint(p.y));
}

void zC(inout uvec4 v){
v=v*1664525u+1013904223u;
v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;
v=v^(v>>16u);
v.x+=v.y*v.w;v.y+=v.z*v.x;v.z+=v.x*v.y;v.w+=v.y*v.z;
}

float rand(){
zC(s0);return float(s0.x)/float(0xffffffffu);
}

`;
