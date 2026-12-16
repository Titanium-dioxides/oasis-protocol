import {spatialRuntime} from './spatial.js';
import {atlasHost} from './atlas-host.js';
import { admit, engineAdmission, portalHost } from './portals.js';
import { godotAsset } from './runtime.js';
import http from 'node:http';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Station, authorize, call, identity, head, requireThat, discover, validRun } from './federation.js';
import { loadWorld } from './world.js';
import { infer } from './model.js';
import {scriptedLine} from '../sdk/story.js';
import {compile} from '../sdk/components.js';
import {aiDialogue,dialogueMemory,npcContext} from './npc-dialogue.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const staticFiles={
  '/':['client/genesis.html','text/html'],
  '/journey':['client/index.html','text/html'],
  '/genesis.js':['client/genesis.js','text/javascript'],
  '/architecture.js':['client/architecture.js','text/javascript'],
  '/spatial.js':['client/spatial.js','text/javascript'],
  '/genesis.css':['client/genesis.css','text/css'],
  '/movement.js':['client/movement.js','text/javascript'],
  '/scene.js':['client/scene.js','text/javascript'],
  '/app.js':['client/app.js','text/javascript'],
  '/style.css':['client/style.css','text/css'],
  '/three.module.min.js':['node_modules/three/build/three.module.min.js','text/javascript'],
  '/three.core.min.js':['node_modules/three/build/three.core.min.js','text/javascript']
};
const readJson=file=>JSON.parse(readFileSync(file,'utf8'));
async function body(req) {
  let size=0;
  const chunks=[];
  for await(const chunk of req) {
    size+=chunk.length;
    requireThat(size<=65536,'BODY_LIMIT');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

export async function startNode({node,dir,port=0,adapter,template,clock,peers=[],policy,
  presentation,performances,adapters,routes,relay=false,catalog=[],art={},release,advertise,engines=[],engineManifest,projectFile,parentOrigin,atlasKey}) {
  requireThat(/^[a-z][a-z0-9_-]{0,63}$/.test(node),'NODE');
  mkdirSync(dir,{recursive:true});
  const keyFile=join(dir,node+'.pem');
  const known=existsSync(keyFile);
  const keys=identity(known?readFileSync(keyFile):undefined);
  if(!known)writeFileSync(keyFile,keys.pem(),{mode:0o600,flag:'wx'});
  const model=node==='voice';
  const hall=node==='tidehall'||!!engineManifest;
  const origins=engines.filter(e=>e.peer).map(e=>e.peer.url).join(' ');
  const localProject=engines.find(e=>e.pck)?.pck;
  const seed=model||hall?null:template??readJson(join(root,'examples',node+'-v1.json'));
  requireThat(model||hall||seed.world===node,'NODE_WORLD');
  const station=model||hall?null:new Station(join(dir,node+'.sqlite'),seed,clock,policy);
  const plan=presentation?.composition?compile(presentation.composition):null;
  const services=hall?['admit']:model?['character.dialogue/1']:['view','arrive',...(!plan||plan.player.has('action.talk')?['talk']:[]),'export'];
  if(!model && node!=='fogharbor' && (relay || presentation)) services.push('journey');
  const me={node,keys,peers};
  const byName=id=>me.peers.find(p=>p.node===id);
  const descriptor=()=>({node,url:me.url,publicKey:keys.publicKey,release});
  let busy=0;
  const memory=dialogueMemory();
  async function handle(op,input,from){
    if(hall){
      requireThat(op==='admit'&&from==='fogharbor','DENIED');
      return engineManifest?engineAdmission(keys,engineManifest,release,input):admit(keys,input);
    }
    if(model) {
      requireThat(op==='character.dialogue/1' && busy<4 && typeof input.utterance==='string' &&
        input.utterance.length<=256,'MODEL_BUSY');
      busy++;
      try{
        const part=performances?.[from];
        const endpoint=adapters?.[from]??adapter;
        const mode=part?.npcs?.find(n=>n.ref===input.character)?.mode;
        if(mode==='ai')return await aiDialogue(input,from,endpoint,AbortSignal.timeout(8000));
        if(part && (!endpoint||mode==='scripted')){
          const phase=input.facts.phase;
          const line=scriptedLine(part,phase,input.character,input.utterance);
          return {line,emotion:'quiet'};
        }
        return await infer(input,endpoint,AbortSignal.timeout(3000));
      }
      finally{busy--;}
    }
    if(op==='arrive')return station.arrive(from,input);
    if(op==='journey'){
      requireThat(station.snapshot(input.run).arrival?.from===from,'NOT_ADMITTED');
      return player(input);
    }
    const {run}=input;
    validRun(run);
    const {pkg,timer:pendingTimer}=station.snapshot(run);
    const current=head(pkg);
    if(op==='view'){
      const result={...current,events:pkg.branches.find(b=>b.id==='main').events};
      if(presentation){
        const {title,subtitle,role,screens,labels,notes}=presentation;
        const screen=screens[current.facts.phase];
        result.scene={title,subtitle,role,name:pkg.entries.find(e=>e.kind==='character'&&e.id!=='traveler')?.name,
          line:screen.line,status:screen.status,choices:screen.actions.map(action=>({action,label:labels[action],hz:notes?.[action]}))};
        if(presentation.npcs){
          const cast=presentation.npcs.map(({ref,role,mode})=>({ref,role,mode,
            name:pkg.entries.find(c=>c.id+'@'+c.version===ref).name}));
          const npcs=cast.filter(n=>!plan||plan.canTalk(n.ref));
          const active=npcs.find(c=>c.ref===screen.speaker);
          Object.assign(result.scene,{npcs,speaker:active?.ref??'',name:active?.name??'旁白',role:active?.role??'场景描述',composition:presentation.composition});
          if(screen.auto){
            const action=screen.auto.action,actor=cast.find(c=>c.ref.split('@')[0]===pkg.rules.actions[action].actor);
            result.scene.timer={label:labels[action],due:pendingTimer?.due,actor};
          }
        }
      }
      return result;
    }
    if(op==='export') {
      const f=current.facts;
      const shot=presentation?presentation.screens[f.phase].shot:current.world==='skypier'?
        (f.beacon==='amber'?'旅人举起盖好印章的车票，灯塔映在票面。':'旅人握着车票，等待灯塔亮起。'):
        !f.present?'列车已经离开，阿澄握着铜钥匙望向海面。':
        f.choice==='kept'?'旅人听见钥匙里传来的潮声，信号灯依然熄灭。':
        f.signal==='blue'?'蓝灯亮着，阿澄握着钥匙站在售票窗前。':'旅人站在熄灭的信号灯下。';
      const film={id:'continuation',by:pkg.editors[0],at:current.at,status:'draft',shot};
      const withFilm={...pkg,films:[...pkg.films.filter(f=>f.id!==film.id),film]};
      return {pkg,film:loadWorld(withFilm).exportFilm(film.id),labels:presentation?.labels};
    }
    if(op==='talk'){
      requireThat(!plan||plan.player.has('action.talk'),'DIALOGUE_DISABLED');
      requireThat(pkg.usage.allowed.includes('local-dialogue') && typeof input.text==='string' &&
        input.text.trim().length>0 && input.text.length<=256,'BAD_DIALOGUE');
      const guide=pkg.entries.find(e=>e.kind==='character'&&e.id!=='traveler');
      const character=input.character??(presentation?.screens[current.facts.phase]?.speaker||
        presentation?.npcs?.find(n=>n.mode!=='silent')?.ref||guide.id+'@'+guide.version);
      requireThat(!plan||plan.canTalk(character),'UNKNOWN_NPC');
      requireThat(presentation?.npcs?presentation.npcs.some(n=>n.ref===character):
        character===guide.id+'@'+guide.version,'UNKNOWN_NPC');
      const person=presentation?.npcs?.find(n=>n.ref===character);
      const ai=person?.mode==='ai',key=run+'/'+current.at+'/'+character;
      const reply=await loadWorld(pkg).dialogue({at:current.at,capability:pkg.capabilities[0].id,
        character,utterance:input.text},
        (data,signal)=>{
          if(ai){
            const name=pkg.entries.find(c=>c.id+'@'+c.version===character).name;
            data.context=npcContext(presentation,person,name,data.facts.phase,memory.read(key));
          }
          return call(me,byName('voice'),'character.dialogue/1',data,signal);
        });
      if(reply.fallback&&presentation?.npcs)reply.output.line=scriptedLine(presentation,current.facts.phase,character,input.text);
      if(ai&&!reply.fallback)memory.remember(key,input.text,reply.output.line);
      return {...reply,at:current.at,model:reply.fallback?'fallback':ai?'ai':'voice'};
    }
    throw new Error('OPERATION');
  }

  async function player(input) {
    const {op,run,at}=input;
    validRun(run);
    const {ticket,receipt,arrival}=station.snapshot(run);
    const target=input.world??'fogharbor';
    const localExport=op==='export' && (input.source===true || input.stop===node);
    if(relay && receipt && op!=='art' && op!=='discover' && !localExport && !(op==='travel' && target===node)){
      requireThat(['view','talk','export','choose','travel'].includes(op),'OPERATION');
      return call(me,byName(receipt.world),'journey',{
        op,run,at,world:target,destination:input.destination,action:input.action,stop:input.stop,text:input.text,character:input.character
      },AbortSignal.timeout(op==='talk'?10000:5000));
    }
    if(op==='choose'){
      requireThat(!plan||plan.player.has('action.choose'),'CHOICE_DISABLED');
      requireThat(target===node,'WRONG_WORLD');
      requireThat(!ticket,'ALREADY_LEFT');
      return station.choose(run,input.action,at);
    }
    if(op==='travel'){
      requireThat(target===node,'WRONG_WORLD');
      let onward;
      if(routes){
        const to=input.destination??ticket?.to??'echowell';
        requireThat(typeof to==='string' && Object.hasOwn(routes,to),'UNKNOWN_DESTINATION');
        requireThat(!ticket||ticket.to===to,'ALREADY_LEFT');
        onward=routes[to];
      }
      const pass=station.depart(run,at,onward);
      if(!receipt) {
        const ok=await call(me,byName(pass.to),'arrive',pass);
        station.confirm(run,ok);
      }
      return {world:pass.to,transfer:pass.transfer};
    }
    if(op==='art'){
      requireThat(node==='fogharbor' && typeof input.layer==='string' && Object.hasOwn(art,input.layer),'UNKNOWN_LAYER');
      return art[input.layer];
    }
    if(op==='discover'){
      return Promise.all(me.peers.map(async peer=>{
        try {return await discover(peer,AbortSignal.timeout(1000));}
        catch {return {node:peer.node,offline:true};}
      }));
    }
    requireThat(['view','talk','export'].includes(op),'OPERATION');
    if(op==='export' && input.stop && !localExport)requireThat(input.stop===receipt?.world,'NOT_VISITED');
    const away=receipt && input.source!==true && !localExport;
    const args={run,text:input.text,character:input.character};
    const output=await (away?call(me,byName(receipt.world),op,args):handle(op,args,node));
    if(op==='view') return {...output,pending:!!ticket&&!receipt,receipt:receipt??arrival};
    return output;
  }

  const spatial=node==='fogharbor'?spatialRuntime({rate:Number(process.env.OASIS_ENCOUNTER_RATE??.3)}):null;
  const atlas=node==='fogharbor'&&atlasKey?atlasHost(me,station.db,catalog,engines,atlasKey,Date.now,spatial.stats):null;
  const api=node==='fogharbor'?portalHost(me,station.db,player,Date.now,engines,atlas?.policy):player;
  const server=http.createServer(async(req,res)=>{
    const json=(v,status=200)=>{
      res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
      res.end(JSON.stringify(v));
    };
    try {
      requireThat(req.headers.host===new URL(me.url).host,'HOST');
      if(req.method==='GET'&&req.url==='/.well-known/oasis.json'){
        return json(keys.pack({kind:'manifest',node,url:me.url,services,release,expires:Date.now()+30000,
          profile:engineManifest?.format??(hall?'oasis-portals/1.3.0':model?(adapter?'external-adapter':'offline-intent'):seed.protocol)}));
      }
      if((node==='fogharbor'||projectFile)&&godotAsset(req,res,projectFile??localProject,parentOrigin))return;
      if(req.method==='GET' && node==='fogharbor' && Object.hasOwn(staticFiles,req.url)){
        const [file,type]=staticFiles[req.url];
        const data=readFileSync(join(root,file));
        res.writeHead(200,{'content-type':type+'; charset=utf-8','cache-control':'no-store',
          'content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; frame-src 'self' "+origins});
        return res.end(data);
      }
      requireThat(req.method==='POST' && req.headers['content-type']==='application/json' &&
        (!req.headers.origin || req.headers.origin===me.url),'REQUEST');
      if(req.url==='/spatial'&&spatial)return json(spatial.handle(await body(req)));
      if(req.url==='/atlas'&&atlas&&!req.headers.origin)return json(await atlas.handle(await body(req)));
      if(req.url==='/rpc'){
        const r=authorize(me,await body(req));
        const output=await handle(r.op,r.input,r.from);
        return json(keys.pack({kind:'reply',from:node,to:r.from,id:r.id,op:r.op,output}));
      }
      requireThat(node==='fogharbor' && req.url==='/api','ENDPOINT');
      const input=await body(req);
      const data=await api(input);
      if(input.op==='view') {
        const layer=catalog.find(x=>x.node===data.world);
        data.catalog=catalog;
        data.path=['fogharbor',...(data.world==='fogharbor'||data.render==='godot'?[]:['skypier']),...(layer?[data.world]:[])];
        data.render??=layer?(Object.hasOwn(art,layer.node)?'mesh':'well'):'station';
      }
      return json(data);
    }catch(e) {
      const reason=/^[A-Z_]+$/.test(e.message)?e.message:'UNAVAILABLE';
      json({error:reason},409);
    }
  });
  server.requestTimeout=10000;
  await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok));
  me.url=advertise??('http://127.0.0.1:'+server.address().port);
  const sweep=spatial&&setInterval(spatial.sweep,5000);
  const timer=station&&setInterval(()=>{
    for(const {run} of station.due()){
      try {station.tick(run);} catch(e){console.error('clock',node,e.message);}
    }
  },150);
  return {
    descriptor:descriptor(),
    configure(list){me.peers=list;},
    async close(){
      if(sweep)clearInterval(sweep);
      if(timer)clearInterval(timer);
      server.closeAllConnections();
      await new Promise(done=>server.close(done));
      station?.close();
    }
  };
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const conf=readJson(process.argv[2]);
  const child=await startNode(conf);
  console.log(JSON.stringify(child.descriptor));
}
