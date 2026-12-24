import { glsl } from '../../shader.js';
export default glsl `
vec3 aA(vec3 view,vec2 alpha,vec2 samplePoint){
vec3 qF=vec3(alpha,1.0);
vec3 ch=normalize(qF*view);
float rW=min(ch.z,1.0);
float kw=1.0+rW;
float kP=(1.0-samplePoint.y)*kw;
float ul=samplePoint.y*kw;
float vD=kP+(1.0-rW);
float dr=sqrt(max(0.0,vD*ul));
float azimuth=TWOPI*samplePoint.x;
vec3 mU=vec3(
ch.x+dr*cos(azimuth),
ch.y+dr*sin(azimuth),
kP
);
return normalize(qF*mU);
}

float sampling_ggx_ndf(vec3 qe,vec2 alpha){
vec3 hF=vec3(
qe.x/alpha.x,
qe.y/alpha.y,
qe.z
);
float ai=dot(hF,hF);
return 1.0/(
PI*alpha.x*alpha.y*ai*ai
);
}

float aD(vec3 direction,vec2 alpha){
float eL=abs(direction.z);
if(eL<=1e-8){
return 0.0;
}
vec2 iM=alpha*direction.xy;
float mV=dot(iM,iM)
/(eL*eL);
return 2.0/(1.0+sqrt(1.0+mV));
}

float aI(float cosine){
float dc=clamp(1.0-cosine,0.0,1.0);
return pow(dc,5.0);
}

float sampling_dielectric_fresnel(float J,float cI){
float jc=clamp(abs(J),0.0,1.0);
float lj=cI*cI
*max(0.0,1.0-jc*jc);
if(lj>=1.0){
return 1.0;
}

float np=sqrt(max(0.0,1.0-lj));
float bi=(jc-cI*np)
/max(jc+cI*np,1e-8);
float rJ=(cI*jc-np)
/max(cI*jc+np,1e-8);
return 0.5*(
bi*bi+rJ*rJ
);
}

vec2 gz(vec2 samplePoint){
vec2 offset=2.0*samplePoint-vec2(1.0);
if(offset.x==0.0&&offset.y==0.0){
return vec2(0.0);
}

float radius;
float angle;
if(abs(offset.x)>abs(offset.y)){
radius=offset.x;
angle=0.25*PI*(offset.y/offset.x);
}
else{
radius=offset.y;
angle=0.5*PI-0.25*PI*(offset.x/offset.y);
}
return radius*vec2(cos(angle),sin(angle));
}

vec3 aM(vec2 samplePoint){
vec2 lP=gz(samplePoint);
return vec3(
lP,
sqrt(max(0.0,1.0-dot(lP,lP)))
);
}

float aG(float firstPdf,float secondPdf){
float scale=max(firstPdf,secondPdf);
if(scale<=0.0){
return 0.0;
}
vec2 normalized=vec2(firstPdf,secondPdf)/scale;
vec2 qE=normalized*normalized;
return qE.x/(qE.x+qE.y);
}

void sampling_orthonormal_basis(in vec3 normal,out vec3 tangent,out vec3 bitangent){
float iR=normal.z>=0.0?1.0:-1.0;
float factor=-1.0/(iR+normal.z);
float xy=normal.x*normal.y*factor;
tangent=vec3(
1.0+iR*normal.x*normal.x*factor,
iR*xy,
-iR*normal.x
);
bitangent=vec3(
xy,
iR+normal.y*normal.y*factor,
-normal.y
);
}

vec3 sampling_spectral_rgb_filter(vec3 rgb,int channel){
if(channel==0){
return rgb;
}
vec3 us=vec3(0.0);
us[channel-1]=1.0;
return rgb*us;
}

float sampling_cauchy_ior(
float wavelength,
float hw,
float hE,
float sH
){
if(wavelength==0.0||hE<=0.0){
return hw;
}

const float FRAUNHOFER_C=656.3;
const float FRAUNHOFER_D=587.6;
const float FRAUNHOFER_F=486.1;
float kG=1.0/(
1.0/(FRAUNHOFER_F*FRAUNHOFER_F)
-1.0/(FRAUNHOFER_C*FRAUNHOFER_C)
);
float oW=max(sH/hE,1e-6);
float tk=(hw-1.0)*kG/oW;
float wn=hw
-tk/(FRAUNHOFER_D*FRAUNHOFER_D);
return wn+tk/(wavelength*wavelength);
}

vec3 dP(
vec3 gQ,
float anisotropy,
vec2 samplePoint
){
float cosine;
if(abs(anisotropy)<0.001){
cosine=1.0-2.0*samplePoint.y;
}
else{
float ratio=(1.0-anisotropy*anisotropy)
/(1.0+anisotropy-2.0*anisotropy*samplePoint.y);
cosine=(
ratio*ratio-1.0-anisotropy*anisotropy
)/(2.0*anisotropy);
}

float wa=sqrt(max(0.0,1.0-cosine*cosine));
float azimuth=TWOPI*samplePoint.x;
vec3 tangent;
vec3 bitangent;
sampling_orthonormal_basis(gQ,tangent,bitangent);
return tangent*(wa*cos(azimuth))
+bitangent*(wa*sin(azimuth))
+gQ*cosine;
}

float bc(float cosine,float anisotropy){
float ai=1.0+anisotropy*anisotropy
+2.0*anisotropy*cosine;
return INV4PI*(1.0-anisotropy*anisotropy)
/(ai*sqrt(ai));
}
`;
