import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {identity} from '../src/federation.js';
import {protocol} from '../client/spatial.js';
import {createRoom,localDevice,token} from '../src/runtime-world.js';
import {director} from '../atlas/director.js';
import {startWorld,describeWorld,launchFleet} from '../sdk/world-runtime.js';
import archive from '../examples/runtime/afterglow.json' with {type:'json'};
import court from '../examples/runtime/stillwater.json' with {type:'json'};

const enter={op:'enter',version:protocol,engine:'three'};
async function fixture(t,{copies=2,slots=1,clients=court.clients}={}){
  let time=0;
  const now=()=>time,keys=identity(),workers=[];
  const source={...archive,spawn:{x:0,z:-12,yaw:0}};
  const target={...court,clients,spawn:{x:0,z:-12,yaw:0}};
  const start=async(spec,node,capacity)=>{
    const w=await startWorld(spec,{keys:identity(),director:keys.publicKey,now,node,capacity});
    workers.push(w);
  };
  await start(source,'archive',10);
  for(let i=0;i<copies;i++)await start(target,'court-'+i,slots);
  const d=director({keys,peers:workers.map(w=>w.peer),start:archive.world,grants:archive.accept,now});
  const stopped=new Set();
  t.after(async()=>{
    await d.close();
    await Promise.all(workers.filter((w,i)=>!stopped.has(i)).map(w=>w.close()));
  });
  return {...d,advance:n=>time+=n,async down(i){stopped.add(i);await workers[i].close();}};
}
function action(s,op='use',seq=s.seq+1,extra={}){
  return {version:protocol,session:s.session,frame:s.frame,seq,op,x:0,z:0,yaw:0,door:'cross',...extra};
}

test('runtime validates revisions, admitted assets, anchors, door collisions and compute budgets',()=>{
  const m=describeWorld(archive).manifest;
  assert.notEqual(m.revision,describeWorld({...archive,title:'变更'}).manifest.revision);
  assert.throws(()=>describeWorld({...archive,spawn:{x:8,z:-8,yaw:0}}),/BLOCKED_SPAWN/);
  assert.throws(()=>describeWorld({...archive,doors:[...archive.doors,...archive.doors]}),/BAD_DOOR/);
  assert.throws(()=>describeWorld({...archive,accept:['unscoped']}),/BAD_WORLD/);
  assert.throws(()=>createRoom({...archive,settings:{format:'oasis-settings/0.1.0',world:archive.world,
    capabilities:['action.move','action.activate','action.jump']}}),/UNSUPPORTED_WORLD_SETTINGS/);
  assert.throws(()=>createRoom(archive,{cost:5,budget:4}),/BAD_BUDGET/);
  const r=createRoom(archive,{capacity:40,budget:5,cost:2});
  assert.equal(r.stats().slots,2);
  const join={visit:token(),revision:m.revision,traveller:token(),entrance:'entry',assets:['other/item']};
  assert.throws(()=>r.handle('join',join),/ADMISSION/);
  assert.throws(()=>r.handle('join',{...join,assets:[],revision:'old'}),/VISIT/);
  const first=r.handle('join',{...join,assets:[]});
  assert.equal(r.handle('join',{...join,assets:[]}).frame,first.frame);
  assert.equal(r.stats().active,1);
});

test('world movement, collision, distance, idle lease expiry and window acknowledgement',async t=>{
  let time=0;
  const d=await fixture(t);
  const s=await d.handle(enter);
  const next=await d.handle(action(s,'step',1,{known:s.sceneId}));
  assert(!next.regions&&!next.settings);
  assert.equal(s.settings.world,archive.world);
  const replay=await d.handle(action(s,'step',2,{known:''}));
  assert.deepEqual(replay.settings,s.settings);
  const room=createRoom(archive,{now:()=>time});
  const visit=token(),revision=describeWorld(archive).manifest.revision;
  const start=room.handle('join',{visit,revision,entrance:'entry',traveller:token(),assets:[]});
  assert.equal(start.near,'');
  let state;
  for(let seq=1;seq<=30;seq++){
    time+=250;
    state=room.handle('move',{visit,revision,seq,frame:start.frame,x:0,z:-1,yaw:0});
  }
  assert.equal(state.near,'cross');assert(state.self.z>=-12.68);
  time+=30001;
  assert.equal(room.stats().active,0);
  d.advance(30001);d.sweep();
  await assert.rejects(d.handle(action(s)),/SPACE_EXPIRED/);
});

