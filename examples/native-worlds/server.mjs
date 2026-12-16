import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {serveUnified} from '../../sdk/unified-host.js';
import {nativeSeries} from '../../sdk/native-world.js';
import routes from './routes.json' with {type:'json'};
const assets=new Map([['/','index.html'],['/view.js','view.js'],['/three.module.js','../../node_modules/three/build/three.module.js'],
  ['/motion.js','../../sdk/motion.js'],['/spatial.js','../../client/spatial.js'],
  ['/three.core.js','../../node_modules/three/build/three.core.js']]);
export function load(dir='target/native-worlds'){
  return nativeSeries(routes.map(r=>JSON.parse(readFileSync(join(dir,r.engine+'.json'),'utf8'))),routes);
}
export async function host({dir,series=load(dir),backend='auto',...opts}={}){
  return serveUnified({backend,series,...opts,fallback(req,res,json){
    if(req.method!=='GET')throw Error('ENDPOINT');
    const path=req.url.split('?')[0];
    if(path==='/native/registry')return json({format:'oasis-native-registry/0.1.0',worlds:series.registry});
    if(!assets.has(path))throw Error('ENDPOINT');
    res.writeHead(200,{'content-type':(path==='/'?'text/html':'text/javascript')+'; charset=utf-8','cache-control':'no-store'});
    res.end(readFileSync(new URL(assets.get(path),import.meta.url)));
  }});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const server=await host({dir:process.argv[2],backend:process.env.OASIS_NATIVE_BACKEND||'auto',port:Number(process.env.PORT||4336)});
  console.log('OASIS Native Worlds',server.url,server.backend);
  process.once('SIGINT',server.close);
}
