import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {createServer} from 'node:http';
import {create,pack,validate,mesh,bundle,install,registry,hostIdentity,serve,launch} from '../sdk/index.js';
import {save} from '../sdk/package.js';
import {Station} from '../src/federation.js';
import harbor from '../examples/fogharbor-v1.json' with {type:'json'};
import pier from '../examples/skypier-v1.json' with {type:'json'};

function setup(t){
  const dir=mkdtempSync(join(tmpdir(),'oasis-sdk-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}
function ready(dir,run){
  let now=0;
  const a=new Station(join(dir,'fogharbor.sqlite'),harbor,()=>now);
  const b=new Station(join(dir,'skypier.sqlite'),pier,()=>now);
  try{
    a.choose(run,'return_key','main@0');
    now=5000;a.tick(run);
    a.confirm(run,b.arrive('fogharbor',a.depart(run,'main@3')));
    now=8000;b.tick(run);
  }finally{a.close();b.close();}
}
function play(group,run){
  return async(op,args={},ok=true)=>{
    const response=await fetch(group.url+'/api',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({run,op,...args})});
    const data=await response.json();
    assert.equal(response.ok,ok,JSON.stringify(data).slice(0,150));
    return data;
  };
}
const travel={world:'skypier',at:'main@2',destination:'icebay'};

test('new creator directory and portable bundle use only the designated data files',async t=>{
  const dir=setup(t),src=join(dir,'project'),file=join(dir,'ice.oasis');
  create(src,'icebay');
  writeFileSync(join(src,'notes.txt'),'private draft');
  const pkg=pack(src,file);
  assert.deepEqual(bundle(file),pkg);
  assert(!JSON.stringify(pkg).includes('private draft'));
  const changed=structuredClone(pkg);
  changed.data.manifest.version='1.0.1';
  save(join(dir,'modified'),changed);
  assert.throws(()=>bundle(join(dir,'modified')),/checksum/);
  assert.throws(()=>pack(src,file),/EEXIST/);
  await install(file,dir);
  await assert.rejects(install(file,dir),/EEXIST/);
  assert.deepEqual(registry(dir).map(p=>p.data.manifest.id),['echowell','icebay']);
});

test('reject incompatible portals, broken UI, extra manifest fields and invalid model geometry',()=>{
  for(const mutate of [
    p=>p.world.portals.arrivals[0].remote='fogharbor',
    p=>p.experience.screens.ready.actions.pop(),
    p=>p.experience.notes.fold=-2,
    p=>p.manifest.entrypoint='script.js',
    p=>p.world.world='other',
    p=>p.manifest.id='skypier'
  ]){
    const {data}=bundle('layers/starport');
    mutate(data);
    assert.throws(()=>validate(data));
  }
  assert.throws(()=>mesh('v 1 2 3\nf 1 2 3'),/range/);
  assert.deepEqual(mesh('v 0 0 0\nv 1 0 0\nv 0 1 0\nf -3 -2 -1').indices,[0,1,2]);
});

test('host auto-discovers an arbitrary creator id, handles both paths and preserves old saves',async t=>{
  const dir=setup(t),src=join(dir,'source'),run=randomBytes(16).toString('hex');
  create(src,'icebay');
  await install(src,dir);
  ready(dir,run);
  let group=await launch(dir);
  try{
    const api=play(group,run);
    assert.equal((await api('view')).catalog.at(-1).node,'icebay');
    await api('travel',{...travel,destination:'notinstalled'},false);
    await api('travel',travel);
    await api('travel',{...travel,destination:'echowell'},false);
    assert.deepEqual((await api('view')).path,['fogharbor','skypier','icebay']);
    assert((await api('art',{layer:'icebay'})).indices.length>0);
    await api('choose',{world:'icebay',at:'main@1',action:'fold'});
    await api('choose',{world:'icebay',at:'main@2',action:'east'});
    await group.close();group=await launch(dir);
    assert.equal((await play(group,run)('view')).facts.phase,'dawn');
    assert.equal((await play(group,run)('export',{stop:'icebay'})).pkg.world,'icebay');
  }finally{await group.close();}
});

test('pinned creator node uses its own data and model, including retry after offline period',async t=>{
  const dir=setup(t),root=join(dir,'operator'),author=join(dir,'creator'),run=randomBytes(16).toString('hex');
  const src=join(dir,'source'),host=join(dir,'host.json'),peer=join(dir,'peer.json');
  create(src,'icebay');
  save(host,hostIdentity(root));ready(root,run);
  let query;
  const model=createServer(async(req,res)=>{
    let body='';for await(const chunk of req)body+=chunk;
    query=JSON.parse(body);
    res.end(JSON.stringify({line:'冰湾收到你的信号。',emotion:'quiet'}));
  });
  await new Promise(resolve=>model.listen(0,'127.0.0.1',resolve));
  const adapter='http://127.0.0.1:'+model.address().port;
  let service,group;
  try{
    service=await serve(src,{dir:author,host,adapter});
    const port=Number(new URL(service.descriptor.url).port);
    save(peer,service.descriptor);
    const wrong=join(dir,'wrong.json');
    save(wrong,{...service.descriptor,publicKey:hostIdentity(root).publicKey});
    await assert.rejects(install(src,root,wrong),/INVALID_SIGNATURE/);
    await install(src,root,peer);
    group=await launch(root);
    const api=play(group,run);
    assert.equal(group.children.length,5);
    await service.close();service=null;
    await api('travel',travel,false);
    assert.equal((await api('view')).pending,true);
    service=await serve(src,{dir:author,host,port,adapter});
    await api('travel',{world:'skypier',at:'main@3'});
    assert.equal((await api('talk',{text:'你好'})).output.line,'冰湾收到你的信号。');
    assert.deepEqual(Object.keys(query).sort(),['character','facts','utterance']);
    assert.deepEqual(query.facts,{phase:'waiting'});
    assert(existsSync(join(author,'icebay.sqlite')));
    assert(!existsSync(join(root,'icebay.sqlite')));
  }finally{
    await group?.close();await service?.close();model.close();
  }
});
