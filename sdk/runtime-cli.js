#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {resolve} from 'node:path';
import {existsSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {once} from 'node:events';
import {json,save} from './package.js';
import {startWorld,runtimeKeys,describeWorld,launchFleet} from './world-runtime.js';

const help=`OASIS World Runtime 1.9.1
  oasis-runtime demo [--port 4186] [--ops-port 4199] [--data dir]
  oasis-runtime validate <world.json>
  oasis-runtime identity --data dir --out director.json
  oasis-runtime serve <world.json> --node id --director director.json --port 4210 --out peer.json [--capacity 16 --budget 16 --cost 1 --data dir]
  oasis-runtime run <fleet.json> [--port 4186] [--ops-port 4199] [--data dir]`;
async function worker(config){
  const {node,dir,spec}=config;
  return startWorld(json(spec),{...config,keys:runtimeKeys(dir,node)});
}
async function main(){
  if(process.argv[2]==='worker'&&process.send){
    const [config]=await once(process,'message');
    const world=await worker(config);
    process.once('disconnect',()=>world.close());
    process.send(world.peer);
    return;
  }
  if(process.argv[2]==='--version')return console.log('1.9.1');
  const {values:v,positionals:[cmd,file,...rest]}=parseArgs({allowPositionals:true,options:
    Object.fromEntries(['node','data','out','director','port','ops-port','capacity','budget','cost'].map(k=>[k,{type:'string'}]))});
  if(!cmd||cmd==='help')return console.log(help);
  if(rest.length)throw Error(help);
  const dir=resolve(v.data??'.oasis-runtime'),port=Number(v.port??4186);
  if(cmd==='identity'&&v.out)return save(v.out,{publicKey:runtimeKeys(dir,'director').publicKey});
  if(cmd==='validate'&&file)return console.log(JSON.stringify(describeWorld(json(file)),null,2));
  let service;
  if(cmd==='demo'||(cmd==='run'&&file)){
    const opsPort=v['ops-port']===undefined?undefined:Number(v['ops-port']);
    service=await launchFleet({dir,port,opsPort,file:cmd==='demo'?undefined:resolve(file)});
    if(service.opsUrl)console.log('Local operations   '+service.opsUrl);
    console.log('OASIS World Runtime 1.9.1   '+service.url+'   ATLAS '+service.url+'/atlas');
  }else if(cmd==='serve'&&file&&v.node&&v.director&&v.out&&v.port){
    service=await worker({dir,port,node:v.node,spec:file,director:json(v.director).publicKey,
      capacity:Number(v.capacity??16),budget:Number(v.budget??16),cost:Number(v.cost??1)});
    try{
      if(existsSync(v.out)){
        if(!isDeepStrictEqual(json(v.out),service.peer))throw Error('Peer changed. Select a new --out path for review.');
      }else save(v.out,service.peer);
    }catch(e){await service.close();throw e;}
    console.log('OASIS World',service.peer.world,service.peer.url);
  }else throw Error(help);
  const stop=()=>service.close();
  process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
main().catch(e=>{console.error(e.message);if(process.send&&process.connected)process.disconnect();process.exitCode=1;});
