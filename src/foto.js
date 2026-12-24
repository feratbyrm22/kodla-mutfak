// Photo page: the same scene, path traced in the browser with MuTracer. The night part of the film was made this way; its final pictures come from Blender.
// Address options: ?gen=480 (width in pixels) &ornek=24 (samples per pixel; the film used 64) &oran=0.5625 (width / height)
//                  &kamera=x,y,z,lookX,lookY,lookZ,fov in plan centimetres
import * as T from 'three';
import {Engine,Render} from '@meimu/mutracer';
import {THREESync} from '@meimu/mutracer/three';
import {scene,sky,yaw,M,V,DETAIL} from './sahne.js';

const canvas=document.getElementById('sahne'),info=document.getElementById('bilgi'),save=document.getElementById('indir');
const q=new URLSearchParams(location.search),num=(k,d)=>Number(q.get(k))||d,say=t=>{info.textContent=t};
if(!DETAIL)throw Error('Foto sayfasının ışıkları yalnız filmdeki mutfağa göre kurulu.');
const aspect=Math.min(3,Math.max(.4,num('oran',9/16))),samples=num('ornek',24);
const width=Math.round(num('gen',Math.sqrt(480*853*aspect))),height=Math.round(width/aspect);

// ---- camera: by default the wide shot of the film ----
const camera=new T.PerspectiveCamera(84,aspect,1.8,3500),k=q.get('kamera')?.split(',').map(Number);
if(k?.length===7&&k.every(Number.isFinite)){camera.position.copy(V(k[0],k[1],k[2]));camera.lookAt(V(k[3],k[4],k[5]));camera.fov=k[6]}
else{const a=17*Math.PI/180;camera.position.copy(V(222,60,150));camera.lookAt(camera.position.clone().add(new T.Vector3(-Math.sin(a),0,-Math.cos(a))))}
camera.updateProjectionMatrix();camera.updateMatrixWorld();

// ---- light: real sources only ----
scene.environment=scene.background=sky;scene.environmentRotation.y=scene.backgroundRotation.y=yaw;scene.environmentIntensity=.68;scene.backgroundIntensity=.6;
const area=(color,power,w,h,from,to)=>{const l=new T.RectAreaLight(color,power,w,h);l.position.copy(V(...from));l.lookAt(V(...to));scene.add(l)};
for(const [a,b] of [[99,298],[365,476]])area('#ffc98a',9,2.2,b-a,[40,(a+b)/2,144.4],[34,(a+b)/2,90]); // warm strips under the wall cabinets
for(const y of [170,390])area('#ffe9d2',6.5,36,36,[175,y,273.6],[175,y,0]); // two ceiling lamps
area('#e4edff',1.15,138,108,[159.5,546.5,165],[159.5,300,150]); // sky light coming through the window
area('#fff2e2',9,12,1.6,[231.3,487.6,61.2],[231.3,506,38]); // lamp inside the washing machine
for(const [color,power] of [['#ffdcb4',3],['#dfe9ff',.6]]){ // sun through the window onto the floor
 const l=new T.DirectionalLight(color,power);l.target.position.copy(V(95,300,0));
 l.position.copy(l.target.position).addScaledVector(V(160,551,170).sub(l.target.position),4);scene.add(l,l.target);
}
scene.traverse(o=>{if(o.material===M.pane||o.material===M.view)o.visible=false}); // the tracer sees the real sky, no painted view needed

// ---- surface details only the tracer understands ----
M.steel.userData.mutracerOpenPBR={specularColor:[.95,.95,.94],specularRoughnessAnisotropy:.6};
M.sink.userData.mutracerOpenPBR={specularColor:[.97,.97,.96],specularRoughnessAnisotropy:.5};
M.leaf.userData.mutracerOpenPBR={subsurfaceWeight:.35,subsurfaceColor:[.35,.5,.16],subsurfaceRadius:.4};
for(const m of [M.rug,M.towel])m.userData.mutracerOpenPBR={fuzzWeight:.35,fuzzColor:[.9,.86,.78],fuzzRoughness:.6};
scene.updateMatrixWorld(true);

// ---- render ----
let broken;
const engine=new Engine({canvas,backend:'webgpu',textureAtlasBudgetBytes:192*1024*1024});
engine.on('error',e=>{broken=e});engine.on('devicelost',()=>{broken=Error('Ekran kartı işi yarıda bıraktı. Adrese ?gen=320 ekleyip küçük boyla dene.')});
await engine.init();
Object.assign(engine.display,{toneMapping:'agx',toneMappingExposure:7.9,contrast:1.24,saturation:1.08});
engine.display.setSize(width,height);
say('Sahne ekran kartına yükleniyor…');
new THREESync(engine,{scene,camera}).update();engine.update();
const options={timeBudgetMs:num('sure',60),maxTiles:65536,batchSamples:false,bevel:false,clamping:20,bounces:6};
async function finish(render,step=()=>{}){
 for(let last=-1;;){
  const state=render.refine();
  if(engine.device)await engine.device.queue.onSubmittedWorkDone();
  if(broken)throw broken;
  if(state==='error')throw engine.lastError||Error('Işık izleme durdu.');
  if(render.samples!==last){last=render.samples;step(last)}
  if(state==='finished')return;
  await new Promise(r=>setTimeout(r));
 }
}
say('Gölgelendiriciler hazırlanıyor, ilk açılışta bir iki dakika sürebilir…');
const warm=new Render(engine,{...options,width:8,height:8,maxSamples:1});await finish(warm);warm.dispose();
const render=new Render(engine,{...options,width,height,maxSamples:samples});
await render.setDenoiser({type:'oidn',model:'standard',maxTileSize:256,weightsBaseUrl:new URL('kutuphane/mutracer/oidn/weights/',document.baseURI).href});
const start=performance.now();
await finish(render,n=>{engine.display.present(render);say(`Işık izleniyor: ${n} / ${samples} örnek`)});
engine.display.present(render);
say(`Bitti: ${width} × ${height} piksel, ${samples} örnek, ${Math.round((performance.now()-start)/1000)} saniye.`);
save.hidden=false;
save.addEventListener('click',async()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(await engine.display.toBlob(render));a.download='mutfak.png';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
});
document.body.dataset.bitti=samples; // tells tests that the picture is finished
console.log('foto',width,height,samples);
