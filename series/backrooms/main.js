import * as T from './three.module.min.js';
import {number,levels,layout} from './atlas.js';
import {replica} from '../../sdk/unified.js';
import {walk,doorway,offsets,span} from './spatial.js';
import {controls} from './controls.js';
import {body,drive,simulate,cameraMotion} from './motion.js';
import {travelers} from './actors.js';
import {landscape} from './scene.js';

const $=id=>document.getElementById(id),screen=$('screen'),book=$('journal');
const showOptions=new URL(location.href).searchParams.get('settings')==='1';
const direct=Number(new URL(location.href).searchParams.get('level'));
let level=Number.isInteger(direct)&&levels[direct]?.entry?direct:0;
let renderer,sound,world,map,state,session,selected,peers,axis=[0,0],yaw=0,pitch=0,seq=0,busy=false;
let last=0,contact=0,frames=0,fps=0,lastMeter=0,lastUI=0,timer,aid=false,dive=false,loading=false;
let cue='',cueUntil=0;
let density=Math.min(1.45,devicePixelRatio);
let doors=[],index=0,regionsCrossed=0,fall=0,vision=1.6;
const pos={x:0,z:0},error={x:0,z:0};
const camera=new T.PerspectiveCamera(73,1,.035,62);
const visited=new Set();
let player=body(),cameraStep=cameraMotion(),queued=false,halt=false;
const wake=()=>{contact=-Infinity;};
const input=controls({screen,enabled:()=>!!session&&!loading,water:()=>level===11,
 move:(x,z)=>{axis=[x,z];wake();},look:(dx,dy)=>{
   yaw=Math.atan2(Math.sin(yaw-dx),Math.cos(yaw-dx));
   pitch=T.MathUtils.clamp(pitch-dy,-1.48,1.48);
 },wake,notice,hop,interact:cross,journal,special,stop,cycle:()=>$('guide').click()});
