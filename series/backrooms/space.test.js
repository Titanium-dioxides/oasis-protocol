import {profile,resolve,mandatory,normalize,catalog,validate} from '../../sdk/settings.js';
import schema from '../../schema/settings.schema.json' with {type:'json'};
import gallery from '../../examples/interop/settings.json' with {type:'json'};
import Ajv from 'ajv/dist/2020.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {spatialRuntime} from '../../src/spatial.js';
import {ENGINE_VIEW as sdk} from '../../src/engine-view.js';
import {protocol as version} from '../../client/spatial.js';
import * as series from './atlas.js';
import {body,simulate,drive,cameraMotion} from './motion.js';
import {walk} from '../../client/spatial.js';

function lab(){
 let time=100;
 const server=spatialRuntime({series,rate:1,random:()=>0,now:()=>time,ttl:600000});
 function enter(level){
   let state=server.handle({version,sdk,op:'enter',level}),seq=0;
   const {session}=state;
   function move(x=0,z=0,extra={}){
     time+=150;
     state=server.handle({session,version,sdk,op:'step',known:state.sceneId,seq:++seq,
       x,z,yaw:0,frame:state.frame,...extra});return state;
   }
   function to(axis,n){
     let tries=0;
     while(Math.abs(state.self[axis]-n)>.08&&tries++<60){
       const v=Math.max(-1,Math.min(1,(n-state.self[axis])/.63));
       move(axis==='x'?v:0,axis==='z'?v:0);move();
     }
     assert.ok(tries<60,'path blocked in '+state.level+' at '+JSON.stringify(state.self));
   }
   return {get state(){return state;},move,to};
 }
 return {server,enter};
}
test('every numbered level is directly accessible with a distinct in-world transition',()=>{
 const {enter}=lab(),p=enter(0),sequence=[];
 for(let count=0;count<12;count++){
   const {level,seed}=p.state;
   sequence.push(level);
   const door=series.layout(level,seed).doors[0];
   assert.throws(()=>p.move(0,0,{op:'use',door:door.id}),/TOO_FAR/);
   p.to('z',door.z+1.12);p.to('x',door.x);
   assert.equal(p.state.near,door.id);
   if(level===11){
     assert.throws(()=>p.move(0,0,{op:'use',door:door.id}),/DIVE_REQUIRED/);
     assert.equal(p.move(0,0,{dive:true}).self.depth,5);
   }
   assert.equal(p.move(0,0,{op:'use',door:door.id}).level,door.to);
 }
 assert.deepEqual(sequence,[0,1,2,3,4,5,6,7,11,8,9,10]);
 assert.equal(p.state.level,0);
});
test('all streaming windows retain six common tiles through each boundary, without a global pose',()=>{
 for(const level of [1,2,5,6,8,9,10]){
   const p=lab().enter(level);let changed=0;
   // The warehouse door is solid. Pass just to the side.
   if(level===1)p.to('x',1.91);
   for(let j=0;j<480;j++){
     const old=p.state.tiles;
     const v=p.move(0,-1);
     assert.ok(Math.abs(v.self.z)<=12);
     if(v.seed===old[4])continue;
     assert.equal(v.regions.length,9);
     assert.equal(v.tiles.filter(k=>old.includes(k)).length,6);
     changed++;
   }
   assert.ok(changed>=12,'level '+level+' advanced '+changed);
 }
});
test('long backtracking in Level 2 preserves topology while changing space drops distant history',()=>{
 for(const level of [2,10]){
   const p=lab().enter(level),original=p.state.tiles;
   for(const dir of [-1,1]){
     for(let i=0;i<200;i++)p.move(0,dir);
     p.move();
   }
   if(level===2)assert.deepEqual(p.state.tiles,original);
   else assert.notDeepEqual(p.state.tiles,original);
 }
});
test('finite maps share peers, enforce walls, and never create a rolling window',()=>{
 for(const level of [3,4,7]){
   const {enter}=lab(),a=enter(level),b=enter(level);
   assert.equal(a.state.sceneId,b.state.sceneId);
   assert.equal(b.state.peers.length,1);
   for(let i=0;i<100;i++)a.move(0,1);
   assert.ok(a.state.self.z<series.layout(level).depth);
   assert.equal(a.state.tiles,undefined);
   assert.equal(b.move().peers[0].z,a.state.self.z);
 }
});
test('Level 0 streams in both lateral directions and regenerates discarded rooms',()=>{
 const p=lab().enter(0),original=p.state.tiles;
 p.to('z',9.2);
 for(const dx of [1,-1]){
   let edges=0;
   for(let j=0;j<660;j++){
     const old=p.state.tiles;
     const next=p.move(dx,0);
     assert.ok(Math.abs(next.self.x)<=12);
     if(next.seed!==old[4]){
       assert.equal(next.tiles.filter(key=>old.includes(key)).length,6);
       edges++;
     }
   }
   assert.ok(edges>=16);
   p.move();
 }
 assert.ok(Math.abs(p.state.self.x)<.01);
 assert.ok(!p.state.tiles.some(key=>original.includes(key)));
});
test('Level 0 stays solitary and separate from all other streams',()=>{
 const {enter,server}=lab(),a=enter(0),b=enter(0),c=enter(10);
 for(let i=0;i<100;i++){
   a.move(0,-1);b.move(0,-1);c.move(0,-1);
   assert.equal(a.state.peers.length+b.state.peers.length+c.state.peers.length,0);
 }
 assert.equal(server.stats().encounters,0);
 assert.throws(()=>enter(11),/SPATIAL_INPUT/);
});
test('a probabilistic encounter shares local geometry, then separates without an address',()=>{
 const {enter,server}=lab(),a=enter(10),b=enter(10);
 for(let i=0;i<27;i++)b.move(0,-1);
 b.move();
 for(let i=0;i<169&&!a.state.peers.length;i++){a.move(0,-1);if(i%9===0)b.move();}
 assert.equal(a.state.peers.length,1);
 assert.ok(a.state.tiles.some(id=>b.state.tiles.includes(id)));
 for(let i=0;i<240;i++)a.move(0,-1);
 assert.equal(a.state.peers.length,0);
 assert.equal(server.stats().separations,1);
});

