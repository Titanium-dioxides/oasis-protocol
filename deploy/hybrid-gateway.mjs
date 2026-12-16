// SPDX-License-Identifier: MIT
import {readFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';

const host='http://127.0.0.1:4336';
export function prepareHybrid(assets){
  for(const [name,path] of Object.entries({
    '':'examples/native-worlds/index.html','view.js':'examples/native-worlds/view.js',
    'motion.js':'sdk/motion.js','spatial.js':'client/spatial.js',
    'three.module.js':'node_modules/three/build/three.module.js',
    'three.core.js':'node_modules/three/build/three.core.js',
    'THIRD-PARTY.txt':'examples/native-worlds/THIRD-PARTY.txt'
  })){
    const data=readFileSync(new URL('../'+path,import.meta.url));
    const type=!name?'text/html':name.endsWith('.js')?'text/javascript':'text/plain';
    assets.set('/hybrid/'+name,{data,gzip:gzipSync(data),type:type+'; charset=utf-8'});
  }
  return async(req,reply,allowed,authority)=>{
    const discovery=req.url==='/hybrid/.well-known/oasis-unified.json'&&req.method==='GET';
    if(!discovery&&!(req.url==='/hybrid/v2/spatial'&&req.method==='POST'))return reply(404,{error:'ENDPOINT'});
    const options={method:req.method,redirect:'error',signal:AbortSignal.timeout(5000)};
    try{
      if(!discovery){
        // Unity standalone omits Origin. Browser requests must be same-origin JSON.
        if((req.headers.origin!==undefined&&req.headers.origin!=='http://'+authority)
          ||req.headers['content-type']!=='application/json')return reply(403,{error:'ORIGIN'});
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
      const response=await fetch(host+(discovery?'/.well-known/oasis-unified.json':'/v2/spatial'),options);
      const result=await response.json();
      if(discovery&&response.ok)result.endpoint='/hybrid/v2/spatial';
      return reply(response.status,result);
    }catch{return reply(503,{error:'WORLD_OFFLINE'});}
  };
}
