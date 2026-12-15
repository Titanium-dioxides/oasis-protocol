import {releaseOf} from './engine.js';
import Ajv from 'ajv/dist/2020.js';
import schema from '../schema/interop.schema.json' with {type:'json'};
import {protocol,layout,span,offsets} from '../client/spatial.js';

export const INTEROP=schema.$defs.world.properties.format.const;
const ajv=new Ajv().addSchema(schema,'interop');
const validators=Object.fromEntries(['world','device'].map(kind=>[kind,ajv.getSchema('interop#/$defs/'+kind)]));
const check=(ok,code)=>{if(!ok)throw Error(code);};
export function validate(value,kind=value?.kind){
  check(Object.hasOwn(validators,kind),'UNKNOWN_KIND');
  const valid=validators[kind];
  if(!valid(value))throw Error('INVALID_'+kind.toUpperCase()+' '+ajv.errorsText(valid.errors));
  if(kind==='world'){
    for(const items of [value.clients,value.exits]){
      check(new Set(items.map(i=>i.id)).size===items.length,'DUPLICATE_ID');
    }
    for(const exit of value.exits){
      check(exit.to!==value.world||value.entrances.includes(exit.entrance),'UNKNOWN_LOCAL_ENTRANCE');
    }
    for(const client of value.clients){
      check(client.revision===value.revision,'REVISION_MISMATCH');
      check(client.requires.includes('delivery.'+client.delivery),'MISSING_DELIVERY_REQUIREMENT');
    }
  }
  return value;
}

// Existing 1.4 Godot releases retain their signed admission and route policy.
// Require an explicit namespace mapping rather than guessing destination owners.
export function describeGodot(manifest,owner,destinations){
  const revision=releaseOf(manifest);
  const exits=manifest.exits.map(({id,world,entrance})=>{
    check(Object.hasOwn(destinations,world),'UNMAPPED_DESTINATION');
    return {id,to:destinations[world],entrance};
  });
  return validate({format:INTEROP,kind:'world',world:owner+'/'+manifest.id,
    revision,profile:'oasis-portals/1.3.0',entrances:manifest.entrances.map(a=>a.id),exits,
    needs:[['action.activate'],['input.keyboard','input.touch'],['output.visual']],optional:[],
    clients:[{id:'godot-web',engine:'godot',basis:'y-up-neg-z-m',delivery:'embedded',
      build:manifest.sha256,revision,requires:['delivery.embedded','runtime.webgl2','runtime.wasm'],
      supports:['action.activate','input.keyboard','input.touch','output.visual']}]});
}

// Offline preflight. The caller supplies its own trusted build list.
export function negotiate(world,device,entrance){
  validate(world,'world');validate(device,'device');
  check(world.entrances.includes(entrance),'UNKNOWN_ENTRANCE');
  check(device.profiles.includes(world.profile),'UNSUPPORTED_PROFILE');
  const rank=id=>device.prefer.includes(id)?device.prefer.indexOf(id):device.prefer.length;
  const rejected=[];
  for(const c of [...world.clients].sort((a,b)=>rank(a.id)-rank(b.id))){
    const common=cap=>c.supports.includes(cap)&&device.capabilities.includes(cap);
    const selected=world.needs.map(group=>group.find(common));
    const missing=c.requires.filter(cap=>!device.capabilities.includes(cap));
    for(const [i,choice] of selected.entries())if(!choice)missing.push(world.needs[i].join('|'));
    if(!device.approved.includes(c.build))missing.push('build.approval');
    if(missing.length){rejected.push({id:c.id,missing});continue;}
    return {ok:true,world:world.world,revision:world.revision,profile:world.profile,entrance,
      client:c.id,engine:c.engine,basis:c.basis,build:c.build,delivery:c.delivery,
      enabled:[...new Set([...selected,...world.optional.filter(common)])],rejected};
  }
  return {ok:false,reason:'NO_COMPATIBLE_CLIENT',rejected};
}

