// Cheap indoor light for the real-time page: daylight that fades away from the window, darker corners, a warm strip under the wall cabinets.
// It is a painted approximation for this one room. The photo page (foto.js) traces real light instead.
import * as T from 'three';

export function icIsik(M,PARTS){
 // Put the measured parts on a 5 cm grid and blur it: the value says how enclosed a point is.
 const cell=5,nx=58,ny=116,nz=60,filled=new Uint8Array(nx*ny*nz),at=(x,y,z)=>x+nx*(y+ny*z);
 for(const {b} of PARTS){if(!b)continue;
  const a=b.slice(0,3).map(v=>Math.max(0,Math.floor(v/cell))),e=b.slice(3).map((v,i)=>Math.min([nx,ny,nz][i]-1,Math.ceil(v/cell)-1));
  for(let z=a[2];z<=e[2];z++)for(let y=a[1];y<=e[1];y++)for(let x=a[0];x<=e[0];x++)filled[at(x,y,z)]=1;
 }
 let field=Float32Array.from(filled);
 for(let pass=0;pass<2;pass++)for(const [stride,count] of [[1,nx],[nx,ny],[nx*ny,nz]]){
  const next=new Float32Array(field.length);
  for(let i=0;i<field.length;i++){const pos=Math.floor(i/stride)%count;let sum=0;
   for(let k=-3;k<=3;k++)sum+=field[i+(Math.max(0,Math.min(count-1,pos+k))-pos)*stride]*(4-Math.abs(k));
   next[i]=sum/16}
  field=next;
 }
 const cover=new T.Data3DTexture(Uint8Array.from(field,v=>Math.round(255*v)),nx,ny,nz);
 cover.format=T.RedFormat;cover.minFilter=cover.magFilter=T.LinearFilter;cover.needsUpdate=true;
 const inside={value:0}; // 1 = standing in the room, 0 = looking at the model from outside
 for(const m of Object.values(M))if(m.isMeshStandardMaterial&&m!==M.pane)m.onBeforeCompile=shader=>{
  shader.uniforms.uCover={value:cover};shader.uniforms.uInside=inside;
  shader.vertexShader='varying vec3 vRoom;\n'+shader.vertexShader.replace('#include <worldpos_vertex>','#include <worldpos_vertex>\nvRoom=(modelMatrix*vec4(transformed,1.)).xyz;');
  shader.fragmentShader='uniform highp sampler3D uCover; uniform float uInside; varying vec3 vRoom;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
   vec3 roomNormal=inverseTransformDirection(normal,viewMatrix);
   vec3 cm=vRoom+roomNormal*3.5;
   float occ=texture(uCover,vec3(cm.x,-cm.z,cm.y)/vec3(290.,580.,300.)).r;
   vec3 toWindow=vec3(158.,163.,-548.)-vRoom;
   float daylight=45000./(18000.+dot(toWindow,toWindow));
   float cosine=.24+.76*max(dot(normalize(toWindow),roomNormal),0.);
   float open=clamp(1.08-1.04*occ,.39,1.);
   float strip=(1.-smoothstep(47.,83.,vRoom.x))*exp(-abs(vRoom.y-144.)/22.)*smoothstep(95.,107.,-vRoom.z)*(1.-smoothstep(472.,481.,-vRoom.z));
   strip*=1.-smoothstep(294.,303.,-vRoom.z)*(1.-smoothstep(358.,365.,-vRoom.z));
   // A mirrored ray sees the sky only through the window; everywhere else a wall or a cabinet is in the way.
   vec3 bounce=inverseTransformDirection(reflect(-geometryViewDir,normal),viewMatrix);
   float reach=(-546.-vRoom.z)/min(bounce.z,-.001);
   vec3 hit=vRoom+bounce*reach;
   float soft=12.+reach*.35*roughnessFactor;
   float seesSky=step(bounce.z,-.001)*smoothstep(-soft,soft,69.-abs(hit.x-159.5))*smoothstep(-soft,soft,54.-abs(hit.y-165.));
   outgoingLight-=uInside*(1.-metalnessFactor)*.86*(1.-seesSky)*reflectedLight.indirectSpecular;
   outgoingLight*=mix(vec3(1.),vec3(.56,.54,.50)*open+vec3(.55,.50,.42)*daylight*cosine+strip*vec3(.65,.43,.22),uInside);
   outgoingLight+=uInside*diffuseColor.rgb*(1.-metalnessFactor)*vec3(.48,.42,.355)*(.65+.35*open);
   #include <opaque_fragment>`);
 };
 return inside;
}
