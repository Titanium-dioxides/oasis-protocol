// SPDX-License-Identifier: MIT
// Optional one-way facts. No player, frame, simulation or engine dependencies.
export const VERSION='oasis-events/0.1.0';
const valid=id=>typeof id==='string'&&/^[a-z][a-z0-9._-]{0,63}$/.test(id);
function check(ok,reason){if(!ok)throw Error(reason);}
export function createEvents({world,signals,portals}){
  check(valid(world),'INVALID_EVENT_WORLD');
  const writes=new Map(Object.entries(signals)),routes=new Map();
  const keys=new Set(writes.values());
  check(writes.size>0&&writes.size<=64&&[...writes].every(([id,key])=>valid(id)&&valid(key)),'INVALID_EVENT_SIGNALS');
  for(const [id,{requires,target}] of Object.entries(portals??{})){
    check(valid(id)&&!writes.has(id)&&keys.has(requires)&&valid(target),'INVALID_EVENT_ROUTE');
    routes.set(id,{requires,target});
  }
  const facts=new Set();
  function handle(input){
    check(input?.version===VERSION,'EVENT_VERSION');
    check(input.world===world,'EVENT_WORLD');
    const {op,signal}=input;
    check((op==='read'||op==='emit'&&valid(signal))&&
      Object.keys(input).every(k=>['version','world','op'].includes(k)||op==='emit'&&k==='signal'),'EVENT_INPUT');
    let portal='';
    if(op==='emit'){
      if(writes.has(signal))facts.add(writes.get(signal));
      else {
        const route=routes.get(signal);
        check(route,'UNKNOWN_SIGNAL');
        if(facts.has(route.requires))portal=route.target;
      }
    }
    return {version:VERSION,world,revision:facts.size,facts:[...facts],portal};
  }
  return {handle};
}
