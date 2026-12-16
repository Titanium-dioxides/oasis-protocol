// Offline readers for the two pinned scenes. They consume placement metadata, not artwork.
import {readFileSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {nativeSeries} from '../sdk/native-world.js';

const check=(ok,why)=>{if(!ok)throw Error(why);};
const round=n=>Number(n.toFixed(4));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const field=(text,key)=>text.match(new RegExp('^ +'+key+': (.*)$','m'))?.[1]?.trim();
const ref=(t,k)=>field(t,k)?.match(/fileID: (-?\d+)/)?.[1];
function vec(t,k){
  const matches=field(t,k)?.matchAll(/(?:x|y|z|w): ([^,}]+)/g);
  const a=matches?Array.from(matches,m=>Number(m[1])):[];
  check(a.length===(k==='m_LocalRotation'?4:3)&&a.every(Number.isFinite),'Unsupported vector '+k);
  return a;
}
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
function unityPoint(nodes,tr,p,depth=0){
  check(tr&&depth<32,'Transform hierarchy');
  const s=vec(tr,'m_LocalScale'),pos=vec(tr,'m_LocalPosition'),q=vec(tr,'m_LocalRotation');
  const v=p.map((x,i)=>x*s[i]),t=cross(q,v).map(x=>x*2),u=cross(q,t);
  const w=v.map((x,i)=>x+pos[i]+q[3]*t[i]+u[i]);
  const parent=ref(tr,'m_Father');
  return parent==='0'?w:unityPoint(nodes,nodes.get(parent),w,depth+1);
}
function box(nodes,tr,center,size){
  const points=Array.from({length:8},(_,j)=>unityPoint(nodes,tr,center.map((n,i)=>n+(((j>>i)&1) ? .5 : -.5)*size[i])));
  const bounds=[0,1,2].map(i=>points.map(v=>v[i]));
  const lo=bounds.map(a=>Math.min(...a)),hi=bounds.map(a=>Math.max(...a));
  return {x:round((hi[0]+lo[0])/2),z:round(-(hi[2]+lo[2])/2),w:round(hi[0]-lo[0]),d:round(hi[2]-lo[2]),base:round(lo[1]),h:round(hi[1]-lo[1])};
}
function finish(engine,scene,sha256,anchor,rows,report){
  const floors=[],blocks=[];
  for(const {floor,...b} of rows){
    b.x=round(b.x-anchor.x);b.z=round(b.z-anchor.z);
    if(floor)floors.push({x:b.x,z:b.z,w:b.w,d:b.d});
    else blocks.push({...b,base:round(b.base-anchor.y)});
  }
  return {format:'oasis-native-map/0.1.0',engine,scene,sha256,anchor,floors,blocks,report};
}
export function unityScene(root){
  const scene='Assets/Scenes/SampleScene.unity';
  const bytes=readFileSync(join(root,scene)),text=bytes.toString().replaceAll('\r','');
  const nodes=new Map(text.split(/^--- !u!\d+ &/m).slice(1).map(x=>[x.slice(0,x.indexOf('\n')),x.slice(x.indexOf('\n')+1)]));
  const objects=new Map(),transforms=new Map();
  for(const [id,t] of nodes){
    if(t.startsWith('GameObject:'))objects.set(id,field(t,'m_Name'));
    if(t.startsWith('Transform:'))transforms.set(ref(t,'m_GameObject'),t);
  }
  const player=[...objects].find(([,n])=>n==='Player');
  check(player,'Missing Player');
  const [x,y,z]=unityPoint(nodes,transforms.get(player[0]),[0,0,0]);
  const rows=[],approximate=[];
  for(const [id,t] of nodes){
    if(!/^(MeshCollider|BoxCollider):/.test(t)||field(t,'m_Enabled')==='0'||field(t,'m_IsTrigger')==='1')continue;
    const go=ref(t,'m_GameObject'),tr=transforms.get(go),name=objects.get(go);
    if(t.startsWith('BoxCollider:')){
      rows.push({...box(nodes,tr,vec(t,'m_Center'),vec(t,'m_Size')),type:'box'});continue;
    }
    if(name==='Platform'){
      const script=[...nodes.values()].find(v=>v.startsWith('MonoBehaviour:')&&ref(v,'m_GameObject')===go&&field(v,'size'));
      const size=vec(script,'size'),b=box(nodes,tr,[0,-size[1]/2,0],size);
      if(b.base+b.h<=.001)rows.push({...b,floor:true});
      else rows.push({...b,type:'vertical'});
    }else{
      const data=nodes.get(ref(t,'m_Mesh'))?.split('\n  m_LocalAABB:')[1];
      check(data,'Missing collider mesh bounds '+id);
      const b=box(nodes,tr,vec(data,'m_Center'),vec(data,'m_Extent').map(x=>x*2));
      const floor=b.base<=.1&&b.base+b.h<1.1;
      rows.push({...b,floor,type:'curve'});
      approximate.push({id,name,projection:floor?'flat-connector':'bounds'});
    }
  }
  check(rows.length===10,'Ramps scene changed, review the collider mapping');
  return finish('unity',scene,hash(bytes),{x,y,z:-z},rows,{colliders:rows.length,approximate});
}

