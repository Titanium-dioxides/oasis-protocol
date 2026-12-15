import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spatialRuntime} from '../src/spatial.js';
import {protocol,layout,walk,doorway,span} from '../client/spatial.js';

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
  function pair(){
    const a=enter(),b=enter();
    go(a,0,-1,14);
    // Move b three full spans towards a's frontier, keeping a active.
    for(let i=0;i<8;i++){go(b,0,-1,10);send(a);}
    go(b,0,-1,3);send(a);
    return {a,b};
  }
  return {s,enter,send,go,pair,tick:ms=>{t+=ms;s.sweep();}};
}

test('local seed replay, wall collision and one-sided physical exit',()=>{
  const map=layout(0,248);
  assert.deepEqual(layout(0,248),map);
  assert.notDeepEqual(layout(0,249),map);
  const p={x:-6,z:0};
  for(let i=0;i<12;i++)walk(map,p,0,-1,.35);
  assert(p.z> -6);
  assert.equal(doorway(map,p).id,'concourse');
  assert.equal(doorway(map,{x:-6,z:-6.6}),undefined);
});
test('thousands of metres on each axis with no door, no reset and bounded local frames',()=>{
  for(const [x,z] of [[0,-1],[1,0],[0,1],[-1,0]]){
    const {send,enter,tick}=fixture(0),p=enter();
    const frame=p.view.frame;
    let crossings=0;
    send(p,x,z);
    for(let i=0;i<4800;i++){
      const prev=p.view;
      tick(250);
      const v=send(p,x,z);
      assert.equal(v.frame,frame);
      assert.equal(v.tiles.length,9);
      assert(Math.abs(v.self.x)<=12&&Math.abs(v.self.z)<=12);
      if(v.seed!==prev.seed){
        assert.equal(v.seed,prev.tiles[4+x+3*z]);
        assert.equal(v.tiles.filter(k=>prev.tiles.includes(k)).length,6);
        crossings++;
      }
    }
    assert.equal(crossings,210);
    assert(Math.abs(crossings*span+x*p.view.self.x+z*p.view.self.z-5040)<1e-6);
  }
});
test('nearby backtracking preserves geometry while distant rooms are regenerated',()=>{
  const {enter,go}=fixture(0),p=enter();
  const origin=p.view.seed;
  go(p,0,-1,15);go(p,0,1,15);
  assert.equal(p.view.seed,origin);
  go(p,0,-1,60);assert(!p.view.tiles.includes(origin));
  go(p,0,1,60);assert.notEqual(p.view.seed,origin);
});
test('frame-scoped input and no remote use',()=>{
  const {s,enter,send}=fixture(),p=enter();
  const {frame}=p.view;
  assert.throws(()=>send(p,0,0,'use','concourse'),/TOO_FAR/);
  assert.throws(()=>send(p,2),/SPATIAL_INPUT/);
  send(p,0,0,'assist');
  const stale=s.handle({version:protocol,session:p.id,seq:100,frame,op:'assist',x:0,z:0,yaw:0});
  assert.deepEqual(stale,p.view);
});
test('encounter stitches future geometry without moving either visitor, then splits',()=>{
  const {s,pair,send,go,tick}=fixture(),{a,b}=pair();
  assert.equal(s.stats().shared,1);
  assert.equal(a.view.seed,b.view.seed);
  assert.deepEqual(a.view.tiles,b.view.tiles);
  assert.equal(a.view.peers.length,1);
  assert(!JSON.stringify(a.view).includes(b.id));
  for(let i=0;i<11;i++){go(b,0,-1,10);send(a);}
  assert.equal(s.stats().separations,1);
  assert.equal(a.view.peers.length,0);
  for(let i=0;i<11;i++){go(b,0,1,10);send(a);}
  assert.equal(s.stats().encounters,1);
  assert.equal(a.view.peers.length,0);
  tick(30000);
  assert.equal(s.stats().active,0);
  assert.throws(()=>send(a),/SPACE_EXPIRED/);
});
test('paired explorers share newly generated regions in both directions',()=>{
  const {s,pair,send,go}=fixture(),{a,b}=pair();
  for(let i=0;i<20;i++){
    go(a,0,-1,8);go(b,0,-1,8);send(a);
    assert.equal(a.view.peers.length,1);
    assert(a.view.tiles.includes(b.view.seed));
  }
  send(a,0,0,'assist');send(b);
  assert.equal(b.view.peers.length,0);
  send(b,0,0,'assist');send(a);
  assert.equal(a.view.peers.length,1);
  assert.notEqual(a.view.self.x,b.view.self.x);
  assert.deepEqual(s.stats().counts,[0,2,0]);
  s.handle({version:protocol,op:'leave',session:b.id});
  assert.deepEqual(send(a).peers,[]);
});
test('zero probability leaves both windows private',()=>{
  const {s,pair}=fixture(0);pair();
  assert.equal(s.stats().encounters,0);
});
test('finite rooms require reaching a physical doorway and enforce capacity',()=>{
  const {enter,go,send}=fixture();
  const a=enter(1);
  go(a,0,-1,22);go(a,1,0,6);
  assert.equal(send(a,0,0,'use','studio').href,'/creator/');
  go(a,-1,0,12);send(a,0,0,'use','empty');
  assert.equal(a.view.level,0);
  go(a,-1,0,6);go(a,0,-1,5);send(a,0,0,'use','concourse');
  assert.equal(a.view.level,1);
  for(let i=1;i<32;i++)enter(1);
  assert.throws(()=>enter(1),/SPACE_FULL/);
});
