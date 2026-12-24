const displacementCommon = /*wgsl*/ `
struct kp{
barycentric:vec3f,
t:f32,
normal:vec3f,

}

fn zn(
uu:f32,
xt:vec3f,xu:vec3f,
eAC:vec3f,eBD:vec3f,
jq:vec3f,
sb:f32,
sd:ptr<function,f32>
)->bool{
if(uu>=0.0&&uu<=1.0){
let pAB=mix(xt,xu,uu);
let pCD=mix(eAC,eBD,uu);
var n=cross(jq,pCD);
let zF=1.0/dot(n,n);
n=cross(n,pAB);
let tt=dot(n,pCD)*zF;
let vv=dot(n,jq)*zF;
if(vv>=0.0&&vv<=1.0&&tt>sb&&tt<*sd){
*sd=tt;
return true;
}
}
return false;
}

fn hA(
rM:vec3f,jq:vec3f,sb:f32,ws:f32,
pA:vec3f,pB:vec3f,pC:vec3f,pD:vec3f,
sd:ptr<function,f32>
)->bool{
let eAB=pB-pA;
let eAC=pC-pA;
let eBD=pD-pB;
let eCD=pD-pC;
let xt=pA-rM;
let xu=pB-rM;

var u1:f32;
var u2:f32;
{
let qN=cross(eAB,-eCD);
let a=dot(qN,jq);
var b=dot(cross(xu,jq),eBD);
let c=dot(cross(xt,jq),eAC);
b-=a+c;

let det=b*b-4.0*a*c;
if(det<0.0){
return false;
}

if(a==0.0){
u1=-c/b;
u2=-1.0;
}else{
let zZ=sqrt(det);
let AK=-0.5*(b+sign(b)*zZ);
u1=AK/a;
u2=c/AK;
}
}

*sd=ws;

var hit=false;

hit=zn(u1,xt,xu,eAC,eBD,jq,sb,sd)|| 
zn(u2,xt,xu,eAC,eBD,jq,sb,sd);
if(!hit){
return false;
}

return true;
}

fn vn(
rM:vec3f,jq:vec3f,sb:f32,ws:f32,
pA:vec3f,pB:vec3f,pC:vec3f,
pD:vec3f,pE:vec3f,pF:vec3f,

bP:ptr<function,f32>,
bO:ptr<function,f32>
)->bool{
*bP=INF;
*bO=-INF;

let Ar=maxDimension(abs(jq));
let gF=nX(jq,Ar);
var tt:f32;

tt=fW(
rM,jq,
fj(pC,pB,pA),Ar,gF,INF
).t;
if(tt>0.0){
*bP=min(*bP,tt);
*bO=max(*bO,tt);
}
tt=fW(
rM,jq,
fj(pD,pE,pF),Ar,gF,INF
).t;
if(tt>0.0){
*bP=min(*bP,tt);
*bO=max(*bO,tt);
}
if(hA(
rM,jq,-INF,INF,
pA,pB,pD,pE,
&tt)){
*bP=min(*bP,tt);
*bO=max(*bO,tt);
}
if(hA(
rM,jq,-INF,INF,
pB,pC,pE,pF,
&tt)){
*bP=min(*bP,tt);
*bO=max(*bO,tt);
}
if(hA(
rM,jq,-INF,INF,
pC,pA,pF,pD,
&tt)){
*bP=min(*bP,tt);
*bO=max(*bO,tt);
}

*bP=max(*bP,sb);
*bO=min(*bO,ws);

return*bP<=*bO&&*bO>0.0;
}
`;
export default /* wgsl */ `
${displacementCommon}

fn ng(p:vec3f,p0:vec3f,p1:vec3f,p2:vec3f)->vec3f{
let v0=p1-p0;
let v1=p2-p0;
let v2=p-p0;

let d00=dot(v0,v0);
let d01=dot(v0,v1);
let d11=dot(v1,v1);
let d20=dot(v2,v0);
let d21=dot(v2,v1);

let xm=1.0/(d00*d11-d01*d01);
let v=clamp((d11*d20-d01*d21)*xm,0.0,1.0);
let w=clamp((d00*d21-d01*d20)*xm,0.0,1.0);
let u=1.0-v-w;

return vec3f(u,v,w);
}

fn qZ(
sG:vec3f,tj:vec3f,AO:f32,
_pA:vec3f,_pB:vec3f,_pC:vec3f,
_nA:vec3f,_nB:vec3f,_nC:vec3f,
zK:vec2f,zL:vec2f,zM:vec2f,

kF:i32,
zJ:vec2f,

Ay:f32,Ax:f32,
hScale:f32,
yD:f32,
xF:f32,
uvProjection:i32,
uvScale:vec2f,
Ag:bool,
tB:bool
)->kp{

let DT=select(max(abs(hScale)/32.0,1e-12),xF,xF>0.0);
let dt=DT/length(tj);
let dbx=0.001;
let dby=0.001;

var result:kp;
result.t=INF;

var bP=INF;
var bO=-INF;

let tA=sign(hScale);
let yW=abs(hScale);

let wf=tA*normalize(cross(_pB-_pA,_pC-_pA));

let dA=dot(_nA,wf);
let dB=dot(_nB,wf);
let dC=dot(_nC,wf);

var minH=Ay*hScale*min(min(dA,dB),dC);
var maxH=Ax*hScale*max(max(dA,dB),dC);

let xA=abs(maxH)-abs(minH);

minH=sign(minH)*max(abs(minH)-DT*2.0,0.0);
if(xA<DT*2.0){
maxH=sign(maxH)*min(abs(maxH)+DT*2.0,abs(hScale));
}

let pA=_pA+_nA*minH/dA;
let pB=_pB+_nB*minH/dB;
let pC=_pC+_nC*minH/dC;

let pD=_pA+_nA*maxH/dA;
let pE=_pB+_nB*maxH/dB;
let pF=_pC+_nC*maxH/dC;

if(!vn(
sG,tj,0.0,INF,
pA,pB,pC,
pD,pE,pF,

&bP,&bO
)){
return result;
}

var AL=false;

if(bO==bP){
bP=0.0;
}

var t=bP+dt*cm(2u);
var s=sG+tj*t;
var xk=dot(s-_pA,wf);
var hSurf=select(0.0,INF,tA<0.0);

var c0=_pA+_nA*xk/dA;
var c1=_pB+_nB*xk/dB;
var c2=_pC+_nC*xk/dC;

var wG:vec3f;

xk=abs(xk);

var hDiff=xk-hSurf;
var sc=hDiff;
var step=0;

while(true){

let b=ng(s,c0,c1,c2);

wG=_pA*b.x+_pB*b.y+_pC*b.z;

xk=distance(wG,s);

var uv:vec2f;
if(uvProjection>0){
let n=normalize(_nA*b.x+_nB*b.y+_nC*b.z);
uv=gW(uvProjection,wG-(_nA*b.x+_nB*b.y+_nC*b.z)*yD,n)*uvScale;
}
else{
uv=zK*b.x+zL*b.y+zM*b.z;
}
let h=sampleMap(kF,uv).x;

hSurf=max(yW*h,DT);

let dh=dot(wf,s-c0);
c0=c0+_nA*dh/dA;
c1=c1+_nB*dh/dB;
c2=c2+_nC*dh/dC;

sc=hDiff;
hDiff=xk-hSurf;

if(!(select(hDiff*tA,hDiff*sc,tB)>0.0
&&t<bO+dt) 

&&step>0){
break;
}

step++;
t=t+dt;
s=s+tj*dt;
}

if(select(hDiff*tA,hDiff*sc,tB)<=0.0){
let dtt=dt*(abs(hDiff)/(abs(sc)+abs(hDiff)+EPS));
t=t-dtt;

let AN=sG+tj*t;
let b=ng(AN,c0,c1,c2);

let N=normalize(_nA*b.x+_nB*b.y+_nC*b.z);

let p_a=_pA*b.x+_pB*b.y+_pC*b.z;
let p_b=_pA*(b.x+dbx)+_pB*b.y+_pC*(b.z-dbx);
let p_c=_pA*b.x+_pB*(b.y+dby)+_pC*(b.z-dby);

var Au:vec2f;
var Av:vec2f;
var Aw:vec2f;

if(uvProjection>0){
let NA=normalize(_nA*b.x+_nB*b.y+_nC*b.z);
let NB=normalize(_nA*(b.x+dbx)+_nB*b.y+_nC*(b.z-dbx));
let NC=normalize(_nA*b.x+_nB*(b.y+dby)+_nC*(b.z-dby));  
Au=gW(uvProjection,p_a-(_nA*b.x+_nB*b.y+_nC*b.z)*yD,NA)*uvScale;
Av=gW(uvProjection,p_b-(_nA*(b.x+dbx)+_nB*b.y+_nC*(b.z-dbx))*yD,NB)*uvScale;
Aw=gW(uvProjection,p_c-(_nA*b.x+_nB*(b.y+dby)+_nC*(b.z-dby))*yD,NC)*uvScale;
}
else{
Au=zK*b.x+zL*b.y+zM*b.z;
Av=zK*(b.x+dbx)+zL*b.y+zM*(b.z-dbx);
Aw=zK*b.x+zL*(b.y+dby)+zM*(b.z-dby);
}

let s_a=p_a+tA*N*sampleMap(kF,Au).x*hScale;
let s_b=p_b+tA*N*sampleMap(kF,Av).x*hScale;
let s_c=p_c+tA*N*sampleMap(kF,Aw).x*hScale;

let N_s=-tA*normalize(cross(s_c-s_a,s_b-s_a));

result.t=t;
result.barycentric=b;
result.normal=normalize(N_s-wf+tA*N);
}

return result;

}
`;
export { displacementCommon };