// Signed permutation from OASIS axes to local axes. Distances and unit vectors
// use the same basis but only distances carry the unit multiplier.
const bases={
  'y-up-neg-z-m':{axes:[1,2,3],scale:1},
  'y-up-pos-z-m':{axes:[1,2,-3],scale:1},
  'z-up-pos-x-cm':{axes:[-3,1,2],scale:100}
};
export function convert(basis,vector,{inverse=false,direction=false}={}){
  check(Object.hasOwn(bases,basis),'BASIS');
  check(Array.isArray(vector)&&vector.length===3&&vector.every(Number.isFinite),'VECTOR');
  const {axes,scale}=bases[basis],out=[];
  for(const [i,n] of axes.entries()){
    const j=Math.abs(n)-1,f=Math.sign(n)*(direction?1:scale);
    if(inverse)out[j]=vector[i]/f||0;
    else out[i]=vector[j]*f||0;
  }
  check(out.every(Number.isFinite),'VECTOR_RANGE');
  return out;
}
export function intent(basis,motion,forward){
  const unit=v=>convert(basis,v,{inverse:true,direction:true});
  const [x,,z]=unit(motion),[fx,,fz]=unit(forward),d=Math.max(1,Math.hypot(x,z));
  check(Math.hypot(fx,fz)>1e-6,'HORIZONTAL_FORWARD');
  return {x:x/d,z:z/d,yaw:Math.atan2(-fx,-fz)||0};
}

function verifySnapshot(s){
  check(s?.version===protocol&&[0,1,2].includes(s.level),'SPATIAL_PROFILE');
  check(typeof s.frame==='string'&&s.frame.length>0&&Number.isSafeInteger(s.seq)&&s.seq>=0,'FRAME');
  if(s.level===0){
    check(Array.isArray(s.tiles)&&s.tiles.length===9&&new Set(s.tiles).size===9&&s.tiles[4]===s.seed&&
      s.tiles.every(t=>Number.isSafeInteger(t)&&t>=0&&t<2**46),'TILES');
  }else check(s.tiles===undefined&&s.seed===0,'FINITE');
  const valid=p=>p&&[p.x,p.z,p.yaw].every(Number.isFinite)&&Math.abs(p.yaw)<=Math.PI+.001;
  check(valid(s.self)&&Array.isArray(s.peers)&&s.peers.every(p=>valid(p)&&typeof p.id==='string')&&
    new Set(s.peers.map(p=>p.id)).size===s.peers.length,'POSE');
}

// One instance per session. Scene deltas are in engine units, never in a
// persistent Level 0 frame. Do not forward session credentials to renderers.
export function projector(basis){
  check(Object.hasOwn(bases,basis),'BASIS');
  const position=v=>convert(basis,v);
  const direction=v=>convert(basis,v,{direction:true});
  const pose=p=>({position:position([p.x,0,p.z]),forward:direction([-Math.sin(p.yaw),0,-Math.cos(p.yaw)])});
  let prior;
  return function project(s){
    verifySnapshot(s);
    if(prior&&s.seq<=prior.seq)return null;
    let reset=!prior||prior.frame!==s.frame;
    check(reset||prior.level===s.level,'LEVEL_CHANGED_WITHOUT_FRAME');
    let delta=[0,0,0];
    if(!reset&&s.level===0){
      const common=s.tiles.filter(k=>prior.tiles.includes(k));
      reset=!common.length;
      for(const [i,k] of common.entries()){
        const a=offsets[prior.tiles.indexOf(k)],b=offsets[s.tiles.indexOf(k)];
        const v=[(b.x-a.x)*span,0,(b.z-a.z)*span];
        if(i)check(v.every((n,j)=>n===delta[j]),'INCONSISTENT_REBASE');
        else delta=v;
      }
    }
    const old=reset?[]:(prior.tiles??[0]),next=s.tiles??[0];
    const unload=old.filter(k=>!next.includes(k));
    const load=[];
    for(const [i,key] of next.entries()){
      if(old.includes(key))continue;
      const tile=layout(s.level,key);
      const offset=s.level===0?offsets[i]:{x:0,z:0};
      const size=v=>position(v).map(Math.abs);
      load.push({key,origin:position([offset.x*span,0,offset.z*span]),
        size:size([2*tile.width,tile.height,2*tile.depth]),bounded:s.level!==0,
        blocks:tile.blocks.map(b=>({kind:b.type,base:position([b.x,0,b.z]),footprint:size([b.w,0,b.d])})),
        doors:tile.doors.map(d=>({id:d.id,label:d.title,base:position([d.x,0,d.z])}))});
    }
    prior={level:s.level,seq:s.seq,frame:s.frame,tiles:s.tiles?.slice()};
    return {seq:s.seq,level:s.level,reset,unload,shift:position(delta),load,self:pose(s.self),
      peers:s.peers.map(p=>({id:p.id,...pose(p)}))};
  };
}
