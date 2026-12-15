import {createHash} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {protocol} from '../client/spatial.js';
import {ENGINE_VIEW,engineView} from '../src/engine-view.js';
import {convert,intent,projector} from './interop.js';

const suite='oasis-conformance/1.7.0';
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

export function challenge(basis){
  const position=[2,1.6,-3],forward=[0,0,-1],shift=[0,0,24];
  const local=v=>convert(basis,v,{direction:true});
  const base={version:protocol,frame:'a',level:0,peers:[],seq:1,
    self:{x:1,z:-11.8,yaw:0},tiles:[1,2,3,4,5,6,7,8,70368744177661],seed:5};
  const second={...base,seq:2,tiles:[10,11,12,1,2,3,4,5,6],seed:2,self:{x:1,z:11.9,yaw:0}};
  const hall={version:protocol,frame:'b',level:1,peers:[{id:'p',x:2,z:4,yaw:0}],seq:3,seed:0,self:{x:0,z:9,yaw:Math.PI/2}};
  return {suite,basis,position,forward,shift,motion:local([0.6,0,-0.8]),look:local([-1,0,0]),
    frames:[base,second,second,base,hall,{...hall,level:2,seq:4,frame:'c',peers:[]}].map(frame=>engineView(frame))};
}

export function reference(basis,profile='scene'){
  if(!['math','scene'].includes(profile))throw Error('PROFILE');
  const c=challenge(basis);
  const output={suite,basis,profile,position:convert(basis,c.position),
    forward:convert(basis,c.forward,{direction:true}),shift:convert(basis,c.shift),
    input:intent(basis,c.motion,c.look)};
  if(profile==='scene'){
    const project=projector(basis);
    output.frames=c.frames.map(s=>{
      const r=project(s);
      return r&&{reset:r.reset,shift:r.shift,load:r.load.map(t=>String(t.key)),unload:r.unload.map(String),
        position:r.self.position,forward:r.self.forward,peers:r.peers.map(p=>p.id),
        doors:r.load.flatMap(t=>t.doors.map(d=>[String(t.key),d.id,d.base]))};
    });
  }
  return output;
}

// Compare only declared fields. Never echo input values (they could be sensitive).
export function certify(observed){
  const {basis,profile}=observed??{};
  if(!profile)throw Error('PROFILE');
  const expected=reference(basis,profile),errors=[];
  function compare(a,b,path){
    if(Array.isArray(a)){
      if(!Array.isArray(b)||a.length!==b.length)return errors.push(path+'.length');
      a.forEach((v,i)=>compare(v,b[i],path+'['+i+']'));
    }else if(a&&typeof a==='object'){
      if(!b||typeof b!=='object'||Array.isArray(b))return errors.push(path);
      for(const k of Object.keys(a))compare(a[k],b[k],path?path+'.'+k:k);
    }else if(typeof a==='number'?(!Number.isFinite(b)||Math.abs(a-b)>1e-4):a!==b)errors.push(path);
  }
  compare(expected,observed,'');
  return {suite,profile,basis,ok:errors.length===0,errors,sha256:hash(observed)};
}

export async function probe(server){
  const url=new URL(server);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash)
    throw Error('Expected a server origin');
  const origin=url.origin,checks=[];
  let session,seq=0,current;
  const check=(pass,id)=>{if(!pass)throw Error(id);checks.push(id);};
  async function post(input){
    const res=await fetch(origin+'/spatial',{method:'POST',redirect:'error',signal:AbortSignal.timeout(6000),
      headers:{origin,'content-type':'application/json'},
      body:JSON.stringify({version:protocol,sdk:ENGINE_VIEW,session,...input})});
    if(!res.ok)throw Error(input.op+' HTTP '+res.status);
    return res.json();
  }
  const step=async extra=>{
    current=await post({op:'step',frame:current.frame,known:current.sceneId,x:0,z:0,yaw:0,seq:++seq,...extra});
    if(current.sdk!==ENGINE_VIEW||current.version!==protocol||current.seq!==seq||current.session!==undefined)
      throw Error('SNAPSHOT');
    return current;
  };
  try{
    current=await post({op:'enter',level:0});
    session=current.session;
    check(typeof session==='string'&&session.length>0&&current.sdk===ENGINE_VIEW&&current.level===0&&
      current.regions?.length===9&&new Set(current.regions.map(r=>r.key)).size===9&&
      current.regions.every(r=>typeof r.key==='string'&&!r.bounded&&r.blocks.length&&Array.isArray(r.doors)),'enter');
    const start=current;
    await step({z:-1});
    check(!current.regions&&current.sceneId===start.sceneId,'ack');
    await wait(150);
    await step({known:''});
    check(current.self.z<start.self.z&&current.regions?.length===9&&current.sceneId===start.sceneId,'move-and-resend');
    await step({op:'assist'});
    check(current.frame!==start.frame&&current.level===1&&current.regions?.[0]?.bounded&&
      current.regions[0].doors.some(d=>d.id==='baths'),'concourse');
    await step({op:'assist'});
    check(current.level===0&&current.sceneId!==start.sceneId&&current.regions?.length===9,'return');
  }finally{
    if(session)check((await post({op:'leave'})).left===true,'leave');
  }
  return {suite,profile:'host',ok:true,checks};
}
