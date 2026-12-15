import { execFileSync,spawnSync } from 'node:child_process';
import { readFileSync,writeFileSync,mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
import { Station } from '../src/federation.js';
import { loadWorld } from '../src/world.js';
const rust='target/release/oasis-core'+(process.platform==='win32'?'.exe':'');
const dir='target/conformance';
mkdirSync(dir,{recursive:true});
const sample=name=>JSON.parse(readFileSync('examples/'+name+'.json','utf8'));
const a=sample('fogharbor-v1'),b=sample('skypier-v1');
let now=0;
const origin=new Station(':memory:',a,()=>now);
const dest=new Station(':memory:',b,()=>now);
const run='0'.repeat(32);
origin.choose(run,'return_key','main@0');
now=5000; origin.tick(run);
const pass=origin.depart(run,'main@3');
origin.confirm(run,dest.arrive('fogharbor',pass));
now=9000; dest.tick(run);
const departure=origin.snapshot(run).pkg;
const arrival=dest.snapshot(run).pkg;
origin.close();dest.close();

const retry=structuredClone(departure);
retry.branches[0].events.push(retry.branches[0].events[0]);
const integer=structuredClone(a);
integer.snapshot.state.integer=Number.MAX_SAFE_INTEGER;
let revisions=0, roundTrips=0, rejected=0;
for(const [name,pkg] of Object.entries({legacy:sample('fogharbor'),departure,arrival,retry,integer})){
  const file=dir+'/'+name+'.json';
  writeFileSync(file,JSON.stringify(pkg));
  const call=(...args)=>JSON.parse(execFileSync(rust,[file,...args],{encoding:'utf8',windowsHide:true}));
  const js=loadWorld(pkg);
  const packed=call('pack');
  const back=loadWorld(packed);
  const heads=call();
  assert.deepEqual(back.heads,js.heads);
  for(const at of js.heads){
    assert.deepEqual(heads[at],js.stateAt(at));
    const [branch,n]=at.split('@');
    const log=call('since',branch,'0');
    assert.equal(log.length,Number(n));
    assert.deepEqual(packed.branches.find(b=>b.id===branch).events,log);
    for(let i=0;i<=Number(n);i++){
      const rev=branch+'@'+i;
      assert.deepEqual(call('state',rev),js.stateAt(rev));
      assert.deepEqual(back.stateAt(rev),js.stateAt(rev));
      revisions++;
    }
  }
  roundTrips++;
}

for(const [code,change] of [
  ['ROUTE',p=>p.portals.exits[0].subject='ticket@1'],
  ['ROUTE',p=>p.portals.exits[0].remote=p.world],
  ['ROUTE',p=>p.portals.exits[0].action='dock'],
  ['SCHEMA',p=>delete p.portals],
  ['SCHEMA',p=>p.protocol='oasis/0.1.0'],
  ['EDITOR',p=>p.branches[0].events[0].accepted_by='c'],
  ['STALE',p=>p.branches[0].events[2].base=0],
  ['CONFLICT',p=>p.branches[0].events[1].id=p.branches[0].events[0].id],
  ['PRECONDITION',p=>p.snapshot.state.train='docked'],
  ['REFERENCE',p=>p.films[0].at='main@8']
]){
  const pkg=structuredClone(departure);
  change(pkg);
  assert.throws(()=>loadWorld(pkg),{code});
  const file=dir+'/negative.json';
  writeFileSync(file,JSON.stringify(pkg));
  const result=spawnSync(rust,[file],{encoding:'utf8',windowsHide:true});
  assert.equal(result.status,1);
  assert.ok(result.stderr.startsWith(code+':'),result.stderr);
  rejected++;
}
console.log({roundTrips,revisions,rejected});
