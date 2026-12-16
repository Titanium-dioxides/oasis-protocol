import {bindMovement} from './movement.js';
import { scene } from './scene.js';
const $=id=>document.getElementById(id);
function newRun(){
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
}
let run=localStorage.getItem('oasis-v1')||newRun();
localStorage.setItem('oasis-v1',run);
let current, last, busy=false, noticeTimer;
function note(text){
  clearTimeout(noticeTimer);
  $('notice').hidden=false;$('notice').textContent=text;
  noticeTimer=setTimeout(()=>$('notice').hidden=true,3200);
}
let view;
try{view=scene($('sky'),()=>document.querySelector('#choices .primary')?.click(),openGates);}
catch(e){console.warn(e);$('hint').textContent='当前设备使用文字视图';$('reset').hidden=true;}
$('reset').onclick=()=>{stopMotion();view?.reset();};
if(view && await navigator.xr?.isSessionSupported('immersive-vr').catch(()=>false)){
  $('vr').hidden=false;
  $('vr').onclick=async()=>{try{await view.enter();}catch{note('无法启动 VR 会话。');}};
}
async function api(op,extra={}){
  const res=await fetch('/api',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({run,op,...extra})});
  const data=await res.json();
  if(!res.ok)throw Error(data.error);
  return data;
}
function choice(label,handler,primary=false){
  const b=document.createElement('button');b.textContent=label;b.onclick=handler;
  if(primary)b.className='primary';
  $('choices').append(b);
}
let audio;
function chime(hz){
  if(!hz || !window.AudioContext)return;
  try{
    audio??=new AudioContext();
    if(audio.state==='suspended') audio.resume().catch(()=>{});
    const t=audio.currentTime;
    for(const [ratio,gain] of [[1,.16],[2.01,.075],[3.9,.032],[5.43,.018]]){
      const sound=audio.createOscillator(),volume=audio.createGain();
      sound.frequency.value=hz*ratio;
      volume.gain.setValueAtTime(.0001,t);
      volume.gain.exponentialRampToValueAtTime(gain,t+.012);
      volume.gain.exponentialRampToValueAtTime(.0001,t+3/Math.sqrt(ratio));
      sound.connect(volume).connect(audio.destination);
      sound.start(t);sound.stop(t+3.1);
    }
  }catch{/* Visual feedback stays available without audio. */}
}
const worldNames={fogharbor:'雾港站',skypier:'云汀站',voice:'角色模型',tidehall:'星潮殿'};
const geometry=new Map();
async function loadMesh(id){
  if(!geometry.has(id))geometry.set(id,api('art',{layer:id}));
  try{
    const data=await geometry.get(id);
    if(current?.world===id)view?.showMesh(id,data,current);
  }catch{
    geometry.delete(id);
    if(current?.world===id)note('模型暂不可用，仍可继续旅程。');
  }
}
function draw(d){
  const next=[d.world,d.at,d.pending,d.visit,...(d.portals??[]).map(p=>p.exit)].join('.');
  if(last===next)return;
  if($('panel').open&&$('title').textContent.startsWith('穿越星门'))$('panel').close();
  if(current?.world!==d.world||current?.visit!==d.visit)stopMotion();
  current=d;last=next;
  $('joystick').hidden=!view;
  $('gates').hidden=!d.portals?.length||d.render==='godot';
  if(d.render==='godot'){
    if(!frame||frame.dataset.entry!==d.entrance||frame.dataset.world!==d.world){restore(d);return;}
    showHall(d);return;
  }
  clearHall();
  const f=d.facts,sky=d.world==='skypier';
  for(const layer of d.catalog)worldNames[layer.node]=layer.title;
  $('name').textContent=d.scene?.name??(sky?'舟白':'阿澄');
  $('role').textContent=d.scene?.role??(sky?'灯塔守望者':'站台值班员');
  const picker=$('npc'),cast=d.scene?.npcs??[];
  picker.hidden=cast.length<2;
  picker.replaceChildren(...cast.map(n=>new Option(n.name+' · '+n.role+(n.mode==='ai'?' · AI':''),n.ref)));
  if(cast.length)picker.value=d.scene.speaker||cast[0].ref;
  if(d.scene?.npcs&&!cast.length)chat(false);
  updateChatNotice();
  const index=d.scene?3+d.catalog.findIndex(x=>x.node===d.world):sky?2:1;
  $('code').textContent=String(index).padStart(2,'0')+' / '+String(2+d.catalog.length).padStart(2,'0');
  $('place').textContent=d.scene?.title??worldNames[d.world];
  $('location').textContent=d.scene?.subtitle??(sky?'SKY PIER':d.entrance==='dock'?'东码头 · EAST DOCK':'FOG HARBOR');
  $('revision').textContent=d.world.toUpperCase()+'    /    '+d.at.toUpperCase();
  $('choices').replaceChildren();
  let line,status;
  if(d.pending){
    status='等待接站';line='车票已经签发。连接恢复后，用同一张票继续。';
    choice('继续旅程',()=>act('travel'),true);
  }else if(d.scene){
    ({status,line}=d.scene);
    d.scene.choices.forEach(({label,action,hz},index)=>{
      choice(label,()=>{if(!busy){chime(hz);act('choose',{action});}},!index);
    });
    if(d.scene.timer)status+=' · 等待'+(d.scene.timer.actor?.name??'')+'「'+d.scene.timer.label+'」';
    else if(!d.scene.choices.length)choice('查看旅程',()=>panel('export'),true);
  }else if(sky){
    const lit=f.beacon==='amber';
    status=lit?'灯塔已点亮':'抵达云汀';
    line=lit?'灯塔亮了。把潮汐车票举起来，看看背面多了哪一站。':'欢迎来到云汀站。车票已经盖好章，抬头看。';
    if(lit)d.catalog.forEach(({node,label},i)=>choice(label,()=>act('travel',{destination:node}),i===0));
    choice('查看旅程',()=>panel('export'),!lit);
  }else if(f.choice==='pending'){
    status='停运第七年';line='今晚的列车只等一把钥匙。你愿意把它交还给我吗？';
    choice('交还铜钥匙',()=>act('choose',{action:'return_key'}),true);
    choice('留下钥匙',()=>act('choose',{action:'keep_key'}));
  }else if(f.choice==='kept'){
    status='支线 · 潮声';line='你把钥匙贴近耳朵。潮水在里面，替远去的列车报站。';
    choice('另开旅程',fresh,true);
  }else if(f.train==='docked'){
    status='列车已到站';line='车门开了。带上这张潮汐车票，去云海上找舟白吧。';
    choice('登车去云汀站  →',()=>act('travel'),true);
  }else{
    status=f.train==='approaching'?'列车进站中':'蓝灯已亮';
    line=f.train==='approaching'?'听见了吗？这是七年来的第一班车。':'信号灯亮了。再等一小会儿。';
  }
  $('sceneStatus').textContent=status;
  $('text').textContent=line;
  if(!d.scene?.npcs||cast.length)choice(cast.length>1?'与角色交谈':'询问'+(cast[0]?.name??$('name').textContent),()=>{chat(true);$('question').focus();});
  if(d.render==='mesh' && view)loadMesh(d.world);
  view?.update(d,document.querySelector('#choices .primary')?.textContent||status);
}
function fresh(){
  const id=newRun();
  localStorage.setItem('oasis-v1',id);location.reload();
}
$('new').onclick=fresh;
async function act(op,args={}){
  if(busy)return;
  busy=true;
  try{await api(op,{world:current.world,at:current.at,visit:current.visit,...args});draw(await api('view'));}
  catch{note('暂时无法完成，正在重新核对车站状态。');}
  finally{busy=false;}
}
const chatNotice=document.createElement('small');
chatNotice.id='chatNotice';
chatNotice.textContent='AI 对话可能将问题和本幕最近 3 轮对话发送给模型服务。请勿填写私人信息。';
$('chat').prepend(chatNotice);
function updateChatNotice(){
  chatNotice.hidden=!current?.scene?.npcs?.some(n=>n.ref===$('npc').value&&n.mode==='ai');
}
$('npc').onchange=updateChatNotice;
function chat(show){stopMotion();$('chat').hidden=!show;$('choices').hidden=show;}
$('closeChat').onclick=()=>chat(false);
$('chat').onsubmit=async event=>{
  event.preventDefault();
  const text=$('question').value.trim();
  if(!text||busy)return;
  busy=true;
  $('npc').disabled=true;
  $('text').textContent='…';
  try{
    const character=$('npc').value||undefined;
    const r=await api('talk',{text,visit:current.visit,character});
    if(character)$('name').textContent=current.scene.npcs.find(n=>n.ref===character).name;
    $('text').textContent=r.output.line;
    $('role').textContent=r.fallback?(chatNotice.hidden?'预录台词':'AI 暂不可用 · 预设台词'):
      (r.model==='ai'?'AI 对话 · ':'角色对话 · ')+r.at;
    $('question').value='';
  }catch{note('对话暂不可用');last=null;}
  finally{$('npc').disabled=false;chat(false);busy=false;}
};
function download(name,data){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  link.download=name+'.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}
async function panel(type){
  stopMotion();
  const box=$('body');
  box.replaceChildren();
  $('title').textContent=type==='export'?'旅程与导出':'节点连接';
  $('panel').showModal();
  const add=(tag,text)=>{const item=document.createElement(tag);item.textContent=text;box.append(item);return item;};
  try{
    if(type==='info'){
      add('strong','雾港站  ·  本地节点');
      for(const p of await api('discover')) add('div',(worldNames[p.node]??p.node)+'  ·  '+(p.offline?'离线':'已验证  /  '+p.profile));
      add('small','OASIS 1.5.1  /  旅程保存在服务端，此浏览器保存旅程编号');
    }else{
      if(current?.visit){
        const route=[];
        do{
          const part=await api('history',{after:route.length});
          if(!part.length)break;
          route.push(...part);
        }while(route.length<current.visit);
        add('strong','星门记录 · '+route.length+' 次穿越');
        add('div',route.slice(-6).map(r=>r.visit+'  '+r.label+' → '+r.title+' · '+r.anchor).join('\n'));
        add('button','下载穿越回执').onclick=()=>download('oasis-visits',route);
      }
      for(const stop of current?.path??['fogharbor']){
        const {pkg,film,labels}=await api('export',{stop});
        const key=pkg.world+'-'+film.film.at;
        add('strong',worldNames[pkg.world]+'  /  '+film.film.at);
        const words={return_key:'交还铜钥匙',keep_key:'留下钥匙',approach:'列车进站',dock:'停靠站台',board:'登车',arrive:'验票抵达',light:'点亮灯塔'};
        add('div',pkg.branches[0].events.map(e=>labels?.[e.action]??words[e.action]??(e.action==='descend'?'下潜':e.action.startsWith('visit_')?'前往'+worldNames[e.action.slice(6)]:e.action)).join(' → ')||'起始快照');
        add('button','下载世界包').onclick=()=>download(key,pkg);
        add('button','下载拍摄清单').onclick=()=>download(key+'-film',film);
      }
    }
  }catch{add('div','节点暂时无法连接。');}
}
$('info').onclick=()=>panel('info');$('export').onclick=()=>panel('export');
$('close').onclick=()=>$('panel').close();
let frame,waiting,loading;
const stopMotion=bindMovement($('joystick'),()=>current&&view&&!$('panel').open&&$('chat').hidden&&
  $('crossing').hidden&&!document.activeElement?.matches('input,textarea,select,[contenteditable]'),(x,z)=>{
    if(current?.render==='godot'){
      if(frame)frame.contentWindow?.postMessage({type:'oasis.move',x,z},frame.dataset.origin);
    }else view?.move(x,z);
  });
function openGates(){
  if(busy||!current?.portals?.length||current.render==='godot'||$('panel').open)return;
  stopMotion();
  $('title').textContent='穿越星门 · 选择落点';
  $('body').replaceChildren();
  for(const edge of current.portals){
    const b=document.createElement('button');
    b.textContent=edge.label+' → '+edge.anchor;
    b.title=edge.title;
    b.onclick=()=>{$('panel').close();cross(edge.exit);};
    $('body').append(b);
  }
  const hint=document.createElement('small');
  hint.textContent='星光门和暗潮门通往星潮殿。首次加载 Godot 约 9 MB，需要 WebGL 2。';
  $('body').append(hint);
  $('panel').showModal();
}
$('gates').onclick=openGates;
document.addEventListener('keydown',e=>{
  if(e.code!=='KeyE'||e.repeat||e.ctrlKey||e.metaKey||e.altKey||!$('chat').hidden||!$('crossing').hidden)return;
  if(current?.render==='godot'&&current.portals.length===1)cross(current.portals[0].exit);
  else openGates();
});
function clearHall(){
  for(const el of document.querySelectorAll('body>aside,body>main'))el.inert=false;
  loading?.remove();loading=null;
  frame?.remove();frame=null;
  $('universe').hidden=true;
  view?.pause(false);
  document.querySelector('header').inert=false;
  $('story').inert=false;
}
function hallControls(d){
  $('engineTitle').textContent=d.title||d.world;
  $('engineDoors').replaceChildren();
  for(const edge of d.portals){
    const button=document.createElement('button');
    button.textContent=edge.label+' · '+edge.anchor;
    if(['home','station'].includes(edge.exit))button.id=edge.exit;
    button.dataset.exit=edge.exit;
    button.onclick=()=>cross(edge.exit);
    $('engineDoors').append(button);
  }
}
function showHall(d){
  hallControls(d);
  for(const el of document.querySelectorAll('body>aside,body>main'))el.inert=true;
  frame.classList.remove('loading');
  $('landing').textContent=d.anchor+'  /  第 '+d.visit+' 次穿越';
  $('universe').hidden=false;
  $('panel').close();
  document.querySelector('header').inert=true;
  $('story').inert=true;
  view?.pause(true);
  $('joystick').focus({preventScroll:true});
  if(frame.dataset.origin===location.origin)frame.contentWindow.postMessage({type:'oasis.focus'},frame.dataset.origin);
}
function loadHall(target){
  const {entrance:entry,world,title,client,release}=target;
  if(target.removed)return Promise.reject(Error('REMOVED'));
  const url=new URL(client||'/godot/index.html',location.origin);
  if(release&&!target.localProject&&url.origin===location.origin)return Promise.reject(Error('ORIGIN'));
  view?.pause(true);
  $('crossing').hidden=false;
  $('progress').textContent='正在加载'+title+' · Godot 4';
  $('cancel').hidden=false;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish(false),150000);
    function finish(ok){
      clearTimeout(timer);waiting=null;$('cancel').hidden=true;
      if(ok)resolve();else{discardLoading();reject(Error('LOAD'));}
    }
    $('cancel').onclick=()=>finish(false);
    waiting=finish;
    loading=document.createElement('iframe');
    loading.className='godot loading';loading.title=title;
    loading.dataset.entry=entry;loading.dataset.world=world;
    loading.dataset.origin=url.origin;
    if(url.origin!==location.origin)loading.sandbox='allow-scripts allow-same-origin';
    loading.referrerPolicy='no-referrer';
    url.hash=new URLSearchParams({entry,parent:location.origin,...(release?{project:release}:{})});
    loading.src=url.href;
    document.body.append(loading);
  });
}
function discardLoading(){
  loading?.remove();loading=null;
  if(!frame)view?.pause(false);
}
function acceptLoading(){
  frame?.remove();frame=loading;loading=null;
}
window.addEventListener('message',e=>{
  const m=e.data;
  if(frame&&e.source===frame.contentWindow&&e.origin===frame.dataset.origin&&m?.type==='oasis.exit'&&current?.render==='godot')cross(m.exit);
  if(!loading||e.origin!==loading.dataset.origin||e.source!==loading.contentWindow)return;
  if(m?.type==='oasis.ready'&&m.entry===loading.dataset.entry)waiting?.(true);
  if(m?.type==='oasis.failed')waiting?.(false);
  if(m?.type==='oasis.progress'&&waiting&&m.loaded>0)
    $('progress').textContent='正在加载'+loading.title+' · '+(m.loaded/1048576).toFixed(1)+' MB 已解包';
});
async function restore(d){
  busy=true;
  try{await loadHall(d);acceptLoading();showHall(d);}
  catch{
    clearHall();hallControls(d);$('joystick').hidden=true;
    $('landing').textContent='无法加载场景，请选择返程入口';
    $('universe').hidden=false;
    document.querySelector('header').inert=true;
    $('story').inert=true;
    view?.pause(true);
  }finally{$('crossing').hidden=true;busy=false;}
}
async function cross(exit){
  if(busy||!current?.portals?.some(e=>e.exit===exit))return;
  stopMotion();
  busy=true;

  try{
    const capabilities=[];
    if(window.WebAssembly)capabilities.push('wasm');
    if(view&&window.WebGL2RenderingContext)capabilities.push('webgl2');
    const ticket=await api('portal',{phase:'prepare',from:current.world,visit:current.visit,at:current.at,exit,capabilities});
    if(ticket.target.engine==='godot')await loadHall(ticket.target);
    $('progress').textContent='正在确认落点…';
    const commit=()=>api('portal',{phase:'commit',offer:ticket.offer});
    try{await commit();}catch(err){if(!(err instanceof TypeError))throw err;await commit();}
    const live=await api('view');
    if(loading&&live.world===loading.dataset.world&&live.entrance===loading.dataset.entry)acceptLoading();
    else discardLoading();
    draw(live);
  }catch(err){
    discardLoading();
    note(err.message==='LOAD'?'未进入目标世界，已保留当前位置。':'穿越未确认，正在核对位置。');
  }finally{
    $('crossing').hidden=true;
    busy=false;
  }
}
async function poll(){
  try{
    if(!busy){
      const d=await api('view');
      if(!busy)draw(d);
    }
  }catch{note('车站正在重新连接…');}
  finally{setTimeout(poll,650);}
}
poll();
