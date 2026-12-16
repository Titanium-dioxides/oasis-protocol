// Pure data transforms shared by the Hub, SDK and scripted voice node.
import {talks,storyComponents} from './components.js';
const check=(ok,message)=>{if(!ok)throw Error(message);};
const text=(v,n=300)=>typeof v==='string'&&v.trim()&&v.length<=n;
const id=v=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,47}$/.test(v)&&!Object.hasOwn(Object.prototype,v);
const ref=c=>c.id+'@'+c.version;
const isNpc=c=>c.kind==='character'&&c.id!=='traveler';
export const limits={actors:8,scenes:48,events:6};

export function readStory({world:w,experience:e}){
  const arrival=w.portals.arrivals[0].action,rules=w.rules.actions;
  const actors=w.entries.filter(isNpc).map(c=>{
    const person=e.npcs?.find(n=>n.ref===ref(c));
    return {ref:ref(c),name:c.name,role:person?.role??e.role,
      intro:person?.intro??e.dialogue?.intro??'',hint:person?.hint??e.dialogue?.hint??'',
      mode:person?.mode??'scripted',persona:person?.persona??''};
  });
  const scenes=Object.entries(e.screens).map(([key,s])=>({
    id:key,status:s.status,line:s.line,shot:s.shot,speaker:s.speaker??actors.find(talks)?.ref??'',
    reply:s.reply??(!e.npcs&&!['intro','hint'].includes(key)?e.dialogue?.[key]??'':''),
    events:(s.auto?[s.auto.action]:s.actions).map(action=>({
      id:action,label:e.labels[action],to:rules[action].set.phase,
      ...(rules[action].actor!=='traveler'?{actor:actors.find(n=>n.ref.split('@')[0]===rules[action].actor)?.ref}:{}),
      ...(s.auto?{delay:s.auto.delay_ms/1000}:{}),
      ...(e.notes?.[action]!==undefined?{hz:e.notes[action]}:{})
    }))
  }));
  return {start:rules[arrival].set.phase,actors,scenes};
}

export function checkStory({actors,scenes,start},arrival='arrive'){
  check(Array.isArray(actors)&&actors.length<=limits.actors,'最多 8 名 NPC。');
  check(Array.isArray(scenes)&&scenes.length&&scenes.length<=limits.scenes,'需要 1 至 48 个场景。');
  const refs=new Set(),names=new Set(),actions=new Set([arrival]);
  for(const n of actors){
    check(typeof n.ref==='string'&&/^[a-z][a-z0-9_-]{0,63}@[1-9][0-9]{0,8}$/.test(n.ref)&&
      !n.ref.startsWith('traveler@')&&!refs.has(n.ref),'NPC 编号无效或重复。');
    check(text(n.name,48)&&text(n.role,48),'请补全 NPC 姓名和身份。');
    check(!talks(n)||text(n.intro)&&text(n.hint),'请补全可交谈角色的自我介绍和提示。');
    check(n.mode===undefined||['silent','scripted','ai'].includes(n.mode),'请选择角色能力。');
    check(n.persona===undefined||n.persona===''||text(n.persona,600),'角色设定最多 600 字。');
    check(!names.has(n.name.trim()),'NPC 重名了，请用不同的名字。');
    refs.add(n.ref);names.add(n.name.trim());
  }
  const map=new Map(scenes.map(s=>[s.id,s]));
  check(map.size===scenes.length&&map.has(start),'场景编号重复或开场不存在。');
  for(const s of scenes){
    check(id(s.id)&&text(s.status)&&text(s.line)&&text(s.shot),'请补全场景名称、台词和镜头。');
    check(s.speaker===''?!s.reply:actors.some(n=>talks(n)&&n.ref===s.speaker),'「'+s.status+'」需要可交谈角色或不含回答的旁白。');
    check(s.reply===''||text(s.reply),'请检查「'+s.status+'」的专属回答。');
    check(Array.isArray(s.events)&&s.events.length<=limits.events,'每个场景最多有 6 个选项。');
    const labels=new Set();
    for(const a of s.events){
      check(id(a.id)&&!actions.has(a.id),'事件编号无效或重复。');
      actions.add(a.id);
      check(text(a.label,36)&&!labels.has(a.label.trim()),'「'+s.status+'」的选项名称为空或重复。');
      labels.add(a.label.trim());
      check(map.has(a.to),'请为「'+a.label+'」选择有效的下一幕。');
      check(a.actor===undefined||a.delay!==undefined&&refs.has(a.actor),'只有定时事件可以指定在场 NPC 执行。');
      if(a.delay!==undefined)check(s.events.length===1&&Number.isInteger(a.delay)&&a.delay>=1&&a.delay<=86400,
        '定时场景只能有一个事件，等待时间为 1 至 86400 秒的整数。');
    }
  }
  const seen=new Set([start]);
  for(const k of seen)for(const a of map.get(k).events)seen.add(a.to);
  for(const s of scenes)check(seen.has(s.id),'从开场到不了「'+s.status+'」，请连接或删除它。');
  const finish=new Set(scenes.filter(s=>!s.events.length).map(s=>s.id));
  check(finish.size,'请至少保留一个结局。');
  for(const k of finish)for(const s of scenes)if(s.events.some(a=>a.to===k))finish.add(s.id);
  for(const s of scenes)check(finish.has(s.id),'「'+s.status+'」无法抵达结局，请检查循环。');
}

