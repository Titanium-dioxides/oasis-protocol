import {doorway,walk,travelSpeed} from './spatial.js';
const $=id=>document.getElementById(id);
const names={'oasis/compass':'指南针','oasis/archive-pass':'档案馆通行证','oasis/tide-glass':'潮汐琉璃'};
const element=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
const blocked={full:'暂时满员',paused:'暂停入场',offline:'暂时离线'};

// A path is guidance only. Every actual movement and door is checked by the world.
export function planRoute(map,start,door){
  const goal={x:door.x,z:door.z+1.25};
  function clear(a,b){
    const d=Math.hypot(b.x-a.x,b.z-a.z);
    if(d<.001)return true;
    const p={x:a.x,z:a.z};
    const pieces=Math.ceil(d);
    for(let i=0;i<pieces;i++){
      walk(map,p,(b.x-a.x)/d,(b.z-a.z)/d,d/(pieces*travelSpeed));
      if(Math.hypot(p.x-a.x-(b.x-a.x)*(i+1)/pieces,p.z-a.z-(b.z-a.z)*(i+1)/pieces)>.002)return false;
    }
    return true;
  }
  if(clear(start,goal))return [goal];
  const queue=[{x:start.x,z:start.z}],seen=new Set(['0,0']);
  for(let i=0;i<queue.length&&i<3600;i++){
    const p=queue[i];
    if(Math.hypot(goal.x-p.x,goal.z-p.z)<1.5&&clear(p,goal)){
      const points=[goal];
      for(let v=p;v.prev;v=v.prev)points.unshift({x:v.x,z:v.z});
      const path=[];let last=start;
      while(points.length){
        let j=points.length-1;
        while(j&&!clear(last,points[j]))j--;
        last=points[j];path.push(last);points.splice(0,j+1);
      }
      return path;
    }
    for(const [dx,dz] of [[0,-1],[-1,0],[1,0],[0,1]]){
      const next={x:p.x+dx*.5,z:p.z+dz*.5,prev:p};
      const k=Math.round((next.x-start.x)*2)+','+Math.round((next.z-start.z)*2);
      if(seen.has(k)||Math.abs(next.x)>map.width||Math.abs(next.z)>map.depth||!clear(p,next))continue;
      seen.add(k);queue.push(next);
    }
  }
  return [];
}

