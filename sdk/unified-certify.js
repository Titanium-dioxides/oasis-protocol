import Ajv from 'ajv/dist/2020.js';
import schema from '../schema/unified-response.schema.json' with {type:'json'};
import {validateCommand} from './gateway.js';
import {validate} from './settings.js';
import {replica,UNIFIED} from './unified.js';

const valid=new Ajv({strictNumbers:true}).compile(schema);
function check(ok,error){if(!ok)throw Error(error);}

// Replay a single ordered success trace. Never include the session or player data in the report.
export function certifyUnified(records){
  const client=replica();
  let index=0,session,previous,patches=0,transfers=0;
  try{
    check(Array.isArray(records)&&records.length>=3,'TRACE_LENGTH');
    for(const pair of records){
      const {request:r,response:s}=pair??{};
      validateCommand(r);
      check(valid(s),'INVALID_REPLY '+(valid.errors?.[0]?.instancePath||'/'));
      if(index===records.length-1){
        check(r.op==='leave'&&s.left&&r.session===session,'EXPECTED_LEAVE');
      }else if(index===0){
        check(r.op==='enter'&&s.session&&s.level===r.level&&s.seq===0&&s.base===0,'EXPECTED_ENTER');
        session=s.session;
      }else{
        check(['step','use'].includes(r.op)&&!s.session&&!s.left&&r.session===session,'SESSION');
        check(r.seq>previous.seq&&r.seq===s.seq&&r.frame===previous.frame,'INPUT_ORDER');
        if(s.frame!==previous.frame){
          check(r.op==='use'&&s.base===0,'TRANSFER');
          transfers++;
        }else check(s.level===previous.level,'LEVEL');
        if(s.base){
          check(s.base===r.ack&&r.known===s.sceneId,'ACK');
          const ids=[...s.removed,...s.patch.map(p=>p.id)];
          check(new Set(ids).size===ids.length&&!s.removed.includes('self'),'DUPLICATE_ENTITY');
          patches++;
        }
      }
      if(!s.left){
        if(s.sceneId!==r.known)check(s.regions&&s.settings,'SCENE_REQUIRED');
        if(s.settings)validate(s.settings);
        if(s.peers){
          const ids=['self',...s.peers.map(p=>p.id)];
          check(new Set(ids).size===ids.length,'DUPLICATE_ENTITY');
        }
      }
      previous=client.apply(s);
      index++;
    }
    return {version:UNIFIED,ok:true,records:index,patches,transfers};
  }catch(error){return {version:UNIFIED,ok:false,index,error:error.message};}
}