test('speed is bounded, sprint is directional, and releasing the stick brakes smoothly',()=>{
 const b=body(),map=series.layout(2),p={x:0,z:5};
 drive(b,map,0,-1,0,{sprint:true});
 simulate(b,p,map,.055,walk);
 assert.ok(b.pace>0&&b.pace<3);
 simulate(b,p,map,.28,walk);
 assert.equal(b.pace,6.55);
 drive(b,map,0,0,0);
 simulate(b,p,map,.04,walk);
 assert.ok(b.pace>0&&b.pace<6.55);
 simulate(b,p,map,.25,walk);
 assert.equal(b.pace,0);
 drive(b,map,1,1,0,{sprint:true});
 assert.ok(Math.abs(Math.hypot(b.targetX,b.targetZ)-4.2)<1e-6);
 drive(b,map,0,-1,0,{sprint:true,crouch:true,jump:true});
 assert.equal(b.targetZ,-1.85);assert.equal(b.vy,0);
});
test('camera motion can be disabled and feet stop when blocked',()=>{
 const p={x:0,z:-4.67},map=series.layout(7),b=body(),gait=cameraMotion();
 drive(b,map,0,-1,0,{sprint:true});
 for(let i=0;i<120;i++){
   const step=simulate(b,p,map,1/60,walk);
   const v=gait(b,step,0,1/60,false,0);
   assert.equal(Math.abs(v.y)+Math.abs(v.side)+Math.abs(v.roll)+Math.abs(v.tilt)+Math.abs(v.fov),0);
   assert.equal(v.sound,false);
 }
 assert.ok(p.z>=-4.68);assert.equal(b.pace,0);
});
test('two visitors see the same crouch, sprint, jump and landing without accepting supplied heights',()=>{
 const {enter}=lab(),a=enter(4),other=enter(4);
 a.move(0,0,{motion:{crouch:true,y:90,speed:1000}});
 a.move(0,0,{motion:{crouch:true}});
 let m=other.move().peers[0].motion;
 assert.ok(m.low>.8);assert.equal(m.y,0);assert.equal(m.speed,0);
 a.move(0,-1,{motion:{sprint:true}});
 a.move(0,-1,{motion:{sprint:true,jump:true}});
 a.move(0,-1,{motion:{sprint:true}});
 m=other.move().peers[0].motion;
 assert.ok(m.y>.3&&m.y<.5&&m.speed>6);
 a.move();a.move();
 assert.equal(other.move().peers[0].motion.y,0);
});
test('swimming has slower acceleration and no land jump or crouch',()=>{
 const b=body(),p={x:0,z:0},water=series.layout(11);
 drive(b,water,0,-1,0,{jump:true,crouch:true});
 simulate(b,p,water,.1,walk);
 assert.ok(b.pace<1.3);assert.equal(b.low,0);assert.equal(b.y,0);
});

