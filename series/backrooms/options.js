import {titles,label,normalize,allowed,findAction} from './bindings.js';

import {devices,mandatory} from '../../sdk/settings.js';
const $=id=>document.getElementById(id);
const tabs=['mouse','touch','gamepad','keys','view','hud','audio'];
const info={
 sense:['灵敏度','调整水平和垂直转向的基础速度。数值越低，越容易小幅调整视角。'],
 Y:['反转垂直视角','上下转向对调。只影响当前设备。'],
 X:['反转水平视角','左右转向对调。只影响当前设备。'],
 Vertical:['纵向灵敏度倍率','以基础灵敏度为基准，单独调整抬头和低头的速度。'],
 RunToggle:['切换式冲刺','开启时按一下冲刺，再按停止。关闭时需要按住。'],
 Hold:['按住蹲伏','开启时松开即起身。上方空间不足时，离开低矮通道后才能站起。'],
 AutoRun:['自动冲刺','向前移动时自动加速。蹲伏时暂停。'],
 moveDeadzone:['移动摇杆死区','忽略中心附近的微小偏移，减少角色自行移动。'],
 lookDeadzone:['视角摇杆死区','忽略中心附近的微小偏移，减少视角漂移。'],
 response:['摇杆响应曲线','100% 为线性。提高数值可减缓小幅转向，同时保留最大转速。'],
 southpaw:['交换左右摇杆','左摇杆控制视角，右摇杆控制移动。按键映射保持不变。'],
 stickSize:['摇杆大小','调整屏幕移动摇杆的大小和有效行程。'],
 touchOpacity:['触控透明度','数值越高，摇杆和动作按钮越清晰。'],
 leftHand:['左手操作','把摇杆放在右边，动作按钮放在左边。'],
 angle:['垂直视野','调整垂直视角范围。竖屏额外展开视野，方便观察两侧。'],
 bob:['镜头动态','统一控制起伏、侧倾、变焦和入水翻转。设为 0 可关闭额外镜头运动。'],
 tilt:['移动侧倾','随横向移动轻微转动镜头。受镜头动态总量控制。'],
 zoom:['冲刺变焦','加速时拉大视野。受镜头动态总量控制。'],
 impact:['落地缓冲','着地时镜头短暂下沉。关闭不影响实际跳跃高度。'],
 waterRoll:['入水翻转','进入海域时使用翻转效果。关闭可减少视角旋转。'],
 brightness:['画面亮度','只调整场景亮度，菜单亮度保持不变。'],
 adaptive:['动态分辨率','根据帧率自动降低或恢复画面精度。渲染比例决定精度上限。'],
 resolution:['渲染比例','降低比例可减少渲染负担，不改变菜单与文字的清晰度。'],
 dot:['中心点','在画面中央显示固定参照点。'],
 dotSize:['中心点大小','以像素为单位调整中心点直径。'],
 compass:['方向罗盘','在探索菜单的出口旁显示朝向角度。'],
 hints:['操作提示','在探索菜单中显示常用操作和按键。必要的通行提示仍会保留。'],
 stats:['性能与人数','在探索菜单中显示帧率、空间信息和附近人数。'],
 contrast:['高对比界面','加深场景提示背景，提高文字与控件的对比度。'],
 outline:['轮廓辅助','在无光区显示物体轮廓。此选项只在允许辅助的区域生效。'],
 volume:['主音量','调整所有声音。首次播放请点击探索界面右上角的声音按钮。'],
 ambient:['环境音量','调整灯管嗡鸣、风声和海浪的音量。'],
 steps:['脚步音量','调整脚步与落地声的音量。'],
 captions:['声音字幕','以文字提示环境声、脚步和落地。静音时也可使用。']
};
const glyphs={
 sense:'M14 5a9 9 0 1 0 .01 0M14 1v7m0 12v7M1 14h7m12 0h7',
 Y:'M9 25V4l-6 6m6-6 6 6M19 3v21l6-6m-6 6-6-6',
 X:'M25 9H4l6-6M4 9l6 6M3 19h21l-6 6m6-6-6-6',
 Vertical:'M14 3v22M8 9l6-6 6 6M8 19l6 6 6-6',
 view:'M1 14Q14-3 27 14 14 31 1 14ZM14 10a4 4 0 1 0 .01 0',
 hud:'M2 10V3h8m8 0h8v7m0 8v7h-8m-8 0H2v-7m6-4h12m-6-6v12',
 audio:'M2 10h5l6-5v18l-6-5H2zM17 10q5 4 0 8m4-12q8 8 0 16',
 Hold:'M10 4a3 3 0 1 0 .01 0M16 6l6 9-9 2 6 8m-3-17-6 7H3',
 speed:'M3 7l7 7-7 7m10-14 7 7-7 7',
 wave:'M1 14h5l4-10 6 20 5-15 3 5h3'
};
function token(f){
 if(Object.hasOwn(info,f.id))return f.id;
 return devices.includes(f.tab)&&f.id.startsWith(f.tab)?f.id.slice(f.tab.length)||'sense':f.id;
}
const names={mouse:'鼠标',touch:'触屏',gamepad:'视角摇杆'};
const describe={
 forward:'沿视线方向前进。',back:'保持朝向并向后移动。',left:'向左平移，保持当前朝向。',right:'向右平移，保持当前朝向。',
 crouch:'切换站立和蹲伏。蹲伏时无法跳跃。',jump:'在地面跳跃。在海域切换下潜和上浮。',use:'靠近出口后进入相连的层级。',
 cycle:'切换探索菜单中指向的出口。',special:'在 Level 06 开启或关闭轮廓辅助。',journal:'键盘直接打开档案，手柄打开探索菜单，可在其中选择层级档案。',options:'打开操作设置。按 Esc 可随时关闭菜单。'
};
export function optionsMenu({settings,defaults,storage,device,unlock,capture,prompt,config,available,water}){
 const dialog=$('tuning'),captureKey=$('captureKey'),rows=$('settingsRows'),keys=$('keyRows');
 let tab,profile,current,pending,conflict,repeat=0;
 const padMap=()=>profile==='padBindings';
 function scrollHint(){
   const overflow=rows.scrollHeight-rows.clientHeight;
   $('moreSettings').hidden=tab==='keys'||overflow<2;
   $('moreSettings').textContent=rows.scrollTop>=overflow-2?'↑ 返回顶部':'↓ 更多选项';
 }
 rows.addEventListener('scroll',scrollHint);
 new ResizeObserver(scrollHint).observe(rows);
 $('moreSettings').onclick=()=>{
   const list=controls();
   const next=rows.scrollTop+rows.clientHeight>=rows.scrollHeight-2?0:
     list.findIndex(el=>el.closest('.optionRow').getBoundingClientRect().bottom>rows.getBoundingClientRect().bottom+1);
   const target=list[Math.max(0,next)];
   target.closest('.optionRow').scrollIntoView({block:'start'});select(target,true);
 };
 const fields=()=>config().fields.filter(f=>f.tab===tab);
 const title=action=>action==='journal'&&(tab==='gamepad'||tab==='keys'&&padMap())?'探索菜单':action==='jump'?(water()?'下潜 / 上浮':'跳跃'):water()&&action==='sprint'?'快速游动':titles[action];
 function settingRow(f){
   const row=$('rowTemplate').content.firstElementChild.cloneNode(true);
   const el=row.querySelector('input'),out=row.querySelector('output'),name=row.querySelector('span'),k=token(f);
   const text=info[k][0];
   name.textContent=k==='sense'?names[tab]+text:water()?text.replace('冲刺','加速'):text;
   const icon=glyphs[k]??(k==='RunToggle'||k==='AutoRun'?glyphs.speed:glyphs[tab]??glyphs.wave);
   row.querySelector('path').setAttribute('d',icon);
   el.id=k==='sense'?'sense':k==='Y'?'invert':['captions','stats'].includes(f.id)?f.id+'Setting':f.id;
   el.dataset.field=f.id;el.dataset.help=k;
   el.setAttribute('aria-label',name.textContent);
   if(typeof f.value==='boolean'){
     el.type='checkbox';row.classList.add('toggle');
     const state=document.createElement('span');state.className='switchValue';out.replaceWith(state);
     el.onchange=()=>{settings[f.id]=el.checked;save();};
   }else{
     el.type='range';el.min=f.min;el.max=f.max;el.step=f.step;
     out.id=el.id+'Value';out.setAttribute('for',el.id);el.dataset.unit=f.unit;
     el.oninput=()=>{settings[f.id]=Number(el.value);save();};
   }
   track(el);return row;
 }
 const controls=()=>[...(tab==='keys'?keys:rows).querySelectorAll('button,input')];
 function select(el,focus=false){
   current?.closest('.optionRow').removeAttribute('data-current');
   current=el;
   const row=el.closest('.optionRow'),action=el.dataset.slot;
   row.setAttribute('data-current','');
   const deviceName=padMap()?'gamepad':'mouse';
   $('settingName').textContent=action?title(action):row.querySelector('span').textContent;
   const base=action?['journal','options'].includes(action):mandatory.includes(el.dataset.field);
   $('scope').textContent=(base?'基础设置':'世界组件')+'　/　'+String(controls().indexOf(el)+1).padStart(2,'0')+' — '+controls().length;
   $('helpText').textContent=!action?info[el.dataset.help][1]:
     action==='jump'?(water()?'在海面和水下之间切换。':'双脚落地、站立时可以跳跃。'):
     action==='sprint'?(settings[deviceName+'RunToggle']?'按下切换加速，再按一次停止。':'按住向前加速，松开停止。'):
     action==='crouch'?(settings[deviceName+'Hold']?'按住蹲伏，松开起身。':describe.crouch):describe[action];
   if(focus){
     el.focus({preventScroll:true});
     if(dialog.scrollHeight>dialog.clientHeight||rows.scrollHeight>rows.clientHeight)row.scrollIntoView({block:'nearest'});
   }
 }
 function track(el){
   el.onfocus=()=>select(el);
   const row=el.closest('.optionRow');
   row.onpointerenter=e=>{if(e.pointerType==='mouse')select(el);};
   row.onpointerdown=()=>select(el);
 }
 function shortcuts(pad){
   $('backHint').textContent=pad?'B':'Esc';
   $('resetHint').textContent=pad?'Y':'R';
   $('switchHint').textContent=pad?'LB / RB':'Q / E';
   $('moveHint').textContent=tab==='keys'?(pad?'A':'Enter'):'方向键';
   $('moveAction').textContent=tab==='keys'?'改键':'调整';
 }
 function render(){
   const pad=tab==='gamepad';
   const hints=['sprint','crouch','jump','use','journal'].filter(available).map(a=>
     label(settings[pad?'padBindings':'keyboard'][a])+' '+title(a));
   $('bindings').textContent=({
     touch:settings.leftHand?'右侧摇杆移动，左侧滑动环视。':'左侧摇杆移动，右侧滑动环视。',
     gamepad:(settings.southpaw?'右杆移动　左杆环视':'左杆移动　右杆环视')+'　'+hints.join('　'),
     mouse:'点击场景环视　'+hints.join('　'),
     view:'调整画面效果与性能。镜头动态设为 0 可关闭额外运动。',
     hud:'仅列出当前世界支持的界面和辅助选项。',
     audio:'音量与声音字幕彼此独立。静音时仍可开启字幕。',
     keys:padMap()?'选择动作后按下新手柄按键。菜单内按 X 切换键盘和手柄。':'选择动作后按下新键。Esc 取消，重复的键位可以交换。'
   })[tab];
   if(tab==='keys'){
     for(const b of keys.children)b.querySelector('kbd').textContent=label(settings[profile][b.dataset.slot]);
     return;
   }
   for(const input of controls()){
     const value=settings[input.dataset.field];
     if(input.type==='checkbox'){input.checked=value;continue;}
     input.value=value;
     input.style.setProperty('--fill',100*(value-input.min)/(input.max-input.min)+'%');
     $(input.id+'Value').value=value+input.dataset.unit;
   }
 }
 function save(){
   try{localStorage.setItem(storage,JSON.stringify(settings));$('saved').textContent='已保存到本机';}
   catch{$('saved').textContent='仅本次有效';}
   if(dialog.open)render();prompt();
 }
 function show(next,map=profile){
   tab=next;profile=map;
   dialog.dataset.tab=tab;
   dialog.dataset.art=tab==='keys'&&padMap()?'gamepad':tab;
   rows.hidden=tab==='keys';$('keyPage').hidden=!rows.hidden;
   for(const b of $('devices').children)b.setAttribute('aria-pressed',String(b.dataset.input===tab));
   if(tab==='keys'){
     for(const b of $('profiles').children)b.setAttribute('aria-pressed',String(b.dataset.map===profile));
     keys.replaceChildren(...Object.keys(settings[profile]).filter(available).map(action=>{
       const b=document.createElement('button');
       b.className='optionRow';b.dataset.slot=action;b.dataset.action=action==='jump'&&water()?'dive':action;
       b.append(title(action),document.createElement('kbd'));track(b);
       b.onclick=()=>listen(action);
       return b;
     }));
   }else{
     rows.replaceChildren(...fields().map(settingRow));
     rows.scrollTop=0;
   }
   render();shortcuts(device()==='gamepad');select(controls()[0],dialog.open);scrollHint();
 }
 function listen(action){
   pending=action;conflict=null;
   $('captureType').textContent=padMap()?'手柄　/　GAMEPAD':'键盘　/　KEYBOARD';
   $('captureTitle').textContent=title(action);
   $('candidate').textContent=label(settings[profile][action]);
   $('feedback').textContent=padMap()?'请按下新的手柄按键，按原键保持不变。':'请按下新的键盘按键，按 Esc 取消。';
   $('swapKeys').hidden=true;
   captureKey.showModal();
 }
 function commit(code){
   const map=settings[profile],other=findAction(map,code);
   if(other)map[other]=map[pending];
   map[pending]=code;captureKey.close();save();
 }
 function propose(code){
   const other=findAction(settings[profile],code);
   conflict=null;$('swapKeys').hidden=true;
   if(!allowed(code,padMap())){
     $('feedback').textContent='此按键不可用，请换一个按键。';return;
   }
   if(!other||other===pending)return commit(code);
   conflict=code;
   $('candidate').textContent=label(code);
   $('feedback').textContent=(available(other)?'已绑定「':'其他世界已绑定「')+title(other)+'」。可换一个按键，或'+(padMap()?'按 A 交换，B 取消。':'按回车交换键位。');
   $('swapKeys').hidden=false;
 }
 $('swapKeys').onclick=()=>commit(conflict);
 $('cancelKey').onclick=()=>captureKey.close();
 for(const b of $('devices').children)b.onclick=()=>show(b.dataset.input);
 for(const b of $('profiles').children)b.onclick=()=>show('keys',b.dataset.map);
 $('resetOptions').onclick=()=>{
   const values=defaults();
   if(tab==='keys'){
     const map=settings[profile];
     for(const a of Object.keys(map).filter(available)){
       const code=values[profile][a],other=findAction(map,code);
       if(other)map[other]=map[a];
       map[a]=code;
     }
   }else for(const f of fields())settings[f.id]=values[f.id];
   save();
 };
 function toggle(){
   if(dialog.open){dialog.close();return;}
   unlock();show(device(),device()==='gamepad'?'padBindings':'keyboard');
   dialog.showModal();dialog.scrollTop=0;scrollHint();current.focus({preventScroll:true});
 }
 $('settings').onclick=toggle;$('done').onclick=()=>dialog.close();
 $('resume').onclick=()=>{dialog.close();$('pause').close();if(device()==='mouse')capture();};
 function changeTab(delta){show(tabs[(tabs.indexOf(tab)+delta+tabs.length)%tabs.length]);}
 function navigate(dir){
   const list=controls(),i=list.indexOf(current),step=dir==='Up'||dir==='Left'?-1:1;
   const horizontal=dir==='Left'||dir==='Right';
   if(tab==='keys'||!horizontal){
     const stride=tab==='keys'&&!horizontal?getComputedStyle(keys).gridTemplateColumns.split(' ').length:1;
     let next=i+stride*step;
     if(next>=list.length)next=i%stride;
     if(next<0)next=i+stride*Math.floor((list.length-1-i)/stride);
     select(list[next],true);
   }else{
     current.focus({preventScroll:true});
     if(current.type==='checkbox'){current.checked=step>0;current.onchange();}
     else{if(step<0)current.stepDown();else current.stepUp();current.oninput();}
   }
 }
 function keydown(e){
   if(e.metaKey||e.altKey||e.ctrlKey||e.isComposing){
     if(captureKey.open)$('feedback').textContent='请使用单个按键，不支持组合快捷键。';
     return;
   }
   if(captureKey.open){
     if(e.code==='Tab')return;
     e.preventDefault();
     if(e.repeat)return;
     if(e.code==='Escape')captureKey.close();
     else if(e.code==='Enter'&&conflict!==null)commit(conflict);
     else if(!padMap())propose(normalize(e.code));
     return;
   }
   if(!e.repeat&&e.code!=='Tab')shortcuts(false);
   if(e.code.startsWith('Arrow')){e.preventDefault();navigate(e.code.slice(5));return;}
   if(e.repeat)return;
   if(e.code===settings.keyboard.options&&!['KeyQ','KeyE','KeyR','Enter','Space'].includes(e.code)){dialog.close();return;}
   if(e.code==='KeyQ'||e.code==='KeyE')changeTab(e.code==='KeyQ'?-1:1);
   else if(e.code==='KeyR')$('resetOptions').click();
   else if(e.code==='Enter'&&e.target.closest('#keyRows')){e.preventDefault();current.click();}
   else if(e.code==='Enter'&&e.target.tagName!=='BUTTON'){e.preventDefault();$('resume').click();}
 }
 function poll(press,held,dt){
   if(captureKey.open){
     if(!padMap()){if(press(1))captureKey.close();return;}
     if(conflict!==null&&press(0))commit(conflict);
     else if(conflict!==null&&press(1))captureKey.close();
     else{const code=held.findIndex((_,i)=>press(i));if(code>=0)propose(code);}
     return;
   }
   if(held.some((_,i)=>press(i)))shortcuts(true);
   if(press(1)||press(8))dialog.close();
   else if(press(4)||press(5))changeTab(press(4)?-1:1);
   else if(press(3))$('resetOptions').click();
   else if(press(2)&&tab==='keys')show('keys',padMap()?'keyboard':'padBindings');
   else if(press(0))tab==='keys'?current.click():$('resume').click();
   else{
     const i=[12,13,14,15].find(i=>held[i]);
     if(i===undefined)repeat=0;
     else if(press(i)||(repeat-=dt)<=0){navigate(['Up','Down','Left','Right'][i-12]);repeat=press(i)?.36:.1;}
   }
 }
 return {toggle,keydown,poll,shortcuts,save,refresh(){
   if(captureKey.open)captureKey.close();
   if(dialog.open)show(tab);else{keys.replaceChildren();rows.replaceChildren();}
 }};
}
