// Real-time page: walk in the kitchen, see it as a model, or see the raw measured parts and click them.
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {EffectComposer} from 'three/addons/postprocessing/EffectComposer.js';
import {RenderPass} from 'three/addons/postprocessing/RenderPass.js';
import {GTAOPass} from 'three/addons/postprocessing/GTAOPass.js';
import {OutputPass} from 'three/addons/postprocessing/OutputPass.js';
import {scene,groups,sky,yaw,bearing,elevation,M,V,PARTS,DETAIL,plan,lo,hi} from './sahne.js';
import {icIsik} from './ic_isik.js';

const canvas=document.getElementById('sahne'),info=document.getElementById('bilgi'),buttons=[...document.querySelectorAll('button[data-gorunum]')],photo=document.getElementById('foto');
const renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance'});
renderer.toneMapping=T.ACESFilmicToneMapping;
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;renderer.shadowMap.autoUpdate=false;
renderer.transmissionResolutionScale=.5;
const camera=new T.PerspectiveCamera(50,1,1.8,6000),controls=new OrbitControls(camera,canvas);
controls.enableDamping=true;controls.dampingFactor=.12;

// ---- light ----
// The panorama without its colour: green grass must not tint the cabinets.
{
 const {width,height,data}=sky.image,grey=new Uint16Array(data.length),half=T.DataUtils;
 for(let i=0;i<data.length;i+=4){
  grey[i]=grey[i+1]=grey[i+2]=half.toHalfFloat(.2126*half.fromHalfFloat(data[i])+.7152*half.fromHalfFloat(data[i+1])+.0722*half.fromHalfFloat(data[i+2]));grey[i+3]=data[i+3];
 }
 const t=new T.DataTexture(grey,width,height,sky.format,sky.type);
 t.mapping=sky.mapping;t.colorSpace=sky.colorSpace;t.flipY=sky.flipY;t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;
 const pm=new T.PMREMGenerator(renderer);scene.environment=pm.fromEquirectangular(t).texture;pm.dispose();t.dispose();
 scene.environmentRotation.y=yaw;scene.environmentIntensity=.68;
}
scene.add(new T.HemisphereLight(0xe4eeff,0xb5a38a,.34));
const middle=lo.map((v,k)=>(v+hi[k])/2),span=Math.max(...lo.map((v,k)=>hi[k]-v)),half=Math.hypot(...lo.map((v,k)=>hi[k]-v))/2,reach=span*.72;
const sun=new T.DirectionalLight(0xffeedb,2.9);sun.castShadow=true;sun.shadow.mapSize.setScalar(Math.min(4096,renderer.capabilities.maxTextureSize));sun.shadow.bias=-.00013;sun.shadow.normalBias=.08;scene.add(sun,sun.target);
const soft=new T.DirectionalLight(0xe8f1ff,.48);scene.add(soft,soft.target); // fill light without shadow
const inside=DETAIL?icIsik(M,PARTS):{value:0};
// Full metal only mirrors its surroundings, and here that is an outdoor picture: steel would turn black. The tracer needs no such trick.
M.steel.metalness=.45;M.steel.color.set('#c9c7c2');M.sink.metalness=.6;

// ---- cream paper behind the model, soft shadow under it ----
const paper=(()=>{ // scene-linear values that come out as #F3EFE5 after tone mapping
 const a=new T.Color(2.02868,1.60678,.96152),b=new T.Color(.93566,.69558,.41831),px=new Float32Array(64*128*4);
 for(let y=0;y<128;y++)for(let x=0;x<64;x++){const r=Math.min(1,Math.hypot((x-31.5)/38,(y-63.5)/75)/1.2),c=a.clone().lerp(b,r*r);px.set([c.r,c.g,c.b,1],4*(64*y+x))}
 const t=new T.DataTexture(px,64,128,T.RGBAFormat,T.FloatType);t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;return t;
})();
const contact=(()=>{
 const c=document.createElement('canvas');c.width=360;c.height=640;const g=c.getContext('2d');g.filter='blur(10px)';g.fillStyle='rgba(51,40,27,.37)';g.fillRect(40,40,280,560);
 const m=new T.Mesh(new T.PlaneGeometry((hi[0]-lo[0])*9/7,(hi[1]-lo[1])*8/7),new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false}));
 m.rotation.x=-Math.PI/2;m.position.copy(V(middle[0],middle[1],lo[2]-.05));scene.add(m);return m;
})();

