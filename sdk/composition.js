// Host-owned component catalog. World files contain requests and data only.
import builtins from './component-catalog.json' with {type:'json'};
export const VERSION='oasis-components/2.0.0';
export const scopes=['world','region','entity','view','device'];
export const catalog=builtins;
const name=/^[a-z][a-z0-9_-]{0,47}$/;
const type=/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const valid=v=>typeof v==='string'&&v.length<=96&&type.test(v);
const own=(o,k)=>Object.hasOwn(o,k);
function assert(ok,code,at=''){
  if(!ok)throw Object.assign(Error(code+' '+at),{code,at});
}
function shape(v,keys,at){
  assert(record(v)&&Object.keys(v).every(k=>keys.includes(k)),'INVALID_FIELDS',at);
}
function definition(id,d){
  shape(d,['scope','label','owner','requires','slot','fields'],id);
  assert(valid(id)&&scopes.includes(d.scope)&&['client','host'].includes(d.owner)&&
    typeof d.label==='string'&&d.label.trim()&&(!own(d,'slot')||name.test(d.slot)),'INVALID_DEFINITION',id);
  assert(!own(d,'requires')||Array.isArray(d.requires)&&d.requires.every(k=>{
    if(typeof k!=='string')return false;
    const sep=k.indexOf('/');
    return sep===-1?valid(k):name.test(k.slice(0,sep))&&valid(k.slice(sep+1));
  }),'INVALID_DEPENDENCY',id);
  assert(!own(d,'fields')||record(d.fields),'INVALID_FIELDS',id);
  for(const [key,range] of Object.entries(d.fields??{})){
    assert(name.test(key)&&Array.isArray(range)&&range.length===3&&range.every(Number.isSafeInteger)&&
      range[0]<=range[2]&&range[2]<=range[1],'INVALID_RANGE',id+'.'+key);
  }
}
export function registry(extensions={}){
  const map=new Map(Object.entries(builtins));
  for(const [id,spec] of Object.entries(extensions)){
    assert(!map.has(id)&&id.split('.').length>=3,'RESERVED_COMPONENT',id);
    definition(id,spec);
    map.set(id,structuredClone(spec));
  }
  return map;
}
function settings(id,def,config={}){
  const fields=def.fields??{};
  shape(config,Object.keys(fields),id);
  const result={};
  for(const [key,[lo,hi,fallback]] of Object.entries(fields)){
    const value=own(config,key)?config[key]:fallback;
    assert(Number.isSafeInteger(value)&&value>=lo&&value<=hi,'INVALID_CONFIG',id+'.'+key);
    result[key]=value;
  }
  return result;
}

