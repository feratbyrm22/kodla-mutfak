// Portions adapted from ray-tracing-renderer@0.10.15
// (https://github.com/hoverinc/ray-tracing-renderer).
// Copyright (c) 2019 HOVER, MIT license; see LICENSES/RayTracingRenderer-MIT.txt.
// Manually performs linear filtering if the extension OES_texture_float_linear is not supported
import { glsl } from '../../shader.js';
export default glsl `
vec4 textureLinear(sampler2D map,vec2 uv){
#ifdef OES_texture_float_linear
return texture(map,uv);
#else
vec2 size=vec2(textureSize(map,0));
vec2 sf=1.0/size;

uv=uv*size-0.5;
vec2 f=fract(uv);
uv=floor(uv)+0.5;

vec4 s1=texture(map,(uv+vec2(0,0))*sf);
vec4 s2=texture(map,(uv+vec2(1,0))*sf);
vec4 s3=texture(map,(uv+vec2(0,1))*sf);
vec4 s4=texture(map,(uv+vec2(1,1))*sf);

return mix(mix(s1,s2,f.x),mix(s3,s4,f.x),f.y);
#endif
}
`;
