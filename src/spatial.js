import {profile,validate} from '../sdk/settings.js';
import {spatialLevel} from '../sdk/components.js';
import {engineView,ENGINE_VIEW} from './engine-view.js';
import {randomBytes,randomInt} from 'node:crypto';
import {protocol,levels,layout,walk,doorway,span,offsets} from '../client/spatial.js';

const token=()=>randomBytes(16).toString('hex');
const seed=()=>randomInt(1,2**46);
const check=(ok,reason='SPATIAL_INPUT')=>{if(!ok)throw Error(reason);};
const at=(tiles,x,z)=>Math.abs(x)<=1&&Math.abs(z)<=1?tiles[4+x+z*3]:undefined;

export function spatialRuntime({now=Date.now,random=Math.random,rate=.3,ttl=30000,limit=160,series,authority,onDrop}={}){
  check(rate>=0&&rate<=1);
  const catalog=(series?.levels??levels).map(spec=>spec.composition?spatialLevel(spec):spec),generate=series?.layout??layout;
  const motor=series?.motor;
  const profiles=catalog.map(spec=>validate(spec.settings??profile('oasis/'+spec.id,
    ['action.move','action.look','action.activate','camera.fov'])));
  const actions=profiles.map(p=>new Set(p.capabilities.filter(c=>c.startsWith('action.')).map(c=>c.slice(7))));
  const allows=(level,name)=>actions[level].has(name);
  const pose=q=>({x:q.x,z:q.z,yaw:q.yaw,...(q.room.map.dive?{depth:q.depth}:{}),
    ...(q.native?{motion:q.native}:q.body?{motion:motor.pose(q.body)}:{})});
  const players=new Map(),publicRooms=new Map();
  let encounters=0,separations=0;
  catalog.forEach((spec,level)=>{
    if(spec.model==='finite')publicRooms.set(level,{map:generate(level),members:new Set(),story:series?.createRoom?.(level)});
  });
  function place(p,level){
    const room=publicRooms.get(level);
    if(room)check(room.members.size<catalog[level].capacity,'SPACE_FULL');
    const spec=catalog[level];
    let spawn=null;
    if(room){
      const neighbours=[...room.members];
      for(let i=0;i<32;i++){
        const x=[0,1.18,-1.18,2.4,-2.4,3.6,-3.6,4.8][i%8],z=(spec.spawn??9)-Math.floor(i/8)*1.1;
        if(series?.canSpawn&&!series.canSpawn(room.map,{x,z}))continue;
        if(neighbours.every(q=>Math.hypot(q.x-x,q.z-z)>.94)){spawn={x,z};break;}
      }
      if(series?.canSpawn)check(spawn,'NO_SAFE_SPAWN');
    }
    split(p);
    p.room?.members.delete(p);
    if(p.native)authority.remove(p.frame);
    p.native=null;p.terrain=null;
    p.frame=token();p.appearance=token().slice(0,10);
    p.x=0;p.z=spec.spawn??(level?9:0);p.depth=0;p.body=null;
    p.yaw=0;p.at=now();p.axis=[0,0];p.eligible=false;
    if(!room){
      p.tiles=offsets.map(seed);
      p.tiles[4]-=p.tiles[4]%4; // A reachable green exit in the arrival area.
      if(spec.tileKey)p.tiles=offsets.map(({x,z})=>spec.tileKey(p.tiles[4],x,z));
      p.room={map:generate(level,p.tiles[4]),members:new Set([p])};
      return;
    }
    p.tiles=undefined;p.room=room;
    if(spawn)Object.assign(p,spawn);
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
    if(p.native||p.pending)authority.remove(p.frame);
    onDrop?.(p.id);split(p);p.room.members.delete(p);players.delete(p.id);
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
    return {id:q.appearance,...pose(q),x:q.x+dx*span,z:q.z+dz*span};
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
    const level=p.room.map.level;
    if(catalog[level].solo||catalog[level].tileKey)return;
    const options=[...players.values()].filter(q=>q!==p&&q.room.map.level===level&&q.eligible&&!q.link&&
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
    const old=p.tiles,level=p.room.map.level,stable=catalog[level].tileKey;
    const peer=p.link&&relative(p);
    p.tiles=offsets.map(({x,z})=>{
      const i=x+sx,j=z+sz;
      if(stable)return stable(old[4],i,j);
      return at(old,i,j)??(peer&&at(peer.q.tiles,i-peer.dx,j-peer.dz))??seed();
    });
    p.x-=sx*span;p.z-=sz*span;
    p.room.map=generate(level,p.tiles[4]);
    if(p.link){
      const sign=p.link.a===p?1:-1;
      p.link.dx-=sx*sign;p.link.dz-=sz*sign;
    }else approach(p,sx,sx?0:sz);
  }
  function handle(input){
    check(input?.sdk===undefined||input.sdk===ENGINE_VIEW,'ENGINE_VERSION');
    function project(snapshot){
      if(!input.sdk||snapshot.left)return snapshot;
      return engineView(snapshot,input.known,generate,profiles[snapshot.level]);
    }
    const result=dispatch(input);
    return result instanceof Promise?result.then(project):project(result);
  }
  function dispatch(input){
    check(input?.version===protocol);
    const t=now();
    if(input.op==='enter'){
      sweep();
      check(players.size<limit,'SPACE_FULL');
      check(series?Number.isInteger(input.level)&&catalog[input.level]?.entry:input.level===0||input.level===1);
      const p={id:token(),serial:token(),last:t,seq:0,met:new Set()};
      place(p,input.level);
      players.set(p.id,p);
      return {session:p.id,...view(p)};
    }
    const p=players.get(input.session);
    if(p&&t-p.last>=ttl)drop(p);
    check(p&&players.has(p.id),'SPACE_EXPIRED');
    if(input.op==='leave'){drop(p);return {left:true};}
    check(!p.pending,'SPACE_BUSY');
    const {op,seq,yaw,frame}=input;
    let {x,z}=input;
    check(['step','use','assist'].includes(op)&&Number.isSafeInteger(seq)&&seq>0);
    check([x,z,yaw].every(Number.isFinite)&&Math.abs(x)<=1&&Math.abs(z)<=1&&Math.abs(yaw)<=Math.PI+.001);
    if(seq<=p.seq||frame!==p.frame)return view(p);
    const level=p.room.map.level;
    if(!allows(level,'move'))x=z=0;
    if(op==='use')check(allows(level,'activate'));
    if(op==='assist'&&series)throw Error('SPATIAL_INPUT');
    const dt=(t-p.at)/1000;
    if(authority){
      const map=p.room.map,cmd=input.motion;
      const action={x,z,yaw,pitch:Number.isFinite(cmd?.pitch)?cmd.pitch:0,
        stop:cmd?.stop===true,dive:allows(level,'dive')&&(input.dive??p.depth>0)===true};
      for(const key of ['sprint','crouch','jump'])action[key]=allows(level,key)&&cmd?.[key]===true;
      p.pending=true;
      return Promise.resolve().then(()=>{
        check(players.get(p.id)===p,'SPACE_EXPIRED');
        return authority.step({frame,dt,input:action,x:p.x,z:p.z,
          map:p.terrain===map?undefined:map,capabilities:profiles[level].capabilities});
      }).then(result=>{
        check(players.get(p.id)===p,'SPACE_EXPIRED');
        const {x:nextX,z:nextZ,depth,...motion}=result;
        check([nextX,nextZ,depth,motion.y,motion.speed].every(Number.isFinite),'INVALID_AUTHORITY');
        p.terrain=map;p.native=motion;p.x=nextX;p.z=nextZ;p.depth=depth;
        return finish(p,input,x,z,t);
      }).finally(()=>{p.pending=false;});
    }
    if(p.body)motor.simulate(p.body,p,p.room.map,dt,walk);
    else walk(p.room.map,p,...p.axis,dt);
    if(motor&&(input.motion||p.body)){
      p.body??=motor.create();
      const cmd=input.motion;
      motor.drive(p.body,p.room.map,x,z,yaw,{pitch:cmd?.pitch,stop:cmd?.stop,
        crouch:allows(level,'crouch')&&cmd?.crouch===true,
        sprint:allows(level,'sprint')&&cmd?.sprint===true,
        jump:allows(level,'jump')&&cmd?.jump===true});
    }
    if(allows(level,'dive')&&p.room.map.dive&&typeof input.dive==='boolean')p.depth=input.dive?p.room.map.dive:0;
    return finish(p,input,x,z,t);
  }
  function finish(p,input,x,z,t){
    const {seq,op,yaw}=input;
    p.seq=seq;p.last=t;
    p.axis=[x,z];p.at=t;p.yaw=yaw;
    if(p.tiles){scroll(p);observe(p);}

    if(op==='assist')place(p,p.room.map.level===1?0:1);
    if(op==='use'){
      const d=doorway(p.room.map,p)??p.room.story?.focus(p);
      check(d&&d.id===input.door,'TOO_FAR');
      if(p.room.story?.interact(d.id))return view(p);
      check(!d.depth||d.depth===p.depth,'DIVE_REQUIRED');
      if(d.id==='studio')return {...view(p),href:'/creator/'};
      const level=catalog.findIndex(l=>l.id===d.id);
      check(level>=0);place(p,level);
    }
    return view(p);
  }
  function view(p){
    const {room}=p;

    let peers=[];
    if(p.tiles){
      if(p.link?.met){
        const other=neighbour(p);
        if(Math.hypot(p.x-other.x,p.z-other.z)<22)peers.push(other);
      }
    }else peers=[...room.members].filter(q=>p!==q).map(q=>({id:q.appearance,...pose(q)}));
    const extension=room.story?{native:room.story.state(),focus:room.story.focus(p)}:{};
    return {version:protocol,seq:p.seq,frame:p.frame,level:room.map.level,...extension,
      seed:p.tiles?.[4]??0,tiles:p.tiles,self:pose(p),peers};
  }
  function stats(){
    sweep();
    const active=[...players.values()];
    const counts=catalog.map((_,i)=>active.filter(p=>p.room.map.level===i).length);
    const shared=active.filter(p=>p.link?.met&&p.link.a===p).length;
    const rooms=new Set(active.map(p=>p.room)).size-shared;
    return {runtime:authority?.stats()??{backend:'javascript'},counts,active:players.size,rooms,shared,encounters,separations};
  }
  return {handle,sweep,stats};
}
