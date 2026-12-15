import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {launch} from '../series/backrooms/server.js';
import {replica} from '../sdk/unified.js';
const godot=process.env.GODOT??(process.platform==='win32'?'target/godot/Godot_v4.5.1-stable_win64_console.exe':'godot');
const app=await launch(0,{backend:'rust'});
const stream=replica();
async function exchange(op,params){
  const r=await fetch(app.url+'/v2/spatial',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(stream.command(op,params))});
  if(!r.ok)throw Error((await r.json()).error);
  return stream.apply(await r.json());
}
async function run(file,args,flag){
  const child=spawn(file,args,{windowsHide:true,stdio:['ignore','pipe','inherit']});
  let log='';
  child.stdout.on('data',chunk=>log+=chunk);
  const timer=setTimeout(()=>child.kill(),20000);
  try{
    const [code]=await once(child,'close');
    assert.equal(code,0);
    assert.ok(log.includes(flag),log);
  }finally{clearTimeout(timer);}
}
try{
  const {session}=await exchange('enter',{level:4});
  let complete=false,seq=0;
  const players=Promise.all([
    run(godot,['--headless','--path','engine/native','--','--server='+app.url,'--level=4','--unified','--verify'],'OASIS_UNIFIED_GODOT_OK'),
    run('dotnet',['target/unified-probe/UnityProbe.dll',app.url,'--unified'],'OASIS_UNIFIED_CSHARP_OK')
  ]).finally(()=>complete=true);
  const air=new Set(),low=new Set();
  let peak=0;
  await Promise.all([players,(async()=>{
    while(!complete){
      const {peers}=await exchange('step',{session,seq:++seq,actions:{x:0,z:0,yaw:0}});
      peak=Math.max(peak,peers.length);
      for(const p of peers){
        if(p.motion?.air)air.add(p.id);
        if(p.motion?.low>.4)low.add(p.id);
      }
      await sleep(15);
    }
  })()]);
  assert.equal(air.size,2);assert.equal(low.size,1);
  assert.equal(peak,2);
  await exchange('leave',{session});
  console.log('PASS: Godot and Unity C# probe shared a live ECS room. JS observed two airborne peers and one crouch.');
}finally{await app.close();}
