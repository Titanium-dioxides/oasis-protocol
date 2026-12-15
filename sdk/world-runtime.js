import {fork} from 'node:child_process';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {director} from '../atlas/director.js';
import {listenRuntime,runtimeKeys} from '../src/runtime-world.js';
import {json} from './package.js';

export {startWorld,describeWorld,runtimeKeys,RUNTIME} from '../src/runtime-world.js';

const root=fileURLToPath(new URL('../',import.meta.url));
const files=new Map([
  ...['genesis.js','genesis.css','identity.js','passport.css','explore.css','explore.js','architecture.js','spatial.js','movement.js']
    .map(name=>['/'+name,'client/'+name]),
  ...['three.module.min.js','three.core.min.js'].map(name=>['/'+name,'node_modules/three/build/'+name]),
  ['/','client/play.html'],['/runtime.css','atlas/web/runtime.css'],['/atlas','atlas/web/runtime.html'],['/runtime-status.js','atlas/web/runtime-status.js']
]);
function render(path,res,privateUI=false){
  const file=files.get(path);
  if(!file)throw Error('ENDPOINT');
  let data=readFileSync(resolve(root,file));
  const type=file.endsWith('.html')?'text/html':file.endsWith('.css')?'text/css':'text/javascript';
  if(path==='/')data=data.toString().replace('<!--passport-->',readFileSync(resolve(root,'client/passport.html'),'utf8'));
  if(path==='/atlas'&&privateUI)data=data.toString().replace('<body>','<body data-operator="local">');
  res.writeHead(200,{'content-type':type+'; charset=utf-8','cache-control':'no-store','referrer-policy':'no-referrer',
    'content-security-policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'"});
  res.end(data);
}

export async function startDirector({port=0,opsPort,...options}){
  const atlas=director(options);
  await atlas.scan();
  const server=await listenRuntime(async(req,res,json,input)=>{
    if(req.method==='GET'&&req.url==='/runtime')return json(atlas.report());
    if(req.method==='GET')return render(req.url,res);
    if(req.method!=='POST'||req.url!=='/spatial')throw Error('ENDPOINT');
    return json(await atlas.handle(input));
  },port).catch(async error=>{await atlas.close();throw error;});
  let ops;
  if(opsPort!==undefined){
    try{
      ops=await listenRuntime(async(req,res,json,input,origin)=>{
        if(req.method==='GET'&&['/','/runtime-status.js','/runtime.css'].includes(req.url))
          return render(req.url==='/'?'/atlas':req.url,res,true);
        if(req.method!=='POST'||req.url!=='/manage'||req.headers.origin!==origin)throw Error('ENDPOINT');
        if(input.op==='pause'||input.op==='resume')await atlas.scan();
        return json({...atlas.manage(input),game:server.url});
      },opsPort);
    }catch(e){await server.close();await atlas.close();throw e;}
  }
  const timer=setInterval(()=>{atlas.sweep();void atlas.scan();},2000).unref();
  return {url:server.url,opsUrl:ops?.url,atlas,async close(){clearInterval(timer);await ops?.close();await server.close();await atlas.close();}};
}

export async function launchFleet({file=resolve(root,'examples/runtime/fleet.json'),dir=resolve('.oasis-runtime'),port=0,opsPort}={}){
  const config=json(file),keys=runtimeKeys(dir,'director');
  const workers=[],peers=[];
  let server;
  async function close(){
    await server?.close();
    await Promise.all(workers.map(async child=>{
      if(child.exitCode!==null||child.signalCode!==null)return;
      const done=once(child,'exit');
      if(child.connected)child.disconnect();
      await done;
    }));
  }
  try{
    if(!Array.isArray(config.instances)||config.instances.length>64)throw Error('FLEET');
    for(const instance of config.instances){
      if(instance.peer){peers.push(json(resolve(dirname(file),instance.peer)));continue;}
      const child=fork(resolve(root,'sdk/runtime-cli.js'),['worker'],{
        stdio:['ignore','inherit','inherit','ipc'],windowsHide:true,execArgv:[]});
      workers.push(child);
      const peer=await new Promise((ok,fail)=>{
        const stopped=()=>fail(Error('WORKER_START'));
        child.once('error',fail);child.once('exit',stopped);
        child.once('message',msg=>{
          child.off('exit',stopped);
          if(msg.error)fail(Error(msg.error));else ok(msg);
        });
        child.send({...instance,dir,director:keys.publicKey,spec:resolve(dirname(file),instance.spec)});
      });
      peers.push(peer);
    }
    server=await startDirector({keys,port,opsPort,peers,start:config.start,grants:config.grants,rewards:config.rewards,dir});
    return {...server,peers,workers,close};
  }catch(e){await close();throw e;}
}
