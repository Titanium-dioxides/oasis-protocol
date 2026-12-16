import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import program from './program.json' with {type:'json'};
import {resolve} from '../../sdk/composition.js';
import {sailHost} from './execution-host.mjs';

const capacity=resolve(program.find(w=>w.id==='radio').manifest).order.find(r=>r.key==='net.room').params.capacity;
const assets=new Map(['index.html','app.js','style.css','engine.js','program.json','music.js','paint.js',
  'sail.js','sail.execution.json','../../sdk/execution.js',
  '../../sdk/composition.js','../../sdk/component-catalog.json'].map(path=>['/'+path.replace('../../',''),new URL(path,import.meta.url)]));
const types={html:'text/html',js:'text/javascript',css:'text/css',json:'application/json'};

export function studio(now=()=>performance.now()){
  const rooms=new Map();
  const execution=sailHost(program.find(w=>w.id==='sail'),now);
  function sweep(){
    execution.sweep();
    for(const [id,room] of rooms){
      room.forEach((peer,i)=>{if(peer&&now()-peer.last>=6500)room[i]=null;});
      if(!room.some(Boolean))rooms.delete(id);
    }
  }
  const server=createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    const json=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj));};
    try{
      const path=req.url.split('?')[0];
      if(req.method==='GET'&&(path==='/'||assets.has(path))){
        const name=path==='/'?'/index.html':path;
        const data=await readFile(assets.get(name));
        res.setHeader('Content-Type',types[name.split('.').at(-1)]+'; charset=utf-8');
        return res.end(data);
      }
      if(path==='/execution'&&req.method==='GET')return json(200,execution.offer);
      if(req.method!=='POST'||!['/signal','/execution'].includes(path))return json(404,{});
      if(req.headers.origin&&req.headers.origin!=='http://'+req.headers.host)return json(403,{});
      let data='';
      for await(const buf of req){data+=buf;if(data.length>512)return json(413,{});}
      const body=JSON.parse(data);
      if(path==='/execution')return await execution.handle(body,json);
      const {code,id,dial,leave}=body;
      if(typeof code!=='string'||!/^[a-f0-9]{6}$/.test(code)||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id)||
          !Number.isInteger(dial)||dial<1||dial>9)return json(400,{});
      sweep();
      const room=rooms.get(code)??Array(capacity).fill(null);
      let seat=room.findIndex(p=>p?.id===id);
      if(leave){if(seat>=0)room[seat]=null;sweep();return json(200,{});}
      if(seat<0)seat=room.indexOf(null);
      if(seat<0)return json(409,{full:true});
      room[seat]={id,dial,last:now()};rooms.set(code,room);
      const goal=[3,7];
      return json(200,{seat,capacity,peers:room.filter(Boolean).length,hint:goal[1-seat],won:room.every((p,i)=>p?.dial===goal[i])});
    }catch{return json(400,{});}
  });
  const timer=setInterval(sweep,6500);
  timer.unref();server.on('close',()=>{clearInterval(timer);execution.close();});
  return server;
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const server=studio();
  server.listen(Number(process.env.PORT||4226),'127.0.0.1',()=>console.log('OASIS 作品集  http://127.0.0.1:'+server.address().port+'/'));
}
