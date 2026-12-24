import { uvProjectionConstants } from '../../materialConstants.js';
export default /* wgsl */ `
fn sphericalProjection(pos:vec3f)->vec2f{
let n=normalize(pos);
let theta=atan2(n.x,n.z)/(2.0*PI)+0.5;
let phi=acos(n.y)/PI;
return vec2f(theta,1.0-phi);
}
fn jt(pos:vec3f,normal:vec3f)->vec2f{
let dj=abs(normal);
var uv=vec2f(0.0);
if(dj.x>dj.y&&dj.x>dj.z){
uv=pos.yz;
}else if(dj.y>dj.x&&dj.y>dj.z){
uv=pos.xz;
}else{
uv=pos.xy;
}
return uv;
}

fn hV(pos:vec3f,normal:vec3f)->vec2f{
let theta=atan2(pos.z,pos.x)/(2.0*PI)+0.5;
return vec2f(theta,pos.y);
}

fn gW(fv:i32,pos:vec3f,normal:vec3f)->vec2f{
if(fv== ${uvProjectionConstants.triplanar}){
return jt(pos,normal);
}else if(fv== ${uvProjectionConstants.spherical}){
return sphericalProjection(pos);
}else if(fv== ${uvProjectionConstants.cylindrical}){
return hV(pos,normal);
}
return vec2f(0.0);
}
`;
