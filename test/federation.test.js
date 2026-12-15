import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { identity,authorize,unpack,Station } from '../src/federation.js';
import { launch } from '../src/launch.js';
import { loadWorld } from '../src/world.js';
import { predict } from '../src/model.js';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';

const read=id=>JSON.parse(readFileSync('examples/'+id+'-v1.json','utf8'));
const run='a'.repeat(32);
const fresh=()=>randomUUID().replaceAll('-','');
const temp=t=>{const path=mkdtempSync(join(tmpdir(),'oasis-test-'));t.after(()=>rmSync(path,{recursive:true,force:true}));return path;};

test('v1 portals require matching actors and active souvenirs',()=>{
  for(const key of ['branch','action','subject','souvenir']){
    const a=read('fogharbor');
    a.portals.exits[0][key]=['subject','souvenir'].includes(key)?'absent@1':'missing';
    assert.throws(()=>loadWorld(a),{code:'ROUTE'});
  }
  const pkg=read('fogharbor');
  delete pkg.portals;
  assert.throws(()=>loadWorld(pkg),{code:'SCHEMA'});
  assert.deepEqual([...Object.keys(loadWorld(read('skypier')).stateAt('main@0'))].sort(),['beacon','present','ticket']);
});

test('signed requests require a pinned issuer, recipient, permission and deadline',()=>{
  const a=identity(),b=identity();
  const me={node:'b',peers:[{node:'a',publicKey:a.publicKey,allow:['travel']}]};
  const message={kind:'request',id:'a',from:'a',to:'b',op:'travel',expires:Date.now()+1200};
  const pack=patch=>({from:'a',envelope:a.pack({...message,...patch})});
  assert.equal(authorize(me,pack({})).id,'a');
  assert.throws(()=>unpack(pack({}).envelope,b.publicKey));
  const forged=pack({});
  forged.envelope.data=pack({op:'edit'}).envelope.data;
  assert.throws(()=>authorize(me,forged));
  for(const patch of [{to:'a'},{expires:0},{op:'edit'},{from:'c'}])assert.throws(()=>authorize(me,pack(patch)));
});

test('durable autonomous transitions, idempotent travel and conflicting admissions',t=>{
  const dir=temp(t);
  let now=1;
  const open=id=>new Station(join(dir,id+'.db'),read(id),()=>now);
  let a=open('fogharbor'),b=open('skypier');
  a.choose(run,'return_key','main@0');
  assert.throws(()=>a.choose(run,'keep_key','main@0'),/STALE/);
  assert.throws(()=>a.depart(run,'main@1'));
  a.close();now=800; a=open('fogharbor');
  assert.equal(a.tick(run).facts.train,'approaching');
  now=4000;
  assert.equal(a.tick(run).facts.train,'docked');
  const ticket=a.depart(run,'main@3');
  assert.throws(()=>b.arrive('someone',ticket));
  const receipt=b.arrive('fogharbor',ticket);
  a.close();b.close(); a=open('fogharbor');b=open('skypier');
  assert.deepEqual(a.depart(run,'main@3'),ticket);
  assert.deepEqual(b.arrive('fogharbor',ticket),receipt);
  assert.throws(()=>a.confirm(run,{...receipt,transfer:'another'}));
  a.confirm(run,receipt);
  now=6000;
  assert.equal(b.tick(run).facts.beacon,'amber');
  assert.equal(b.snapshot(run).pkg.branches[0].events.length,2);
  assert.equal(a.snapshot(run).pkg.branches[0].events.length,4);
  a.close();b.close();
});

test('model intent selection',()=>{
  assert.equal(predict('你叫什么名字？'),'person');
  assert.equal(predict('火车什么时候来？'),'train');
});

test('creator schedules cannot loop or bypass travel',()=>{
  const seed=read('fogharbor');
  const make=policy=>new Station(':memory:',seed,Date.now,policy);
  assert.throws(()=>make({choices:['board'],after:{}}),/RESERVED_ACTION/);
  assert.throws(()=>make({choices:[],after:{dock:{action:'board',delay_ms:1}}}),/BAD_SCHEDULE/);
  assert.throws(()=>make({choices:[],after:{
    dock:{action:'approach',delay_ms:1},approach:{action:'dock',delay_ms:1}
  }}),/BAD_SCHEDULE/);
});

test('a replacement model receives only projected context and an invalid reply falls back',async t=>{
  let context,extra=false;
  const server=createServer(async(req,res)=>{
    const chunks=[];
    for await(const buf of req) chunks.push(buf);
    context=JSON.parse(Buffer.concat(chunks));
    res.end(JSON.stringify({line:'听见汽笛了吗？',emotion:'calm',...(extra?{writes:['signal']}:{} )}));
  });
  await new Promise(done=>server.listen(0,'127.0.0.1',done));
  const group=await launch(temp(t),0,'http://127.0.0.1:'+server.address().port+'/dialogue');
  try{
    const ask=async()=> (await fetch(group.url+'/api',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({op:'talk',run,text:'来了吗？'})})).json();
    assert.equal((await ask()).output.line,'听见汽笛了吗？');
    assert.deepEqual(Object.keys(context).sort(),['character','facts','utterance']);
    assert.equal(Object.hasOwn(context.facts,'present'),false);
    extra=true;
    assert.equal((await ask()).fallback,true);
  } finally {
    await group.close();
    server.close();
  }
});

test('five processes discover services, handle a model outage and reopen a saved journey',async t=>{
  const dir=temp(t);
  let group=await launch(dir);
  try{
    const rpc=async(op,args={})=>{
      const res=await fetch(group.url+'/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op,run,...args})});
      const reply=await res.json();
      assert.equal(res.status,200,JSON.stringify(reply));
      return reply;
    };
    assert.equal((await rpc('discover')).filter(v=>v.kind==='manifest').length,4);
    assert.equal((await rpc('talk',{text:'你好'})).fallback,false);
    group.children[0].disconnect();
    await sleep(300);
    assert.equal((await rpc('talk',{text:'你好'})).fallback,true);
    assert.equal((await rpc('choose',{action:'keep_key',at:'main@0',run:fresh()})).facts.choice,'kept');
    await rpc('choose',{action:'return_key',at:'main@0'});
    await sleep(4450);
    assert.equal((await rpc('view')).facts.train,'docked');
    const tickets=await Promise.all([rpc('travel',{at:'main@3'}),rpc('travel',{at:'main@3'})]);
    assert.deepEqual(tickets[0],tickets[1]);
    const exportB=await rpc('export');
    assert.equal(exportB.pkg.world,'skypier');
    assert.equal(exportB.pkg.branches[0].events.length,1);
    assert.equal(exportB.film.facts.ticket,'stamped');
    assert.equal((await rpc('export',{source:true})).film.facts.present,false);
    await group.close();
    group=await launch(dir);
    const next=await rpc('view');
    assert.equal(next.receipt.transfer,tickets[0].transfer);
    assert.equal(next.world,'skypier');
  }finally{await group.close();}
});
