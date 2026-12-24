import { glsl } from '../../shader.js';
import { uvProjectionConstants } from '../../materialConstants.js';
export default glsl `
vec2 sphericalProjection(vec3 pos){
vec3 n=normalize(pos);
float theta=atan(n.x,n.z)/(2.0*PI)+0.5;
float phi=acos(n.y)/PI;
return vec2(theta,1.0-phi);
}

vec2 jt(vec3 pos,vec3 normal,vec2 uvScale){
vec3 dj=abs(normal);
vec2 uv=vec2(0.0);
if(dj.x>dj.y&&dj.x>dj.z){
uv=pos.yz;
}else if(dj.y>dj.x&&dj.y>dj.z){
uv=pos.xz;
}else{
uv=pos.xy;
}
return fract(uv*uvScale);
}

vec2 hV(vec3 pos,vec3 normal){
float theta=atan(pos.z,pos.x)/(2.0*PI)+0.5;
return vec2(theta,pos.y);
}

vec2 gW(int fv,vec3 pos,vec3 normal,vec2 uvScale){
if(fv== ${uvProjectionConstants.triplanar + ''}){
return jt(pos,normal,uvScale);
}else if(fv== ${uvProjectionConstants.spherical + ''}){
return sphericalProjection(pos)*uvScale;
}else if(fv== ${uvProjectionConstants.cylindrical + ''}){
return hV(pos,normal)*uvScale;
}
return vec2(0.0);
}
`;
