import {checkStory,limits,scriptedLine,writeStory} from './story.js';
import {talks,storyComponents} from './components.js';

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const button=(cmd,label,cls='',value='')=>'<button type="button" data-do="'+cmd+'" data-value="'+esc(value)+'" class="'+cls+'">'+esc(label)+'</button>';
const fresh=(prefix,used)=>{let i=1;while(used.includes(prefix+i))i++;return prefix+i;};
const serial=i=>String(i+1).padStart(2,'0');
const count=s=>!s.events.length?'结局':s.events[0].delay!==undefined?'定时':s.events.length+' 个选项';

export function editStory(root,data,story,finish){
  const {actors,scenes}=story;
  const arrival=data.world.portals.arrivals[0].action;
  const scene=id=>scenes.find(s=>s.id===id);
  const person=ref=>actors.find(n=>n.ref===ref);
  let mode='scenes',current=scene(story.start),actor=actors[0],route=[],preview,answer='',talkTo;
  let fields=[];
  const field=(item,key,label,max=300,multi=false,tip='')=>{
    const i=fields.push({item,key})-1;
    const attr=' data-field="'+i+'" maxlength="'+max+'" placeholder="'+esc(tip)+'"';
    return '<label>'+label+(multi?'<textarea'+attr+'>'+esc(item[key])+'</textarea>':
      '<input'+attr+' value="'+esc(item[key])+'"'+(key==='delay'?' inputmode="numeric"':'')+'>')+'</label>';
  };
  const select=(cmd,label,value,list,i='')=>'<label>'+label+'<select data-change="'+cmd+'" data-index="'+i+'">'+
    list.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
  const roster=(list=actors)=>list.map(n=>[n.ref,n.name+' · '+n.role]);
  const speakers=()=>roster(actors.filter(talks));
  function narrate(ref){
    for(const s of scenes)if(s.speaker===ref){s.speaker='';s.reply='';}
  }
  const destinations=()=>scenes.map((s,i)=>[s.id,serial(i)+'  '+s.status]);
  const fail=msg=>{const error=root.querySelector('[role=alert]');error.textContent=msg;error.scrollIntoView({block:'nearest'});};
  const tabs=()=>'<div class="story-tabs">'+[['scenes','场景与事件'],['actors','角色 NPC'],['play','试演剧情']].map(([cmd,label])=>
    button(cmd,label,cmd===mode?'active':'')).join('')+'</div>';
  function castEditor(){
    if(!actor)return '<h3>无 NPC 世界</h3><p>保留场景描述、玩家选择和定时事件。游戏中不显示交谈入口。</p>'+button('addNpc','添加角色');
    return '<div class="story-pick">'+select('actor','角色名单',actor.ref,roster())+
      button('addNpc','添加角色')+'</div><div class="split">'+field(actor,'name','姓名',48)+
      field(actor,'role','身份',48)+'</div>'+
      select('mode','对话方式',actor.mode,[['silent','只行动 · 不对话'],['scripted','预设台词'],['ai','AI 对话 · 离线时用预设台词']])+
      '<small>任何角色都可执行定时事件。关闭对话或移除角色后，原台词转为旁白，专属回答会清空。</small>'+
      (talks(actor)?
      (actor.mode==='ai'?'<div class="ai-settings">'+field(actor,'persona','角色设定与说话风格（可选）',600,true,'如 夜班邮差，话很少。用潮汐打比方，不透露信里写了什么。')+
        '<small>角色设定随作品公开。模型由运行节点接入，地址和密钥请勿写入作品。模型不可用时使用下方台词。</small></div>':'')+
      field(actor,'intro','自我介绍',300,true)+field(actor,'hint','默认提示',300,true)+
      '<small>预设台词按姓名提问、本幕专属回答和默认提示匹配。</small>':
      '<p>在「场景与事件」里选择定时触发，再把「执行者」设为该角色。</p>')+
      '<div class="story-links"><b>出场场景</b>'+scenes.filter(s=>s.speaker===actor.ref||s.events.some(a=>a.actor===actor.ref)).map(s=>button('open',s.status,'',s.id)).join('')+
      button('deleteNpc','移除角色','remove')+'</div>';
  }
  function sceneEditor(){
    const s=current,events=s.events;
    const choices=events.map((a,i)=>'<div class="story-event"><div class="split">'+field(a,'label',a.delay!==undefined?'事件名称':'选项文字',36)+
      select('destination','下一幕',a.to,destinations(),i)+'</div>'+
      (a.delay!==undefined?'<div class="split">'+field(a,'delay','等待秒数',5)+select('executor','执行者',a.actor??'',[['','场景计时器'],...roster()],i)+'</div>':'')+
      '<div class="story-links">'+button('open','编辑下一幕 →','',a.to)+button('insert','插入一幕','',i)+button('remove','移除事件','remove',i)+'</div></div>').join('');
    return '<div class="story-pick">'+select('scene','当前场景',s.id,scenes.map((x,i)=>[x.id,serial(i)+'  '+x.status+' · '+(x.id===story.start?'开场 / ':'')+count(x)]))+
      button('newScene','新建场景')+'</div><div class="split">'+field(s,'status','场景名称')+select('speaker','说话角色',s.speaker,[['','旁白'],...speakers()])+
      '</div>'+field(s,'line',s.speaker?'进入场景时的台词':'场景描述',300,true)+
      '<details><summary>'+(s.speaker?'专属回答与镜头':'镜头')+'</summary>'+(s.speaker?field(s,'reply','本幕专属回答（选填）',300,true,'留空使用角色默认提示'):'')+
      field(s,'shot','导出分镜时的镜头描述',300,true)+'</details>'+
      '<div class="story-title">事件 <small>'+count(s)+'</small></div>'+
      (events.length===1?select('trigger','触发方式',events[0].delay!==undefined?'time':'choice',[['choice','玩家选择'],['time','进入场景后定时触发']]):
        events.length?'<small>保留一个选项时可改为定时触发。</small>':'')+
      (choices||'<p>此处是结局。添加事件可以接着讲下去。</p>')+
      (events.length<limits.events&&events[0]?.delay===undefined?'<div class="story-links">'+button('addEvent','添加选项')+button('branch','新建分支与结局')+'</div>':'')+
      '<div class="story-links">'+(story.start===s.id?'<small>旅人从这里进入世界</small>':button('first','设为开场')+button('deleteScene','删除场景','remove'))+'</div>';
  }
  function rehearsal(){
    const s=scene(route.at(-1)),n=person(s.speaker)??{name:'旁白',role:'场景描述'};
    return '<div class="story-path">'+route.slice(-5).map(id=>esc(scene(id).status)).join('　›　')+'</div>'+
      '<section class="story-stage"><small>'+esc(n.role)+'</small><h3>'+esc(n.name)+'</h3><p>'+esc(s.line)+'</p>'+
      '<div class="story-links">'+(s.events.map(a=>button('next',a.delay?'快进 '+a.delay+' 秒 · '+(a.actor?person(a.actor).name+' · ':'')+a.label:a.label,'',a.to)).join('')||'<b>已抵达结局</b>')+'</div></section>'+
      (talkTo?select('talk','模拟交谈',talkTo,speakers())+(person(talkTo).mode==='ai'?'<small>这里试演备用台词。进入已连接模型的游戏后，可自由提问。</small>':'')+'<div class="story-links">'+button('intro','你是谁？')+button('hint','给我提示')+'</div>':'')+
      (answer?'<p class="story-answer">'+esc(answer)+'</p>':'')+
      '<div class="story-links">'+(route.length>1?button('prev','退回上一幕'):'')+button('play','从头试演')+button('open','修改这一幕','',s.id)+'</div>';
  }
  function draw(){
    fields=[];
    const plan=storyComponents(actors,scenes);
    const summary=mode==='actors'?'<div class="story-entry"><b>世界组件</b><small>玩家可'+
      (plan.player.map(a=>a==='action.talk'?'交谈':'选择分支').join('、')||'观看')+
      '　·　'+plan.npcs.filter(n=>n.components.includes('npc.action')).length+' 名行动角色　·　'+speakers().length+' 名可交谈角色</small></div>':'';
    root.innerHTML=tabs()+summary+'<div class="story-body">'+(mode==='actors'?castEditor():mode==='play'?rehearsal():sceneEditor())+
      '</div><div role="alert"></div><div class="actions">'+button('cancel','放弃本次修改')+button('save','完成编辑','primary')+'</div>';
  }
  function addScene(){
    if(scenes.length>=limits.scenes)throw Error('最多添加 48 个场景。');
    const id=fresh('scene_',scenes.map(x=>x.id));
    const s={id,status:'新场景 '+(scenes.length+1),speaker:current.speaker,line:'故事从这里继续。',reply:'',shot:'镜头缓缓推近。',events:[]};
    scenes.push(s);return s;
  }
  function addEvent(to){
    const id=fresh('event_',[arrival,...scenes.flatMap(s=>s.events.map(a=>a.id))]);
    const label=fresh('选项 ',current.events.map(a=>a.label));
    current.events.push({id,label,to});
  }
  function act(cmd,v){
    if(cmd==='cancel')return finish();
    if(cmd==='save'||cmd==='play'){
      checkStory(story,arrival);
      if(cmd==='save')return finish(story);
      preview=writeStory(data,story).experience;
      mode='play';route=[story.start];
    }
    if(cmd==='actors'||cmd==='scenes')mode=cmd;
    if(cmd==='open'||cmd==='scene'){current=scene(v);mode='scenes';}
    if(cmd==='newScene')current=addScene();
    if(cmd==='branch'){const s=addScene();addEvent(s.id);current=s;}
    if(cmd==='insert'){
      const edge=current.events[Number(v)],target=edge.to;
      current=addScene();edge.to=current.id;
      addEvent(target);current.events[0].label='继续';
    }
    if(cmd==='first')story.start=current.id;
    if(cmd==='deleteScene'){
      const incoming=scenes.find(s=>s!==current&&s.events.some(a=>a.to===current.id));
      if(incoming)throw Error('请先修改「'+incoming.status+'」中指向这里的事件。');
      scenes.splice(scenes.indexOf(current),1);current=scene(story.start);
    }
    if(cmd==='addEvent')addEvent(scenes.find(s=>s!==current)?.id??current.id);
    if(cmd==='remove')current.events.splice(Number(v),1);
    if(cmd==='actor')actor=person(v);
    if(cmd==='addNpc'){
      if(actors.length>=limits.actors)throw Error('最多添加 8 名 NPC。');
      const ref=fresh('npc_',[...data.world.entries.map(x=>x.id),...actors.map(x=>x.ref.split('@')[0])])+'@1';
      actor={ref,name:'新角色 '+(actors.length+1),role:'旅伴',intro:'很高兴遇见你。',hint:'看看周围，也许会有新的发现。',mode:'scripted',persona:''};
      actors.push(actor);
    }
    if(cmd==='deleteNpc'){
      const used=scenes.find(s=>s.events.some(a=>a.actor===actor.ref));
      if(used)throw Error('请先更换「'+used.status+'」的事件执行者。');
      narrate(actor.ref);
      actors.splice(actors.indexOf(actor),1);actor=actors[0];
    }
    if(cmd==='next')route.push(v);
    if(cmd==='prev')route.pop();
    if(['play','next','prev'].includes(cmd))talkTo=scene(route.at(-1)).speaker||actors.find(talks)?.ref;
    if(cmd==='talk')talkTo=v;
    answer=cmd==='intro'||cmd==='hint'?scriptedLine(preview,route.at(-1),talkTo,cmd==='intro'?'你是谁':'提示'):'';
    draw();
    if(['scene','open','scenes','actors','play','branch','insert','newScene','next','prev'].includes(cmd))root.closest('dialog').scrollTop=0;
    if(cmd==='addEvent')root.querySelectorAll('.story-event input')[current.events.length-1]?.focus();
  }
  root.oninput=e=>{
    const f=fields[e.target.dataset.field];
    if(!f)return;
    f.item[f.key]=f.key==='delay'?Number(e.target.value):e.target.value;
    if(f.key==='name'||f.key==='role'){
      root.querySelector('[data-change=actor]').selectedOptions[0].textContent=actor.name+' · '+actor.role;
    }
    if(f.key==='status'){
      for(const el of root.querySelectorAll('[data-change=scene],[data-change=destination]')){
        const i=scenes.indexOf(current);
        el.options[i].textContent=serial(i)+'  '+current.status+(el.dataset.change==='scene'?' · '+(current.id===story.start?'开场 / ':'')+count(current):'');
      }
    }
  };
  root.onchange=e=>{
    const {change,index}=e.target.dataset,v=e.target.value;
    if(!change)return;
    if(change==='destination'){
      current.events[index].to=v;
      e.target.closest('.story-event').querySelector('[data-do=open]').dataset.value=v;
    }
    else if(change==='speaker'){current.speaker=v;if(!v)current.reply='';draw();}
    else if(change==='executor'){if(v)current.events[index].actor=v;else delete current.events[index].actor;}
    else if(change==='mode'){actor.mode=v;if(!talks(actor))narrate(actor.ref);draw();}
    else if(change==='trigger'){
      if(v==='time')current.events[0].delay=3;
      else {delete current.events[0].delay;delete current.events[0].actor;}
      draw();
    }else act(change,v);
  };
  root.onclick=e=>{
    const b=e.target.closest('[data-do]');
    if(!b)return;
    try{act(b.dataset.do,b.dataset.value);}catch(err){fail(err.message);}
  };
  draw();
}