export function explorer({stop,turn,position,request,note}){
  const guest=document.body.dataset.runtime==='public';
  const panel=$('panel'),way=$('waypoint'),collection=$('collection');
  let state,map,target,path=[],metrics,view='routes',seen=0,loaded=false,lastDraw=0;
  let lastDistance=Infinity,lastProgress=0,feedbackBusy=false;
  const routeState=door=>{
    if(!metrics||!door||!door.to)return '';
    const rooms=metrics.instances.filter(r=>r.world===door.to&&r.online);
    if(!rooms.length)return 'offline';
    const open=rooms.filter(r=>!r.pausedUntil);
    return !open.length?'paused':open.every(r=>r.active+r.pending>=r.slots)?'full':'';
  };
  function cancel(){
    path=[];lastDistance=Infinity;
  }
  function seek(door){
    const {self}=position();
    const status=routeState(door);
    if(status)return note(blocked[status]);
    stop();target=door;cancel();
    path=planRoute(map,self,door);panel.close();
    if(!path.length)return note('找不到可走的路线，请试试手动移动。');
    lastProgress=performance.now();
    note('正在引导至 '+door.title+'　·　拖动或移动可停止',2300);
  }
  function steer(){
    if(!path.length)return;
    const {self}=position();
    if(doorway(map,self)?.id===target.id||routeState(target)){
      cancel();return [0,0];
    }
    const p=path[0],dx=p.x-self.x,dz=p.z-self.z,d=Math.hypot(dx,dz);
    if(d<.26){path.shift();lastDistance=Infinity;return [0,0];}
    if(d<lastDistance-.05){lastDistance=d;lastProgress=performance.now();}
    if(performance.now()-lastProgress>2200){
      cancel();note('前方受阻，请手动绕行后重试。');return [0,0];
    }
    turn(Math.atan2(-dx,-dz));
    return [dx/d,dz/d];
  }
  function draw(){
    if(!map)return;
    const {self,yaw}=position(),c=$('floorplan'),ctx=c.getContext('2d');
    const u=Math.min(540/(map.width*2),340/(map.depth*2));
    ctx.setTransform(u,0,0,u,c.width/2,c.height/2);
    ctx.clearRect(-40,-40,80,80);
    ctx.fillStyle='#182b29';ctx.strokeStyle='#8ba495';ctx.lineWidth=.16;
    ctx.fillRect(-map.width,-map.depth,map.width*2,map.depth*2);
    ctx.strokeRect(-map.width,-map.depth,map.width*2,map.depth*2);
    for(const b of map.blocks){
      ctx.fillStyle=b.type==='bench'?'#ae815f':'#638079';
      ctx.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);
    }
    for(const d of map.doors){
      ctx.save();ctx.translate(d.x,d.z);ctx.rotate(Math.PI/4);
      ctx.fillStyle=routeState(d)?'#cd916c':'#ffdb92';ctx.fillRect(-.62,-.62,1.24,1.24);ctx.restore();
    }
    ctx.save();ctx.translate(self.x,self.z);ctx.rotate(-yaw);
    ctx.fillStyle='#9aebce33';ctx.beginPath();ctx.arc(0,0,4,-2.21,-.93);ctx.lineTo(0,0);ctx.fill();
    ctx.fillStyle='#97f5d9';ctx.beginPath();ctx.moveTo(0,-1);ctx.lineTo(.74,.8);ctx.lineTo(0,.5);ctx.lineTo(-.74,.8);ctx.fill();
    ctx.restore();
  }
  function routes(){
    const links=map?.doors??[];
    $('destinations').replaceChildren(...links.map(door=>{
      const btn=element('button',''),reason=routeState(door),atDoor=state.near===door.id;
      btn.append(element('span',door.title),element('span',blocked[reason]??(atDoor?'穿过入口 ↗':'步行引导 →')));
      btn.disabled=Boolean(reason);
      btn.onclick=()=>{if(atDoor){panel.close();$('action').click();}else seek(door);};
      return btn;
    }));
    if(!links.length)$('destinations').textContent='此处没有已登记的出口';
    draw();
  }
  let lastGoal;
  function goal(){
    if(guest)return;
    const done=state?.world==='oasis/afterglow'&&state.assets.includes('oasis/tide-glass');
    const key=[state?.world,done,loaded,state?.identified].join('/');
    if(key===lastGoal)return;
    lastGoal=key;
    const text=done?'已带回档案馆':loaded?'已收藏 · 查看授权':state?.identified?'到访无潮庭院领取':'创建身份后可领取';
    collection.querySelector('em').textContent=text;
    $('story').textContent=done?'你已将庭院的潮汐琉璃带回档案馆。随时可以在旅客证里更改携带授权。':
      '庭院的浅水中藏着一块琉璃。用旅客身份到访即可领取，勾选档案馆的携带授权后，带它走回来。';
    $('goals').replaceChildren(...[['创建旅客身份',state?.identified],['到访无潮庭院',loaded],['携带琉璃回到余晖档案馆',done]]
      .map(([label,ok])=>{const li=element('li',label);if(ok)li.className='done';return li;}));
    const go=$('quest-action');
    const door=state?.identified&&!loaded&&map?.doors.find(d=>d.to==='oasis/stillwater');
    go.textContent=door?'引导我前往无潮庭院':!state?.identified?'创建旅客身份':'查看背包与授权';
    go.onclick=()=>{if(door)seek(door);else{panel.close();$('identity-button').click();}};
  }
  function tab(name){
    view=name;
    for(const b of panel.querySelectorAll('[data-tab]')){
      const active=b.dataset.tab===name;
      $(b.dataset.tab).hidden=!active;b.setAttribute('aria-pressed',String(active));
    }
    if(view==='routes')routes();
    if(view==='bag')goal();
    if(view==='community'){seen=metrics?.notice?.id;showNotice();}
    panel.scrollTop=0;
  }
  function show(name){
    cancel();stop();tab(name);panel.showModal();
  }
  function showNotice(){
    const message=metrics?.notice;
    const unread=Boolean(message&&seen!==message.id);
    $('news').textContent=message?.message??'当前暂无公告。';
    $('broadcast').hidden=!unread;
    $('broadcast').querySelector('span').textContent=message?.message??'';
    $('menu').classList.toggle('unread',unread);
  }
  async function poll(){
    try{
      const r=await fetch(guest?'/play/runtime':'/runtime',{signal:AbortSignal.timeout(4000)});
      if(!r.ok)throw Error();
      metrics=await r.json();showNotice();
      if(panel.open&&view==='routes'&&!$('destinations').contains(document.activeElement))routes();
    }catch{metrics=null;$('broadcast').hidden=true;$('news').textContent='连接中断，正在重新获取公告。';}
    setTimeout(poll,document.hidden?15000:5000);
  }
  $('feedback').onsubmit=async e=>{
    e.preventDefault();if(feedbackBusy)return;
    const btn=e.target.querySelector('button'),message=$('message'),result=$('feedback-status');
    if(!message.value.trim()){result.textContent='请填写具体内容。';return;}
    feedbackBusy=true;btn.disabled=true;
    try{
      const r=await request('feedback',{message:message.value,category:$('category').value});
      message.value='';result.textContent='反馈 #'+r.ticket+' 已送达运营台，感谢你的建议。';
    }catch(e){result.textContent=e.message==='FEEDBACK_LIMIT'?'每分钟可提交一次，你的内容已保留。':'发送失败，内容已保留，请稍后重试。';}
    finally{feedbackBusy=false;btn.disabled=false;}
  };
  for(const b of panel.querySelectorAll('[data-tab]'))b.onclick=()=>tab(b.dataset.tab);
  collection.onclick=()=>show('bag');way.onclick=()=>show('routes');
  $('broadcast').onclick=()=>show('community');
  panel.addEventListener('close',()=>tab('routes'));
  poll();
  return {show,steer,cancel,walking:()=>path.length>0,
    disconnect(){
      $('tag').textContent='连接中断 · 正在重试';
      $('caption').classList.add('offline');
    },
    update(data,nextMap,switched){
      $('caption').classList.remove('offline');
      state=data;map=nextMap;
      if(switched){
        cancel();target=map.doors[0];
        $('english').textContent=({'oasis/afterglow':'AFTERGLOW ARCHIVE','oasis/stillwater':'STILLWATER COURT'})[data.world]??data.world;
        $('maptitle').textContent=data.title;
        way.hidden=!target;
        loaded=false;
      }
      if(!data.identified)loaded=false;
      if(data.collection){
        const has=data.collection.includes('oasis/tide-glass');
        if(!loaded&&has&&switched&&data.world==='oasis/stillwater')note('获得「潮汐琉璃」 · 点击旅途收藏查看',4500);
        loaded=has;
      }
      collection.hidden=!['oasis/afterglow','oasis/stillwater'].includes(data.world);
      $('tag').textContent='已连接　·　同场 '+(data.peers.length+1)+' 人';
      $('guide').textContent=guest?'访客试玩 · 选择目的地即可开始步行引导。':data.assets.length?'已携带 '+data.assets.map(a=>names[a]??a).join('、')+'。':'当前没有向此世界共享物品。';
      $('guide').dataset.assets=data.assets.join(',');
      goal();
    },
    tick(time){
      if(!map||time-lastDraw<85)return;
      lastDraw=time;
      if(panel.open&&view==='routes')draw();
      if(!target)return;
      const {self,yaw}=position(),dx=target.x-self.x,dz=target.z-self.z;
      const near=doorway(map,self),action=$('action'),reason=blocked[routeState(near)];
      action.disabled=$('handover').disabled=Boolean(reason);
      if(near)action.textContent=reason??('E　进入 '+near.title+'  ↗');
      const angle=yaw-Math.atan2(-dx,-dz);
      way.querySelector('svg').style.transform='rotate('+angle+'rad)';
      way.querySelector('span').textContent=(path.length?'引导中 · ':'')+target.title;
      way.querySelector('b').textContent=blocked[routeState(target)]??(state.near===target.id?'已到达':Math.ceil(Math.hypot(dx,dz))+' m');
    }
  };
}
