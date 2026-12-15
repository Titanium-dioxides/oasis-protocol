import {randomBytes} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {identity,digest,authorize,requireThat as check} from './federation.js';
import {doorway,walk,protocol} from '../client/spatial.js';
import {INTEROP,validate} from '../sdk/interop.js';
import {checkKey} from '../sdk/registry.js';
import {profile,validate as validateSettings} from '../sdk/settings.js';
import {ENGINE_VIEW} from './engine-view.js';

export const RUNTIME='oasis-runtime/1.8.0';
export const token=()=>randomBytes(16).toString('hex');
import {validAppearance} from './appearance.js';
const services=['join','move','release','present'];
const engineBasis={three:'y-up-neg-z-m',godot:'y-up-neg-z-m',unity:'y-up-pos-z-m',unreal:'z-up-pos-x-cm'};
export const validId=id=>typeof id==='string'&&/^[a-z][a-z0-9_-]{0,47}$/.test(id);
const label=s=>typeof s==='string'&&s.trim().length>0&&s.length<=64;
const number=(v,n)=>Number.isFinite(v)&&Math.abs(v)<=n;
const count=(v,n)=>Number.isInteger(v)&&v>0&&v<=n;
export const validAssets=list=>Array.isArray(list)&&list.length<=32&&new Set(list).size===list.length&&
  list.every(a=>typeof a==='string'&&/^[a-z][a-z0-9_-]{0,47}\/[a-z][a-z0-9_-]{0,47}$/.test(a));

export function runtimeKeys(dir,node){
  check(validId(node),'NODE');
  mkdirSync(dir,{recursive:true,mode:0o700});
  const path=join(dir,node+'.pem');
  if(!existsSync(path))writeFileSync(path,identity().pem(),{flag:'wx',mode:0o600});
  return identity(readFileSync(path));
}

// The revision covers the actual layout and the admission policy, not the instance size.
export function describeWorld(spec){
  const {world,title,theme,spawn,doors,blocks,accept,clients}=spec;
  check(spec.format===RUNTIME&&label(title)&&[1,2].includes(theme)&&validAssets(accept),'BAD_WORLD');
  check(number(spawn?.x,12)&&number(spawn.z,12)&&number(spawn.yaw,Math.PI),'BAD_SPAWN');
  check(Array.isArray(blocks)&&blocks.length<=100&&blocks.every(b=>
    ['column','bench','wing'].includes(b.type)&&number(b.x,13)&&number(b.z,13)&&
    number(b.w,26)&&number(b.d,26)&&b.w>0&&b.d>0&&Math.abs(b.x)+b.w/2<=13&&Math.abs(b.z)+b.d/2<=13),'BAD_BLOCK');
  const open=(x,z)=>blocks.every(b=>Math.abs(x-b.x)>=b.w/2+.32||Math.abs(z-b.z)>=b.d/2+.32);
  check(open(spawn.x,spawn.z),'BLOCKED_SPAWN');
  check(Array.isArray(doors)&&doors.length<=7&&doors.every((d,i)=>
    label(d.title)&&label(d.label)&&number(d.x,11.5)&&open(d.x,-12)&&
    doors.slice(0,i).every(p=>Math.abs(d.x-p.x)>=3.2)),'BAD_DOOR');
  if(spec.settings!==undefined){
    const settings=validateSettings(spec.settings);
    check(settings.world===world&&['action.move','action.activate'].every(c=>settings.capabilities.includes(c))&&
      settings.capabilities.every(c=>!c.startsWith('action.')||
      ['action.look','action.move','action.activate'].includes(c)),'UNSUPPORTED_WORLD_SETTINGS');
  }
  const revision=digest(spec);
  check(Array.isArray(clients)&&clients.every(c=>Object.hasOwn(engineBasis,c)),'BAD_CLIENT');
  const controls=['action.move','action.activate','input.keyboard','input.gamepad','input.touch','output.visual'];
  const manifest=validate({format:INTEROP,kind:'world',world,profile:protocol,revision,entrances:['entry'],
    exits:doors.map(({id,to})=>({id,to,entrance:'entry'})),needs:[['action.move'],['action.activate'],
      ['input.keyboard','input.touch','input.gamepad'],['output.visual']],optional:[],
    clients:clients.map(engine=>{
      const delivery=engine==='three'?'embedded':'native';
      return {id:engine,engine,revision,basis:engineBasis[engine],delivery,
        build:digest([ENGINE_VIEW,engine]),requires:['delivery.'+delivery,'runtime.'+engine],supports:controls};
    })});
  return {manifest,title,accept};
}

export function localDevice(engine){
  check(Object.hasOwn(engineBasis,engine),'NO_CLIENT');
  return {format:INTEROP,kind:'device',profiles:[protocol],prefer:[engine],approved:[digest([ENGINE_VIEW,engine])],
    capabilities:['delivery.'+(engine==='three'?'embedded':'native'),'runtime.'+engine,
      'action.move','action.activate','input.keyboard','output.visual']};
}