// Each incoming action arms the timer, including arrival and other timers.
export function scheduleFor(rules,screens){
  const after={};
  for(const [key,rule] of Object.entries(rules)){
    const step=screens[rule.set.phase]?.auto;
    if(step)after[key]={action:step.action,delay_ms:step.delay_ms};
  }
  return after;
}

export function writeStory(data,story){
  const result=structuredClone(data);
  const {world:w,experience:e}=result,arrival=w.portals.arrivals[0].action;
  checkStory(story,arrival);
  const {actors,scenes,start}=story;
  const old=w.entries.filter(isNpc),reserved=w.entries.filter(c=>!isNpc(c));
  const first=actors.find(talks);
  const cast=actors.map(n=>{
    const [id,version]=n.ref.split('@');
    check(!reserved.some(c=>c.id===id),'NPC 编号与已有条目冲突。');
    return {...(old.find(c=>ref(c)===n.ref)??{id,version:Number(version),kind:'character',by:w.rules.by}),name:n.name};
  });
  w.entries=[...reserved,...cast];
  w.snapshot.refs=[...w.snapshot.refs.filter(r=>!old.some(c=>ref(c)===r)),...cast.map(ref)];
  e.composition=storyComponents(actors,scenes);
  e.npcs=actors.map(({ref,role,intro,hint,mode='scripted',persona=''})=>({ref,role,mode,
    ...(mode==='silent'?{}:{intro,hint}),...(mode==='ai'?{persona}:{})}));
  if(first){
    check(w.usage.allowed.includes('local-dialogue'),'该世界未授权本地对话。');
    e.role=first.role;
    e.dialogue={intro:first.intro,hint:first.hint};
    if(!w.capabilities.length)w.capabilities.push({id:'listen@1',by:w.rules.by,provides:'character.dialogue/1',
      reads:['phase'],writes:[],timeout_ms:3500,fallback:{line:first.hint,emotion:'quiet'}});
    if(e.npcs.some(n=>n.mode==='ai'))w.capabilities[0].timeout_ms=8500;
    w.capabilities[0].fallback.line=first.hint;
  }else{
    delete e.role;delete e.dialogue;
    w.capabilities=w.capabilities.filter(c=>c.provides!=='character.dialogue/1');
  }
  const rules={[arrival]:w.rules.actions[arrival]};
  rules[arrival].set.phase=start;
  const labels={[arrival]:e.labels[arrival]},notes={},screens={},choices=[];
  for(const s of scenes){
    const screen=screens[s.id]={status:s.status,line:s.line,shot:s.shot,speaker:s.speaker,actions:[]};
    if(s.reply)screen.reply=s.reply;
    for(const a of s.events){
      rules[a.id]={actor:a.actor?.split('@')[0]??'traveler',when:{phase:s.id},set:{phase:a.to}};
      labels[a.id]=a.label;
      if(a.hz!==undefined)notes[a.id]=a.hz;
      if(a.delay!==undefined)screen.auto={action:a.id,delay_ms:a.delay*1000};
      else {choices.push(a.id);screen.actions.push(a.id);}
    }
  }
  w.rules.actions=rules;
  Object.assign(e,{labels,notes,screens,policy:{choices,after:scheduleFor(rules,screens)}});
  return result;
}

export function scriptedLine(e,phase,character,question){
  const s=e.screens[phase];
  const person=e.npcs?.find(n=>n.ref===character)??e.dialogue;
  if(/你是谁|名字|叫什么|自我介绍/.test(question))return person.intro;
  if(e.npcs)return (s.speaker===character&&s.reply)||person.hint;
  return e.dialogue[phase]??(s.actions.length?person.hint:s.line);
}
