import {resolve,mount} from '../../sdk/composition.js';
import {partition} from '../../sdk/execution.js';
import {duration,response} from './music.js';
export const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const inside=(p,r)=>dist(p,r)<r.r;
export const keys=['露水','贝壳','星砂'];
export const plants=['潮汐兰','月珊瑚','琉璃草'];
export const recipes=[[0,1],[1,2],[0,2]];
export const target={x:864,y:214,r:77};
export const rocks=[{x:276,y:262,r:50},{x:495,y:344,r:54},{x:721,y:274,r:60},{x:549,y:120,r:34}];
export const buoys=[{x:191,y:151},{x:416,y:411},{x:664,y:125}];
export const harbor={x:878,y:393,r:58};
const story=[
 '十岁那年，妈妈教我四手联弹。',
 '弹到这里，她总要停上四拍。',
 '「妈，你怎么又忘了？」',
 '「那……你替我弹，好不好？」',
 '我合上了琴盖。\n「等你练好了，再叫我。」',
 '十五年后，收拾她的遗物时，\n我找到一盘旧磁带。',
 '盒子上是她的字。\n「给小禾的伴奏带」',
 '我会弹的那四个音，\n她都从自己的谱子上划掉了。',
 '',
 '妈，我练好了。',
 '这一次，换我等她的下一句。'
];
const processors={
 'world.clock':s=>dt=>{s.time+=dt;return s.time;},
 'world.weather':s=>()=>s.wind=Math.sin(s.time*.38)*26+(s.gust?95:0),
 'world.daylight':s=>()=>s.day=.5+.5*Math.cos(s.time*.20),
 'media.timeline':(s,p)=>()=>s.frame=Math.floor(Math.min(duration-.001,s.time)*p.fps),
 'media.frames':s=>fn=>fn(s.frame),
 'media.soundtrack':(s,p,io)=>()=>io.sound?.start(s.time,s.answer),
 'event.bus':s=>(kind,data)=>{s.events.push({kind,at:s.time,data});if(s.events.length>48)s.events.shift();},
 'event.story':(s,p,io,dep)=>phase=>{if(s.phase!==phase){s.phase=phase;dep('event.bus')('phase',phase);}},
 'event.quest':(s,p,io,dep)=>i=>{s.lights[i]=true;dep('event.story')(s.lights.every(Boolean)?'home':'collect');},
 'camera.director':s=>index=>s.shot=[0,1,2,1,3,4,5,6,7,8,0][index],
 'audio.captions':s=>index=>s.caption=index>=9&&!s.answer?(index===9?'我又让那四拍空了过去。':'这盘磁带，幸好还能倒回去。'):story[index],
 'action.choose':(s,p,io)=>()=>{if(s.time>=24&&s.time<32&&!s.answer){
    s.answer=true;io.sound?.playNotes(response.map((key,i)=>({at:32+i,key,level:.98,tail:2.55})),s.time);return true;
  }return false;},
 'audio.master':(s,p,io)=>v=>{s.muted=!v;io.sound?.volume(v?0.8:0);},
 'input.mouse':()=>pt=>pt,
 'input.touch':()=>pt=>pt,
 'space.finite':()=>p=>({x:clamp(p.x,35,925),y:clamp(p.y,70,488)}),
 'pose.transform':()=>((actor,pos)=>pos===undefined?actor:Object.assign(actor,pos)),
 'physics.collision':()=>p=>rocks.some(r=>dist(p,r)<r.r+14),
 'physics.motor':(s,p,io,dep)=>(dt,x,y)=>{
   const a=s.boat,hit=dep('physics.collision'),set=dep('pose.transform');
   const k=1-Math.exp(-7*dt);
   a.vx+=(x-a.vx)*k;a.vy+=(y-a.vy)*k;
   const q=s.call('space.finite',{x:a.x+dt*a.vx,y:a.y+dt*a.vy});
   let blocked=false;
   if(!hit({x:q.x,y:a.y}))set(a,{x:q.x});else{a.vx=0;blocked=true;}
   if(!hit({x:a.x,y:q.y}))set(a,{y:q.y});else{a.vy=0;blocked=true;}
   if(blocked&&!a.blocked)s.collisions++;
   a.blocked=blocked;
   if(Math.hypot(a.vx,a.vy)>5)a.angle=Math.atan2(a.vy,a.vx);
 },
 'actor.stamina':s=>(dt,boost)=>{s.energy=clamp(s.energy+dt*(boost?-.32:.19));return s.energy>0;},
 'action.sprint':s=>(dt,active)=>s.call('actor.stamina',dt,active)&&active?220:129,
 'action.move':(s,p,io,dep)=>(dt,dx,dy,boost)=>{
    const moving=Math.hypot(dx,dy),len=Math.max(1,moving),speed=s.call('action.sprint',dt,boost&&moving>.05);
    dep('physics.motor')(dt,dx*speed/len,dy*speed/len);
 },
 'region.bounds':()=>inside,
 'region.trigger':(s,p,io,dep)=>(pos,zone,object)=>{
   const inZone=dep('region.bounds')(pos,zone);
   if(inZone!==object.inside){object.inside=inZone;dep('event.bus')(inZone?'enter':'exit',object.id);}
   return inZone;
 },
 'render.light':(s,p,io,dep)=>()=>dep('pose.transform')(s.beacon),
 'hud.map':s=>()=>s.lights.filter(Boolean).length+'/3',
 'items.registry':()=>id=>keys[id],
 'sandbox.craft':(s,p,io,dep)=>bag=>recipes.findIndex(pair=>pair.length===bag.length&&pair.every(id=>dep('items.registry')(id)&&bag.includes(id))),
 'items.inventory':(s,p,io,dep)=>id=>{
    if(s.bag.length>=p.slots||!dep('items.registry')(id))return false;
    s.bag.push(id);return true;
 },
 'interaction.usable':(s,p,io,dep)=>(kind,id,pos)=>{dep('pose.transform')(s.picker,pos);dep('event.bus')(kind,id);},
 'interaction.pickup':(s,p,io,dep)=>id=>{
   if(!dep('items.registry')(id)||!s.call('items.inventory',id))return false;
   dep('interaction.usable')('pick',id,{x:270+id*210,y:390});return true;
 },
 'hud.inventory':s=>()=>s.bag.map(id=>keys[id]).join(' ＋ ')||'空篮子',
 'state.save':(s,p,io)=>value=>{
    try{
      if(value!==undefined)io.save?.(JSON.stringify(value));
      const v=JSON.parse(io.load?.()??'[]');
      return Array.isArray(v)?[...new Set(v.filter(n=>Number.isInteger(n)&&n>=0&&n<3))]:[];
    }catch{s.storageError=true;return [];}
 },
 'state.checkpoint':(s,p,io,dep)=>value=>{dep('event.bus')('checkpoint',value);return dep('state.save')(value);},
 'actor.perception':s=>(b,r)=>s.birds.filter(o=>o!==b&&!o.landed&&dist(b,o)<r),
 'actor.memory':s=>(b,t)=>{if(t){b.last={...t};b.seen=s.time;}return s.time-b.seen<6?b.last:null;},
 'interaction.switch':(s,p,io,dep)=>step=>{
   const next=clamp(s.dial+step,1,9);
   dep('interaction.usable')('tune',next,{x:280+next*40,y:405});s.dial=next;
   if(!s.muted)io.sound?.playNotes([{key:48+next*2,at:0,tail:.6}],0);
 },
 'net.presence':s=>snapshot=>{s.peers=snapshot.peers;s.seat=snapshot.seat;},
 'net.room':(s,p,io)=>()=>io.room?.(p.capacity),
 'net.sync':(s,p,io,dep)=>snapshot=>{dep('net.presence')(snapshot);s.signal=snapshot;}
};
export async function create(work,io={}){
  const plan=resolve(work.manifest,{supported:Object.keys(processors)});
  const s={id:work.id,plan,time:0,events:[],phase:'intro',used:new Set(),answer:false,muted:false,
    boat:{id:'boat',x:86,y:416,vx:0,vy:0,angle:-.9,inside:false},lights:[false,false,false],energy:1,beacon:{...harbor,on:false},collisions:0,
    bag:[],grown:[],picker:{},wind:0,day:1,dial:5,peers:0,seat:-1,
    birds:Array.from({length:18},(_,i)=>({id:i,x:98+i%5*23,y:195+i%7*20,vx:15,vy:0,seen:-99,inside:false}))};
  const split=io.selection&&partition(plan,io.selection,['beacon/pose.transform']);
  const node=io.node??'device';
  s.locations=split?.locations;
  const active=split?split[node]:plan.order;
  const projections=node==='device'&&split?plan.order.filter(r=>split.imports.includes(r.id+'/'+r.key)):[];
  const factories=new Map(Object.entries(processors).map(([k,fn])=>[k,(row,inputs)=>{
    if(projections.includes(row))return ()=>s.beacon;
    const dep=name=>[...inputs.entries()].find(([key])=>key.endsWith('/'+name))[1];
    const run=fn(s,row.params,io,dep),address=row.id+'/'+k;
    return (...args)=>{const result=run(...args);s.used.add(address);return result;};
  }]));
  const instance=await mount({order:[...projections,...active]},factories);
  const index=new Map(active.map(r=>[r.key,r.id+'/'+r.key]));
  s.call=(k,...args)=>instance.live.get(index.get(k)??k)(...args);
  s.close=instance.close;
  if(s.id==='garden')s.grown=s.call('state.checkpoint');
  if(s.id==='rest')film(s,0);
  return s;
}
export function film(s,t){
  s.call('world.clock',t-s.time);
  s.call('media.timeline');
  const i=Math.min(10,Math.floor(s.time/4));
  s.call('event.story',i);s.call('camera.director',i);s.call('audio.captions',i);
  s.done=s.time>=duration;
}
export function craft(s){
  const id=s.call('sandbox.craft',s.bag);
  if(id<0)return '试试两种不同的材料。';
  if(s.grown.includes(id))return '已经种过了，换一种配方吧。';
  s.bag=[];s.grown.push(id);s.sprout=s.time;
  s.call('state.checkpoint',s.grown);
  return '开花了 · '+plants[id];
}
export function tick(s,dt,pointer,axis=[0,0],boost=false){
  if(s.done||s.id==='radio'||s.id==='rest')return;
  s.call('world.clock',dt);
  if(s.id==='sail'){
    const b=s.boat;
    const [dx,dy]=pointer?[(pointer.x-b.x)/25,(pointer.y-b.y)/25]:axis;
    s.call('action.move',dt,dx,dy,boost);
    buoys.forEach((p,i)=>{if(!s.lights[i]&&dist(b,p)<33)s.call('event.quest',i);});
    s.call('beacon/pose.transform',s.beacon,{...harbor,on:s.lights.every(Boolean)});
    if(s.call('region.trigger',b,harbor,b)&&s.beacon.on){s.done=true;s.call('event.story','delivered');}
  }
  if(s.id==='flock'){
    s.call('world.weather');s.call('world.daylight');
    for(const b of s.birds){
      if(b.landed)continue;
      const near=s.call('actor.perception',b,87),goal=s.call('actor.memory',b,pointer);
      let x=goal?(goal.x-b.x)*2.3:Math.cos(b.id+s.time*.7)*34;
      let y=goal?(goal.y-b.y)*2.3:Math.sin(b.id+s.time*.6)*25;
      for(const o of near){
        const d=dist(b,o);
        if(d<29){x+=(b.x-o.x)*2.1;y+=(b.y-o.y)*2.1;}
        else{x+=(o.vx-b.vx)*.02;y+=(o.vy-b.vy)*.02;}
      }
      const norm=Math.max(1,Math.hypot(x,y)/130);
      b.vx+=(x/norm-b.vx)*dt*3;b.vy+=(y/norm-b.vy)*dt*3;
      s.call('pose.transform',b,{x:clamp(b.x+dt*(b.vx+s.wind*.34),20,940),y:clamp(b.y+dt*(b.vy+s.wind*.36),60,500)});
      b.landed=s.call('region.trigger',b,target,b);
    }
    s.done=s.birds.every(b=>b.landed);
  }
}
