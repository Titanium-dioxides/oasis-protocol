#!/usr/bin/env node
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {existsSync} from 'node:fs';
import {save,json} from './package.js';
import {readBuild} from './engine.js';
import {buildEngine,initEngine} from './engine-build.js';
import {engineIdentity,serveEngine,installEngine} from './engine-host.js';
import {launch} from '../src/launch.js';

const help=`OASIS Engine SDK 1.9.1
  oasis-engine challenge <basis> [--out file]
  oasis-engine reference <basis> [--out file]
  oasis-engine certify-unified <trace.json> [--out file]
  oasis-engine certify <observations.json> [--out file]
  oasis-engine probe <origin> [--out file]
  oasis-engine validate-adapter <world.json|device.json>
  oasis-engine negotiate <world.json> --device <device.json> --entrance <id>
  oasis-engine project <frames.json> --basis <preset>
  oasis-engine init <project> [--id garden]
  oasis-engine build <project> --out <build> [--editor godot]
  oasis-engine check <build>
  oasis-engine preview <build> [--port 4180] [--data dir]
  oasis-engine identity --data <hostdir> --out host.json
  oasis-engine serve <build> --host host.json --out peer.json [--data dir] [--port 4191] [--parent origin] [--url origin]
  oasis-engine install <manifest.json> --peer peer.json --data <hostdir>`;
async function main(){
  const {values:v,positionals:[cmd,src,...rest]}=parseArgs({allowPositionals:true,
    options:{...Object.fromEntries(['id','out','editor','data','port','parent','url','peer','host','device','entrance','basis'].map(k=>[k,{type:'string'}])),
      help:{type:'boolean'},version:{type:'boolean'}}});
  if(v.version)return console.log('1.9.1');
  if(v.help||!cmd||cmd==='help')return console.log(help);
  if(rest.length||(!src&&cmd!=='identity'))throw Error(help);
  if(cmd==='certify-unified'){
    const {certifyUnified}=await import('./unified-certify.js');
    const report=certifyUnified(json(src));
    if(!report.ok)process.exitCode=2;
    if(v.out)save(v.out,report);
    else console.log(JSON.stringify(report,null,2));
    return;
  }
  if(['challenge','reference','certify','probe'].includes(cmd)){
    const suite=await import('./certify.js');
    const result=await suite[cmd](cmd==='certify'?json(src):src);
    if(result.ok===false)process.exitCode=2;
    if(v.out)save(v.out,result);
    else console.log(JSON.stringify(result,null,2));
    return;
  }
  if(['validate-adapter','negotiate','project'].includes(cmd)){
    const {validate,negotiate,projector}=await import('./interop.js');
    const value=json(src);
    if(cmd==='validate-adapter')return console.log('OK',validate(value).kind);
    if(cmd==='negotiate'){
      if(!v.device||!v.entrance)throw Error(help);
      const result=negotiate(value,json(v.device),v.entrance);
      if(!result.ok)process.exitCode=2;
      return console.log(JSON.stringify(result,null,2));
    }
    if(!v.basis||!Array.isArray(value)||!value.length)throw Error(help);
    return console.log(JSON.stringify(value.map(projector(v.basis)),null,2));
  }
  const dir=resolve(v.data??(cmd==='preview'?'.oasis-engine/preview':cmd==='serve'?'.oasis-engine/server':'.oasis'));
  const port=Number(v.port??(cmd==='preview'?4180:4191));
  if(!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid port');
  let service;
  switch(cmd){
    case 'init':initEngine(src,v.id);return console.log('Created',resolve(src));
    case 'build':if(!v.out)throw Error(help);return console.log(buildEngine(src,v.out,v.editor));
    case 'check':return console.log('Verified',readBuild(src).release);
    case 'identity':if(!v.out)throw Error(help);return save(v.out,engineIdentity(dir));
    case 'install':if(!v.peer)throw Error(help);return console.log(await installEngine(json(src),json(v.peer),dir));
    case 'preview':service=await launch(dir,port,undefined,undefined,resolve(src));break;
    case 'serve':{
      if(!v.host||!v.out)throw Error(help);
      service=await serveEngine(src,{dir,port,host:v.host,url:v.url,parent:v.parent});
      try{
        if(!existsSync(v.out))save(v.out,service.descriptor);
        else if(JSON.stringify(json(v.out))!==JSON.stringify(service.descriptor))throw Error('Descriptor changed, use another --out and reapprove');
      }catch(e){await service.close();throw e;}
      break;
    }
    default:throw Error(help);
  }
  console.log('OASIS Engine 1.9.1',service.url?service.url+'/journey':service.descriptor.url);
  process.once('SIGINT',service.close);process.once('SIGTERM',service.close);
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
