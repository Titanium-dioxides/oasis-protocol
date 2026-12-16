import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv/dist/2020.js';
import responseSchema from '../schema/unified-response.schema.json' with {type:'json'};
import mapSchema from '../schema/native-map.schema.json' with {type:'json'};
import {nativeSeries,terrain} from '../sdk/native-world.js';
import {serveUnified} from '../sdk/unified-host.js';
import {UNIFIED} from '../sdk/unified.js';
import {walk} from '../client/spatial.js';
import routes from '../examples/native-worlds/routes.json' with {type:'json'};
const validReply=new Ajv().compile(responseSchema);
const validMap=new Ajv().compile(mapSchema);
const inputs=()=>['unity','unreal'].map(engine=>({
  engine,format:'oasis-native-map/0.1.0',sha256:'a'.repeat(64),anchor:{x:0,y:0,z:0},scene:'example',
  floors:[{x:0,z:0,w:12,d:16},{x:7,z:2,w:2,d:4}],
  blocks:[{x:2,z:0,w:1,d:2,h:3,base:0,type:'box'}]
}));
const load=()=>nativeSeries(inputs(),structuredClone(routes));

test('world import rejects invalid bounds, duplicate worlds and blocked routes',()=>{
  assert.throws(()=>nativeSeries(inputs(),[routes[0],routes[0]]),/DUPLICATE_WORLD/);
  const bad=inputs();
  assert.ok(bad.every(validMap));
  bad[1].blocks[0].h=NaN;
  assert.throws(()=>nativeSeries(bad,routes),/INVALID_GEOMETRY/);
  const blocked=inputs();
  blocked[0].blocks[0].x=0;
  assert.throws(()=>nativeSeries(blocked,routes),/BLOCKED_SPAWN/);
  const wrong=structuredClone(routes);
  wrong[0].event.trigger='someone';
  assert.throws(()=>nativeSeries(inputs(),wrong),/INVALID_STORY/);
  const changed=inputs();
  changed[0].floors[1].d=5;
  assert.notEqual(nativeSeries(changed,routes).layout(0).revision,load().layout(0).revision);
});
test('collision preserves a hole beside an offset deck, a clear seam and a box',()=>{
  const map=terrain(inputs()[0]);
  function east(x,z){
    const p={x,z};
    for(let i=0;i<30;i++)walk(map,p,1,0,.1,b=>b.base+b.h>0);
    return p.x;
  }
  assert.ok(east(0,0)<1.19);
  assert.ok(east(0,-3)<5.69);
  assert.ok(east(0,2)>7.55);
});
for(const backend of ['js','rust'])test('authoritative '+backend+' accepts only nearby interactions and shares an idempotent event across deltas',
 {skip:backend==='rust'&&!process.env.OASIS_RUNTIME_BIN},async t=>{
  let now=0;
  const server=await serveUnified({series:load(),backend,now:()=>now});
  t.after(()=>server.close());
  async function post(data,status=200){
    const r=await fetch(server.url+'/v2/spatial',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:UNIFIED,...data})});
    const s=await r.json();assert.equal(r.status,status,s.error);
    if(status===200)assert.ok(validReply(s),JSON.stringify(validReply.errors));
    return s;
  }
  const a=await post({op:'enter',level:0}),b=await post({op:'enter',level:0});
  let seq=0;
  const send=(p,door='',z=0,status,extra={})=>post({op:door?'use':'step',...(door?{door}:{}),
    session:p.session,frame:p.frame,known:p.sceneId,seq:++seq,actions:{x:0,z,yaw:0},...extra},status);
  assert.equal((await send(a,'crypt',0,409)).error,'TOO_FAR');
  let player=a;
  for(let i=0;i<15&&player.near!=='crypt';i++){
    now+=100;player=await send(a,'',-1);
  }
  assert.equal(player.near,'crypt');
  assert.equal((await send(a,'crypt')).level,0);
  assert.equal((await send(a,'ora',0,409)).error,'TOO_FAR');
  await send(b,'ora');
  const again=await send(b,'ora');
  assert.equal(again.native.revision,1);
  const delta=await send(a,'',0,200,{ack:player.revision+1});
  assert.ok(delta.native.open);
  assert.equal(delta.native.event,'blue-light');
  assert.ok(delta.base>0);
  const next=await send(a,'crypt');
  assert.equal(next.level,1);
  assert.notEqual(next.frame,a.frame);
  assert.equal(next.native.open,false);
  assert.equal((await send(a,'ora')).native.revision,0);
  await post({op:'leave',session:b.session});
  await post({op:'leave',session:a.session});
});