test('load balancing, full destination keeps source, retry and stale frames are safe',async t=>{
  const d=await fixture(t);
  const users=await Promise.all([1,2,3].map(()=>d.handle(enter)));
  const [a,b]=await Promise.all(users.slice(0,2).map(s=>d.handle(action(s))));
  assert.notEqual(a.instance,b.instance);
  await assert.rejects(d.handle(action(users[2])),/SPACE_FULL/);
  const back=await d.handle(action(users[2],'step',2));
  assert.equal(back.world,archive.world);
  assert.equal(back.traveller,users[2].traveller);
  const stale=await d.handle(action(users[0],'use',2));
  assert.equal(stale.frame,a.frame);
  assert.equal(stale.world,court.world);
  await d.handle(action(users[0],'leave'));
  const retry=await d.handle(action(users[2],'use',3));
  assert.equal(retry.world,court.world);
  await d.scan();
  assert.equal(d.report().instances.reduce((n,x)=>n+x.active,0),2);
});

test('handover uses one-time target-bound claim and server-owned grants across engines',async t=>{
  const d=await fixture(t);
  const s=await d.handle({...enter,assets:['other/item'],traveller:'override'});
  assert.notEqual(s.traveller,'override');
  assert.deepEqual(s.assets,archive.accept);
  await assert.rejects(d.handle(action(s,'use',1,{door:'unknown'})),/TOO_FAR/);
  const ticket=await d.handle(action(s,'handoff',2,{targetEngine:'unreal'}));
  const redeem={op:'redeem',version:protocol,code:ticket.code,engine:'unreal'};
  await assert.rejects(d.handle({...redeem,engine:'godot'}),/HANDOFF_MISMATCH/);
  const result=await Promise.allSettled([d.handle(redeem),d.handle(redeem)]);
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  const target=result.find(r=>r.status==='fulfilled').value;
  assert.equal(target.basis,'z-up-pos-x-cm');
  assert.notEqual(target.session,s.session);
  assert.equal(target.traveller,s.traveller);
  assert.deepEqual(target.assets,court.accept);
  assert.equal(target.seq,0);
  await assert.rejects(d.handle(redeem),/HANDOFF_EXPIRED/);
  await assert.rejects(d.handle(action(s,'step',3)),/SPACE_EXPIRED/);
  assert.equal((await d.handle(action(s,'watch'))).state,'claimed');
  const returned=await d.handle(action(target));
  assert.deepEqual(returned.assets,archive.accept);
  assert.equal(returned.traveller,s.traveller);
  assert.equal(d.report().handovers,1);
  assert(!JSON.stringify(d.report()).includes(s.traveller));
});

test('expired, cancelled and incompatible handovers preserve original visit',async t=>{
  const d=await fixture(t,{clients:['three']});
  const s=await d.handle(enter);
  const make=n=>d.handle(action(s,'handoff',n,{targetEngine:'unity'}));
  const claim=({code})=>d.handle({op:'redeem',engine:'unity',version:protocol,code});
  const one=await make(1);
  await assert.rejects(claim(one),/NO_CLIENT/);
  await d.handle(action(s,'cancel'));
  await assert.rejects(claim(one),/HANDOFF_EXPIRED/);
  const two=await make(2);
  d.advance(20001);
  await assert.rejects(claim(two),/HANDOFF_EXPIRED/);
  const three=await make(3);
  await d.handle(action(s,'step',4,{x:1}));
  await assert.rejects(claim(three),/HANDOFF_EXPIRED/);
  assert.equal((await d.handle(action(s,'step',5))).world,archive.world);
  await assert.rejects(d.handle({...enter,device:{...localDevice('unity'),approved:[]}}),/NO_CLIENT/);
});

test('offline instances removed from dispatch, no fallback into an unrelated world',async t=>{
  const d=await fixture(t);
  await d.down(1);
  const first=await d.handle(enter);
  assert.equal((await d.handle(action(first))).instance,'court-1');
  await d.down(2);
  const second=await d.handle(enter);
  await assert.rejects(d.handle(action(second)),/WORLD_OFFLINE/);
  assert.equal((await d.handle(action(second,'step',2))).world,archive.world);
  await d.scan();
  assert.equal(d.report().instances.filter(p=>p.online).length,1);
});

test('three actual process workers, signed discovery and point-of-entry checks over HTTP',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'oasis-worlds-'));
  const app=await launchFleet({dir});
  t.after(async()=>{await app.close();rmSync(dir,{recursive:true,force:true});});
  assert.equal(new Set(app.workers.map(c=>c.pid)).size,3);
  const send=async body=>(await fetch(app.url+'/spatial',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify(body)})).json();
  const s=await send({...enter,engine:'unity'});
  assert.equal(s.basis,'y-up-pos-z-m');
  assert.equal((await send(action(s))).error,'TOO_FAR');
  assert.equal((await send(action(s,'leave'))).left,true);
  const info=await (await fetch(app.url+'/runtime')).json();
  assert.equal(info.instances.length,3);
  assert.deepEqual(info.instances.map(n=>n.slots),[16,4,6]);
});
