// Builds the room from a plan file: one box or cylinder per measured part.
// Units are centimetres. Plan axes: x = right, y = depth, z = up. V() turns them into three.js axes (y = up).
import * as T from 'three';
import {EXRLoader} from 'three/addons/loaders/EXRLoader.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export const V=(x,y,z)=>new T.Vector3(x,z,-y);
export const scene=new T.Scene();

// ---- 1. plan ----
const file=new URL(new URLSearchParams(location.search).get('plan')||'plan/mutfak.json',document.baseURI);
if(file.origin!==location.origin)throw Error('Plan dosyası bu klasörün içinde olmalı.');
const answer=await fetch(file);
if(!answer.ok)throw Error('Plan dosyası bulunamadı: '+file.pathname);
export const plan=await answer.json().catch(e=>{throw Error('Plan dosyası okunamadı, JSON yazımı bozuk: '+e.message)});
export const PARTS=plan.parts;
export const DETAIL=plan.detay==='mutfak'; // only the kitchen of the film has hand-modelled extras (detay_mutfak.js)
if(!Array.isArray(PARTS)||!PARTS.length)throw Error('Planda "parts" listesi yok ya da boş.');
PARTS.forEach((p,i)=>{
 const stop=why=>{throw Error(`${i+1}. parça "${p.name||'adsız'}": ${why}`)},numbers=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
 if(p.t==='cyl'){if(!numbers(p.p,3)||!(p.r>0)||!(p.h>0))stop('silindir için p:[x,y,z], r ve h gerekli.')}
 else if(!numbers(p.b,6))stop('b altı sayı olmalı: [x0,y0,z0,x1,y1,z1].');
 else if([0,1,2].some(k=>p.b[k]>=p.b[k+3]))stop('b içinde ilk köşe ikinci köşeden küçük olmalı.');
});
// Plan bounds, used to frame the cameras.
const corner=(p,k,s)=>p.b?p.b[s>0?k+3:k]:p.p[k]+(k<2?s*p.r:s>0?p.h:0);
export const lo=[0,1,2].map(k=>Math.min(...PARTS.map(p=>corner(p,k,-1)))),hi=[0,1,2].map(k=>Math.max(...PARTS.map(p=>corner(p,k,1))));

// ---- 2. sky and sun direction ----
export const sky=await new EXRLoader().loadAsync('dokular/dreifaltigkeitsberg_2k.exr');
sky.mapping=T.EquirectangularReflectionMapping;
let peak=0,azimuth=0;export let elevation=0;
{const {width,height,data}=sky.image;
 for(let y=Math.floor(height*.51);y<height;y++)for(let x=0;x<width;x++){
  const lum=T.DataUtils.fromHalfFloat(data[4*(y*width+x)+1]);
  if(lum>peak){peak=lum;azimuth=((x+.5)/width-.5)*2*Math.PI;elevation=((y+.5)/height-.5)*Math.PI}
 }}
export const bearing=-1.18,yaw=azimuth-bearing; // turns the panorama so that the sun stands at "bearing"
console.log('gökyüzü: güneş yüksekliği',Math.round(elevation*180/Math.PI),'tepe',peak);

