import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {DatabaseSync} from 'node:sqlite';
import {createServer} from 'node:http';
import {atlasIdentity,openAtlas,connector} from '../atlas/core.js';
import {startAtlas} from '../atlas/server.js';
import {identity} from '../src/federation.js';
import {atlasHost} from '../src/atlas-host.js';
import {launch,install} from '../sdk/index.js';
import {intent} from '../atlas/tools.js';

function temp(t){
  const path=mkdtempSync(join(tmpdir(),'atlas-test-'));
  return path;
}
async function setup(t){
  const dir=temp(t),folder=join(dir,'game');
  const key=atlasIdentity(dir);
  await install('layers/starport',folder);
  const start=()=>launch(folder,0,undefined,undefined,'engine/demo',key.publicKey);
  let game=await start();
  const connect=(...args)=>connector(game.url,key)(...args);
  const open=()=>openAtlas({dir,connect,interval:0});
  let core=open();
  t.after(async()=>{await core.close();await game.close();rmSync(dir,{recursive:true,force:true});});
  await core.scan();
  const player=run=>{
    const api=async(op,params={})=>{
      const r=await fetch(game.url+'/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({run,op,...params})});
      const reply=await r.json();if(!r.ok)throw Error(reply.error);
      return reply;
    };
    const prepare=async exit=>{
      const {visit,at,world:from}=await api('view');
      return api('portal',{phase:'prepare',exit,at,visit,from,capabilities:['webgl2','wasm']});
    };
    const commit=({offer})=>api('portal',{phase:'commit',offer});
    return {prepare,commit,view:()=>api('view'),cross:async exit=>commit(await prepare(exit))};
  };
  return {core,game,player,connect,reload:async()=>{await core.close();core=open();return core;},
    stop:()=>game.close(),restart:async()=>{await game.close();game=await start();}};
}
test('ATLAS discovers six worlds, projects dependencies, routes, remembers and audits',async t=>{
  const {core,reload}=await setup(t);
  assert.equal(core.report().worlds.filter(w=>w.online).length,6);
  assert.equal(core.report().edges.length,10);
  assert.match((await core.ask('从雾港站怎么去星帆台')).message,/雾港站 → 云汀站.*\n云汀站 → 星帆台/);
  assert.match((await core.ask('云汀站离线会影响哪些世界')).message,/回声井.*星帆台/);
  await core.ask('记住 极昼花园的例行维护在周五');
  assert.match((await core.ask('值班简报')).message,/宿主响应.*次/);
  const fresh=await reload();
  assert(fresh.report().stale);
  assert.match((await fresh.ask('极昼花园的笔记')).message,/周五/);
  assert(fresh.search({kind:'audit'}).length>=3);
});
test('ATLAS admission requires approval, invalidates old offers, preserves returns and survives restart',async t=>{
  const {core,player,restart,connect}=await setup(t);
  const a=player('a'.repeat(32)),b=player('b'.repeat(32));
  await a.cross('aurora-sunrise');
  const old=await b.prepare('aurora-grove');
  assert.throws(()=>core.plan('pause','fogharbor'));
  const {plan}=await core.ask('暂停极昼花园入场');
  const rival=core.plan('pause','aurora');
  assert.equal((await b.view()).portals.length,4);
  await core.decide(plan.id,true);
  await assert.rejects(core.decide(plan.id,true));
  await assert.rejects(core.decide(rival.id,true));
  assert.equal((await b.view()).portals.length,2);
  await assert.rejects(b.commit(old),/NO_EXIT/);
  await a.cross('ferry');
  assert.equal((await a.view()).entrance,'dock');
  await restart();
  assert.equal((await b.view()).portals.length,2);
  await core.scan();
  assert((await connect('receipt',{id:plan.id})).untilMs>0);
  const cancelled=core.plan('resume','aurora');
  await core.decide(cancelled.id,false);
  await assert.rejects(core.decide(cancelled.id,true));
  await core.decide(core.plan('resume','aurora').id,true);
  await assert.rejects(b.commit(old),/STALE_OFFER/);
  await b.cross('aurora-grove');
  assert.equal((await b.view()).world,'aurora');
});
test('ATLAS distinguishes peer outage, central outage and confirmed recovery',async t=>{
  const {core,game,restart,stop}=await setup(t);
  await core.ask('记住 星潮殿需要复查值班记录');
  const peer=game.children[game.descriptors.findIndex(p=>p.node==='tidehall')];
  const exited=once(peer,'exit');peer.disconnect();await exited;
  assert.equal((await core.scan()).incidents.length,0);
  const advice=await core.ask('检查星潮殿状态');
  assert.match(advice.message,/值班记录/);
  assert.equal(core.report().incidents[0].world,'tidehall');
  await stop();await core.scan();const lost=await core.scan();
  assert(lost.stale);
  assert.equal(lost.worlds.length,6);
  assert.equal(lost.incidents.length,2);
  assert.throws(()=>core.plan('pause','tidehall'));
  await restart();await core.scan();await core.scan();
  assert.equal(core.report().incidents.length,0);
  assert.equal(core.search({kind:'event',world:'tidehall'}).length,2);
});
test('ATLAS approval timeout, lost receipt reconciliation and background expiry',async t=>{
  const dir=temp(t),db=new DatabaseSync(':memory:'),keys=identity();
  let time=Date.now();
  const host=atlasHost({peers:[]},db,[],[],keys.publicKey,()=>time);
  const call=(op,params)=>host.handle(keys.pack({op,kind:'atlas/1',to:'fogharbor',expires:time+10000,...params}));
  const core=openAtlas({dir,interval:0,now:()=>time,connect:async(op,params)=>{
    const result=await call(op,params);if(op==='pause')throw Error('simulated loss');return result;
  }});
  t.after(async()=>{await core.close();db.close();rmSync(dir,{recursive:true,force:true});});
  await core.scan();
  const first=core.plan('pause','tidehall');
  time+=91000;
  await assert.rejects(core.decide(first.id,true));
  const second=core.plan('pause','tidehall');
  await assert.rejects(core.decide(second.id,true),/回执/);
  assert(host.policy('tidehall').until>0);
  await core.scan();
  assert(core.search({kind:'audit'}).some(x=>x.message.includes('已执行')));
  time+=900001;
  assert.equal(host.policy('tidehall').until,0);
  await core.scan();
  assert(core.search({kind:'event'}).some(x=>x.message.includes('恢复入场')));
});
test('ATLAS is isolated from game API and requires local console origin',async t=>{
  const dir=temp(t),game=await launch(join(dir,'game'),0,undefined,undefined,undefined,atlasIdentity(dir).publicKey);
  const app=await startAtlas({port:0,game:game.url,dir,interval:0});
  t.after(async()=>{await app.close();await game.close();rmSync(dir,{recursive:true,force:true});});
  const send=(url,op,origin)=>fetch(url+'/api',{method:'POST',headers:{origin,'content-type':'application/json'},body:JSON.stringify({op,run:'a'.repeat(32)})});
  assert.equal((await send(game.url,'plan',game.url)).status,409);
  assert.equal((await send(app.url,'plan',game.url)).status,403);
  assert.equal((await send(app.url,'status',app.url)).status,200);
  assert.equal((await send(app.url,'exec',app.url)).status,400);
  await assert.rejects(connector(game.url,identity())('snapshot'));
});
test('model adapter may classify read tools only and fails over locally',async t=>{
  let output='routes';
  const llm=createServer((req,res)=>{req.resume();res.end(JSON.stringify({tool:output,choices:[{message:{content:JSON.stringify({tool:'brief'})}}]}));});
  await new Promise(done=>llm.listen(0,'127.0.0.1',done));
  t.after(()=>llm.close());
  const url='http://127.0.0.1:'+llm.address().port;
  assert.equal((await intent('给我指路',[],url)).tool,'routes');
  assert.equal((await intent('生成汇总',[],{url,model:'local'})).tool,'brief');
  output='pause';
  assert.equal((await intent('全面巡检',[],url)).tool,'health');
});
