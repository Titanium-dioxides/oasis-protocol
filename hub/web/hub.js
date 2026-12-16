import {landscape} from './art.js';
import {editStory} from './editor.js';
import {readStory} from './story.js';
import {talks} from './components.js';
import {planner} from './planner.js';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
 grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 planet:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM4 11C-8 24 29 10 20 6',
 file:'M6 3h9l4 4v14H5V3zM14 3v5h5M9 12h6M9 16h6',
 nodes:'M9 3h6v5H9zM2 16h7v5H2zM15 16h7v5h-7zM12 8v4m-7 4v-4h14v4',
 book:'M12 6C9 4 5 4 2 5v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1v14',
 arrow:'M4 12h16m-6-6 6 6-6 6',go:'M5 19 19 5M6 5h13v13',plus:'M5 12h14M12 5v14',
 box:'m12 2 9 5v10l-9 5-9-5V7zM3 7l9 5 9-5m-9 5v10M8 5l9 5',
 download:'M12 3v12M6 9l6 6 6-6M4 15v5h16v-5',close:'M5 5l14 14M19 5 5 19',
 shield:'M12 2 3 6v6c0 5 5 8 9 10 4-2 9-5 9-10V6zM8 12l3 3 5-6',
 line:'M2 12h5l3-9 4 18 3-9h5',more:'m9 5 7 7-7 7',menu:'M3 6h18M3 12h18M3 18h18',
 copy:'M8 8h12v13H8zM16 8V3H3v13h5',refresh:'M3 11a9 9 0 0 1 16-5l2 3m0-6v6h-6M21 13a9 9 0 0 1-16 5l-2-3m0 6v-6h6',
 upload:'M12 16V3m-6 6 6-6 6 6M4 16v5h16v-5',check:'m4 12 5 5L20 6',
 inbox:'M3 13 7 4h10l4 9v7H3zM3 13h6l1 3h4l1-3h6',edit:'m4 15 12-12 5 5-12 12H4zM14 5l5 5'
};
const icon=(name,n=18)=>`<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
const btn=(key,title,symbol='',cls='',id='')=>`<button type="button" class="${cls}" data-action="${key}" data-id="${esc(id)}">${symbol?icon(symbol):''}${esc(title)}</button>`;
const link=(to,label)=>`<a href="#${to}" class="subtle">${label}${icon('arrow',16)}</a>`;
const names={home:['创作总览','grid'],components:['世界组件','box'],worlds:['世界目录','planet'],mine:['我的申请','file'],nodes:['节点管理','nodes'],review:['运营审核','shield'],guide:['创作指南','book']};
const hosting={origin:'基础节点',shared:'平台托管',remote:'独立托管'};
const statuses={pending:'待审核',returned:'已退回',approved:'已通过',registered:'已注册',live:'已上线'};
let state,own=[],queue=[],page,filters='all',draft={},timer;
const receipts=()=>{try{return JSON.parse(localStorage.getItem('oasis-receipts')||'[]').slice(0,100);}catch{return [];}};
const remember=ref=>{try{localStorage.setItem('oasis-receipts',JSON.stringify([...new Set([ref,...receipts()])].slice(0,100)));}catch{notify('请手动保存回执编号');}};
function gameLink(){
  const game=location.hostname==='127.0.0.1'?location.protocol+'//127.0.0.1:'+Number(state.localPort??4173)+'/':'/';
  return `<a class="button" href="${game}journey" target="_blank" rel="noopener">进入雾港站 ${icon('go',16)}</a>`;
}
function notify(s){clearTimeout(timer);$('#message').textContent=s;$('#message').hidden=false;timer=setTimeout(()=>$('#message').hidden=true,4200);}
async function api(op,params={}){
  const res=await fetch('./api',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...params,op})});
  let value;try{value=await res.json();}catch{throw Error('服务暂时不可用，请稍后重试。');}
  if(!res.ok)throw Error(value.error||'请求未完成。');
  return value;
}
const dates=t=>new Date(t).toLocaleString('zh-CN',{hour12:false,month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
const pill=(ok,on='在线',off='离线')=>`<span class="badge ${ok?'ok':'off'}"><i></i>${ok?on:off}</span>`;
const title=(label,extra='')=>`<div class="heading"><h2>${label}</h2>${extra}</div>`;
const keyval=(k,v)=>`<div class="kv"><span>${k}</span><b>${esc(v)}</b></div>`;
function dialog(heading,html,wide=false){
  const panel=$('#panel');
  panel.className=wide?'wide':'';
  panel.innerHTML=`<div class="dhead"><h2>${esc(heading)}</h2><button class="icononly" aria-label="关闭" data-action="close">${icon('close',22)}</button></div><div class="inside">${html}<p id="error" role="alert"></p></div>`;
  if(!panel.open)panel.showModal();
  panel.scrollTop=0;
}
const footer=html=>`<div class="actions">${html}</div>`;
const send=()=>btn('start','导入世界包','plus','primary');
const empty=(msg,action='')=>`<div class="empty">${icon('inbox',25)}<span>${msg}</span>${action}</div>`;
function cards(list){
  return `<div class="cards">${list.map(w=>`<button class="card" data-action="world" data-id="${esc(w.node)}">
    <div class="cover">${landscape(w.node)}${pill(w.online)}</div>
    <div class="cardbody"><div><strong>${esc(w.title)}</strong><small>${esc(w.subtitle)}</small></div>${icon('more',17)}</div>
    <div class="cardfoot">${icon(w.host==='remote'?'nodes':'box',15)}${hosting[w.host]}<code>v${esc(w.version)}</code></div></button>`).join('')}</div>`;
}
function table(list){
  if(!list.length)return empty(page==='review'?'没有待处理的记录':'本浏览器还没有申请记录',page==='review'?'':btn('lookup','用回执查询','file','text'));
  return `<div class="list">${list.map(r=>{
    const s=r.status==='registered'&&state.worlds.some(w=>w.node===r.id&&w.online)?'live':r.status;
    return `<button class="row" data-action="detail" data-id="${r.ref}"><span class="glyph">${icon('box')}</span><span class="grow"><b>${esc(r.title)}</b><small>${esc(r.id)} · v${esc(r.version)}</small></span><span class="optional">${hosting[r.host]}</span><span class="optional">${dates(r.created)}</span><span class="state ${s}">${statuses[s]}</span>${icon('more')}</button>`;
  }).join('')}</div>`;
}
function nodes(){
  const all=[...state.worlds,{title:'角色对话',node:'voice',host:'origin',online:state.voice}];
  return `<p class="muted">最近一次发现 · ${dates(state.updated)}　独立节点由创作者维护。平台只展示连接状态和公开信息。</p>
  <div class="list">${all.map(w=>`<button class="row" data-action="node" data-id="${esc(w.node)}"><span class="glyph">${icon('nodes')}</span><span class="grow"><b>${esc(w.title)}</b><small>${esc(w.node)}</small></span><span class="optional">${hosting[w.host]}</span>${pill(w.online)}${icon('more')}</button>`).join('')}</div>
  ${title('独立节点申请',btn('remote','接入节点','plus','primary'))}${table(own.filter(r=>r.host==='remote'))}`;
}
const begin=()=>btn('template','用模板创作','edit','primary');
function guide(){
  return `<article>
  <h3>从一艘纸船开始</h3>
  <p>把星帆台改成你的目的地。你可以改写向导，也可以自己编排角色、事件和结局。</p>
  ${begin()}
  <h3>写一句让人想登船的话</h3>
  <p>试试把世界取名为「海上邮局」，ID 填 sea_post。把入口改成「乘纸船去寄信」，再让迟星自我介绍「我是迟星。海上邮局今晚还收最后一封信。」</p>
  <h3>世界里需要角色吗？</h3>
  <p>在「编排角色与剧情」中打开「角色 NPC」。移除最后一位角色即可做无 NPC 世界。想让守门人开门但不说话，选「只行动」，再回到场景把定时事件的执行者设为守门人。能交谈的角色也可以执行事件。</p>
  <h3>写一条新的支线</h3>
  <p>打开「编排角色与剧情」，在「角色 NPC」里添加邮差。切换到「场景与事件」，在开场点「新建分支与结局」，让邮差说出最后一句话。回到开场，把新选项改成「替我寄这封信」。</p>
  <p>只有一个选项的场景可以改为定时触发。点「试演剧情」检查分支和回答，再点「完成编辑」返回作品。</p>
  <details><summary>怎样让一位角色使用 AI 对话？</summary>
  <p>打开「编排角色与剧情」中的「角色 NPC」，选择角色，将对话方式设为「AI 对话」。填写性格、说话风格和知识边界。仍需准备自我介绍和提示，供模型离线时使用。</p>
  <p>下载世界包后，在运行节点设置 OASIS_CHAT_URL 和 OASIS_CHAT_MODEL_世界ID，按需设置 OASIS_CHAT_API_KEY。模型服务需支持 Chat Completions 格式。进入游戏后向该角色提问，角色下方会标出回答来源。试演只使用预设台词。</p></details>
  <h3>先下载，再决定要不要投稿</h3>
  <p>点「预览作品」核对入口与台词，拖动查看模型。点「下载世界包」保存作品，下次从「导入世界包」重新导入文件。只有申请公开试玩时才需要填写简介。</p>
  <details><summary>怎样亲自走进作品？</summary>
  <p>装好 Node.js 22.13+，把下载的文件放在绿洲源码根目录。首次运行先执行 npm ci --ignore-scripts，再按实际文件名运行下面的命令。</p>
  <pre>node sdk/cli.js preview sea_post.oasis</pre>
  <p>打开 http://127.0.0.1:4180/journey ，交还铜钥匙，登车去云汀站。灯塔亮起后选自己的入口，问迟星「你是谁？」。</p></details>
  <details><summary>想换模型或接入自己的对话服务？</summary>
  <p>在源码目录用 Creator SDK 生成工程。修改 model.obj 更换模型，调整 world.json 和 experience.json 设计剧情。先校验，再打包。</p>
  <pre>node sdk/cli.js init icebay
