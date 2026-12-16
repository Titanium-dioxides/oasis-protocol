import {fixedClock,negotiate,VERSION} from '../../sdk/execution.js';
import execution from './sail.execution.json' with {type:'json'};

export const device=['sail.canvas-v1','sail.physics-v1','sail.snapshot-v1'];
export const host=['sail.physics-v1','sail.snapshot-v1'];
export const choose=options=>negotiate(execution,options);
export const neutral=()=>({axis:[0,0],target:null,boost:false});
export function validInput(input){
  const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
  if(!obj(input)||Object.keys(input).length!==3)return false;
  const {axis,target,boost}=input;
  return Array.isArray(axis)&&axis.length===2&&axis.every(n=>Number.isFinite(n)&&Math.abs(n)<=1)
    &&typeof boost==='boolean'&&(target===null||obj(target)&&Object.keys(target).length===2&&
      Number.isFinite(target.x)&&target.x>=0&&target.x<=960&&Number.isFinite(target.y)&&target.y>=0&&target.y<=540);
}

// Both hosts hold the last command until the next sample. Only the host supplies time.
export function simulation(s,tick,now){
  let held=neutral();
  const clock=fixedClock(now,dt=>tick(s,dt,held.target,held.axis,held.boost));
  return (at,input)=>{
    if(!validInput(input))throw Error('INVALID_INPUT');
    const steps=clock.until(at);
    held=input;
    return steps;
  };
}

export function snapshot(s){
  const {time,boat,energy,lights,beacon,phase,collisions}=s;
  return {time,boat:{...boat},energy,lights:[...lights],beacon:{...beacon},phase,collisions,done:!!s.done};
}

async function request(body,signal){
  const init=body?{method:'POST',body:JSON.stringify({version:VERSION,...body}),keepalive:body.op==='leave'}:{};
  const res=await fetch('/execution',{...init,signal:signal?AbortSignal.any([signal,AbortSignal.timeout(3000)]):AbortSignal.timeout(3000)});
  const reply=await res.json();
  if(!res.ok||reply.version!==VERSION)throw Error(reply.error||'VERSION_MISMATCH');
  return reply;
}

export async function selectSail(mode){
  const requestId=mode||'auto';
  const caps={device:device.filter(id=>id!=='sail.canvas-v1'||document.createElement('canvas').getContext('2d'))};
  // No execution request or session allocation for local play.
  if(requestId!=='server')return choose({...caps,request:requestId});
  const start=performance.now();
  const offer=await request();
  const rttMs=Math.ceil(performance.now()-start);
  if(offer.world!=='sail')throw Error('WORLD_MISMATCH');
  return {...choose({...caps,request:requestId,online:true,allowRemote:true,server:offer.server,rttMs}),rttMs};
}

export function connectSail(s,rttMs,notice){
  const controller=new AbortController();
  let session,seq=0,busy=true,closed=false,last=-Infinity;
  const leave=()=>request({op:'leave',session}).catch(()=>{});
  function accept(reply){
    if(reply.seq!==seq||reply.session!==session||!reply.state)throw Error('INVALID_REPLY');
    const {time,boat,energy,lights,beacon,phase,collisions,done}=reply.state;
    Object.assign(s,{time,boat,energy,lights,beacon,phase,collisions,done});
    for(const id of reply.activated)if(s.locations.get(id)==='server')s.used.add(id);
  }
  async function send(input){
    busy=true;
    const start=performance.now();
    try{
      const opening=!session;
      const reply=await request(opening?{op:'open',world:'sail',profile:'server',device,rttMs}:
        {op:'input',session,seq:++seq,input},opening?undefined:controller.signal);
      if(opening)session=reply.session;
      if(closed){if(opening)leave();return;}
      accept(reply);
      notice('服务器模拟　·　本机绘制　·　'+Math.round(performance.now()-start)+' ms',false);
      busy=false;
    }catch{
      if(!closed)notice('连接中断，已暂停。重新开始可建立新会话。',true);
    }
  }
  notice('正在建立模拟会话…',false);
  send();
  return {
    sample(now,input){
      if(!closed&&!busy&&!s.done&&now-last>=1000/30){last=now;send(input);}
    },
    close(){closed=true;controller.abort();if(session)leave();}
  };
}
