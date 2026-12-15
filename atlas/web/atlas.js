const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const format=(t,day=false)=>new Date(t).toLocaleString('zh-CN',{hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit',...(day?{month:'2-digit',day:'2-digit'}:{})});
const kinds={event:'事件',audit:'审计',note:'笔记'};
let data,page='map',mode='graph',rows=[],plan,timer,working=false,first=true,graphKey='',seq=0;
async function api(op,args={}){
  const r=await fetch('/api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({op,...args}),signal:AbortSignal.timeout(12000)});
  const result=await r.json();
  if(!r.ok)throw Error(result.error);
  return result;
}
function toast(message){
  $('toast').hidden=false;$('toast').textContent=message;
  clearTimeout(timer);timer=setTimeout(()=>$('toast').hidden=true,4400);
}
const title=id=>data.worlds.find(w=>w.id===id)?.title??id;
const flag=w=>data.stale?'<span class="warn">未知</span>':!w.online?'<span class="bad">离线</span>':w.until?'<span class="warn">暂停入场</span>':'<span class="ok">在线</span>';
const engine=w=>w.engine==='godot'?'Godot 4':'Three.js';
function metrics(){
  const s=data.spatial;
  $('spatial').hidden=!s||data.stale;
  if(s)$('spatial').textContent='空间层在线 '+s.active+' 人　初始空间 '+s.counts[0]+' · 交汇层 '+s.counts[1]+' · 静水浴场 '+s.counts[2]+'　共享房间 '+s.shared+'　累计偶遇 '+s.encounters+' · 分离 '+s.separations;
  const {worlds,edges,incidents,voice,stale,samples}=data;
  const series=samples.slice(-24);
  const chart=series.map(({up,total},i)=>`<rect x="${i*4.5}" y="${31-(up===null?3:Math.max(4,up/Math.max(total,1)*24))}" width="2.7" height="${up===null?3:Math.max(4,up/Math.max(total,1)*24)}" fill="${up===total?'#65d8b3':'#e8a67b'}" rx="1.3"/>`).join('');
  const cell=(name,value,hint)=>`<div class="stats"><span>${name}</span><b>${value}</b>${hint}</div>`;
  $('metrics').innerHTML=cell('在线世界',`${stale?'—':worlds.filter(w=>w.online).length} <small>/ ${worlds.length}</small>`,`<svg viewBox="0 0 110 34" aria-label="近期巡检记录">${chart}</svg>`)+
    cell('有向路线',edges.length,`<em>${edges.filter(e=>e.kind==='portal').length} 条星门路线</em>`)+
    cell('跟踪中事件',`<span class="${incidents.length?'warn':'ok'}" style="font-size:inherit">${incidents.length}</span>`,`<em>${worlds.filter(w=>w.until).length} 个世界暂停入场</em>`)+
    cell('角色服务',`<span style="font:500 22px system-ui" class="${stale?'warn':voice.online?'ok':'bad'}">${stale?'未知':voice.online?'在线':'离线'}</span>`,
      `<em>${!stale&&voice.online?voice.ms+' ms':'连接待核实'}</em>`);
}
const art={
  fogharbor:'<path d="M-21 11H21M-17 15H13M-12 10V-4L0-15 12-4V10M-17-2 0-17 17-2M-5 10V0H5V10M-12-4H12"/><circle cx="0" cy="-7" r="2"/>',
  skypier:'<path d="M-7 13-4-8H4L7 13M-9-8H9M-6-10V-16H6V-10M-8-16 0-21 8-16M-10-12-20-7M10-12 20-7M-18 14Q-10 11-3 14T16 14M-9 19Q-3 16 8 19"/>',
  echowell:'<ellipse rx="19" ry="8" cy="7"/><ellipse rx="12" ry="4" cy="7"/><path d="M-17 11Q0 28 17 11M0 3C-11-4-3-12 0-19 3-12 11-4 0 3Z"/>',
  tidehall:'<circle r="16"/><circle r="10"/><path d="M-21 0H-13M13 0H21M0-21V-13M0 13V21M0-6 4 0 0 6-4 0Z"/>',
  starport:'<path d="M-21 6 0 10 20 6 10 16H-12ZM-1-18V5L-15 2ZM4-12 16 2 4 4Z"/><path d="M14-20V-10M9-15H19"/>',
  aurora:'<path d="M0 19V-9M0 10Q-16 8-18-4-1-3 0 10M0 4Q14 4 17-9 3-6 0 4M0-4Q-12-12 0-21 12-12 0-4M-12 19H12"/>'
};
const coords={fogharbor:[278,207],skypier:[517,207],tidehall:[107,95],aurora:[107,310],starport:[679,95],echowell:[679,310]};
const hues={fogharbor:'#78ecc0',skypier:'#8cbfff',echowell:'#74d6f8',starport:'#ffc07f',tidehall:'#ae9eff',aurora:'#ffabc1'};
function topology(){
  const {worlds,edges}=data;
  if(!worlds.length)return '<div class="empty">等待第一份世界目录</div>';
  const mobile=innerWidth<620;
  const points=new Map();
  let extra=0;
  for(const w of worlds){
    const custom=!Object.hasOwn(coords,w.id);
    const [x,y]=custom?[90+(extra%4)*195,480+Math.floor(extra++/4)*140]:coords[w.id];
    points.set(w.id,[x,y]);
  }
  const height=410+Math.ceil(extra/4)*145;
  if(mobile){
    const positions={fogharbor:[196,65],tidehall:[67,165],aurora:[325,165],skypier:[196,260],starport:[67,365],echowell:[325,365]};
    let count=0;
    for(const w of worlds)points.set(w.id,Object.hasOwn(positions,w.id)?positions[w.id]:[70+(count%2)*244,482+Math.floor(count++/2)*122]);
  }
  const width=mobile?392:790,h=mobile?430+Math.ceil(extra/2)*122:height;
  const lines=new Map();
  for(const e of edges){
    const key=[e.from,e.to].sort().join('/');
    if(!lines.has(key))lines.set(key,{...e,twoWay:false,labels:[]});
    const line=lines.get(key);
    if(e.to===line.from)line.twoWay=true;
    line.labels.push(e.label);
  }
  let paths='';
  for(const edge of lines.values()){
    if(!points.has(edge.from)||!points.has(edge.to))continue;
    const [x,y]=points.get(edge.from),[a,b]=points.get(edge.to);
    const color=edge.kind==='portal'?'#68dabe':'#83adff';
    const angle=Math.atan2(b-y,a-x)*180/Math.PI;
    const arrow=(f,reverse)=>`<path d="M-4-4 1 0-4 4" transform="translate(${x+(a-x)*f} ${y+(b-y)*f}) rotate(${angle+(reverse?180:0)})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round"/>`;
    paths+=`<g><title>${esc(edge.labels.join(' · '))}</title><path d="M${x} ${y}L${a} ${b}" stroke="${color}" stroke-width="1.6" opacity=".63" ${edge.kind==='portal'?'stroke-dasharray="5 5"':''}/>${arrow(edge.twoWay?.62:.55,false)}${edge.twoWay?arrow(.38,true):''}</g>`;
  }
  let nodes='';
  for(const w of worlds){
    const [x,y]=points.get(w.id),c=hues[w.id]??'#87e8d8';
    const state=data.stale?'#a3aebd':!w.online?'#ff8f89':w.until?'#ffc372':'#6ef0af';
    const r=mobile?24:w.id==='fogharbor'?39:33;
    nodes+=`<g role="button" tabindex="0" aria-label="${esc(w.title)}" class="node" data-world="${esc(w.id)}" transform="translate(${x} ${y})">
      <circle r="${r*1.55}" fill="${c}" opacity=".035"/><circle r="${r+7}" fill="${c}" fill-opacity=".075" stroke="${c}" stroke-opacity=".22"/>
      <circle r="${r}" class="halo" fill="#111e2d" stroke="${c}" stroke-opacity=".8"/>
      <circle r="${r-3}" fill="${c}" opacity=".085"/>
      <g fill="none" stroke="${c}" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round" transform="scale(${r/32})">${art[w.id]??art.tidehall}</g>
      <circle cx="${r*.77}" cy="${-r*.7}" r="6" stroke="#101720" stroke-width="3" fill="${state}"/>
      <text y="${r+24}">${esc(w.title.slice(0,9))}</text>
      <text y="${r+40}" class="sub">${data.stale?'状态未知':w.online?(w.until?'暂停入场':engine(w)):'离线'}</text>
    </g>`;
  }
  return `<svg viewBox="0 0 ${width} ${h}" aria-label="世界关系图">${paths}${nodes}</svg>`;
}
function graph(){
  const key=JSON.stringify([data.stale,data.fingerprint,data.worlds.map(w=>[w.id,w.online,w.until]),innerWidth<620]);
  if(key!==graphKey){
    graphKey=key;$('graph').innerHTML=topology();
    const previous=$('filter').value;
    $('filter').innerHTML='<option value="">全部世界</option>'+data.worlds.map(w=>`<option value="${esc(w.id)}">${esc(w.title)}</option>`).join('');
    $('filter').value=previous;
  }
  $('worldList').innerHTML=data.worlds.map(w=>`<button class="line" data-world="${esc(w.id)}"><span>${esc(w.title)}<small>${esc(w.id)}</small></span><small>${engine(w)}</small>${flag(w)}</button>`).join('');
  $('graph').hidden=mode==='list';$('worldList').hidden=mode!=='list'||!data.worlds.length;
  if(!data.worlds.length)$('graph').hidden=false;
  for(const b of document.querySelectorAll('[data-mode]'))b.classList.toggle('selected',b.dataset.mode===mode);
}
function recordList(list){
  $('records').innerHTML=list.map(r=>`<div class="row"><span class="tag">${kinds[r.kind]}</span><span>${esc(r.message)}</span><span class="time">${format(r.at,true)}</span></div>`).join('')||'<div class="empty">暂无符合条件的记录</div>';
}
async function search(more=false){
  const id=++seq;
  const items=await api('search',{query:$('query').value,kind:page,world:$('filter').value,before:more?rows.at(-1)?.id:undefined});
  if(id!==seq||page==='map')return;
  rows=more?rows.concat(items):items;recordList(rows);$('older').hidden=items.length<60;
}
function render(){
  const offline=data.stale;
  $('conn').textContent=offline?'宿主失联':'已连接宿主';
  $('conn').parentNode.classList.toggle('bad',offline);
  $('stamp').textContent='最近巡检　'+format(data.checked??Date.now());
  $('mode').textContent=data.mode+' · '+data.interval/1000+' 秒巡检';
  const attention=data.worlds.filter(w=>!w.online);
  $('warning').hidden=!offline&&!attention.length&&data.voice.online&&!data.incidents.length;
  $('warning').textContent=offline?'宿主不可达，当前状态未知。'+(data.at?'上次成功同步于 '+format(data.at,true):'等待首次同步。'):
    (attention.length?'节点未响应　'+attention.map(w=>w.title).join('、')+'。 ':'')+(!data.voice.online?'角色服务离线。 ':'')+(data.incidents.length?'正在跟踪 '+data.incidents.length+' 项事件。':'');
  metrics();graph();
  if(page==='map')recordList(data.recent.slice(0,4));
  if(first){welcome();first=false;}
}
function navigate(key){
  page=key;
  const home=key==='map';
  for(const b of document.querySelectorAll('[data-page]')){
    b.classList.toggle('active',b.dataset.page===key);
    if(b.dataset.page===key)$('heading').textContent=b.textContent;
  }
  $('logTitle').textContent=home?'最近动态':$('heading').textContent;
  $('chart').hidden=!home;$('more').hidden=!home;$('older').hidden=true;
  document.querySelector('.filters').hidden=home;
  $('query').value='';$('filter').value='';
  if(data){if(home)render();else search().catch(err);}
}
function dialog(html){
  $('content').innerHTML=html;
  if(!$('panel').open)$('panel').showModal();
}
function inspect(id){
  const w=data.worlds.find(w=>w.id===id);
  if(!w)return;
  const connections=data.edges.filter(e=>e.from===id||e.to===id);
  const pair=(label,value)=>`<div class="pair"><span>${label}</span>${value}</div>`;
  dialog(`<small>${esc(w.id)}　 /　 ${engine(w)}</small><h2>${esc(w.title)}</h2>${pair('当前状态',flag(w))}
    ${pair('节点探测',data.stale||w.ms==null?'—':w.ms+' ms')}
    ${w.until?pair('预计恢复',format(w.until,true)):''}
    <p>相关路线 · ${connections.length}</p>
    ${connections.map(e=>pair(esc(e.label),esc(title(e.from))+' → '+esc(title(e.to)))).join('')}
    ${w.manageable&&!data.stale?`<button class="solid" data-plan="${esc(id)}" data-op="${w.until?'resume':'pause'}">${w.until?'恢复入场':'暂停入场 15 分钟'}</button>`:''}
    <button class="ghost" data-impact="${esc(id)}">影响分析</button>
    <button class="ghost" data-log="${esc(id)}">事件记录</button>`);
}
function review(p){
  plan=p;
  dialog(`<small>ATLAS　/　待确认</small><h2>${p.label} · ${esc(p.title)}</h2><p>${esc(p.effect)}</p><p>本次确认有效至 ${format(p.expires)}。</p>
    <button id="confirm" class="solid">确认${p.label}</button><button id="cancel" class="ghost">取消</button>`);
}
async function decide(approve){
  if(!plan)return;
  const id=plan.id;plan=null;
  $('panel').close();
  const {message}=await api('decide',{id,approve});
  say(message);await refresh();
}
function say(message,me=false,tools=[]){
  const el=document.createElement('div');el.className=me?'msg me':'msg';
  el.innerHTML=(me?'':'<span class="who">ATLAS</span>')+esc(message)+(tools?.length?`<span class="tool">${esc(tools.join(' → '))}</span>`:'');
  $('thread').append(el);$('thread').scrollTop=$('thread').scrollHeight;
}
function welcome(){
  $('thread').replaceChildren();
  say(data.stale?'暂时无法连接游戏宿主。我仍可以查询本地事件、审计和笔记。':
    `已接入 ${data.worlds.length} 个世界，正在持续巡检。\n\n可以问我「从雾港站怎么去星帆台」，或点击世界节点查看入口及管理操作。`);
}
async function ask(question){
  if(working||!question.trim())return;
  working=true;$('send').disabled=true;$('question').value='';say(question,true);
  try{
    const answer=await api('ask',{text:question});
    say(answer.message,false,answer.tools);
    if(answer.plan)review(answer.plan);
    await refresh();if(page!=='map')await search();
  }finally{working=false;$('send').disabled=false;}
}
function err(e){if($('panel').open)$('panel').close();toast(e.message);}
async function refresh(scan=false){
  data=await api(scan?'scan':'status');render();
}
async function click(e){
  const el=e.target.closest('button,[data-world]');if(!el||!data)return;
  const d=el.dataset;
  if(d.page)navigate(d.page);
  if(d.mode){mode=d.mode;graph();}
  if(d.world)inspect(d.world);
  if(d.plan)review(await api('plan',{world:d.plan,action:d.op}));
  if(d.impact){$('panel').close();await ask(title(d.impact)+'离线会影响哪些世界？');$('thread').scrollIntoView({block:'nearest'});}
  if(d.log){$('panel').close();navigate('event');$('filter').value=d.log;await search();}
  if(el.id==='scan'){
    el.disabled=true;
    try{await refresh(true);if(page!=='map')await search();toast(data.stale?'宿主连接失败':'巡检完成 · '+data.worlds.length+' 个世界');}
    finally{el.disabled=false;}
  }
  if(el.id==='more')navigate('event');
  if(el.id==='clear')welcome();
  if(el.id==='search'||el.id==='older')await search(el.id==='older');
  if(el.id==='confirm'||el.id==='cancel')await decide(el.id==='confirm');
  if(el.id==='close'){if(plan)await decide(false);else $('panel').close();}
  if(el.parentNode?.id==='quick')await ask(el.textContent);
}
document.addEventListener('click',e=>click(e).catch(err));
document.addEventListener('keydown',e=>{
  if(e.target.dataset.world&&['Enter',' '].includes(e.key)){e.preventDefault();inspect(e.target.dataset.world);}
});
$('panel').oncancel=e=>{if(plan){e.preventDefault();decide(false).catch(err);}};
$('ask').onsubmit=e=>{e.preventDefault();ask($('question').value).catch(err);};
$('question').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();$('ask').requestSubmit();}};
$('query').onkeydown=e=>{if(e.key==='Enter')search().catch(err);};
window.addEventListener('resize',()=>{if(data)graph();});
navigate('map');
async function poll(){
  try{await refresh();if(page==='event'&&rows.length<=60)await search();}
  catch{ $('conn').textContent='控制台已断开';$('warning').hidden=false;$('warning').textContent='管理服务连接中断，正在尝试重新连接。';}
  finally{setTimeout(poll,6000);}
}
poll();
