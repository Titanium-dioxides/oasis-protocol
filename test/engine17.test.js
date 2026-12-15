import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {protocol,layout} from '../client/spatial.js';
import {spatialRuntime} from '../src/spatial.js';
import {ENGINE_VIEW as sdk} from '../src/engine-view.js';
import {certify,reference,challenge} from '../sdk/certify.js';

const enter={version:protocol,op:'enter',level:0,sdk};
function client(level=0){
  let time=0,seq=0;
  const runtime=spatialRuntime({now:()=>time,rate:0});
  const first=runtime.handle({...enter,level});
  let last=first;
  const move=(extra={})=>{
    time+=250;
    last=runtime.handle({version:protocol,op:'step',sdk,session:first.session,
      frame:last.frame,seq:++seq,x:0,z:0,yaw:0,known:last.sceneId,...extra});
    return last;
  };
  return {runtime,first,move};
}

test('opt-in preserves legacy responses and rejects unsupported versions before admission',()=>{
  const runtime=spatialRuntime();
  assert.throws(()=>runtime.handle({...enter,sdk:'unknown'}),/ENGINE_VERSION/);
  assert.equal(runtime.stats().active,0);
  const legacy=runtime.handle({...enter,sdk:undefined,level:1});
  assert(!('sdk' in legacy||'regions' in legacy||'sceneId' in legacy));
  const native=runtime.handle({...enter,level:1});
  assert.equal(native.peers.length,1);
  assert(!JSON.stringify(native).includes(legacy.session));
  assert.equal(runtime.handle({...enter,op:'leave',session:native.session}).left,true);
});

test('acknowledgement suppresses geometry, recovery resends exact layouts and moves only the local window',()=>{
  const {first,move}=client();
  assert.equal(first.regions.length,9);
  for(const [i,r] of first.regions.entries()){
    assert.equal(r.key,String(first.tiles[i]));
    assert.deepEqual(r.blocks,layout(0,first.tiles[i]).blocks);
    assert.equal(r.bounded,false);
  }
  assert.equal(move().regions,undefined);
  assert.deepEqual(move({known:'missed'}).regions,first.regions);
  let current;
  for(let i=0;i<20;i++){
    current=move({z:-1});
    if(current.sceneId!==first.sceneId)break;
  }
  assert.equal(current.frame,first.frame);
  assert.notEqual(current.sceneId,first.sceneId);
  const overlap=current.regions.filter(r=>first.tiles.includes(Number(r.key)));
  assert.equal(overlap.length,6);
  for(const r of overlap)assert.equal(r.z-first.regions.find(t=>t.key===r.key).z,24);
  assert.equal(current.session,undefined);
  assert.deepEqual(move({known:first.sceneId}).regions,current.regions);
});

test('real door guards, frame changes, late packets and same-key finite scenes',()=>{
  const {first,move}=client(1);
  assert.throws(()=>move({op:'use',door:'baths'}),/TOO_FAR/);
  let hall;
  for(let i=0;i<25;i++){
    hall=move({z:-1});
    if(hall.near==='baths')break;
  }
  assert.equal(hall.near,'baths');
  const bath=move({op:'use',door:'baths'});
  assert.equal(bath.level,2);
  assert.equal(bath.regions[0].key,first.regions[0].key);
  assert.notEqual(bath.sceneId,first.sceneId);
  assert.notEqual(bath.frame,first.frame);
  assert.deepEqual(bath.regions[0].doors.map(d=>d.id),['concourse']);
  assert.equal(move({frame:first.frame,op:'assist'}).level,2);
  assert.equal(move({op:'assist'}).level,1);
});

test('certification flags scale, replay, frame resets, portal projection and incomplete outputs',()=>{
  for(const basis of ['y-up-neg-z-m','y-up-pos-z-m','z-up-pos-x-cm']){
    const {frames}=challenge(basis);
    assert.equal(frames.length,6);
    assert.equal(frames[0].regions[8].key,'70368744177661');
    assert.equal(frames[4].regions[0].doors.length,3);
    assert.equal(frames[5].regions[0].doors.length,1);
    assert.equal(certify(reference(basis,'math')).ok,true);
    const r=reference(basis);
    assert.equal(certify(r).ok,true);
    r.forward[0]+=1;r.frames[2]={};r.frames[5].reset=false;r.frames[4].doors[0][2][0]=null;
    assert.deepEqual(certify(r).errors,['forward[0]','frames[2]','frames[4].doors[0][2][0]','frames[5].reset']);
    delete r.frames;
    assert(!certify(r).ok);
  }
  assert.throws(()=>challenge('missing'),/BASIS/);
  assert.throws(()=>certify({basis:'y-up-neg-z-m'}),/PROFILE/);
});

test('CLI exposes versioned challenge and returns a nonzero exit on mismatch',t=>{
  const cli=(...args)=>spawnSync(process.execPath,['sdk/engine-cli.js',...args],{encoding:'utf8',windowsHide:true});
  const base=mkdtempSync(join(tmpdir(),'oasis-17-'));
  t.after(()=>rmSync(base,{recursive:true,force:true}));
  const file=join(base,'observation.json');
  assert.equal(cli('--version').stdout.trim(),'1.9.0');
  assert.equal(cli('reference','z-up-pos-x-cm','--out',file).status,0);
  assert.equal(cli('certify',file).status,0);
  const bad=reference('z-up-pos-x-cm','math');
  bad.position[0]=3;
  writeFileSync(file,JSON.stringify(bad));
  const run=cli('certify',file);
  assert.equal(run.status,2);
  assert.deepEqual(JSON.parse(run.stdout).errors,['position[0]']);
});
