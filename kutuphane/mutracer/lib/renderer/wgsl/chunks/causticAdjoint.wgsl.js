// Veach's adjoint shading-normal ratio. Directions point away from the vertex;
// view is toward the preceding light vertex, outgoing toward the camera.
// Reference: Veach 1997, thesis section 5.3 (mathematical formula, no copied code).
export default /* wgsl */ `
fn causticAdjoint(view:vec3f,xs:vec3f,shading:vec3f,geometric:vec3f)->f32{
let jh=abs(dot(view,shading)*dot(xs,geometric));
let ai=abs(dot(view,geometric)*dot(xs,shading));
if(ai==0.0){return 0.0;}
return jh/ai;
}
`;
