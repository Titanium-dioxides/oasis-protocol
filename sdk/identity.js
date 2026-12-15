import {identity,requireThat as check,unpack} from '../src/federation.js';
import {PLAYER,playerId} from '../src/player.js';
import {protocol} from '../client/spatial.js';
export {PLAYER,playerId};

// Supply the expected operator key separately, e.g. from an approved directory.
export function playerSigner(keys=identity()){
  const id=playerId(keys.publicKey);
  function sign(c,audience,update){
    check(c.kind===PLAYER&&audience===c.audience&&typeof audience==='string'&&
      /^[0-9a-f]{32}$/.test(c.nonce)&&Number.isSafeInteger(c.expires),'IDENTITY_CHALLENGE');
    const payload={kind:PLAYER,nonce:c.nonce,expires:c.expires,audience,action:update?'save':'login'};
    if(update)Object.assign(payload,{revision:update.revision,profile:update.profile});
    return {publicKey:keys.publicKey,envelope:keys.pack(payload)};
  }
  async function connect(send,session,audience,update){
    const cmd={version:protocol,session};
    const c=await send({...cmd,op:'challenge'});
    return send({...cmd,op:'identify',proof:sign(c,audience,update)});
  }
  function verifyAward(receipt,issuer){
    const value=unpack(receipt,issuer);
    check(value.kind==='oasis-award/1'&&value.subject===id,'AWARD_SUBJECT');
    return value;
  }
  return {id,publicKey:keys.publicKey,sign,connect,verifyAward};
}
