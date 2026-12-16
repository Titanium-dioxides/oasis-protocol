import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
const base=new URL(process.argv[2]??'http://127.0.0.1:4297').origin;
const root=base+'/hybrid/';
const get=path=>fetch(root+path,{signal:AbortSignal.timeout(6000)});
const info=await (await get('.well-known/oasis-unified.json')).json();
assert.equal(info.endpoint,'/hybrid/v2/spatial');
assert.deepEqual(info.worlds.map(w=>w.settings.world),['native/ramps','native/crypt']);
for(const path of ['','view.js','spatial.js','motion.js','three.core.js','three.module.js','THIRD-PARTY.txt']){
  const response=await get(path);
  assert.equal(response.status,200,path);
  assert.ok((await response.arrayBuffer()).byteLength>100);
}
const guests=[];
async function post(data,browser){
  const response=await fetch(root+'v2/spatial',{method:'POST',signal:AbortSignal.timeout(5000),
    headers:{'content-type':'application/json',...(browser?{origin:base}:{})},
    body:JSON.stringify({version:info.version,...data})});
  const state=await response.json();
  assert.equal(response.status,200,state.error);
  return state;
}
async function act(g,door='',z=0){
  const {frame,sceneId:known}=g.state;
  g.state=await post({session:g.session,frame,known,seq:++g.seq,
    ...(door?{op:'use',door}:{op:'step'}),actions:{x:0,z,yaw:0}},g.browser);
  return g.state;
}
try{
  for(const browser of [true,false]){
    const state=await post({op:'enter',level:0},browser);
    guests.push({session:state.session,state,seq:0,browser});
  }
  const [a,b]=guests;
  assert.ok((await act(a)).peers.length);
  assert.ok((await act(b)).peers.length);
  if(process.argv.includes('--cross')){
    await act(b,'ora');
    assert.equal((await act(a)).native.event,'blue-light');
    for(const next of ['crypt','ramps']){
      if(next==='ramps')await act(a,'echo');
      for(let i=0;i<20&&a.state.near!==next;i++){
        await wait(120);
        await act(a,'',-1);
      }
      assert.equal(a.state.near,next);
      assert.equal((await act(a,next)).native.id,next);
    }
  }
  console.log('PASS Hybrid assets, discovery, shared room',process.argv.includes('--cross')?'and round trip':'');
}finally{
  for(const g of guests)await post({op:'leave',session:g.session},g.browser);
}