// Required roots win. Each optional root and its unsatisfied dependencies form a transaction.
export function resolve(doc,{definitions=registry(),supported,accept}={}){
  shape(doc,['format','objects'],'manifest');
  assert(doc.format===VERSION,'COMPONENT_VERSION');
  assert(Array.isArray(doc.objects)&&doc.objects.length>0&&doc.objects.length<=256,'OBJECT_COUNT');
  const objects=new Map(),roots=[],skipped=[],bindings=new Map(),slots=new Map();
  const available=supported===undefined?null:new Set(supported);
  for(const obj of doc.objects){
    shape(obj,['id','scope','components','optional','config'],'object');
    const {id,scope,components,optional=[],config={}}=obj;
    assert(typeof id==='string'&&name.test(id)&&scopes.includes(scope)&&(id==='world')===(scope==='world')&&
      (id!=='player'||scope==='entity'),'OBJECT_SCOPE',id);
    assert(!objects.has(id),'DUPLICATE_OBJECT',id);
    assert(Array.isArray(components)&&Array.isArray(optional)&&components.length+optional.length<=128&&record(config),'INVALID_REQUEST',id);
    const all=[...components,...optional];
    assert(all.every(valid)&&new Set(all).size===all.length,'INVALID_COMPONENT_LIST',id);
    for(const k of Object.keys(config)){
      assert(all.includes(k)&&record(config[k]),'UNBOUND_CONFIG',id+'/'+k);
      assert(Object.values(config[k]).every(Number.isSafeInteger),'INVALID_CONFIG',id+'/'+k);
      if(definitions.has(k))settings(id+'/'+k,definitions.get(k),config[k]);
    }
    objects.set(id,obj);
    for(const k of all)roots.push({id,key:k,optional:optional.includes(k)});
  }
  assert(objects.has('world'),'MISSING_WORLD');
  const explicit=new Set(roots.map(r=>r.id+'/'+r.key));
  function bind(id,key,path,added){
    const address=id+'/'+key;
    if(bindings.has(address))return;
    assert(!path.includes(address),'DEPENDENCY_CYCLE',[...path,address].join(' -> '));
    assert(path.length<64,'DEPENDENCY_DEPTH',address);
    const obj=objects.get(id),def=definitions.get(key);
    assert(obj,'MISSING_TARGET',address);
    assert(def&&(!available||available.has(key))&&(!accept||accept(obj,key,def)),'UNSUPPORTED_COMPONENT',address);
    assert(obj.scope===def.scope,'COMPONENT_SCOPE',address);
    const params=settings(address,def,obj.config?.[key]);
    const dependencies=[];
    for(const dep of def.requires??[]){
      const [target,type]=dep.includes('/')?dep.split('/'):[id,dep];
      bind(target,type,[...path,address],added);
      dependencies.push(target+'/'+type);
    }
    const slot=def.slot?id+'/'+def.slot:null;
    assert(!slot||!slots.has(slot),'COMPONENT_CONFLICT',address+' / '+slots.get(slot));
    if(slot)slots.set(slot,address);
    const row={id,key,owner:def.owner,params,dependencies,implicit:!explicit.has(address)};
    bindings.set(address,row);added.push({address,slot});
  }
  for(const optional of [false,true])for(const root of roots){
    if(root.optional!==optional)continue;
    const added=[];
    try{bind(root.id,root.key,[],added);}
    catch(error){
      if(!optional||!['MISSING_TARGET','UNSUPPORTED_COMPONENT','COMPONENT_CONFLICT'].includes(error.code))throw error;
      for(const {address,slot} of added){bindings.delete(address);if(slot)slots.delete(slot);}
      skipped.push({id:root.id,key:root.key,code:error.code,at:error.at});
    }
  }
  return {order:[...bindings.values()],skipped,has:(id,key)=>bindings.has(id+'/'+key),
    get:(id,key)=>bindings.get(id+'/'+key)};
}

// Factories are supplied by trusted engine code. Never import scripts from manifests.
export async function mount(plan,factories){
  const live=new Map(),cleanup=[];
  let closed=false;
  async function close(){
    if(closed)return;
    closed=true;
    const errors=[];
    for(const stop of cleanup.reverse())try{await stop();}catch(e){errors.push(e);}
    live.clear();
    if(errors.length)throw new AggregateError(errors,'COMPONENT_DISPOSE');
  }
  try{
    for(const row of plan.order){
      const address=row.id+'/'+row.key;
      assert(factories.has(row.key),'MISSING_FACTORY',address);
      const inputs=new Map(row.dependencies.map(k=>[k,live.get(k)]));
      const service=await factories.get(row.key)(row,inputs);
      live.set(address,service);
      if(service?.dispose)cleanup.push(()=>service.dispose());
    }
    return {live,close};
  }catch(error){
    try{await close();}catch(cleanupError){throw new AggregateError([error,cleanupError],'COMPONENT_ROLLBACK');}
    throw error;
  }
}

export const spatialSupport=['space.finite','space.generated','net.presence','net.room','pose.transform',
  'physics.collision','physics.motor','action.move','action.jump','action.sprint','action.crouch','action.dive',
  'action.activate','action.look','action.settings','action.outline','action.cycle','camera.first','camera.fov',
  'camera.motion','video.scale','video.luminance','audio.master','audio.ambient','audio.steps','audio.captions',
  'hud.reticle','hud.tips','hud.contrast','input.rebind'];
export function spatialPlan(doc,model){
  const unsupported=model===undefined?[]:model==='finite'?['space.generated']:['net.room','space.finite'];
  return resolve(doc,{supported:spatialSupport.filter(key=>!unsupported.includes(key)),
    accept:obj=>obj.scope==='world'||obj.id==='player'||
      (obj.scope==='view'&&obj.id==='main')||(obj.scope==='device'&&obj.id==='controls')});
}
