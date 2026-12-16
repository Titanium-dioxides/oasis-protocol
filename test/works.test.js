import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import works from '../examples/works/program.json' with {type:'json'};
import {create,craft,tick,film,target,rocks,dist,recipes} from '../examples/works/engine.js';
import {score,audioTrack,duration} from '../examples/works/music.js';
import {studio} from '../examples/works/server.mjs';

const open=(id,io)=>create(works.find(w=>w.id===id),io);
test('five manifests mount and dispose in isolation',async()=>{
  const types=new Set();let count=0;
  for(const w of works){
    const s=await create(w);
    for(const row of s.plan.order){types.add(row.key);count++;}
    assert.throws(()=>s.call('not.registered'));
    await s.close();await s.close();
    assert.throws(()=>s.call(s.plan.order[0].key));
  }
  assert.deepEqual([types.size,count],[40,64]);
});

test('four beats only play once in the choice window, and change the ending',async()=>{
  const events=[];
  const s=await open('rest',{sound:{playNotes:notes=>events.push(...notes)}});
  film(s,23.999);assert.equal(s.call('action.choose'),false);
  film(s,24);assert.equal(s.call('action.choose'),true);
  film(s,31.9);assert.equal(s.call('action.choose'),false);
  assert.deepEqual(events.map(e=>e.at),[32,33,34,35]);
  const alone=await open('rest');
  film(alone,32);assert.equal(alone.call('action.choose'),false);
  film(s,44);film(alone,44);
  assert.equal(s.frame,1055);assert.notEqual(s.caption,alone.caption);
  assert.equal(score(true).length-score(false).length,4);
  const a=audioTrack(true,12000),b=audioTrack(false,12000);
  assert.equal(a.length,duration*12000);
  assert.ok(a.every(n=>Number.isFinite(n)&&Math.abs(n)<1));
  assert.deepEqual(a.subarray(0,32*12000),b.subarray(0,32*12000));
  assert.ok(a.some((n,i)=>Math.abs(n-b[i])>.1));
});

test('boat blocked by reef, stamina drains and recovers, harbor requires all lamps',async()=>{
  const s=await open('sail');
  Object.assign(s.boat,{x:180,y:262});
  for(let j=0;j<260;j++)tick(s,1/60,null,[1,0],true);
  assert.ok(s.boat.x>210&&s.boat.x<=212);assert.equal(s.energy,0);
  for(let j=0;j<340;j++)tick(s,1/60,null,[-1,0]);
  assert.equal(s.boat.x,35);assert.equal(s.energy,1);
  Object.assign(s.boat,{x:878,y:393});tick(s,1/60);
  assert.equal(s.beacon.on,false);assert.ok(!s.done);
  const trip=await open('sail');
  for(const [x,y] of [[191,151],[169,383],[416,411],[415,203],[620,192],[664,125],[850,130],[878,393]]){
    for(let j=0;j<190;j++){
      tick(trip,1/60,{x,y});
      for(const rock of rocks)assert.ok(dist(trip.boat,rock)>=rock.r+14);
    }
  }
  assert.equal(trip.call('hud.map'),'3/3');assert.ok(trip.beacon.on&&trip.done);
  assert.equal(trip.phase,'delivered');assert.ok(trip.events.some(e=>e.kind==='enter'));
});

test('garden rejects invalid mixtures and overflow, restores three distinct plants',async()=>{
  let data='bad json';
  const io={save:v=>{data=v;},load:()=>data};
  const s=await open('garden',io);
  assert.ok(s.storageError);
  const pick=id=>s.call('interaction.pickup',id);
  assert.equal(pick(99),false);
  pick(0);pick(0);craft(s);assert.equal(s.grown.length,0);
  pick(1);assert.equal(pick(2),false);assert.equal(s.bag.length,3);s.bag=[];
  for(const pair of recipes){pair.forEach(pick);craft(s);assert.equal(s.bag.length,0);}
  pick(0);pick(1);craft(s);
  assert.deepEqual((await open('garden',io)).grown,[0,1,2]);
  data='[2,2,-1,15,null,"1"]';assert.deepEqual((await open('garden',io)).grown,[2]);
});
test('bird memory expires after six seconds, independent flock lands in warm air',async()=>{
  const s=await open('flock'),b=s.birds[0];
  s.gust=true;tick(s,1/60,target);assert.ok(s.wind>90);
  assert.ok(s.call('actor.perception',b,87).length>0);
  s.time=b.seen+5.9;assert.deepEqual(s.call('actor.memory',b),target);
  s.time=b.seen+6.1;assert.equal(s.call('actor.memory',b),null);
  const trip=await open('flock');
  for(let i=0;i<500;i++)tick(trip,1/60,i===0?target:null);
  assert.ok(trip.done);assert.equal(trip.events.filter(e=>e.kind==='enter').length,18);
});
test('two real seats, distinct rooms, no win alone, logout and timeout release seats',async t=>{
  let now=0;
  const server=studio(()=>now).listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server.close());
  async function post(id,dial,leave=false,code='ff0000'){
    const res=await fetch('http://127.0.0.1:'+server.address().port+'/signal',{method:'POST',
      body:JSON.stringify({code,id:id.repeat(36),dial,leave})});
    return {status:res.status,...await res.json()};
  }
  assert.equal((await post('a',3)).won,false);
  assert.equal((await post('c',7,false,'000000')).peers,1);
  assert.equal((await post('b',7)).won,true);
  assert.equal((await post('c',5)).status,409);
  assert.equal((await post('b',10)).status,400);
  await post('b',7,true);
  assert.equal((await post('c',6)).won,false);
  now=5000;await post('c',7);now=6600;
  assert.equal((await post('c',7)).peers,1);
  assert.equal((await post('a',3)).won,true);
});
