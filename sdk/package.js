import {readFileSync,writeFileSync,mkdirSync,statSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadWorld} from '../src/world.js';
import {digest,Station,requireThat as check} from '../src/federation.js';

export const SDK='oasis-creator/1.1.0';
export const starter=fileURLToPath(new URL('../layers/starport/',import.meta.url));
const maxBytes=1024*1024;
const id=s=>typeof s==='string' && /^[a-z][a-z0-9_-]{0,47}$/.test(s) && !Object.hasOwn(Object.prototype,s);
const text=(s,max=300)=>typeof s==='string' && !!s.trim() && s.length<=max;
function read(file){
  const meta=lstatSync(file);
  check(meta.isFile() && meta.size<=maxBytes,'Expected regular file <= 1 MiB: '+file);
  return readFileSync(file,'utf8');
}
export function json(file){return JSON.parse(read(file));}
export function save(file,data){
  writeFileSync(file,JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
}

// Parse only mesh geometry. No material references, textures or script loaders.
export function mesh(obj){
  check(text(obj,512*1024),'model.obj: missing or too large');
  const vertices=[],indices=[];
  for(const raw of obj.split('\n')){
    const line=raw.split('#')[0].trim();
    if(!line)continue;
    const [op,...args]=line.split(/\s+/);
    if(op==='v'){
      check(args.length===3 && args.every(v=>Number.isFinite(+v)&&Math.abs(+v)<=1e5),'OBJ vertex');
      vertices.push(...args.map(Number));
    }else if(op==='f'){
      check(args.length>=3 && args.length<=128,'OBJ face');
      const face=args.map(token=>{
        const n=Number(token.split('/')[0]);
        check(Number.isInteger(n)&&n!==0,'OBJ index');
        const i=n<0?vertices.length/3+n:n-1;
        check(i>=0 && i<vertices.length/3,'OBJ index out of range');
        return i;
      });
      for(let i=1;i+1<face.length;i++)indices.push(face[0],face[i],face[i+1]);
    }else check(['o','g','s','vn','vt','mtllib','usemtl'].includes(op),'Unknown OBJ directive '+op);
    check(vertices.length<=36000 && indices.length<=60000,'OBJ geometry budget exceeded');
  }
  check(indices.length>0,'Empty OBJ');
  return {vertices,indices};
}

export function validate(data){
  const {manifest:m,world:w,experience:e,obj}=data;
  check(m?.sdk===SDK && id(m.id) && !['voice','skypier','fogharbor','tidehall'].includes(m.id),'creator.json: invalid SDK or world id');
  check(/^\d+\.\d+\.\d+$/.test(m.version) && text(m.entryLabel,32),'creator.json: version or entryLabel');
  check(Object.keys(m).every(k=>['sdk','id','version','entryLabel','palette'].includes(k)),'Unknown manifest field');
  check(Array.isArray(m.palette)&&m.palette.length===3&&m.palette.every(c=>/^#[0-9a-f]{6}$/i.test(c)),'palette: three #RRGGBB colors');
  check(w?.world===m.id && w.protocol==='oasis/1.0.0','world.json: id or protocol mismatch');
  loadWorld(w);
  check(w.branches.length===1 && w.branches[0].id==='main' && !w.branches[0].events.length,'Expected empty main branch');
  const routes=w.portals.arrivals,r=routes[0];
  check(routes.length===1 && !w.portals.exits.length && r.branch==='main' && r.remote==='skypier' &&
    r.subject==='traveler@1' && r.souvenir==='ticket@1','Expected one entrance from skypier with traveler@1 and ticket@1');
  check(['local-travel','local-dialogue'].every(v=>w.usage.allowed.includes(v)),'Missing local-travel or local-dialogue');
  check(w.entries.filter(c=>c.kind==='character'&&c.id!=='traveler').length===1 &&
    w.capabilities[0]?.provides==='character.dialogue/1' && w.capabilities[0].reads.includes('phase'),'Expected one guide with phase dialogue');
  check([e.title,e.subtitle,e.role].every(v=>text(v,48)) && text(e.dialogue?.intro) && text(e.dialogue.hint),'Invalid guide or title');
  check(!Object.keys(e.policy.after).length,'1.1 creator layers use player actions only');
  const rules=w.rules.actions;
  const allowed=e.policy.choices;
  const station=new Station(':memory:',w,Date.now,e.policy);
  station.close();
  check(allowed.length===new Set(allowed).size && allowed.length+1===Object.keys(rules).length,'Unmapped or duplicate actions');
  for(const [key,rule] of Object.entries(rules)){
    check(id(key)&&rule.actor==='traveler' && id(rule.when.phase)&&id(rule.set.phase)&&
      Object.keys(rule.when).length===1&&Object.keys(rule.set).length===1,'Invalid phase rule '+key);
    check(text(e.labels[key],36),'Missing label '+key);
    const hz=e.notes?.[key];
    check(hz===undefined||(Number.isFinite(hz)&&hz>=40&&hz<=3000),'Invalid note '+key);
  }
  check(rules[r.action].when.phase===w.snapshot.state.phase,'Admission phase mismatch');
  const reached=new Set([rules[r.action].set.phase]);
  let endings=0;
  for(const phase of reached){
    const s=e.screens[phase];
    check(s && [s.status,s.line,s.shot].every(v=>text(v)),'Missing screen or shot: '+phase);
    const expected=allowed.filter(a=>rules[a].when.phase===phase);
    check(Array.isArray(s.actions)&&s.actions.length<=6&&s.actions.length===expected.length&&
      expected.every(a=>s.actions.includes(a)),'Buttons disagree with rules: '+phase);
    if(!expected.length)endings++;
    for(const k of expected)reached.add(rules[k].set.phase);
  }
  check(endings && reached.size===Object.keys(e.screens).length && allowed.every(k=>reached.has(rules[k].when.phase)),
    'Expected reachable screens, actions and an ending');
  for(const value of Object.values(e.dialogue))check(text(value),'Invalid dialogue');
  check(Buffer.byteLength(JSON.stringify(data))<=maxBytes-2048,'Package exceeds budget');
  if(m.id!=='echowell')mesh(obj);
  check(Object.keys(data).every(key=>['manifest','world','experience','obj'].includes(key)),'Unexpected bundle field');
  return data;
}
export function project(folder){
  const manifest=json(join(folder,'creator.json'));
  return validate({manifest,world:json(join(folder,'world.json')),experience:json(join(folder,'experience.json')),
    obj:manifest.id==='echowell'?null:read(join(folder,'model.obj'))});
}
export function bundle(source){
  if(statSync(source).isDirectory()){
    const data=project(source);
    return {format:SDK,sha256:digest(data),data};
  }
  const pkg=json(source);
  check(pkg.format===SDK && pkg.data && digest(pkg.data)===pkg.sha256,'Package checksum or version mismatch');
  validate(pkg.data);
  return {format:SDK,sha256:pkg.sha256,data:pkg.data};
}
export function pack(source,out){
  const pkg=bundle(source);
  writeFileSync(out,JSON.stringify(pkg)+'\n',{flag:'wx'});
  return pkg;
}
export function create(folder,name){
  check(id(name)&&!['voice','skypier','fogharbor','tidehall','echowell'].includes(name),'Choose a new lowercase world id');
  const data=project(starter);
  data.manifest.id=data.world.world=name;
  data.experience.title=data.world.entries[0].name=name;
  data.experience.subtitle=name.toUpperCase();
  data.manifest.entryLabel='前往 '+name.slice(0,28);
  validate(data);
  mkdirSync(folder);
  for(const [filename,value] of [['creator',data.manifest],['experience',data.experience],['world',data.world]]){
    save(join(folder,filename+'.json'),value);
  }
  writeFileSync(join(folder,'model.obj'),data.obj,{flag:'wx'});
  return project(folder);
}
