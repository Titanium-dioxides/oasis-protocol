import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {components,bundle,readStory,writeStory,validate,serveUnified} from '../sdk/index.js';
import {inspect,customize} from '../hub/store.js';
import {topology} from '../sdk/registry.js';
import {gallery} from '../examples/unified/gallery.mjs';
import {replica} from '../sdk/unified.js';
import samples from '../examples/component-plans.json' with {type:'json'};
import schema from '../schema/components.schema.json' with {type:'json'};
import Ajv from 'ajv/dist/2020.js';

const plans=samples.map(({title,...plan})=>plan);
const check=new Ajv().compile(schema);
test('same composition examples as the Rust core; invalid dependencies are rejected',()=>{
  for(const plan of plans)assert(check(plan),JSON.stringify(check.errors));
  const [cinema,walk,guard,mixed]=plans.map(components.compile);
  assert(!cinema.player.has('action.move')&&walk.player.has('action.move'));
  assert(guard.npcs.get('keeper@1').has('npc.action')&&!guard.canTalk('keeper@1'));
  assert(!mixed.canTalk('keeper@1')&&mixed.canTalk('post@1')&&mixed.canTalk('guide@1'));
  for(const player of [['action.sprint'],['action.talk'],['npc.dialogue'],['action.jump','action.jump']]){
    assert(!check({...plans[0],player}));
    assert.throws(()=>components.compile({...plans[0],player}));
  }
  assert.throws(()=>components.compile({...plans[0],npcs:[{ref:'guide@1',components:['npc.ai']}]}),/AI_NEEDS_DIALOGUE/);
  assert.throws(()=>components.spatialLevel({composition:plans[2]}),/UNSUPPORTED_SPATIAL/);
});

const base=bundle('layers/starport').data;
function silent(){
  const story=readStory(base);
  for(const s of story.scenes){s.speaker='';s.reply='';}
  story.actors[0].mode='silent';
  Object.assign(story.scenes[0].events[0],{delay:2,actor:story.actors[0].ref});
  return story;
}

test('no NPC package needs neither guide nor dialogue grant; no voice peer is installed',()=>{
  const story=silent();
  story.actors=[];delete story.scenes[0].events[0].actor;
  const pkg=customize({story,title:'空港',author:'旅人',entry:'去空港',id:'empty_port'});
  assert.equal(inspect(pkg).npcs,0);
  const {world,experience}=pkg.data;
  assert.deepEqual(world.capabilities,[]);
  assert.equal(experience.dialogue,undefined);
  assert.deepEqual(experience.composition.player,['action.choose']);
  const {permissions}=topology([pkg]);
  assert(!permissions.voice.empty_port&&!permissions.empty_port.voice);
  const restored=readStory(pkg.data);
  restored.actors.push({ref:'post@1',role:'邮差',name:'小满',intro:'你好',hint:'寄信',mode:'scripted'});
  assert.equal(validate(writeStory(pkg.data,restored)).experience.dialogue.intro,'你好');
  world.usage.allowed=world.usage.allowed.filter(x=>x!=='local-dialogue');
  validate(pkg.data);
  assert.throws(()=>writeStory(pkg.data,restored),/授权/);
});

test('timers preserve the action actor; choice and dialogue capabilities cannot be invented',()=>{
  const data=validate(writeStory(base,silent()));
  assert.equal(data.world.rules.actions.fold.actor,'sailor');
  assert.equal(readStory(data).scenes[0].events[0].actor,'sailor@1');
  assert.deepEqual(data.experience.composition.npcs[0].components,['npc.action']);
  for(const edit of [
    d=>d.experience.composition.player.push('action.talk'),
    d=>d.world.rules.actions.east.actor='sailor',
    d=>d.experience.screens.ready.speaker='sailor@1',
    d=>d.world.rules.actions.fold.actor='ticket'
  ]){
    const copy=structuredClone(data);edit(copy);assert.throws(()=>validate(copy));
  }
  const story=silent();story.actors[0].mode='ai';
  const mixed=validate(writeStory(base,story));
  assert.deepEqual(mixed.experience.composition.npcs[0].components,['npc.action','npc.dialogue','npc.ai']);
});

const name=process.platform==='win32'?'oasis-runtime.exe':'oasis-runtime';
const native=['target/components-native/release/','target/release/'].map(p=>p+name).find(p=>existsSync(p));
for(const backend of ['js','rust'])test('explicit observe-only plan overrides movement settings on '+backend,
  {skip:backend==='rust'&&!native},async t=>{
    let now=0;
    const series={...gallery,levels:gallery.levels.map(s=>({...s,composition:plans[0]}))};
    const app=await serveUnified({series,backend,executable:native,now:()=>now});
    t.after(()=>app.close());
    const remote=await (await fetch(app.url+'/.well-known/oasis-unified.json')).json();
    assert.deepEqual(remote.worlds[0].composition,plans[0]);
    const client=replica();
    async function send(op,params){
      const r=await fetch(app.url+'/v2/spatial',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify(client.command(op,params))});
      const body=await r.json();
      assert.ok(r.ok,body.error);return client.apply(body);
    }
    const initial=await send('enter',{level:0});
    assert(!initial.settings.capabilities.includes('action.move'));
    for(let seq=1;seq<=4;seq++){
      now+=100;
      const state=await send('step',{session:initial.session,seq,actions:{x:0,z:-1,yaw:0,jump:true,sprint:true,crouch:true}});
      assert.equal(state.self.z,initial.self.z);
      assert(!state.self.motion.air);assert.equal(state.self.motion.low,0);
    }
  });
