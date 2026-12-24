// Hand-modelled extras of the kitchen in the film: worktop, washing machine, sink, window, props.
// Every position is written for this one room (cm), so a plan of your own does not load this file.
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
export default function({V,M,PARTS,mat,bolum,add,box,cylinder,stem,vessel}){
let seed=76;const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
for(let i=0;i<20960;i++)random(); // keeps the plant exactly as it stands in the film
function canvasMap(width,height,paint){
 const c=document.createElement('canvas');c.width=width;c.height=height;paint(c.getContext('2d'),width,height);
 const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.wrapS=t.wrapT=T.RepeatWrapping;return t;
}
// One continuous herringbone floor instead of 25 separate tiles.
{
 const b=new T.Box3();for(const p of PARTS.filter(p=>p.tag==='ZEMIN_KARO'))b.expandByPoint(V(...p.b.slice(0,3))).expandByPoint(V(...p.b.slice(3)));
 const g=new T.PlaneGeometry(b.max.x-b.min.x,b.max.z-b.min.z);g.rotateX(-Math.PI/2);g.translate((b.min.x+b.max.x)/2,b.max.y,(b.min.z+b.max.z)/2);
 const p=g.attributes.position,uv=g.attributes.uv;for(let i=0;i<p.count;i++)uv.setXY(i,p.getX(i)/395,p.getZ(i)/395);
 bolum('floor');add(g,M.floor,V(0,0,0));
}
// Dark filler behind and below the sink drawer front, so that its 3 mm gap reads as a shadow line.
box([107,483.32,68,201.2,483.8,85.95],M.toe);box([107.2,481.75,67.86,196.8,483.31,68.19],M.toe);
// Worktop: one eased slab per run instead of eight sharp boxes.
bolum('top');
{
 const slab=(outline,hole,z0,z1,e,run)=>{
  const sh=new T.Shape(outline.map(p=>new T.Vector2(...p)));
  if(hole){const [x,y,X,Y,q]=hole,h=new T.Path();h.moveTo(x+q,y);h.lineTo(X-q,y);h.quadraticCurveTo(X,y,X,y+q);h.lineTo(X,Y-q);h.quadraticCurveTo(X,Y,X-q,Y);h.lineTo(x+q,Y);h.quadraticCurveTo(x,Y,x,Y-q);h.lineTo(x,y+q);h.quadraticCurveTo(x,y,x+q,y);sh.holes.push(h);}
  const g=new T.ExtrudeGeometry(sh,{depth:z1-z0-2*e,bevelEnabled:true,bevelSize:e,bevelOffset:-e,bevelThickness:e,bevelSegments:5,curveSegments:8});
  g.rotateX(-Math.PI/2);g.translate(0,z0+e,0);
  const p=g.attributes.position,n=g.attributes.normal,uv=g.attributes.uv;
  for(let i=0;i<p.count;i++){
   const a=p.getX(i),h=p.getY(i),d=p.getZ(i),side=Math.abs(n.getX(i))>.6,top=Math.abs(n.getY(i))>.65,along=top?run==='x':!side;
   uv.setXY(i,(along?a:d)/210,((along?d:a)*(along?1:-1)+(h-90))/210+.31);
  }
  add(g,M.stone,V(0,0,0));
 };
 slab([[17.5,97.5],[77.5,97.5],[77.5,298.2],[17.5,298.2]],null,86,90,.55,'y');
 slab([[17.5,363.2],[77.5,363.2],[77.5,479.5],[266,479.5],[266,539.5],[14,539.5],[14,440.5],[27,440.5],[27,396.5],[17.5,396.5]],[132,488,172,528,2],86,90,.55,'x');
}
// Washing machine: enamel shell with a real porthole (gasket, perforated drum, laundry, glass). Front plane y=483, centre (231.3, 45).
bolum('device');
{
 const cx=231.3,cz=45,at=(dx,dz,out)=>V(cx+dx,483-out,cz+dz); // out = cm towards the room
 const lathe=(pts,m,seg=96)=>{const g=new T.LatheGeometry(pts.map(p=>new T.Vector2(...p)),seg);g.rotateX(Math.PI/2);add(g,m,at(0,0,0));};
 const sh=new T.Shape(),w=29.8,b=-44,t=40,q=1.6;
 sh.moveTo(-w+q,b);sh.lineTo(w-q,b);sh.quadraticCurveTo(w,b,w,b+q);sh.lineTo(w,t-q);sh.quadraticCurveTo(w,t,w-q,t);sh.lineTo(-w+q,t);sh.quadraticCurveTo(-w,t,-w,t-q);sh.lineTo(-w,b+q);sh.quadraticCurveTo(-w,b,-w+q,b);
 const hole=new T.Path();hole.absarc(0,0,17.4,0,Math.PI*2,true);sh.holes.push(hole);
 const face=new T.ExtrudeGeometry(sh,{depth:.8,bevelEnabled:true,bevelSize:.6,bevelOffset:-.6,bevelThickness:.6,bevelSegments:5,curveSegments:64});
 add(face,M.upper,at(0,0,-1.4));
 for(const e of [[201.5,485,83.8,261.1,539,85],[201.5,485,1,261.1,539,2.2],[201.5,485,2.2,202.6,539,83.8],[260,485,2.2,261.1,539,83.8],[202.6,537.8,2.2,260,539,83.8]])box(e,M.upper);
 const holes=document.createElement('canvas');holes.width=holes.height=256;
 {const c=holes.getContext('2d');c.fillStyle='#d6d6d2';c.fillRect(0,0,256,256);for(let i=0;i<4;i++)for(let j=0;j<4;j++){const x=(i+.5+(j%2)*.5)*64%256,y=(j+.5)*64;c.fillStyle='#f2f2ee';c.beginPath();c.arc(x,y+2.5,15,0,7);c.fill();c.fillStyle='#1c1c1b';c.beginPath();c.arc(x,y,12.5,0,7);c.fill();}}
 const dm=new T.CanvasTexture(holes);dm.wrapS=dm.wrapT=T.RepeatWrapping;dm.repeat.set(22,7);dm.colorSpace=T.SRGBColorSpace;
 const drum=mat('#ffffff',.34,.75,{map:dm});drum.side=T.DoubleSide;
 const satin=mat('#cfd0ce',.2,1),rubber=mat('#565654',.62),chrome=mat('#e6e6e3',.09,1);
 lathe([[17.6,-2.2],[22.6,-3.6],[23,-6],[23,-26],[21.5,-28.4],[8,-30.4],[0,-30.6]],drum);
 for(let i=0;i<3;i++){const g=new RoundedBoxGeometry(4.6,3.4,19,4,1.4),k=i*2*Math.PI/3+.5;g.rotateZ(k-Math.PI/2);add(g,satin,at(21*Math.cos(k),21*Math.sin(k),-16));}
 add(new T.TorusGeometry(17.5,1.35,24,96),rubber,at(0,0,-1.6));add(new T.TorusGeometry(16.6,.55,16,96),rubber,at(0,0,-.2));
 lathe([[21.5,.1],[21.3,1.7],[20.7,2.5],[19.6,2.9],[18.1,2.7],[17.2,2.1],[16.9,1.2],[17.1,.1]],satin);
 lathe([[16.75,1.3],[16.95,1.7],[17.25,2.15]],chrome);
 const door=new T.MeshPhysicalMaterial({color:'#b4bdbd',roughness:.02,metalness:0,transmission:1,ior:1.5});door.userData.mutracerOpenPBR={geometryThinWalled:true};
 lathe([[17.1,1.7],[15.5,2.35],[12,3.2],[7,3.85],[0,4.1]],door);
 // Laundry: soft crumpled cloths resting on the drum floor.
 const cloth=(dx,dz,out,s,c,k)=>{const g=new T.IcosahedronGeometry(1,24),p=g.attributes.position;
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),f=1+.10*Math.sin(5*x+3*y+k)+.075*Math.sin(9*z-6*y+2*k)+.05*Math.sin(15*x+11*z+k)+.03*Math.sin(27*y+19*x);p.setXYZ(i,x*s[0]*f,y*s[1]*f,z*s[2]*f);}
  g.computeVertexNormals();add(g,mat(c,.95),at(dx,dz,out));};
 cloth(-6,-13.5,-15,[10.5,6.2,9],'#d9cfbd',1);cloth(7.5,-14,-13,[9.5,5.6,8.5],'#7f8c70',2.4);cloth(1,-9.2,-19,[9.5,5.4,7.5],'#e7e0d2',4.1);
 // Detergent drawer, programme knob, filter flap and a door grip.
 box([205,482.35,73.4,224.5,483.4,81.6],M.upper,.5);box([210,482.1,74.1,219.5,482.6,75.1],M.dark,.2);
 {const g=new T.CylinderGeometry(2.5,2.7,2.2,64);g.rotateX(Math.PI/2);add(g,satin,V(230.2,482,77.5));}
 // Machine is running: lit display, programme ticks, start light.
 {const c=document.createElement('canvas');c.width=1024;c.height=328;const g=c.getContext('2d');g.fillStyle='#000';g.fillRect(0,0,1024,328);
  g.fillStyle='#f4f8ff';g.textBaseline='middle';g.font='600 212px Bahnschrift, Consolas, monospace';g.fillText('0:48',52,176);
  g.font='500 76px Bahnschrift, Segoe UI, sans-serif';g.fillText('40\u00b0',640,104);g.fillText('1200',640,232);
  g.fillStyle='#6fe08a';g.beginPath();g.arc(925,104,30,0,7);g.fill();g.strokeStyle='#6fe08a';g.lineWidth=10;g.beginPath();g.moveTo(905,204);g.lineTo(905,262);g.lineTo(951,233);g.closePath();g.stroke();
  const tx=new T.CanvasTexture(c);tx.colorSpace=T.SRGBColorSpace;
  const lit=mat('#050607',.08,0,{emissive:0xffffff,emissiveIntensity:.42,emissiveMap:tx});
  add(new T.PlaneGeometry(19.6,6.28),lit,at(15.2,31.5,.47));
  for(let i=0;i<12;i++){const k=i*Math.PI/6,t=new T.BoxGeometry(.16,.62,.06);t.rotateZ(-k);add(t,M.dark,V(230.2+3.55*Math.sin(k),482.98,77.5+3.55*Math.cos(k)));}
  {const t=new T.BoxGeometry(.24,1.5,.06);t.rotateZ(-.9);add(t,M.dark,V(230.2+1.5*Math.sin(.9),480.88,77.5+1.5*Math.cos(.9)));}
  {const t=new T.CylinderGeometry(.42,.42,.12,24);t.rotateX(Math.PI/2);add(t,mat('#0a2010',.3,0,{emissive:0x6fe08a,emissiveIntensity:.5}),V(226.6,482.95,73.6));}}
 box([247,482.6,4.5,257,483.3,10.5],M.upper,.35);box([210.6,479.9,41.4,212,480.6,48.6],M.dark,.3);
}
bolum('shell');
// Tiles of the same straight wall run become one slab.
const slabs=new Map();
for(const p of PARTS.filter(p=>p.tag==='KARO')){
 const b=p.b,axis=p.name.startsWith('karo_y')?1:0,key=axis+'/'+b[axis],bounds=slabs.get(key);
 if(!bounds)slabs.set(key,b.slice());
 else for(let j=0;j<3;j++){bounds[j]=Math.min(bounds[j],b[j]);bounds[j+3]=Math.max(bounds[j+3],b[j+3])}
}
for(const bounds of slabs.values())box(bounds,M.stone,.16);
box([89,550,110,230,550.18,220],M.pane);
box([88.9,554.1,109.9,230.1,554.3,220.1],M.view);
box([83.8,535.5,103.8,235.2,551,105.1],M.stone,.5);
bolum('sink');
cylinder(152,533,90,2.4,2.4,1,M.dark);cylinder(152,513.5,114.8,1.24,1.24,1.3,M.dark);
stem([[153,533,98],[155.3,533,98],[155.3,533,105.3]],.55,M.dark);
// Pressed stainless bowl in the measured 132..172 x 488..528 cutout: rolled rim, drafted walls, wide cove, fall to the drain.
{
 const cx=152,cy=508,dy=506.5,rad=Math.PI/180;
 // Ring of a rounded square (half size h, corner radius r), counter-clockwise from the middle of the hidden front wall.
 const ring=(h,r)=>{
  const a=h-r,pts=[],side=(x0,y0,x1,y1,n)=>{for(let i=0;i<n;i++)pts.push([x0+(x1-x0)*i/n,y0+(y1-y0)*i/n]);};
  const arc=(x,y,k)=>{for(let i=0;i<14;i++){const t=(k+i/14)*Math.PI/2;pts.push([x+r*Math.cos(t),y+r*Math.sin(t)]);}};
  side(0,-h,a,-h,6);arc(a,-a,-1);side(h,-a,h,a,12);arc(a,a,0);side(a,h,-a,h,12);arc(-a,a,1);side(-h,a,-h,-a,12);arc(-a,-a,2);side(-a,-h,0,-h,6);
  return pts;
 };
 const rows=[],put=(inset,z,r)=>rows.push(ring(20-inset,r).map(([x,y])=>[cx+x,cy+y,z]));
 for(const q of [[-1.15,90,4.5],[-1.15,90.1,4.5],[-1.07,90.21,4.42],[-.9,90.27,4.3],[-.2,90.28,4],[.3,90.27,3.8],[.62,90.18,3.7],[.86,89.98,3.6],[.99,89.68,3.6],[1.05,89.2,3.6]])put(...q);
 const t0=5*rad,z0=78.5,i0=1.05+(89.2-z0)*Math.tan(t0),R=6.5/(1-Math.sin(t0));
 for(let i=1;i<=8;i++){const f=i/8;put(1.05+(i0-1.05)*f,89.2+(z0-89.2)*f,3.6+.4*f);}
 for(let i=1;i<=14;i++){const f=i/14,t=t0+(Math.PI/2-t0)*f;put(i0+R*(Math.cos(t0)-Math.cos(t)),z0-R*(Math.sin(t)-Math.sin(t0)),4+2*f);}
 const floor=rows.length-1,edge=rows[floor];
 for(let i=1;i<=8;i++){const f=i/8;rows.push(edge.map(([x,y,z])=>{const a=Math.atan2(y-dy,x-cx);return [x+(cx+4.6*Math.cos(a)-x)*f,y+(dy+4.6*Math.sin(a)-y)*f,z-.7*f*f];}));}
 const n=edge.length,smooth=new T.BufferGeometry(),pos=[],idx=[];
 for(const row of rows)for(const [x,y,z] of row)pos.push(x,z,-y);
 for(let i=0;i<rows.length-1;i++)for(let j=0;j<n;j++){const a=i*n+j,b=i*n+(j+1)%n;idx.push(a,b,a+n,b,b+n,a+n);}
 smooth.setAttribute('position',new T.Float32BufferAttribute(pos,3));smooth.setIndex(idx);smooth.computeVertexNormals();
 const nor=smooth.attributes.normal,flip=nor.getY((rows.length-2)*n)<0?-1:1; // normals face the bowl opening
 // Grain runs around the walls and straight across the floor (one texture repeat = 32 cm, 5 around the bowl).
 const sheet=(from,to,wall)=>{
  const P=[],N=[],U=[],I=[];let v=0;
  for(let i=from;i<=to;i++){
   if(i>from)v+=Math.hypot(rows[i][n>>1][1]-rows[i-1][n>>1][1],rows[i][n>>1][2]-rows[i-1][n>>1][2])/32;
   let run=0;const len=rows[i].reduce((l,p,j)=>l+Math.hypot(p[0]-rows[i][(j+1)%n][0],p[1]-rows[i][(j+1)%n][1]),0);
   for(let j=0;j<=n;j++){const k=j%n,[x,y,z]=rows[i][k],m=i*n+k;P.push(x,z,-y);N.push(flip*nor.getX(m),flip*nor.getY(m),flip*nor.getZ(m));
    U.push(...(wall?[5*run/len,v]:[x/32,y/32]));const [X,Y]=rows[i][(k+1)%n];run+=Math.hypot(X-x,Y-y);}
  }
  for(let i=0;i<to-from;i++)for(let j=0;j<n;j++){const a=i*(n+1)+j,b=a+1,c=a+n+1,d=c+1;I.push(...(flip>0?[a,b,c,b,d,c]:[a,c,b,b,c,d]));}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(N,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setIndex(I);
  add(g,M.sink,V(0,0,0));
 };
 M.sink.side=T.DoubleSide;sheet(0,floor,true);sheet(floor,rows.length-1,false);
 const trim=mat('#dededa',.16,1),pit=mat('#0c0c0c',.6);trim.side=T.DoubleSide;
 // Fitting = polished ring, dished perforated strainer, dark pipe behind; built facing +z of a local frame.
 const fitting=(r,place,rings,knob)=>{
  const lathe=pts=>{const g=new T.LatheGeometry(pts.map(p=>new T.Vector2(...p)),72);g.rotateX(Math.PI/2);place(g);add(g,trim,V(0,0,0));};
  lathe([[r,-.05],[r-.05,.1],[r-.2,.17],[r-.45,.13],[r-.62,-.05],[r-.7,-.35]]);
  const sh=new T.Shape();sh.absarc(0,0,r-.68,0,Math.PI*2);
  for(const [q,count,hole] of rings)for(let i=0;i<count;i++){const a=(i+.5)*2*Math.PI/count,h=new T.Path();h.absarc(q*Math.cos(a),q*Math.sin(a),hole,0,Math.PI*2,true);sh.holes.push(h);}
  const plate=new T.ExtrudeGeometry(sh,{depth:.1,bevelEnabled:false,curveSegments:24});plate.translate(0,0,-.4);place(plate);add(plate,trim,V(0,0,0));
  const back=new T.CircleGeometry(r-.6,48);back.translate(0,0,-.75);place(back);add(back,pit,V(0,0,0));
  if(knob)lathe([[0,.32],[.5,.3],[.72,.15],[.6,0],[.3,-.3]]);
 };
 fitting(4.75,g=>{g.rotateX(-Math.PI/2);g.translate(cx,71.35,-dy);},[[1.35,8,.26],[2.25,14,.28],[3.2,20,.28]],true);
 // Overflow on the back wall, tilted with the wall draft.
 const oz=85.2,oy=528-1.05-(89.2-oz)*Math.tan(t0);
 fitting(1.75,g=>{g.translate(0,0,.05);g.rotateX(-t0);g.translate(cx,oz,-oy);},[[.02,1,.24],[.66,6,.29]],false);
}
bolum('device');
for(const y of [310.5,323.7,337,350.3]){const g=new T.CylinderGeometry(1.9,1.9,1.9,32);g.rotateZ(Math.PI/2);add(g,M.dark,V(76.35,y,80));}
for(const p of PARTS.filter(p=>p.name.startsWith('Goz_'))){const g=new T.TorusGeometry(p.r-.7,.1,6,64);g.rotateX(-Math.PI/2);add(g,M.steel,V(p.p[0],p.p[1],91.51))}
bolum('hood');
for(let i=0;i<16;i++)box([27,307+i*2.85,149.93,55,307.55+i*2.85,150.05],M.steel);
bolum('prop');
cylinder(95,515,90,13.5,13.5,1.45,M.board);
vessel(94,517,91.45,[[0,0],[3.9,0],[4.8,.7],[6,4],[6.2,9],[5.6,12],[3.3,15],[2.7,16],[2.7,18],[2.15,18],[2.1,15],[0,13]],M.ceramic);
for(let j=0;j<7;j++){
 const ang=j*2.4;const reach=7+random()*8, ht=18+random()*15;
 const end=[94+reach*Math.cos(ang),517+reach*Math.sin(ang),108+ht];
 stem([[94,517,106],[94+reach*.35*Math.cos(ang),517+reach*.35*Math.sin(ang),110+ht*.52],end],.16,M.twig);
 for(let k=1;k<=9;k++){let f=.5+k*.05,axis=ang+(k%2?1:-1)*1.1;
 const pos=V(94+reach*f*Math.cos(ang)+Math.cos(axis)*1.5,517+reach*f*Math.sin(ang)+Math.sin(axis)*1.5,108+ht*f+1);
 const g=new T.SphereGeometry(1,10,6);g.scale(.76,2.7,.24);g.rotateZ(.83);g.rotateY(axis);add(g,M.leaf,pos)}
}
for(let i=0;i<2;i++)vessel(47+i*12,427+i*3,90,[[0,0],[2.9,0],[3.3,.5],[3.9,6.4],[4,7],[3.6,7.1],[3.45,6.4],[2.7,1],[0,1]],M.sage);
// ---- Things on the worktop: representative, not measured ----
const M_brass=mat('#b89a67',.34,.82);
const M_lemon=mat('#ccb45e',.62,0);
const M_pear=mat('#8c9b64',.58,0);
// 1. Retro electric kettle on its power base at (52, 468, 90)
{
 const tx=52,ty=468,tz=90;
 const enamel=new T.MeshPhysicalMaterial({color:'#5e2f24',roughness:.18,clearcoat:1,clearcoatRoughness:.06});
 M.kettle=enamel;
 const chrome=mat('#e4e6e6',.08,1),rubber=mat('#2a2a2a',.8);
 const at=(x,h)=>V(tx+.8660254*x,ty+.5*x,tz+h);
 // Power base: chrome disc on a dark foot.
 vessel(tx,ty,tz,[[0,0],[8.6,0],[8.9,.25],[8.9,.5],[0,.5]],rubber);
 vessel(tx,ty,tz+.5,[[0,0],[8.9,0],[9.1,.4],[9.1,1.2],[8.8,1.5],[0,1.5]],chrome);
 // Body: wide flared bottom, soft shoulder, chrome band at the foot.
 vessel(tx,ty,tz+2,[[0,0],[8.4,0],[8.6,.4],[8.6,1.6],[8.4,1.9],[0,1.9]],chrome);
 vessel(tx,ty,tz+3.9,[[0,0],[8.35,0],[8.7,1.5],[8.75,3.5],[8.5,6.5],[8,9.5],[7.2,12.5],[6.2,15],[5.3,16.6],[4.9,17.2],[0,17.2]],enamel);
 // Lid with chrome rim and ball knob.
 vessel(tx,ty,tz+21.1,[[0,0],[5,0],[5.05,.25],[4.6,.5],[0,.5]],chrome);
 vessel(tx,ty,tz+21.6,[[0,0],[4.5,0],[3.8,1.1],[2.2,1.7],[0,1.9]],enamel);
 add(new T.SphereGeometry(1.15,32,16),chrome,V(tx,ty,tz+24.1));
 cylinder(tx,ty,tz+23.3,.55,.55,.4,chrome);
 // Short tapered spout swept out of the shoulder.
 {const path=new T.CatmullRomCurve3([[5.2,13.5],[8.2,15.2],[10.4,17.6],[11.6,20]].map(p=>at(...p)));
  const g=new T.TubeGeometry(path,32,1,24,false),pos=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<=32;i++){const t=i/32,c=path.getPointAt(t),r=2.1-1.15*t;
   for(let j=25*i;j<25*i+25;j++)pos.setXYZ(j,c.x+r*n.getX(j),c.y+r*n.getY(j),c.z+r*n.getZ(j));}
  g.computeVertexNormals();add(g,enamel,V(0,0,0));
  const end=path.getPoint(1),axis=path.getTangent(1);
  add(new T.TorusGeometry(.95,.12,12,32),chrome,end,new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),axis));
  add(new T.CircleGeometry(.95,24),rubber,end.clone().addScaledVector(axis,-.1),new T.Quaternion().setFromUnitVectors(new T.Vector3(0,0,1),axis));}
 // Enamel loop handle with chrome switch at the foot.
 add(new T.TubeGeometry(new T.CatmullRomCurve3([[-7.2,18.5],[-10.5,19.2],[-13.2,17.5],[-13.8,13],[-12.8,8.5],[-9.6,6]].map(p=>at(...p))),48,1.05,20,false),enamel,V(0,0,0));
 add(new T.BoxGeometry(1.6,1.2,2.4),chrome,at(-10.2,4.6));
}
// 2. Warm walnut cutting board right of sink (x=180..216, y=490..514, z=90..91.8)
box([180,490,90,216,514,91.8],M.board,.42);
// Exposed end grain at the short handle. Keep its shoulder clear of the bevel.
box([216,499,90,223,505,91.8],M.board,.42);
// Three folded linen layers with a narrow woven double stripe.
{
 const linen=mat('#e6dcc7',.94),thread=mat('#827965',.95);
 for(let i=0;i<3;i++){
  const z=90+.44*i;
  box([185+.16*i,481.4+.08*i,z,210-.12*i,488.3-.08*i,z+.44],linen,.21);
 }
 for(const x of [187,187.52])box([x,481.8,91.32,x+.16,487.9,91.35],thread,.014);
}
// 3. Matte black soap dispenser near sink faucet (178, 528, 90)
{
 const sx=178,sy=528,sz=90;
 vessel(sx,sy,sz,[[0,0],[3.0,0],[3.2,.4],[3.2,11.6],[2.4,12.6],[1.2,12.9],[1.2,14.8],[0,14.8]],M.dark);
 cylinder(sx,sy,sz+14.8,.55,.55,1.8,M_brass);
 box([sx-.45,sy-3.8,sz+16.0,sx+.45,sy+.5,sz+16.7],M_brass,.15);
}
// 4. Minimalist ceramic fruit bowl with lemons & pear at right countertop (236, 514, 90)
{
 const bx=236,by=514,bz=90;
 vessel(bx,by,bz,[[0,0],[5.2,0],[7.2,1.2],[9.4,3.4],[10.4,5.8],[9.8,6.0],[8.8,3.8],[6.55,1.4],[0,1.4]],M.ceramic);
 // Seat each fruit on the flat inner well after shaping and rotating it.
 function fruit(x,y,rx,ry,h,angle,m){
  const g=new T.SphereGeometry(1,32,24);
  g.scale(rx,h,ry);g.rotateY(angle);g.computeBoundingBox();
  add(g,m,V(bx+x,by+y,bz+1.4-g.boundingBox.min.y));
 }
 fruit(-3.15,-1.55,3.1,2.35,2.4,.5,M_lemon);
 fruit(2.95,-1.9,2.89,2.2,2.3,2.1,M_lemon);
 vessel(bx+.4,by+3.3,bz+1.4,[[0,0],[.95,0],[1.95,.62],[2.52,1.6],[2.64,2.65],
  [2.42,3.52],[1.62,4.8],[1.24,5.95],[.85,6.32],[0,6.25]],M_pear);
 stem([[bx+.4,by+3.3,bz+7.6],[bx+.56,by+3.3,bz+8.45],[bx+.95,by+3.4,bz+9]],.12,M.twig);
}
// ---- Lived-in layer: runner, tea towel, pot, board, coffee ----
{
 const tex=(w,h,p)=>{const t=canvasMap(w,h,p);t.anisotropy=8;return t;};
 // Runner: woven cream wool with two sage borders, slightly off axis, soft ripples.
 M.rug.map=tex(512,1536,(g,w,h)=>{g.fillStyle='#d8cbb4';g.fillRect(0,0,w,h);
  for(let y=0;y<h;y+=3)for(let x=0;x<w;x+=4){const v=random();g.fillStyle=v>.5?'rgba(255,250,236,'+(.06+.12*random())+')':'rgba(92,76,54,'+(.03+.09*random())+')';g.fillRect(x+((y/3)%2)*2,y,3,2)}
  g.fillStyle='rgba(86,104,76,.78)';for(const y of [70,h-100])g.fillRect(0,y,w,30);g.fillStyle='rgba(150,74,50,.7)';for(const y of [116,h-124])g.fillRect(0,y,w,8);
 });M.rug.map.repeat.set(1,1);
 {const g=new T.BoxGeometry(62,1,178,60,1,180),p=g.attributes.position;
  for(let i=0;i<p.count;i++){const x=p.getX(i),z=p.getZ(i);p.setY(i,p.getY(i)*.9+.45+.16*Math.sin(z*.11+x*.05)+.10*Math.sin(x*.3+z*.04)+(Math.abs(z)>86?.35*Math.abs(Math.sin(x*.21)):0))}
  g.computeVertexNormals();add(g,M.rug,V(142,356,.05),new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),.045));}
 // Tea towel folded over the oven handle.
 M.towel.map=tex(512,1024,(g,w,h)=>{g.fillStyle='#e6dcc8';g.fillRect(0,0,w,h);for(let y=0;y<h;y+=3){g.fillStyle='rgba(110,92,66,'+(.03+.08*random())+')';g.fillRect(0,y,w,1)}for(let x=0;x<w;x+=3){g.fillStyle='rgba(255,252,242,'+(.03+.10*random())+')';g.fillRect(x,0,1,h)}
  g.fillStyle='#93503a';for(const y of [84,104,124])g.fillRect(0,y,w,y===104?9:4);for(const y of [h-84,h-104,h-124])g.fillRect(0,y,w,y===h-104?9:4);});
 {const nu=70,nv=90,P=[],U=[],I=[];const y0=316,y1=337,hz=74.1;
  for(let j=0;j<=nv;j++){const v=j/nv;for(let i=0;i<=nu;i++){const u=i/nu,fold=Math.sin(u*15+.6)*.55+Math.sin(u*7.3)*.45;
   let x,z;const back=20,front=33,R=1.55,arc=Math.PI*R,L=back+arc+front,s=v*L;
   if(s<back){x=78.2-R;z=hz-(back-s)}else if(s<back+arc){const a=(s-back)/R;x=78.2-R*Math.cos(a);z=hz+R*Math.sin(a)}else{x=78.2+R;z=hz-(s-back-arc)}
   const hang=s<back?0:Math.min(1,Math.max(0,(s-back-arc)/14));x+=hang*(fold+.7);const c=(y0+y1)/2,y=c+(u-.5)*(y1-y0)*(1-.07*hang)+.25*Math.sin(v*9+u*3);
   P.push(x,z+(hang>.98?.35*Math.sin(u*9):0),-y);U.push(u,v)}}
  for(let j=0;j<nv;j++)for(let i=0;i<nu;i++){const a=j*(nu+1)+i,b=a+1,c=a+nu+1,d=c+1;I.push(a,b,c,b,d,c)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('uv',new T.Float32BufferAttribute(U,2));g.setIndex(I);g.computeVertexNormals();M.towel.side=T.DoubleSide;add(g,M.towel,V(0,0,0));}
 // Enamel casserole on the front burner.
 {const x=60,y=346,z=91.6;vessel(x,y,z,[[0,0],[9.2,0],[9.9,.7],[10.1,3],[10.2,9.2],[10.5,9.6],[10.5,10],[0,10]],M.pot);
  vessel(x,y,z+10,[[0,0],[10.7,0],[10.75,.5],[10.2,1.1],[7,2.2],[3,2.9],[0,3]],M.pot);
  vessel(x,y,z+12.9,[[0,0],[.8,0],[.8,1],[1.9,1.5],[2,2.1],[1.4,2.6],[0,2.7]],M_brass);
  for(const s of [-1,1])add(new T.TubeGeometry(new T.CatmullRomCurve3([V(x-3.2,y+s*9.6,z+7.6),V(x-2.6,y+s*12.6,z+8),V(x+2.6,y+s*12.6,z+8),V(x+3.2,y+s*9.6,z+7.6)]),24,.62,12,false),M.pot,V(0,0,0));}
 // Utensil crock with wooden spoons, olive-oil bottle, leaning bread board.
 {const x=31,y=374,z=90;vessel(x,y,z,[[0,0],[5.2,0],[5.6,.5],[5.7,13],[5.95,13.5],[5.6,13.9],[5.2,13.4],[5,1],[0,1]],M.mug);
  [[-2,1.5,-.16,.10,31],[1.8,-1.2,.13,-.13,33],[.4,2.2,.05,.19,29],[-1.2,-1.6,-.09,-.19,30]].forEach(([dx,dy,tx,ty,L],k)=>{
   const top=[x+dx+tx*L,y+dy+ty*L,z+L];stem([[x+dx*.6,y+dy*.6,z+1.5],[(x+dx+top[0])/2,(y+dy+top[1])/2,z+L/2],top],.48,M.board);
   const g=new T.SphereGeometry(1,20,14);g.scale(k%2?2.5:2.1,k%2?3.8:4.4,.55);g.rotateY(Math.PI/2+.35*k);g.rotateX(-ty);g.rotateZ(-tx);add(g,M.board,V(top[0]+tx*2.6,top[1]+ty*2.6,top[2]+2.6))});}
 vessel(29.5,388,90,[[0,0],[3.1,0],[3.35,.4],[3.35,14],[2.9,17],[1.4,19.6],[1.15,20.5],[1.15,25],[0,25]],M.oil);cylinder(29.5,388,115,1.3,1.1,2.6,M.board);
 {const sh=new T.Shape(),w=13,h=36,r=4;sh.moveTo(-w+r,0);sh.lineTo(w-r,0);sh.quadraticCurveTo(w,0,w,r);sh.lineTo(w,h-r);sh.quadraticCurveTo(w,h,w-r,h);sh.lineTo(3,h);sh.quadraticCurveTo(2.6,h+8,0,h+8.4);sh.quadraticCurveTo(-2.6,h+8,-3,h);sh.lineTo(-w+r,h);sh.quadraticCurveTo(-w,h,-w,h-r);sh.lineTo(-w,r);sh.quadraticCurveTo(-w,0,-w+r,0);
  const ho=new T.Path();ho.absarc(0,h+4.4,1.1,0,6.283,true);sh.holes.push(ho);
  const g=new T.ExtrudeGeometry(sh,{depth:1.7,bevelEnabled:true,bevelSize:.3,bevelThickness:.3,bevelSegments:3,curveSegments:24}),u=g.attributes.uv,p=g.attributes.position;for(let i=0;i<p.count;i++)u.setXY(i,p.getX(i)/52,p.getY(i)/70);
  g.rotateY(Math.PI/2);g.rotateZ(.17);add(g,M.board,V(34.6,418,90.35));}
 // Coffee in a small cup beside the kettle.
 {const x=74,y=497,z=90;vessel(x,y,z,[[0,0],[4.2,0],[6.6,.7],[7.1,1.2],[6.7,1.25],[4,.7],[0,.7]],M.mug);
  vessel(x,y,z+.7,[[0,0],[2.3,0],[2.6,.5],[3.9,3.4],[4.1,5.6],[3.85,5.65],[3.6,3.6],[2.3,.9],[0,.9]],M.mug);
  add(new T.CircleGeometry(3.72,40).rotateX(-Math.PI/2),M.coffee,V(x,y,z+5));
  add(new T.TorusGeometry(1.55,.34,10,24,Math.PI*1.15).rotateZ(-Math.PI*.57),M.mug,V(x+3.7,y,z+3.9));}
}
}
