import {DatabaseSync} from 'node:sqlite';
import {createHash,createPublicKey} from 'node:crypto';
import {join} from 'node:path';
import {unpack,requireThat as check} from './federation.js';
import {token,validAssets} from './runtime-world.js';

import {nameOK,colors} from './appearance.js';

export const PLAYER='oasis-identity/1.9.0';
export function playerId(key){
  check(typeof key==='string'&&/^[\w-]{59}$/.test(key),'PLAYER_KEY');
  const pub=createPublicKey({format:'der',type:'spki',key:Buffer.from(key,'base64url')});
  const der=pub.export({format:'der',type:'spki'});
  check(pub.asymmetricKeyType==='ed25519'&&der.toString('base64url')===key,'PLAYER_KEY');
  return 'oasis:uid:'+createHash('sha256').update(der).digest('hex');
}


// The player controls the key. Each operator keeps its own profile revisions and signed awards.
export function openPlayers({dir,keys,worlds,grants=[],rewards=[],now=Date.now}){
  const audience=keys.publicKey,requests=new Map();
  check(Array.isArray(rewards)&&rewards.every(r=>worlds.includes(r.world)&&validAssets([r.asset]))&&
    validAssets([...grants,...rewards.map(r=>r.asset)]),'REWARD_POLICY');
  const items=[...grants,...rewards.map(r=>r.asset)];
  const db=new DatabaseSync(dir?join(dir,'players.sqlite'):':memory:');
  db.exec(`CREATE TABLE IF NOT EXISTS people(
    id TEXT PRIMARY KEY, revision INTEGER NOT NULL, profile TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS awards(
    id TEXT NOT NULL, asset TEXT NOT NULL, receipt TEXT NOT NULL, PRIMARY KEY(id,asset));`);
  const read=db.prepare('SELECT revision,profile FROM people WHERE id=?');
  const create=db.prepare('INSERT INTO people VALUES(?,1,?)');
  const edit=db.prepare('UPDATE people SET revision=revision+1,profile=? WHERE id=? AND revision=?');
  const issue=db.prepare('INSERT OR IGNORE INTO awards VALUES(?,?,?)');
  const list=db.prepare('SELECT asset,receipt FROM awards WHERE id=? ORDER BY asset');
  const revisions=new Map();
  function sweep(){
    for(const [session,c] of requests)if(c.expires<=now())requests.delete(session);
  }
  function challenge(session){
    const c={kind:PLAYER,audience,nonce:token(),expires:now()+60000};
    requests.set(session,c);
    return {...c,worlds,grants,rewards,colors};
  }
  function validateProfile(profile){
    check(nameOK(profile?.name)&&colors.includes(profile.tint)&&Array.isArray(profile.sharing)&&
      profile.sharing.length<=worlds.length,'PLAYER_PROFILE');
    const used=new Set();
    const sharing=profile.sharing.map(rule=>{
      check(worlds.includes(rule?.world)&&!used.has(rule.world)&&typeof rule.appearance==='boolean'&&
        validAssets(rule.assets)&&rule.assets.every(a=>items.includes(a)),'PLAYER_SHARING');
      used.add(rule.world);
      return {world:rule.world,appearance:rule.appearance,assets:rule.assets};
    });
    return {name:profile.name,tint:profile.tint,sharing};
  }
  function identify(session,proof){
    const c=requests.get(session);
    requests.delete(session);
    check(c&&c.expires>now(),'IDENTITY_EXPIRED');
    let payload,id;
    try{
      id=playerId(proof.publicKey);
      payload=unpack(proof.envelope,proof.publicKey);
    }catch{throw Error('IDENTITY_INVALID');}
    check(payload.kind===PLAYER&&payload.audience===audience&&payload.nonce===c.nonce&&
      payload.expires===c.expires&&['login','save'].includes(payload.action),'IDENTITY_INVALID');
    let row=read.get(id);
    if(payload.action==='save'){
      check(payload.revision===(row?.revision??0),'PROFILE_CONFLICT');
      const profile=JSON.stringify(validateProfile(payload.profile));
      if(row)check(edit.run(profile,id,row.revision).changes===1,'PROFILE_CONFLICT');
      else create.run(id,profile);
      row=read.get(id);
    }
    check(row,'PLAYER_UNKNOWN');
    const player={id,revision:row.revision,profile:JSON.parse(row.profile),receipts:[]};
    syncReceipts(player);
    revisions.set(id,row.revision);
    return player;
  }
  function syncReceipts(player){
    const id=player.id;
    player.receipts=[];
    for(const item of list.all(id)){
      try{
        const receipt=JSON.parse(item.receipt),award=unpack(receipt,audience);
        if(award.kind==='oasis-award/1'&&award.subject===id&&award.asset===item.asset&&
          rewards.some(r=>r.world===award.world&&r.asset===award.asset))player.receipts.push({award,receipt});
      }catch{/* An unreadable receipt cannot confer any entitlement. */}
    }
  }
  function earned(player){
    return player.receipts.map(v=>v.award.asset);
  }
  function award(player,world){
    if(!player)return;
    for(const r of rewards){
      if(r.world!==world||earned(player).includes(r.asset))continue;
      const value={kind:'oasis-award/1',subject:player.id,world,asset:r.asset,at:now()};
      const receipt=keys.pack(value);
      if(issue.run(player.id,r.asset,JSON.stringify(receipt)).changes===1)
        player.receipts.push({award:value,receipt});
      else syncReceipts(player);
    }
  }
  function disclose(player,world,accept){
    if(!player)return {appearance:null,assets:grants.filter(a=>accept.includes(a))};
    const {name,tint,sharing}=player.profile;
    const policy=sharing.find(p=>p.world===world);
    const assets=[...grants,...earned(player)].filter(a=>policy?.assets.includes(a)&&accept.includes(a));
    return {appearance:policy?.appearance?{name,tint}:null,assets};
  }
  function wallet(player){
    syncReceipts(player);
    return {id:player.id,revision:player.revision,profile:player.profile,inventory:[...grants,...earned(player)],
      receipts:player.receipts.map(v=>v.receipt)};
  }
  return {challenge,identify,disclose,award,wallet,sweep,
    trim(active){for(const id of revisions.keys())if(!active.has(id))revisions.delete(id);},
    current:p=>!p||revisions.get(p.id)===p.revision,
    forget:session=>requests.delete(session),close:()=>db.close()};
}
