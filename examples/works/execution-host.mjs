import {randomUUID} from 'node:crypto';
import {VERSION} from '../../sdk/execution.js';
import {create,tick} from './engine.js';
import {choose,host,simulation,snapshot,validInput} from './sail.js';

const exact=(v,fields)=>Object.keys(v).length===fields.length&&fields.every(k=>Object.hasOwn(v,k));
const timeout=30000;
export function sailHost(work,now){
  const sessions=new Map();
  let pending=0,closed=false;
  function drop(id){
    const entry=sessions.get(id);
    if(entry){sessions.delete(id);void entry.s.close();}
  }
  function sweep(){
    const at=now();
    for(const [id,entry] of sessions)if(at-entry.last>=timeout)drop(id);
  }
  const offer={version:VERSION,world:work.id,server:host};
  async function handle(body,json){
    const fail=(status,error)=>json(status,{version:VERSION,error});
    if(!body||body.version!==VERSION)return fail(400,'VERSION_MISMATCH');
    sweep();
    if(body.op==='open'){
      if(!exact(body,['version','op','world','profile','device','rttMs'])||body.world!==work.id||
        body.profile!=='server'||!Array.isArray(body.device))return fail(400,'INVALID_OPEN');
      let selection;
      try{
        // Reported RTT is a quality hint. The host supplies its own authority and adapter policy.
        selection=choose({request:'server',device:body.device,server:host,online:true,allowRemote:true,requireServer:true,rttMs:body.rttMs});
      }catch{return fail(409,'INCOMPATIBLE_DEVICE');}
      if(sessions.size+pending>=64)return fail(503,'FULL');
      pending++;
      try{
        const s=await create(work,{selection,node:'server'});
        if(closed){await s.close();return fail(503,'CLOSED');}
        const session=randomUUID(),last=now();
        sessions.set(session,{s,last,advance:simulation(s,tick,last),seq:0,sent:new Set()});
        return json(200,{version:VERSION,session,seq:0,steps:0,state:snapshot(s),activated:[]});
      }finally{pending--;}
    }
    const {session,op,input,seq}=body;
    const entry=sessions.get(session);
    if(!entry)return fail(410,'SESSION_EXPIRED');
    if(op==='leave'&&exact(body,['version','op','session'])){
      drop(session);return json(200,{version:VERSION});
    }
    if(op!=='input'||!exact(body,['version','op','session','seq','input'])||!validInput(input)
      ||!Number.isSafeInteger(seq)||seq<1)return fail(400,'INVALID_INPUT');
    if(seq===entry.seq&&entry.command===JSON.stringify(input))return json(200,entry.reply);
    if(seq!==entry.seq+1)return fail(409,'SEQUENCE');
    entry.last=now();entry.seq=seq;
    const steps=entry.advance(entry.last,input);
    const activated=[...entry.s.used].filter(key=>!entry.sent.has(key));
    for(const key of activated)entry.sent.add(key);
    entry.command=JSON.stringify(input);
    entry.reply={version:VERSION,session,seq,steps,activated,state:snapshot(entry.s)};
    return json(200,entry.reply);
  }
  return {handle,offer,sweep,close(){closed=true;for(const id of sessions.keys())drop(id);}};
}
