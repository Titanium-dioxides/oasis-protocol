import {spawnSync} from 'node:child_process';
import {cpSync,mkdirSync,writeFileSync,existsSync} from 'node:fs';
import {resolve,join,basename,isAbsolute,relative} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ENGINE,fileHash,validateEngine} from './engine.js';
import {json} from './package.js';

const starter=fileURLToPath(new URL('../engine/starter/',import.meta.url));
export function initEngine(folder,id=basename(resolve(folder))){
  if(!/^[a-z][a-z0-9_]{0,31}$/.test(id))throw Error('Use a lowercase world id');
  if(existsSync(folder))throw Error('Choose a new directory');
  cpSync(starter,folder,{recursive:true,filter:p=>basename(p)!=='.godot'&&!p.endsWith('.uid')});
  const meta=join(folder,'engine.json');
  writeFileSync(meta,JSON.stringify({...json(meta),id,title:id,author:'Studio'},null,2));
}
export function buildEngine(source,out,editor=process.env.GODOT??'godot'){
  const root=resolve(source),dir=resolve(out);
  const rel=relative(root,dir);
  if(!isAbsolute(rel)&&!rel.startsWith('..'))throw Error('Build outside the Godot project');
  const meta=json(join(root,'engine.json'));
  const exec=(...args)=>{
    const p=spawnSync(editor,['--headless','--path',root,...args],{encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:8388608});
    const logs=p.stdout+'\n'+p.stderr;
    if(p.error)throw p.error;
    if(p.status!==0||/ERROR:/.test(logs))throw Error(logs.slice(-3500));
    return logs;
  };
  mkdirSync(dir,{recursive:true});
  const pck=join(dir,'world.pck');
  exec('--import');
  exec('--export-pack','Web',pck);
  const output=exec('--main-pack',pck,'--quit-after','8','--','--oasis-scan');
  const match=output.match(/^OASIS_MARKERS=(.+)$/m);
  if(!match)throw Error('Missing Oasis autoload or scene markers');
  const manifest=validateEngine({...meta,format:ENGINE,engine:'godot',sha256:fileHash(pck),...JSON.parse(match[1])});
  writeFileSync(join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
  return manifest;
}
