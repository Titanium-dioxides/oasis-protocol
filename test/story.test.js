import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {bundle,readStory,writeStory,validate,scriptedLine} from '../sdk/index.js';
import {customize,inspect} from '../hub/store.js';
import {Station,digest} from '../src/federation.js';

const source=bundle('layers/starport').data;
function createStory(){
  const story=readStory(source);
  story.actors.push({ref:'post@1',name:'小满',role:'邮差',intro:'我是小满。',hint:'看看邮戳。'});
  const first=story.scenes[0];
  first.speaker='post@1';first.reply='这封信在等你。';
  first.events[0].delay=2;
  return story;
}

test('legacy imports, cast identity, scripted answers, checksummed package round trip',()=>{
  const story=createStory();
  const pkg=customize({story,id:'sea_post',author:'夜班',entry:'去寄信',title:'海上邮局',intro:'迟星在此。',hint:'向东走。'});
  const {experience:e,world:w}=pkg.data;
  assert.equal(inspect(pkg).endings,2);
  assert.equal(inspect(pkg).npcs,2);
  assert.equal(pkg.sha256,digest(pkg.data));
  assert(w.snapshot.refs.includes('post@1'));
  assert.equal(scriptedLine(e,'waiting','post@1','你是谁'),'我是小满。');
  assert.equal(scriptedLine(e,'waiting','post@1','提示'),'这封信在等你。');
  assert.equal(scriptedLine(e,'waiting','sailor@1','提示'),'向东走。');
  assert.equal(scriptedLine(e,'ready','post@1','提示'),'看看邮戳。');
  assert.equal(scriptedLine(e,'ready','sailor@1','提示'),source.experience.dialogue.ready);
  assert.deepEqual(readStory(writeStory(pkg.data,readStory(pkg.data))),readStory(pkg.data));
  assert.equal(source.experience.npcs,undefined);
  assert.equal(source.world.entries.length,4);
});

test('timer persists through restart, cannot be chosen, runs once per arrival and respects phase',t=>{
  const dir=mkdtempSync(join(tmpdir(),'oasis-timer-'));
  const file=join(dir,'world.sqlite'),run='a'.repeat(32);
  const {world,experience}=validate(writeStory(source,createStory()));
  let now=500;
  const open=()=>new Station(file,world,()=>now,experience.policy);
  let node=open();
  t.after(()=>{node.close();rmSync(dir,{recursive:true,force:true});});
  const ticket={run,from:'skypier',to:'starport',subject:'traveler@1',souvenir:'ticket@1',at:'main@3',source:'source'};
  const pass={...ticket,transfer:digest(ticket)};
  node.arrive('skypier',pass);
  assert.throws(()=>node.choose(run,'fold','main@1'),/PLAYER_ACTION/);
  assert.throws(()=>node.choose(run,'west','main@1'),/PRECONDITION/);
  now=2000;
  node.close();node=open();
  node.arrive('skypier',pass);
  assert.equal(node.tick(run).facts.phase,'waiting');
  now=2500;
  assert.equal(node.tick(run).facts.phase,'ready');
  assert.equal(node.tick(run).at,'main@2');
  assert.equal(node.snapshot(run).timer,undefined);
  node.choose(run,'west','main@2');
  assert.equal(node.tick(run).facts.phase,'orbit');
  assert.deepEqual(node.snapshot(run).pkg.branches[0].events.map(e=>e.action),['arrive','fold','west']);
});

test('all paths entering a timed scene arm the same transition',()=>{
  const story=createStory(),[first,ready,dawn]=story.scenes;
  delete first.events[0].delay;
  first.events.push({id:'skip',label:'跳过',to:ready.id});
  ready.events=[{id:'wait',label:'等日出',to:dawn.id,delay:1}];
  story.scenes.pop();
  const {experience:e}=validate(writeStory(source,story));
  assert.deepEqual(e.policy.after,{fold:{action:'wait',delay_ms:1000},skip:{action:'wait',delay_ms:1000}});
  assert.deepEqual(e.policy.choices,['fold','skip']);
});

test('refuse unreachable scenes, trapped cycles, invalid NPCs, ambiguous triggers and forged schedules',()=>{
  for(const edit of [
    t=>t.scenes[0].events[0].to='unknown',
    t=>t.scenes[0].speaker='traveler@1',
    t=>t.scenes[0].events[0].delay=0,
    t=>t.scenes[0].events[0].delay=1.25,
    t=>t.scenes[1].events[0].delay=1,
    t=>t.scenes[1].events[0].id='arrive',
    t=>t.scenes[1].events.pop(),
    t=>t.scenes[2].events.push({id:'stuck',label:'循环',to:'dawn'}),
    t=>t.actors[1].ref=t.actors[0].ref,
    t=>t.actors[1].name=t.actors[0].name
  ]){
    const story=createStory();edit(story);
    assert.throws(()=>writeStory(source,story));
  }
  for(const edit of [
    e=>e.policy.choices.push('fold'),
    e=>e.policy.after.arrive.delay_ms++,
    e=>delete e.policy.after.arrive,
    e=>e.screens.waiting.auto.action='east',
    e=>e.npcs[1].ref='traveler@1',
    e=>delete e.screens.waiting.speaker
  ]){
    const data=writeStory(source,createStory());edit(data.experience);
    assert.throws(()=>validate(data));
  }
})
