import { randomUUID } from 'node:crypto';
import { call, digest, unpack, requireThat as check, validRun } from './federation.js';
import { allows,connectGraph } from '../sdk/engine.js';
import graph from '../examples/portals.json' with {type:'json'};

export function validateGraph({worlds,edges}){
  const ids=new Set();
  for(const {from,exit,world,entrance} of edges){
    const key=from+'/'+exit;
    check(Object.hasOwn(worlds,from)&&Object.hasOwn(worlds,world)&&
      Object.hasOwn(worlds[world].entrances,entrance)&&/^[a-z][a-z0-9_-]*$/.test(exit)&&!ids.has(key),'BAD_PORTAL');
    ids.add(key);
  }
}
validateGraph(graph);
const revision=digest(graph);
const doors=(graph,world)=>graph.edges.filter(e=>e.from===world).map(e=>{
  const dest=graph.worlds[e.world];
  return {...e,engine:dest.engine,title:dest.title,anchor:dest.entrances[e.entrance],client:dest.client,localProject:dest.localProject,release:dest.release};
});

// A stateless world accepts only the configured entrance. The signed grant has no
// side effects. The coordinator is the sole writer of the visit and receipt.
export function admit(keys,{from,exit,world,entrance,transfer,revision:rev}){
  check(rev===revision&&world==='tidehall'&&graph.edges.some(e=>e.from===from&&e.exit===exit&&
    e.world===world&&e.entrance===entrance),'ENTRY_DENIED');
  return keys.pack({kind:'admission',transfer,world,entrance,revision});
}

export function engineAdmission(keys,manifest,release,request){
  const {world,entrance,transfer,revision}=request;
  check(request.release===release&&allows(manifest,request),'ENTRY_DENIED');
  return keys.pack({kind:'admission',transfer,world,entrance,revision,release});
}

export function portalHost(me,db,player,now=Date.now,engines=[],policy=()=>({revision:0,until:0})){
  const routes=connectGraph(graph,engines);
  validateGraph(routes);
  const revision=digest(routes);
  const engineWorlds=Object.entries(routes.worlds).filter(([,v])=>v.engine==='godot')
    .map(([node,v])=>({node,title:v.title,version:v.version,author:v.author,labels:Object.values(v.entrances),remote:!!v.client&&!v.localProject}));

  db.exec(`CREATE TABLE IF NOT EXISTS portal_visits (
    run TEXT NOT NULL, visit INTEGER NOT NULL, transfer TEXT NOT NULL UNIQUE,
    value TEXT NOT NULL, PRIMARY KEY(run,visit))`);
  const latest=db.prepare('SELECT value FROM portal_visits WHERE run=? ORDER BY visit DESC LIMIT 1');
  const existing=db.prepare('SELECT value FROM portal_visits WHERE run=? AND transfer=?');
  const insert=db.prepare('INSERT INTO portal_visits VALUES (?,?,?,?)');
  const history=db.prepare('SELECT value FROM portal_visits WHERE run=? AND visit>? ORDER BY visit LIMIT 50');
  const locks=new Map();
  const cursor=run=>JSON.parse(latest.get(run)?.value??'null')??{visit:0,world:'fogharbor',entrance:'platform'};
  async function state(run,c){
    const scene=routes.worlds[c.world];
    const d=c.world!=='fogharbor'?{world:c.world,render:'godot',title:scene?.title??c.title,
      client:scene?.client,localProject:scene?.localProject,release:scene?.release,removed:!scene,
      facts:{},at:'visit@'+c.visit,pending:false}:
      await player({run,op:'view'});
    const entrance=d.world===c.world?c.entrance:null;
    const portals=d.removed?[{from:c.world,exit:'rescue',world:'fogharbor',entrance:'dock',label:'返回雾港',anchor:'东码头',engine:'three',title:'雾港站'}]:
      d.pending?[]:doors(routes,d.world).filter(edge=>!policy(edge.world).until);
    return {...d,engineWorlds,visit:c.visit,entrance,anchor:routes.worlds[d.world]?.entrances[entrance]??null,portals};
  }
  async function perform(input){
    const {run,op,phase}=input;
    const c=cursor(run);
    if(op==='view')return state(run,c);
    if(op==='history'){
      const after=input.after??0;
      check(Number.isSafeInteger(after)&&after>=0,'BAD_CURSOR');
      return history.all(run,after).map(row=>JSON.parse(row.value));
    }
    if(op!=='portal'){
      if(['talk','travel','choose'].includes(op)){
        check(c.world==='fogharbor','WRONG_WORLD');
        check(input.visit===undefined||input.visit===c.visit,'STALE_VISIT');
      }
      return player(input);
    }
    check(phase==='prepare'||phase==='commit','BAD_PHASE');
    const commit=phase==='commit';
    const p=commit?unpack(input.offer,me.keys.publicKey):input;
    if(commit){
      check(p.kind==='portal'&&p.subject===digest(run),'BAD_OFFER');
      const past=existing.get(run,p.transfer);
      if(past)return JSON.parse(past.value);
      check(p.expires>now()&&p.revision===revision,'EXPIRED_OFFER');
    }
    const d=await state(run,c);
    check(p.visit===c.visit&&p.at===d.at&&p.from===d.world,'STALE_VISIT');
    const edge=d.portals.find(e=>e.exit===p.exit);
    check(edge,'NO_EXIT');
    const peer=me.peers.find(v=>v.node===edge.world);
    if(!commit){
      if(edge.engine==='godot'){
        check(Array.isArray(input.capabilities)&&input.capabilities.includes('webgl2')&&input.capabilities.includes('wasm'),'NO_CLIENT');
        check(peer,'NO_PEER');
      }
      const transfer=randomUUID(),expires=now()+180000;
      const offer=me.keys.pack({kind:'portal',subject:digest(run),transfer,expires,revision,
        visit:c.visit,at:d.at,gateRevision:policy(edge.world).revision,...edge});
      return {offer,transfer,expires,target:edge};
    }
    check(p.world===edge.world&&p.entrance===edge.entrance,'BAD_OFFER');
    let grant;
    if(edge.engine==='godot'){
      grant=await call(me,peer,'admit',{...edge,transfer:p.transfer,revision:edge.release?revision:digest(graph)});
      const ack=unpack(grant,peer.publicKey);
      check(ack.kind==='admission'&&ack.transfer===p.transfer&&ack.world===p.world&&
        ack.entrance===p.entrance&&ack.revision===(edge.release?revision:digest(graph))&&ack.release===edge.release,'ENTRY_DENIED');
    }
    // A scheduled event may have advanced the station while the RPC was in flight.
    const live=await state(run,c);
    check(live.at===p.at&&live.world===p.from&&p.expires>now(),'STALE_VISIT');
    const gate=policy(edge.world);
    check(!gate.until&&gate.revision===(p.gateRevision??0),'STALE_OFFER');
    const record={visit:c.visit+1,transfer:p.transfer,...edge,at:p.at,time:now(),grant};
    const receipt={...record,proof:me.keys.pack({kind:'visit',...record})};
    insert.run(run,receipt.visit,p.transfer,JSON.stringify(receipt));
    return receipt;
  }
  return async input=>{
    validRun(input.run);
    const run=input.run;
    if(['discover','art','history','export'].includes(input.op))return perform(input);
    const pending=(locks.get(run)??Promise.resolve()).then(()=>perform(input));
    const done=pending.then(()=>{},()=>{});
    locks.set(run,done);
    try{return await pending;}finally{if(locks.get(run)===done)locks.delete(run);}
  };
}
