import {engineView,ENGINE_VIEW} from './engine-view.js';
import {randomBytes,randomInt} from 'node:crypto';
import {protocol,levels,layout,walk,doorway,span,offsets} from '../client/spatial.js';

const token=()=>randomBytes(16).toString('hex');
const seed=()=>randomInt(1,2**46);
const check=(ok,reason='SPATIAL_INPUT')=>{if(!ok)throw Error(reason);};
const at=(tiles,x,z)=>Math.abs(x)<=1&&Math.abs(z)<=1?tiles[4+x+z*3]:undefined;

export function spatialRuntime({now=Date.now,random=Math.random,rate=.3,ttl=30000,limit=160}={}){
  check(rate>=0&&rate<=1);
  const players=new Map(),publicRooms=new Map();
  let encounters=0,separations=0;
  for(const level of [1,2])publicRooms.set(level,{map:layout(level),members:new Set()});
  function place(p,level){
    const room=publicRooms.get(level);
    if(room)check(room.members.size<levels[level].capacity,'SPACE_FULL');
    split(p);
    p.room?.members.delete(p);
    p.frame=token();p.appearance=token().slice(0,10);
    p.x=0;p.z=level?9:0;
    p.yaw=0;p.at=now();p.axis=[0,0];p.eligible=false;
    if(!level){
      p.tiles=offsets.map(seed);
      p.tiles[4]-=p.tiles[4]%4; // A reachable green exit in the arrival area.
      p.room={map:layout(0,p.tiles[4]),members:new Set([p])};
      return;
    }
    p.tiles=undefined;p.room=room;
    const neighbours=[...room.members];
    for(let i=0;i<32;i++){
      const x=[0,1.18,-1.18,2.4,-2.4,3.6,-3.6,4.8][i%8],z=9-Math.floor(i/8)*1.1;
      if(neighbours.every(q=>Math.hypot(q.x-x,q.z-z)>.94)){p.x=x;p.z=z;break;}
    }
    room.members.add(p);
  }
  function split(p){
    if(!p.link)return;
    const {a,b,met}=p.link;
    // Windows are owned separately, so both keep all visible surfaces.
    a.link=b.link=null;
    if(met)separations++;
  }
  function drop(p){
    split(p);p.room.members.delete(p);players.delete(p.id);
    for(const q of players.values())q.met.delete(p.serial);
  }
  function relative(p){
    const {a,b,dx,dz}=p.link;
    const sign=p===a?1:-1;
    const q=p===a?b:a;
    return {q,dx:dx*sign,dz:dz*sign};
  }
  function neighbour(p){
    const {q,dx,dz}=relative(p);
    return {id:q.appearance,x:q.x+dx*span,z:q.z+dz*span,yaw:q.yaw};
  }
  function observe(p){
    const pair=p.link;
    if(!pair)return;
    const other=neighbour(p),distance=Math.hypot(p.x-other.x,p.z-other.z);
    if(distance>4*span)return split(p);
    if(distance>20){
      if(now()-(pair.lost??=now())>=90000)split(p);
      return;
    }
    delete pair.lost;
    if(!pair.met){
      pair.met=true;encounters++;
      pair.a.met.add(pair.b.serial);pair.b.met.add(pair.a.serial);
    }
  }
  function sweep(){
    for(const p of players.values()){
      if(now()-p.last>=ttl)drop(p);
      else if(p.link?.a===p)observe(p);
    }
  }
  function approach(p,x,z){
    // Attach two disjoint windows just beyond their visible edges. Only newly
    // explored tiles overlap. Nobody is teleported, rotated or shown a new room.
    const options=[...players.values()].filter(q=>q!==p&&q.eligible&&!q.link&&
      now()-q.last<3500&&!p.met.has(q.serial)&&!q.met.has(p.serial));
    if(options.length&&random()<rate){
      const q=options[Math.floor(random()*options.length)];
      p.link=q.link={a:p,b:q,dx:x*3,dz:z*3,met:false,lost:now()};
    }
    p.eligible=true;
  }
  function scroll(p){
    const sx=Math.floor((p.x+span/2)/span),sz=Math.floor((p.z+span/2)/span);
    if(!sx&&!sz)return;
    const old=p.tiles;
    const peer=p.link&&relative(p);
    p.tiles=offsets.map(({x,z})=>{
      const i=x+sx,j=z+sz;
      return at(old,i,j)??(peer&&at(peer.q.tiles,i-peer.dx,j-peer.dz))??seed();
    });
    p.x-=sx*span;p.z-=sz*span;
    p.room.map=layout(0,p.tiles[4]);
    if(p.link){
      const sign=p.link.a===p?1:-1;
      p.link.dx-=sx*sign;p.link.dz-=sz*sign;
    }else approach(p,sx,sx?0:sz);
  }
  function handle(input){
    check(input?.sdk===undefined||input.sdk===ENGINE_VIEW,'ENGINE_VERSION');
    const snapshot=dispatch(input);
    return input.sdk&&!snapshot.left?engineView(snapshot,input.known):snapshot;
  }
  function dispatch(input){
    check(input?.version===protocol);
    const t=now();
    if(input.op==='enter'){
      sweep();
      check(players.size<limit,'SPACE_FULL');
      check(input.level===0||input.level===1);
      const p={id:token(),serial:token(),last:t,seq:0,met:new Set()};
      place(p,input.level);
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
    p.axis=[x,z];p.at=t;p.yaw=yaw;
    if(p.tiles){scroll(p);observe(p);}
    if(op==='assist')place(p,p.room.map.level===1?0:1);
    if(op==='use'){
      const d=doorway(p.room.map,p);
      check(d&&d.id===input.door,'TOO_FAR');
      if(d.id==='studio')return {...view(p),href:'/creator/'};
      const level=levels.findIndex(l=>l.id===d.id);
      check(level>=0);place(p,level);
    }
    return view(p);
  }
  function view(p){
    const {room}=p;
    const pose=q=>({x:q.x,z:q.z,yaw:q.yaw});
    let peers=[];
    if(p.tiles){
      if(p.link?.met){
        const other=neighbour(p);
        if(Math.hypot(p.x-other.x,p.z-other.z)<22)peers.push(other);
      }
    }else peers=[...room.members].filter(q=>p!==q).map(q=>({id:q.appearance,...pose(q)}));
    return {version:protocol,seq:p.seq,frame:p.frame,level:room.map.level,
      seed:p.tiles?.[4]??0,tiles:p.tiles,self:pose(p),peers};
  }
  function stats(){
    sweep();
    const active=[...players.values()];
    const counts=levels.map((_,i)=>active.filter(p=>p.room.map.level===i).length);
    const shared=active.filter(p=>p.link?.met&&p.link.a===p).length;
    const rooms=new Set(active.map(p=>p.room)).size-shared;
    return {counts,active:players.size,rooms,shared,encounters,separations};
  }
  return {handle,sweep,stats};
}
