import {existsSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createPublicKey} from 'node:crypto';
import {bundle,json,mesh} from './package.js';
import {identity,discover,requireThat as check} from '../src/federation.js';

const base=fileURLToPath(new URL('../layers/echowell/',import.meta.url));
export function hostIdentity(dir){
  mkdirSync(dir,{recursive:true,mode:0o700});
  const file=join(dir,'skypier.pem');
  if(!existsSync(file))writeFileSync(file,identity().pem(),{mode:0o600,flag:'wx'});
  return {node:'skypier',publicKey:identity(readFileSync(file)).publicKey};
}
export function checkKey(key){
  const pub=createPublicKey({format:'der',type:'spki',key:Buffer.from(key,'base64url')});
  check(pub.asymmetricKeyType==='ed25519','Expected an Ed25519 public key');
}
export function address(url){
  const u=new URL(url);
  check(u.origin===url && (u.protocol==='https:' || (u.protocol==='http:'&&u.hostname==='127.0.0.1')),
    'Use an HTTPS origin or http://127.0.0.1:port without a trailing slash');
  return url;
}
function pin(peer,pkg){
  address(peer.url);
  checkKey(peer.publicKey);
  check(peer.node===pkg.data.manifest.id && peer.release===pkg.sha256,'Peer does not match package');
  return {node:peer.node,url:peer.url,publicKey:peer.publicKey,release:peer.release};
}
export async function install(source,dir,descriptor){
  const pkg=bundle(source);
  const name=pkg.data.manifest.id;
  check(name!=='echowell','echowell is built in');
  const peer=descriptor?pin(json(descriptor),pkg):undefined;
  if(peer)await discover(peer,AbortSignal.timeout(5000));
  const folder=join(dir,'registry');
  mkdirSync(folder,{recursive:true,mode:0o700});
  check(!existsSync(join(folder,name+'.engine.json')),'Engine world already installed');
  const file=join(folder,name+'.oasis');
  writeFileSync(file,JSON.stringify({...pkg,peer}),{flag:'wx',mode:0o600});
  return file;
}
export function registry(dir,preview){
  const folder=join(dir,'registry');
  const list=[bundle(base)];
  if(existsSync(folder)){
    for(const file of readdirSync(folder).filter(f=>f.endsWith('.oasis')).sort()){
      const path=join(folder,file),pkg=bundle(path);
      check(file===pkg.data.manifest.id+'.oasis','Registry name mismatch: '+file);
      const peer=json(path).peer;
      list.push({...pkg,peer:peer?pin(peer,pkg):undefined});
    }
  }
  if(preview)list.push(bundle(preview));
  check(new Set(list.map(x=>x.data.manifest.id)).size===list.length,'Duplicate layer id');
  return list;
}
export function layerConfig(pkg){
  const {world,experience}=pkg.data;
  return {template:world,policy:experience.policy,presentation:experience,release:pkg.sha256};
}
export function topology(list,engines=[]){
  const nodes=['voice','skypier','fogharbor','tidehall'],remote=[];
  const permissions={
    fogharbor:{skypier:[],voice:[],tidehall:[]},
    tidehall:{fogharbor:['admit']},
    skypier:{fogharbor:['view','arrive','talk','export','journey'],voice:[]},
    voice:{fogharbor:['character.dialogue/1'],skypier:['character.dialogue/1']}
  };
  const catalog=[],art={},performances={},routes={},adapters={};
  const configs={tidehall:{},fogharbor:{relay:true,catalog,art},skypier:{relay:true,routes},voice:{performances,adapters}};
  for(const pkg of list){
    const {manifest:m,experience:e,obj}=pkg.data;
    const node=m.id;
    catalog.push({node,title:e.title,label:m.entryLabel,version:m.version});
    if(obj)art[node]={...mesh(obj),palette:m.palette};
    routes[node]={
      route:{branch:'main',remote:node,action:node==='echowell'?'descend':'visit_'+node,subject:'traveler@1',souvenir:'ticket@1'},
      rule:{actor:'traveler',when:{present:true,beacon:'amber',ticket:'stamped'},set:{present:false}}
    };
    permissions.fogharbor[node]=[];
    permissions.skypier[node]=[];
    if(pkg.peer){remote.push(pkg.peer);continue;}
    nodes.push(node);
    configs[node]=layerConfig(pkg);
    permissions[node]={skypier:['arrive','journey']};
    if(!e.dialogue)continue;
    permissions[node].voice=[];
    permissions.voice[node]=['character.dialogue/1'];
    performances[node]=e;
    const url=process.env['OASIS_MODEL_'+node];
    if(url)adapters[node]=url;
  }
  configs.fogharbor.engines=engines;
  for(const {manifest,peer,release} of engines){
    const id=manifest.id;
    check(!Object.hasOwn(permissions.fogharbor,id)&&id!=='fogharbor','Duplicate engine id');
    permissions.fogharbor[id]=[];
    if(peer){
      address(peer.url);checkKey(peer.publicKey);
      remote.push(peer);
    }else{
      nodes.push(id);
      permissions[id]={fogharbor:['admit']};
      configs[id]={engineManifest:manifest,release};
    }
  }
  return {nodes,remote,permissions,configs};
}