node sdk/cli.js check icebay
node sdk/cli.js pack icebay
node sdk/cli.js preview icebay.oasis</pre>
  <p>独立托管需要运营者提供 host.json。在自有节点配置 OASIS_MODEL_URL，地址和凭据留在本机。跨服务器部署另需配置 HTTPS 反向代理及 --url。</p>
  <pre>node sdk/cli.js serve icebay.oasis --host host.json --data ./creator --port 4190 --out peer.json</pre>
  ${btn('remote','接入节点','nodes')}</details>
  <details><summary>已有 Godot 工程？</summary>
  <p>使用 Godot 4.5.1 布置 OasisEntrance 和 OasisExit。下面的命令可以试建一个独立项目。申请接入需提供 manifest.json 与独立节点的 peer.json。</p>
  <pre>node sdk/engine-cli.js init garden
node sdk/engine-cli.js build garden --out garden-build
node sdk/engine-cli.js preview garden-build</pre>${btn('engine','接入 Godot','nodes')}</details>
  <details><summary>申请公开试玩后在哪里看进度？</summary>
  <p>保留回执，在提交时使用的创作者中心打开「我的申请」。审核通过后，由运营者登记作品并重启游戏服务。本机申请只在本机处理。</p>${link('mine','我的申请')}</details>
  </article>`;
}
function render(){
  page=location.hash.slice(1)||'home';
  if(!Object.hasOwn(names,page)||page==='review'&&!state.admin)page='home';
  const online=state.worlds.filter(w=>w.online).length;
  const nav=k=>`<a href="#${k}" class="${page===k?'active':''}">${icon(names[k][1],19)}${names[k][0]}${k==='mine'&&own.length?'<b>'+own.length+'</b>':''}</a>`;
  $('#nav').innerHTML='<small>工作空间</small>'+['home','components','worlds','mine','nodes'].map(nav).join('')+(state.admin?nav('review'):'')+'<small>资源</small>'+nav('guide')+
      `<button data-action="sample">${icon('download',19)}示例世界包</button>`;
  $('#railfoot').innerHTML=`<div class="railstatus">${icon('line',19)}<span>${state.connected?'绿洲测试网':'本地工作区'}<small>${online} 个世界在线</small></span></div><small>CREATOR HUB　v1.4.0</small>`;
  $('.mobile').innerHTML=icon('menu');
  $('#crumb').innerHTML=`<span>创作者中心</span>${icon('more',14)}<b>${names[page][0]}</b>`;
  $('#top').innerHTML=`${state.admin?pill(true,'运营端'):pill(state.connected,'游戏已连接','可编辑和下载')}${state.connected?gameLink():''}`;
  let body='';
  if(page==='home'){
    body=`<section class="hero">${landscape('hero')}<div class="intro"><div class="eyebrow"><i></i> OASIS CREATOR HUB</div>
    <h1>下一站，由你来写</h1><p>写角色台词，编排分支和结局，亲自试演每条路线。<br>先预览和下载，准备好再申请公开试玩。</p>
    <div class="tools">${begin()}${btn('start','导入世界包','upload','ghost')}${btn('engine','接入 Godot','nodes','ghost')}</div></div>
    <button data-action="world" data-id="starport" class="caption">星帆台　/　STAR SAILS ${icon('go',14)}</button></section>`;
    if(!state.worlds.some(w=>w.node==='starport'))body=body.replace(/<button data-action="world" data-id="starport".*?<\/button>/,'');
    body+=title('世界目录 <em>'+state.worlds.length+'</em>',link('worlds','查看全部'))+cards(state.worlds.slice(0,4));
    body+=title('我的申请',link('mine','全部申请'))+table(own.slice(0,3));
  }else{
    if(page==='worlds')body=title('世界目录',send())+`<div class="filters">${['all','origin','shared','remote'].map(k=>btn('filter',hosting[k]??'全部','',filters===k?'selected':'',k)).join('')}</div>`+
      cards(state.worlds.filter(w=>filters==='all'||w.host===filters));
    if(page==='mine')body=title('我的申请',send())+`<p class="muted">记录保存在本浏览器。换设备后可使用申请回执查询。</p>${footer(btn('lookup','用回执查询','file')+btn('refresh','刷新','refresh'))}`+table(own);
    if(page==='nodes')body=title('节点管理',btn('refresh','刷新状态','refresh'))+nodes();
    if(page==='guide')body=title('创作指南')+guide();
    if(page==='review')body=title('运营审核',btn('refresh','刷新','refresh'))+table(queue);
  }
  $('#main').innerHTML=body;
  if(page==='components'){
    const section=document.createElement('div');section.id='planner';
    $('#main').append(section);planner(section);
  }
}
async function refresh(){
  state=await api('status');
  own=await api('lookup',{refs:receipts()});
  if(state.admin)queue=await api('queue');
  render();
}

function worldInfo(id,node=false){
  const w=state.worlds.find(x=>x.node===id)??{node:'voice',title:'角色对话',host:'origin',online:state.voice,line:'角色模型节点根据授权的事实投影回答本次提问。'};
  dialog(node?'节点详情':w.title,`${node?'':'<div class="poster">'+landscape(id)+'</div>'}
  <div class="heading"><h3>${esc(w.title)}</h3>${pill(w.online)}</div><p>${esc(w.line)}</p>
  ${keyval('节点 ID',w.node)}${keyval('运行方式',hosting[w.host])}
  ${w.guide?keyval('向导',w.guide):''}${w.credit?keyval('创作署名',w.credit):''}
  ${w.version?keyval('内容版本',w.version):''}${w.node!=='voice'?keyval('入口',w.engine?'雾港站 · 穿越星门':w.node==='fogharbor'?'新旅程':w.node==='skypier'?'雾港站 · 交还铜钥匙':'云汀站 · 等灯塔亮起'):''}
  ${footer((node?btn('recheck','重新检测','refresh','',id):'')+gameLink())}`);
}
function download(pkg){
  const url=URL.createObjectURL(new Blob([JSON.stringify(pkg)],{type:'application/octet-stream'}));
  const a=document.createElement('a');a.href=url;a.download=pkg.engine?pkg.id+'.manifest.json':pkg.data.manifest.id+'.oasis';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
async function preview(canvas,pkg){
  const {vertices,indices}=await api('preview',{pkg});
  const ctx=canvas.getContext('2d'),points=[];
  const low=[Infinity,Infinity,Infinity],high=low.map(()=>-Infinity);
  for(let i=0;i<vertices.length;i+=3){
    const p=vertices.slice(i,i+3);
    p.forEach((v,k)=>{low[k]=Math.min(low[k],v);high[k]=Math.max(high[k],v);});
    points.push(p);
  }
  const size=178/Math.max(.000001,...high.map((v,k)=>v-low[k]));
  const normalized=points.map(p=>p.map((v,k)=>(v-(low[k]+high[k])/2)*size));
  const colors=[pkg.data.manifest.palette[1],pkg.data.manifest.palette[2],'#e0ecff','#a8a2da'];
  let angle=.32;
  function draw(){
    ctx.clearRect(0,0,780,224);
    const c=Math.cos(angle),s=Math.sin(angle);
    const view=normalized.map(([x,y,z])=>[390+x*c+z*s,112-y+(z*c-x*s)*.18,z*c-x*s]);
    const faces=[];
    for(let i=0;i<indices.length;i+=3){
      const p=indices.slice(i,i+3).map(n=>view[n]);
      faces.push({p,z:p[0][2]+p[1][2]+p[2][2],color:colors[i/3%4]});
    }
    for(const {p,color} of faces.sort((a,b)=>a.z-b.z)){
      ctx.beginPath();p.forEach(([x,y])=>ctx.lineTo(x,y));ctx.closePath();
      ctx.fillStyle=color;ctx.fill();ctx.strokeStyle='#0b1d31';ctx.stroke();
    }
    ctx.fillStyle='#b5d0e2';ctx.font='18px sans-serif';ctx.fillText('拖动旋转  ↔',18,204);
  }
  let start=null;
  canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);start=e.clientX;};
  canvas.onpointerup=canvas.onpointercancel=()=>start=null;
  canvas.onpointermove=e=>{
    if(start===null)return;
    angle+=(e.clientX-start)/70;start=e.clientX;draw();
  };
  draw();
}
function receipt(ref){
  return `<label>申请回执 · 请妥善保存</label><div class="receipt"><code>${esc(ref)}</code>${btn('copy','复制','copy','text',ref)}</div>`;
}
function detail(ref){
  const r=[...queue,...own].find(r=>r.ref===ref);
  if(!r)return;
  const controls=state.admin?btn('download','下载审核包','download','',ref)+
    (r.status==='pending'?btn('return','退回','','',ref)+btn('approve','通过审核','check','primary',ref):
    r.status==='approved'?btn('publish','发布到注册表','upload','primary',ref):''):'';
  dialog('申请详情',`<div class="heading"><h3>${esc(r.title)}</h3><span class="state ${r.status}">${statuses[r.status]}</span></div>
  <p>${esc(r.description)}</p>${keyval('世界 ID',r.id)}${keyval('提交署名',r.creator)}${keyval('原作署名',r.author)}${keyval('接入方式',hosting[r.host])}
  ${keyval('入口按钮',r.entry)}${r.engine?keyval('引擎',r.engine)+keyval('出口去向',r.outbound):
    keyval('角色对话',r.aiCount?r.aiCount+' 名角色请求 AI 对话':r.talkCount===0?'未启用':r.model==='scripted'?'预设台词':'创作者模型服务')+keyval('包内容',r.faces+' 个面 · '+r.phases+' 个状态 · '+r.endings+' 个结局')}
  ${r.peer?keyval('独立节点',r.peer.url)+keyval('节点公钥',r.peer.publicKey):''}
  ${r.reason?keyval('审核意见',r.reason):''}
  ${r.status==='registered'?'<p class="notice">已登记。宿主重启并发现节点后，世界才会出现在游戏里。</p>':''}
  ${state.admin?keyval('SHA-256',r.sha256):''}${receipt(r.ref)}
  ${state.admin&&r.status==='pending'?'<label for="reason">审核意见</label><textarea id="reason" maxlength="300" placeholder="退回时请写明原因"></textarea>':''}
  ${footer(controls)}`);
}
const input=(key,label,value='',max=48,tip='',lock=false)=>`<label>${label}<input name="${key}" maxlength="${max}" value="${esc(value)}" placeholder="${tip}" ${lock?'readonly':''} required></label>`;
const area=(key,label,value='',max=300,tip='',lock=false)=>`<label>${label}<textarea name="${key}" maxlength="${max}" placeholder="${tip}" ${lock?'readonly':''} required>${esc(value)}</textarea></label>`;
const steps=n=>`<div class="steps">${['选择起点','编辑作品','预览与保存'].map((s,i)=>`<span class="${i<=n?'now':''}">0${i+1}　${s}</span>`).join('')}</div>`;
function start(remote=false){
  draft={host:remote?'remote':'shared',model:'scripted'};
  dialog('导入世界包',steps(0)+`<label class="drop" id="drop">${icon('upload',28)}<b>选择或拖入 .oasis 世界包</b><span>Creator SDK 1.1.0　·　最大 1 MiB</span><input id="file" type="file" accept=".oasis,application/json"></label>
  ${remote?'<p>独立节点需提供与世界包匹配的 peer.json。</p>':`<button class="template" data-action="template"><span class="thumb">${landscape('starport')}</span><span class="grow">使用星帆台模板<small>没有世界包？从一艘纸船开始创作。</small></span>${icon('more')}</button>`}
  <p class="notice">当前为匿名 HTTP 测试环境。请只提交可公开的内容，不要上传密码、密钥或未公开的作品。</p>`,true);
  const drop=$('#drop');
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('hover');};
  drop.ondragleave=()=>drop.classList.remove('hover');
  drop.ondrop=e=>{e.preventDefault();readSource(e.dataTransfer.files[0]).catch(report);};
  $('#file').onchange=e=>readSource(e.target.files[0]).catch(report);
}
async function fromFile(file,size){
  if(!file||file.size>size)throw Error('请检查文件大小和格式。');
  try{return JSON.parse(await file.text());}catch{throw Error('文件不是有效的 JSON 数据。');}
}
async function readSource(file){
  if(!file?.name.endsWith('.oasis'))throw Error('请选择 .oasis 文件。');
  await setup(await fromFile(file,1048576),false);
}
async function setup(pkg,template){
  const m=await api('inspect',{pkg});
  Object.assign(draft,{source:pkg,meta:m,template,id:template?'':m.id,title:template?'':m.title,
    creator:template?'':m.author,entry:template?'':m.entry,intro:m.dialogue?.intro,hint:m.dialogue?.hint});
  configure();
}
function storyEditor(){
  Object.assign(draft,Object.fromEntries(new FormData($('#config'))));
  const story=structuredClone(draft.story??readStory(draft.source.data));
  const first=story.actors.find(talks);
  if(first)Object.assign(first,{intro:draft.intro,hint:draft.hint});
  dialog('编排角色与剧情','<div id="studio"></div>',true);
  const panel=$('#panel');
  const finish=edited=>{
    panel.oncancel=null;
    if(edited){
      const {intro,hint}=edited.actors.find(talks)??{};
      Object.assign(draft,{story:edited,intro,hint});
    }
    configure();
  };
  panel.oncancel=e=>{e.preventDefault();report(Error('请点「完成编辑」保留修改，或选择「放弃本次修改」。'));};
  panel.querySelector('[data-action=close]').remove();
  editStory($('#studio'),draft.source.data,story,finish);
}
function configure(){
  const remote=draft.host==='remote',d=draft,m=d.meta;
  const story=remote?null:d.story,guide=story?story.actors.find(talks)?.name:m.guide;
  const cast=story?.actors??d.source.data.experience.npcs;
  const aiCount=cast?.filter(n=>n.mode==='ai').length??0;
  const stats=story?`${story.actors.length} 名角色 · ${story.scenes.length} 幕 · ${story.scenes.filter(s=>!s.events.length).length} 个结局`:`${m.npcs} 名角色 · ${m.phases} 幕 · ${m.endings} 个结局`;
  dialog(d.template?'改写星帆台':'编辑作品',steps(1)+`${d.template?'<p>写下目的地和入口，或直接从编排剧情开始。预览会将作品发给当前创作者中心校验，请只使用可公开的素材。</p>':`<div class="success">${icon('check')}校验通过　·　${m.faces} 个三角面</div>`}
  <form id="config">
    <div class="split">
    ${d.template?'':`<label>托管方式<select name="host"><option value="shared">平台托管</option><option value="remote" ${remote?'selected':''}>独立节点</option></select></label>
    ${!guide?keyval('角色对话','未启用'):cast?.some(n=>n.mode)?keyval('角色对话',aiCount?aiCount+' 名角色请求 AI 对话':'预设台词'):`<label>对话模型<select name="model"><option value="scripted">状态台词</option>${remote?'<option value="adapter" '+(d.model==='adapter'?'selected':'')+'>自有 AI 适配器</option>':''}</select></label>`}`}
    ${input('title','世界名称',d.title,48,'如 海上邮局',remote)}${input('entry','云汀站入口按钮',d.entry,32,'如 乘纸船去寄信',remote)}
    ${input('id','世界 ID',d.id,48,'如 sea_post',remote)}${input('creator','公开署名',d.creator,40,'你的笔名或工作室名称')}
    </div>
    ${remote?`<label>节点描述 · peer.json<input type="file" id="peer" accept=".json"></label><small>${d.peer?'已选节点 '+esc(d.peer.node):'包内容已锁定。自有模型地址只在独立节点设置，勿上传凭据。'}</small>`:''}
    ${remote?'':'<small>世界 ID 用小写字母开头，可含小写字母、数字、连字符和下划线。</small>'}
    ${remote?'':`<div class="story-entry">${btn('story','编排角色与剧情','edit')}<small>${stats}</small></div>`}
    ${guide?`<details ${d.template?'open':''}><summary>${esc(guide)} · 向导台词</summary>${area('intro','自我介绍',d.intro,300,'',remote)}${area('hint','解谜提示',d.hint,300,'',remote)}</details>`:''}
    ${footer(btn('restart','重新选择')+'<button class="primary" type="submit">预览作品 '+icon('arrow')+'</button>')}
  </form>`,true);
  const form=$('#config');
  if(!d.template)form.elements.host.onchange=()=>{
    Object.assign(draft,Object.fromEntries(new FormData(form)));
    if(draft.host==='remote'){
      draft.local={id:d.id,title:d.title,entry:d.entry,intro:d.intro,hint:d.hint};
      Object.assign(draft,{id:m.id,title:m.title,entry:m.entry,intro:m.dialogue?.intro,hint:m.dialogue?.hint});
    }else Object.assign(draft,draft.local,{model:'scripted'});
    configure();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    try{
      Object.assign(draft,Object.fromEntries(new FormData(form)));
      if(!remote&&!/^[a-z][a-z0-9_-]{0,47}$/.test(draft.id))throw Error('世界 ID 请用小写字母开头，只能含小写字母、数字、下划线和连字符。');
      if(remote){
        const file=$('#peer').files[0];if(file)draft.peer=await fromFile(file,4096);
        if(draft.peer?.node!==d.id||draft.peer?.release!==d.source.sha256)throw Error('请选择与世界包匹配的 peer.json。');
        draft.pkg=d.source;
      }else{
        draft.pkg=await api('customize',{pkg:d.template?null:d.source,id:d.id,title:d.title,entry:d.entry,
          intro:d.intro,hint:d.hint,author:d.creator,story:d.story});
      }
      confirmSubmission();
    }catch(err){report(err);}
  };
}
function confirmSubmission(){
  const d=draft;
  const aiCount=d.pkg.data.experience.npcs?.filter(n=>n.mode==='ai').length??0;
  dialog('预览与保存',steps(2)+`<canvas id="mesh" width="780" height="224" aria-label="世界模型预览，左右拖动旋转"></canvas>
    <h3>${esc(d.title)}</h3>
    ${keyval('云汀站入口',d.entry)}
    ${d.pkg.data.experience.dialogue?keyval((d.host==='remote'?d.meta.guide:d.story?.actors.find(talks)?.name??d.meta.guide)+' · 自我介绍',d.intro)+keyval('解谜提示',d.hint):keyval('角色对话','未启用')}
    ${keyval('剧情', (d.pkg.data.experience.npcs?.length??1)+' 名角色 · '+Object.keys(d.pkg.data.experience.screens).length+' 幕 · '+(Object.keys(d.pkg.data.world.rules.actions).length-1)+' 个事件')}
    ${aiCount?keyval('AI 对话',aiCount+' 名角色 · 需运行节点配置模型')+'<p>请在节点设置 OASIS_CHAT_URL 和 OASIS_CHAT_MODEL_'+esc(d.id)+'。未配置时使用预设台词。</p>':''}
    <p class="notice">关闭前请下载作品。下次点「导入世界包」导入文件即可继续编辑。</p>
    ${footer(btn('back','返回编辑')+btn('draft','下载世界包','download','primary'))}
    <details class="apply"><summary>申请公开试玩</summary>
    ${area('description','世界简介（仅用于申请）',d.description,360,'潮水每天只带走一封信。你会把它寄给黎明，还是长夜？')}
    ${keyval('世界 ID',d.id)}${keyval('公开署名',d.creator)}
    ${keyval('托管 / 对话',hosting[d.host]+' · '+(!d.pkg.data.experience.dialogue?'无对话':aiCount?'按角色接入 AI':d.model==='adapter'?'自有 AI 适配器':'状态台词'))}
    ${keyval('包摘要',d.pkg.sha256.slice(0,22)+'…')}
    <p class="notice">申请将提交给当前创作者中心，由运营者审核。请保存回执，稍后在「我的申请」查询。</p>
    <label class="agree"><input id="agree" type="checkbox">我有权提交该作品，并同意公开试玩及展示署名。</label>
    ${footer(btn('submit','提交申请','upload','primary'))}</details>`,true);
  $('#panel [name=description]').oninput=e=>{d.description=e.target.value;};
  preview($('#mesh'),d.pkg).catch(report);
}
async function submit(){
  if(!draft.description?.trim())throw Error('请填写用于申请的世界简介。');
  if(!$('#agree').checked)throw Error('请先确认作品授权。');
  const {pkg,creator,description,host,model,peer}=draft;
  const r=await api('submit',{pkg,creator,description,host,model,peer:host==='remote'?peer:undefined,agree:true});
  remember(r.ref);
  dialog('申请已提交',`<div class="success">${icon('check')}${esc(r.title)} · 等待运营者审核</div>${receipt(r.ref)}${footer(btn('mine','查看我的申请','arrow','primary'))}`);
  draft={};await refresh();
}
function report(err){
  if($('#panel').open&&$('#error')){ $('#error').textContent=err.message;$('#error').scrollIntoView({block:'nearest'}); }
  else notify(err.message);
}
function hideMenu(){document.body.classList.remove('menu');$('#veil').hidden=true;}
function goTo(page){$('#panel').close();location.hash=page;render();}
async function engineSubmit(){
  const read=async id=>{
    const file=$(id).files[0];
    if(!file||file.size>65536)throw Error('请分别选择不超过 64 KiB 的清单和节点描述。');
    try{return JSON.parse(await file.text());}catch{throw Error('请选择有效的 JSON 文件。');}
  };
  const pkg=await read('#manifest'),peer=await read('#enginePeer');
  if(pkg.format!=='oasis-engine/1.4.0'||!$('#engineAgree').checked)throw Error('请核对引擎版本并确认公开试玩授权。');
  const r=await api('submit',{pkg,peer,host:'remote',model:'engine',agree:true,
    creator:$('#engineAuthor').value.trim(),description:$('#engineDescription').value.trim()});
  remember(r.ref);await refresh();detail(r.ref);
}
async function act(action,id){
  if(action==='story')storyEditor();
  if(action==='engine')dialog('接入 Godot 世界',`
    <p>Engine SDK 1.4.0 · 只登记世界清单和公开节点。工程与资源由你托管。</p>
    <label>世界清单 · manifest.json<input type="file" id="manifest" accept=".json"></label>
    <label>节点描述 · peer.json<input type="file" id="enginePeer" accept=".json"></label>
    <label>公开署名<input id="engineAuthor" maxlength="40"></label>
    <label>世界简介<textarea id="engineDescription" maxlength="360"></textarea></label>
    <label><input type="checkbox" id="engineAgree"> 我有权授权该世界公开试玩，已确认文件不含私钥。</label>
    ${footer(btn('engineSubmit','提交引擎申请','upload','primary'))}`);
  if(action==='engineSubmit')await engineSubmit();
  if(action==='menu'){document.body.classList.add('menu');$('#veil').hidden=false;}
  if(action==='close')$('#panel').close();
  if(action==='start'||action==='restart'||action==='remote')start(action==='remote');
  if(action==='template'){
    draft={host:'shared',model:'scripted'};
    await setup(await api('template'),true);
  }
  if(action==='sample')download(await api('template'));
  if(action==='draft'){download(draft.pkg);notify('已请求下载世界包，未提交申请。');}
  if(action==='back')configure();
  if(action==='submit')await submit();
  if(action==='mine')goTo('mine');
  if(action==='detail')detail(id);
  if(action==='world'||action==='node')worldInfo(id,action==='node');
  if(action==='filter'){filters=id;render();}
  if(action==='refresh'||action==='recheck'){
    await refresh();if(action==='recheck')worldInfo(id,true);notify('已更新连接状态');
  }
  if(action==='copy'){
    const el=document.createElement('textarea');el.value=id;$('#panel').append(el);el.select();
    const done=document.execCommand('copy');el.remove();
    if(!done)throw Error('请选中回执编号手动复制。');
    $('[data-action="copy"]').textContent='已复制';
  }
  if(action==='lookup')dialog('查询申请',input('ref','32 位回执编号','',32)+footer(btn('find','查询','arrow','primary')));
  if(action==='find'){
    const ref=$('[name=ref]').value.trim();
    if(!(await api('lookup',{refs:[ref]})).length)throw Error('未找到回执，请核对编号。');
    remember(ref);await refresh();detail(ref);
  }
  if(action==='download')download(await api('package',{ref:id}));
  if(action==='approve'||action==='return'){
    await api('review',{ref:id,status:action==='approve'?'approved':'returned',reason:$('#reason').value});
    await refresh();detail(id);
  }
  if(action==='publish')dialog('确认发布',`<p>写入已审核世界的注册记录，不覆盖同名世界。宿主下次启动时会加载该记录。不会自动重启游戏。</p>${footer(btn('detail','返回','','',id)+btn('register','确认写入','check','primary',id))}`);
  if(action==='register'){await api('publish',{ref:id});await refresh();detail(id);}
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-action]');
  if(e.target.closest('a')||e.target===$('#veil'))hideMenu();
  if(!b||b.disabled)return;
  if(b.closest('aside'))hideMenu();
  b.disabled=true;
  if($('#error'))$('#error').textContent='';
  try{await act(b.dataset.action,b.dataset.id);}catch(err){report(err);}finally{b.disabled=false;}
});
window.addEventListener('hashchange',()=>{hideMenu();if(state)render();refresh().catch(report);scrollTo(0,0);});
refresh().catch(e=>{$('#main').innerHTML=empty('暂时无法连接创作者中心',btn('refresh','重新连接','refresh'));report(e);});
