import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {aiDialogue,dialogueMemory,npcContext} from '../src/npc-dialogue.js';
import {bundle,readStory,validate,writeStory} from '../sdk/index.js';
import {inspect,customize} from '../hub/store.js';

const base=bundle('layers/starport').data;
function example(){
  const story=readStory(base);
  Object.assign(story.actors[0],{mode:'ai',persona:'习惯用星光打比方。'});
  return story;
}
function message(){
  const part=writeStory(base,example()).experience;
  const person=part.npcs[0];
  return {character:person.ref,facts:{phase:'waiting'},utterance:'你好',
    context:npcContext(part,person,'迟星','waiting',[])};
}
async function fixture(t,handle){
  const server=createServer(async(req,res)=>{
    let raw='';for await(const chunk of req)raw+=chunk;
    handle(JSON.parse(raw),res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>{server.closeAllConnections();server.close();});
  return 'http://127.0.0.1:'+server.address().port;
}

test('AI opt-in survives package validation and only carries creator-defined persona',()=>{
  const pkg=customize({story:example(),id:'post',author:'创作者',title:'星光',entry:'登船',intro:'我是迟星。',hint:'请登船。'});
  assert.equal(inspect(pkg).aiCount,1);
  assert.equal(readStory(pkg.data).actors[0].persona,example().actors[0].persona);
  assert.equal(pkg.data.world.capabilities[0].timeout_ms,8500);
  const data=validate(writeStory(base,example()));
  for(const invalid of [{mode:'none'},{persona:'长'.repeat(601)},{url:'https://example.invalid'},{apiKey:'unused'}]){
    const copy=structuredClone(data);
    Object.assign(copy.experience.npcs[0],invalid);
    assert.throws(()=>validate(copy));
  }
  assert(!JSON.stringify(message().context).includes(base.experience.screens.orbit.line));
});

test('short memory stays separate, drops older turns and expires after inactivity',()=>{
  let now=0;
  const memory=dialogueMemory(()=>now);
  for(let i=0;i<5;i++)memory.remember('a/1/npc','q'+i,'a'+i);
  assert.deepEqual(memory.read('a/1/npc').map(t=>t.question),['q2','q3','q4']);
  for(const key of ['b/1/npc','a/2/npc','a/1/other'])assert.deepEqual(memory.read(key),[]);
  now+=15*60*1000;
  assert.deepEqual(memory.read('a/1/npc'),[]);
});

test('custom model receives role and current context, actions are rejected',async t=>{
  const input=message();
  let body,extra=false;
  const url=await fixture(t,(data,res)=>{
    body=data;
    res.end(JSON.stringify({line:'欢迎来信。',emotion:'warm',...(extra?{action:'east'}:{})}));
  });
  const result=await aiDialogue(input,'starport',url,AbortSignal.timeout(1500),{});
  assert.equal(result.line,'欢迎来信。');
  assert.deepEqual(body,input);
  assert.equal(body.context.role,'星图领航员');
  extra=true;
  await assert.rejects(aiDialogue(input,'starport',url,AbortSignal.timeout(1500),{}),/BAD_MODEL_OUTPUT/);
});

test('missing, malformed, empty, oversized and timed-out replies do not become dialogue',async t=>{
  const input=message();
  const env={OASIS_CHAT_MODEL_starport:'fixture'};
  await assert.rejects(aiDialogue(input,'other',null,undefined,env),/NO_MODEL/);
  let content='';
  env.OASIS_CHAT_URL=await fixture(t,(_,res)=>{
    if(content==='wait')return;
    res.end(JSON.stringify({choices:[{message:{content}}]}));
  });
  for(content of [null,'  ',{action:'east'},'字'.repeat(601)]){
    await assert.rejects(aiDialogue(input,'starport',null,AbortSignal.timeout(1000),env),/BAD_MODEL_OUTPUT/);
  }
  content='wait';
  await assert.rejects(aiDialogue(input,'starport',null,AbortSignal.timeout(50),env),{name:'TimeoutError'});
});
