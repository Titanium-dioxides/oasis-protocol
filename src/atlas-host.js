import {discover,unpack,requireThat as check,digest} from './federation.js';
import {connectGraph} from '../sdk/engine.js';
import base from '../examples/portals.json' with {type:'json'};

// The station owns admission policy. Expiry is evaluated on use, even if ATLAS stops.
export function atlasHost(me,db,catalog,engines,key,now=Date.now,spatial){
  const graph=connectGraph(base,engines);
  const worlds=[
    ...Object.entries(graph.worlds).map(([id,w])=>({id,title:w.title,engine:w.engine,manageable:w.engine==='godot'})),
    {id:'skypier',title:'云汀站',engine:'three'},
    ...catalog.map(w=>({id:w.node,title:w.title,engine:'three'}))
  ];
  const edges=[
    ...graph.edges.map(({from,exit,label,world:to,entrance})=>({from,to,exit,label,entrance,kind:'portal'})),
    {from:'fogharbor',to:'skypier',label:'潮汐列车',kind:'story'},
    ...catalog.map(w=>({from:'skypier',to:w.node,label:w.label,kind:'story'}))
  ];
  db.exec(`CREATE TABLE IF NOT EXISTS atlas_actions(
    id TEXT PRIMARY KEY, world TEXT NOT NULL, revision INTEGER NOT NULL, action TEXT NOT NULL,
    at INTEGER NOT NULL, until_ms INTEGER NOT NULL, UNIQUE(world,revision))`);
  const last=db.prepare('SELECT revision, until_ms AS untilMs, id FROM atlas_actions WHERE world=? ORDER BY revision DESC LIMIT 1');
  const receipt=db.prepare('SELECT world,revision,action,at,until_ms AS untilMs,id FROM atlas_actions WHERE id=?');
  const write=db.prepare('INSERT INTO atlas_actions VALUES(?,?,?,?,?,?)');
  const policy=id=>{
    const row=last.get(id);
    return {revision:row?.revision??0,until:row?.untilMs>now()?row.untilMs:0};
  };
  const fingerprint=()=>digest([edges,me.peers.map(p=>[p.node,p.publicKey,p.release])]);
  async function snapshot(){
    const probes=new Map(await Promise.all(me.peers.map(async p=>{
      const start=performance.now();
      try{
        const info=await discover(p,AbortSignal.timeout(1800));
        const required=p.node==='voice'?'character.dialogue/1':
          worlds.find(w=>w.id===p.node)?.manageable?'admit':'arrive';
        check(info.services.includes(required),'NO_SERVICE');
        return [p.node,{online:true,ms:Math.round(performance.now()-start)}];
      }catch{return [p.node,{online:false,ms:null}];}
    })));
    return {at:now(),spatial:spatial?.(),fingerprint:fingerprint(),edges,voice:probes.get('voice')??{online:false},
      worlds:worlds.map(w=>({...w,...(w.id==='fogharbor'?{online:true,ms:null}:probes.get(w.id)??{online:false}),...policy(w.id)}))};
  }
  async function handle(envelope){
    check(key,'DISABLED');
    const q=unpack(envelope,key);
    check(q.kind==='atlas/1'&&q.to==='fogharbor'&&q.expires>now()&&q.expires<=now()+30000,'DENIED');
    if(q.op==='snapshot')return snapshot();
    if(q.op==='receipt')return receipt.get(q.id)??null;
    check(['pause','resume'].includes(q.op)&&worlds.some(w=>w.id===q.world&&w.manageable),'DENIED');
    const past=receipt.get(q.id);
    if(past){
      check(past.world===q.world&&past.action===q.op,'ACTION_CONFLICT');
      return past;
    }
    check(q.fingerprint===fingerprint(),'STALE_TOPOLOGY');
    if(q.op==='resume'){
      const target=me.peers.find(p=>p.node===q.world);
      const info=await discover(target,AbortSignal.timeout(1800));
      check(info.services.includes('admit'),'NO_SERVICE');
    }
    const current=policy(q.world);
    check(current.revision===q.revision&&Boolean(current.until)===(q.op==='resume')&&q.expires>now(),'STALE_ACTION');
    const at=now();
    write.run(q.id,q.world,current.revision+1,q.op,at,q.op==='pause'?at+900000:0);
    return receipt.get(q.id);
  }
  return {handle,policy};
}