// ---- 3. materials: honey oak, vein-cut travertine, sage fronts, dark herringbone floor ----
const pictures=new T.TextureLoader();
async function map(name,color=false){
 const t=await pictures.loadAsync('dokular/'+name+'.jpg');
 t.wrapS=t.wrapT=T.RepeatWrapping;t.anisotropy=8;t.colorSpace=color?T.SRGBColorSpace:T.NoColorSpace;return t;
}
const [plasterNor,plasterRough,floorDiff,floorNor,floorRough,floorAo,oakDiff,oakNor,oakRough,stoneDiff,stoneNor,stoneRough,steelNor,steelRough]=await Promise.all([
 map('white_plaster_02_nor_gl_2k'),map('white_plaster_02_rough_2k'),
 map('herringbone_parquet_diff_2k',true),map('herringbone_parquet_nor_gl_2k'),map('herringbone_parquet_rough_uyarlama'),map('herringbone_parquet_ao_2k'),
 map('oak_veneer_01_diff_uyarlama',true),map('oak_veneer_01_nor_gl_uyarlama'),map('oak_veneer_01_rough_uyarlama'),
 map('Travertine009_Color_uyarlama',true),map('Travertine009_NormalGL_uyarlama'),map('Travertine009_Roughness_uyarlama'),
 map('firca_celik_nor'),map('firca_celik_rough')
]);
floorAo.channel=1;
const both=n=>new T.Vector2(n,n);
export const mat=(color,roughness=.5,metalness=0,more={})=>new T.MeshStandardMaterial({color,roughness,metalness,...more});
export const M={
 wall:mat('#e1d9cc',.92,0,{normalMap:plasterNor,roughnessMap:plasterRough,normalScale:both(.34)}),ceil:mat('#eee8dd',.95),
 floor:mat('#cac6bd',1,0,{map:floorDiff,normalMap:floorNor,roughnessMap:floorRough,aoMap:floorAo,normalScale:both(.45),aoMapIntensity:.55}),core:mat('#2b1c11',.85),
 lower:mat('#59614f',.62,0,{normalMap:plasterNor,roughnessMap:plasterRough,normalScale:both(.04)}),upper:mat('#e2dfd8',.24),toe:mat('#282b2a',.68),
 oak:mat('#ffffff',1,0,{map:oakDiff,normalMap:oakNor,roughnessMap:oakRough,normalScale:both(.35)}),board:mat('#d8cebb',.62,0,{map:oakDiff}),
 stone:mat('#f4efe6',.86,0,{map:stoneDiff,normalMap:stoneNor,roughnessMap:stoneRough,normalScale:both(.7)}),
 steel:mat('#a9a8a4',1,1,{normalMap:steelNor,roughnessMap:steelRough,normalScale:both(.5)}),sink:mat('#bdbcb8',1,1,{normalMap:steelNor,roughnessMap:steelRough,normalScale:both(.35)}),
 dark:mat('#161616',.3),enamel:mat('#08090a',.05),led:mat('#f8efd3',.35,0,{emissive:0xffe2b2,emissiveIntensity:.7}),
 // small things standing in the kitchen
 rug:mat('#ffffff',1),towel:mat('#ffffff',1),coffee:mat('#2a150c',.12),mug:mat('#e4dccb',.38),sage:mat('#6b7a60',.45),ceramic:mat('#8a5b48',.72),leaf:mat('#566b42',.65),twig:mat('#60513a',.78),
 oil:new T.MeshPhysicalMaterial({color:'#5b6a2c',roughness:.06,clearcoat:1,clearcoatRoughness:.03}),pot:new T.MeshPhysicalMaterial({color:'#5e2f24',roughness:.22,clearcoat:1,clearcoatRoughness:.08}),
 // window glass and the view behind it (real-time page only; the photo page looks at the real sky)
 pane:new T.MeshPhysicalMaterial({color:'#c8dad8',roughness:.08,metalness:.22,transparent:true,opacity:.13,depthWrite:false}),
 view:new T.ShaderMaterial({
  uniforms:{panorama:{value:sky},windowGain:{value:1},toSky:{value:new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationY(-yaw))}},
  vertexShader:'varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}',
  fragmentShader:`#include <common>
  uniform sampler2D panorama; uniform float windowGain; uniform mat3 toSky; varying vec3 wp;
  void main(){vec3 d=normalize(toSky*(wp-cameraPosition));gl_FragColor=vec4(texture2D(panorama,equirectUv(d)).rgb*.85*windowGain,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`
 })
};

