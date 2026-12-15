export const titles={
 forward:'前进',back:'后退',left:'向左移动',right:'向右移动',
 sprint:'冲刺',crouch:'蹲伏',jump:'跳跃 / 潜浮',use:'穿越出口',
 cycle:'切换目标',special:'轮廓辅助',journal:'层级档案',options:'操作设置'
};
export const keyboard={
 forward:'KeyW',back:'KeyS',left:'KeyA',right:'KeyD',sprint:'Shift',crouch:'KeyC',
 jump:'Space',use:'KeyE',cycle:'KeyQ',special:'KeyF',journal:'KeyM',options:'KeyP'
};
export const gamepad={sprint:10,crouch:1,jump:0,use:2,cycle:5,special:3,journal:9,options:8};
const padLabels=['A','B','X','Y','LB','RB','LT','RT','View','Menu','LS','RS','↑','↓','←','→'];
const arrows={ArrowUp:'forward',ArrowDown:'back',ArrowLeft:'left',ArrowRight:'right'};
const names={Space:'空格',Enter:'Enter',Shift:'Shift',ArrowUp:'↑',ArrowDown:'↓',ArrowLeft:'←',ArrowRight:'→',
 Minus:'-',Equal:'=',BracketLeft:'[',BracketRight:']',Backslash:'\\',Semicolon:';',Quote:"'",Comma:',',Period:'.',Slash:'/',Backquote:'`'};
export const normalize=code=>code==='ShiftLeft'||code==='ShiftRight'?'Shift':code;
export function label(code){
 if(typeof code==='number')return padLabels[code];
 return names[code]??code.replace(/^(Key|Digit)/,'').replace(/^Numpad/,'Num ');
}
export function allowed(code,pad){
 if(pad)return Number.isInteger(code)&&code>=0&&code<padLabels.length;
 return typeof code==='string'&&(Object.hasOwn(names,code)||/^(Key[A-Z]|Digit[0-9]|Numpad[0-9])$/.test(code));
}
export function restore(map,data){
 const actions=Object.keys(map),values=actions.map(action=>data?.[action]);
 if(new Set(values).size!==values.length||!values.every(v=>allowed(v,typeof map[actions[0]]==='number')))return;
 for(const action of actions)map[action]=data[action];
}
export function findAction(map,code){
 return Object.keys(map).find(action=>map[action]===code);
}
export function direction(map,code){
 const action=findAction(map,normalize(code))??arrows[code];
 return Object.hasOwn(keyboard,action)&&!Object.hasOwn(gamepad,action)?action:null;
}
