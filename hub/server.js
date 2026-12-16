import http from 'node:http';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomBytes} from 'node:crypto';
import {bundle,starter,mesh} from '../sdk/package.js';
import {registry} from '../sdk/registry.js';
import {openStore,inspect,customize,ensure,LIMIT} from './store.js';

export const VERSION='1.4.0';
const prefix='/creator/';
const assets=new Map(['index.html','hub.css','hub.js','art.js','editor.js','planner.js'].map(name=>[
  name,readFileSync(new URL('web/'+name,import.meta.url))]));
assets.set('story.js',readFileSync(new URL('../sdk/story.js',import.meta.url)));
assets.set('components.js',readFileSync(new URL('../sdk/components.js',import.meta.url)));
for(const file of ['composition.js','component-catalog.json','component-presets.json']){
  assets.set(file,readFileSync(new URL('../sdk/'+file,import.meta.url)));
}
const sdk=bundle(starter);
const metadata=[
  {node:'fogharbor',title:'雾港站',subtitle:'FOG HARBOR',host:'origin',line:'停运七年的车站、一把铜钥匙和一封没有寄出的告别。',guide:'阿澄'},
  {node:'skypier',title:'云汀站',subtitle:'SKY PIER',host:'origin',line:'穿过云海抵达灯塔。盖上铜印，选择你的下一站。',guide:'舟白'}
];
async function live(game,dir){
  const run=randomBytes(16).toString('hex');
  const post=async op=>{
    const r=await fetch(game+'/api',{method:'POST',redirect:'error',signal:AbortSignal.timeout(2600),
      headers:{'content-type':'application/json',origin:game},body:JSON.stringify({op,run})});
    if(!r.ok)throw Error('OFFLINE');
    return r.json();
  };
  const [view,peers]=await Promise.all([post('view').catch(()=>null),post('discover').catch(()=>[])]);
  const active=new Map(peers.filter(n=>!n.offline).map(n=>[n.node,n]));
  let packages=[];
  try{packages=registry(dir);}catch{console.warn('Hub registry unavailable');}
  const list=view?.catalog??packages.map(p=>({node:p.data.world.world,title:p.data.experience.title,version:p.data.manifest.version}));
  const worlds=[...metadata,...list.map(w=>{
    const pkg=packages.find(p=>p.data.world.world===w.node);
    const data=pkg?.data,ui=data?.experience;
    return {node:w.node,title:w.title,version:w.version,subtitle:ui?.subtitle??w.node.toUpperCase(),
      host:pkg?.peer?'remote':'shared',line:ui?.screens[data.world.rules.actions[data.world.portals.arrivals[0].action].set.phase]?.line??'云汀站已接入此世界。',
      guide:data?.world.entries.find(e=>e.kind==='character'&&e.id!=='traveler'&&
        (!ui?.npcs||ui.npcs.some(n=>n.ref===e.id+'@'+e.version&&n.mode!=='silent')))?.name,
      credit:data?.world.credits[0]?.name};
  }),...(view?.engineWorlds??[]).map(w=>({node:w.node,title:w.title,version:w.version??'1.0.0',subtitle:'GODOT 4 · '+w.node.toUpperCase(),
    host:w.remote?'remote':'shared',engine:'godot',credit:w.author,line:'从雾港星门进入，落点包括'+w.labels.join('、')+'。'}))].map(w=>({version:'1.0.0',...w,online:w.node==='fogharbor'?!!view:active.has(w.node)}));
  const localPort=/^http:\/\/127\.0\.0\.1:(\d+)$/.exec(game)?.[1];
  return {worlds,voice:active.has('voice'),updated:Date.now(),connected:!!view,localPort};
}
export async function startHub({dir=resolve('.oasis-hub'),registryDir=resolve('.oasis'),port=4188,adminPort=4189,
  game='http://127.0.0.1:4173'}={}){
  const store=openStore(dir,registryDir);
  const servers=[];
  let expires=0,snapshot;
  const status=()=>{
    if(!snapshot||Date.now()>expires){
      expires=Date.now()+4500;
      snapshot=live(game,registryDir);
    }
    return snapshot;
  };
  async function dispatch(input,admin){
    switch(input.op){
      case 'status':return {...await status(),version:VERSION,admin};
      case 'template':return sdk;
      case 'inspect':return inspect(input.pkg);
      case 'customize':return customize(input);
      case 'preview':ensure(!inspect(input.pkg).engine,'请在 Godot 中预览。');return mesh(input.pkg.data.obj);
      case 'submit':return store.submit(input);
      case 'lookup':return store.lookup(input.refs);
    }
    ensure(admin,'此操作仅在运营端开放。');
    switch(input.op){
      case 'queue':return store.queue();
      case 'package':return store.package(input.ref);
      case 'review':return store.review(input);
      case 'publish':return store.publish(input.ref);
      default:throw Error('未知操作。');
    }
  }
  async function listen(number,admin){
    const server=http.createServer({requestTimeout:18000,headersTimeout:9000},async(req,res)=>{
      res.setHeader('Cache-Control','no-store');
      res.setHeader('Referrer-Policy','no-referrer');
      res.setHeader('X-Content-Type-Options','nosniff');
      res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
      const send=(code,value)=>{
        res.writeHead(code,{'content-type':'application/json; charset=utf-8'});
        res.end(JSON.stringify(value));
      };
      const host='127.0.0.1:'+server.address().port;
      if(req.headers.host!==host)return send(403,{error:'Host'});
      if(req.method==='GET' && ['/','/creator'].includes(req.url)){
        res.writeHead(302,{location:prefix});return res.end();
      }
      const name=req.url.slice(prefix.length)||'index.html';
      if(req.method==='GET' && req.url.startsWith(prefix) && assets.has(name)){
        const type=name.endsWith('.js')?'text/javascript':name.endsWith('.json')?'application/json':name.endsWith('.css')?'text/css':'text/html';
        res.writeHead(200,{'content-type':type+'; charset=utf-8'});return res.end(assets.get(name));
      }
      if(req.url!==prefix+'api'||req.method!=='POST')return send(404,{error:'Not found'});
      if(req.headers.origin!=='http://'+host || req.headers['content-type']!=='application/json')
        return send(403,{error:'请从创作者中心提交。'});
      if(!(Number(req.headers['content-length'])<=LIMIT+8192))return send(413,{error:'提交内容不得超过 1 MiB。'});
      try{
        const chunks=[];for await(const b of req)chunks.push(b);
        const input=JSON.parse(Buffer.concat(chunks).toString());
        if(!admin&&['review','queue','publish','package'].includes(input?.op))return send(403,{error:'仅运营端开放。'});
        return send(200,await dispatch(input,admin));
      }catch(e){
        const reason=e instanceof SyntaxError?'JSON 格式不正确。':
          e.code||e instanceof TypeError?'数据无效或操作无法完成，请核对输入。':e.message.slice(0,180);
        return send(400,{error:reason});
      }
    });
    server.maxConnections=80;
    await new Promise((ok,fail)=>server.once('error',fail).listen(number,'127.0.0.1',ok));
    servers.push(server);
    return 'http://127.0.0.1:'+server.address().port;
  }
  const close=async()=>{
    await Promise.all(servers.map(s=>new Promise(done=>s.close(done))));
    store.close();
  };
  try{return {url:await listen(port,false),operator:await listen(adminPort,true),close};}
  catch(err){await close();throw err;}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const instance=await startHub({dir:process.env.HUB_DATA,registryDir:process.env.OASIS_REGISTRY_ROOT??process.env.OASIS_DATA,
    port:Number(process.env.HUB_PORT??4188),adminPort:Number(process.env.HUB_OPERATOR_PORT??4189)});
  console.log('Creator Hub',VERSION,instance.url+prefix,'Operator',instance.operator+prefix);
  process.once('SIGTERM',instance.close);process.once('SIGINT',instance.close);
}
