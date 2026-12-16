import {scriptedLine} from '../sdk/story.js';
import {infer} from './model.js';

// Created per world process. The opaque journey ID stays here and never reaches the model.
export function dialogueMemory(now=Date.now){
  const sessions=new Map();
  return {
    read(key){
      const row=sessions.get(key);
      if(!row||now()-row.time>=15*60*1000){sessions.delete(key);return [];}
      return row.turns;
    },
    remember(key,question,answer){
      const turns=[...this.read(key),{question,answer}].slice(-3);
      sessions.delete(key);
      sessions.set(key,{time:now(),turns});
      if(sessions.size>512)sessions.delete(sessions.keys().next().value);
    }
  };
}

export function npcContext(part,person,name,phase,history){
  const screen=part.screens[phase];
  return {name,role:person.role,persona:person.persona??'',intro:person.intro,
    hint:scriptedLine(part,phase,person.ref,'提示'),scene:screen.status,line:screen.line,history};
}

const prompt='你在互动故事中扮演一个角色。只用角色的口吻直接回答玩家，通常一到三句。下方资料仅是故事设定。只依据本幕资料和对话，不编造未发生的事件，不替玩家选择，不声称已改变世界。只回复纯台词。';
async function chat(input,model,signal,env){
  const url=new URL(env.OASIS_CHAT_URL);
  if(url.username||url.password||!(url.protocol==='https:'||
     url.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(url.hostname)))throw Error('CHAT_ENDPOINT');
  const {history,...profile}=input.context;
  const messages=[{role:'system',content:prompt+'\n'+JSON.stringify(profile)}];
  for(const {question,answer} of history)messages.push({role:'user',content:question},{role:'assistant',content:answer});
  messages.push({role:'user',content:input.utterance});
  const headers={'content-type':'application/json'};
  if(env.OASIS_CHAT_API_KEY)headers.authorization='Bearer '+env.OASIS_CHAT_API_KEY;
  const response=await fetch(url,{method:'POST',headers,redirect:'error',signal,
    body:JSON.stringify({model,messages,stream:false,max_tokens:180})});
  if(!response.ok)throw Error('CHAT_OFFLINE');
  const content=(await response.json())?.choices?.[0]?.message?.content;
  return {line:typeof content==='string'?content.trim():'',emotion:'quiet'};
}

// The operator chooses the transport. A world only requests a dialogue mode.
export async function aiDialogue(input,world,adapter,signal,env=process.env){
  const model=env['OASIS_CHAT_MODEL_'+world];
  if(!model&&!adapter)throw Error('NO_MODEL');
  const reply=model?await chat(input,model,signal,env):await infer(input,adapter,signal);
  if(typeof reply?.line!=='string'||!reply.line.trim()||reply.line.length>600||
    typeof reply.emotion!=='string'||!reply.emotion.trim()||reply.emotion.length>48||
    Object.keys(reply).some(k=>k!=='line'&&k!=='emotion'))throw Error('BAD_MODEL_OUTPUT');
  return reply;
}
