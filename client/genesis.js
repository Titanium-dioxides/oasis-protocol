import * as T from './three.module.min.js';
import {protocol,layout,walk,doorway,span,offsets} from './spatial.js';
import {build,avatar,stream} from './architecture.js';
import {bindMovement} from './movement.js';

const $=id=>document.getElementById(id);
const names=[['初始空间','THE EMPTY'],['交汇层','THE CONCOURSE'],['静水浴场','THE BATHS']];
const canvas=$('space'),panel=$('panel'),pause=$('pause');
let renderer,room,map,state,session,seq=0,change=false,pending=false,lastSync=0;
let movement=[0,0],yaw=0,pitch=0,drag,dist=0,prev=0,noticeTimer,door,correction=[0,0];
const self={x:0,z:0},others=new Map(),camera=new T.PerspectiveCamera(70,1,.04,75);
const sound=$('sound');
let audio;
function note(text,ms=3000){
  clearTimeout(noticeTimer);$('notice').textContent=text;$('notice').hidden=false;
  if(ms)noticeTimer=setTimeout(()=>$('notice').hidden=true,ms);
}
function resize(){
  renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;
  camera.fov=camera.aspect<.85?84:70;camera.updateProjectionMatrix();
}
const guest=document.body.dataset.runtime==='public';
const spatialUrl=guest?'/play/spatial':'/spatial';
let identity,explore,identityBusy=false;
const stop=bindMovement($('joystick'),()=>!!session&&!change&&!pause.open&&!panel.open&&!identity?.open(),(x,z)=>{if(x||z)explore?.cancel();movement=[x,z];lastSync=-Infinity;});
if(document.body.dataset.runtime){
  const passport=guest?null:(await import('./identity.js')).passport;
  const {explorer}=await import('./explore.js');
  async function request(op,extra={}){
    if(!session||change||identityBusy)throw Error('BUSY');
    identityBusy=true;
    try{
      while(pending)await new Promise(ok=>setTimeout(ok,20));
      const r=await fetch(spatialUrl,{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({version:protocol,op,session,...extra}),signal:AbortSignal.timeout(5000)});
      const data=await r.json();
      if(!r.ok)throw Error(data.error);
      return data;
    }finally{identityBusy=false;}
  }
  identity=passport?.({stop,notice:note,request,apply:receive});
  explore=explorer({stop,turn:angle=>{yaw=angle;pitch=0;},position:()=>({self,yaw}),request,note});
  if(guest)$('identity-button').onclick=()=>explore.show('bag');
  $('identity-button').addEventListener('click',()=>explore.cancel());
}
function direction(){
  const guided=explore?.steer();
  if(guided)return guided;
  const [x,z]=movement;
  return [x*Math.cos(yaw)+z*Math.sin(yaw),z*Math.cos(yaw)-x*Math.sin(yaw)];
}
function ambient(){
  audio=new AudioContext();
  const gain=audio.createGain();gain.gain.value=.013;gain.connect(audio.destination);
  for(const hz of [60,120.18,181]){
    const osc=audio.createOscillator();osc.frequency.value=hz;osc.connect(gain);osc.start();
  }
}
function stepSound(){
  if(audio?.state!=='running')return;
  const t=audio.currentTime,osc=audio.createOscillator(),gain=audio.createGain();
  osc.frequency.setValueAtTime(state.level===2?230:100,t);osc.frequency.exponentialRampToValueAtTime(40,t+.12);
  gain.gain.setValueAtTime(.06,t);gain.gain.exponentialRampToValueAtTime(.0001,t+.17);
  osc.connect(gain);gain.connect(audio.destination);osc.start();osc.stop(t+.18);
}
function clearPeers(){
  for(const {model} of others.values()){
    model.removeFromParent();
    model.traverse(m=>{if(!m.isSprite)m.geometry?.dispose();m.material?.map?.dispose();m.material?.dispose();});
  }
  others.clear();
}
function receive(data){
  const switched=data.frame!==state?.frame;
  if(switched){
    clearPeers();room?.dispose();
    const region=data.world&&data.regions?.[0];
    map=region?{...region,width:region.w/2,depth:region.d/2,height:region.h,level:data.level,title:data.title}
      :layout(data.level,data.seed);
    room=data.level?build(map,data.seed):stream();
    room.update?.(data.tiles);
    camera.far=75;camera.updateProjectionMatrix();
    canvas.dataset.crossings='0';
    Object.assign(self,data.self);correction=[0,0];yaw=data.self.yaw;pitch=0;
    const [title,english]=names[data.level];
    $('place').textContent=title;$('english').textContent=english;
    $('tag').textContent='LEVEL 0'+data.level;
    document.title='OASIS · '+title;
    $('guide').textContent=[
      '沿空隙向任何方向走，空间会不断延伸。附近的路可以折返，远去的路会改变。绿色双门通向交汇层。',
      '固定的公共空间。左门返回初始空间，中门前往静水浴场，右门通向创作者中心。',
      '这片水域有固定的边界。穿过对面的门，回到交汇层。'
    ][data.level];
    $('assist').textContent=data.level===1?'返回初始空间':'前往交汇层';
    if(data.world){
      canvas.dataset.world=data.world;canvas.dataset.instance=data.instance;
      $('place').textContent=data.title;
      $('english').textContent=data.world.toUpperCase();
      $('tag').textContent='ATLAS   /   '+data.instance;
      $('guide').textContent='在门前按 E 穿越。'+(data.assets.length?'当前世界已接收 '+data.assets.join('、')+'。':'没有向该世界共享物品。');
      $('assist').hidden=true;
      document.title='OASIS · '+data.title;
    }
    canvas.dataset.level=data.level;
  }else{
    if(data.level===0&&data.seed!==state.seed){
      // A retained tile tells us precisely how the local origin moved.
      const kept=data.tiles.findIndex(id=>state.tiles.includes(id));
      if(kept>=0){
        const old=offsets[state.tiles.indexOf(data.tiles[kept])],next=offsets[kept];
        const dx=(next.x-old.x)*span,dz=(next.z-old.z)*span;
        self.x+=dx;self.z+=dz;
        for(const {model} of others.values()){model.position.x+=dx;model.position.z+=dz;}
      }else Object.assign(self,data.self);
      map=layout(0,data.seed);room.update(data.tiles);
      canvas.dataset.crossings=String(Number(canvas.dataset.crossings)+1);
    }
    correction=[data.self.x-self.x,data.self.z-self.z];
  }
  state=data;
  explore?.update(data,map,switched);
  if(data.peers.some(p=>!others.has(p.id))||data.peers.length!==others.size){
    clearPeers();
    for(const p of data.peers){
      const model=avatar(p.tint,p.name);room.scene.add(model);model.position.set(p.x,0,p.z);
      others.set(p.id,{model,target:p});
    }
  }
  for(const p of data.peers)others.get(p.id).target=p;
  canvas.dataset.peers=others.size;
}
async function sync(op,extra={}){
  if(pending||identityBusy||change&&op==='step')return;
  let entered=false;
  pending=true;lastSync=performance.now();
  const [x,z]=direction();
  const sent=performance.now();
  try{
    const r=await fetch(spatialUrl,{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({version:protocol,op,session,frame:state?.frame,seq:++seq,x,z,yaw,...extra,
        ...(document.body.dataset.runtime?{engine:'three',known:state?.sceneId}:{})}),
      signal:AbortSignal.timeout(4500)});
    const data=await r.json();
    if(!r.ok)throw Error(data.error);
    if(data.href==='/creator/'){
      const local=['localhost','127.0.0.1'].includes(location.hostname);
      location.assign(local?'http://127.0.0.1:4188/creator/':data.href);return;
    }
    if(data.session){entered=true;session=data.session;$('notice').hidden=true;}
    if(state?.frame===data.frame&&state.seed===data.seed)walk(map,data.self,x,z,(performance.now()-sent)/2000);
    receive(data);
  }catch(err){
    explore?.cancel();
    if(err.message==='SPACE_EXPIRED'){
      session=null;stop();
      if(identity){identity.reset();$('identity-button').disabled=true;$('passport').close();}
      note('临时空间已回收，正在进入新空间…');}
    else if(err.message==='TOO_FAR')note('再靠近门一点');
    else if(err.message==='WORLD_OFFLINE')note('世界暂时离线，稍后再试');
    else if(err.message==='SPACE_FULL')note('空间暂时已满，请稍后再试');
    else{explore?.disconnect();note('空间连接中断，正在重新连接…');console.warn(err);}
  }finally{pending=false;}
  if(entered&&identity){
    await identity.resume();
    $('identity-button').disabled=false;
  }
}
async function cross(assist=false){
  if(change||identityBusy||!session||!assist&&(!door||$('action').disabled))return;
  const id=door?.id;
  explore?.cancel();change=true;stop();panel.close();document.body.classList.add('changing');
  while(pending)await new Promise(resolve=>setTimeout(resolve,30));
  await new Promise(resolve=>setTimeout(resolve,210));
  if(session)await sync(assist?'assist':'use',{door:id});
  document.body.classList.remove('changing');change=false;
}
function frame(time){
  const dt=Math.min(.1,(time-prev)/1000);prev=time;
  if(!pending&&!change&&time-lastSync>(session?(movement.some(Boolean)||explore?.walking()||others.size?125:490):1400)){
    if(session)sync('step');else sync('enter',{level:state?.level===1||location.hash==='#concourse'?1:0});
  }
  if(!room)return;
  const [x,z]=direction(),beforeX=self.x,beforeZ=self.z;
  walk(map,self,x,z,dt);
  const f=1-Math.exp(-dt*16);
  self.x+=correction[0]*f;self.z+=correction[1]*f;
  correction[0]*=1-f;correction[1]*=1-f;
  const last=dist;
  if(x||z)dist+=Math.hypot(self.x-beforeX,self.z-beforeZ);
  if(Math.floor(last/1.65)!==Math.floor(dist/1.65))stepSound();
  camera.position.set(self.x,1.63+.024*Math.sin(dist*3.81),self.z);
  camera.rotation.set(pitch,yaw,0,'YXZ');
  for(const {model,target} of others.values()){
    const stride=Math.min(1,Math.hypot(target.x-model.position.x,target.z-model.position.z)*4);
    const swing=Math.sin(time*.011)*stride;
    model.children[4].rotation.x=swing*.38;model.children[6].rotation.x=-swing*.38;
    model.children[3].rotation.x=-swing*.33;model.children[5].rotation.x=swing*.33;
    model.position.x+=(target.x-model.position.x)*f;
    model.position.z+=(target.z-model.position.z)*f;
    model.rotation.y=target.yaw;
    model.visible=Math.hypot(model.position.x-self.x,model.position.z-self.z)>.48;
  }
  const near=doorway(map,self);
  if(near!==door){
    door=near;$('action').hidden=!door;
    if($('handover'))$('handover').hidden=guest||!door;
    if(door){
      $('action').textContent=matchMedia('(pointer:coarse)').matches?'穿越 ↗':'E　穿越';
      $('action').setAttribute('aria-label','进入 '+door.title);
    }
  }
  canvas.dataset.position=self.x.toFixed(2)+','+self.z.toFixed(2);
  explore?.tick(time);
  room.animate(time*.001);
  renderer.render(room.scene,camera);
}
canvas.onpointerdown=e=>{
  if(drag||e.button!==0)return;
  explore?.cancel();drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return;
  yaw-=(e.clientX-drag.x)*.004;
  yaw=Math.atan2(Math.sin(yaw),Math.cos(yaw));
  pitch=T.MathUtils.clamp(pitch-(e.clientY-drag.y)*.004,-1.25,1.25);
  drag.x=e.clientX;drag.y=e.clientY;
};
canvas.onlostpointercapture=e=>{if(drag?.id===e.pointerId)drag=null;};
$('action').onclick=()=>cross();
if(!guest&&$('handover'))$('handover').onclick=async()=>{
  if(!door||change||!session||$('action').disabled)return;
  change=true;stop();
  const source=session;
  const request=async input=>{
    const r=await fetch(spatialUrl,{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({version:protocol,session:source,...input}),signal:AbortSignal.timeout(4000)});
    const result=await r.json();
    if(!r.ok)throw Error(result.error);
    return result;
  };
  const guide=$('guide'),previous=guide.textContent;
  let finished=false;
  try{
    while(pending)await new Promise(resolve=>setTimeout(resolve,30));
    const ticket=await request({op:'handoff',frame:state.frame,seq:++seq,door:door.id,yaw,targetEngine:'godot'});
    const box=document.createElement('input');
    box.readOnly=true;box.value=ticket.code;box.onclick=()=>box.select();
    box.setAttribute('aria-label','一次性交接码');
    box.style.cssText='display:block;width:100%;margin:12px 0;padding:10px;font:14px monospace;user-select:text';
    const label=document.createElement('span');
    guide.replaceChildren(label,box);
    $('handover').hidden=true;
    box.select();
    for(;;){
      label.textContent='在本机 Godot 窗口粘贴交接码。请勿分享。剩余 '+Math.max(0,Math.ceil((ticket.expires-Date.now())/1000))+' 秒';
      await new Promise(resolve=>setTimeout(resolve,500));
      const r=await request({op:'watch'});
      if(r.state==='claimed'){
        finished=true;session=null;panel.close();guide.replaceChildren();
        identity?.reset();$('identity-button').disabled=true;
        note('已进入 Godot 原生客户端。刷新网页可开始新的旅程。',0);
        break;
      }
      if(r.state==='expired'){guide.textContent='交接码已过期，仍保留当前世界。';break;}
      if(!panel.open){await request({op:'cancel'});guide.textContent=previous;break;}
    }
  }catch{guide.textContent='暂时不能交接，请确认已站在门前。';}
  finally{if(!finished){change=false;$('handover').hidden=!door;}}
};
function openMenu(){
  if(pause.open||panel.open||identity?.open())return;
  drag=null;explore?.cancel();stop();pause.showModal();pause.scrollTop=0;
}
$('pauseTouch').onclick=openMenu;
$('continue').onclick=()=>pause.close();
pause.addEventListener('click',e=>{
  if(e.target.closest('#identity-button,#menu,#broadcast,#collection,#waypoint'))pause.close();
},true);
$('menu').onclick=()=>{if(explore)return explore.show('routes');stop();panel.showModal();};
$('resume').onclick=()=>panel.close();
$('reset').onclick=()=>{yaw=pitch=0;panel.close();};
$('assist').onclick=()=>cross(true);
$('sound').onclick=async()=>{
  if(!audio)ambient();
  if(sound.getAttribute('aria-pressed')==='true')await audio.suspend();else await audio.resume();
  sound.setAttribute('aria-pressed',String(audio.state==='running'));
};
$('expand').hidden=!document.fullscreenEnabled;
$('expand').onclick=async()=>{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();};
window.addEventListener('keydown',e=>{
  if(e.repeat||panel.open||identity?.open()||pause.open)return;
  if(e.code==='KeyM'&&explore)explore.show('routes');
  if(e.code==='KeyE')cross();
  if(e.code==='Escape'){e.preventDefault();openMenu();}
});
window.addEventListener('pagehide',()=>{
  if(session)navigator.sendBeacon(spatialUrl,new Blob([JSON.stringify({version:protocol,op:'leave',session})],{type:'application/json'}));
  session=null;
});
try{
  renderer=new T.WebGLRenderer({canvas,antialias:true});
  renderer.setPixelRatio(Math.min(1.5,devicePixelRatio));
  resize();addEventListener('resize',resize);
  renderer.setAnimationLoop(frame);
  sync('enter',{level:location.hash==='#concourse'?1:0});
}catch{note('需要开启 WebGL 2 才能进入三维空间。请启用浏览器硬件加速后重新加载。',0);}
