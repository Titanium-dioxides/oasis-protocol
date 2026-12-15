import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openOperations} from '../atlas/operations.js';
import {identity} from '../src/federation.js';
import {protocol,doorway} from '../client/spatial.js';
import {planRoute} from '../client/explore.js';
import {director} from '../atlas/director.js';
import {launchFleet,startWorld} from '../sdk/world-runtime.js';
import archive from '../examples/runtime/afterglow.json' with {type:'json'};
import court from '../examples/runtime/stillwater.json' with {type:'json'};

const temp=()=>mkdtempSync(join(tmpdir(),'oasis-ops-'));
const enter={version:protocol,op:'enter',engine:'three'};
test('notices expire, drafts cannot overwrite newer work, feedback and counters survive restart',t=>{
  const dir=temp();
  let time=0;
  let db=openOperations(dir,()=>time);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  const post={op:'post',message:'今日庭院开放',minutes:15,revision:0};
  assert.throws(()=>db.command({...post,message:' '}),/BAD_TEXT/);
  assert.throws(()=>db.command({...post,minutes:45}),/BAD_DURATION/);
  db.command(post);
  assert.throws(()=>db.command(post),/STALE_ACTION/);
  const session={instance:{peer:{node:'court-a'}}};
  const feedback={message:'希望更多路标',category:'idea'};
  assert.throws(()=>db.feedback(session,{...feedback,message:'x'.repeat(301)}),/BAD_TEXT/);
  const {ticket}=db.feedback(session,feedback);
  assert.throws(()=>db.feedback(session,feedback),/FEEDBACK_LIMIT/);
  db.count('entries');db.count('crossings');
  db.close();db=openOperations(dir,()=>time);
  assert.equal(db.view().unresolved,1);
  assert.equal(db.bulletin().message,post.message);
  time+=15*60000;
  assert.equal(db.bulletin(),null);
  db.command({...post,revision:db.status('@notice').revision});
  db.command({op:'withdraw',revision:db.status('@notice').revision});
  assert.equal(db.bulletin(),null);
  db.command({op:'resolve',id:ticket});
  assert.throws(()=>db.command({op:'resolve',id:ticket}),/STALE_ACTION/);
  assert.equal(db.view().unresolved,0);
  assert.equal(db.view().actions.length,4);
  time+=3600000;
  const {history}=db.view();
  assert.equal(history.length,24);
  assert.equal(history.at(-2).entries,1);
  assert.equal(history.at(-2).crossings,1);
  assert.equal(history.at(-1).entries,0);
  const next=db.feedback(session,feedback);
  time+=31*86400000;db.sweep();
  assert.deepEqual(db.view().inbox.map(i=>i.id),[next.ticket]);
});

test('a pause drains only new arrivals and preserves the last usable route',async t=>{
  let time=10000;
  const keys=identity(),workers=[],now=()=>time;
  let d;
  t.after(async()=>{await d?.close();await Promise.all(workers.map(w=>w.close()));});
  for(const [node,spec] of [['archive',archive],['court-a',court],['court-b',court]]){
    workers.push(await startWorld({...spec,spawn:{x:0,z:-12,yaw:0}},
      {node,keys:identity(),director:keys.publicKey,now,capacity:4}));
  }
  d=director({keys,peers:workers.map(w=>w.peer),start:archive.world,grants:archive.accept,now});
  const use=(s,op='use')=>d.handle({version:protocol,op,session:s.session,frame:s.frame,seq:s.seq+1,x:0,z:0,yaw:0,door:'cross'});
  const a=await d.handle(enter);
  const first=await use(a);
  assert.equal(first.instance,'court-a');
  await d.scan();
  const pause={op:'pause',node:first.instance,minutes:15,revision:0};
  const view=d.manage(pause);
  assert.equal(view.instances.find(i=>i.node===first.instance).pausedUntil,time+900000);
  assert.throws(()=>d.manage({...pause,node:'court-b'}),/LAST_ROUTE/);
  assert.throws(()=>d.manage({...pause,op:'resume'}),/STALE_ACTION/);
  const kept=await use({...first,session:a.session},'step');
  assert.equal(kept.instance,first.instance);
  const next=await use(await d.handle(enter));
  assert.equal(next.instance,'court-b');
  time+=900000;
  assert.equal(d.report().instances.find(i=>i.node===first.instance).pausedUntil,0);
  assert.equal(d.manage({op:'status'}).ops.history.at(-1).crossings,2);
});

test('player and operator surfaces are separate and tickets never appear on the status feed',async t=>{
  const dir=temp(),app=await launchFleet({dir,opsPort:0});
  t.after(async()=>{await app.close();rmSync(dir,{recursive:true,force:true});});
  const post=(url,path,input,origin=url)=>fetch(url+path,{method:'POST',
    headers:{'content-type':'application/json',origin},body:JSON.stringify(input)});
  const status={op:'status'};
  assert.equal((await post(app.url,'/manage',status)).ok,false);
  assert.equal((await post(app.opsUrl,'/manage',status,app.url)).ok,false);
  assert.equal((await fetch(app.opsUrl+'/runtime')).ok,false);
  const {session}=await (await post(app.url,'/spatial',enter)).json();
  const result=await post(app.url,'/spatial',{session,version:protocol,op:'feedback',category:'movement',message:'测试反馈'});
  assert.ok(result.ok);
  const {ops}=await (await post(app.opsUrl,'/manage',status)).json();
  assert.equal(ops.inbox[0].message,'测试反馈');
  assert.equal(ops.unresolved,1);
  assert.ok(!JSON.stringify(ops).includes(session));
  const report=await (await fetch(app.url+'/runtime')).json();
  assert.ok(!report.ops&&!JSON.stringify(report).includes('测试反馈'));
});

test('walking guidance detours around furniture and returns no path through solid walls',()=>{
  const door={id:'cross',x:0,z:-6};
  const map={level:1,width:6,depth:6,doors:[door],blocks:[{x:0,z:0,w:3,d:2}]};
  const start={x:0,z:4},path=planRoute(map,start,door);
  assert.ok(path.length>1);
  assert.equal(doorway(map,path.at(-1)),door);
  map.blocks[0].w=12;
  assert.deepEqual(planRoute(map,start,door),[]);
});