// UE 5.0 World Partition external actor descriptor. Refuse other serializers.
export function unrealScene(root){
  const scene='Content/FirstPerson/Maps/FirstPersonMap.umap';
  const folder=join(root,'Content/__ExternalActors__/FirstPerson/Maps/FirstPersonMap');
  const names=readdirSync(folder,{recursive:true}).filter(x=>x.endsWith('.uasset')).sort();
  const digest=createHash('sha256').update(readFileSync(join(root,scene)));
  const rows=[],skipped=[];let anchor;
  for(const file of names){
    const bytes=readFileSync(join(folder,file));
    digest.update(bytes);
    const text=bytes.toString('latin1');
    const match=text.match(/ActorMetaData\0[\s\S]{4}([A-Za-z0-9+/=]{100,})\0/);
    if(!match){skipped.push('no-descriptor');continue;}
    check(text.includes('++UE5+Release-5.0'),'Unsupported UE descriptor version');
    const d=Buffer.from(match[1],'base64'),off=4+20*d.readUInt32LE(0);
    const len=d.readInt32LE(off);
    check(len>1&&len<=128&&off+4+len+64<=d.length,'Unsupported actor header');
    const kind=d.toString('utf8',off+4,off+3+len);
    if(!['StaticMeshActor','PlayerStart'].includes(kind)){skipped.push(kind);continue;}
    const [X,Y,Z,A,B,C]=Array.from({length:6},(_,i)=>d.readDoubleLE(off+4+len+16+i*8));
    if(kind==='PlayerStart'){anchor={x:Y/100,y:Math.abs(Z-C)<.1?0:round((Z-C)/100),z:-X/100};continue;}
    const name=text.match(/\/Game\/LevelPrototyping\/Meshes\/(SM_\w+)/)?.[1];
    if(!name){skipped.push('other-mesh');continue;}
    const b={x:round(Y/100),z:round(-X/100),base:round((Z-C)/100),w:round(B/50),d:round(A/50),h:round(C/50)};
    rows.push({...b,floor:Z+C<.01,type:name==='SM_Cube'?'box':name==='SM_Ramp'?'slope':'rounded'});
  }
  check(anchor&&rows.some(b=>b.floor)&&names.length===60,'Check the pinned UE5.0 map and PlayerStart');
  return finish('unreal',scene,digest.digest('hex'),anchor,rows,{externalActors:names.length,skipped,approximate:rows.filter(b=>b.type!=='box').length});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [unity='target/fps/ramps-main',unreal='target/fps/crypt-raider',out='target/native-worlds']=process.argv.slice(2);
  const worlds=[unityScene(unity),unrealScene(unreal)];
  nativeSeries(worlds,JSON.parse(readFileSync(new URL('../examples/native-worlds/routes.json',import.meta.url))));
  mkdirSync(out,{recursive:true});
  for(const world of worlds){
    writeFileSync(join(out,world.engine+'.json'),JSON.stringify(world,null,2)+'\n');
    console.log(world.engine,world.anchor,'floors',world.floors.length,'blocks',world.blocks.length,world.report);
  }
}
