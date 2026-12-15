import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {identity} from '../src/federation.js';
import {openPlayers} from '../src/player.js';
import {playerSigner} from '../sdk/identity.js';
import {startWorld} from '../src/runtime-world.js';
import {director} from '../atlas/director.js';
import {protocol} from '../client/spatial.js';
import archive from '../examples/runtime/afterglow.json' with {type:'json'};
import court from '../examples/runtime/stillwater.json' with {type:'json'};
import fleet from '../examples/runtime/fleet.json' with {type:'json'};

const profile={name:'远汐',tint:'#627cc2',sharing:[
  {world:archive.world,appearance:true,assets:['oasis/compass','oasis/tide-glass']},
  {world:court.world,appearance:false,assets:[]}
]};
const save={profile,revision:0};
const config={worlds:[archive.world,court.world],grants:fleet.grants,rewards:fleet.rewards};

test('a local player signs a single-use challenge for a specific operator and visit',t=>{
  let time=0;
  const keys=identity(),signer=playerSigner();
  const p=openPlayers({...config,keys,now:()=>time});
  t.after(()=>p.close());
  const challenge=p.challenge('first');
  assert.throws(()=>signer.sign(challenge,identity().publicKey,save),/IDENTITY_CHALLENGE/);
  const proof=signer.sign(challenge,keys.publicKey,save);
  const owner=p.identify('first',proof);
  assert.equal(owner.id,signer.id);
  assert.throws(()=>p.identify('first',proof),/IDENTITY_EXPIRED/);
  p.challenge('other');
  assert.throws(()=>p.identify('other',proof),/IDENTITY_INVALID/);
  const old=signer.sign(p.challenge('first'),keys.publicKey);
  time+=60000;
  assert.throws(()=>p.identify('first',old),/IDENTITY_EXPIRED/);
});

test('stale profile changes are rejected and consent defaults to private',t=>{
  const keys=identity(),signer=playerSigner();
  const p=openPlayers({...config,keys});
  t.after(()=>p.close());
  const put=update=>p.identify('a',signer.sign(p.challenge('a'),keys.publicKey,update));
  assert.throws(()=>put({revision:0,profile:{...profile,name:'<invalid>'}}),/PLAYER_PROFILE/);
  assert.throws(()=>put({revision:0,profile:{...profile,sharing:[{world:'unknown/site',appearance:true,assets:[]}]}}),/PLAYER_SHARING/);
  const first=put(save);
  assert.deepEqual(p.disclose(first,court.world,court.accept),{appearance:null,assets:[]});
  assert.deepEqual(p.disclose(first,archive.world,archive.accept).assets,['oasis/compass']);
  const second=put({revision:1,profile:{...profile,sharing:[]}});
  assert(!p.current(first));assert(p.current(second));
  assert.deepEqual(p.disclose(second,archive.world,archive.accept),{appearance:null,assets:[]});
  assert.throws(()=>put(save),/PROFILE_CONFLICT/);
});

test('awards survive restarts, are bound to one identity and follow operator policy',t=>{
  const dir=mkdtempSync(join(tmpdir(),'oasis-player-'));
  const keys=identity(),signer=playerSigner(),other=playerSigner();
  const options={...config,keys,dir};
  let store=openPlayers(options);
  t.after(()=>{store.close();rmSync(dir,{recursive:true,force:true});});
  const login=(who,update)=>store.identify('a',who.sign(store.challenge('a'),keys.publicKey,update));
  const a=login(signer,save);
  store.award(a,court.world);store.award(a,court.world);
  const receipt=store.wallet(a).receipts[0];
  assert.equal(signer.verifyAward(receipt,keys.publicKey).asset,'oasis/tide-glass');
  assert.throws(()=>other.verifyAward(receipt,keys.publicKey),/AWARD_SUBJECT/);
  assert.equal(store.wallet(login(other,save)).receipts.length,0);
  store.close();store=openPlayers(options);
  const restored=login(signer);
  assert.equal(restored.id,a.id);assert.deepEqual(restored.profile,profile);
  assert.equal(store.wallet(restored).receipts.length,1);
  assert.deepEqual(store.disclose(restored,archive.world,archive.accept).assets,['oasis/compass','oasis/tide-glass']);
  store.close();store=openPlayers({...options,rewards:[]});
  assert.deepEqual(store.wallet(login(signer)).inventory,config.grants);
});