test('mandatory settings survive empty worlds, optional components require both ends',()=>{
 const check=new Ajv().compile(schema);
 for(const entry of [gallery,...series.levels.map(s=>s.settings)]){
   assert.ok(check(entry));assert.equal(validate(entry),entry);
 }
 const base=profile('demo/blank',[]);
 const bare=resolve(base,{supported:['action.jump']});
 assert.deepEqual(bare.fields.map(f=>f.id),mandatory);
 assert.ok(!bare.actions.includes('action.jump'));
 assert.throws(()=>resolve(base,{supported:[],fields:['angle']}),/MISSING_CORE_SETTING/);
 const custom=profile('demo/pool',['action.dive','action.crouch','plugin.unknown']);
 const result=resolve(custom,{supported:['action.dive'],inputs:['touch']});
 assert.ok(result.actions.includes('action.dive')&&!result.actions.includes('action.crouch'));
 assert.ok(result.fields.some(f=>f.id==='waterRoll'));
 assert.ok(result.fields.every(f=>!f.id.includes('Hold')&&f.tab!=='gamepad'&&f.tab!=='mouse'));
 for(const patch of [{capabilities:['action.jump','action.jump']},{world:'bad'},{format:'other'},{volume:0}]){
   assert.equal(check({...base,...patch}),false);
   assert.throws(()=>validate({...base,...patch}),/INVALID_SETTINGS/);
 }
 assert.equal(normalize(catalog.find(f=>f.id==='mouse'),900),300);
 assert.equal(normalize(catalog.find(f=>f.id==='mouseY'),'true'),false);
});
test('walk-only entry refuses undeclared movement components, including direct client input',()=>{
 const {enter}=lab(),a=enter(7),b=enter(7);
 assert.ok(!a.state.settings.capabilities.includes('action.jump'));
 const extra={motion:{jump:true,crouch:true,sprint:true,y:10,vy:30},dive:true};
 for(let i=0;i<4;i++){
   const s=a.move(0,-1,extra),m=s.self.motion;
   assert.equal(s.settings,undefined);
   assert.equal(m.y,0);assert.equal(m.vy,0);assert.equal(m.low,0);assert.ok(m.speed<=4.2);
   assert.equal(m.air,false);assert.equal(s.self.depth,undefined);
 }
 assert.ok(a.state.self.z<3);
 assert.equal(b.move().peers[0].motion.y,0);
 const frame=a.move(0,0,{known:''});
 assert.equal(frame.settings.world,'backrooms/br-7');
});
test('each optional land component can be independently disabled by the world author',()=>{
 for(const action of ['jump','crouch','sprint']){
   const levels=series.levels.map(l=>({...l,settings:profile('demo/'+l.id,['action.move','action.'+action])}));
   let t=1;
   const s=spatialRuntime({series:{...series,levels},now:()=>t});
   const {session,frame}=s.handle({version,sdk,op:'enter',level:4});
   const cmd={version,sdk,session,frame,op:'step',x:0,z:-1,yaw:0,motion:{jump:true,crouch:true,sprint:true}};
   s.handle({...cmd,seq:1});t+=220;
   const m=s.handle({...cmd,seq:2}).self.motion;
   assert.equal(m.air,action==='jump');
   assert.equal(m.low>.8,action==='crouch');
   assert.equal(m.speed>5,action==='sprint');
 }
});
test('headroom, forced low posture, jump, raised landing, second jump and walk-off',()=>{
 const map=series.layout(4),p={x:-2.1,z:3.1},b=body();
 function tick(n,z,cmd={}){
   for(let i=0;i<n;i++){
     drive(b,map,0,z,0,cmd);simulate(b,p,map,1/60,walk);
   }
 }
 tick(24,-1);
 assert.ok(p.z>=2.56);
 tick(22,-1,{crouch:true});
 assert.ok(b.covered&&p.z<2.45);
 tick(14,0,{jump:true});
 assert.ok(b.low>.95&&b.y===0);
 tick(42,-1);tick(22,0);
 assert.ok(p.z<1&&!b.covered&&b.low<.02);
 Object.assign(p,{x:2.1,z:3.4});
 tick(24,-1);assert.ok(p.z>=2.92);
 tick(1,-1,{jump:true});tick(21,-1);tick(20,0);
 assert.equal(b.y,.34);assert.equal(b.air,false);
 tick(1,0,{jump:true});tick(10,0);
 assert.ok(b.air&&b.y>.6);
 tick(35,-1);tick(20,0);
 assert.equal(b.y,0);assert.equal(b.air,false);
});