function stop(){
 input.reset();queued=false;halt=true;
 drive(player,map??{},0,0,yaw,{stop:true});
}
function hop(){
 if(!session||loading||input.modal())return;
 if(input.has('dive'))return special();
 if(!input.has('jump')||input.low||player.covered||player.air||player.vy)return;
 queued=true;drive(player,map,...direction(),yaw,{...intent(),jump:true});wake();
}
function intent(){
 return {pitch,crouch:input.low,sprint:input.sprint,stop:(halt||input.modal())&&!axis.some(Boolean)};
}
function fieldOfView(){
 return Math.min(108,input.settings.angle+(camera.aspect<.9?14:0));
}
function lens(angle){
 if(Math.abs(angle-camera.fov)>.01){camera.fov=angle;camera.updateProjectionMatrix();}
}
function notice(text,ms=3500){
 clearTimeout(timer);$('notice').textContent=text;$('notice').hidden=false;
 if(ms)timer=setTimeout(()=>$('notice').hidden=true,ms);
}
function resize(){
 renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;
 camera.fov=fieldOfView();camera.updateProjectionMatrix();
}
function ambience(){
 const ctx=new AudioContext(),out=ctx.createGain(),low=ctx.createOscillator(),buzz=ctx.createGain();
 out.gain.value=.16*input.settings.volume/100;out.connect(ctx.destination);
 low.type='triangle';low.connect(buzz).connect(out);low.start();
 const data=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate),pcm=data.getChannelData(0);
 for(let i=0;i<pcm.length;i++)pcm[i]=Math.random()*2-1;
 const noise=ctx.createBufferSource(),lp=ctx.createBiquadFilter(),wind=ctx.createGain(),pan=ctx.createStereoPanner();
 noise.buffer=data;noise.loop=true;noise.connect(lp).connect(wind).connect(pan).connect(out);noise.start();
 const set=(param,value)=>param.setTargetAtTime(value,ctx.currentTime,.09);
 return {ctx,adjust(t,d,a){
   set(out.gain,.16*input.settings.volume/100);
   const ambient=input.settings.ambient/100;
   set(low.frequency,[100,51,65,50,100,110,0,44,31,40,0,35][level]+Math.sin(t*.62)*.18);
   set(buzz.gain,ambient*[.16,.13,.15,.24,.06,.06,0,.05,.06,.065,0,.09][level]);
   set(lp.frequency,level===11&&dive?180:level===2?1900:770);
   const waves=.74+.24*Math.sin(t*1.41);
   set(wind.gain,ambient*(level===6?waves*1.6/(1+d*.12):[.08,.21,.36,.27,.09,.16,0,.46,.27,.29,.67,.95][level]*waves));
   set(pan.pan,level===6?Math.sin(a):0);
 },step(force){
   if(ctx.state!=='running'||!input.settings.steps||level===11)return;
   force*=input.settings.steps/100;
   const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime;
   o.frequency.setValueAtTime(level===7?220:120,t);o.frequency.exponentialRampToValueAtTime(42,t+.13);
   g.gain.setValueAtTime(force,t);g.gain.exponentialRampToValueAtTime(.001,t+.18);
   o.connect(g).connect(out);o.start();o.stop(t+.18);
 }};
}
$('audio').onclick=async()=>{
 if(!sound)sound=ambience();
 if($('audio').getAttribute('aria-pressed')==='true')await sound.ctx.suspend();else await sound.ctx.resume();
 $('audio').setAttribute('aria-pressed',String(sound.ctx.state==='running'));
};
function choose(id){
 selected=id;
 const spec=levels[id];
 $('title').textContent='Level '+number(id)+'　'+spec.name;
 $('description').textContent=spec.description;
 const m=layout(id);
 $('instrument').textContent=spec.type+'　/　'+(m.bounded?m.width*2+' × '+m.depth*2+' m · 固定地图':'24 m 分区 · 3 × 3 滚动窗口')+
   (id===7?'　→　无界海域':'');
 $('source').href='https://backrooms-wiki.wikidot.com/level-'+id;
 $('jump').textContent=id===level?'重新进入本层':'直接进入 Level '+number(id);
 for(const b of $('list').children)b.classList.toggle('selected',+b.value===id);
}
function journal(){
 input.unlock();stop();
 $('count').textContent='到访 '+visited.size+' / 11';
 $('list').replaceChildren(...levels.slice(0,11).map((spec,i)=>{
   const b=document.createElement('button'),tag=document.createElement('b');
   tag.textContent=number(i);b.value=i;b.append(tag,spec.name);
   b.onclick=()=>choose(i);if(visited.has(i))b.className='seen';
   return b;
 }));
 choose(level===11?7:level);book.showModal();book.scrollTop=0;
}
$('menu').onclick=journal;$('close').onclick=()=>book.close();
$('jump').onclick=async()=>{
 if(loading)return;
 $('jump').disabled=true;
 try{
   while(busy)await new Promise(done=>setTimeout(done,25));
   if(book.open){book.close();$('pause').close();await start(selected);}
 }finally{$('jump').disabled=false;}
};
$('guide').onclick=()=>{
 if(doors.length>1)index=(index+1)%doors.length;
 else if($('pause').open){
   $('guideNote').textContent=levels[level].description;
   $('guideNote').hidden=!$('guideNote').hidden;
 }
};
function special(){
 if(input.has('outline')){aid=input.settings.outline=!aid;input.save();notice(aid?'轮廓辅助已打开 · 实验模式':'已恢复全黑环境');}
 if(input.has('dive')){dive=!dive;contact=-Infinity;}
}
$('special').onclick=special;
function direction(){
 const [x,z]=axis;
 return [x*Math.cos(yaw)+z*Math.sin(yaw),z*Math.cos(yaw)-x*Math.sin(yaw)];
}
const stream=replica();
const idClear=()=>{session=null;state=null;stream.reset();};
function leave(){
 if(session)navigator.sendBeacon('/v2/spatial',new Blob([JSON.stringify(stream.command('leave',{session}))],{type:'application/json'}));
 idClear();
}
addEventListener('pagehide',leave);
function receive(data){
 const entered=data.frame!==state?.frame;
 if(entered){
   const from=level;
   peers?.dispose();world?.dispose();
   level=data.level;input.setWorld(data.settings??levels[level].settings);
   cueUntil=0;world=landscape(level);peers=travelers(world.scene);
   player=body();cameraStep=cameraMotion();stop();
   yaw=data.self.yaw;pitch=0;regionsCrossed=0;aid=dive=false;
   pos.x=data.self.x;pos.z=data.self.z;error.x=error.z=0;
   const spec=levels[level];visited.add(number(level));
   $('level').textContent=number(level);$('name').textContent=spec.name;$('english').textContent=spec.en;
   $('type').textContent=spec.type;document.title='Level '+number(level)+' · '+spec.name;
   $('special').hidden=!input.has('outline')&&!input.has('dive');
   $('use').hidden=true;screen.dataset.level=level;
   history.replaceState(null,'','./?level='+(level===11?7:level));
   if(level===11&&from===7)fall=performance.now();
   else fall=0;
   vision=level===11?.52:1.61;
   $('notice').hidden=true;$('guideNote').hidden=true;
 }else{
   if(data.seed!==state.seed&&state.tiles){
     const a=offsets[state.tiles.indexOf(data.seed)];
     if(a){pos.x-=a.x*span;pos.z-=a.z*span;}
     else Object.assign(pos,data.self);
     regionsCrossed++;
   }
   error.x=data.self.x-pos.x;error.z=data.self.z-pos.z;
 }
 if(data.regions){
   world.update(data.regions);map=layout(level,data.seed);
   doors=data.regions.flatMap(reg=>reg.doors.map(d=>({...d,x:reg.x+d.x,z:reg.z+d.z,local:reg.x===0&&reg.z===0})));
   doors.sort((a,b)=>Number(b.local)-Number(a.local)||Math.hypot(a.x-pos.x,a.z-pos.z)-Math.hypot(b.x-pos.x,b.z-pos.z));
   if(doors.some(d=>d.local))doors=doors.filter(d=>d.local).sort((a,b)=>Math.abs(a.x)-Math.abs(b.x));
   index=0;
 }
 state=data;
}
async function request(op,extra={}){
 const [x,z]=direction();
 const motion=intent();
 if(input.has('jump'))motion.jump=queued;
 if(!input.has('crouch'))delete motion.crouch;
 if(!input.has('sprint'))delete motion.sprint;
 queued=false;halt=false;
 const command=stream.command(op,op==='enter'?extra:{session,seq:++seq,
   actions:{x,z,yaw,...motion,...(input.has('dive')?{dive}:{})},...extra});
 const response=await fetch('/v2/spatial',{method:'POST',headers:{'content-type':'application/json'},
   body:JSON.stringify(command),signal:AbortSignal.timeout(4800)});
 const packet=await response.json();if(!response.ok)throw Error(packet.error);
 const data=stream.apply(packet);
 if(data.session)session=data.session;
 receive(data);
}
async function start(id){
 if(loading||busy)return;
 loading=true;leave();stop();seq=0;notice('正在接入空间…',0);
 try{await request('enter',{level:id});}
 catch(e){console.error(e);notice('接入失败，打开层级档案可重新进入。',0);}
 finally{loading=false;}
}
async function sync(){
 busy=true;contact=performance.now();
 try{await request('step');}
 catch(e){
   if(e.message==='SPACE_EXPIRED'){idClear();stop();notice('本次会话已结束。打开层级档案重新进入。',0);}
   else notice('正在恢复连接…',1400);
 }finally{busy=false;}
}
async function cross(){
 if(loading||!state||input.modal()||!input.has('activate'))return;
 const d=doorway(map,pos);
 if(!d)return notice('请靠近出口后再穿越。');
 if(d.depth&&!dive)return notice('请先按'+input.key('jump')+'下潜。');
 loading=true;stop();
 try{
   while(busy)await new Promise(ok=>setTimeout(ok,25));
   if(!session)return;
   await request('step');
   await request('use',{door:d.id});
 }catch(e){notice(e.message==='SPACE_FULL'?'对面已满，稍后再试。':'再靠近入口一点。');}
 finally{loading=false;}
}
$('use').onclick=cross;
function hud(t){
 const near=doorway(map,pos);
 const d=doors[index],dx=d?d.x-pos.x:0,dz=d?d.z-pos.z:0;
 const angle=yaw-Math.atan2(-dx,-dz),dist=d?Math.hypot(dx,dz):45;
 $('guide').querySelector('svg').style.transform='rotate('+angle+'rad)';
 $('hint').textContent=d?'出口 '+(index+1)+' / '+doors.length+'　·　'+Math.ceil(dist)+' m':'当前区域无出口';
 $('route').textContent=d?d.title:'继续探索';
 $('use').hidden=!input.has('activate')||!near||(near.depth&&!dive);
 $('interactHint').hidden=$('use').hidden;
 if(near){
   $('use').textContent='穿越 ↗';
   $('interactHint').textContent=input.key('use')+'　穿越';
 }
 const device=document.body.dataset.device;
 if(level===6)$('special').textContent=(device==='touch'?'':input.key('special')+'　')+(aid?'关闭辅助':'轮廓辅助');
 if(level===11){
   $('special').hidden=device==='touch';
   $('hop').textContent=dive?'上浮':'下潜';
   $('special').textContent=(input.key('jump')+'　')+(dive?'上浮':'下潜');
 }
 $('heading').textContent=String(Math.round((360-yaw*180/Math.PI)%360)%360).padStart(3,'0')+'°';
 $('stats').textContent=(fps?fps+' FPS':'…')+'　/　'+(map.bounded?'固定地图':regionsCrossed+' 次换区')+'　/　'+(1+state.peers.length)+' 人';
 sound?.adjust(t*.001,dist,angle);
 $('captions').hidden=!input.settings.captions;
 if(input.settings.captions){
   const env=level===6?'海浪声 · '+(dist<5?'近':dist<12?'较近':'远'):level===11?(dive?'水下低鸣':'海浪声'):
     [8,9,10].includes(level)?'风声':'环境嗡鸣';
   $('captions').textContent=t<cueUntil?env+'　·　'+cue:env;
 }
 const status=level===11?(dive?'潜泳':'浮游'):player.air?'腾空':player.crouch?'蹲伏':player.run>.45?'冲刺':'';

 screen.dataset.yaw=yaw.toFixed(4);screen.dataset.pitch=pitch.toFixed(4);
 screen.dataset.feet=player.y.toFixed(2);screen.dataset.covered=String(player.covered);
 screen.dataset.speed=player.pace.toFixed(2);screen.dataset.eye=camera.position.y.toFixed(2);
 screen.dataset.fov=camera.fov.toFixed(2);screen.dataset.motion=status;
 screen.dataset.position=pos.x.toFixed(2)+','+pos.z.toFixed(2);
 screen.dataset.scroll=regionsCrossed;screen.dataset.peers=state.peers.length;screen.dataset.depth=state.self.depth??0;
}
function draw(t){
 const dt=Math.min((t-last)*.001,.09);last=t;
 input.poll(dt);
 if(!state||!world)return;
 if(!busy&&!loading&&t-contact>(axis.some(Boolean)||player.pace>.01||player.y>0||state.peers.length?75:350))sync();
 const [x,z]=direction();
 drive(player,map,x,z,yaw,intent());
 const step=simulate(player,pos,map,dt,walk);
 const amount=input.settings.bob/100;
 const gait=cameraStep(player,step,yaw,dt,level===11,amount,input.settings);
 if(gait.sound){cue=step.landing?'落地':player.run>.45?'急促脚步':'脚步';cueUntil=t+480;}
 aid=input.has('outline')&&input.settings.outline;
 if(gait.sound)sound?.step(step.landing ? .26 : .16+.07*player.run-.09*player.low);
 const f=1-Math.exp(-dt*13);
 pos.x+=error.x*f;pos.z+=error.z*f;error.x*=1-f;error.z*=1-f;
 const u=fall&&input.settings.waterRoll?Math.min(1,Math.max(0,1-(t-fall)/920)):0;
 vision+=((level===11?.52-(state.self.depth??0):1.61)-vision)*Math.min(1,dt*4);
 const rise=level===11?.074*Math.sin(t*.0026)*amount:player.y-.54*player.low;
 camera.position.set(pos.x+gait.side*Math.cos(yaw),vision+rise+gait.y+amount*3.85*(1-(1-u)**2),pos.z-gait.side*Math.sin(yaw));
 camera.rotation.set(pitch-u*.78*amount+gait.tilt,yaw,u*1.57*amount+gait.roll,'YXZ');
 lens(fieldOfView()+gait.fov);
 peers.update(dt,state.peers,pos,level,aid);
 world.animate(t*.001,aid,vision<0);
 if(t-lastMeter>1050){
   fps=Math.round(frames*1000/(t-lastMeter));
   if(lastMeter&&document.visibilityState==='visible'){
     const max=Math.min(1.45,devicePixelRatio)*input.settings.resolution/100;
     const next=!input.settings.adaptive?max:Math.min(max,fps<28?Math.max(.6,density-.15):fps>53?density+.05:density);
     if(next!==density){density=next;renderer.setPixelRatio(density);}
   }
   frames=0;lastMeter=t;
 }
 frames++;
 if(t-lastUI>88){hud(t);lastUI=t;}
 renderer.render(world.scene,camera);
}
screen.tabIndex=-1;
try{
 renderer=new T.WebGLRenderer({canvas:screen,antialias:true});
 renderer.setPixelRatio(density);resize();addEventListener('resize',resize);
 renderer.setAnimationLoop(draw);start(level).then(()=>{if(showOptions&&session&&!input.modal())$('settings').click();});
}catch{notice('需要 WebGL 2，请启用浏览器硬件加速并刷新。',0);}
