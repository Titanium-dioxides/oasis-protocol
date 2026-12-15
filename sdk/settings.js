// The wire contains capability names only. The renderer owns labels, ranges and UI.
export const FORMAT='oasis-settings/0.1.0';
export function validate(profile){
  const caps=profile?.capabilities;
  if(profile?.format!==FORMAT||Object.keys(profile).length!==3||
    typeof profile.world!=='string'||!/^[a-z][a-z0-9_-]{0,47}\/[a-z][a-z0-9_-]{0,47}$/.test(profile.world)||
    !Array.isArray(caps)||caps.length>96||new Set(caps).size!==caps.length||
    !caps.every(c=>typeof c==='string'&&c.length<=64&&/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/.test(c)))
    throw Error('INVALID_SETTINGS_PROFILE');
  return profile;
}
export function profile(world,capabilities){
  return validate({format:FORMAT,world,capabilities:[...capabilities]});
}
// First-person adapter contract. Worlds may add capabilities but cannot remove these.
export const core=Object.freeze(['action.look','action.settings','input.rebind','camera.fov',
  'camera.motion','audio.master','hud.tips','hud.contrast','video.scale']);
export const devices=['mouse','touch','gamepad'];
const range=(id,tab,requires,value,min,max,step,unit='%')=>({id,tab,requires,value,min,max,step,unit});
const flag=(id,tab,requires,value=false)=>({id,tab,requires,value});
export const catalog=[
  ...devices.flatMap(d=>[
    range(d,d,'action.look',100,10,300,5),
    flag(d+'Y',d,'action.look'),
    range(d+'Vertical',d,'action.look',100,10,200,5),
    flag(d+'X',d,'action.look'),
    flag(d+'RunToggle',d,'action.sprint',d!=='mouse'),
    flag(d+'Hold',d,'action.crouch'),
    flag(d+'AutoRun',d,'action.sprint')
  ]),
  range('moveDeadzone','gamepad','action.move',17,0,40,1),
  range('lookDeadzone','gamepad','action.look',17,0,40,1),
  range('response','gamepad','action.look',100,50,250,5),
  flag('southpaw','gamepad','action.move'),
  range('stickSize','touch','action.move',100,75,125,5),
  range('touchOpacity','touch','action.move',100,25,100,5),
  flag('leftHand','touch','action.move'),
  range('angle','view','camera.fov',73,55,100,1,'°'),
  range('bob','view','camera.motion',65,0,100,5),
  flag('tilt','view','camera.motion',true),
  flag('zoom','view','action.sprint',true),
  flag('impact','view','action.jump',true),
  flag('waterRoll','view','action.dive',true),
  range('brightness','view','video.luminance',100,60,140,5),
  flag('adaptive','view','video.scale',true),
  range('resolution','view','video.scale',100,50,100,5),
  flag('dot','hud','hud.reticle',true),
  range('dotSize','hud','hud.reticle',4,2,12,1,'px'),
  flag('compass','hud','hud.compass',true),
  flag('hints','hud','hud.tips',true),
  flag('stats','hud','hud.stats',true),
  flag('contrast','hud','hud.contrast'),
  flag('outline','hud','action.outline'),
  range('volume','audio','audio.master',100,0,100,5),
  range('ambient','audio','audio.ambient',100,0,100,5),
  range('steps','audio','audio.steps',100,0,100,5),
  flag('captions','audio','audio.captions')
];
export const defaults=()=>Object.fromEntries(catalog.map(s=>[s.id,s.value]));
export function normalize(field,value){
  if(typeof field.value==='boolean')return typeof value==='boolean'?value:field.value;
  if(!Number.isFinite(value))return field.value;
  return Math.min(field.max,Math.max(field.min,field.min+Math.round((value-field.min)/field.step)*field.step));
}
export const mandatory=Object.freeze(catalog.filter(f=>core.includes(f.requires)).map(f=>f.id));
// 'supported' contains optional features implemented by this adapter. The core is implicit.
export function resolve(manifest,{supported,inputs=devices,fields=catalog.map(s=>s.id)}){
  const enabled=new Set([...core,...validate(manifest).capabilities.filter(c=>supported.includes(c))]);
  if(!inputs.length||inputs.some(d=>!devices.includes(d)))throw Error('SETTINGS_DEVICE');
  const visible=catalog.filter(f=>enabled.has(f.requires)&&
    (!devices.includes(f.tab)||inputs.includes(f.tab)));
  if(visible.some(f=>mandatory.includes(f.id)&&!fields.includes(f.id)))throw Error('MISSING_CORE_SETTING');
  return {world:manifest.world,actions:[...enabled].filter(c=>c.startsWith('action.')),
    fields:visible.filter(f=>fields.includes(f.id))};
}