// ---- 4. parts to geometry ----
const bins=new Map();let section='shell';
export const bolum=name=>{section=name}; // every following shape belongs to this section
export function add(geom,material,location,rotation=null){
 if(material.aoMap)geom.setAttribute('uv1',geom.attributes.uv.clone());
 if(rotation)geom.applyQuaternion(rotation);
 geom.translate(location.x,location.y,location.z);
 const key=section+'/'+material.uuid;
 if(!bins.has(key))bins.set(key,{section,material,geoms:[]});
 bins.get(key).geoms.push(geom.index?geom.toNonIndexed():geom);
}
const worldUv=new Map([[M.wall,110],[M.lower,110],[M.steel,32],[M.floor,395],[M.stone,210]]); // cm covered by one repeat of the picture
export function box(b,m,r=0){ // b = [x0,y0,z0, x1,y1,z1], r = edge radius
 const [x,y,z,X,Y,Z]=b,loc=V((x+X)/2,(y+Y)/2,(z+Z)/2);
 const g=r?new RoundedBoxGeometry(X-x,Z-z,Y-y,r>.2?4:1,Math.min(r,(X-x)/2,(Y-y)/2,(Z-z)/2)):new T.BoxGeometry(X-x,Z-z,Y-y);
 if(worldUv.has(m)){
  const p=g.attributes.position,n=g.attributes.normal,uv=g.attributes.uv,size=worldUv.get(m);
  for(let i=0;i<p.count;i++){
   const a=p.getX(i)+loc.x,h=p.getY(i)+loc.y,d=p.getZ(i)+loc.z,side=Math.abs(n.getX(i))>.6,top=Math.abs(n.getY(i))>.65;
   if(m===M.stone){const along=top?X-x>Y-y:!side;uv.setXY(i,(along?a:d)/size,((along?d:a)*(along?1:-1)+(h-90))/size+.31)} // veins run along the slab
   else uv.setXY(i,(side?d:a)/size,(top?d:h)/size);
  }
 }
 add(g,m,loc);
}
export function cylinder(x,y,z,r0,r1,h,m,axis='z'){
 const g=new T.CylinderGeometry(r1,r0,h,48);if(axis==='y')g.rotateX(-Math.PI/2);
 add(g,m,axis==='y'?V(x,y+h/2,z):V(x,y,z+h/2));
}
export function stem(points,r,m){ // round bar through plan points
 add(new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>V(...p))),12,r,8,false),m,V(0,0,0));
}
export function vessel(x,y,z,profile,m){ // turned shape from [radius,height] pairs
 add(new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),72),m,V(x,y,z));
}
// "tag" says what a part is, the name refines it. "malzeme" in the plan picks a material of M directly.
function material(p){
 const n=p.name||'',t=p.tag;
 if(p.malzeme){if(!M[p.malzeme])throw Error(`${PARTS.indexOf(p)+1}. parça "${n}": "${p.malzeme}" diye bir malzeme yok, seçenekler README dosyasında.`);return M[p.malzeme]}
 if(n.startsWith('Led'))return M.led;
 if(p.mat==='Cam_siyah')return M.enamel;
 if(/kulp|Batarya|Goz_|Armatur/.test(n))return M.dark;
 if(/Baza/.test(n))return M.toe;
 if(/Dograma/.test(n))return M.oak;
 if(n==='Zemin_alt')return M.core;
 return {ZEMIN_KARO:M.floor,TAVAN_GIZLENEBILIR:M.ceil,DUVAR:M.wall,KARO:M.stone,TEZGAH:M.stone,UST_DOLAP:M.oak,ALT_DOLAP:M.lower}[t]||M.steel;
}
for(const p of PARTS){
 const n=p.name||'',t=p.tag,front=/kapak|kulp|on_panel/.test(n);
 if(DETAIL&&(/^(KARO|TEZGAH|ZEMIN_KARO)$/.test(t)||/^(Cihaz_(60|cerceve|kapak)|Evye_\w+)$/.test(n)))continue; // same sizes, modelled finer in detay_mutfak.js
 bolum(t==='TAVAN_GIZLENEBILIR'?'envelope':'plan');
 const m=material(p);
 if(p.b)box(p.b,m,/Buzdolabi_kapi/.test(n)?1.1:n==='Davlumbaz'||n==='Ocak_firin'?.4:/_cam$/.test(n)?.25:front?.28:t==='CIHAZ'?.13:t==='UST_DOLAP'?.2:/Dograma/.test(n)?.3:0);
 else cylinder(...p.p,p.r,p.r,p.h,m,p.axis);
}
// Handed over as arguments: this file is still loading, so the extras cannot import from it.
if(DETAIL)(await import('./detay_mutfak.js')).default({V,M,PARTS,mat,bolum,add,box,cylinder,stem,vessel});

// ---- 5. merge: one mesh per section and material ----
export const groups=[];
for(const b of bins.values()){
 const mesh=new T.Mesh(mergeGeometries(b.geoms),b.material);
 mesh.castShadow=b.material!==M.view&&b.material!==M.pane;mesh.receiveShadow=true;
 scene.add(mesh);groups.push({mesh,section:b.section,material:b.material});
}
