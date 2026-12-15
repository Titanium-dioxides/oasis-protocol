import {browserFiles} from './assets.js';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {serveUnified} from '../../sdk/unified-host.js';
import * as series from './atlas.js';

export async function launch(port=0,options={}){
  const paths=browserFiles();
  return serveUnified({backend:process.env.OASIS_BACKEND??'auto',...options,port,series,fallback(req,res){
    if(req.method!=='GET')throw Error('ENDPOINT');
    const url=new URL(req.url,'http://localhost');
    const file=paths.get(url.pathname==='/'?'/index.html':url.pathname);
    if(!file)throw Error('ENDPOINT');
    const type=({html:'text/html',css:'text/css',js:'text/javascript',md:'text/plain'})[file.pathname.split('.').at(-1)];
    const bytes=readFileSync(file);
    res.writeHead(200,{'content-type':type+'; charset=utf-8','cache-control':'no-cache',
      'content-security-policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
      'referrer-policy':'no-referrer'});
    res.end(bytes);
  }});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const app=await launch(Number(process.env.BACKROOMS_PORT??4320));
  console.log('OASIS / Backrooms 00–10   '+app.url+'   '+app.backend);
  process.once('SIGTERM',app.close);process.once('SIGINT',app.close);
}
