import Ajv from 'ajv/dist/2020.js';
import schema from '../schema/unified.schema.json' with {type:'json'};
import {UNIFIED} from './unified.js';
import {protocol} from '../client/spatial.js';
import {ENGINE_VIEW} from '../src/engine-view.js';

const valid=new Ajv({strictNumbers:true}).compile(schema);
export function validateCommand(command){
  if(!valid(command))throw Error('INVALID_UNIFIED_COMMAND');
  return command;
}

// Explicit compatibility bridge. No host implementation or ECS id is exposed.
export function spatialCommand(command){
  const {actions={},ack,version,...rest}=command;
  const {x,z,yaw,dive,...motion}=actions;
  return {...rest,version:protocol,sdk:ENGINE_VIEW,x,z,yaw,dive,motion};
}
function difference(previous,rows){
  const patch=[],removed=[];
  for(const id of previous.keys())if(!rows.has(id))removed.push(id);
  for(const [id,p] of rows){
    const old=previous.get(id),change={id};
    if(!old||old.x!==p.x||old.z!==p.z||old.yaw!==p.yaw)
      change.transform={x:p.x,z:p.z,yaw:p.yaw};
    if(old?.depth!==p.depth)change.depth=p.depth??null;
    if(JSON.stringify(old?.motion)!==JSON.stringify(p.motion))change.motion=p.motion??null;
    if(Object.keys(change).length>1)patch.push(change);
  }
  return {patch,removed};
}
// dispatch may be a traditional object-oriented server, an ECS or a remote adapter.
// Always supply detached snapshots and invoke drop when a visit expires.
export function gateway(dispatch){
  const history=new Map();
  const drop=session=>history.delete(session);
  async function handle(request){
    validateCommand(request);
    const result=await dispatch(request);
    const {session=request.session,self,peers,sdk,version,...meta}=result;
    if(result.left){drop(session);return {version:UNIFIED,left:true};}
    const previous=history.get(session);
    const revision=(previous?.revision??0)+1;
    const rows=new Map([['self',self],...peers.map(p=>[p.id,p])]);
    const delta=previous&&previous.revision===request.ack&&request.known===result.sceneId&&
      previous.sceneId===result.sceneId&&previous.frame===result.frame;
    const reply={near:'',hint:'',...meta,version:UNIFIED,revision,base:delta?previous.revision:0};
    if(request.op==='enter')reply.session=session;
    if(delta)Object.assign(reply,difference(previous.rows,rows));
    else Object.assign(reply,{self,peers});
    history.set(session,{revision,rows,sceneId:result.sceneId,frame:result.frame});
    return reply;
  }
  return {handle,drop};
}
