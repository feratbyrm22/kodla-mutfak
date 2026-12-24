// Small local web server without dependencies. Browsers refuse to load modules from file://, so the page needs one.
// Usage: node sunucu.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=path.dirname(fileURLToPath(import.meta.url));
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8',
 '.md':'text/plain; charset=utf-8','.txt':'text/plain; charset=utf-8','.jpg':'image/jpeg','.png':'image/png','.wasm':'application/wasm'};
const server=http.createServer((req,res)=>{
 const stop=code=>{res.writeHead(code,{'Content-Type':'text/plain; charset=utf-8'});res.end(String(code))};
 let name;try{name=decodeURIComponent(new URL(req.url,'http://localhost').pathname)}catch{return stop(400)}
 const file=path.join(root,name.endsWith('/')?name+'index.html':name);
 if(!file.startsWith(root+path.sep)||path.relative(root,file).split(path.sep).some(p=>p.startsWith('.')))return stop(403); // stay in this folder, no hidden files
 fs.stat(file,(err,s)=>{
  if(err||!s.isFile())return stop(404);
  res.writeHead(200,{'Content-Type':types[path.extname(file).toLowerCase()]||'application/octet-stream','Content-Length':s.size,'Cache-Control':'no-cache'});
  if(req.method==='HEAD')return res.end();
  fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
 });
});
let port=Number(process.argv[2])||8000;const last=port+20;
server.on('error',e=>{
 if(e.code==='EADDRINUSE'&&port<last)return server.listen(++port,'127.0.0.1');
 console.error('Sunucu açılamadı:',e.message);process.exit(1);
});
server.on('listening',()=>console.log(`Mutfak hazır: http://localhost:${port}/\nKapatmak için Ctrl+C`));
server.listen(port,'127.0.0.1'); // this computer only
