export default /* wgsl */ `fn dk(point:vec3f,height:f32,radius:f32)->f32{
let ga=length(point);
if(ga<0.00001){
return-radius;
}

let ji=radius*point.y/ga;
let iU=-1.5*height;
var ex:f32;
if(ji>=0.0){
ex=radius;
}
else if(ji<iU){
ex=-height*ga/point.y;
}
else{
let factor=1.0
-ji*ji/(3.0*iU*iU);
ex=radius*factor;
}
return ga-ex;
}

fn eX(origin:vec3f,direction:vec3f)->vec3f{
if(!USE_GROUNDED_BACKGROUND){
return direction;
}
let params=rtUniform.groundedBackgroundParams;
let bT=normalize(direction);
let center=vec3f(
rtUniform.groundedBackgroundCenter.x,
params.z+params.x,
rtUniform.groundedBackgroundCenter.y
);
let bB=origin-center;
let eO=dot(bB,bT);
let aT=eO*eO
-dot(bB,bB)+params.y*params.y;
if(
aT<=0.0
||dk(bB,params.x,params.y)>0.0
){
return direction;
}

var cB=-eO+sqrt(aT);
if(cB<=0.0){
return direction;
}

let pI=bB+bT*cB;
if(pI.y>=0.0){
return normalize(pI);
}

if(bT.y<-0.00001&&params.y>1.5*params.x){
let iB=(-params.x-bB.y)/bT.y;
let pq=bB+bT*iB;
let qd=(2.0/3.0)
*sqrt(params.y*params.y-2.25*params.x*params.x);
if(iB>0.0&&length(pq.xz)<=qd){
return normalize(pq);
}
}

var cL=0.0;
for(var i=0;i<14;i++){
let fq=(cL+cB)*0.5;
let rE=bB+bT*fq;
if(dk(rE,params.x,params.y)>0.0){
cB=fq;
}
else{
cL=fq;
}
}
let hit=bB+bT*((cL+cB)*0.5);
return normalize(hit);
}

fn fJ(ray:Ray)->vec4f{
var bg=vec4f(0.0);
if(USE_BACKGROUND_MAP){
let d=eX(ray.o,ray.d);
let t=rtUniform.backgroundMapTransform;
let sj=vec3f(t.x*d.x-t.y*d.z,d.y,t.y*d.x+t.x*d.z);
let rotation=rtUniform.backgroundMapRotation;
let hq=transpose(mat3x3f(rotation[0].xyz,rotation[1].xyz,rotation[2].xyz))*sj;
let aY=textureLinear(backgroundMap,eQ(hq));
bg=vec4f(aY.rgb*t.z,aY.a);
}
else if(USE_BACKGROUND){
bg=rtUniform.backgroundColor;
}
else if(USE_ENVMAP){
bg=textureLinear(envMap,cV(ray.d));
}
return bg;
}

`;
