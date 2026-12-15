import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {browserFiles} from '../series/backrooms/assets.js';

const host='http://127.0.0.1:4321';
const types={html:'text/html',js:'text/javascript',css:'text/css',md:'text/plain'};
export function prepareUnified(assets){
  function cache(name,file){
    const data=readFileSync(file);
    assets.set(name,{data,gzip:gzipSync(data),type:types[file.pathname.split('.').at(-1)]+'; charset=utf-8'});
  }
  for(const [path,file] of browserFiles()){
    // Relative ../../sdk imports resolve at the origin even on nested pages.
    const route=path.startsWith('/sdk/')?path:'/backrooms'+(path==='/index.html'?'/':path);
    cache(route,file);
  }
  // Preserve both older games without replacing their running authorities.
  for(const path of ['genesis.js','genesis.css']){
    const file=new URL('../client/'+path,import.meta.url);
    cache('/play/'+path,file);
    cache('/'+path,file);
  }
  cache('/level0',new URL('../client/genesis.html',import.meta.url));
  return async(req,reply,allowed,authority)=>{
    const discovery=req.url==='/.well-known/oasis-unified.json';
    const movement=req.url==='/v2/spatial';
    if(!(discovery&&req.method==='GET'||movement&&req.method==='POST'))return reply(404,{error:'ENDPOINT'});
    const options={method:req.method,redirect:'error',signal:AbortSignal.timeout(5000)};
    try{
      if(movement){
        if(req.headers.origin!=='http://'+authority||req.headers['content-type']!=='application/json')
          return reply(403,{error:'ORIGIN'});
        if(!(Number(req.headers['content-length'])<=4096))return reply(413,{error:'BODY_LIMIT'});
        const parts=[];
        for await(const part of req)parts.push(part);
        const body=Buffer.concat(parts);
        let op;
        try{op=JSON.parse(body)?.op;}catch{return reply(400,{error:'JSON'});}
        if(!['enter','step','use','leave'].includes(op))return reply(400,{error:'REQUEST'});
        if(op==='enter'&&!allowed(req.socket.remoteAddress,12))return reply(429,{error:'BUSY'});
        Object.assign(options,{body,headers:{'content-type':'application/json',origin:host}});
      }
      const r=await fetch(host+req.url,options);
      return reply(r.status,await r.json());
    }catch{return reply(503,{error:'WORLD_OFFLINE'});}
  };
}
