import {landscape} from './art.js';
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
const names={home:['创作总览','grid'],worlds:['世界目录','planet'],mine:['我的申请','file'],nodes:['节点管理','nodes'],review:['运营审核','shield'],guide:['开发指南','book']};
const hosting={origin:'基础节点',shared:'平台托管',remote:'独立托管'};
const statuses={pending:'待审核',returned:'已退回',approved:'已通过',registered:'已注册',live:'已上线'};
let state,own=[],queue=[],page,filters='all',draft={},timer;
const receipts=()=>{try{return JSON.parse(localStorage.getItem('oasis-receipts')||'[]').slice(0,100);}catch{return [];}};
const remember=ref=>{try{localStorage.setItem('oasis-receipts',JSON.stringify([...new Set([ref,...receipts()])].slice(0,100)));}catch{notify('请手动保存回执编号');}};
const game=location.hostname==='127.0.0.1'?location.protocol+'//127.0.0.1:4173/':'/';
const gameLink=`<a class="button" href="${game}" target="_blank" rel="noopener">进入绿洲 ${icon('go',16)}</a>`;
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
const send=()=>btn('start','提交世界','plus','primary');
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
function guide(){
  return `<article><h3>Engine SDK · Godot 4.5.1</h3><p>在编辑器中布置 OasisEntrance 和 OasisExit。生成世界清单，启动独立节点后提交 manifest.json 和 peer.json。无需上传工程或私钥。</p><pre>node sdk/engine-cli.js init garden
node sdk/engine-cli.js build garden --out garden-build
node sdk/engine-cli.js preview garden-build</pre>${btn('engine','接入 Godot','nodes','primary')}<h3>01　从模板开始</h3><p>使用星帆台模板，可直接修改世界 ID、名称、入口和向导台词。需要自定义剧情与几何模型时，使用 Creator SDK 1.1.0。</p>${btn('sample','下载星帆台 .oasis','download')}
  <h3>02　使用 SDK 打包</h3><p>在 SDK 目录执行以下命令。新世界从云汀站接入，玩家点亮灯塔后就能选择入口。</p><pre>node sdk/cli.js init icebay
node sdk/cli.js check icebay
node sdk/cli.js pack icebay
node sdk/cli.js preview icebay.oasis</pre>
  <h3>03　选择托管方式</h3><p>平台托管使用包里的状态台词和回退台词。独立托管需要提供与包匹配的 peer.json。外部对话服务由创作者在自己的服务器设置 OASIS_MODEL_URL，不要在页面填写地址、密码或密钥。</p>
  <pre>node sdk/cli.js serve icebay.oasis --host host.json
  --data ./creator --port 4190 --out peer.json</pre><p>将上面两行合并执行。host.json 由运营者提供。跨服务器部署还需配置 HTTPS 反向代理及 --url。只有经运营者核准的节点才能发布。</p>
  <h3>04　跟进审核</h3><p>匿名测试仅用于可公开的作品。提交后请保存回执编号，换浏览器可凭编号查询。审核通过、写入注册表、宿主重启并发现世界是三个不同步骤。</p>${send()}</article>`;
}
function render(){
  page=location.hash.slice(1)||'home';
  if(!Object.hasOwn(names,page)||page==='review'&&!state.admin)page='home';
  const online=state.worlds.filter(w=>w.online).length;
  const nav=k=>`<a href="#${k}" class="${page===k?'active':''}">${icon(names[k][1],19)}${names[k][0]}${k==='mine'&&own.length?'<b>'+own.length+'</b>':''}</a>`;
  $('#nav').innerHTML='<small>工作空间</small>'+['home','worlds','mine','nodes'].map(nav).join('')+(state.admin?nav('review'):'')+'<small>资源</small>'+nav('guide')+
      `<button data-action="sample">${icon('download',19)}示例世界包</button>`;
  $('#railfoot').innerHTML=`<div class="railstatus">${icon('line',19)}<span>${state.connected?'绿洲测试网':'本地工作区'}<small>${online} 个世界在线</small></span></div><small>CREATOR HUB　v1.4.0</small>`;
  $('.mobile').innerHTML=icon('menu');
  $('#crumb').innerHTML=`<span>创作者中心</span>${icon('more',14)}<b>${names[page][0]}</b>`;
  $('#top').innerHTML=`${state.admin?pill(true,'运营端'):pill(state.connected,'测试网已连接','宿主离线')}${gameLink}`;
  let body='';
  if(page==='home'){
    body=`<section class="hero">${landscape('hero')}<div class="intro"><div class="eyebrow"><i></i> OASIS CREATOR HUB</div>
    <h1>把你的世界接入绿洲</h1><p>在雾港开一扇通向 Godot 的门，或从云汀站接入故事世界。</p>
    <div class="tools">${send()}${btn('engine','接入 Godot','nodes')}<a class="button ghost" href="#guide">${icon('book')}开发指南</a></div></div>
    <button data-action="world" data-id="starport" class="caption">星帆台　/　STAR SAILS ${icon('go',14)}</button></section>`;
    if(!state.worlds.some(w=>w.node==='starport'))body=body.replace(/<button data-action="world" data-id="starport".*?<\/button>/,'');
    body+=title('世界目录 <em>'+state.worlds.length+'</em>',link('worlds','查看全部'))+cards(state.worlds.slice(0,4));
    body+=title('我的申请',link('mine','全部申请'))+table(own.slice(0,3));
  }else{
    if(page==='worlds')body=title('世界目录',send())+`<div class="filters">${['all','origin','shared','remote'].map(k=>btn('filter',hosting[k]??'全部','',filters===k?'selected':'',k)).join('')}</div>`+
      cards(state.worlds.filter(w=>filters==='all'||w.host===filters));
    if(page==='mine')body=title('我的申请',send())+`<p class="muted">记录保存在本浏览器。换设备后可使用申请回执查询。</p>${footer(btn('lookup','用回执查询','file')+btn('refresh','刷新','refresh'))}`+table(own);
    if(page==='nodes')body=title('节点管理',btn('refresh','刷新状态','refresh'))+nodes();
    if(page==='guide')body=title('开发指南')+guide();
    if(page==='review')body=title('运营审核',btn('refresh','刷新','refresh'))+table(queue);
  }
  $('#main').innerHTML=body;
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
  ${footer((node?btn('recheck','重新检测','refresh','',id):'')+gameLink)}`);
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
    keyval('角色对话',r.model==='scripted'?'预设台词':'创作者模型服务')+keyval('包内容',r.faces+' 个面 · '+r.phases+' 个状态 · '+r.endings+' 个结局')}
  ${r.peer?keyval('独立节点',r.peer.url)+keyval('节点公钥',r.peer.publicKey):''}
  ${r.reason?keyval('审核意见',r.reason):''}
  ${r.status==='registered'?'<p class="notice">已登记。宿主重启并发现节点后，世界才会出现在游戏里。</p>':''}
  ${state.admin?keyval('SHA-256',r.sha256):''}${receipt(r.ref)}
  ${state.admin&&r.status==='pending'?'<label for="reason">审核意见</label><textarea id="reason" maxlength="300" placeholder="退回时请写明原因"></textarea>':''}
  ${footer(controls)}`);
}
const input=(key,label,value='',max=48,tip='',lock=false)=>`<label>${label}<input name="${key}" maxlength="${max}" value="${esc(value)}" placeholder="${tip}" ${lock?'readonly':''} required></label>`;
const area=(key,label,value='',max=300,tip='',lock=false)=>`<label>${label}<textarea name="${key}" maxlength="${max}" placeholder="${tip}" ${lock?'readonly':''} required>${esc(value)}</textarea></label>`;
const steps=n=>`<div class="steps">${['选择世界','配置与申请','确认提交'].map((s,i)=>`<span class="${i<=n?'now':''}">0${i+1}　${s}</span>`).join('')}</div>`;
function start(remote=false){
  draft={host:remote?'remote':'shared'};
  dialog('提交世界',steps(0)+`<label class="drop" id="drop">${icon('upload',28)}<b>选择或拖入 .oasis 世界包</b><span>Creator SDK 1.1.0　·　最大 1 MiB</span><input id="file" type="file" accept=".oasis,application/json"></label>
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
    creator:template?'':m.author,entry:template?'':m.entry,intro:m.dialogue.intro,hint:m.dialogue.hint});
  configure();
}
function configure(){
  const remote=draft.host==='remote',d=draft,m=d.meta;
  dialog('配置世界',steps(1)+`<div class="success">${icon('check')}校验通过　·　${m.faces} 个三角面　·　${m.phases} 个状态　·　${m.endings} 个结局</div>
  <form id="config">
    <div class="split">
    <label>托管方式<select name="host"><option value="shared">平台托管</option>${d.template?'':'<option value="remote" '+(remote?'selected':'')+'>独立节点</option>'}</select></label>
    <label>对话模型<select name="model"><option value="scripted">状态台词</option>${remote?'<option value="adapter" '+(d.model==='adapter'?'selected':'')+'>自有 AI 适配器</option>':''}</select></label>
    ${input('id','世界 ID',d.id,48,'如 icebay',remote)}${input('title','世界名称',d.title,48,'如 冰湾',remote)}
    ${input('entry','云汀站入口按钮',d.entry,32,'如 乘船前往冰湾',remote)}${input('creator','公开署名',d.creator,40,'作者或工作室名称')}
    </div>
    ${remote?`<label>节点描述 · peer.json<input type="file" id="peer" accept=".json"></label><small>${d.peer?'已选节点 '+esc(d.peer.node):'包内容已锁定。自有模型地址只在独立节点设置，勿上传凭据。'}</small>`:''}
    ${area('description','世界简介',d.description,360,'写下这个世界的故事和玩法。')}
    <details><summary>${esc(m.guide)} · 角色模型配置</summary>${area('intro','自我介绍',d.intro,300,'',remote)}${area('hint','解谜提示',d.hint,300,'',remote)}</details>
    ${footer(btn('restart','重新选择')+'<button class="primary" type="submit">校验下一步 '+icon('arrow')+'</button>')}
  </form>`,true);
  const form=$('#config');
  form.elements.host.onchange=()=>{
    Object.assign(draft,Object.fromEntries(new FormData(form)));
    if(draft.host==='remote')Object.assign(draft,{id:m.id,title:m.title,entry:m.entry,intro:m.dialogue.intro,hint:m.dialogue.hint});
    configure();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    try{
      Object.assign(draft,Object.fromEntries(new FormData(form)));
      if(remote){
        const file=$('#peer').files[0];if(file)draft.peer=await fromFile(file,4096);
        if(draft.peer?.node!==d.id||draft.peer?.release!==d.source.sha256)throw Error('请选择与世界包匹配的 peer.json。');
        draft.pkg=d.source;
      }else{
        draft.pkg=await api('customize',{pkg:d.template?null:d.source,id:d.id,title:d.title,entry:d.entry,
          intro:d.intro,hint:d.hint,author:d.creator});
      }
      confirmSubmission();
    }catch(err){report(err);}
  };
}
function confirmSubmission(){
  const d=draft;
  dialog('确认入口申请',steps(2)+`<canvas id="mesh" width="780" height="224" aria-label="世界模型预览，左右拖动旋转"></canvas><h3>${esc(d.title)}</h3><p>${esc(d.description)}</p>
    ${keyval('连接路线','雾港站 → 云汀站 → '+d.title)}${keyval('世界 ID',d.id)}${keyval('公开署名',d.creator)}
    ${keyval('托管 / 对话',hosting[d.host]+' · '+(d.model==='adapter'?'自有 AI 适配器':'状态台词'))}
    ${keyval('包摘要',d.pkg.sha256.slice(0,22)+'…')}
    ${btn('draft','下载配置后的世界包','download','text')}
    <p class="notice">仅提交公开测试作品。审核通过后由运营者发布，状态可凭回执查询。</p>
    <label class="agree"><input id="agree" type="checkbox">我有权提交该作品，并同意公开试玩及展示署名。</label>
    ${footer(btn('back','上一步')+btn('submit','提交申请','upload','primary'))}`,true);
  preview($('#mesh'),d.pkg).catch(report);
}
async function submit(){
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
  if(action==='template')await setup(await api('template'),true);
  if(action==='sample')download(await api('template'));
  if(action==='draft')download(draft.pkg);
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
