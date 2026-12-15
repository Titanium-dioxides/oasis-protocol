import {randomBytes,randomInt} from 'node:crypto';
import {protocol,levels,layout,walk,doorway} from '../client/spatial.js';

const token=()=>randomBytes(16).toString('hex');
const check=(ok,reason='SPATIAL_INPUT')=>{if(!ok)throw Error(reason);};
export function spatialRuntime({now=Date.now,random=Math.random,rate=.3,ttl=30000,follow=12000,limit=160}={}){
  check(rate>=0&&rate<=1);
  const players=new Map(),publicRooms=new Map();
  let encounters=0,separations=0;
  function create(level,previous){
    const seed=level?0:randomInt(1,4294967296);
    return {seed,map:layout(level,seed,!!previous),previous,members:new Set(),eligible:false};
  }
  for(const level of [1,2])publicRooms.set(level,create(level));
  function place(p,room,side=0){
    check(room.members.has(p)||room.members.size<levels[room.map.level].capacity,'SPACE_FULL');
    p.room?.members.delete(p);
    room.members.add(p);
    p.room=room;
    p.frame=token();
    p.appearance=token().slice(0,10);
    p.x=side*6;p.z=side?8.6:room.map.level?9:7.8;
    if(room.map.level){
      const neighbours=[...room.members].filter(q=>q!==p);
      for(let i=0;i<32;i++){
        const x=[0,1.18,-1.18,2.4,-2.4,3.6,-3.6,4.8][i%8],z=9-Math.floor(i/8)*1.1;
        if(neighbours.every(q=>Math.hypot(q.x-x,q.z-z)>.94)){p.x=x;p.z=z;break;}
      }
    }
    p.yaw=side*1.42;p.at=now();p.axis=[0,0];
  }
  function split(p){
    if(!p.link)return;
    const {a,b}=p.link;
    if(a.room===b.room){
      // Preserve the visible layout while severing all links to the old instance.
      const old=b.room;
      old.members.delete(b);
      b.room={...old,members:new Set([b]),previous:null,eligible:false};
      b.frame=token();
    }
    a.link=b.link=null;
    separations++;
  }
  function drop(p){
    split(p);p.room.members.delete(p);players.delete(p.id);
    for(const q of players.values())q.met.delete(p.serial);
  }
  function sweep(){
    const t=now();
    for(const p of players.values()){
      if(t-p.last>=ttl)drop(p);
      else if(p.link?.expires<=t)split(p);
      else if(p.link?.a===p&&!p.link.destination){
        const pair=p.link,q=pair.b;
        const far=Math.hypot(p.x-q.x,p.z-q.z)>9;
        const hidden=far&&p.room.map.blocks.some(o=>{
          // Segment vs. rectangle in local XZ.
          let lo=0,hi=1;
          for(const [k,size] of [['x',o.w],['z',o.d]]){
            const delta=q[k]-p[k],c=o[k]-p[k];
            if(Math.abs(delta)<1e-6){if(Math.abs(c)>size/2)return false;continue;}
            const a=(c-size/2)/delta,b=(c+size/2)/delta;
            lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
          }
          return lo<=hi;
        });
        if(!hidden)delete pair.lost;
        else if(t-(pair.lost??=t)>=90000)split(p);
      }
    }
  }
  function ahead(p){
    const old=p.room;
    if(p.link?.destination===old)split(p);
    if(p.link){
      const pair=p.link;
      if(pair.destination){
        place(p,pair.destination,1);
        delete pair.destination;delete pair.expires;
      }else{
        pair.destination=create(0);pair.expires=now()+follow;
        place(p,pair.destination,-1);
      }
      return;
    }
    // Each blind doorway is one trial. Idle clients and the arrival area are excluded.
    const options=[...players.values()].filter(q=>q!==p&&q.room.eligible&&!q.link&&now()-q.last<3500&&
      !p.met.has(q.serial)&&!q.met.has(p.serial)&&q.z<5.5&&Math.hypot(q.x-6,q.z-8.6)>6);
    if(options.length&&random()<rate){
      const q=options[Math.floor(random()*options.length)];
      q.room.eligible=false;q.room.previous=null;
      q.room.map=layout(0,q.room.seed,false);
      q.frame=token();
      place(p,q.room,1);
      p.link=q.link={a:p,b:q};
      p.met.add(q.serial);q.met.add(p.serial);encounters++;
    }else{
      const next=create(0,old.seed);
      next.eligible=true;
      place(p,next);
    }
  }
  function transfer(p,id){
    if(id==='next')return ahead(p);
    if(id==='back'){
      check(p.room.previous&&!p.link,'NO_RETURN');
      const prior=create(0);
      prior.seed=p.room.previous;prior.map=layout(0,prior.seed);
      place(p,prior);return;
    }
    if(id==='studio')return '/creator/';
    const level=levels.findIndex(l=>l.id===id);
    check(level>=0);
    place(p,level?publicRooms.get(level):create(0));split(p);
  }
  function handle(input){
    if(input?.op==='enter'||input?.op==='use')sweep();
    check(input?.version===protocol);
    const t=now();
    if(input.op==='enter'){
      check(players.size<limit,'SPACE_FULL');
      check(input.level===0||input.level===1);
      const p={id:token(),serial:token(),last:t,seq:0,met:new Set()};
      place(p,input.level?publicRooms.get(1):create(0));
      players.set(p.id,p);
      return {session:p.id,...view(p)};
    }
    const p=players.get(input.session);
    if(p&&t-p.last>=ttl)drop(p);
    check(p&&players.has(p.id),'SPACE_EXPIRED');
    if(input.op==='leave'){drop(p);return {left:true};}
    const {op,seq,x,z,yaw,frame}=input;
    check(['step','use','assist'].includes(op)&&Number.isSafeInteger(seq)&&seq>0);
    check([x,z,yaw].every(Number.isFinite)&&Math.abs(x)<=1&&Math.abs(z)<=1&&Math.abs(yaw)<=Math.PI+.001);
    if(seq<=p.seq||frame!==p.frame)return view(p);
    p.seq=seq;p.last=t;
    walk(p.room.map,p,...p.axis,(t-p.at)/1000);
    p.axis=[x,z];
    p.at=t;p.yaw=yaw;
    if(op==='assist')transfer(p,p.room.map.level===1?'empty':'concourse');
    if(op==='use'){
      const d=doorway(p.room.map,p);
      check(d&&d.id===input.door,'TOO_FAR');
      const href=transfer(p,d.id);
      if(href)return {...view(p),href};
    }
    return view(p);
  }
  function view(p){
    const {room}=p;
    const pose=q=>({x:q.x,z:q.z,yaw:q.yaw});
    return {version:protocol,seq:p.seq,frame:p.frame,level:room.map.level,seed:room.seed,
      previous:!!room.previous,self:pose(p),peers:[...room.members].filter(q=>p!==q).map(q=>({id:q.appearance,...pose(q)}))};
  }
  function stats(){
    sweep();
    const counts=levels.map((_,i)=>[...players.values()].filter(p=>p.room.map.level===i).length);
    const rooms=new Set([...players.values()].map(p=>p.room));
    return {counts,active:players.size,rooms:rooms.size,shared:[...rooms].filter(r=>!r.map.level&&r.members.size===2).length,encounters,separations};
  }
  return {handle,sweep,stats};
}
