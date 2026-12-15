import {callDiscovered,discover,requireThat as check} from '../src/federation.js';
import {negotiate,validate} from '../sdk/interop.js';
import {address,checkKey} from '../sdk/registry.js';
import {RUNTIME,localDevice,token,validAssets,validId} from '../src/runtime-world.js';
import {protocol} from '../client/spatial.js';
import {ENGINE_VIEW} from '../src/engine-view.js';

const deviceOf=q=>q.device?validate(q.device,'device'):localDevice(q.engine??'godot');
const knownError=e=>['SPACE_FULL','SPACE_EXPIRED','STALE_INPUT','ADMISSION'].includes(e.message);
export function director({keys,peers,start,grants=[],now=Date.now}){
  check(validAssets(grants)&&Array.isArray(peers)&&peers.length&&peers.length<=64,'FLEET');
  const me={keys,node:'director'},sessions=new Map(),tickets=new Map(),pool=[],events=[];
  const claimed=new Map();
  const meter={arrivals:0,transfers:0,handovers:0};
  const event=(kind,node)=>{events.unshift({kind,node,time:now()});events.length=Math.min(events.length,24);};
  for(const peer of peers){
    address(peer.url);checkKey(peer.publicKey);
    check(validId(peer.node)&&peer.node!==me.node&&typeof peer.world==='string'&&/^[a-f0-9]{64}$/.test(peer.release)&&
      !pool.some(p=>p.peer.node===peer.node||p.peer.url===peer.url||
        p.peer.world===peer.world&&p.peer.release!==peer.release),'INVALID_PEER');
    pool.push({peer:{...peer},pending:0});
  }
  check(peers.some(p=>p.world===start),'NO_START');

  async function refresh(p){
    if(p.scanning)return p.scanning;
    p.scanning=(async()=>{
      const t=performance.now();
      try{
        const info=await discover(p.peer,AbortSignal.timeout(1100));
        const {load,room}=info;
        check(info.profile===RUNTIME&&room.manifest.world===p.peer.world&&room.manifest.revision===p.peer.release&&
          validAssets(room.accept)&&['join','move','release'].every(s=>info.services.includes(s)),'WORLD_MISMATCH');
        validate(room.manifest,'world');
        check([load.active,load.capacity,load.budget,load.cost,load.slots].every(Number.isSafeInteger)&&
          load.active>=0&&load.cost>0&&load.active<=load.slots&&load.slots>0&&
          load.slots===Math.min(load.capacity,Math.floor(load.budget/load.cost)),'BAD_LOAD');
        if(!p.info)event('online',p.peer.node);
        p.info=info;p.ms=Math.round(performance.now()-t);
      }catch{
        if(p.info)event('offline',p.peer.node);
        p.info=null;
      }
    })().finally(()=>{p.scanning=null;});
    return p.scanning;
  }
  const scan=()=>Promise.all(pool.map(refresh));
  function report(){
    return {format:RUNTIME,...meter,events:events.slice(),instances:pool.map(p=>{
      const {node,world}=p.peer;
      const online=Boolean(p.info&&p.info.expires>Date.now());
      return {node,world,online,pending:p.pending,...(online?{ms:p.ms,...p.info.load,title:p.info.room.title,
        engines:p.info.room.manifest.clients.map(c=>c.engine),exits:p.info.room.manifest.exits}: {})};
    })};
  }
  async function rpc(p,op,input){
    if(!p.info||p.info.expires<=Date.now()+100)await refresh(p);
    check(p.info,'WORLD_OFFLINE');
    let r;
    try{r=await callDiscovered(me,p.peer,p.info,op,{...input,revision:p.peer.release},AbortSignal.timeout(1250));}
    catch{p.info=null;throw Error('WORLD_OFFLINE');}
    if(r.error)throw Error(knownError(r)?r.error:'WORLD_REJECTED');
    return r;
  }
  async function release(place){
    const {instance,visit}=place;
    try{await rpc(instance,'release',{visit});}
    catch{event('release-timeout',instance.peer.node);} // Independent leases expire at the worker.
  }
  function visible(s,known){
    const {regions,sceneId,level,frame,world,title,near,hint,self,peers}=s.view;
    return {version:protocol,sdk:ENGINE_VIEW,seed:0,sceneId,level,frame,world,title,near,hint,self,peers,
      seq:s.seq,traveller:s.traveller,assets:s.assets,instance:s.instance.peer.node,
      engine:s.choice.engine,basis:s.choice.basis,...(known===sceneId?{}:{regions})};
  }
  async function assign(s,world,device){
    const group=pool.filter(p=>p.peer.world===world);
    check(group.length,'NO_ROUTE');
    await Promise.all(group.map(refresh));
    const candidates=[];
    let online=false,compatible=false,full=false;
    for(const p of group){
      if(!p.info)continue;
      online=true;
      let choice;
      try{choice=negotiate(p.info.room.manifest,device,'entry');}catch{continue;}
      if(!choice.ok)continue;
      compatible=true;
      const {slots,active,cost}=p.info.load;
      if(active+p.pending>=slots){full=true;continue;}
      candidates.push({instance:p,choice,score:(active+p.pending)/slots,cost});
    }
    candidates.sort((a,b)=>a.score-b.score||a.cost-b.cost||a.instance.peer.node.localeCompare(b.instance.peer.node));
    for(const {instance:p,choice} of candidates){
      if(!p.info)continue;
      const {active,slots}=p.info.load;
      if(active+p.pending>=slots){full=true;continue;}
      const visit=token(),assets=grants.filter(a=>p.info.room.accept.includes(a));
      const place={instance:p,visit};
      p.pending++;
      try{
        const view=await rpc(p,'join',{visit,traveller:s.traveller,assets,entrance:choice.entrance});
        check(view.traveller===s.traveller&&JSON.stringify(view.assets)===JSON.stringify(assets)&&
          view.world===world&&view.sceneId===p.peer.release&&view.regions?.length===1&&view.frame,'BAD_ADMISSION');
        return {...place,choice,view,assets,device,wire:0};
      }catch(e){
        if(e.message==='SPACE_FULL')full=true;
        else await release(place);
      }finally{p.pending--;}
    }
    throw Error(!online?'WORLD_OFFLINE':!compatible?'NO_CLIENT':full?'SPACE_FULL':'WORLD_OFFLINE');
  }

  function discardTicket(s){
    tickets.delete(s.code);
    s.code=null;
  }
  async function move(s,q){
    const {frame,x,z,yaw,known}=q;
    check([x,z,yaw].every(Number.isFinite)&&Math.abs(x)<=1&&Math.abs(z)<=1&&Math.abs(yaw)<=Math.PI+.001,'SPATIAL_INPUT');
    const input={visit:s.visit,frame,seq:++s.wire,x,z,yaw,known:s.view.sceneId};
    const view=await rpc(s.instance,'move',input);
    check(view.frame===s.view.frame&&view.world===s.view.world&&view.sceneId===s.view.sceneId,'BAD_SNAPSHOT');
    s.view={...view,regions:s.view.regions};
    return visible(s,known);
  }
  async function transfer(s,edge,device,redeem){
    const prior={instance:s.instance,visit:s.visit};
    const dest=await assign(s,edge.to,device);
    const oldSession=s.session;
    Object.assign(s,dest,{last:now()});
    discardTicket(s);
    if(redeem){
      claimed.set(oldSession,now()+30000);
      sessions.delete(oldSession);s.session=token();s.seq=0;sessions.set(s.session,s);
      meter.handovers++;
    }
    meter.transfers++;event('transfer',s.instance.peer.node);
    await release(prior);
    return {...visible(s),...(redeem?{session:s.session}:{})};
  }
  async function handle(q){
    check(q?.version===protocol&&(q.sdk===undefined||q.sdk===ENGINE_VIEW),'ENGINE_VERSION');
    const {op}=q;
    if(op==='enter'){
      const s={traveller:token(),session:token(),seq:0};
      Object.assign(s,await assign(s,start,deviceOf(q)),{last:now()});
      sessions.set(s.session,s);meter.arrivals++;
      return {...visible(s),session:s.session};
    }
    if(op==='watch'){
      const s=sessions.get(q.session);
      return {state:claimed.get(q.session)>now()?'claimed':s&&tickets.get(s.code)?.expires>now()?'pending':'expired'};
    }
    const ticket=op==='redeem'?tickets.get(q.code):null;
    if(op==='redeem')check(ticket&&ticket.expires>now(),'HANDOFF_EXPIRED');
    const s=sessions.get(ticket?.session??q.session);
    check(s&&now()-s.last<30000,'SPACE_EXPIRED');
    check(!s.busy,'BUSY');
    s.busy=true;
    try{
      if(ticket){
        check(ticket.engine===q.engine&&ticket.frame===s.view.frame&&s.view.near===ticket.edge.id,'HANDOFF_MISMATCH');
        // One controller can claim this visit. Keep ownership on the source until admission succeeds.
        await move(s,{frame:s.view.frame,x:0,z:0,yaw:s.view.self.yaw});
        check(s.view.near===ticket.edge.id&&ticket.expires>now(),'HANDOFF_EXPIRED');
        return await transfer(s,ticket.edge,ticket.device,true);
      }
      if(op==='cancel'){discardTicket(s);return {cancelled:true};}
      if(op==='leave'){
        sessions.delete(s.session);discardTicket(s);
        await release(s);return {left:true};
      }
      check(['step','use','handoff'].includes(op)&&Number.isSafeInteger(q.seq)&&q.seq>0,'SPATIAL_INPUT');
      if(q.seq<=s.seq||q.frame!==s.view.frame)return visible(s,q.known);
      s.seq=q.seq;
      const state=await move(s,op==='step'?q:{...q,x:0,z:0});
      s.last=now();
      if(op==='step'){
        if(q.x||q.z||!state.near)discardTicket(s);
        return state;
      }
      const edge=s.instance.info?.room.manifest.exits.find(e=>e.id===state.near);
      check(edge&&edge.id===q.door,'TOO_FAR');
      if(op==='use')return await transfer(s,edge,s.device,false);
      const device=localDevice(q.targetEngine);
      discardTicket(s);
      s.code=token();
      const expires=now()+20000;
      tickets.set(s.code,{engine:q.targetEngine,session:s.session,edge,device,frame:state.frame,expires});
      return {code:s.code,expires,world:edge.to,engine:q.targetEngine};
    }finally{s.busy=false;}
  }
  function sweep(){
    for(const [id,end] of claimed)if(end<=now())claimed.delete(id);
    for(const [code,t] of tickets)if(t.expires<=now())tickets.delete(code);
    for(const [key,s] of sessions)if(!s.busy&&now()-s.last>=30000){
      discardTicket(s);sessions.delete(key);
    }
  }
  return {handle,report,scan,sweep,async close(){
    const remaining=[...sessions.values()];sessions.clear();tickets.clear();
    await Promise.all(remaining.map(release));
  }};
}