// ---- the raw parts, exactly as they stand in the plan file ----
const raw=new T.Group(),tone={ALT_DOLAP:'#9EB896',UST_DOLAP:'#d9b98c',TEZGAH:'#cfc4b0',KARO:'#e7e1d3',CIHAZ:'#8d8a84',ZEMIN_KARO:'#e2d9c6',DUVAR:'#f3efe5'};
let picked=null;const mark=new T.MeshStandardMaterial({color:'#BD3D26',roughness:.8});
function buildRaw(){
 const ink=new T.LineBasicMaterial({color:'#1B1A18'}),skins={};
 for(const p of PARTS){
  if(p.tag==='TAVAN_GIZLENEBILIR')continue; // ceiling and front walls would hide the room
  const [a,b]=p.b?[p.b.slice(0,3),p.b.slice(3)]:[],g=p.b?new T.BoxGeometry(b[0]-a[0],b[2]-a[2],b[1]-a[1]):new T.CylinderGeometry(p.r,p.r,p.h,32);
  if(!p.b&&p.axis==='y')g.rotateX(-Math.PI/2);
  const color=tone[p.tag]||'#cfc4b0',mesh=new T.Mesh(g,skins[color]??=new T.MeshStandardMaterial({color,roughness:.9,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}));
  mesh.position.copy(p.b?V(...a.map((v,k)=>(v+b[k])/2)):p.axis==='y'?V(p.p[0],p.p[1]+p.h/2,p.p[2]):V(p.p[0],p.p[1],p.p[2]+p.h/2));
  mesh.castShadow=mesh.receiveShadow=true;mesh.userData={part:p,skin:mesh.material};mesh.add(new T.LineSegments(new T.EdgesGeometry(g,30),ink));raw.add(mesh);
 }
 scene.add(raw);
}
const short=v=>+v.toFixed(1),size=v=>(+v.toFixed(1)).toLocaleString('tr');
function line(p){ // the same line that runs over the screen in the film
 return p.b?`box("${p.name}", ${p.b.map(short).join(', ')})\n${[0,1,2].map(k=>size(p.b[k+3]-p.b[k])).join(' × ')} cm (en × derinlik × yükseklik)`
  :`cylinder("${p.name}", ${[...p.p,p.r,p.h].map(short).join(', ')})\nçap ${size(p.r*2)} cm, boy ${size(p.h)} cm`;
}
let press=null;const ray=new T.Raycaster();
canvas.addEventListener('pointerdown',e=>{press=[e.clientX,e.clientY]});
canvas.addEventListener('pointerup',e=>{
 if(view!=='parcalar'||!press||Math.hypot(e.clientX-press[0],e.clientY-press[1])>5)return;
 const r=canvas.getBoundingClientRect();ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);
 const hit=ray.intersectObjects(raw.children,false)[0]?.object;
 if(picked)picked.material=picked.userData.skin;
 picked=hit||null;if(hit){hit.material=mark;say(line(hit.userData.part),true)}else say(hint.parcalar);
 draw();
});

// ---- picture ----
const composer=new EffectComposer(renderer,new T.WebGLRenderTarget(4,4,{type:T.HalfFloatType,samples:4}));
composer.addPass(new RenderPass(scene,camera));
const ao=new GTAOPass(scene,camera,4,4,{},{radius:26,thickness:12,distanceExponent:1.4,samples:8},{radius:4,samples:8});ao.blendIntensity=.75;composer.addPass(ao);
composer.addPass(new OutputPass());
let shadows=true;
function draw(){if(shadows){renderer.shadowMap.needsUpdate=true;shadows=false}composer.render()}
function resize(){
 const w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(devicePixelRatio,2);if(!w||!h)return;
 renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);composer.setPixelRatio(ratio);composer.setSize(w,h);
 camera.aspect=w/h;lens();draw();
}
function lens(){camera.fov=view==='icerden'?(camera.aspect<1?84:58):30;camera.updateProjectionMatrix()}

