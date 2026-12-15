const $=id=>document.getElementById(id);
const names={online:'上线',offline:'离线',transfer:'接收迁移','release-timeout':'等待原席位超时回收'};
function el(tag,text){
  const n=document.createElement(tag);
  if(text!==undefined)n.textContent=text;
  return n;
}
async function update(){
  try{
    const r=await fetch('/runtime',{signal:AbortSignal.timeout(3500)});
    if(!r.ok)throw Error();
    const data=await r.json();
    const online=data.instances.filter(p=>p.online);
    $('summary').textContent=online.length+' / '+data.instances.length+' 个实例在线　·　'+data.arrivals+
      ' 次进入　·　'+data.transfers+' 次迁移　·　'+data.handovers+' 次跨客户端交接';
    $('instances').replaceChildren(...data.instances.map(p=>{
      const card=el('article'),head=el('div'),status=el('b',p.online?'● 在线':'○ 离线');
      if(!p.online)status.className='down';
      head.append(el('code',p.node),status);card.append(head,el('h2',p.title??p.world));
      if(p.online){
        const bar=el('progress');bar.max=p.slots;bar.value=p.active;
        card.append(el('span',p.active+' / '+p.slots+' 席　·　'+p.ms+' ms'),bar,
          el('p','算力配额 '+p.used+' / '+p.budget),el('p','每人 '+p.cost+' 单位　·　人数上限 '+p.capacity),
          el('small',p.engines.join(' · ')));
      }else card.append(el('p','已停止分配新玩家'));
      return card;
    }));
    $('events').replaceChildren(...data.events.slice(0,10).map(e=>
      el('li',new Date(e.time).toLocaleTimeString()+'　　 '+e.node+'　 ·　 '+names[e.kind])));
  }catch{$('summary').textContent='调度服务连接中断，正在重试。';$('instances').replaceChildren();}
  setTimeout(update,2000);
}
update();
