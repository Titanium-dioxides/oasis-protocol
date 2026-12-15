import {join} from 'node:path';
import {existsSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {identity,discover,requireThat as check} from '../src/federation.js';
import {startNode} from '../src/node.js';
import {checkKey,address} from './registry.js';
import {readBuild,releaseOf,ENGINE} from './engine.js';
import {json,save} from './package.js';

export function engineIdentity(dir){
  mkdirSync(dir,{recursive:true,mode:0o700});
  const key=join(dir,'fogharbor.pem');
  if(!existsSync(key))writeFileSync(key,identity().pem(),{flag:'wx',mode:0o600});
  return {node:'fogharbor',publicKey:identity(readFileSync(key)).publicKey};
}
export async function serveEngine(folder,{dir,host,url,port=0,parent='http://127.0.0.1:4173'}){
  const {manifest,release,pck}=readBuild(folder);
  const origin=new URL(parent);
  check(origin.origin===parent&&['http:','https:'].includes(origin.protocol),'Expected exact parent origin');
  if(url)address(url);
  const principal=json(host);
  check(principal.node==='fogharbor','Use the engine host public identity');
  checkKey(principal.publicKey);
  const server=await startNode({node:manifest.id,engineManifest:manifest,release,dir,port,advertise:url,projectFile:pck,parentOrigin:parent});
  server.configure([{node:'fogharbor',publicKey:principal.publicKey,allow:['admit']}]);
  return server;
}
export async function installEngine(manifest,peer,dir){
  check(peer.node===manifest.id&&peer.release===releaseOf(manifest),'Engine release mismatch');
  address(peer.url);checkKey(peer.publicKey);
  const info=await discover(peer,AbortSignal.timeout(5000));
  check(info.profile===ENGINE&&info.services.includes('admit'),'Unsupported engine service');
  mkdirSync(join(dir,'registry'),{recursive:true});
  const file=join(dir,'registry',manifest.id+'.engine.json');
  check(!existsSync(join(dir,'registry',manifest.id+'.oasis')),'World already installed');
  save(file,{manifest,peer:{node:peer.node,url:peer.url,release:peer.release,publicKey:peer.publicKey}});
  return file;
}
