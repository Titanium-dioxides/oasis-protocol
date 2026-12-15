import http from 'node:http';
import {readFileSync,existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join,resolve} from 'node:path';
import {atlasIdentity,openAtlas} from './core.js';

const assets=new Map(['index.html','atlas.css','atlas.js'].map(f=>['/'+f,readFileSync(new URL('./web/'+f,import.meta.url))]));
export async function startAtlas({port=4192,...options}){
  const core=openAtlas(options);
  const server=http.createServer({requestTimeout:12000,headersTimeout:8000},async(req,res)=>{
    const send=(code,value,type='application/json')=>{
      res.writeHead(code,{'content-type':type+'; charset=utf-8','cache-control':'no-store',
        'content-security-policy':"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
        'referrer-policy':'no-referrer','x-content-type-options':'nosniff'});
      res.end(Buffer.isBuffer(value)?value:JSON.stringify(value));
    };
    const host='127.0.0.1:'+server.address().port;
    if(req.headers.host!==host)return send(403,{error:'仅限本机控制台。'});
    const path=req.url==='/'?'/index.html':req.url;
    if(req.method==='GET'&&assets.has(path))
      return send(200,assets.get(path),path.endsWith('html')?'text/html':path.endsWith('css')?'text/css':'text/javascript');
    if(req.url!=='/api'||req.method!=='POST')return send(404,{error:'未找到。'});
    if(req.headers.origin!=='http://'+host||req.headers['content-type']!=='application/json')return send(403,{error:'请使用当前控制台。'});
    try{
      if(!(Number(req.headers['content-length'])<=8192))return send(413,{error:'请求过长。'});
      const chunks=[];for await(const chunk of req)chunks.push(chunk);
      const input=JSON.parse(Buffer.concat(chunks).toString());
      switch(input.op){
        case 'status':return send(200,core.report());
        case 'scan':return send(200,await core.scan());
        case 'search':return send(200,core.search({query:input.query,kind:input.kind,world:input.world,before:input.before}));
        case 'ask':return send(200,await core.ask(input.text));
        case 'plan':await core.scan();return send(200,core.plan(input.action,input.world));
        case 'decide':if(typeof input.id==='string'&&typeof input.approve==='boolean')return send(200,await core.decide(input.id,input.approve));
      }
      send(400,{error:'不支持此操作。'});
    }catch(e){send(409,{error:/[\u4e00-\u9fa5]/.test(e.message)?e.message.slice(0,130):'请求无效或服务暂时不可用。'});}
  });
  try{
    await core.scan();
    await new Promise((ok,fail)=>server.once('error',fail).listen(port,'127.0.0.1',ok));
  }catch(e){await core.close();throw e;}
  return {url:'http://127.0.0.1:'+server.address().port,core,async close(){
    await new Promise(done=>server.close(done));await core.close();
  }};
}
async function main(){
  const dir=resolve(process.env.ATLAS_DATA||'.oasis-atlas');
  const key=atlasIdentity(dir);
  if(process.argv.includes('--identity'))return console.log(key.publicKey);
  let group,game=process.env.ATLAS_GAME,app;
  try{
    if(process.argv.includes('--demo')){
      const {launch,install}=await import('../sdk/index.js');
      const folder=join(dir,'demo');
      if(!existsSync(join(folder,'registry/starport.oasis')))await install(fileURLToPath(new URL('../layers/starport/',import.meta.url)),folder);
      group=await launch(folder,Number(process.env.ATLAS_DEMO_PORT??4174),undefined,undefined,
        fileURLToPath(new URL('../engine/demo/',import.meta.url)),key.publicKey);
      game=group.url;
      console.log('Game',game);
    }
    const adapter=process.env.ATLAS_CHAT_URL&&process.env.ATLAS_CHAT_MODEL?
      {url:process.env.ATLAS_CHAT_URL,model:process.env.ATLAS_CHAT_MODEL}:process.env.ATLAS_MODEL_URL;
    app=await startAtlas({dir,port:Number(process.env.ATLAS_PORT??4192),game,adapter});
    console.log('OASIS ATLAS 1.5.0',app.url);
  }catch(e){await group?.close();throw e;}
  const stop=async()=>{await app.close();await group?.close();};
  process.once('SIGTERM',stop);process.once('SIGINT',stop);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();
