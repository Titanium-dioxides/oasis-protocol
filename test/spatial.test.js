import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spatialRuntime} from '../src/spatial.js';
import {protocol,layout,walk,doorway} from '../client/spatial.js';

function fixture(rate=1){
  let t=0;
  const s=spatialRuntime({rate,now:()=>t,random:()=>.1});
  const enter=(level=0)=>{
    const view=s.handle({version:protocol,op:'enter',level});
    return {id:view.session,seq:0,view};
  };
  function send(p,x=0,z=0,op='step',door){
    return p.view=s.handle({version:protocol,op,session:p.id,seq:++p.seq,frame:p.view.frame,x,z,yaw:0,door});
  }
  function go(p,x,z,count){
    send(p,x,z);
    for(let i=0;i<count;i++){t+=250;send(p,x,z);}
    return send(p);
  }
  function next(p){go(p,0,-1,18);return send(p,0,0,'use','next');}
  function pair(){
    const a=enter(),b=enter();
    assert.notEqual(a.view.seed,b.view.seed);
    next(b);next(a);go(a,0,-1,4);
    // b waited behind the entrance until a reached the next room.
    send(a);go(b,0,-1,15);send(a);send(b,0,0,'use','next');send(a);
    return {a,b};
  }
  return {s,enter,send,go,next,pair,tick:ms=>{t+=ms;s.sweep();}};
}

test('local seed replay, collision substeps and door proximity',()=>{
  const map=layout(0,247);
  assert.deepEqual(layout(0,247),map);
  assert.notDeepEqual(layout(0,248),map);
  const p={x:6,z:8.6};
  for(let i=0;i<12;i++)walk(map,p,0,-1,.35);
  assert(p.z>6.8);
  assert.equal(doorway(map,p),undefined);
  assert.equal(doorway(map,{x:0,z:-9}).id,'next');
});
test('frame-scoped input, no remote use, memory expires after one reverse step',()=>{
  const {s,enter,send,go,next}=fixture(0),p=enter();
  const {seed,frame}=p.view;
  assert.throws(()=>send(p,0,0,'use','next'),/TOO_FAR/);
  assert.throws(()=>send(p,2),/SPATIAL_INPUT/);
  next(p);
  assert(p.view.previous);
  const stale=s.handle({version:protocol,session:p.id,seq:100,frame,op:'assist',x:0,z:0,yaw:0});
  assert.deepEqual(stale,p.view);
  go(p,0,-1,18);go(p,1,0,6);
  const back=send(p,0,0,'use','back');
  assert.equal(back.seed,seed);assert.equal(back.previous,false);
  assert.notEqual(back.frame,frame);
});
test('encounter joins local frames, destroys the return path and splits on missed follow',()=>{
  const {s,pair,send,next,tick}=fixture(),{a,b}=pair();
  assert.equal(s.stats().shared,1);
  assert.equal(a.view.seed,b.view.seed);
  assert.equal(a.view.previous,false);
  assert.equal(a.view.peers.length,1);
  assert(!JSON.stringify(a.view).includes(b.id));
  next(a);send(b);
  assert.equal(b.view.peers.length,0);
  tick(12001);
  assert.equal(s.stats().separations,1);
  send(a);send(b);
  assert.notEqual(a.view.seed,b.view.seed);
  assert.equal(b.view.previous,false);
  assert.equal(s.stats().encounters,1);
  tick(30000);
  assert.equal(s.stats().active,0);
  assert.throws(()=>send(a),/SPACE_EXPIRED/);
});
test('separate public instances, follow together and release transient state',()=>{
  const {s,pair,send,next,go}=fixture(),{a,b}=pair();
  // Leave the blind vestibule, cross the threshold within the follow window.
  go(b,-1,0,6);next(a);next(b);send(a);
  assert.equal(s.stats().shared,1);
  assert.equal(a.view.peers.length,1);
  send(a,0,0,'assist');send(b);
  assert.equal(b.view.peers.length,0);
  send(b,0,0,'assist');send(a);
  assert.equal(a.view.peers.length,1);
  assert.notEqual(a.view.self.x,b.view.self.x);
  assert.deepEqual(s.stats().counts,[0,2,0]);
  s.handle({version:protocol,op:'leave',session:b.id});
  assert.deepEqual(send(a).peers,[]);
});
test('zero probability does not pair eligible explorers',()=>{
  const {s,pair}=fixture(0);pair();
  assert.equal(s.stats().encounters,0);
});
test('occlusion timeout leaves no address or repeat match within a session',()=>{
  const {s,pair,send,go,next,tick}=fixture(),{a,b}=pair();
  go(a,0,-1,14);
  for(let i=0;i<10;i++){
    send(a);send(b);tick(10000);
  }
  assert.equal(s.stats().shared,0);
  assert.equal(s.stats().separations,1);
  assert.deepEqual(send(a).peers,[]);
  assert.deepEqual(send(b).peers,[]);
  go(b,-1,0,6);next(b);next(a);go(a,0,-1,4);
  go(b,0,-1,15);send(a);send(b,0,0,'use','next');
  assert.equal(s.stats().encounters,1);
});
test('finite rooms require reaching a physical doorway and enforce capacity',()=>{
  const {enter,go,send}=fixture();
  const a=enter(1);
  go(a,0,-1,22);go(a,1,0,6);
  assert.equal(send(a,0,0,'use','studio').href,'/creator/');
  go(a,-1,0,12);send(a,0,0,'use','empty');
  assert.equal(a.view.level,0);
  go(a,0,-1,18);go(a,-1,0,6);send(a,0,0,'use','concourse');
  assert.equal(a.view.level,1);
  for(let i=1;i<32;i++)enter(1);
  assert.throws(()=>enter(1),/SPACE_FULL/);
});
