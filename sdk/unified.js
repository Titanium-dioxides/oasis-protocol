// Browser-safe SDK. Native adapters may omit ack to receive complete poses.
export const UNIFIED='oasis-unified/2.0.0';
export const components=['transform','motion','depth'];
export function replica(){
  let frame,sceneId,revision=0,entities=new Map();
  function reset(){frame=sceneId=undefined;revision=0;entities.clear();}
  function command(op,params){
    const cmd={version:UNIFIED,op,...params};
    if(op==='step'||op==='use'){
      if(revision)Object.assign(cmd,{frame,known:sceneId,ack:revision});
    }
    return cmd;
  }
  function apply(packet){
    if(packet.version!==UNIFIED)throw Error('UNIFIED_VERSION');
    if(packet.left){reset();return packet;}
    if(!Number.isSafeInteger(packet.revision)||packet.revision<=revision)throw Error('STALE_RESPONSE');
    let next;
    if(packet.base===0){
      next=new Map([['self',packet.self],...packet.peers.map(p=>[p.id,p])]);
    }else{
      if(packet.base!==revision||packet.frame!==frame||packet.sceneId!==sceneId)throw Error('NEED_FULL_STATE');
      next=new Map(entities);
      for(const id of packet.removed)next.delete(id);
      for(const {id,transform,motion,depth} of packet.patch){
        const row={...(next.get(id)??{id}),...transform};
        for(const [name,value] of Object.entries({motion,depth})){
          if(value===null)delete row[name];
          else if(value!==undefined)row[name]=value;
        }
        next.set(id,row);
      }
    }
    if(!next.has('self')||[...next.values()].some(p=>![p?.x,p?.z,p?.yaw].every(Number.isFinite)))throw Error('INVALID_POSE');
    entities=next;revision=packet.revision;frame=packet.frame;sceneId=packet.sceneId;
    const {patch,removed,...snapshot}=packet;
    return {...snapshot,self:entities.get('self'),peers:[...entities].filter(([id])=>id!=='self').map(([,p])=>p)};
  }
  return {command,apply,reset};
}
