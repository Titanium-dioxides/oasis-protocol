#!/usr/bin/env node
import {resolve} from 'node:path';
import {parseArgs} from 'node:util';
import {existsSync} from 'node:fs';
import {save,json} from './package.js';
import {readBuild} from './engine.js';
import {buildEngine,initEngine} from './engine-build.js';
import {engineIdentity,serveEngine,installEngine} from './engine-host.js';
import {launch} from '../src/launch.js';

const help=`OASIS Engine SDK 1.4.0
  oasis-engine init <project> [--id garden]
  oasis-engine build <project> --out <build> [--editor godot]
  oasis-engine check <build>
  oasis-engine preview <build> [--port 4180] [--data dir]
  oasis-engine identity --data <hostdir> --out host.json
  oasis-engine serve <build> --host host.json --out peer.json [--data dir] [--port 4191] [--parent origin] [--url origin]
  oasis-engine install <manifest.json> --peer peer.json --data <hostdir>`;
async function main(){
  const {values:v,positionals:[cmd,src,...rest]}=parseArgs({allowPositionals:true,
    options:{...Object.fromEntries(['id','out','editor','data','port','parent','url','peer','host'].map(k=>[k,{type:'string'}])),
      help:{type:'boolean'},version:{type:'boolean'}}});
  if(v.version)return console.log('1.4.0');
  if(v.help||!cmd||cmd==='help')return console.log(help);
  if(rest.length||(!src&&cmd!=='identity'))throw Error(help);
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
  console.log('OASIS Engine 1.4.0',service.url?service.url+'/journey':service.descriptor.url);
  process.once('SIGINT',service.close);process.once('SIGTERM',service.close);
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
