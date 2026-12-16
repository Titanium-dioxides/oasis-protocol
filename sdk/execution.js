// A sidecar for world packages. Only the host can provide runnable adapters.
export const VERSION='oasis-execution/0.1.0';
const tag=/^[a-z][a-z0-9._-]{0,63}$/;
const name=x=>typeof x==='string'&&tag.test(x);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const shape=(x,fields)=>record(x)&&Object.keys(x).every(key=>fields.includes(key));
const tags=x=>Array.isArray(x)&&x.length<=64&&x.every(name)&&new Set(x).size===x.length;
const places=['device','server'];
const address=row=>row.id+'/'+row.key;
function check(ok,code,at){
  if(!ok)throw Object.assign(Error(code+(at?' '+at:'')),{code,at});
}

export function validate(doc){
  check(shape(doc,['version','world','authority','profiles'])&&doc.version===VERSION&&name(doc.world)
    &&['either',...places].includes(doc.authority)&&Array.isArray(doc.profiles)
    &&doc.profiles.length>0&&doc.profiles.length<=16,'INVALID_EXECUTION');
  const ids=new Set();
  for(const p of doc.profiles){
    check(shape(p,['id','simulation','render','delivery','device','server','maxRttMs'])
      &&name(p.id)&&p.id!=='auto'&&!ids.has(p.id)&&places.includes(p.simulation)&&places.includes(p.render)
      &&tags(p.device)&&tags(p.server)&&p.device.length>0
      &&(p.maxRttMs===undefined||Number.isInteger(p.maxRttMs)&&p.maxRttMs>0&&p.maxRttMs<=60000),
      'INVALID_PROFILE',p?.id);
    ids.add(p.id);
    // v0.1 uses one simulation authority per world. Remote jobs may serve a local simulation.
    const allowed=p.simulation==='device'?['local','jobs','events']:p.render==='device'?['state','observation']:['stream'];
    check(allowed.includes(p.delivery)&&(p.delivery==='local')===(p.server.length===0)
      &&(p.simulation==='server'||p.render==='device')&&(p.delivery!=='local'||p.maxRttMs===undefined),
      'INVALID_DELIVERY',p.id);
    check(doc.authority==='either'||p.simulation===doc.authority,'AUTHORITY_CONFLICT',p.id);
  }
  return doc;
}

// Only the intersection of world, trusted host offer, device and user policy can run.
// Explicit choices are strict. Auto follows the creator's ordered list of viable profiles.
export function negotiate(doc,{device=[],server=[],online=false,allowRemote=false,
  requireServer=false,rttMs,request='auto'}={}){
  validate(doc);
  check(tags(device)&&tags(server)&&[online,allowRemote,requireServer].every(x=>typeof x==='boolean')
    &&(rttMs===undefined||Number.isFinite(rttMs)&&rttMs>=0),'INVALID_CAPABILITIES');
  check(request==='auto'||doc.profiles.some(p=>p.id===request),'UNKNOWN_PROFILE',request);
  const rejected=[],viable=[];
  for(const p of doc.profiles){
    const remote=p.delivery!=='local';
    const reasons=[];
    if(requireServer&&p.simulation!=='server')reasons.push('SERVER_REQUIRED');
    if(remote&&!allowRemote)reasons.push('REMOTE_DISABLED');
    if(remote&&!online)reasons.push('OFFLINE');
    if(p.maxRttMs!==undefined&&(rttMs===undefined||rttMs>p.maxRttMs))reasons.push('LATENCY');
    for(const id of p.device)if(!device.includes(id))reasons.push('DEVICE:'+id);
    for(const id of p.server)if(!server.includes(id))reasons.push('SERVER:'+id);
    if(reasons.length)rejected.push({id:p.id,reasons});
    else viable.push(p);
  }
  const profile=viable.find(p=>request==='auto'||p.id===request);
  if(!profile)throw Object.assign(Error('NO_EXECUTION_PROFILE'),{code:'NO_EXECUTION_PROFILE',rejected});
  return {version:VERSION,world:doc.world,profile,authority:profile.simulation,
    viable:viable.map(p=>p.id),rejected};
}

// Keep the original dependency order. Only explicit read-only host projections may cross
// into a client view. An adapter must implement each projection at mount time.
export function partition(plan,selection,bridges=[]){
  const {profile}=selection;
  const device=[],server=[],imports=new Set(),locations=new Map();
  for(const row of plan.order){
    const key=address(row),place=row.owner==='host'?profile.simulation:profile.render;
    // Physical devices always remain on the endpoint, including streamed experiences.
    const node=/^(input|output)\./.test(row.key)?'device':place;
    for(const dep of row.dependencies){
      check(locations.has(dep),'INVALID_ORDER',dep);
      if(locations.get(dep)===node)continue;
      check(node==='device'&&bridges.includes(dep),'UNBOUND_DEPENDENCY',key+' <- '+dep);
      imports.add(dep);
    }
    locations.set(key,node);
    (node==='device'?device:server).push(row);
  }
  return {device,server,imports:[...imports],locations};
}

// Sample-and-hold with a fixed simulation step. A stalled tab cannot cause an unbounded catch-up.
export function fixedClock(start,advance,{hz=60,maxGapMs=250}={}){
  check(Number.isFinite(start)&&Number.isInteger(hz)&&hz>0&&hz<=240&&
    Number.isFinite(maxGapMs)&&maxGapMs>0&&maxGapMs<=1000,'INVALID_CLOCK');
  let last=start,credit=0,steps=0;
  return {
    get steps(){return steps;},
    until(now){
      check(Number.isFinite(now),'INVALID_CLOCK');
      credit+=Math.min(maxGapMs,Math.max(0,now-last))*hz;
      last=Math.max(now,last);
      while(credit>=1000){advance(1/hz);credit-=1000;steps++;}
      return steps;
    }
  };
}
