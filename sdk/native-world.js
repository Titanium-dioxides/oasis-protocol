import {createHash} from 'node:crypto';
import {FORMAT} from './components.js';
const check=(ok,message)=>{if(!ok)throw Error(message);};
const tag=v=>typeof v==='string'&&/^[a-z][a-z0-9_-]{0,31}$/.test(v);
const label=v=>typeof v==='string'&&v.length>0&&v.length<=120;
const num=v=>Number.isFinite(v)&&Math.abs(v)<=2000;
const point=p=>p&&num(p.x)&&num(p.z);
const rect=r=>point(r)&&num(r.w)&&num(r.d)&&r.w>0&&r.d>0;
const inside=(p,b,r=0)=>Math.abs(p.x-b.x)<b.w/2+r&&Math.abs(p.z-b.z)<b.d/2+r;
const round=x=>Number(x.toFixed(5));

// Cut the complement of the walkable footprint into collision-only rectangles.
function edges(floors,k,l){
  const bounds=floors.flatMap(r=>[round(r[k]-r[l]/2),round(r[k]+r[l]/2)]);
  const half=Math.max(...bounds.map(Math.abs));
  return [...new Set([-half,...bounds,half])].sort((a,b)=>a-b);
}
export function terrain(doc){
  check(doc?.format==='oasis-native-map/0.1.0'&&['unity','unreal'].includes(doc.engine)
    &&typeof doc.sha256==='string'&&/^[a-f0-9]{64}$/.test(doc.sha256)&&label(doc.scene)
    &&point(doc.anchor)&&num(doc.anchor.y),'INVALID_SOURCE');
  check(Array.isArray(doc.floors)&&doc.floors.length>0&&doc.floors.length<=64&&doc.floors.every(rect)
    &&Array.isArray(doc.blocks)&&doc.blocks.length<=1024&&doc.blocks.every(b=>rect(b)&&num(b.base)&&num(b.h)&&b.h>0&&tag(b.type)&&!['void','deck'].includes(b.type)),'INVALID_GEOMETRY');
  const {floors}=doc;
  const xs=edges(floors,'x','w'),zs=edges(floors,'z','d');
  const width=xs.at(-1),depth=zs.at(-1),height=Math.max(6,...doc.blocks.map(b=>b.base+b.h+1));
  const blocks=doc.blocks.map(({x,z,w,d,base,h,type})=>({x,z,w,d,base,h,type}));
  for(const {x,z,w,d} of floors)blocks.push({x,z,w,d,h:.14,base:-.14,type:'deck'});
  for(let i=1;i<xs.length;i++){
    const x=(xs[i-1]+xs[i])/2;
    let start=null;
    for(let j=1;j<=zs.length;j++){
      const z=(zs[j-1]+zs[j])/2;
      const empty=j<zs.length&&!floors.some(b=>inside({x,z},b));
      if(empty&&start===null)start=zs[j-1];
      if(!empty&&start!==null){
        blocks.push({type:'void',x:round(x),z:round((start+zs[j-1])/2),w:round(xs[i]-xs[i-1]),d:round(zs[j-1]-start),h:height,base:0});
        start=null;
      }
    }
  }
  check(blocks.length<=2048,'COLLISION_BUDGET');
  return {width,depth,height,blocks,bounded:true};
}
function validSpot(map,p){
  return point(p)&&Math.abs(p.x)<=map.width-.32&&Math.abs(p.z)<=map.depth-.32&&
    !map.blocks.some(b=>inside(p,b,.32)&&b.base+b.h>0&&b.base<1.8);
}
function roomStory(route,doc){
  const {npc,event,door}=route;
  let revision=0;
  return {
    focus(p){return Math.hypot(npc.x-p.x,npc.z-p.z)<=2.9?
      {id:npc.id,title:npc.name+' · '+(revision?npc.after:npc.before)}:null;},
    interact(id){
      if(id===event.trigger){revision=1;return true;}
      return id===event.unlock&&!revision;
    },
    state(){
      return {id:route.id,engine:doc.engine,origin:doc.anchor,revision,
        event:revision?event.id:'',open:revision===1,
        guide:{id:npc.id,name:npc.name,x:npc.x,z:npc.z,line:revision?npc.after:npc.before},
        target:door.id};
    }
  };
}
export function nativeSeries(sources,routes){
  check(Array.isArray(sources)&&Array.isArray(routes)&&routes.length>=2&&routes.length<=32&&sources.length===routes.length,'INVALID_REGISTRY');
  const ids=new Set(routes.map(r=>r.id));
  check(ids.size===routes.length,'DUPLICATE_WORLD');
  check(!ids.has('studio'),'RESERVED_WORLD');
  const maps=[],levels=routes.map((route,i)=>{
    const doc=sources[i],map=terrain(doc);
    const {id,title,engine,door,npc,event}=route;
    check(tag(id)&&label(title)&&engine===doc.engine&&ids.has(door?.id)&&door.id!==id&&label(door.title),'INVALID_ROUTE');
    check(tag(npc?.id)&&npc.id!=='studio'&&!ids.has(npc.id)&&label(npc.name)&&label(npc.before)&&label(npc.after)&&
      tag(event?.id)&&event.trigger===npc.id&&event.unlock===door.id,'INVALID_STORY');
    check(validSpot(map,{x:0,z:0})&&validSpot(map,door)&&validSpot(map,npc),'BLOCKED_SPAWN_OR_INTERACTION');
    const revision=createHash('sha256').update(JSON.stringify([doc,route])).digest('hex').slice(0,24);
    maps.push({...map,level:i,revision,doors:[{...door,label:door.title}]});
    return {id,name:title,entry:true,capacity:8,model:'finite',spawn:0,
      settings:{format:'oasis-settings/0.1.0',world:'native/'+id,capabilities:[]},
      composition:{format:FORMAT,player:['action.move','action.activate','action.jump'],npcs:[]}};
  });
  return {levels,layout:level=>maps[level],createRoom:level=>roomStory(routes[level],sources[level]),
    canSpawn:validSpot,registry:routes.map((r,i)=>({...r,scene:sources[i].scene,source:sources[i].sha256,revision:maps[i].revision,level:i}))};
}
