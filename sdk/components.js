// Portable capability identifiers, distinct from the wire's pose replication fields.
import {VERSION,spatialPlan} from './composition.js';
export const FORMAT='oasis-components/1.0.0';
export const spatialActions=Object.freeze(['action.move','action.look','action.jump','action.sprint','action.crouch',
  'action.dive','action.activate','action.settings','action.cycle','action.outline']);
const playerActions=[...spatialActions,'action.choose','action.talk'];
const npcActions=['npc.action','npc.dialogue','npc.ai'];
const check=(value,code)=>{if(!value)throw Error(code);};
function keys(row,fields){
  check(row&&typeof row==='object'&&Object.keys(row).length===fields.length&&
    fields.every(k=>Object.hasOwn(row,k)),'COMPONENT_FIELDS');
}
function mask(list,known){
  check(Array.isArray(list)&&list.every(c=>known.includes(c)),'UNKNOWN_COMPONENT');
  const set=new Set(list);
  check(set.size===list.length,'DUPLICATE_COMPONENT');
  return set;
}

export function compile(manifest){
  keys(manifest,['format','player','npcs']);
  check(manifest.format===FORMAT,'COMPONENT_VERSION');
  const player=mask(manifest.player,playerActions),npcs=new Map();
  check(!player.has('action.sprint')||player.has('action.move'),'SPRINT_NEEDS_MOVE');
  check(Array.isArray(manifest.npcs),'NPC_LIST');
  for(const row of manifest.npcs){
    keys(row,['ref','components']);
    const {ref,components}=row;
    check(typeof ref==='string'&&/^[a-z][a-z0-9_-]{0,63}@[1-9][0-9]{0,8}$/.test(ref)&&!ref.startsWith('traveler@'),'NPC_REFERENCE');
    check(!npcs.has(ref),'DUPLICATE_NPC');
    const caps=mask(components,npcActions);
    check(!caps.has('npc.ai')||caps.has('npc.dialogue'),'AI_NEEDS_DIALOGUE');
    check(caps.has('npc.action')||caps.has('npc.dialogue'),'EMPTY_NPC');
    npcs.set(ref,caps);
  }
  check(player.has('action.talk')===[...npcs.values()].some(c=>c.has('npc.dialogue')),'DIALOGUE_MISMATCH');
  return {player,npcs,canTalk:ref=>npcs.get(ref)?.has('npc.dialogue')===true};
}

export const talks=n=>n.mode!=='silent';
// Project capabilities only. No event script, dialogue or credentials are copied.
export function toComposition(legacy){
  compile(legacy);
  const objects=[{id:'world',scope:'world',components:[]},
    {id:'player',scope:'entity',components:[...legacy.player]}];
  const refs=new Set();
  for(const actor of legacy.npcs){
    const id=actor.ref.split('@')[0];
    check(!refs.has(id),'MULTIPLE_ACTIVE_VERSIONS');refs.add(id);
    objects.push({id:'npc_'+id.slice(0,39)+'_'+objects.length,scope:'entity',components:[...actor.components]});
  }
  return {format:VERSION,objects};
}
export function storyComponents(actors,scenes){
  const active=new Set(scenes.flatMap(s=>s.events.map(a=>a.actor)));
  const npcs=actors.map(n=>({ref:n.ref,components:[
    ...(!talks(n)||active.has(n.ref)?['npc.action']:[]),
    ...(talks(n)?['npc.dialogue']:[]),...(n.mode==='ai'?['npc.ai']:[])
  ]}));
  const player=[];
  if(scenes.some(s=>s.events.some(a=>a.delay===undefined)))player.push('action.choose');
  if(actors.some(talks))player.push('action.talk');
  return {format:FORMAT,player,npcs};
}

// The first-person host always owns look and settings. Preserve unrelated adapter settings.
export function spatialLevel(level){
  if(level.composition?.format===VERSION){
    const source=level.composition,plan=spatialPlan(source,level.model??'generated');
    const room=plan.get('world','net.room');
    const player=plan.order.filter(row=>row.id==='player'&&spatialActions.includes(row.key)).map(row=>row.key);
    const capabilities=plan.order.filter(row=>['main','controls'].includes(row.id)&&row.key!=='camera.first').map(row=>row.key);
    const settings={format:'oasis-settings/0.1.0',world:level.settings?.world??'oasis/'+level.id,capabilities};
    const resolved=spatialLevel({...level,settings,composition:{format:FORMAT,player,npcs:[]}});
    return {...resolved,capacity:room?.params.capacity??level.capacity,
      blueprint:{format:VERSION,objects:source.objects,active:plan.order,skipped:plan.skipped}};
  }
  const previous=level.settings?.capabilities??['action.move','action.activate','camera.fov'];
  const plan=level.composition??{format:FORMAT,player:previous.filter(c=>spatialActions.includes(c)),npcs:[]};
  const {player,npcs}=compile(plan);
  check(!npcs.size&&[...player].every(c=>spatialActions.includes(c)),'UNSUPPORTED_SPATIAL_COMPONENT');
  player.add('action.look');player.add('action.settings');
  const capabilities=[...previous.filter(c=>!spatialActions.includes(c)),...player];
  const settings={...(level.settings??{format:'oasis-settings/0.1.0',world:'oasis/'+level.id}),capabilities};
  return {...level,settings,composition:{format:FORMAT,player:[...player],npcs:[]}};
}
