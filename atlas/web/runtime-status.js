const $=id=>document.getElementById(id);
const admin=document.body.dataset.operator==='local';
const labels={online:'上线',offline:'离线',transfer:'接收迁移','release-timeout':'等待旧席位回收',
  pause:'暂停入场',resume:'恢复入场',post:'发布公告',withdraw:'撤下公告',resolve:'标记为已处理'};
const states={open:'接收入场',paused:'暂停入场',full:'满员',offline:'离线'};
const category={movement:'移动与视角',portal:'跨世界传送',appearance:'身份与背包',idea:'玩法建议',other:'其他'};
const errors={LAST_ROUTE:'该世界没有其他可用的接待实例，已保留最后一个入口。',STALE_ACTION:'状态已变化，请刷新后重试。',BAD_TEXT:'内容不能为空或超出长度限制。'};
const icons=['M2 20v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M17 4q6 3 0 7M18 14q5 1 4 6',
  'M2 7l10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5','M3 6h18v12H3ZM8 6v12M16 6v12','M3 7h18l-4-4M21 17H3l4 4'];
let data,active='overview',pending=false,proposed,timer,toastTimer,stale=true;
const stamp=t=>new Date(t).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const clock=t=>new Date(t).toLocaleTimeString('zh-CN',{hour12:false});
const state=p=>!p.online?'offline':p.pausedUntil?'paused':p.active+p.pending>=p.slots?'full':'open';
function el(tag,text,cls){
  const x=document.createElement(tag);
  if(text!=null)x.textContent=text;
  if(cls)x.className=cls;
  return x;
}
function toast(text){
  clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;
  toastTimer=setTimeout(()=>$('toast').hidden=true,4200);
}
function navigate(){
  const links=[...document.querySelectorAll('nav a')].filter(a=>admin||!a.classList.contains('private'));
  const link=links.find(a=>a.hash===location.hash)??links[0];
  active=link.hash.slice(1);
  $('heading').textContent=link.firstChild.nextSibling.textContent.trim();
  for(const a of links)a.classList.toggle('active',a===link);
  for(const block of document.querySelectorAll('[data-show]'))block.hidden=!block.dataset.show.split(' ').includes(active);
  if(data)render();
  window.scrollTo(0,0);
}
function propose(action,detail){
  if(stale)return toast('请等待状态刷新后再操作。');
  proposed=action;
  $('reason').textContent=labels[action.op];$('detail').textContent=detail;
  $('limit').hidden=action.op!=='pause';$('minutes').value='15';
  $('commit').textContent='确认'+labels[action.op];$('confirm').showModal();
}
function renderFleet(){
  const list=data.instances.filter(p=>$('filter').value==='all'||state(p)===$('filter').value);
  const focus=document.activeElement?.dataset.control;
  const cards=list.map(p=>{
    const mode=state(p),row=el('article',null,'row');
    row.dataset.node=p.node;row.dataset.status=mode;
    const field=(text,label)=>{
      const s=el('span',text);if(label)s.dataset.col=label;row.append(s);return s;
    };
    field().append(el('b',p.title??p.world),el('code',p.node));
    const status=field();
    status.append(el('span',states[mode],'state '+mode));
    if(p.pausedUntil)status.append(el('code',clock(p.pausedUntil)+' 恢复'));
    const seats=field(p.online?p.active+' / '+p.slots:'—','席位');
    if(p.online){
      const meter=el('progress');meter.max=p.slots;meter.value=p.active;meter.setAttribute('aria-label','已用席位');seats.append(meter);
    }
    field(p.online?p.used+' / '+p.budget:'—','算力配额');
    field(p.online?p.ms+' ms':'—','探测耗时');
    if(admin){
      const paused=Boolean(p.pausedUntil),b=el('button',paused?'恢复':'暂停');
      const other=data.instances.some(other=>other.node!==p.node&&other.world===p.world&&state(other)==='open');
      b.disabled=stale||(!paused&&(!p.online||!other));b.dataset.control=p.node;
      b.title=b.disabled?'需要另一个可用实例接收玩家':b.textContent+'新玩家入场';
      b.setAttribute('aria-label',b.textContent+' '+p.node+' 入场');
      b.onclick=()=>propose({op:paused?'resume':'pause',node:p.node,revision:p.revision},
        (p.title??p.world)+' · '+p.node+'\n'+(paused?'恢复后，在线且有空位时会重新接收玩家。':'现有玩家可以继续探索，新玩家将分配给同一世界的其他实例。到期自动恢复。'));
      field().append(b);
    }
    return row;
  });
  $('instances').replaceChildren(...(cards.length?cards:[el('p','没有符合当前筛选的实例。','fine')]));
  if(focus)[...document.querySelectorAll('[data-control]')].find(b=>b.dataset.control===focus)?.focus({preventScroll:true});
}
function renderOps(){
  const {history,unresolved,inbox,actions,notice}=data.ops;
  const total=name=>history.reduce((n,h)=>n+h[name],0);
  const peak=Math.max(1,...history.flatMap(h=>[h.entries,h.crossings]));
  $('chart').replaceChildren(...history.map(h=>{
    const pair=el('div');
    pair.title=stamp(h.bucket)+'　进入 '+h.entries+'　穿越 '+h.crossings;pair.setAttribute('aria-label',pair.title);
    for(const key of ['entries','crossings']){
      const bar=el('span');bar.style.height=h[key]?Math.max(3,h[key]*100/peak)+'%':'0';pair.append(bar);
    }
    return pair;
  }));
  $('hours').replaceChildren(...history.map((h,i)=>el('span',i%4===0?String(new Date(h.bucket).getHours()).padStart(2,'0')+'h':'')));
  $('entries').textContent=total('entries');$('crossings').textContent=total('crossings');
  const down=data.instances.filter(p=>!p.online).length;
  $('alerts').textContent=unresolved+down+' 项待关注';
  $('tasks').replaceChildren(...[['#inbox','待处理反馈',unresolved+' 条'],['#fleet','离线实例',down+' 个'],
    ['#news','世界公告',notice.until?'展示中':'未发布'],['#log','近 24 时段受阻请求',total('blocked')+' 次']].map(([to,title,stat])=>{
      const a=el('a',title);a.href=to;a.append(el('b',stat+'　›'));return a;
    }));
  $('count').hidden=!unresolved;$('count').textContent=unresolved;
  $('bulletin').textContent=notice.until?notice.message+'\n展示至 '+stamp(notice.until):'暂无正在展示的公告。';
  $('withdraw').hidden=!notice.until;
  const items=inbox.filter(r=>Boolean(r.resolved)===($('ticketFilter').value==='closed'));
  const focus=document.activeElement?.dataset.ticket;
  $('tickets').replaceChildren(...(items.length?items.map(r=>{
    const div=el('div',null,'ticket'),text=el('div');
    text.append(el('small','#'+r.id+'　'+category[r.category]+'　'+r.node+'　'+stamp(r.at)),el('p',r.message));
    div.append(text);
    if(!r.resolved){
      const b=el('button','标记已处理');b.dataset.ticket=r.id;
      b.onclick=()=>propose({op:'resolve',id:r.id},'反馈 #'+r.id+'\n'+r.message);
      div.append(b);
    }else text.append(el('small','处理于 '+stamp(r.resolved)));
    return div;
  }):[el('p','当前列表为空。','fine')]));
  if(focus)document.querySelector('[data-ticket="'+focus+'"]')?.focus({preventScroll:true});
  $('actions').replaceChildren(...actions.map(a=>{
    const li=el('li');li.append(el('time',stamp(a.at)),el('code',a.target==='@notice'?'全服':a.target),
      el('span',labels[a.kind]+'　'+a.message+(a.untilMs?' · 截至 '+stamp(a.untilMs):'')));return li;
  }));
  if(!actions.length)$('actions').append(el('li','暂无操作记录。'));
}
function render(){
  const live=data.instances.filter(p=>p.online);
  const sum=key=>live.reduce((n,p)=>n+p[key],0);
  const available=live.filter(p=>state(p)==='open').reduce((n,p)=>n+p.slots-p.active-p.pending,0);
  const values=[['在场人数',sum('active'),'在线实例合计'],['在线实例',live.length+' / '+data.instances.length,
    new Set(data.instances.map(p=>p.world)).size+' 个登记世界'],['空闲席位',available,'可接收的新玩家'],['成功穿越',data.transfers,'本次运行累计']];
  $('numbers').replaceChildren(...values.map(([label,value,desc],i)=>{
    const card=el('div');card.append(el('span',label),el('strong',value),el('small',desc));
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');const path=document.createElementNS(svg.namespaceURI,'path');
    path.setAttribute('d',icons[i]);svg.append(path);card.append(svg);return card;
  }));
  $('summary').textContent='本次运行　'+data.arrivals+' 次进入　·　'+data.transfers+' 次迁移　·　'+data.handovers+' 次跨客户端交接';
  $('current').hidden=!data.notice;$('current').textContent=data.notice?'公告　'+data.notice.message:'';
  $('events').replaceChildren(...data.events.slice(0,active==='log'?24:5).map(e=>{
    const li=el('li');li.append(el('time',clock(e.time)),el('code',e.node),el('span',labels[e.kind]));return li;
  }));
  renderFleet();
  if(admin)renderOps();
}
async function refresh(action){
  if(pending)return;
  pending=true;clearTimeout(timer);
  try{
    const r=await fetch(admin?'/manage':'/runtime',admin?{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify(action??{op:'status'}),signal:AbortSignal.timeout(6000)}:{signal:AbortSignal.timeout(4500)});
    const result=await r.json();
    if(!r.ok)throw Error(result.error);
    data=result;stale=false;
    $('warning').hidden=true;$('sync').classList.remove('stale');
    $('sync').textContent='更新于 '+clock(Date.now());
    if(admin)$('game').href=data.game;
    render();
    if(action){
      if(action.op==='post')$('publish').reset();
      toast('已'+labels[action.op]);
    }
  }catch(e){
    stale=true;$('warning').hidden=false;
    $('warning').textContent=errors[e.message]??'暂时无法刷新，以下为上次观测。请先核实操作记录再重试。';
    $('sync').classList.add('stale');$('sync').textContent='连接中断';
    if(data)renderFleet();
    if(action)toast($('warning').textContent);
  }finally{
    pending=false;timer=setTimeout(()=>refresh(),document.hidden?10000:2500);
  }
}
$('filter').onchange=()=>{if(data)renderFleet();};
$('ticketFilter').onchange=()=>{if(data?.ops)renderOps();};
$('reload').onclick=()=>refresh();
$('cancel').onclick=()=>$('confirm').close();
$('commit').onclick=async()=>{
  const dialog=$('confirm');
  $('commit').disabled=true;
  while(pending)await new Promise(done=>setTimeout(done,40));
  $('commit').disabled=false;
  if(!dialog.open)return;
  if(stale)return toast('请等待下一次刷新。');
  if(proposed.op==='pause')proposed.minutes=Number($('minutes').value);
  $('confirm').close();void refresh(proposed);
};
$('withdraw').onclick=()=>propose({op:'withdraw',revision:data.ops.notice.revision},'撤下后玩家将不再看到这条公告。');
$('publish').onsubmit=e=>{
  e.preventDefault();
  const message=e.target.querySelector('textarea').value.trim();
  if(!message||!data?.ops)return toast('请输入公告内容并等待连接。');
  propose({op:'post',message,minutes:Number($('duration').value),revision:data.ops.notice.revision},
    (data.notice?'将替换当前公告。\n':'')+message+'\n展示 '+$('duration').selectedOptions[0].textContent);
};
if(admin)$('mode').textContent='本机运营台';
window.addEventListener('hashchange',navigate);
navigate();refresh();
