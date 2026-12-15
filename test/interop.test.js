import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {interop} from '../sdk/index.js';
import {spatialRuntime} from '../src/spatial.js';
import {protocol} from '../client/spatial.js';
import {json} from '../sdk/package.js';

const {validate,negotiate,convert,intent,projector,describeGodot}=interop;
const fixture=name=>json('examples/interop/'+name+'.json');
const cli=(...args)=>spawnSync(process.execPath,['sdk/engine-cli.js',...args],{encoding:'utf8',windowsHide:true});

test('discovery rejects conflicting identities, route errors, unsupported versions and revision skew',()=>{
  for(const mutate of [
    w=>w.format='v2',w=>w.clients[1].id=w.clients[0].id,
    w=>w.clients[1].revision='f'.repeat(64),w=>w.exits[0].entrance='unknown',
    w=>w.clients[0].requires=[],w=>w.clients[0].command='invalid',
    w=>w.needs[0]=[],w=>w.clients[0].basis='unknown'
  ]){
    const w=fixture('world');mutate(w);assert.throws(()=>validate(w));
  }
});
test('touch falls back, gamepad selects Unity, denied builds and optional features stay disabled',()=>{
  const w=fixture('world'),d=fixture('device');
  const r=negotiate(w,d,'empty');
  assert.equal(r.client,'web');
  assert(r.enabled.includes('input.touch'));
  assert(!r.enabled.includes('pose.head'));
  assert.equal(r.rejected.length,2);
  d.capabilities.push('input.gamepad');
  assert.equal(negotiate(w,d,'empty').engine,'unity');
  d.approved=[];
  assert.equal(negotiate(w,d,'empty').reason,'NO_COMPATIBLE_CLIENT');
  assert.throws(()=>negotiate(w,d,'baths'),/UNKNOWN_ENTRANCE/);
  d.profiles=['oasis-portals/1.3.0'];
  assert.throws(()=>negotiate(w,d,'empty'),/UNSUPPORTED_PROFILE/);
});
test('engine identifier is extensible and headless actions need explicit semantic capability',()=>{
  const w=fixture('world'),d=fixture('device');
  w.clients[4].engine='my-engine';
  d.approved=[w.clients[4].build];
  d.capabilities.push('delivery.headless','runtime.agent','input.agent');
  assert(!negotiate(w,d,'empty').ok);
  d.capabilities.push('output.semantic');
  assert.equal(negotiate(w,d,'empty').engine,'my-engine');
});
test('Godot PCK descriptor remains a portal profile and requires explicit destinations',()=>{
  const manifest=json('engine/demo/manifest.json');
  assert.throws(()=>describeGodot(manifest,'oasis',{}),/UNMAPPED/);
  const w=describeGodot(manifest,'oasis',{fogharbor:'oasis/fogharbor'});
  assert.deepEqual(w,fixture('aurora'));
  const d=fixture('device');
  d.profiles.push(w.profile);d.approved=[manifest.sha256];
  assert(!negotiate(w,d,'sunrise').ok);
  d.capabilities.push('runtime.wasm');
  assert.equal(negotiate(w,d,'sunrise').engine,'godot');
});
for(const c of fixture('vectors').cases)test('axes, motion and continuous origin shift in '+c.engine,()=>{
  const {source,motion}=fixture('vectors');
  assert.deepEqual(convert(c.basis,source),c.position);
  assert.deepEqual(convert(c.basis,c.position,{inverse:true}),source);
  assert.deepEqual(convert(c.basis,motion,{direction:true}),c.forward);
  assert.deepEqual(intent(c.basis,c.forward,c.forward),{x:0,z:-1,yaw:0});
  const left=convert(c.basis,[-1,0,0],{direction:true});
  assert.equal(intent(c.basis,left,left).yaw,Math.PI/2);
  const project=projector(c.basis);
  const [a,b]=fixture('frames');
  const first=project(a),second=project(b);
  assert.equal(first.load.length,9);
  assert.equal(first.load[0].bounded,false);
  assert.equal(second.reset,false);
  assert.deepEqual(second.shift,c.shift);
  assert.deepEqual(second.unload,[7,8,9]);
  assert.deepEqual(second.load.map(x=>x.key),[10,11,12]);
  assert.equal(project(a),null);
});
test('projection rejects corrupt windows, invalid headings and non-finite transforms',()=>{
  const [a,b]=fixture('frames');
  const project=projector('y-up-neg-z-m');
  project(a);
  [b.tiles[0],b.tiles[3]]=[b.tiles[3],b.tiles[0]];
  assert.throws(()=>project(b),/INCONSISTENT/);
  assert.throws(()=>project({...a,seq:5,tiles:Array(9).fill(5)}),/TILES/);
  assert.throws(()=>intent('y-up-neg-z-m',[0,0,0],[0,1,0]),/HORIZONTAL/);
  assert.throws(()=>convert('z-up-pos-x-cm',[NaN,0,0]),/VECTOR/);
  assert.throws(()=>projector('wrong'),/BASIS/);
});
test('a real frame transition resets once and strips host session data',()=>{
  const s=spatialRuntime();
  const spawn=s.handle({op:'enter',version:protocol,level:0});
  const project=projector('z-up-pos-x-cm');
  const enter=project(spawn);
  assert(!JSON.stringify(enter).includes(spawn.session));
  const shifted=s.handle({op:'assist',seq:1,x:0,z:0,yaw:0,version:protocol,frame:spawn.frame,session:spawn.session});
  const next=project(shifted);
  assert(next.reset&&next.load[0].bounded);
  assert.deepEqual(next.load[0].size,[2600,2600,900]);
  assert.deepEqual(next.self.position,[-900,0,0]);
  assert.equal(next.load[0].doors.length,3);
  assert.equal(project(shifted),null);
});
test('CLI projects fixtures, reports validation failures and selects a supported client',()=>{
  const out=cli('project','examples/interop/frames.json','--basis','z-up-pos-x-cm');
  assert.equal(out.status,0,out.stderr);
  assert.deepEqual(JSON.parse(out.stdout)[1].shift,[-2400,0,0]);
  assert.equal(cli('validate-adapter','examples/interop/frames.json').status,1);
  const result=cli('negotiate','examples/interop/world.json','--device','examples/interop/device.json','--entrance','empty');
  assert.equal(result.status,0,result.stderr);
  assert.equal(JSON.parse(result.stdout).client,'web');
});