// ---- views ----
let view='';
const hint={
 icerden:'Sürükle: bak. Tekerlek: yaklaş. Sağ tuşla sürükle: kay.',
 maket:'Tavan ve ön duvar gizli. Sürükleyerek çevir.',
 parcalar:`${PARTS.length} parça, plandaki ölçüsüyle. Birine tıkla, satırını gör.`
};
const say=(text,code=false)=>{info.textContent=text;info.classList.toggle('kod',code)};
function show(name){
 view=name;const room=name==='icerden',parts=name==='parcalar';
 if(parts&&!raw.children.length)buildRaw();
 if(picked){picked.material=picked.userData.skin;picked=null}
 for(const g of groups)g.mesh.visible=!parts&&(room||g.section!=='envelope');
 raw.visible=parts;contact.visible=!room;scene.background=room?null:paper;
 inside.value=room?1:0;renderer.toneMappingExposure=room?1.58:1.04;M.view.uniforms.windowGain.value=room?.66:1;
 // Indoors the sun shines through the window onto the floor; outdoors it stands where the sky picture has it.
 if(room){sun.target.position.copy(V(95,300,0));sun.position.copy(sun.target.position).addScaledVector(V(160,551,170).sub(sun.target.position),3)}
 else{sun.target.position.copy(V(...middle));sun.position.copy(sun.target.position).add(new T.Vector3(Math.cos(elevation)*Math.cos(bearing),Math.sin(elevation),Math.cos(elevation)*Math.sin(bearing)).multiplyScalar(span*1.6))}
 const r=room?300:reach;Object.assign(sun.shadow.camera,{left:-r,right:r,top:r,bottom:-r,near:1,far:span*4}).updateProjectionMatrix(); // a tight shadow map closes the 3 mm gaps between the fronts
 soft.intensity=room?.48:1.9;soft.target.position.copy(V(...middle));soft.position.copy(room?V(490,200,380):V(middle[0]+span*.5,middle[1]-span*1.2,middle[2]+span)); // outside it lights the fronts from the viewer's side
 soft.target.updateMatrixWorld();sun.color.set(room?0xffd9ae:0xffeedb);sun.intensity=room?9:2.9;sun.target.updateMatrixWorld();shadows=true;lens();
 if(room){
  const k=17*Math.PI/180;camera.position.copy(V(222,60,150)); // the wide shot of the film
  controls.target.copy(camera.position).add(new T.Vector3(-Math.sin(k),0,-Math.cos(k)).multiplyScalar(230));
  controls.minDistance=40;controls.maxDistance=420;controls.maxPolarAngle=Math.PI*.8;
 }else{
  const az=20*Math.PI/180,el=48*Math.PI/180,wide=Math.atan(Math.tan(15*Math.PI/180)*Math.min(1,camera.aspect)),r=half/Math.sin(wide); // the whole plan fits, also on a phone
  controls.target.copy(V(...middle));camera.position.copy(controls.target).add(new T.Vector3(Math.sin(az)*Math.cos(el),Math.sin(el),Math.cos(az)*Math.cos(el)).multiplyScalar(r));
  controls.minDistance=span*.3;controls.maxDistance=r*1.8;controls.maxPolarAngle=Math.PI*.49;
 }
 controls.update();stay();say(hint[name]);
 for(const b of buttons)b.setAttribute('aria-pressed',b.dataset.gorunum===name);
 draw();
}
// Indoors: keep the eye in front of the cabinets and below the ceiling. Outdoors: near plane just before the model, otherwise floor layers flicker.
function stay(){
 if(view!=='icerden'){camera.near=Math.max(2,(camera.position.distanceTo(controls.target)-half)*.9);camera.updateProjectionMatrix();return}
 const p=camera.position;camera.near=1.8;camera.updateProjectionMatrix();p.set(T.MathUtils.clamp(p.x,88,254),T.MathUtils.clamp(p.y,40,258),T.MathUtils.clamp(p.z,-468,-14));camera.lookAt(controls.target);
}
controls.addEventListener('change',()=>{stay();moved=true});let moved=false;
for(const b of buttons){
 if(b.dataset.gorunum==='icerden'&&!DETAIL)b.hidden=true;
 b.addEventListener('click',()=>show(b.dataset.gorunum));
}
photo.hidden=!DETAIL;
photo.addEventListener('click',()=>{ // hand the current indoor view over to the path tracer
 const p=camera.position,t=controls.target,n=v=>+v.toFixed(1);
 photo.href='foto.html'+(view==='icerden'?'?kamera='+[p.x,-p.z,p.y,t.x,-t.z,t.y,camera.fov].map(n).join(',')+'&oran='+camera.aspect.toFixed(3):'');
});
if(plan.ad)document.getElementById('ad').textContent=plan.ad;
const wish=new URLSearchParams(location.search).get('gorunum');
resize();show(hint[wish]&&(DETAIL||wish!=='icerden')?wish:DETAIL?'icerden':'maket');
new ResizeObserver(resize).observe(canvas);
renderer.setAnimationLoop(()=>{controls.update();if(moved){moved=false;draw()}});
document.body.dataset.hazir=PARTS.length; // tells tests that the first picture is on screen
console.log('parça',PARTS.length,'çizim',renderer.info.render.calls);