async function create(t){
  const keys=identity(),workers=[];
  for(const [node,spec] of [['archive',archive],['court',court]]){
    workers.push(await startWorld({...spec,spawn:{x:0,z:-12,yaw:0}},
      {node,keys:identity(),director:keys.publicKey}));
  }
  const d=director({...config,keys,start:archive.world,peers:workers.map(w=>w.peer)});
  t.after(async()=>{await d.close();await Promise.all(workers.map(w=>w.close()));});
  const send=(op,q={})=>d.handle({version:protocol,op,...q});
  const join=()=>send('enter',{engine:'three'});
  const login=(s,signer,update)=>signer.connect(d.handle,s.session,keys.publicKey,update);
  return {d,send,join,login};
}
const step=(s,seq=1)=>({session:s.session,frame:s.frame,x:0,z:0,yaw:0,seq,door:'cross'});

test('other players receive only the approved appearance and never a wallet or owner ID',async t=>{
  const {d,send,join,login}=await create(t);
  const signer=playerSigner();
  const a=await join(),b=await join();
  const owner=await login(a,signer,save);
  assert.deepEqual(owner.assets,['oasis/compass']);
  const visible=await send('step',step(b));
  assert.equal(visible.peers[0].name,profile.name);
  assert.equal(visible.peers[0].tint,profile.tint);
  for(const obj of [visible,d.report()]){
    assert(!JSON.stringify(obj).includes(signer.id));
    assert(!JSON.stringify(obj).includes(signer.publicKey));
    assert(!obj.wallet);
  }
  await login(a,signer,{revision:1,profile:{...profile,sharing:[]}});
  const hidden=await send('step',step(b,2));
  assert(!hidden.peers[0].name&&!hidden.peers[0].tint);
  assert.notEqual(hidden.peers[0].id,visible.peers[0].id);
  await assert.rejects(send('wallet',{session:b.session}),/IDENTITY_OWNER/);
});

test('control transfer preserves consent and rewards but does not delegate account editing',async t=>{
  const {send,join,login}=await create(t);
  const signer=playerSigner(),s=await join();
  await login(s,signer,save);
  const arrived=await send('use',step(s));
  assert.equal(arrived.world,court.world);assert.equal(arrived.identified,true);
  assert.deepEqual(arrived.assets,[]);assert(!arrived.self.name);
  const ticket=await send('handoff',{...step({...s,frame:arrived.frame},2),targetEngine:'godot'});
  const target=await send('redeem',{code:ticket.code,engine:'godot'});
  assert.equal(target.world,archive.world);
  assert.equal(target.self.name,profile.name);
  assert.deepEqual(target.assets,['oasis/compass','oasis/tide-glass']);
  assert.equal(target.traveller,s.traveller);
  assert(!JSON.stringify(target).includes(signer.id));
  for(const op of ['wallet','challenge','identify'])await assert.rejects(send(op,{session:target.session}),/IDENTITY_OWNER/);
  const restored=await login(await join(),signer);
  assert.equal(restored.wallet.receipts.length,1);
});

test('saving new permissions retires existing controllers and cancels old visits',async t=>{
  const {send,join,login,d}=await create(t);
  const signer=playerSigner(),first=await join(),next=await join();
  await login(first,signer,save);await login(next,signer);
  await login(next,signer,{revision:1,profile:{...profile,sharing:[]}});
  await assert.rejects(send('step',step(first)),/SPACE_EXPIRED/);
  d.sweep();
  const state=await send('step',step(next));
  assert(!state.self.name);assert.deepEqual(state.assets,[]);
});
