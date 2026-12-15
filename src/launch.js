import { fork } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startNode } from './node.js';
import {engineRegistry} from '../sdk/engine.js';
import {registry,topology} from '../sdk/registry.js';

export function directory(node,descriptors,permissions){
  return descriptors.filter(p=>Object.hasOwn(permissions[node],p.node))
    .map(p=>({...p,allow:permissions[node][p.node]}));
}

async function child(){
  const [config]=await once(process,'message');
  const service=await startNode(config);
  process.once('disconnect',async()=>{await service.close();});
  process.on('message',peers=>{
    service.configure(peers);
    process.send('ready');
  });
  process.send(service.descriptor);
}

export async function launch(dir,port=0,adapter,preview,project=process.env.OASIS_ENGINE_PROJECT,atlasKey=process.env.OASIS_ATLAS_PUBLIC){
  const root=preview?dir:(process.env.OASIS_REGISTRY_ROOT??dir);
  const {nodes,remote,permissions,configs}=topology(registry(root,preview),engineRegistry(root,project));
  configs.fogharbor.atlasKey=atlasKey;
  const children=nodes.map(()=>fork(fileURLToPath(import.meta.url),['--child'],
    {stdio:['ignore','inherit','inherit','ipc'],windowsHide:true,execArgv:[]}));
  const close=async()=>Promise.all(children.map(async c=>{
    if(c.exitCode!==null||c.signalCode)return;
    const stopped=once(c,'exit');
    if(c.connected)c.disconnect();
    const [status,signal]=await stopped;
    if(status!==0 && !signal)throw new Error('Unexpected node exit: '+status);
  }));
  async function request(c,message){
    return new Promise((ok,fail)=>{
      function cleanup(){ c.off('exit',died); c.off('message',reply); c.off('error',bad); }
      function bad(e){cleanup();fail(e);}
      function died(){bad(new Error('Node startup failed'));}
      function reply(value){cleanup();ok(value);}
      c.once('exit',died);c.once('message',reply);c.once('error',bad);c.send(message);
    });
  }
  try{
    const descriptors=await Promise.all(children.map((c,i)=>request(c,{
      node:nodes[i],dir,port:nodes[i]==='fogharbor'?port:0,adapter:nodes[i]==='voice'?adapter:undefined,
      ...configs[nodes[i]]
    })));
    descriptors.push(...remote);
    await Promise.all(children.map((c,i)=>request(c,directory(nodes[i],descriptors,permissions))));
    return {url:descriptors[2].url,descriptors,children,close};
  }catch(error){await close();throw error;}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(process.argv[2]==='--child')await child();
  else{
    const cluster=await launch(resolve(process.env.OASIS_DATA||'.oasis'),
      Number(process.env.OASIS_PORT??4173),process.env.OASIS_MODEL_URL);
    console.log('OASIS Spatial Genesis 1.6.1  ·  '+cluster.url+'  ·  Ctrl+C 退出');
    const stop=async()=>{await cluster.close();};
    process.once('SIGINT',stop);
    process.once('SIGTERM',stop);
  }
}
