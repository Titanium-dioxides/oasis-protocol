import Ajv from 'ajv/dist/2020.js';
import {createHash} from 'node:crypto';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {digest,requireThat as check} from '../src/federation.js';
import schema from '../schema/engine.schema.json' with {type:'json'};
import {json} from './package.js';

export const ENGINE='oasis-engine/1.4.0';
const valid=new Ajv().compile(schema);
const reserved=['fogharbor','tidehall','voice','echowell','skypier','starport'];
export function validateEngine(m){
  check(valid(m),'Invalid engine manifest: '+JSON.stringify(valid.errors));
  check(!reserved.includes(m.id)&&!Object.hasOwn(Object.prototype,m.id),'Reserved world ID');
  for(const items of [m.entrances,m.exits]){
    check(items.every(e=>!Object.hasOwn(Object.prototype,e.id))&&new Set(items.map(e=>e.id)).size===items.length,'Duplicate or reserved marker ID');
  }
  check(m.entrances.some(e=>e.from.includes('fogharbor')),'Missing Fog Harbor entrance');
  check(m.exits.some(e=>e.world==='fogharbor'),'Missing return gate');
  for(const e of m.exits)if(e.world==='fogharbor')check(['dock','platform'].includes(e.entrance),'Unknown harbor anchor');
  return m;
}
// Stable digest across serializers which reorder object keys.
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?
  Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
export const releaseOf=m=>digest(canonical(validateEngine(m)));
export const fileHash=path=>createHash('sha256').update(readFileSync(path)).digest('hex');
export function readBuild(folder){
  const manifest=validateEngine(json(join(folder,'manifest.json')));
  const pck=resolve(folder,'world.pck');
  check(fileHash(pck)===manifest.sha256,'PCK checksum mismatch');
  return {manifest,pck,release:releaseOf(manifest)};
}
export function engineRegistry(root,local){
  const dir=join(root,'registry'),list=[];
  if(local)list.push(readBuild(local));
  if(existsSync(dir))for(const file of readdirSync(dir).sort().filter(f=>f.endsWith('.engine.json'))){
    const {manifest,peer}=json(join(dir,file));
    const release=releaseOf(manifest);
    check(file===manifest.id+'.engine.json'&&peer?.node===manifest.id&&peer.release===release,'Engine registry mismatch');
    list.push({manifest,release,peer});
  }
  return list;
}
export function allows(m,{from,world,entrance}){
  return m.id===world&&m.entrances.some(a=>a.id===entrance&&a.from.includes(from));
}
export function connectGraph(base,engines){
  const graph=structuredClone(base);
  const byId=new Map();
  for(const {manifest:m,peer,release} of engines){
    check(!Object.hasOwn(graph.worlds,m.id),'Duplicate engine world');
    byId.set(m.id,m);
    graph.worlds[m.id]={title:m.title,engine:m.engine,version:m.version,author:m.author,release,
      client:peer?peer.url+'/godot/index.html':'/godot/index.html',localProject:!peer,
      entrances:Object.fromEntries(m.entrances.map(a=>[a.id,a.label]))};
    for(const a of m.entrances)if(a.from.includes('fogharbor')){
      graph.edges.push({from:'fogharbor',exit:m.id+'-'+a.id,label:m.title,world:m.id,entrance:a.id});
    }
  }
  for(const m of byId.values())for(const e of m.exits){
    const edge={from:m.id,exit:e.id,label:e.label,world:e.world,entrance:e.entrance};
    const dest=byId.get(e.world);
    if(e.world==='fogharbor'||(dest&&allows(dest,edge)))graph.edges.push(edge);
  }
  return graph;
}
