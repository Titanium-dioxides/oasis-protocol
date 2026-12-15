import {bindMovement} from './movement.js';

import {keyboard,gamepad,label,normalize,restore,direction,findAction} from './bindings.js';
import {catalog,defaults as values,normalize as normalizeValue,resolve,profile} from '../../sdk/settings.js';
import {optionsMenu} from './options.js';

const $=id=>document.getElementById(id);
const supported=['action.move','action.activate','action.sprint','action.crouch','action.jump','action.dive','action.cycle',
 'action.outline','video.luminance','hud.compass','hud.reticle','hud.stats','audio.ambient','audio.steps','audio.captions'];
const defaults=()=>({...values(),keyboard:{...keyboard},padBindings:{...gamepad}});
const storage='oasis.backrooms.controls.v1';
function stick(x=0,y=0,deadzone,curve=100){
 const d=Math.hypot(x,y);
 const edge=deadzone/100;
 if(d<=edge)return [0,0];
 const gain=Math.min(1,(d-edge)/(1-edge))**(curve/100)/d;
 return [x*gain,y*gain];
}
export function controls({screen,enabled,look,move,wake,notice,hop,interact,journal,special,stop,cycle,water}){
 const book=$('journal'),options=$('tuning'),settings=defaults();
 const pause=$('pause');
 const modal=()=>pause.open||book.open||options.open;
 let releasing=false;
 function openMenu(){
   if(modal())return;
   unlock();stop();$('guideNote').hidden=true;
   pause.showModal();pause.scrollTop=0;
 }
 function resume(){
   pause.close();
   if(device==='mouse')capture();
 }
 $('pauseTouch').onclick=openMenu;
 $('continue').onclick=resume;
 pause.oncancel=e=>e.preventDefault();
 function selectButton(dialog,delta){
   const items=[...dialog.querySelectorAll('button:enabled')];
   const i=items.indexOf(document.activeElement);
   items[(i+delta+items.length)%items.length]?.focus();
 }
 const playing=()=>enabled()&&!modal()&&!document.hidden;
 try{
   const data=JSON.parse(localStorage.getItem(storage));
   for(const f of catalog)settings[f.id]=normalizeValue(f,data?.[f.id]);
   for(const key of ['keyboard','padBindings'])restore(settings[key],data?.[key]);
 }catch{}
 let active=resolve(profile('backrooms/loading',[]),{supported});
 const has=action=>active.actions.includes('action.'+action);
 function available(action){
   if(action==='jump')return has('jump')||has('dive');
   if(action==='options'||action==='journal')return true;
   const code={forward:'move',back:'move',left:'move',right:'move',use:'activate',special:'outline'}[action]??action;
   return has(code);
 }
 function setWorld(world){
   active=resolve(world,{supported});
   reset();menu.refresh();prompt();
 }
 let device,drag,hover=false,low=false,toggleRun=false,heldRun,heldLow,blocked=false;
 let axis=[0,0],pad=[0,0],prior=[],padId=null;
 const locked=()=>document.pointerLockElement===screen;
 function key(action,kind=device){
   return label(settings[kind==='gamepad'?'padBindings':'keyboard'][action]);
 }
 function prompt(){
   const k=action=>key(action,'mouse');
   $('settings').title='操作设置 ('+k('options')+')';
   $('menu').title='层级档案 ('+k('journal')+')';
   const pad=device==='gamepad';
   $('continueKey').textContent=pad?'B':'Esc';
   $('journalKey').textContent=k('journal');
   $('settingsKey').textContent=key('options');
   const help=pad?[settings.southpaw?'右杆移动　左杆环视':'左杆移动　右杆环视']:
     ['点击画面环视',...(has('move')?[['forward','left','back','right'].map(k).join('')+' 移动']:[])];
   for(const [a,name] of [['sprint',water()?'加速':'冲刺'],['crouch','蹲伏'],['jump',water()?'潜浮':'跳跃'],['use','穿越'],['special','轮廓辅助']]){
     if(available(a))help.push(key(a)+' '+name);
   }
   help.push(key('options')+' 设置');
   $('controls').replaceChildren(...help.map(text=>{
     const part=document.createElement('span');part.textContent=text;return part;
   }));
   $('controls').hidden=!settings.hints;
   $('stats').hidden=!settings.stats;
   $('aim').hidden=!settings.dot;
   $('aim').style.width=$('aim').style.height=settings.dotSize+'px';
   $('readout').hidden=!settings.compass;
   $('screen').style.filter=active.fields.some(f=>f.id==='brightness')&&settings.brightness!==100?'brightness('+settings.brightness+'%)':'';
   document.body.classList.toggle('contrast',settings.contrast);
   document.body.classList.toggle('leftHand',settings.leftHand);
   $('pad').style.transform='scale('+settings.stickSize/100+')';
   $('pad').style.opacity=$('touchMoves').style.opacity=settings.touchOpacity/100;
 }
 function mode(next){
   if(next===device)return;
   device=next;document.body.dataset.device=next;prompt();
   if(options.open)menu.shortcuts(next==='gamepad');
 }
 function paint(){
   $('run').setAttribute('aria-pressed',String(toggleRun||!!heldRun));
   $('crouch').setAttribute('aria-pressed',String(low));
   $('crouch').hidden=!has('crouch');$('hop').hidden=!available('jump');
   $('run').hidden=!has('sprint');$('run').textContent=water()?'加速':'冲刺';$('pad').hidden=!has('move');
   $('hop').textContent=water()?'潜浮':'跳跃';
   wake();
 }
 function output(){
   const x=axis[0]+pad[0],z=axis[1]+pad[1],m=Math.max(1,Math.hypot(x,z));
   if(has('move'))move(x/m,z/m);else move(0,0);
 }
 const clearKeys=bindMovement($('pad'),playing,(x,z)=>{axis=[x,z];output();},code=>direction(settings.keyboard,code));
 function reset(){
   drag=null;heldRun=heldLow=null;low=toggleRun=false;pad=[0,0];blocked=true;clearKeys();paint();
 }
 function unlock(){
   hover=false;
   if(locked()){releasing=true;document.exitPointerLock();}
   reset();prompt();
 }
 function adjust(dx,dy,kind,factor){
   const amount=settings[kind]*.01*factor;
   look(dx*amount*(settings[kind+'X']?-1:1),dy*amount*settings[kind+'Vertical']/100*(settings[kind+'Y']?-1:1));
 }
 function fallback(){
   if(!playing()||locked()||hover||device!=='mouse'||!document.hasFocus())return;
   hover=true;prompt();notice('浏览器未允许锁定。鼠标在画面内可直接环视，Esc 打开菜单。',4200);
 }
 function capture(){
   if(!playing()||locked())return;
   mode('mouse');hover=false;
   if(!screen.requestPointerLock)return fallback();
   try{screen.requestPointerLock()?.catch(fallback);}catch{fallback();}
 }
 document.addEventListener('pointerlockerror',fallback);
 document.addEventListener('pointerlockchange',()=>{
   hover=false;
   if(!locked()){
     // Browsers can consume Escape before the game receives a key event.
     const escaped=!releasing;
     releasing=false;reset();
     if(escaped&&!document.hidden&&device==='mouse')openMenu();
   }else if(!playing()){releasing=true;document.exitPointerLock();}
   else{releasing=false;mode('mouse');screen.focus({preventScroll:true});}
   prompt();
 });
 document.addEventListener('mousemove',e=>{
   if(playing()&&(locked()||hover&&e.target===screen)&&!e.sourceCapabilities?.firesTouchEvents)
     adjust(e.movementX,e.movementY,'mouse',.00235);
 });
 document.addEventListener('pointerdown',e=>{
   if(e.pointerType==='touch'||e.pointerType==='pen'){
     if(locked()||hover)unlock();
     mode('touch');
   }else if(e.pointerType==='mouse')mode('mouse');
 },true);
 screen.onpointerdown=e=>{
   if(e.button!==0||!playing())return;
   if(e.pointerType==='mouse'){capture();return;}
   if(!drag){
     drag={id:e.pointerId,x:e.clientX,y:e.clientY};
     screen.setPointerCapture(e.pointerId);
   }
 };
 screen.onpointermove=e=>{
   if(!playing()||drag?.id!==e.pointerId)return;
   adjust(e.clientX-drag.x,e.clientY-drag.y,'touch',2.75/Math.max(310,Math.min(innerWidth,innerHeight)));
   drag.x=e.clientX;drag.y=e.clientY;
 };
 screen.onpointerup=screen.onpointercancel=screen.onlostpointercapture=e=>{if(drag?.id===e.pointerId)drag=null;};
 const menu=optionsMenu({settings,defaults,storage,device:()=>device,unlock,capture,prompt,available,water,config:()=>active});
 mode(matchMedia('(pointer:coarse)').matches?'touch':'mouse');
 function run(kind){
   if(!has('sprint'))return;
   if(settings[kind+'RunToggle'])toggleRun=!toggleRun;else heldRun=kind;
   low=false;heldLow=null;paint();
 }
 function crouch(kind){
   if(!has('crouch'))return;
   if(settings[kind+'Hold']){heldLow=kind;low=true;}else low=!low;
   toggleRun=false;heldRun=null;paint();
 }
 function release(kind,a){
   if(a==='sprint'&&heldRun===kind){heldRun=null;paint();}
   if(a==='crouch'&&heldLow===kind){heldLow=null;low=false;paint();}
 }
 for(const [id,a,apply] of [['run','sprint',run],['crouch','crouch',crouch]]){
   const button=$(id);
   button.onpointerdown=e=>{
     if(e.button!==0||!playing())return;
     button.setPointerCapture(e.pointerId);apply('touch');
   };
   button.onpointerup=button.onpointercancel=button.onlostpointercapture=()=>release('touch',a);
 }
 $('hop').onclick=()=>{if(available('jump'))hop();};
 window.addEventListener('keydown',e=>{
   if(options.open)return menu.keydown(e);
   if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.isComposing)return;
   if(e.code==='Escape'){
     if(book.open)return;
     e.preventDefault();
     if(pause.open)resume();else openMenu();
     return;
   }
   const action=findAction(settings.keyboard,normalize(e.code));
   if(pause.open&&action!=='journal'&&action!=='options'){
     if(e.code.startsWith('Arrow')){
       e.preventDefault();selectButton(pause,['ArrowUp','ArrowLeft'].includes(e.code)?-1:1);
     }
     return;
   }
   if(action&&!available(action))return;
   if((!book.open&&action)||action==='journal')e.preventDefault();
   if(action==='journal'){book.open?book.close():journal();return;}
   if(book.open)return;
   if(action||e.code.startsWith('Arrow'))mode('mouse');
   if(action==='options'){menu.toggle();return;}
   if(!playing())return;
   if(action==='sprint')run('mouse');
   if(action==='crouch')crouch('mouse');
   if(action==='cycle')cycle();
   if(action==='use')interact();
   if(action==='special'&&!water())special();
   if(action==='jump')hop();
 });
 window.addEventListener('keyup',e=>release('mouse',findAction(settings.keyboard,normalize(e.code))));
 window.addEventListener('blur',unlock);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)unlock();});
 function poll(dt){
   const pads=navigator.getGamepads?.();
   const g=pads&&Array.from(pads).find(g=>g?.mapping==='standard');
   if(!g){
     if(padId!==null){padId=null;prior=[];reset();mode(matchMedia('(pointer:coarse)').matches?'touch':'mouse');}
     return;
   }
   padId=g.index;
   const buttons=g.buttons.map(b=>b.pressed),press=i=>buttons[i]&&!prior[i];
   const m=settings.southpaw?2:0,l=2-m;
   const [x,z]=stick(g.axes[m],g.axes[m+1],settings.moveDeadzone);
   const [rx,ry]=stick(g.axes[l],g.axes[l+1],settings.lookDeadzone,settings.response);
   if(x||z||rx||ry||buttons.some((_,i)=>press(i)))mode('gamepad');
   if(!x&&!z)blocked=false;
   if(!document.hasFocus()){prior=buttons;return;}
   if(options.open)menu.poll(press,buttons,dt);
   else if(book.open){
     if(press(1)||press(9))book.close();
     else{
       const items=[...book.querySelectorAll('button')],k=items.indexOf(document.activeElement);
       const inc=press(12)||press(14)?-1:press(13)||press(15)?1:0;
       if(inc)items[(k+items.length+inc)%items.length].focus();
       if(press(0)&&k>=0)items[k].click();
     }
   }else if(pause.open){
     if(press(1)||press(settings.padBindings.journal))resume();
     else if(press(settings.padBindings.options))menu.toggle();
     else if(press(12)||press(14))selectButton(pause,-1);
     else if(press(13)||press(15))selectButton(pause,1);
     else if(press(0))document.activeElement?.click();
   }else if(playing()){
     if(!blocked&&(pad[0]!==x||pad[1]!==z)){pad=[x,z];output();}
     if(rx||ry)adjust(rx,ry,'gamepad',dt*3.4);
     const map=settings.padBindings;
     if(press(map.options))menu.toggle();
     else if(press(map.journal))openMenu();
     else{
       if(press(map.sprint))run('gamepad');
       if(press(map.crouch))crouch('gamepad');
       for(const a of ['sprint','crouch'])if(!buttons[map[a]])release('gamepad',a);
       if(press(map.jump)&&available('jump'))hop();
       if(press(map.use)&&available('use'))interact();
       if(press(map.special)&&available('special'))special();
       if(press(map.cycle)&&available('cycle'))cycle();
     }
   }
   prior=buttons;
 }
 return {key,setWorld,has,save:menu.save,reset,unlock,poll,modal,settings,get low(){return low;},
   get sprint(){return has('sprint')&&!low&&(!!heldRun||toggleRun||settings[device+'AutoRun']);}};
}
