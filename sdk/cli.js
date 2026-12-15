#!/usr/bin/env node
import {parseArgs} from 'node:util';
import {basename,resolve} from 'node:path';
import {mkdtempSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {SDK,create,bundle,pack,registry,install,hostIdentity,launch,serve} from './index.js';
import {save,json} from './package.js';

const help=`OASIS Creator 1.4.0 · Hub 1.4.0 · SDK package format 1.1.0
  oasis hub [--data dir] [--port 4188]
  oasis init <directory> [--id name]
  oasis check <directory|file.oasis>
  oasis pack <directory> [--out file.oasis]
  oasis preview <directory|file.oasis> [--port 4180]
  oasis install <file.oasis> [--data dir] [--peer descriptor.json]
  oasis list [--data dir]
  oasis host [--data dir] [--port 4173]
  oasis identity [--data dir] --out host.json
  oasis serve <file.oasis> --host host.json --out peer.json [--port 4190] [--url https://example.org] [--data dir]`;
async function main(){
  const {positionals:[cmd,source,...rest],values:v}=parseArgs({allowPositionals:true,
    options:{...Object.fromEntries(['id','out','data','host','url','port','peer'].map(key=>[key,{type:'string'}])),
      version:{type:'boolean'},help:{type:'boolean'}}});
  if(v.version)return console.log(SDK);
  if(!cmd||v.help||cmd==='help')return console.log(help);
  const dir=resolve(v.data??process.env.OASIS_DATA??'.oasis');
  const port=Number(v.port??(cmd==='serve'?4190:cmd==='preview'?4180:4173));
  if(rest.length||!Number.isInteger(port)||port<1||port>65535)throw Error(help);
  if(!source && !['list','host','identity','hub'].includes(cmd))throw Error(help);
  const summarize=p=>console.log(p.data.manifest.id,p.data.manifest.version,p.sha256,p.peer?.url??'local');
  switch(cmd){
    case 'hub':{
      const {startHub}=await import('../hub/server.js');
      const hub=await startHub({dir:resolve(dir,'hub'),registryDir:dir,port:Number(v.port??4188),adminPort:Number(process.env.HUB_OPERATOR_PORT??4189)});
      console.log('Hub 1.4.0',hub.url+'/creator/','Operator',hub.operator+'/creator/');
      process.once('SIGINT',hub.close);process.once('SIGTERM',hub.close);
      return;
    }
    case 'init':
      create(source,v.id??basename(resolve(source)));return console.log('Created',resolve(source));
    case 'check':return summarize(bundle(source));
    case 'pack':{
      const out=v.out??bundle(source).data.manifest.id+'.oasis';
      summarize(pack(source,out));return console.log('Packed',resolve(out));
    }
    case 'install':return console.log('Installed for next host start:',await install(source,dir,v.peer));
    case 'list':return registry(dir).forEach(summarize);
    case 'identity':
      if(!v.out)throw Error('Missing --out');
      save(v.out,hostIdentity(dir));return console.log('Public identity:',resolve(v.out));
    case 'host':case 'serve':case 'preview':break;
    default:throw Error(help);
  }
  const temp=cmd==='preview'?mkdtempSync(resolve(tmpdir(),'oasis-preview-')):null;
  let service;
  async function stop(){
    await service?.close();
    if(temp)rmSync(temp,{recursive:true,force:true});
  }
  try{
    if(cmd==='serve'){
      if(!v.out||!v.host)throw Error('Missing --host or --out');
      service=await serve(source,{dir,host:v.host,port,url:v.url,adapter:process.env.OASIS_MODEL_URL});
      if(!existsSync(v.out))save(v.out,service.descriptor);
      else if(JSON.stringify(json(v.out))!==JSON.stringify(service.descriptor))
        throw Error('Descriptor differs. Use a new --out file and reapprove it on the host.');
      console.log('Peer:',service.descriptor.url,'Descriptor:',resolve(v.out));
    }else{
      service=await launch(temp??dir,port,process.env.OASIS_MODEL_URL,temp?source:undefined);
      console.log('OASIS Creator 1.4.0',service.url+'/journey',service.descriptors.map(x=>x.node).join(', '));
    }
    process.once('SIGINT',stop);process.once('SIGTERM',stop);
  }catch(err){await stop();throw err;}
}
main().catch(e=>{console.error('OASIS:',e.message);process.exitCode=1;});
