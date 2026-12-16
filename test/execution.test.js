import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {VERSION,validate,negotiate,partition,fixedClock} from '../sdk/execution.js';
import {resolve} from '../sdk/composition.js';
import program from '../examples/works/program.json' with {type:'json'};
import doc from '../examples/works/sail.execution.json' with {type:'json'};
import {create,tick} from '../examples/works/engine.js';
import {choose,device,host,neutral,snapshot,simulation} from '../examples/works/sail.js';
import {studio} from '../examples/works/server.mjs';

const work=program.find(w=>w.id==='sail');
const caps={device,server:host,online:true,allowRemote:true,rttMs:50};
const serverChoice=choose({...caps,request:'server'});
const code=code=>e=>e.code===code;

test('auto selection respects privacy, host policy, adapters and measured RTT',()=>{
  assert.equal(choose({device}).profile.id,'local');
  assert.equal(choose(caps).profile.id,'local');
  assert.equal(choose({...caps,device:device.filter(x=>!x.includes('physics'))}).profile.id,'server');
  assert.equal(choose({...caps,requireServer:true}).profile.id,'server');
  for(const bad of [{allowRemote:false},{rttMs:251},{rttMs:undefined},{online:false},{server:[]},{device:[]}]){
    assert.throws(()=>choose({...caps,...bad,request:'server'}),code('NO_EXECUTION_PROFILE'));
  }
  assert.throws(()=>choose({device,requireServer:true}),code('NO_EXECUTION_PROFILE'));
  assert.throws(()=>choose({...caps,request:'cloud'}),code('UNKNOWN_PROFILE'));
  assert.throws(()=>validate({...doc,authority:'server'}),code('AUTHORITY_CONFLICT'));
  assert.throws(()=>validate({...doc,profiles:[doc.profiles[0],doc.profiles[0]]}),code('INVALID_PROFILE'));
  assert.throws(()=>validate({...doc,script:'run'}),code('INVALID_EXECUTION'));
  assert.throws(()=>validate({...doc,profiles:[{...doc.profiles[0],delivery:'stream'}]}),code('INVALID_DELIVERY'));
});

test('stream and world-model profiles need explicit device and provider adapters',()=>{
  const stream={id:'video',simulation:'server',render:'server',delivery:'stream',device:['decode'],server:['gpu']};
  const model={id:'generated',simulation:'server',render:'device',delivery:'observation',device:['view'],server:['world-model']};
  const jobs={id:'ai',simulation:'device',render:'device',delivery:'jobs',device:['game'],server:['inference']};
  for(const p of [stream,model,jobs]){
    const config={...doc,profiles:[p]};
    assert.throws(()=>negotiate(config,caps),code('NO_EXECUTION_PROFILE'));
    assert.equal(negotiate(config,{...caps,device:p.device,server:p.server}).profile.id,p.id);
  }
});

test('60 Hz clock clamps stalls and ignores regressing timestamps',()=>{
  let steps=0;
  const clock=fixedClock(10,dt=>{assert.equal(dt,1/60);steps++;});
  clock.until(60);clock.until(35);clock.until(110);assert.equal(steps,6);
  clock.until(999999);assert.equal(steps,21);
  assert.throws(()=>clock.until(NaN),code('INVALID_CLOCK'));
});

test('server and client mount disjoint groups and bridge a read-only beacon',async()=>{
  const plan=resolve(work.manifest);
  assert.throws(()=>partition(plan,serverChoice),code('UNBOUND_DEPENDENCY'));
  const split=partition(plan,serverChoice,['beacon/pose.transform']);
  assert.deepEqual(split.imports,['beacon/pose.transform']);
  assert.deepEqual([split.device.length,split.server.length],[4,14]);
  const client=await create(work,{selection:serverChoice,node:'device'});
  const server=await create(work,{selection:serverChoice,node:'server'});
  assert.throws(()=>client.call('action.move',1,0,0,false));
  assert.throws(()=>server.call('render.light'));
  assert.equal(client.call('render.light').x,878);
  assert.equal(client.used.size,1);
  tick(server,1/60,null,[1,0]);
  assert.ok(server.boat.x>client.boat.x);
  assert.ok([...server.used].every(k=>split.locations.get(k)==='server'));
  await server.close();await client.close();
});

async function service(t){
  let now=0;
  const server=studio(()=>now).listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const url='http://127.0.0.1:'+server.address().port+'/execution';
  async function post(body,status=200){
    const res=await fetch(url,{method:'POST',body:JSON.stringify({version:VERSION,...body})});
    const data=await res.json();
    assert.equal(res.status,status,JSON.stringify(data));
    return data;
  }
  const open=(extra={},status)=>post({op:'open',world:'sail',profile:'server',device,rttMs:50,...extra},status);
  return {url,open,post,time:()=>now,step:ms=>now+=ms};
}

test('HTTP host enforces monotonic inputs, session isolation, expiry and no client state injection',async t=>{
  const {open,post,step,url}=await service(t);
  assert.deepEqual((await (await fetch(url)).json()).server,host);
  await open({profile:'local'},400);await open({device:[]},409);
  await open({rttMs:251},409);
  await open({version:'other'},400);
  const a=await open(),b=await open();
  const cmd={op:'input',session:a.session,seq:1,input:{...neutral(),axis:[1,0]}};
  for(const change of [{dt:99},{lights:[true,true,true]},{target:{x:9999,y:50}},{axis:[2,0]},{boost:1}]){
    await post({...cmd,input:{...cmd.input,...change}},400);
  }
  await post({...cmd,done:true},400);
  await post({...cmd,seq:2},409);
  const first=await post(cmd);
  step(100);
  assert.deepEqual(await post(cmd),first);
  await post({...cmd,input:neutral()},409);
  const next=await post({...cmd,seq:2});
  assert.equal(next.steps,6);assert.ok(next.state.boat.x>86);
  const idle=await post({...cmd,session:b.session,input:neutral()});
  assert.equal(idle.state.boat.x,86);
  await post({op:'leave',session:a.session});
  await post(cmd,410);
  step(30001);await post({...cmd,session:b.session,seq:2},410);
});

test('identical inputs over HTTP and locally match every snapshot through reef, lamps and harbor',async t=>{
  const {open,post,time,step}=await service(t);
  const {session}=await open();
  const local=await create(work,{selection:choose({device})});
  t.after(()=>local.close());
  const advance=simulation(local,tick,time());
  let seq=0;
  const activated=new Set();
  async function compare(input){
    const steps=advance(time(),input);
    const reply=await post({op:'input',session,seq:++seq,input});
    assert.equal(reply.steps,steps);
    assert.deepEqual(reply.state,snapshot(local),'sample '+seq);
    for(const address of reply.activated)activated.add(address);
    step(100);
  }
  for(const [x,y] of [[155,262],[276,262],[160,262],[191,151],[169,383],[416,411],[415,203],[620,192],[664,125],[850,130],[878,393]]){
    for(let i=0;i<33&&!local.done;i++)await compare({...neutral(),target:{x,y},boost:i<5});
  }
  assert.ok(local.collisions>0);
  assert.equal(local.phase,'delivered');assert.ok(local.done);
  assert.deepEqual(local.lights,[true,true,true]);
  assert.equal(activated.size,14);
  t.diagnostic(seq+' snapshots, '+local.collisions+' reef contact(s), 14 server components triggered');
});
