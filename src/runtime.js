import { createReadStream, existsSync, statSync } from 'node:fs';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';

const files=new Map(Object.entries({
  'index.html':'text/html; charset=utf-8','frame.js':'text/javascript',
  'project.pck':'application/octet-stream','godot.wasm':'application/wasm','godot.pck':'application/octet-stream','godot.js':'text/javascript',
  'godot.audio.worklet.js':'text/javascript','godot.audio.position.worklet.js':'text/javascript',
  'COPYRIGHT.txt':'text/plain','LICENSE.txt':'text/plain'
}));
export function godotAsset(req,res,project,parentOrigin="'self'"){
  if(!['GET','HEAD'].includes(req.method)||!req.url.startsWith('/godot/'))return false;
  const name=req.url.slice(7);
  if(!files.has(name))return false;
  if(name==='project.pck'&&!project)return false;
  const file=name==='project.pck'?project:fileURLToPath(new URL('../godot/'+(['index.html','frame.js'].includes(name)?'':'web/')+name,import.meta.url));
  if(!existsSync(file)){res.writeHead(404);res.end();return true;}
  const gzip=/\bgzip\b/.test(req.headers['accept-encoding']??'')&&existsSync(file+'.gz');
  const path=gzip?file+'.gz':file;
  if(gzip)res.setHeader('content-encoding','gzip');
  res.writeHead(200,{'content-type':files.get(name),'content-length':statSync(path).size,
    'vary':'Accept-Encoding','cache-control':name==='godot.wasm'?'public, max-age=3600':'no-cache',
    'content-security-policy':"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; frame-ancestors "+parentOrigin+"; base-uri 'none'"});
  if(req.method==='HEAD')res.end();
  else pipeline(createReadStream(path),res,()=>{});
  return true;
}
