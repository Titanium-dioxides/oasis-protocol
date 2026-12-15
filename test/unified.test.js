import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {certifyUnified} from '../sdk/unified-certify.js';
import {gallery} from '../examples/unified/gallery.mjs';
import {serveUnified} from '../sdk/index.js';
import {launch} from '../series/backrooms/server.js';
import {UNIFIED,replica} from '../sdk/unified.js';
import {gateway,validateCommand} from '../sdk/gateway.js';
import {protocol,walk} from '../client/spatial.js';
import {startMotor} from '../src/ecs-worker.js';
import {spatialRuntime} from '../src/spatial.js';
import * as series from '../series/backrooms/atlas.js';

const rust={skip:!existsSync(new URL('../target/release/oasis-runtime'+(process.platform==='win32'?'.exe':''),import.meta.url))&&process.env.OASIS_BACKEND!=='rust'?'build Rust runtime first':false};
const enter={op:'enter',level:4,version:UNIFIED};
const still={x:0,z:0,yaw:0};
const request=(s,seq,actions=still)=>({op:'step',session:s.session,version:UNIFIED,seq,frame:s.frame,actions});
async function local(t,backend,opts={}){
 const app=await launch(0,{...opts,backend});
 t.after(()=>app.close());
 const send=async(cmd,path='/v2/spatial')=>{
   const res=await fetch(app.url+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(cmd)});
   const data=await res.json();
   if(!res.ok)throw Error(data.error);
   return data;
 };
 return {send,stats:()=>fetch(app.url+'/stats').then(r=>r.json()),discover:()=>fetch(app.url+'/.well-known/oasis-unified.json').then(r=>r.json())};
}
test('strict action envelope rejects client pose, invalid values, and wrong operation fields',()=>{
 const s={session:'a',frame:'f'};
 for(const cmd of [{...enter,version:'old'},{...enter,height:50},{...request(s,1),seq:0},
   request(s,1,{...still,x:NaN}),request(s,1,{...still,vy:9}),request(s,1,{...still,crouch:1}),
   {...request(s,1),op:'use'}])assert.throws(()=>validateCommand(cmd),/INVALID_UNIFIED/);
});
test('plain object authority supports component patches, deletion, lost ack, stale frame and reset',async()=>{
 let x=0,peers=[{id:'p',...still}],frame='a';
 const server=gateway(cmd=>({session:'demo',self:{x,z:0,yaw:0},peers,frame,sceneId:'scene'}));
 const client=replica();
 const initial=client.apply(await server.handle(enter));
 assert.equal(initial.peers.length,1);
 x=1;
 const step=seq=>server.handle(client.command('step',{session:'demo',seq,actions:still}));
 const diff=await step(1);
 assert.equal(diff.base,1);assert.deepEqual(diff.patch,[{id:'self',transform:{...still,x:1}}]);
 assert.equal(client.apply(diff).self.x,1);
 assert.throws(()=>client.apply(diff),/STALE_RESPONSE/);
 peers=[];
 assert.equal(client.apply(await step(2)).peers.length,0);
 const lost=await step(3);
 const full=await step(4);assert.equal(full.base,0);
 client.apply(full);assert.throws(()=>client.apply(lost),/STALE_RESPONSE/);
 frame='b';assert.equal((await step(5)).base,0);
 client.reset();assert.throws(()=>client.apply(diff),/NEED_FULL_STATE/);
});
for(const backend of ['js','rust'])test('mixed v1 and v2 clients share '+backend+' authority and profile',backend==='rust'?rust:{},async t=>{
 let time=0;
 const {send,stats,discover}=await local(t,backend,{now:()=>time});
 assert.equal((await discover()).version,UNIFIED);
 const first=await send(enter);
 const other=await send({version:protocol,op:'enter',level:4},'/spatial');
 assert.equal(other.peers.length,1);
 const step=(seq,actions)=>send(request(first,seq,{...still,...actions}));
 await step(1,{jump:true});
 time+=180;
 const second=await step(2,{});
 assert.ok(second.self.motion.air&&second.self.motion.y>.3);
 const observed=await send({version:protocol,op:'step',frame:other.frame,session:other.session,seq:1,...still},'/spatial');
 assert.equal(observed.peers[0].motion.y,second.self.motion.y);
 assert.deepEqual((await step(2,{crouch:true})).self,second.self);
 const wrong=await send({...request(first,3),frame:'wrong'});
 assert.equal(wrong.seq,2);
 await send({version:UNIFIED,op:'leave',session:first.session});
 const walkOnly=await send({...enter,level:7});
 await send(request(walkOnly,1,{...still,jump:true,sprint:true,crouch:true,z:-1}));
 time+=180;
 const response=await send(request(walkOnly,2));
 assert.equal(response.self.motion.low,0);assert.equal(response.self.motion.y,0);
 assert.ok(response.self.motion.speed<=4.2);
 if(backend==='rust')assert.equal((await stats()).runtime.backend,'rust-bevy');
});
for(const backend of ['js','rust'])test('ordinary gallery script transfers with different action sets on '+backend,backend==='rust'?rust:{},async t=>{
 let now=0,seq=0;
 const app=await serveUnified({backend,series:gallery,now:()=>now});
 t.after(()=>app.close());
 const client=replica(),trace=[];
 async function send(op,params){
   const request=client.command(op,params);
   const res=await fetch(app.url+'/v2/spatial',{method:'POST',headers:{'content-type':'application/json'},
     body:JSON.stringify(request)});
   const data=await res.json();
   assert.ok(res.ok,data.error);
   trace.push({request,response:data});
   return client.apply(data);
 }
 const lobby=await send('enter',{level:0});
 const {session}=lobby;
 assert.ok(!lobby.settings.capabilities.includes('action.jump'));
 let state=lobby;
 for(let i=0;i<28&&!state.near;i++){
   now+=150;
   state=await send('step',{session,seq:++seq,actions:{...still,z:-1,jump:true}});
   assert.equal(state.self.motion.air,false);
 }
 assert.equal(state.near,'garden');
 const garden=await send('use',{session,seq:++seq,actions:still,door:state.near});
 assert.equal(garden.base,0);assert.notEqual(garden.frame,lobby.frame);
 assert.ok(garden.settings.capabilities.includes('action.jump'));
 assert.ok((await send('step',{session,seq:++seq,actions:{...still,jump:true}})).self.motion.air);
 await send('leave',{session});
 const report=certifyUnified(trace);
 assert.equal(report.ok,true,JSON.stringify(report));
 assert.equal(report.transfers,1);assert.ok(report.patches);
 trace[2].request.ack=100;
 assert.equal(certifyUnified(trace).error,'ACK');
 trace[1].response.self=still;
 assert.equal(certifyUnified(trace).index,1);
});
test('each public entry produces a conformant v2 trace without incremental acknowledgements',async t=>{
 const {discover,send}=await local(t,'js');
 const {worlds}=await discover();
 assert.ok(worlds.length>=11);
 for(const {level} of worlds){
   const trace=[];
   async function next(request){
     const response=await send(request);
     trace.push({request,response});
     return response;
   }
   const first=await next({...enter,level});
   await next({...request(first,1),known:first.sceneId});
   await next({version:UNIFIED,op:'leave',session:first.session});
   const result=certifyUnified(trace);
   assert.ok(result.ok,level+' '+JSON.stringify(result));
 }
});
test('leaving during scheduling cannot recreate an expired actor',async()=>{
 let installs=0;
 const authority={step(){installs++;},remove(){}};
 const sim=spatialRuntime({series,authority});
 const {session,frame}=sim.handle({version:protocol,op:'enter',level:4});
 const operation=sim.handle({version:protocol,op:'step',session,frame,seq:1,...still});
 sim.handle({version:protocol,op:'leave',session});
 await assert.rejects(operation,/SPACE_EXPIRED/);
 assert.equal(installs,0);
});
test('native motor matches client prediction for barriers, air, swim and crouch',rust,async t=>{
 const motor=await startMotor({backend:'rust'});t.after(()=>motor.close());
 for(const [id,level,x,z] of [['beam',4,-2.1,3.4],['ledge',4,2.1,3.4],['pool',11,0,2],['hall',0,0,3]]){
   const map=series.layout(level,0),p={x,z},body=series.motor.create();
   const capabilities=series.levels[level].settings.capabilities;
   for(let j=0;j<90;j++){
     const input={x:0,z:j<24||j>=42?-1:0,yaw:0,jump:j===10||j===38,crouch:j>10&&j<23&&id==='beam',sprint:j>60,dive:j>20};
     const dt=1/30;
     series.motor.simulate(body,p,map,dt,walk);series.motor.drive(body,map,0,input.z,0,input);
     const actual=await motor.step({frame:id,x,z,dt,input,capabilities,map:j===0?map:null});
     for(const [k,v] of Object.entries({...p,...series.motor.pose(body)})){
       assert.ok(Math.abs(actual[k]-v)<1e-7,id+' '+k+' step '+j+' '+actual[k]+' / '+v);
     }
     if(level===11)assert.equal(actual.depth,input.dive?5:0);
   }
   motor.remove(id);
 }
});
test('native worker batches simultaneous steps, drops expired actors and rebases coordinates',rust,async t=>{
 let time=0;
 const authority=await startMotor({backend:'rust'});t.after(()=>authority.close());
 const sim=spatialRuntime({series,authority,now:()=>time,rate:0});
 const players=Array.from({length:12},()=>sim.handle({op:'enter',version:protocol,level:10}));
 const move=(p,seq)=>sim.handle({version:protocol,session:p.session,frame:p.frame,seq,op:'step',x:0,z:-1,yaw:0,motion:{}});
 const jobs=players.map(p=>move(p,1));
 assert.throws(()=>move(players[0],2),/SPACE_BUSY/);
 await Promise.all(jobs);
 assert.equal(authority.stats().entities,12);assert.equal(authority.stats().batches,1);
 let last;
 for(let j=2;j<48;j++){
   time+=150;last=await move(players[0],j);
   assert.ok(Math.abs(last.self.z)<=12);
 }
 assert.notEqual(last.seed,players[0].seed);
 assert.ok(last.self.motion.speed>4);
 time+=31000;sim.sweep();
 assert.equal(sim.stats().active,0);
 const anew=sim.handle({op:'enter',version:protocol,level:4});
 await move(anew,1);
 assert.equal(authority.stats().entities,1);
});