export function createRoom(spec,{capacity=16,budget=16,cost=1,now=Date.now,ttl=30000}={}){
  const info=describeWorld(spec);
  check(count(capacity,512)&&count(budget,100000)&&count(cost,budget),'BAD_BUDGET');
  const slots=Math.min(capacity,Math.floor(budget/cost));
  const {blocks,doors,spawn,theme}=spec;
  const map={width:13,depth:13,height:9,level:theme,blocks,
    doors:doors.map(({id,title,label,x,to})=>({id,title,label,x,to,z:-13}))};
  const sceneId=info.manifest.revision;
  const settings=spec.settings??profile(spec.world,['action.move','action.look','action.activate','camera.fov']);
  const region={key:'0',bounded:true,x:0,z:0,w:26,d:26,h:9,blocks,doors:map.doors};
  const members=new Map();
  function sweep(){
    for(const [key,p] of members)if(p.last+ttl<=now())members.delete(key);
  }
  function stats(){
    sweep();
    return {active:members.size,capacity,budget,cost,slots,used:members.size*cost};
  }
  function snapshot(p,known){
    const pose=({x,z,yaw})=>({x,z,yaw});
    const near=doorway(map,p);
    return {sdk:ENGINE_VIEW,version:protocol,sceneId,level:theme,seed:0,frame:p.frame,
      world:spec.world,title:spec.title,near:near?.id??'',hint:near?.title??'',self:{...pose(p),...p.appearance},
      peers:[...members.values()].filter(other=>other!==p).map(other=>({id:other.alias,...pose(other),...other.appearance})),
      ...(known===sceneId?{}:{regions:[region],settings})};
  }
  function handle(op,input){
    sweep();
    const {visit,revision}=input;
    check(revision===sceneId&&typeof visit==='string'&&/^[a-f0-9]{32}$/.test(visit),'VISIT');
    let p=members.get(visit);
    if(op==='release'){members.delete(visit);return {left:true};}
    if(op==='join'){
      check(validAppearance(input.appearance??null),'APPEARANCE');
      check(typeof input.traveller==='string'&&/^[a-f0-9]{32}$/.test(input.traveller)&&validAssets(input.assets)&&
        input.assets.every(a=>spec.accept.includes(a))&&input.entrance==='entry','ADMISSION');
      if(!p){
        check(members.size<slots,'SPACE_FULL');
        p={...spawn,frame:token(),alias:token().slice(0,10),last:now(),axis:[0,0],seq:0,
          traveller:input.traveller,assets:input.assets,appearance:input.appearance??null};
        members.set(visit,p);
      }
      check(p.traveller===input.traveller,'VISIT');
      return {...snapshot(p),traveller:p.traveller,assets:p.assets};
    }
    check(p,'SPACE_EXPIRED');
    if(op==='present'){
      check(validAppearance(input.appearance)&&validAssets(input.assets)&&input.assets.every(a=>spec.accept.includes(a))&&
        /^[a-f0-9]{32}$/.test(input.traveller)&&input.frame===p.frame,'ADMISSION');
      p.appearance=input.appearance;p.assets=input.assets;p.traveller=input.traveller;
      p.alias=token().slice(0,10);
      return snapshot(p);
    }
    const {seq,frame,x,z,yaw,known}=input;
    check(op==='move'&&Number.isSafeInteger(seq)&&seq>p.seq&&frame===p.frame&&
      number(x,1)&&number(z,1)&&number(yaw,Math.PI+.001),'STALE_INPUT');
    const t=now();
    walk(map,p,...p.axis,(t-p.last)/1000);
    p.axis=[x,z];p.last=t;p.seq=seq;p.yaw=yaw;
    return snapshot(p,known);
  }
  return {handle,stats,info,sweep};
}

export async function listenRuntime(handler,port){
  const server=createServer({requestTimeout:8000,headersTimeout:5000},async(req,res)=>{
    const json=(value,status=200)=>{
      res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'});
      res.end(JSON.stringify(value));
    };
    try{
      const origin='http://127.0.0.1:'+server.address().port;
      check(req.headers.host===new URL(origin).host&&(!req.headers.origin||req.headers.origin===origin),'ORIGIN');
      let input;
      if(req.method==='POST'){
        check(req.headers['content-type']==='application/json'&&Number(req.headers['content-length'])<=65536,'BODY');
        const parts=[];for await(const part of req)parts.push(part);
        input=JSON.parse(Buffer.concat(parts).toString());
      }
      await handler(req,res,json,input,origin);
    }catch(e){
      if(!res.headersSent)json({error:/^[A-Z_]{2,40}$/.test(e.message)?e.message:'INVALID_REQUEST'},409);
      else res.end();
    }
  });
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok));
  return {url:'http://127.0.0.1:'+server.address().port,close:()=>new Promise(resolve=>server.close(resolve))};
}

export async function startWorld(spec,{node,keys,director,port=0,...options}){
  check(validId(node)&&node!=='director','NODE');
  checkKey(director);
  const room=createRoom(spec,options);
  const me={node,keys,peers:[{node:'director',publicKey:director,allow:services}]};
  const release=room.info.manifest.revision,seen=new Map();
  const server=await listenRuntime((req,res,json,input,url)=>{
    if(req.method==='GET'&&req.url==='/.well-known/oasis.json'){
      return json(keys.pack({kind:'manifest',node,url,release,profile:RUNTIME,services,
        expires:Date.now()+5000,room:room.info,load:room.stats()}));
    }
    check(req.method==='POST'&&req.url==='/rpc','ENDPOINT');
    const r=authorize(me,input);
    check(!seen.has(r.id),'DUPLICATE');
    seen.set(r.id,r.expires);
    let output;
    try{output=room.handle(r.op,r.input);}
    catch(e){output={error:e.message};}
    json(keys.pack({kind:'reply',from:node,to:r.from,id:r.id,op:r.op,output}));
  },port);
  const timer=setInterval(()=>{
    room.sweep();
    for(const [id,end] of seen)if(end<Date.now())seen.delete(id);
  },5000).unref();
  return {peer:{node,world:spec.world,release,url:server.url,publicKey:keys.publicKey},
    async close(){clearInterval(timer);await server.close();}};
}
