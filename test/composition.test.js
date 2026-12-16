import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv/dist/2020.js';
import schema from '../schema/composition.schema.json' with {type:'json'};
import {components,composition,serveUnified} from '../sdk/index.js';
import presets from '../sdk/component-presets.json' with {type:'json'};
import {gallery} from '../examples/unified/gallery.mjs';
import {UNIFIED} from '../sdk/unified.js';
const {VERSION,catalog,resolve,registry,mount,spatialPlan}=composition;
const world=(components=[],optional=[])=>({format:VERSION,objects:[{id:'world',scope:'world',components,optional}]});
const check=new Ajv().compile(schema);

test('shared registry and eight templates have the same order constraints as Rust',()=>{
  const counts=[17,23,13,26,9,13,13,20];
  assert.equal(presets.length,counts.length);
  for(const [i,{manifest}] of presets.entries()){
    assert(check(manifest),JSON.stringify(check.errors));
    const plan=resolve(manifest);
    assert.equal(plan.order.length,counts[i]);
    const seen=new Set();
    for(const row of plan.order){
      for(const dep of row.dependencies)assert(seen.has(dep),dep);
      seen.add(row.id+'/'+row.key);
    }
    assert.equal(seen.size,plan.order.length);
  }
  for(const [key,spec] of Object.entries(catalog)){
    const doc=world();
    doc.objects.push({id:'player',scope:'entity',components:[]});
    const target=spec.scope==='world'?'world':'test';
    if(target==='test')doc.objects.push({id:target,scope:spec.scope,components:[]});
    doc.objects.find(o=>o.id===target).components.push(key);
    assert(resolve(doc).has(target,key),key);
  }
  assert(!presets[2].manifest.objects.some(o=>o.id==='player'));
  assert.equal(resolve(presets[2].manifest).get('world','media.timeline').params.fps,24);
});

test('optional dependencies unwind as a unit, required roots cannot be silently dropped',()=>{
  const defs=registry({'demo.city.power':{label:'供电',scope:'world',owner:'host',requires:['world.clock','demo.city.grid']}});
  const plan=resolve(world(['net.room'],['demo.city.power']),{definitions:defs});
  assert.deepEqual(plan.order.map(r=>r.key),['net.presence','net.room']);
  assert.equal(plan.skipped[0].at,'world/demo.city.grid');
  assert.equal(plan.get('world','net.room').params.capacity,12);
  assert.throws(()=>resolve(world(['demo.city.power']),{definitions:defs}),/UNSUPPORTED_COMPONENT/);
  assert.throws(()=>registry({'net.room':{}}),/RESERVED_COMPONENT/);
  const cycle=registry({'demo.city.power':{label:'供电',owner:'host',scope:'world',requires:['demo.city.grid']},
    'demo.city.grid':{label:'电网',owner:'host',scope:'world',requires:['demo.city.power']}});
  assert.throws(()=>resolve(world([],['demo.city.power']),{definitions:cycle}),/DEPENDENCY_CYCLE/);
});

test('conflicts, duplicate objects, scope errors and out-of-bounds parameters are rejected',()=>{
  assert.throws(()=>resolve(world(['space.generated','space.finite'])),/COMPONENT_CONFLICT/);
  assert.equal(resolve(world(['space.finite'],['space.generated'])).skipped.length,1);
  assert.throws(()=>resolve(world(['action.jump'])),/COMPONENT_SCOPE/);
  const doc=world(['net.room']);
  doc.objects[0].config={'net.room':{capacity:0}};
  assert.throws(()=>resolve(doc),/INVALID_CONFIG/);
  delete doc.objects[0].config;
  doc.objects.push(doc.objects[0]);assert.throws(()=>resolve(doc),/DUPLICATE_OBJECT/);
  const views=world();views.objects.push({id:'main',scope:'view',components:['hud.inventory']});
  assert.throws(()=>resolve(views),/MISSING_TARGET/);
  assert.throws(()=>spatialPlan(presets[2].manifest),/UNSUPPORTED_COMPONENT/);
});

test('trusted factories mount in dependency order, reverse cleanup survives errors and repeated close',async()=>{
  const plan=resolve(world(['net.room']));
  const log=[];
  const factories=new Map([['net.presence',()=>({count:3,dispose:()=>log.push('members')})],
    ['net.room',(row,inputs)=>({free:row.params.capacity-inputs.get('world/net.presence').count,dispose:()=>log.push('room')})]]);
  const instance=await mount(plan,factories);
  assert.equal(instance.live.get('world/net.room').free,9);
  await instance.close();await instance.close();
  assert.deepEqual(log,['room','members']);
  factories.set('net.room',()=>{throw Error('ROOM_FAILED');});
  await assert.rejects(mount(plan,factories),/ROOM_FAILED/);
  assert.deepEqual(log,['room','members','members']);
});

test('v1 story projects into generic entities without dialogue data',()=>{
  const doc=components.toComposition({format:components.FORMAT,player:['action.talk'],
    npcs:[{ref:'keeper@1',components:['npc.action']},{ref:'post@1',components:['npc.dialogue','npc.ai']}]});
  const plan=resolve(doc);
  assert(plan.has('world','model.inference')&&plan.has('world','event.timer'));
  assert.equal(doc.objects.filter(o=>o.scope==='entity').length,3);
});

for(const backend of ['js','rust'])test('v2 room capacity and component-limited actions run on '+backend,
  {skip:backend==='rust'&&!process.env.OASIS_RUNTIME_BIN},async t=>{
    const doc=structuredClone(presets[0].manifest);
    doc.objects[0].config['net.room'].capacity=1;
    doc.objects[1].optional=['actor.planner'];
    const app=await serveUnified({series:{...gallery,levels:gallery.levels.map(s=>({...s,composition:doc}))},backend});
    t.after(()=>app.close());
    const desc=await (await fetch(app.url+'/.well-known/oasis-unified.json')).json();
    assert.equal(desc.worlds[0].blueprint.skipped[0].key,'actor.planner');
    const send=async command=>{
      const res=await fetch(app.url+'/v2/spatial',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({version:UNIFIED,...command})});
      return res.json();
    };
    const enter={op:'enter',level:0};
    const first=await send(enter);
    assert(first.settings.capabilities.includes('audio.ambient'));
    assert(!first.settings.capabilities.includes('action.jump'));
    assert.equal((await send(enter)).error,'SPACE_FULL');
    const step=await send({op:'step',session:first.session,seq:1,frame:first.frame,actions:{x:0,z:0,yaw:0,jump:true}});
    assert.equal(step.self.motion.air,false);
  });
