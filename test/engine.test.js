import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {mkdtempSync,mkdirSync,rmSync,copyFileSync,writeFileSync,existsSync} from 'node:fs';
import {readBuild,releaseOf,validateEngine,connectGraph,engineRegistry} from '../sdk/engine.js';
import {engineIdentity,serveEngine,installEngine} from '../sdk/engine-host.js';
import {initEngine} from '../sdk/engine-build.js';
import {save} from '../sdk/package.js';
import {openStore} from '../hub/store.js';
import {launch} from '../src/launch.js';
import {unpack} from '../src/federation.js';
import graph from '../examples/portals.json' with {type:'json'};
const demo=readBuild('engine/demo');
const temp=t=>{
  const path=mkdtempSync(join(tmpdir(),'oasis-creator-engine-'));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  return path;
};
function build(root,id,extra={}){
  const dir=join(root,id);
  mkdirSync(dir);
  const manifest={...demo.manifest,id,...extra};
  save(join(dir,'manifest.json'),manifest);
  copyFileSync(demo.pck,join(dir,'world.pck'));
  return readBuild(dir);
}
function play(group){
  const run='2'.repeat(32);
  const api=async(op,fields={})=>{
    const r=await fetch(group.url+'/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op,run,...fields})});
    const d=await r.json();
    if(!r.ok)throw Error(d.error);
    return d;
  };
  return {view:()=>api('view'),cross:async exit=>{
    const {world:from,visit,at}=await api('view');
    const {offer}=await api('portal',{phase:'prepare',from,at,visit,exit,capabilities:['wasm','webgl2']});
    return api('portal',{phase:'commit',offer});
  }};
}
test('starter copies only editable project files and checks manifest shape, routes and PCK',t=>{
  const root=temp(t),folder=join(root,'newgarden');
  initEngine(folder);
  assert(existsSync(join(folder,'addons/oasis/plugin.cfg')));
  assert(!existsSync(join(folder,'.godot')));
  assert.throws(()=>initEngine(folder));
  const m=demo.manifest;
  for(const bad of [{id:'fogharbor'},{id:'../a'},{id:'constructor'},{url:'http://example.org'},
    {exits:[]},{entrances:[m.entrances[0],m.entrances[0]]},{exits:[{...m.exits[0],entrance:'unknown'}]}])
    assert.throws(()=>validateEngine({...m,...bad}));
  assert.equal(releaseOf(m),releaseOf(Object.fromEntries(Object.entries(m).reverse())));
  const b=build(root,'bad');
  writeFileSync(b.pck,'bad');
  assert.throws(()=>readBuild(join(root,'bad')),/checksum/);
});
test('cross-creator edges require explicit matching entrance and source',t=>{
  const root=temp(t);
  const east=build(root,'east',{exits:[...demo.manifest.exits,{id:'link',label:'west',world:'west',entrance:'sunrise'}]});
  const west=build(root,'west');
  const graphHasLink=()=>connectGraph(graph,[east,west]).edges.some(e=>e.from==='east'&&e.world==='west');
  assert(!graphHasLink());
  west.manifest.entrances[0].from.push('east');
  assert(graphHasLink());
});
test('operator approval, pinned engine peer, signed admission, recovery after removal',async t=>{
  const dir=temp(t),hub=join(dir,'hub'),host=join(dir,'host.json');
  save(host,engineIdentity(dir));
  const store=openStore(hub,dir);
  const project=build(dir,'meadow');
  const server=await serveEngine(join(dir,'meadow'),{dir:join(dir,'remote'),host});
  let game;
  try{
    const peer=server.descriptor;
    const request={pkg:project.manifest,peer,agree:true,creator:'Studio',description:'A field',host:'remote',model:'engine'};
    assert.throws(()=>store.submit({...request,peer:{...peer,release:'wrong'}}));
    assert.throws(()=>store.submit({...request,host:'shared'}));
    const {ref}=store.submit(request);
    assert.equal(store.lookup([ref])[0].peer,undefined);
    await assert.rejects(store.publish(ref));
    store.review({ref,status:'approved'});
    await assert.rejects(store.publish(ref));
    mkdirSync(join(hub,'trusted'));
    save(join(hub,'trusted/meadow.json'),peer);
    await store.publish(ref);
    assert.equal(engineRegistry(dir)[0].manifest.id,'meadow');
    game=await launch(dir);
    const {cross,view}=play(game);
    const receipt=await cross('meadow-grove');
    assert.equal(unpack(receipt.grant,peer.publicKey).release,project.release);
    assert.equal((await view()).client,peer.url+'/godot/index.html');
    await game.close();game=null;
    rmSync(join(dir,'registry/meadow.engine.json'));
    game=await launch(dir);
    assert.equal((await play(game).view()).removed,true);
    assert.equal((await play(game).cross('rescue')).entrance,'dock');
  }finally{await game?.close();await server.close();store.close();}
});
test('two independent peers accept each other and the host resumes directly from the last visit',async t=>{
  const root=temp(t),host=join(root,'host.json');
  save(host,engineIdentity(root));
  const peers=[];
  let game;
  try{
    for(const [id,other] of [['east','west'],['west','east']]){
      const {manifest}=build(root,id,{
        entrances:[{id:'sunrise',label:'bridge',from:['fogharbor',other]}],
        exits:[...demo.manifest.exits,{id:'next',label:other,world:other,entrance:'sunrise'}]
      });
      const peer=await serveEngine(join(root,id),{dir:join(root,id,'keys'),host});
      peers.push(peer);
      await installEngine(manifest,peer.descriptor,root);
    }
    game=await launch(root);
    const api=play(game);
    await api.cross('east-sunrise');
    const visit=await api.cross('next');
    assert.equal(unpack(visit.grant,peers[1].descriptor.publicKey).world,'west');
    await game.close();game=null;
    game=await launch(root);
    const resumed=play(game);
    assert.equal((await resumed.view()).world,'west');
    assert.equal((await resumed.cross('next')).world,'east');
    assert.equal((await resumed.cross('ferry')).entrance,'dock');
  }finally{await game?.close();for(const peer of peers)await peer.close();}
});
test('built-in and SDK worlds coexist with old station saves and grant a local return',async t=>{
  const dir=temp(t);
  const game=await launch(dir,0,undefined,undefined,'engine/demo');
  try{
    const {cross,view}=play(game);
    const res=await fetch(game.url+'/godot/project.pck');
    assert.equal(res.status,200);
    assert.equal((await view()).portals.length,4);
    await cross('starlight');await cross('home');
    await cross('aurora-sunrise');await cross('ferry');
    assert.equal((await view()).visit,4);
  }finally{await game.close();}
});
