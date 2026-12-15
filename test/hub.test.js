import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {startHub} from '../hub/server.js';
import {openStore,customize,inspect} from '../hub/store.js';
import {bundle,starter,save} from '../sdk/package.js';
import {registry,hostIdentity} from '../sdk/registry.js';
import {serve} from '../sdk/serve.js';
const fixture=()=>customize({id:'starlake',title:'星湖',entry:'驶入星湖',author:'试验室',intro:'欢迎抵达星湖',hint:'找寻星光'});
const post=pkg=>({pkg,creator:'试验室',host:'shared',model:'scripted',description:'在星空观测流星。',agree:true});
const setup=t=>{
  const root=mkdtempSync(join(tmpdir(),'oasis-hub-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  return root;
};
test('public hub submits an anonymized application and cannot operate review or release',async t=>{
  const root=setup(t);
  const hub=await startHub({dir:root,registryDir:root,port:0,adminPort:0});
  try{
    const call=async(url,input,status=200)=>{
      const r=await fetch(url+'/creator/api',{method:'POST',headers:{origin:url,'content-type':'application/json'},body:JSON.stringify(input)});
      assert.equal(r.status,status);
      return r.json();
    };
    const pkg=fixture();
    assert.equal((await call(hub.url,{op:'inspect',pkg})).title,'星湖');
    const row=await call(hub.url,{op:'submit',...post(pkg)});
    assert.equal(row.status,'pending');
    assert.equal(row.peer,undefined);
    await call(hub.url,{op:'submit',...post(pkg)},400);
    for(const op of ['queue','package','publish','review'])await call(hub.url,{op,ref:row.ref},403);
    assert.deepEqual(await call(hub.url,{op:'lookup',refs:['0'.repeat(32)]}),[]);
    assert.equal((await call(hub.operator,{op:'queue'})).length,1);
    const ref=row.ref;
    await call(hub.operator,{op:'review',status:'returned',reason:'补充作品说明',ref});
    assert.equal((await call(hub.url,{op:'lookup',refs:[ref]}))[0].reason,'补充作品说明');
    const retry=await call(hub.url,{op:'submit',...post(pkg)});
    assert.notEqual(retry.ref,ref);
  }finally{await hub.close();}
});
test('approval and registration persist, revalidate and never override another release',async t=>{
  const root=setup(t);
  let store=openStore(root,root);
  try{
    const {ref}=store.submit(post(fixture()));
    await assert.rejects(store.publish(ref));
    store.review({ref,status:'approved'});
    assert.throws(()=>store.review({ref,status:'returned',reason:'重复'}));
    store.close();store=openStore(root,root);
    assert.equal(store.lookup([ref])[0].status,'approved');
    await store.publish(ref);
    assert.equal(registry(root)[1].data.experience.title,'星湖');
    await assert.rejects(store.publish(ref));
    assert.equal(store.lookup([ref])[0].status,'registered');
  }finally{store.close();}
});
test('check authorization, reserved IDs and model configuration',t=>{
  const root=setup(t),store=openStore(root,root);
  try{
    assert.throws(()=>store.submit(post(bundle(starter))),/保留/);
    assert.throws(()=>store.submit({...post(fixture()),agree:false}),/授权/);
    assert.throws(()=>store.submit({...post(fixture()),model:'adapter'}),/模型/);
    const pkg=fixture();pkg.data.experience.title='被改动';
    assert.throws(()=>inspect(pkg),/校验/);
    assert.equal(store.queue().length,0);
  }finally{store.close();}
});
test('independent applications need a separately approved descriptor and signed discovery',async t=>{
  const root=setup(t),store=openStore(root,root);
  const file=join(root,'lake.oasis'),host=join(root,'host.json');
  const pkg=fixture();
  save(file,pkg);save(host,hostIdentity(root));
  const node=await serve(file,{dir:join(root,'creator'),host});
  try{
    const {ref}=store.submit({...post(pkg),model:'adapter',host:'remote',peer:node.descriptor});
    store.review({ref,status:'approved'});
    await assert.rejects(store.publish(ref),/trusted/);
    assert(!existsSync(join(root,'registry/starlake.oasis')));
    mkdirSync(join(root,'trusted'));
    writeFileSync(join(root,'trusted/starlake.json'),JSON.stringify(node.descriptor));
    await store.publish(ref);
    assert.equal(registry(root)[1].peer.publicKey,node.descriptor.publicKey);
    assert(!store.lookup([ref])[0].peer);
  }finally{await node.close();store.close();}
});
