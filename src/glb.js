// Exports the whole kitchen as one GLB file, so that Blender can light it (blender/mutfak_render.py).
// The material names matter: the Blender script finds "wall", "sink", "steel" ... by name.
import * as T from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {groups,M,PARTS} from './sahne.js';

const info=document.getElementById('bilgi'),save=document.getElementById('indir');
const names=new Map(Object.entries(M).map(([name,m])=>[m,name]));
const out=new T.Scene();let triangles=0;
for(const {mesh,material} of groups){
 if(material===M.view||material===M.pane)continue; // Blender looks at the real sky, without glass in between
 material.name=names.get(material)||'x_'+material.color.getHexString();
 out.add(mesh);triangles+=mesh.geometry.attributes.position.count/3;
}
info.textContent='Dosya hazırlanıyor, yarım dakika sürebilir…';
const data=await new GLTFExporter().parseAsync(out,{binary:true,maxTextureSize:2048});
const url=URL.createObjectURL(new Blob([data],{type:'model/gltf-binary'}));
save.href=url;save.hidden=false;
info.textContent=`Hazır: ${PARTS.length} parça ve eşyalar, ${Math.round(triangles/1000)} bin üçgen, ${Math.round(data.byteLength/1e6)} MB. İndirip blender klasörüne koy.`;
document.body.dataset.bitti=data.byteLength; // tells tests that the file is ready
