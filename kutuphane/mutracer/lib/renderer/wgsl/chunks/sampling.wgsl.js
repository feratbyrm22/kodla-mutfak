export default /*wgsl*/ `
fn aA(view:vec3f,alpha:vec2f,samplePoint:vec2f)->vec3f{
let qF=vec3f(alpha,1.0);
let ch=normalize(qF*view);
let rW=min(ch.z,1.0);
let kw=1.0+rW;
let kP=(1.0-samplePoint.y)*kw;
let ul=samplePoint.y*kw;
let vD=kP+(1.0-rW);
let dr=sqrt(max(0.0,vD*ul));
let azimuth=TWOPI*samplePoint.x;
let mU=vec3f(
ch.x+dr*cos(azimuth),
ch.y+dr*sin(azimuth),
kP
);
return normalize(qF*mU);
}

fn sampling_ggx_ndf(qe:vec3f,alpha:vec2f)->f32{
let hF=vec3f(
qe.x/alpha.x,
qe.y/alpha.y,
qe.z
);
let ai=dot(hF,hF);
return 1.0/(
PI*alpha.x*alpha.y*ai*ai
);
}

fn aD(direction:vec3f,alpha:vec2f)->f32{
let eL=abs(direction.z);
if(eL<=1e-8){
return 0.0;
}
let iM=alpha*direction.xy;
let mV=dot(iM,iM)
/(eL*eL);
return 2.0/(1.0+sqrt(1.0+mV));
}

fn aI(cosine:f32)->f32{
let dc=clamp(1.0-cosine,0.0,1.0);
return pow(dc,5.0);
}

fn sampling_dielectric_fresnel(J:f32,cI:f32)->f32{
let jc=clamp(abs(J),0.0,1.0);
let lj=cI*cI
*max(0.0,1.0-jc*jc);
if(lj>=1.0){
return 1.0;
}

let np=sqrt(max(0.0,1.0-lj));
let bi=(jc-cI*np)
/max(jc+cI*np,1e-8);
let rJ=(cI*jc-np)
/max(cI*jc+np,1e-8);
return 0.5*(
bi*bi+rJ*rJ
);
}

fn gz(samplePoint:vec2f)->vec2f{
let offset=2.0*samplePoint-vec2f(1.0);
if(offset.x==0.0&&offset.y==0.0){
return vec2f(0.0);
}

var radius:f32;
var angle:f32;
if(abs(offset.x)>abs(offset.y)){
radius=offset.x;
angle=0.25*PI*(offset.y/offset.x);
}
else{
radius=offset.y;
angle=0.5*PI-0.25*PI*(offset.x/offset.y);
}
return radius*vec2f(cos(angle),sin(angle));
}

fn aM(samplePoint:vec2f)->vec3f{
let lP=gz(samplePoint);
return vec3f(
lP,
sqrt(max(0.0,1.0-dot(lP,lP)))
);
}

fn aG(firstPdf:f32,secondPdf:f32)->f32{
let scale=max(firstPdf,secondPdf);
if(scale<=0.0){
return 0.0;
}
let normalized=vec2f(firstPdf,secondPdf)/scale;
let qE=normalized*normalized;
return qE.x/(qE.x+qE.y);
}

fn sampling_orthonormal_basis(
normal:vec3f,
tangent:ptr<function,vec3f>,
bitangent:ptr<function,vec3f>
){
let iR=select(-1.0,1.0,normal.z>=0.0);
let factor=-1.0/(iR+normal.z);
let xy=normal.x*normal.y*factor;
*tangent=vec3f(
1.0+iR*normal.x*normal.x*factor,
iR*xy,
-iR*normal.x
);
*bitangent=vec3f(
xy,
iR+normal.y*normal.y*factor,
-normal.y
);
}

fn sampling_spectral_rgb_filter(rgb:vec3f,channel:i32)->vec3f{
if(channel==0){
return rgb;
}
var filtered=vec3f(0.0);
filtered[channel-1]=rgb[channel-1];
return filtered;
}

fn sampling_cauchy_ior(
wavelength:f32,
hw:f32,
hE:f32,
sH:f32
)->f32{
if(wavelength==0.0||hE<=0.0){
return hw;
}

let FRAUNHOFER_C=656.3;
let FRAUNHOFER_D=587.6;
let FRAUNHOFER_F=486.1;
let kG=1.0/(
1.0/(FRAUNHOFER_F*FRAUNHOFER_F)
-1.0/(FRAUNHOFER_C*FRAUNHOFER_C)
);
let oW=max(sH/hE,1e-6);
let tk=(hw-1.0)*kG/oW;
let wn=hw
-tk/(FRAUNHOFER_D*FRAUNHOFER_D);
return wn+tk/(wavelength*wavelength);
}

fn dP(
gQ:vec3f,
anisotropy:f32,
samplePoint:vec2f
)->vec3f{
var cosine:f32;
if(abs(anisotropy)<0.001){
cosine=1.0-2.0*samplePoint.y;
}
else{
let ratio=(1.0-anisotropy*anisotropy)
/(1.0+anisotropy-2.0*anisotropy*samplePoint.y);
cosine=(
ratio*ratio-1.0-anisotropy*anisotropy
)/(2.0*anisotropy);
}

let wa=sqrt(max(0.0,1.0-cosine*cosine));
let azimuth=TWOPI*samplePoint.x;
var tangent:vec3f;
var bitangent:vec3f;
sampling_orthonormal_basis(gQ,&tangent,&bitangent);
return tangent*(wa*cos(azimuth))
+bitangent*(wa*sin(azimuth))
+gQ*cosine;
}

fn bc(cosine:f32,anisotropy:f32)->f32{
let ai=1.0+anisotropy*anisotropy
+2.0*anisotropy*cosine;
return INV4PI*(1.0-anisotropy*anisotropy)
/(ai*sqrt(ai));
}
`;
