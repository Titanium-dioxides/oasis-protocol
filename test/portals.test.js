import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {once} from 'node:events';
import {launch} from '../src/launch.js';
import {identity,unpack} from '../src/federation.js';
import {admit,validateGraph} from '../src/portals.js';
import graph from '../examples/portals.json' with {type:'json'};

const run='a'.repeat(32);
async function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'oasis-journal-'));
  let group=await launch(dir);
  t.after(async()=>{await group.close();rmSync(dir,{recursive:true,force:true});});
  const api=async(op,more={})=>{
    const r=await fetch(group.url+'/api',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({op,run,...more})});
    const value=await r.json();
    if(!r.ok)throw Error(value.error);
    return value;
  };
  const prepare=async(exit,capabilities=['wasm','webgl2'])=>{
    const {world:from,at,visit}=await api('view');
    return api('portal',{phase:'prepare',from,at,visit,exit,capabilities});
  };
  const commit=({offer})=>api('portal',{phase:'commit',offer});
  return {api,prepare,commit,group,restart:async()=>{await group.close();group=await launch(dir);}};
}

test('graph validates direction, unique exits and destination anchors',()=>{
  const edge=graph.edges[0];
  for(const e of [edge,{...edge,exit:'other',entrance:'unknown'},{...edge,from:'unknown'}])
    assert.throws(()=>validateGraph({...graph,edges:[...graph.edges,e]}),/BAD_PORTAL/);
  assert.throws(()=>admit(identity(),{...edge,revision:'bad'}),/ENTRY_DENIED/);
});
test('six crossings preserve station choice, survive restart, and replay identical signed receipts',async t=>{
  const {api,prepare,commit,restart,group}=await setup(t);
  const key=node=>group.descriptors.find(x=>x.node===node).publicKey;
  await api('choose',{action:'keep_key',at:'main@0'});
  let first,proof;
  for(let i=0;i<3;i++){
    const a=await prepare(i===1?'undertow':'starlight');
    const rival=await prepare('undertow');
    const [one,two]=await Promise.all([commit(a),commit(a)]);
    assert.deepEqual(one,two);
    assert.equal(unpack(one.proof,key('fogharbor')).visit,2*i+1);
    assert.equal(unpack(one.grant,key('tidehall')).transfer,a.transfer);
    await assert.rejects(commit(rival),/STALE_VISIT/);
    if(!i){first=a;proof=one;await restart();}
    const d=await api('view');
    assert.equal(d.entrance,i===1?'gallery':'deck');
    assert.equal(d.render,'godot');
    await assert.rejects(api('travel',{at:d.at}),/WRONG_WORLD/);
    await commit(await prepare('home'));
    const home=await api('view');
    assert.equal(home.entrance,'dock');
    assert.equal(home.facts.choice,'kept');
  }
  assert.deepEqual(await commit(first),proof);
  assert.equal((await api('view')).visit,6);
  const visits=await api('history');
  assert.deepEqual(visits.map(x=>x.visit),[1,2,3,4,5,6]);
  assert.deepEqual(await api('history',{after:4}),visits.slice(4));
  assert.equal((await api('export')).pkg.branches[0].events.length,1);
});
test('missing client, denied edge, invalid offer, stale revision and offline peer leave the player in place',async t=>{
  const {api,prepare,commit,group}=await setup(t);
  await assert.rejects(prepare('starlight',[]),/NO_CLIENT/);
  await assert.rejects(prepare('home'),/NO_EXIT/);
  const a=await prepare('starlight');
  await assert.rejects(api('portal',{phase:'commit',offer:a.offer,run:'b'.repeat(32)}),/BAD_OFFER/);
  await assert.rejects(commit({offer:{...a.offer,signature:'invalid'}}),/INVALID_SIGNATURE/);
  await api('choose',{action:'keep_key',at:'main@0'});
  await assert.rejects(commit(a),/STALE_VISIT/);
  const next=await prepare('undertow');
  const peer=group.children[group.descriptors.findIndex(x=>x.node==='tidehall')];
  const exit=once(peer,'exit');
  peer.disconnect();await exit;
  await assert.rejects(commit(next));
  assert.equal((await api('view')).world,'fogharbor');
  assert.deepEqual(await api('history'),[]);
});
