import {createHash} from 'node:crypto';
import {layout,span,offsets,doorway} from '../client/spatial.js';

export const ENGINE_VIEW='oasis-engine-view/1.7.0';

// Acknowledged full windows allow recovery even if a response was lost.
// A client can ask for a resend but can never supply geometry or choose seeds.
export function engineView(snapshot,known,generate=layout,settings){
  const {level,tiles,self}=snapshot;
  const keys=tiles??[0];
  const sceneId=createHash('sha256').update(JSON.stringify([ENGINE_VIEW,level,keys,settings])).digest('hex').slice(0,32);
  const center=generate(level,snapshot.seed);
  const available=doorway(center,self);
  const response={...snapshot,sdk:ENGINE_VIEW,sceneId,near:available?.id??'',hint:available?.title??''};
  if(known!==sceneId){
    if(settings)response.settings=settings;
    response.regions=keys.map((key,i)=>{
      const {x,z}=tiles?offsets[i]:{x:0,z:0};
      const tile=key===snapshot.seed?center:generate(level,key);
      return {key:String(key),x:x*span,z:z*span,w:tile.width*2,d:tile.depth*2,h:tile.height,
        bounded:tile.bounded??(level!==0),blocks:tile.blocks,doors:tile.doors};
    });
  }
  return response;
}
