import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { once } from 'node:events';
import { join } from 'node:path';
import { Station,head } from '../src/federation.js';
import { launch } from '../src/launch.js';
import { loadWorld } from '../src/world.js';
import well from '../layers/echowell/world.json' with {type:'json'};
import ui from '../layers/echowell/experience.json' with {type:'json'};
import harbor from '../examples/fogharbor-v1.json' with {type:'json'};
import pier from '../examples/skypier-v1.json' with {type:'json'};

test('creator pack matches the second station and every displayed choice is playable',()=>{
  const actions=well.rules.actions;
  const route=well.portals.arrivals[0];
  assert.equal(route.remote,pier.world);
  for(const id of [route.subject, route.souvenir])assert.ok(pier.snapshot.refs.includes(id));
  const starting=actions[route.action].set.phase;
  const visited=new Set([starting]);
  for(const phase of visited){
    const {actions:choices,shot}=ui.screens[phase];
    assert.ok(shot);
    assert.deepEqual(choices.slice().sort(),ui.policy.choices.filter(k=>actions[k].when.phase===phase).sort());
    for(const k of choices){
      assert.ok(ui.labels[k]);
      visited.add(actions[k].set.phase);
    }
  }
  assert.deepEqual([...visited].sort(),Object.keys(ui.screens).sort());
});

test('an existing two-stop save survives a failed handoff, duplicate travel and restart',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'oasis-legacy-'));
  const run='7'.repeat(32);
  let now=0,group;
  t.after(async()=>{await group?.close();rmSync(dir,{recursive:true,force:true});});
  // Unmodified v1.0.0 templates, including the original terminal pier.
  const a=new Station(join(dir,'fogharbor.sqlite'),harbor,()=>now);
  const b=new Station(join(dir,'skypier.sqlite'),pier,()=>now);
  a.choose(run,'return_key','main@0');
  now=5000;a.tick(run);
  a.confirm(run,b.arrive('fogharbor',a.depart(run,'main@3')));
  now=8000;b.tick(run);
  const before=b.snapshot(run).pkg;
  a.close();b.close();
  group=await launch(dir);
  const request=async(op,opts={},ok=true)=>{
    const response=await fetch(group.url+'/api',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({op,run,...opts})});
    const data=await response.json();
    assert.equal(response.ok,ok,JSON.stringify(data));
    return data;
  };
  const travel={world:'skypier',at:'main@2'};
  await request('export',{stop:'echowell'},false);
  await request('travel',{...travel,at:'main@1'},false);
  assert.deepEqual((await request('export')).pkg,before);
  const child=group.children[group.descriptors.findIndex(p=>p.node==='echowell')];
  const exited=once(child,'exit');
  child.disconnect();await exited;
  await request('travel',travel,false);
  assert.equal((await request('view')).pending,true);
  await group.close();group=await launch(dir);
  const tickets=await Promise.all([request('travel',travel),request('travel',travel)]);
  assert.deepEqual(tickets[0],tickets[1]);
  assert.equal((await request('view')).receipt.transfer,tickets[0].transfer);
  const sky=(await request('export',{stop:'skypier'})).pkg;
  assert.deepEqual(sky.branches[0].events.slice(0,2),before.branches[0].events);
  assert.equal(sky.branches[0].events.length,3);
  const choose=(action,n,ok)=>request('choose',{world:'echowell',at:'main@'+n,action},ok);
  await choose('post',1,false);
  await choose('deep',1);
  await choose('bright',1,false);
  await choose('bright',2);
  await choose('resolve',3);
  await choose('post',4);
  const {pkg,film}=await request('export');
  assert.equal(pkg.world,'echowell');
  assert.equal(head(pkg).facts.phase,'harbor');
  assert.equal(film.film.shot,ui.screens.harbor.shot);
  assert.equal(loadWorld(pkg).stateAt('main@1').phase,'still');
  assert.equal((await request('export',{source:true})).pkg.world,'fogharbor');
  await group.close();group=await launch(dir);
  assert.equal((await request('view')).facts.phase,'harbor');
});
