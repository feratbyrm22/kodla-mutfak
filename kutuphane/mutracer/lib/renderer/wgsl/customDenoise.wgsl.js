/** Apply a filtered beauty correction to HDR layers; all display composition stays in composeMain. */
export const customDenoiseLayersMain = /* wgsl */ `
let original=load_originalTex(uv,0).rgb;
let filtered=load_filteredTex(uv,0).rgb;
let foreground=load_foregroundTex(uv,0);
let background=load_backgroundTex(uv,0);

var nW=foreground;
var nV=background;
if(any(filtered!=original)){
let yo=abs(original)>vec3f(0.000001);
let ai=select(vec3f(1.0),original,yo);
let scale=select(vec3f(1.0),filtered/ai,yo);
let xC=select(filtered-original,vec3f(0.0),yo);
nW=vec4f(foreground.rgb*scale+xC,foreground.a);

nV=vec4f(background.rgb*scale+xC*background.a,background.a);
}
output.foreground=nW;
output.background=nV;
`;
/** Custom output alpha is ignored; retain the input composition's coverage. */
export const customDenoiseCoverageMain = /* wgsl */ `
if(globalId.x>=u32(imageSize.x)||globalId.y>=u32(imageSize.y)){return;}
let index=globalId.x+globalId.y*u32(imageSize.x);
out_color[index]=vec4f(in_filtered[index].rgb,in_original[index].a);
`;
