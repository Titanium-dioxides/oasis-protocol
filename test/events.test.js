import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv from 'ajv/dist/2020.js';
import {createEvents,VERSION} from '../sdk/events.js';
import {negotiate,validate} from '../sdk/execution.js';
import {eventHost} from '../examples/native-worlds/events.mjs';
import config from '../examples/native-worlds/ramps.execution.json' with {type:'json'};
import hybrid from '../examples/native-worlds/ramps.hybrid.json' with {type:'json'};
import executionSchema from '../schema/execution.schema.json' with {type:'json'};
import eventsSchema from '../schema/events.schema.json' with {type:'json'};

const shape=new Ajv().compile(executionSchema);
const wire=new Ajv().compile(eventsSchema);
const read={version:VERSION,world:'ramps',op:'read'};
const emit=signal=>({...read,op:'emit',signal});

test('native execution defaults to local and never promotes to remote simulation',()=>{
  const options={online:true,allowRemote:true,device:['ramps.controller','events.v1'],server:['events.v1']};
  assert.ok(shape(config));
  assert.equal(negotiate(config,options).profile.delivery,'local');
  const request={...options,request:'beacon'};
  const selected=negotiate(config,request);
  assert.equal(selected.authority,'device');
  assert.equal(selected.profile.delivery,'events');
  for(const bad of [{requireServer:true},{online:false},{allowRemote:false},{server:[]},{device:['ramps.controller']}]){
    assert.throws(()=>negotiate(config,{...request,...bad}),/NO_EXECUTION_PROFILE/);
  }
  for(const change of [{simulation:'server'},{render:'server'},{server:[]}]){
    const bad={...config,authority:'either',profiles:[{...config.profiles[1],...change}]};
    assert.equal(shape(bad),false);
    assert.throws(()=>validate(bad),/INVALID_DELIVERY/);
  }
});

test('hybrid requires native prediction, permission and an authoritative state provider',()=>{
  const options={online:true,allowRemote:true,requireServer:true,request:'hybrid',
    device:['unity.character','unity.prediction'],server:['unified.v2']};
  assert.ok(shape(hybrid));
  const selected=negotiate(hybrid,options);
  assert.equal(selected.authority,'server');
  assert.equal(selected.profile.render,'device');
  assert.equal(selected.profile.delivery,'state');
  for(const bad of [{allowRemote:false},{online:false},{server:[]},{device:['unity.character']},
    {device:['unity.prediction']},{server:['events.v1']}]){
    assert.throws(()=>negotiate(hybrid,{...options,...bad}),/NO_EXECUTION_PROFILE/);
  }
  assert.throws(()=>negotiate(config,options),/UNKNOWN_PROFILE/);
  assert.throws(()=>negotiate(hybrid,{...options,request:'beacon'}),/UNKNOWN_PROFILE/);
});

test('events only accept declared signals and a route bound to a known fact',()=>{
  const spec={world:'ramps',signals:{light:'beacon-lit'}};
  assert.throws(()=>createEvents({...spec,portals:{pass:{requires:'missing',target:'a'}}}),/INVALID_EVENT_ROUTE/);
  const room=createEvents(spec);
  for(const invalid of [{...read,session:'a'},{...read,signal:'light'},{...read,op:'step'}, {...read,op:'emit'},
    {...emit('light'),actions:{}},{...emit('light'),x:0},{...emit('light'),facts:['beacon-lit']},
    {...emit('light'),portal:'gallery'},{...read,version:'v2'}]){
    assert.equal(wire(invalid),false);
    assert.throws(()=>room.handle(invalid),/EVENT_/);
  }
  assert.throws(()=>room.handle(emit('unknown')),/UNKNOWN_SIGNAL/);
  assert.throws(()=>room.handle({...read,world:'gallery'}),/EVENT_WORLD/);
  assert.deepEqual(room.handle(read).facts,[]);
});

test('independent clients share an idempotent event without a spatial session',async t=>{
  const server=await eventHost();
  t.after(()=>server.close());
  const post=async body=>{
    assert.ok(wire(body));
    const result=await fetch(server.url+'/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    assert.equal(result.status,200);
    const reply=await result.json();
    assert.ok(wire(reply));
    return reply;
  };
  assert.equal((await post(emit('pass'))).portal,'');
  const [a,b]=await Promise.all([post(emit('light')),post(emit('light'))]);
  assert.deepEqual(a,b);
  assert.equal(a.revision,1);
  assert.deepEqual(a.facts,['beacon-lit']);
  assert.deepEqual(await post(read),a);
  assert.equal((await post(emit('pass'))).portal,'gallery');
  assert.equal((await post(read)).portal,'');
  assert.equal((await fetch(server.url+'/v2/spatial')).status,409);
});
