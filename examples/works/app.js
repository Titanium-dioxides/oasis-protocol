import works from './program.json' with {type:'json'};
import {catalog} from '../../sdk/composition.js';
import {create,film,tick,craft,keys} from './engine.js';
import {player,duration} from './music.js';
import {paint} from './paint.js';
import {connectSail,selectSail,simulation} from './sail.js';

const main=document.querySelector('main'),saveKey='oasis.works.garden.1';
function el(parent,tag,txt='',cls=''){
  const node=document.createElement(tag);
  node.className=cls;node.textContent=txt;parent.append(node);return node;
}
function surface(parent,width,label){
  const canvas=el(parent,'canvas');canvas.width=width;canvas.height=width*9/16;
  canvas.setAttribute('aria-label',label);return canvas;
}
const number=i=>String(i).padStart(2,'0');
async function gallery(){
  const intro=el(main,'section','','intro');
  el(intro,'small','FIELD NOTES　 /　 01 — 05');
  el(intro,'h1','海岸来信');
  el(intro,'p','五件交互作品，共用一套 OASIS 组件。挑一件开始，展开组件清单就能看到每次操作触发了什么。');
  const grid=el(main,'section','','grid');
  for(const [i,w] of works.entries()){
    const s=await create(w);
    const card=el(grid,'a','','card');card.href='#'+w.id;
    const canvas=surface(card,i===0?1120:640,w.title);
    if(!i){film(s,6);s.caption='';}
    else if(w.id==='garden')s.grown=[0,1,2];
    else if(w.id==='flock')for(const b of s.birds){b.x+=b.id*29;b.y+=Math.sin(b.id/3)*75;}
    const copy=el(card,'div','','copy');
    el(copy,'small',number(i+1)+'　/　'+w.kind+'　 ·　'+s.plan.order.length+' 组件');
    el(copy,'h2',w.title+'　↗');
    el(copy,'p',w.description);
    paint(canvas,s);await s.close();
  }
}
function radioRoom(s,code,status){
  const id=crypto.randomUUID();
  let closed=false,timer,capacity;
  function send(leave=false){
    return fetch('/signal',{method:'POST',keepalive:leave,body:JSON.stringify({id,code,dial:s.dial,leave}),
      signal:AbortSignal.timeout(3500)});
  }
  async function poll(){
    try{
      const res=await send(),snapshot=await res.json();
      if(closed)return;
      if(snapshot.full){s.signal=null;status.textContent='两座岛都有人了，正在等候空位…';return;}
      if(!res.ok||snapshot.capacity!==capacity)throw Error();
      s.call('net.sync',snapshot);
      status.textContent=(s.seat?'东岛':'西岛')+'　'+s.peers+'/2　·　'+(s.signal.won?'收到，明天见。':'请告诉对岸调到 '+snapshot.hint+' 频道');
    }catch{
      if(!closed){s.signal=null;status.textContent='电台离线，正在重连…';}
    }finally{if(!closed)timer=setTimeout(poll,550);}
  }
  return {connect:n=>{capacity=n;poll();},leave(){
    closed=true;clearTimeout(timer);send(true).catch(()=>{});
  }};
}
async function play(w,code){
  const sound=player();
  let room,selection,remote,advance,executionNote;
  if(w.id==='sail'){
    const pending=el(main,'p','正在检查运行条件…','intro');
    try{selection=await selectSail(code);}
    catch(e){
      const reasons=e.rejected?.find(r=>r.id===code)?.reasons??[];
      pending.textContent=reasons.includes('LATENCY')?'服务器往返延迟超过 250 ms，请稍后重试。':
        '当前运行方式不可用，请检查设备能力和本机服务。';
      el(main,'a','返回作品集　').href='#';
      el(main,'a','　本机运行').href='#sail/local';
      el(main,'button','重试').onclick=route;
      return;
    }
    pending.remove();
  }
  const s=await create(w,{selection,sound,load:()=>localStorage.getItem(saveKey),save:v=>localStorage.setItem(saveKey,v),room:n=>room.connect(n)});
  const abort=new AbortController(),signal=abort.signal;
  const listen=(node,name,fn)=>node.addEventListener(name,fn,{signal});
  const header=el(main,'section','','top');
  el(header,'a','‹　作品集').href='#';
  el(header,'h2',w.title);
  el(header,'small',w.en);
  const panel=el(main,'div','','play');
  const canvas=surface(panel,1280,w.description);
  const transcript=el(panel,'div','','transcript');
  transcript.hidden=!['rest','garden'].includes(w.id);
  const bar=el(panel,'div','','bar'),buttons=el(bar,'div','','actions'),status=el(bar,'output');
  const guide=el(panel,'p','','guide');
  if(selection){
    const section=el(panel,'section','','execution');
    const controls=el(section,'nav');
    const active=selection.profile.id;
    el(controls,'span','运行方式');
    for(const [id,label] of [['local','本机'],['server','服务器']]){
      const a=el(controls,'a',label);a.href='#sail/'+id;
      if(id===active){a.setAttribute('aria-current','true');a.removeAttribute('href');}
    }
    el(controls,'small','切换后重新开局');
    executionNote=el(section,'span','本机模拟　·　本机绘制　·　无状态上传');
    if(active==='server')remote=connectSail(s,selection.rttMs,(text,error)=>{
      executionNote.textContent=text;executionNote.classList.toggle('error',error);
    });
    else advance=simulation(s,tick,performance.now());
  }
  const info=el(panel,'details'),summary=el(info,'summary');
  el(info,'p','测试重点　'+w.probe);
  const list=el(info,'div','','list');
  const rows=s.plan.order.map(r=>{
    const id=r.id+'/'+r.key,node=el(list,'div');
    el(node,'span',catalog[r.key].label+(s.locations?'　·　'+(s.locations.get(id)==='server'?'服务器':'本机'):''));
    el(node,'code',id);
    return {node,id};
  });
  const url=URL.createObjectURL(new Blob([JSON.stringify(w.manifest,null,2)],{type:'application/json'}));
  const link=el(info,'a','下载组件清单 ↓');link.href=url;link.download=w.id+'.json';
  if(selection){
    const descriptor=el(info,'a','　　下载执行方案 ↓');descriptor.href='./sail.execution.json';descriptor.download='sail.execution.json';
  }
  let pointer=null,playing=false,raf,used=-1,prev=performance.now(),lastFrame=-1,choice,toggle,muter;
  const down=new Set();
  function button(label,fn,primary=false){
    const b=el(buttons,'button',label,primary?'primary':'');
    listen(b,'click',fn);return b;
  }
  function mute(){
    muter=button('静音',()=>{s.call('audio.master',s.muted);muter.textContent=s.muted?'打开声音':'静音';});
  }
  const reset=()=>button('重新开始',route);
  function begin(t){
    sound.open();film(s,t);s.call('media.soundtrack');s.call('audio.master',!s.muted);playing=true;
  }
  function pick(i){
    status.textContent=s.call('interaction.pickup',i)?'已采集 '+keys[i]:'花篮已满，先清空吧。';
  }
  if(w.id==='rest'){
    toggle=button('播放',()=>{
      if(playing){playing=false;sound.pause();return;}
      if(s.done)s.answer=false;
      begin(s.done?0:s.time);
    },true);
    choice=button('替她弹完',()=>s.call('action.choose'));choice.disabled=true;
    button('跳到选择',()=>{s.answer=false;begin(24);});mute();
    guide.textContent='片长 44 秒。第 24 到 32 秒间选「替她弹完」，或让那四拍空过去。两次选择会听到不同的结尾。';
  }else if(w.id==='garden'){
    keys.forEach((k,i)=>button(k,()=>pick(i)));
    button('种下',()=>{status.textContent=craft(s)+(s.storageError?' · 存档不可用':'');},true);
    button('清空花篮',()=>{s.bag=[];status.textContent='已清空花篮';});
    button('重置花房',()=>{
      if(!confirm('清除本机这座花房的种植记录？'))return;
      s.call('state.checkpoint',[]);route();
    });
    status.textContent=s.storageError?'存档不可用':'已培育 '+s.grown.length+'/3';
    guide.textContent='点击材料装入花篮，任选两种不同的材料种下。花篮最多装三件，种成的植物会保存在本机。';
  }else if(w.id==='radio'){
    if(!/^[a-f0-9]{6}$/.test(code)){code=crypto.randomUUID().slice(0,6);history.replaceState(null,'','#radio/'+code);}
    room=radioRoom(s,code,status);s.call('net.room');
    const adjust=step=>{sound.open();s.call('interaction.switch',step);};
    button('− 降频',()=>adjust(-1));button('＋ 升频',()=>adjust(1));mute();
    const invite=el(buttons,'a','打开另一座岛 ↗','primary');invite.href=location.href;invite.target='_blank';invite.rel='noopener';
    guide.textContent='房间 '+code+'　用两个窗口交换提示。按对岸给你的数字调频，两个频道同时调准就能收到回信。';
  }else{
    const flock=w.id==='flock';
    const mode=button(flock?'开启季风':'开启加速',()=>{
      s.gust=!s.gust;mode.textContent=(s.gust?'关闭':'开启')+(flock?'季风':'加速');
    },true);reset();
    guide.textContent=flock?'按住画面引导候鸟飞向右侧暖流。松开后，鸟群会记住目标六秒。':'点海面设定航向，绕开暗礁，收集三盏灯再靠近灯塔。也可以用 WASD 或方向键驾驶，按 Shift 加速。';
  }
  listen(window,'keydown',e=>{
    if(w.id!=='sail'||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight'].includes(e.code))return;
    e.preventDefault();down.add(e.code);if(!e.code.startsWith('Shift'))pointer=null;
  });
  listen(window,'keyup',e=>down.delete(e.code));
  listen(window,'blur',()=>{down.clear();pointer=null;});
  function point(e){
    const b=canvas.getBoundingClientRect();
    return s.call(e.pointerType==='touch'?'input.touch':'input.mouse',{x:(e.clientX-b.x)*960/b.width,y:(e.clientY-b.y)*540/b.height});
  }
  listen(buttons,'pointerdown',e=>s.call(e.pointerType==='touch'?'input.touch':'input.mouse',{control:e.target.textContent}));
  listen(canvas,'pointerdown',e=>{
    canvas.setPointerCapture(e.pointerId);
    const p=point(e);
    if(s.id==='garden'){
      const i=Math.round((p.x-270)/210);
      if(i>=0&&i<3&&Math.abs(p.x-270-i*210)<65&&Math.abs(p.y-390)<57)pick(i);
    }else if(s.id==='rest'){
      if(!choice.disabled)choice.click();else toggle.click();
    }else if(s.id==='radio'){
      if(p.y>344&&p.y<490&&p.x>=300&&p.x<=660){
        sound.open();s.call('interaction.switch',Math.round((p.x-280)/40)-s.dial);
      }
    }else pointer=p;
  });
  listen(canvas,'pointermove',e=>{
    if(canvas.hasPointerCapture(e.pointerId)&&['sail','flock'].includes(s.id))pointer=point(e);
  });
  listen(canvas,'lostpointercapture',()=>{if(s.id==='flock')pointer=null;});
  const axis=(a,b)=>Number(down.has(a)||down.has(b));
  function loop(now){
    // A frame timestamp may precede performance.now() in the route's first frame.
    const dt=Math.max(0,Math.min(.05,(now-prev)/1000));prev=Math.max(prev,now);
    if(s.id==='rest'){
      if(playing)film(s,Math.min(duration,sound.time));
      if(s.done)playing=false;
      toggle.textContent=playing?'暂停':s.done?'重播':s.time?'继续':'播放';
      choice.disabled=s.answer||s.time<24||s.time>=32;
      choice.textContent=s.answer?'已接上旋律':'替她弹完';
      status.textContent=number(Math.floor(s.time))+' / 44 秒';
    }else if(s.id==='radio')s.time+=dt;
    else{
      if(s.id==='sail'){
        const input={axis:[axis('ArrowRight','KeyD')-axis('ArrowLeft','KeyA'),axis('ArrowDown','KeyS')-axis('ArrowUp','KeyW')],
          target:pointer?{x:Math.max(0,Math.min(960,pointer.x)),y:Math.max(0,Math.min(540,pointer.y))}:null,
          boost:!!(s.gust||axis('ShiftLeft','ShiftRight'))};
        if(remote)remote.sample(now,input);
        else if(!s.done)advance(now,input);
      }else tick(s,dt,pointer);
      if(s.id==='flock')status.textContent=s.done?'全部抵达':pointer?'跟随中':s.time-s.birds[0].seen<6?'沿记忆飞行':'自由飞行';
      if(s.id==='sail')status.textContent=(s.done?'归航成功':s.beacon.on?'驶向灯塔':'收集漂流灯')+'　'+s.call('hud.map');
    }
    if(s.id!=='rest'||s.frame!==lastFrame){paint(canvas,s);lastFrame=s.frame;}
    if(!transcript.hidden){
      const line=s.id==='rest'?s.caption:'花篮　'+s.call('hud.inventory')+'　 ·　 已培育 '+s.grown.length+'/3';
      if(transcript.textContent!==line)transcript.textContent=line;
    }
    if(used!==s.used.size){
      used=s.used.size;
      summary.textContent='组件清单　'+rows.length+' 已装配　·　'+used+' 已触发';
      for(const {node,id} of rows)node.classList.toggle('on',s.used.has(id));
    }
    raf=requestAnimationFrame(loop);
  }
  loop(prev);
  return async()=>{cancelAnimationFrame(raf);abort.abort();URL.revokeObjectURL(url);room?.leave();remote?.close();sound.close();await s.close();};
}
let cleanup,queue=Promise.resolve();
function route(){
  queue=queue.then(async()=>{
    await cleanup?.();cleanup=null;main.replaceChildren();window.scrollTo(0,0);
    const [id,code]=location.hash.slice(1).split('/'),w=works.find(w=>w.id===id);
    if(w)cleanup=await play(w,code);else await gallery();
  }).catch(e=>{console.error(e);el(main,'p','加载失败　'+e.message);});
}
window.addEventListener('hashchange',route);
window.addEventListener('pagehide',()=>{cleanup?.();cleanup=null;});
window.addEventListener('pageshow',e=>{if(e.persisted)route();});
route();
